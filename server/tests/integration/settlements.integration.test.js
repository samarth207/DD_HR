const crypto = require('crypto');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { MongoClient } = require('mongodb');

jest.mock('../../utils/mailer', () => ({ sendMail: jest.fn(async () => true) }));
const { sendMail } = require('../../utils/mailer');
const { sendDueReminders } = require('../../utils/settlement-reminders');
const { setDBForTesting } = require('../../db');
const { createApp } = require('../../app');
const { TOKEN_SECRET, TOKEN_TTL_MS } = require('../../config/admin-credentials');

function token(role) {
    const data = { role, employeeId: 7, exp: Date.now() + TOKEN_TTL_MS };
    const encoded = Buffer.from(JSON.stringify(data)).toString('base64url');
    return `${encoded}.${crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('hex')}`;
}

describe('F&F settlements', () => {
    let server, client, db, http, admin, csrf;
    beforeAll(async () => {
        server = await MongoMemoryServer.create();
        client = new MongoClient(server.getUri());
        await client.connect();
        db = client.db('settlements_test');
        setDBForTesting(db);
        http = request(createApp());
        admin = token('admin');
        csrf = (await http.get('/api/csrf-token').set('Authorization', `Bearer ${admin}`)).body.csrfToken;
    });
    afterAll(async () => {
        setDBForTesting(null);
        if (client) await client.close();
        if (server) await server.stop();
    });
    beforeEach(async () => {
        for (const collection of await db.listCollections().toArray()) await db.collection(collection.name).deleteMany({});
        sendMail.mockClear();
        await db.collection('employees').insertOne({ id: 7, firstName: 'Test', lastName: 'Employee', hireDate: '2026-01-01', salary: 30000 });
        await db.collection('salaryPayments').insertOne({ employeeId: 7, month: 1, year: 2026 });
        await db.collection('leaves').insertOne({ employeeId: 7, status: 'approved', leaveType: 'Unpaid Leave', startDate: '2026-02-04', endDate: '2026-02-04' });
        await db.collection('attendance').insertMany(['05', '06', '07', '20'].map(day => ({
            date: `2026-02-${day}`, records: { '7': { time: '10:00' } }
        })));
        await db.collection('daily_bonuses').insertMany([
            { employeeId: 7, date: '2026-02-10', amount: 1000 },
            { employeeId: 7, date: '2026-02-20', amount: 9999 }
        ]);
        await db.collection('monthly_incentives').insertOne({ key: '2026-02_7', paid: true, amount: 500 });
    });
    const create = () => http.post('/api/settlements').set('Authorization', `Bearer ${admin}`)
        .set('X-CSRF-Token', csrf).send({ employeeId: 7, lastWorkingDay: '2026-02-15' });

    test('calculates only unpaid periods through the last day and records an early payment separately', async () => {
        const created = await create();
        expect(created.status).toBe(201);
        expect(created.body.dueDate).toBe('2026-04-01');
        expect((await create()).status).toBe(409);
        const preview = await http.get('/api/settlements/7/estimate').set('Authorization', `Bearer ${admin}`);
        expect(preview.status).toBe(200);
        expect(preview.body.periods[0].paid).toBe(true);
        expect(preview.body.periods[1].breakup.lateCount).toBe(3);
        expect(preview.body.periods[1].breakup.unpaidLeaveDeduction).toBe(1000);
        expect(preview.body.total).toBe(15000);
        const paid = await http.post('/api/settlements/7/pay').set('Authorization', `Bearer ${admin}`)
            .set('X-CSRF-Token', csrf).send({ amount: 14999.99, expectedTotal: 15000, fingerprint: preview.body.fingerprint });
        expect(paid.status).toBe(200);
        expect((await db.collection('settlements').findOne({ _id: 7 })).paidAmount).toBe(14999.99);
        expect(await db.collection('salaryPayments').countDocuments({})).toBe(1);
        expect((await http.post('/api/settlements/7/pay').set('Authorization', `Bearer ${admin}`)
            .set('X-CSRF-Token', csrf).send({ amount: 15000, expectedTotal: 15000, fingerprint: preview.body.fingerprint })).status).toBe(409);
    });

    test('protects management data and detects changed estimates and invalid dates', async () => {
        expect((await http.get('/api/settlements')).status).toBe(401);
        expect((await http.get('/api/settlements').set('Authorization', `Bearer ${token('employee')}`)).status).toBe(403);
        const invalid = await http.post('/api/settlements').set('Authorization', `Bearer ${admin}`)
            .set('X-CSRF-Token', csrf).send({ employeeId: 7, lastWorkingDay: '2026-02-30' });
        expect(invalid.status).toBe(400);
        await create();
        const response = await http.post('/api/settlements/7/pay').set('Authorization', `Bearer ${admin}`)
            .set('X-CSRF-Token', csrf).send({ amount: 1, expectedTotal: 1, fingerprint: 'a'.repeat(64) });
        expect(response.status).toBe(409);
        expect((await db.collection('settlements').findOne({ _id: 7 })).status).toBe('pending');
    });

    test('calculates calendar days across a daylight-saving transition', async () => {
        await db.collection('employees').updateOne({ id: 7 }, { $set: { hireDate: '2026-03-01' } });
        await db.collection('leaves').deleteMany({});
        await db.collection('leaves').insertOne({ employeeId: 7, status: 'approved', leaveType: 'Unpaid Leave', startDate: '2026-03-08', endDate: '2026-03-10' });
        const created = await http.post('/api/settlements').set('Authorization', `Bearer ${admin}`)
            .set('X-CSRF-Token', csrf).send({ employeeId: 7, lastWorkingDay: '2026-03-15' });
        expect(created.status).toBe(201);
        const preview = await http.get('/api/settlements/7/estimate').set('Authorization', `Bearer ${admin}`);
        expect(preview.body.periods[0].breakup.unpaidLeaveDays).toBe(3);
        expect(preview.body.total).toBe(12000);
        expect(preview.headers['cache-control']).toBe('private, no-store');
    });

    test('sends one reminder for a due unpaid settlement and skips paid settlements', async () => {
        await create();
        await db.collection('account').insertOne({ email: 'hr@example.test' });
        await db.collection('settlements').updateOne({ _id: 7 }, { $set: { dueDate: '2000-01-01' } });
        await sendDueReminders();
        await sendDueReminders();
        expect(sendMail).toHaveBeenCalledTimes(1);
        expect(sendMail.mock.calls[0][0].to).toBe('hr@example.test');
        expect((await db.collection('settlements').findOne({ _id: 7 })).reminderSentAt).toBeDefined();
        await db.collection('settlements').updateOne({ _id: 7 }, { $set: { status: 'paid' }, $unset: { reminderSentAt: '' } });
        await sendDueReminders();
        expect(sendMail).toHaveBeenCalledTimes(1);
    });

    test('retries failed reminders and resets reminder state when the date is corrected', async () => {
        await create();
        await db.collection('account').insertOne({ email: 'hr@example.test' });
        await db.collection('settlements').updateOne({ _id: 7 }, { $set: { dueDate: '2000-01-01' } });
        sendMail.mockResolvedValueOnce(false);
        await sendDueReminders();
        expect((await db.collection('settlements').findOne({ _id: 7 })).reminderError).toContain('not sent');
        await sendDueReminders();
        expect(sendMail).toHaveBeenCalledTimes(2);
        const change = await http.put('/api/settlements/7').set('Authorization', `Bearer ${admin}`)
            .set('X-CSRF-Token', csrf).send({ lastWorkingDay: '2026-03-01' });
        expect(change.status).toBe(200);
        const saved = await db.collection('settlements').findOne({ _id: 7 });
        expect(saved.dueDate).toBe('2026-04-15');
        expect(saved.reminderSentAt).toBeUndefined();
    });
});
