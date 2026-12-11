const { getDB, isDBConnected } = require('../db');
const { sendMail } = require('./mailer');

function todayInIndia() {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const get = type => parts.find(part => part.type === type).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
}

async function sendDueReminders() {
    if (!isDBConnected()) return;
    const db = getDB();
    const records = await db.collection('settlements').find({
        status: 'pending', dueDate: { $lte: todayInIndia() }, reminderSentAt: { $exists: false }
    }).toArray();
    for (const record of records) {
        const now = new Date();
        const lock = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
        const claimed = await db.collection('settlements').updateOne({
            _id: record._id, status: 'pending', reminderSentAt: { $exists: false },
            $or: [{ reminderLockUntil: { $exists: false } }, { reminderLockUntil: { $lte: now.toISOString() } }]
        }, { $set: { reminderLockUntil: lock } });
        if (!claimed.modifiedCount) continue;
        try {
            const account = await db.collection('account').findOne({});
            if (!account?.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account.email)) {
                throw new Error('A valid account email is required for F&F reminders');
            }
            const stillPending = await db.collection('settlements').findOne({ _id: record._id, status: 'pending', reminderLockUntil: lock });
            if (!stillPending) continue;
            const sent = await sendMail({
                to: account.email,
                subject: 'F&F settlement due | DegreeDrishti HR',
                text: `The F&F settlement for employee ${record.employeeId} is due on ${record.dueDate}. Please review it in Employees > F&F Settlements.`
            });
            if (!sent) throw new Error('Email was not sent; check email settings and SMTP configuration');
            await db.collection('settlements').updateOne({ _id: record._id, reminderLockUntil: lock }, {
                $set: { reminderSentAt: new Date().toISOString() },
                $unset: { reminderLockUntil: '', reminderError: '' }
            });
        } catch (error) {
            console.error(`F&F reminder for employee ${record.employeeId} failed:`, error.message);
            await db.collection('settlements').updateOne({ _id: record._id, reminderLockUntil: lock }, {
                $set: { reminderError: error.message }, $unset: { reminderLockUntil: '' }
            });
        }
    }
}

function startSettlementReminders() {
    const run = () => sendDueReminders().catch(error => console.error('F&F reminder processing failed:', error));
    run();
    return setInterval(run, 60 * 60 * 1000);
}

module.exports = { sendDueReminders, startSettlementReminders };
