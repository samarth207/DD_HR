const { randomUUID } = require('crypto');

function indiaToday() {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const value = type => parts.find(part => part.type === type).value;
    return `${value('year')}-${value('month')}-${value('day')}`;
}

async function withPayrollLock(db, employeeId, work) {
    const ledger = db.collection('salaryAdvanceLedgers');
    const token = randomUUID();
    try {
        await ledger.updateOne({ _id: employeeId }, { $setOnInsert: { advances: [] } }, { upsert: true });
    } catch (error) {
        if (error.code !== 11000) throw error;
    }
    const result = await ledger.updateOne({ _id: employeeId, lock: { $exists: false } }, {
        $set: { lock: { token, acquiredAt: new Date().toISOString() } }
    });
    if (!result.matchedCount) {
        const error = new Error('Payroll is being updated for this employee. Try again after reconciliation.');
        error.status = 409;
        throw error;
    }
    try {
        return await work();
    } finally {
        await ledger.updateOne({ _id: employeeId, 'lock.token': token }, { $unset: { lock: '' } });
    }
}

async function advancesForMonth(db, employeeId, monthKey) {
    const ledger = await db.collection('salaryAdvanceLedgers').findOne({ _id: employeeId });
    return (ledger?.advances || []).filter(advance => advance.month === monthKey);
}

async function outstandingAdvances(db, employeeId) {
    const ledger = await db.collection('salaryAdvanceLedgers').findOne({ _id: employeeId });
    const advances = ledger?.advances || [];
    const outstanding = [];
    for (const monthKey of new Set(advances.map(advance => advance.month))) {
        const [year, month] = monthKey.split('-').map(Number);
        const [modern, legacy] = await Promise.all([
            db.collection('salaryPayments').findOne({ employeeId, month, year }),
            db.collection('salary_payments').findOne({ key: `${monthKey}_${employeeId}`, paid: true })
        ]);
        if (!modern && !legacy) outstanding.push(...advances.filter(advance => advance.month === monthKey));
    }
    return outstanding;
}

function sumAdvances(advances) {
    const total = advances.reduce((sum, advance) => {
        if (!Number.isSafeInteger(advance.amountPaise) || advance.amountPaise <= 0 ||
            !Number.isSafeInteger(sum + advance.amountPaise)) {
            throw new Error('Invalid salary advance record; reconcile the ledger before processing payroll.');
        }
        return sum + advance.amountPaise;
    }, 0);
    return total / 100;
}

module.exports = { indiaToday, withPayrollLock, advancesForMonth, outstandingAdvances, sumAdvances };
