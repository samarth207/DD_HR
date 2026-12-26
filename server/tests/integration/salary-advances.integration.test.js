const { MongoMemoryServer } = require('mongodb-memory-server');
const { MongoClient } = require('mongodb');
const request = require('supertest');
const express = require('express');

jest.mock('../../utils/mailer', () => ({ sendMail: jest.fn(async () => true) }));
const { setDBForTesting } = require('../../db');
const { createApp } = require('../../app');
const { indiaToday } = require('../../utils/salary-advances');
const readPdf = require('../helpers/read-pdf');
const salaryRouter = require('../../routes/salaryPayments');

describe('Salary advances', () => {
    let server, client, db, http, today, month, year;
    beforeAll(async () => {
        server = await MongoMemoryServer.create();
        client = new MongoClient(server.getUri());
        await client.connect();
        db = client.db('advance_tests');
        setDBForTesting(db);
        http = request(createApp({ includeAuthRoutes: false }));
    });
    afterAll(async () => {
        setDBForTesting(null);
        if (client) await client.close();
        if (server) await server.stop();
    });
    beforeEach(async () => {
        for (const collection of await db.listCollections().toArray()) await db.collection(collection.name).deleteMany({});
        today = indiaToday();
        [year, month] = today.slice(0, 7).split('-').map(Number);
        await db.collection('employees').insertOne({ id: 7, firstName: 'Test', lastName: 'Employee',
            status: 'Active', hireDate: `${year - 1}-01-01`, salary: 30000 });
    });
    const add = amount => http.post('/api/salary-payments/advances').send({ employeeId: 7, amount });
    const preview = () => http.get(`/api/salary-payments/preview?employeeId=7&month=${month}&year=${year}`);
    const pay = () => http.post('/api/salary-payments').send({ employeeId: 7, month, year });

    test('records advances once in the current month, snapshots them in payroll and the PDF', async () => {
        const one = await add(1000.25);
        expect(one.status).toBe(201);
        expect(one.body.advance.date).toBe(today);
        expect((await add(500)).status).toBe(201);
        expect((await preview()).body.breakup).toMatchObject({ advanceDeduction: 1500.25, netSalary: 28499.75 });
        const payment = await pay();
        expect(payment.status).toBe(201);
        expect(payment.body.breakup.totalDeductions).toBe(1500.25);
        expect((await add(1)).status).toBe(409);
        expect((await http.delete(`/api/salary-payments/advances/7/${one.body.advance.id}`)).status).toBe(409);
        expect((await preview()).body.breakup.advanceDeduction).toBe(1500.25);
        const pdf = await http.get(`/api/salary-payments/payslip?employeeId=7&month=${month}&year=${year}`);
        expect(pdf.status).toBe(200);
        expect(readPdf(pdf.body).text).toContain('Salary Advance');
        expect((await http.get('/api/salary-payments/advances')).body.map(item => item.status)).toEqual([
            'Deducted in payroll', 'Deducted in payroll'
        ]);
        const legacyWrite = await http.post('/api/incentives/salary-payment').send({
            key: `${today.slice(0, 7)}_7`, data: { paid: true }
        });
        expect(legacyWrite.status).toBe(409);
    });

    test('blocks excessive deductions and supports correcting an unpaid entry', async () => {
        for (const value of [0, -1, 0.001, '20']) expect((await add(value)).status).toBe(400);
        const advance = await add(30000.01);
        expect(advance.status).toBe(201);
        expect((await preview()).body.breakup.advanceExceedsAvailable).toBe(true);
        expect((await pay()).status).toBe(409);
        expect((await http.delete(`/api/salary-payments/advances/7/${advance.body.advance.id}`)).status).toBe(200);
        expect((await pay()).status).toBe(201);
    });

    test('undoing payroll makes its advance pending again', async () => {
        const advance = await add(100);
        expect((await pay()).status).toBe(201);
        expect((await http.delete('/api/salary-payments').send({ employeeId: 7, month, year })).status).toBe(200);
        expect((await preview()).body.breakup.advanceDeduction).toBe(100);
        expect((await http.get('/api/salary-payments/advances')).body[0].status).toBe('Pending');
        expect((await http.delete(`/api/salary-payments/advances/7/${advance.body.advance.id}`)).status).toBe(200);
    });

    test('a held payroll lock blocks conflicting mutations without changing advances', async () => {
        await db.collection('salaryAdvanceLedgers').insertOne({ _id: 7, advances: [], lock: { token: 'other' } });
        expect((await add(100)).status).toBe(409);
        expect((await pay()).status).toBe(409);
        expect((await db.collection('salaryAdvanceLedgers').findOne({ _id: 7 })).advances).toEqual([]);
    });

    test('includes outstanding advances in final settlement once and prevents later payroll deduction', async () => {
        expect((await add(100)).status).toBe(201);
        expect((await http.post('/api/settlements').send({ employeeId: 7, lastWorkingDay: today })).status).toBe(201);
        const estimate = await http.get('/api/settlements/7/estimate');
        expect(estimate.status).toBe(200);
        expect(estimate.body.advanceDeduction).toBe(100);
        const result = await http.post('/api/settlements/7/pay').send({
            amount: estimate.body.total, expectedTotal: estimate.body.total, fingerprint: estimate.body.fingerprint
        });
        expect(result.status).toBe(200);
        expect((await pay()).status).toBe(409);
        expect((await http.get('/api/salary-payments/advances')).body[0].status).toBe('Included in final settlement');
    });

    test('paid salary advances are excluded from final settlement', async () => {
        await add(100);
        expect((await pay()).status).toBe(201);
        await http.post('/api/settlements').send({ employeeId: 7, lastWorkingDay: today });
        expect((await http.get('/api/settlements/7/estimate')).body.advanceDeduction).toBe(0);
    });

    test('employees cannot list or modify advance records', async () => {
        const app = express();
        app.use(express.json(), (req, res, next) => { req.auth = { role: 'employee', employeeId: 7 }; next(); });
        app.use('/salary-payments', salaryRouter);
        expect((await request(app).get('/salary-payments/advances')).status).toBe(403);
        expect((await request(app).post('/salary-payments/advances').send({ employeeId: 7, amount: 1 })).status).toBe(403);
    });
});
