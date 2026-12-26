const express = require('express');
const crypto = require('crypto');
const { getDB, isDBConnected } = require('../db');
const { getSalaryBreakup } = require('./salaryPayments');
const cycles = require('../../salary-cycle-utils');
const { withPayrollLock, outstandingAdvances, sumAdvances } = require('../utils/salary-advances');

const router = express.Router();
router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    if (req.auth && !['admin', 'hr'].includes(req.auth.role)) return res.status(403).json({ error: 'Forbidden' });
    next();
});

function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return value.slice(0, 4) >= '1900' && value.slice(0, 4) <= '9998' &&
        !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function dueDate(lastWorkingDay) {
    const date = new Date(`${lastWorkingDay}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 45);
    return date.toISOString().slice(0, 10);
}

function employeeId(value) {
    if (!/^[1-9]\d*$/.test(String(value))) return null;
    const id = Number(value);
    return Number.isSafeInteger(id) ? id : null;
}

async function estimate(db, employee, lastWorkingDay) {
    if (!validDate(employee.hireDate) || employee.hireDate > lastWorkingDay) {
        throw new Error('A valid hire date on or before the last working day is required for calculation.');
    }
    if (employee.salary == null || String(employee.salary).trim() === '' || !Number.isFinite(Number(employee.salary)) || Number(employee.salary) < 0) {
        throw new Error('Employee salary is missing or invalid; reconcile payroll first.');
    }
    if (employee.salaryHistory && (!Array.isArray(employee.salaryHistory) || employee.salaryHistory.some(entry =>
        !entry || typeof entry.effectiveDate !== 'string' || entry.salary == null ||
        String(entry.salary).trim() === '' || !Number.isFinite(Number(entry.salary)) || Number(entry.salary) < 0))) {
        throw new Error('Salary history is invalid; reconcile payroll first.');
    }
    let monthKey = employee.hireDate.slice(0, 7);
    const endMonth = lastWorkingDay.slice(0, 7);
    const periods = [];
    let total = 0;
    for (let count = 0; monthKey <= endMonth; count++) {
        if (count >= 600) throw new Error('Employment period exceeds 50 years; reconcile manually.');
        const { month, year } = cycles.parseMonthKey(monthKey);
        const [modern, legacy] = await Promise.all([
            db.collection('salaryPayments').findOne({ employeeId: employee.id, month, year }),
            db.collection('salary_payments').findOne({ key: `${monthKey}_${employee.id}`, paid: true })
        ]);
        if (modern || legacy) {
            periods.push({ month: monthKey, paid: true });
        } else {
            const endOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
            const cutoff = monthKey === endMonth && Number(lastWorkingDay.slice(8)) < endOfMonth ? lastWorkingDay : undefined;
            const breakup = await getSalaryBreakup(db, employee, { month, year }, { settlement: true, endDate: cutoff });
            if (breakup.payRecord?.paid || breakup.paidAt) {
                periods.push({ month: monthKey, paid: true });
            } else {
                periods.push({ month: monthKey, paid: false, breakup });
                total += breakup.netSalary;
            }
        }
        monthKey = cycles.addMonths(monthKey, 1);
    }
    const advances = await outstandingAdvances(db, employee.id);
    const advanceDeduction = sumAdvances(advances);
    if (Math.round(advanceDeduction * 100) > Math.round(total * 100)) {
        throw new Error('Outstanding salary advances exceed the settlement estimate; reconcile manually.');
    }
    const result = { periods, advanceDeduction, advanceIds: advances.map(advance => advance.id),
        total: Math.round((total - advanceDeduction) * 100) / 100 };
    result.fingerprint = crypto.createHash('sha256').update(JSON.stringify(result)).digest('hex');
    return result;
}

router.get('/', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json({ error: 'Database not connected' });
    try {
        const records = await getDB().collection('settlements').find({}).sort({ dueDate: 1 }).toArray();
        res.json(records);
    } catch (error) {
        console.error('Failed to list settlements:', error);
        res.status(500).json({ error: 'Failed to load settlements' });
    }
});

router.post('/', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json({ error: 'Database not connected' });
    const id = employeeId(req.body.employeeId);
    const lastWorkingDay = req.body.lastWorkingDay;
    if (!id || !validDate(lastWorkingDay)) return res.status(400).json({ error: 'Valid employee and last working day are required' });
    try {
        const db = getDB();
        const employee = await db.collection('employees').findOne({ id });
        if (!employee) return res.status(404).json({ error: 'Employee not found' });
        if (!validDate(employee.hireDate) || lastWorkingDay < employee.hireDate) {
            return res.status(400).json({ error: 'Last working day must be on or after the recorded hire date' });
        }
        const record = {
            _id: id, employeeId: id, employeeName: `${employee.firstName || ''} ${employee.lastName || ''}`.trim(),
            lastWorkingDay, dueDate: dueDate(lastWorkingDay), status: 'pending', createdAt: new Date().toISOString()
        };
        await db.collection('settlements').insertOne(record);
        res.status(201).json(record);
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ error: 'A settlement already exists for this employee' });
        console.error('Failed to create settlement:', error);
        res.status(500).json({ error: 'Failed to create settlement' });
    }
});

router.put('/:id', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json({ error: 'Database not connected' });
    const id = employeeId(req.params.id);
    const lastWorkingDay = req.body.lastWorkingDay;
    if (!id || !validDate(lastWorkingDay)) return res.status(400).json({ error: 'Valid employee and last working day are required' });
    try {
        const db = getDB();
        const employee = await db.collection('employees').findOne({ id });
        if (!employee) return res.status(404).json({ error: 'Employee not found' });
        if (!validDate(employee.hireDate) || lastWorkingDay < employee.hireDate) {
            return res.status(400).json({ error: 'Last working day must be on or after the recorded hire date' });
        }
        const result = await db.collection('settlements').updateOne(
            { _id: id, status: 'pending', $or: [{ reminderLockUntil: { $exists: false } }, { reminderLockUntil: { $lte: new Date().toISOString() } }] },
            { $set: { lastWorkingDay, dueDate: dueDate(lastWorkingDay) }, $unset: { reminderSentAt: '', reminderError: '', reminderLockUntil: '' } }
        );
        if (!result.matchedCount) return res.status(409).json({ error: 'Settlement is paid, missing, or a reminder is being sent; reload and try again' });
        res.json({ success: true });
    } catch (error) {
        console.error('Failed to update settlement:', error);
        res.status(500).json({ error: 'Failed to update settlement' });
    }
});

router.get('/:id/estimate', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json({ error: 'Database not connected' });
    const id = employeeId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid employee ID' });
    try {
        const db = getDB();
        const record = await db.collection('settlements').findOne({ _id: id });
        if (!record) return res.status(404).json({ error: 'Settlement not found' });
        if (record.status === 'paid') return res.json(record.estimate);
        const employee = await db.collection('employees').findOne({ id });
        if (!employee) return res.status(409).json({ error: 'Employee no longer exists; reconcile this settlement manually' });
        res.json(await estimate(db, employee, record.lastWorkingDay));
    } catch (error) {
        console.error('Failed to calculate settlement:', error);
        res.status(409).json({ error: error.message });
    }
});

router.post('/:id/pay', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json({ error: 'Database not connected' });
    const id = employeeId(req.params.id);
    const amount = req.body.amount;
    const expectedTotal = req.body.expectedTotal;
    const fingerprint = req.body.fingerprint;
    if (!id || typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || Math.abs(Math.round(amount * 100) - amount * 100) > 1e-7 ||
        typeof expectedTotal !== 'number' || !Number.isFinite(expectedTotal) || typeof fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(fingerprint)) {
        return res.status(400).json({ error: 'Enter a valid payment amount with at most two decimal places' });
    }
    try {
        const db = getDB();
        const outcome = await withPayrollLock(db, id, async () => {
        const record = await db.collection('settlements').findOne({ _id: id });
        if (!record) return { status: 404, body: { error: 'Settlement not found' } };
        if (record.status !== 'pending') return { status: 409, body: { error: 'Settlement is already paid' } };
        const employee = await db.collection('employees').findOne({ id });
        if (!employee) return { status: 409, body: { error: 'Employee no longer exists; reconcile this settlement manually' } };
        const calculation = await estimate(db, employee, record.lastWorkingDay);
        if (calculation.total !== expectedTotal || calculation.fingerprint !== fingerprint) return { status: 409, body: { error: 'The payroll estimate changed. Reopen the settlement and review it before recording payment.' } };
        const result = await db.collection('settlements').updateOne(
            { _id: id, status: 'pending', lastWorkingDay: record.lastWorkingDay },
            { $set: { status: 'paid', paidAt: new Date().toISOString(), paidAmount: amount, estimate: calculation, paidBy: req.auth?.role || 'management' } }
        );
        if (!result.modifiedCount) return { status: 409, body: { error: 'Settlement was already paid; reload the page' } };
        return { status: 200, body: { success: true } };
        });
        res.status(outcome.status).json(outcome.body);
    } catch (error) {
        console.error('Failed to record settlement payment:', error);
        if (!res.headersSent) res.status(error.status || 500).json({ error: `Failed to record payment: ${error.message}` });
    }
});

module.exports = router;
module.exports.dueDate = dueDate;
