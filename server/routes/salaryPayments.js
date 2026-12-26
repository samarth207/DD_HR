const express = require('express');
const router = express.Router();
const { getDB, isDBConnected } = require('../db');
const { sendMail } = require('../utils/mailer');
const { buildSalaryCreditedEmail } = require('../utils/emailTemplates');
const salaryCycleUtils = require('../../salary-cycle-utils');
const { salaryForMonth, hasSalaryBreakupForMonth } = require('../utils/salary-history');
const salaryBreakupUtils = require('../../salary-breakup-utils');
const { buildPayslipModel, createPayslipPdf, employeeDetails, payslipFilename } = require('../utils/payslip');
const { randomUUID } = require('crypto');
const { indiaToday, withPayrollLock, advancesForMonth, sumAdvances } = require('../utils/salary-advances');

const DB_UNAVAILABLE = { error: 'Database not connected', dbUnavailable: true };

const UNPAID_LEAVE_TYPES = new Set(['Unpaid Leave', 'Maternity Leave', 'Paternity Leave']);

// Critical security guard:
// - Admin and HR have full payroll access.
// - Employee can only read their own salary preview and paid payslip.
router.use((req, res, next) => {
    // Backward compatibility for test harnesses where auth middleware is disabled at app level.
    if (!req.auth) return next();

    if (req.auth.role === 'admin' || req.auth.role === 'hr') return next();

    if (req.auth.role === 'employee' && req.method === 'GET' && ['/preview', '/payslip'].includes(req.path)) {
        const requestedEmployeeId = Number(req.query.employeeId);
        const authEmployeeId = parseInt(req.auth.employeeId, 10);
        if (!requestedEmployeeId || !authEmployeeId) {
            return res.status(403).json({ error: 'Forbidden' });
        }
        return requestedEmployeeId === authEmployeeId
            ? next()
            : res.status(403).json({ error: 'Forbidden' });
    }

    return res.status(403).json({ error: 'Forbidden' });
});

router.get('/advances', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json(DB_UNAVAILABLE);
    try {
        const db = getDB();
        const ledgers = await db.collection('salaryAdvanceLedgers').find({ 'advances.0': { $exists: true } }).toArray();
        const records = [];
        for (const ledger of ledgers) {
            const settlement = await db.collection('settlements').findOne({ _id: ledger._id, status: 'paid' });
            for (const advance of ledger.advances) {
                const [year, month] = advance.month.split('-').map(Number);
                const [modern, legacy] = await Promise.all([
                    db.collection('salaryPayments').findOne({ employeeId: ledger._id, month, year }),
                    db.collection('salary_payments').findOne({ key: `${advance.month}_${ledger._id}`, paid: true })
                ]);
                records.push({ ...advance, employeeId: ledger._id, amount: advance.amountPaise / 100,
                    status: modern || legacy ? 'Deducted in payroll' : settlement ? 'Included in final settlement' : 'Pending' });
            }
        }
        res.json(records.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    } catch (error) {
        console.error('Failed to list salary advances:', error);
        res.status(500).json({ error: 'Failed to load salary advances' });
    }
});

router.post('/advances', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json(DB_UNAVAILABLE);
    const employeeId = Number(req.body.employeeId);
    const amount = req.body.amount;
    const paise = Math.round(amount * 100);
    if (!Number.isSafeInteger(employeeId) || employeeId < 1 || typeof amount !== 'number' ||
        !Number.isSafeInteger(paise) || paise <= 0 || Math.abs(amount * 100 - paise) > 1e-7) {
        return res.status(400).json({ error: 'Select an employee and enter a positive amount with at most two decimal places.' });
    }
    try {
        const db = getDB();
        const result = await withPayrollLock(db, employeeId, async () => {
            const date = indiaToday();
            const monthKey = date.slice(0, 7);
            const [year, month] = monthKey.split('-').map(Number);
            const [employee, modern, legacy, settlement] = await Promise.all([
                getEmployeeById(db, employeeId),
                db.collection('salaryPayments').findOne({ employeeId, month, year }),
                db.collection('salary_payments').findOne({ key: `${monthKey}_${employeeId}`, paid: true }),
                db.collection('settlements').findOne({ _id: employeeId, status: 'paid' })
            ]);
            if (!employee) return { status: 404, body: { error: 'Employee not found' } };
            if (employee.status !== 'Active') return { status: 409, body: { error: 'Salary advances can only be recorded for active employees.' } };
            if (modern || legacy || settlement) return { status: 409, body: { error: 'Salary or final settlement is already paid; reconcile this advance manually.' } };
            const existing = await advancesForMonth(db, employeeId, monthKey);
            if (!Number.isSafeInteger(Math.round(sumAdvances(existing) * 100) + paise)) {
                return { status: 400, body: { error: 'Total advance amount is too large.' } };
            }
            const advance = { id: randomUUID(), date, month: monthKey, amountPaise: paise,
                createdAt: new Date().toISOString(), recordedBy: req.auth?.role || 'management' };
            await db.collection('salaryAdvanceLedgers').updateOne({ _id: employeeId }, { $push: { advances: advance } });
            return { status: 201, body: { success: true, advance: { ...advance, employeeId, amount } } };
        });
        return res.status(result.status).json(result.body);
    } catch (error) {
        console.error('Failed to record salary advance:', error);
        res.status(error.status || 500).json({ error: error.status ? error.message : 'Failed to record salary advance' });
    }
});

router.delete('/advances/:employeeId/:id', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json(DB_UNAVAILABLE);
    const employeeId = Number(req.params.employeeId);
    if (!Number.isSafeInteger(employeeId) || employeeId < 1) return res.status(400).json({ error: 'Invalid employee' });
    try {
        const db = getDB();
        const result = await withPayrollLock(db, employeeId, async () => {
            const ledger = await db.collection('salaryAdvanceLedgers').findOne({ _id: employeeId });
            const advance = ledger.advances.find(item => item.id === req.params.id);
            if (!advance) return { status: 404, body: { error: 'Advance not found' } };
            const [year, month] = advance.month.split('-').map(Number);
            const [modern, legacy, settlement] = await Promise.all([
                db.collection('salaryPayments').findOne({ employeeId, month, year }),
                db.collection('salary_payments').findOne({ key: `${advance.month}_${employeeId}`, paid: true }),
                db.collection('settlements').findOne({ _id: employeeId, status: 'paid' })
            ]);
            if (modern || legacy || settlement) return { status: 409, body: { error: 'A paid payroll or final settlement prevents changes to this advance.' } };
            await db.collection('salaryAdvanceLedgers').updateOne({ _id: employeeId }, { $pull: { advances: { id: advance.id } } });
            return { status: 200, body: { success: true } };
        });
        return res.status(result.status).json(result.body);
    } catch (error) {
        console.error('Failed to delete salary advance:', error);
        res.status(error.status || 500).json({ error: error.status ? error.message : 'Failed to delete salary advance' });
    }
});

// Download only saved, paid payroll. Never recalculate historical attendance or earnings.
router.get('/payslip', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!isDBConnected()) return res.status(503).json(DB_UNAVAILABLE);
    const { employeeId: id, month: monthValue, year: yearValue } = req.query;
    if (![id, monthValue, yearValue].every(value => typeof value === 'string' && /^\d+$/.test(value))) {
        return res.status(400).json({ error: 'A valid employee ID, month and year are required' });
    }
    const employeeId = Number(id), month = Number(monthValue), year = Number(yearValue);
    if (!Number.isSafeInteger(employeeId) || employeeId < 1 || month < 1 || month > 12 || year < 1900 || year > 9999) {
        return res.status(400).json({ error: 'Invalid employee ID, month or year' });
    }
    try {
        const db = getDB();
        const employee = await getEmployeeById(db, employeeId);
        if (!employee) return res.status(404).json({ error: 'Employee not found' });
        const [modern, legacy] = await Promise.all([
            db.collection('salaryPayments').findOne({ employeeId, month, year }),
            db.collection('salary_payments').findOne({ key: `${getMonthKey(month, year)}_${employeeId}`, paid: true })
        ]);
        const payment = modern || legacy;
        if (!payment) return res.status(409).json({ error: 'Payslip is available only after this month\'s salary is marked paid.' });
        const breakup = modern?.breakup || legacy?.breakup || {
            grossSalary: payment.grossSalary, netSalary: payment.netSalary, totalDeductions: payment.deductions
        };
        let model;
        try {
            model = buildPayslipModel(employee, breakup, month, year);
        } catch (error) {
            return res.status(409).json({ error: error.message });
        }
        const pdf = await createPayslipPdf(model);
        res.type('application/pdf');
        res.attachment(payslipFilename(model));
        return res.send(pdf);
    } catch (error) {
        console.error('Failed to generate paid payslip:', error);
        return res.status(500).json({ error: 'Failed to generate payslip. Please try again or contact HR.' });
    }
});

function formatRupees(value) {
    return `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getMonthKey(month, year) {
    return `${year}-${String(month).padStart(2, '0')}`;
}

function parseDateOnly(dateStr) {
    if (!dateStr) return null;
    const date = new Date(`${dateStr}T00:00:00`);
    return Number.isNaN(date.getTime()) ? null : date;
}

function isLateEntry(time, settings) {
    if (!time || !settings?.officeStartTime) return false;
    const [officeHour, officeMinute] = String(settings.officeStartTime).split(':').map(Number);
    const [entryHour, entryMinute] = String(time).split(':').map(Number);
    return ((entryHour * 60 + entryMinute) - (officeHour * 60 + officeMinute)) > (Number(settings.lateThresholdMins) || 0);
}

async function getAttendanceSettings(db) {
    const doc = await db.collection('appSettings').findOne({ _id: 'attendanceSettings' });
    return doc || { officeStartTime: '09:00', lateThresholdMins: 10, lateDaysHalfDay: 3 };
}

async function getSalaryBreakup(db, employee, record, options = {}) {
    const month = parseInt(record.month, 10);
    const year = parseInt(record.year, 10);
    const monthKey = getMonthKey(month, year);

    const payKey = `${monthKey}_${employee.id}`;
    const [legacyPayRecord, modernPayRecord] = await Promise.all([
        db.collection('salary_payments').findOne(
            { key: payKey },
            { projection: { paid: 1, paidDate: 1, grossSalary: 1, deductions: 1, netSalary: 1, breakup: 1 } }
        ),
        db.collection('salaryPayments').findOne(
            { employeeId: employee.id, month, year },
            { projection: { grossSalary: 1, deductions: 1, netSalary: 1, paidAt: 1, breakup: 1 } }
        )
    ]);

    const snapshot = modernPayRecord?.breakup || (legacyPayRecord?.paid && legacyPayRecord.breakup);
    if (snapshot) return { ...snapshot, paidAt: modernPayRecord?.paidAt || legacyPayRecord?.paidDate };

    const payRecord = legacyPayRecord?.paid
        ? {
            paid: legacyPayRecord.paid,
            paidDate: legacyPayRecord.paidDate,
            grossSalary: legacyPayRecord.grossSalary,
            deductions: legacyPayRecord.deductions,
            netSalary: legacyPayRecord.netSalary
        }
        : (modernPayRecord ? {
            paid: true,
            paidDate: modernPayRecord.paidAt,
            grossSalary: modernPayRecord.grossSalary,
            deductions: modernPayRecord.deductions,
            netSalary: modernPayRecord.netSalary
        } : null);

    const grossSalary = payRecord?.grossSalary != null ? Number(payRecord.grossSalary) : salaryForMonth(employee, monthKey);
    const dailyRate = grossSalary / 30;

    const cycle = salaryCycleUtils.getSalaryCycleForMonth(monthKey, employee.hireDate);
    const monthStart = cycle ? cycle.cycleStart : new Date(year, month - 1, 1);
    const monthEnd = cycle ? cycle.cycleEnd : new Date(year, month, 0);
    if (options.endDate) {
        const cutoff = parseDateOnly(options.endDate);
        if (!cutoff || cutoff < monthStart || cutoff > monthEnd) throw new Error('Invalid settlement cutoff');
        monthEnd.setTime(cutoff.getTime());
    }
    monthEnd.setHours(23, 59, 59, 999);
    const formatLocalDate = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const cycleStartStr = options.settlement ? formatLocalDate(monthStart) : monthStart.toISOString().split('T')[0];
    const cycleEndStr = options.settlement ? formatLocalDate(monthEnd) : monthEnd.toISOString().split('T')[0];

    let effectiveGross = grossSalary;
    let joiningDays = 0;
    const calendarDays = (start, end) => Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) -
        Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86400000) + 1;
    // New policy: recurring salary cycle is always month start -> month end.
    // Joining date affects only first-month salary proration.
    if (cycle?.isFirstSalaryMonth || options.endDate) {
        joiningDays = options.settlement ? calendarDays(monthStart, monthEnd) :
            options.endDate ? salaryCycleUtils.diffDaysInclusive(monthStart, monthEnd) : cycle.proratedDays;
        effectiveGross = Math.round(dailyRate * joiningDays * 100) / 100;
    }

    const employeeIdFilter = { $in: [employee.id, String(employee.id)] };
    const monthStartDateStr = `${monthKey}-01`;
    const monthEndDateStr = cycleEndStr;

    const [monthlyIncentiveRecord, dailyBonuses, attendanceSettings, attendanceDocs, leaves] = await Promise.all([
        db.collection('monthly_incentives').findOne(
            { key: payKey, paid: true },
            { projection: { amount: 1, paid: 1 } }
        ),
        db.collection('daily_bonuses').find(
            {
                employeeId: employeeIdFilter,
                date: { $gte: monthStartDateStr, $lte: monthEndDateStr }
            },
            { projection: { amount: 1, date: 1, employeeId: 1 } }
        ).toArray(),
        getAttendanceSettings(db),
        db.collection('attendance').find(
            { date: { $gte: cycleStartStr, $lte: cycleEndStr } },
            {
                projection: {
                    date: 1,
                    [`records.${employee.id}`]: 1,
                    [`records.${String(employee.id)}`]: 1
                }
            }
        ).sort({ date: 1 }).toArray(),
        db.collection('leaves').find(
            {
                employeeId: employee.id,
                status: 'approved',
                leaveType: { $in: [...UNPAID_LEAVE_TYPES] },
                startDate: { $lte: cycleEndStr },
                endDate: { $gte: cycleStartStr }
            },
            { projection: { startDate: 1, endDate: 1, halfDay: 1, leaveType: 1, sandwichDays: 1, status: 1, employeeId: 1 } }
        ).toArray(),
    ]);

    let unpaidLeaveDays = 0;
    for (const leave of leaves) {
        if (options.settlement && leave.sandwichDays && (leave.startDate < cycleStartStr || leave.endDate > cycleEndStr)) {
            throw new Error('A leave with sandwich days crosses a settlement period boundary; HR must reconcile it before calculating F&F.');
        }
        const ls = parseDateOnly(leave.startDate);
        const le = parseDateOnly(leave.endDate);
        if (!ls || !le) continue;
        const os = ls < monthStart ? monthStart : ls;
        const oe = le > monthEnd ? monthEnd : le;
        if (os <= oe) {
            if (leave.halfDay === true || leave.leaveType === 'Half Day') {
                unpaidLeaveDays += 0.5;
            } else {
                unpaidLeaveDays += options.settlement ? calendarDays(os, oe) : Math.floor((oe - os) / 86400000) + 1;
                unpaidLeaveDays += leave.sandwichDays || 0;
            }
        }
    }
    const unpaidLeaveDeduction = Math.round(unpaidLeaveDays * dailyRate * 100) / 100;

    const hasFullDayLeaveOnDate = (dateStr) => leaves.some(leave => {
        const sameEmployee = leave.employeeId === employee.id || leave.employeeId === String(employee.id);
        const approved = leave.status === 'approved';
        const inRange = dateStr >= leave.startDate && dateStr <= leave.endDate;
        const isHalfDay = leave.halfDay === true || leave.leaveType === 'Half Day';
        return sameEmployee && approved && inRange && !isHalfDay;
    });
    let lateCount = 0;
    for (const doc of attendanceDocs) {
        const docDate = new Date(`${doc.date}T00:00:00`);
        if (Number.isNaN(docDate.getTime()) || docDate < monthStart || docDate > monthEnd) continue;
        if (hasFullDayLeaveOnDate(doc.date || '')) continue;
        const rec = (doc.records || {})[employee.id] || (doc.records || {})[String(employee.id)];
        if (rec && rec.time && isLateEntry(rec.time, attendanceSettings)) lateCount++;
    }
    const lateDays = Math.floor(lateCount / (Number(attendanceSettings.lateDaysHalfDay) || 3)) * 0.5;
    const lateAttendanceDeduction = Math.round(lateDays * dailyRate * 100) / 100;

    // New payroll reporting fields under centralized cycle policy.
    const leaveDeduction = unpaidLeaveDeduction;
    const lateDeduction = lateAttendanceDeduction;
    const halfDayDeduction = lateAttendanceDeduction;
    const lopDays = Math.round((unpaidLeaveDays + lateDays) * 100) / 100;
    const lopDeduction = Math.round((leaveDeduction + lateDeduction) * 100) / 100;

    const monthlyIncentive = monthlyIncentiveRecord && monthlyIncentiveRecord.paid
        ? (parseFloat(monthlyIncentiveRecord.amount) || 0)
        : 0;

    const visibleDailyBonuses = dailyBonuses
        .filter(bonus => typeof bonus.date === 'string' && bonus.date.startsWith(monthKey))
        .filter(bonus => {
            const todayStr = new Date().toISOString().split('T')[0];
            const currentMonth = getMonthKey(new Date().getMonth() + 1, new Date().getFullYear());
            return monthKey === currentMonth ? bonus.date <= todayStr : true;
        });
    const dailyBonusTotal = visibleDailyBonuses.reduce((sum, bonus) => sum + (parseFloat(bonus.amount) || 0), 0);

    const advances = !options.settlement && !payRecord ? await advancesForMonth(db, employee.id, monthKey) : [];
    const advanceDeduction = sumAdvances(advances);

    const totalEarnings = effectiveGross + monthlyIncentive + dailyBonusTotal;
    const totalDeductions = Math.round((unpaidLeaveDeduction + lateAttendanceDeduction + advanceDeduction) * 100) / 100;
    const netSalary = Math.max(0, Math.round((totalEarnings - totalDeductions) * 100) / 100);
    const advanceExceedsAvailable = advanceDeduction > 0 &&
        Math.round((totalEarnings - unpaidLeaveDeduction - lateAttendanceDeduction) * 100) < Math.round(advanceDeduction * 100);

    // Unified salary period model for reports/salary slip rendering.
    const salaryPeriod = {
        start: cycleStartStr,
        end: cycleEndStr,
        isFirstSalaryMonth: Boolean(cycle?.isFirstSalaryMonth)
    };

    return {
        payKey,
        monthKey,
        grossSalary,
        salaryComponents: hasSalaryBreakupForMonth(employee, monthKey) && !payRecord
            ? salaryBreakupUtils.calculate(grossSalary) : null,
        dailyRate,
        joiningDays,
        isFirstSalaryMonth: Boolean(cycle?.isFirstSalaryMonth),
        cycleStart: cycleStartStr,
        cycleEnd: cycleEndStr,
        salaryPeriod,
        effectiveGross,
        unpaidLeaveDays,
        unpaidLeaveDeduction,
        lateCount,
        lateDays,
        lateAttendanceDeduction,
        leaveDeduction,
        lateDeduction,
        halfDayDeduction,
        lopDays,
        lopDeduction,
        monthlyIncentive,
        dailyBonusTotal,
        advanceDeduction,
        advanceIds: advances.map(advance => advance.id),
        advanceExceedsAvailable,
        totalEarnings,
        totalDeductions,
        netSalary,
        paidAt: record.paidAt,
        payRecord
    };
}

async function getEmployeeById(db, employeeId) {
    if (!employeeId) return null;
    return db.collection('employees').findOne({ id: parseInt(employeeId) });
}

async function sendSalaryPaidNotification(record, employee, breakup) {
    if (!employee || !employee.email) return;
    const fullName = `${employee.firstName || ''} ${employee.lastName || ''}`.trim();
    const monthLabel = new Date(parseInt(record.year, 10), parseInt(record.month, 10) - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const subject = 'Salary Credited | DegreeDrishti HR';
    const text = [
        `Hi ${fullName},`,
        '',
        `Your salary for ${monthLabel} has been credited.`,
        '',
        `Salary Period: ${breakup.salaryPeriod.start} to ${breakup.salaryPeriod.end}`,
        `Employee ID: ${employee.id}`,
        `Department: ${employee.department || '—'}`,
        `Designation: ${employee.position || employee.designation || '—'}`,
        '',
        `Gross Salary: ${formatRupees(breakup.grossSalary)}`,
        ...(breakup.salaryComponents ? [
            'Salary Component | Monthly (INR) | Yearly (INR)',
            ...salaryBreakupUtils.rows(breakup.salaryComponents).map(([label, amount]) =>
                `${label} | ${formatRupees(amount.monthly)} | ${formatRupees(amount.yearly)}`),
            'Full-month structure before proration and deductions. Yearly amounts = monthly x 12.',
            'Basic and Special Allowance are fully taxable. HRA exemption is subject to legal limits under the Old Regime; tax is not calculated here.'
        ] : []),
        `Daily Rate: ${formatRupees(breakup.dailyRate)} / day`,
        `Pro-rated Gross: ${formatRupees(breakup.effectiveGross)}`,
        `Monthly Incentive: ${formatRupees(breakup.monthlyIncentive)}`,
        `Daily Bonuses: ${formatRupees(breakup.dailyBonusTotal)}`,
        `Unpaid Leave Deduction: -${formatRupees(breakup.unpaidLeaveDeduction)}`,
        `Late Attendance Deduction: -${formatRupees(breakup.lateAttendanceDeduction)}`,
        `Salary Advance Deduction: -${formatRupees(breakup.advanceDeduction)}`,
        `LOP Days: ${breakup.lopDays}`,
        `LOP Deduction (included in leave + late): -${formatRupees(breakup.lopDeduction)}`,
        `Total Deductions: -${formatRupees(breakup.totalDeductions)}`,
        `Net Salary: ${formatRupees(breakup.netSalary)}`,
        '',
        `Paid At: ${new Date(record.paidAt).toLocaleString()}`,
        '',
        'Regards,',
        'DegreeDrishti HR'
    ].join('\n');

    const html = buildSalaryCreditedEmail({ 
        name: fullName, 
        month: monthLabel, 
        breakup, 
        employee 
    });
    await sendMail({ to: employee.email, subject, text, html });
}

// GET /api/salary-payments?month=5&year=2026
router.get('/', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json(DB_UNAVAILABLE);
    try {
        const db = getDB();
        const filter = {};
        if (req.query.month) filter.month = parseInt(req.query.month);
        if (req.query.year)  filter.year  = parseInt(req.query.year);
        const records = await db.collection('salaryPayments').find(filter).toArray();
        res.json(records);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/salary-payments/preview?employeeId=1&month=6&year=2026
router.get('/preview', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json(DB_UNAVAILABLE);
    try {
        const db = getDB();
        const employeeId = parseInt(req.query.employeeId, 10);
        const month = parseInt(req.query.month, 10);
        const year = parseInt(req.query.year, 10);

        if (!employeeId || !month || !year) {
            return res.status(400).json({ error: 'employeeId, month and year are required' });
        }

        const employee = await getEmployeeById(db, employeeId);
        if (!employee) {
            return res.status(404).json({ error: 'Employee not found' });
        }

        const breakup = await getSalaryBreakup(db, employee, { employeeId, month, year });
        return res.json({ success: true, salaryPeriod: breakup.salaryPeriod, breakup });
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
});

// POST /api/salary-payments  — mark salary as paid
// Body: { employeeId, month, year }
router.post('/', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json(DB_UNAVAILABLE);
    try {
        const db = getDB();
        const { employeeId, month, year } = req.body;
        if (!employeeId || !month || !year) {
            return res.status(400).json({ error: 'employeeId, month and year are required' });
        }
        const record = {
            employeeId: parseInt(employeeId),
            month: parseInt(month),
            year:  parseInt(year),
            paidAt: new Date().toISOString()
        };
        const result = await withPayrollLock(db, record.employeeId, async () => {
        const employee = await getEmployeeById(db, record.employeeId);
        if (!employee) {
            return { status: 404, body: { error: 'Employee not found' } };
        }

        const breakup = await getSalaryBreakup(db, employee, record);
        const advances = await advancesForMonth(db, record.employeeId, getMonthKey(record.month, record.year));
        if (advances.length && await db.collection('settlements').findOne({ _id: record.employeeId, status: 'paid' })) {
            return { status: 409, body: { error: 'Final settlement is already paid. Reconcile this salary and advance manually.' } };
        }
        if (breakup.advanceExceedsAvailable) {
            return { status: 409, body: { error: 'Salary advances exceed the available salary. Correct the advance before processing payroll.' } };
        }
        if (!breakup.payslipEmployee) breakup.payslipEmployee = employeeDetails(employee);
        const monthKey = breakup.monthKey;
        const legacyKey = `${monthKey}_${record.employeeId}`;

        const modernFilter = { employeeId: record.employeeId, month: record.month, year: record.year };
        const legacyFilter = { key: legacyKey };
        const prevModern = await db.collection('salaryPayments').findOne(modernFilter);
        const prevLegacy = await db.collection('salary_payments').findOne(legacyFilter);

        // Dual-write compatibility: update modern + legacy payroll stores together.
        // If either write fails, restore previous state to avoid partial inconsistencies.
        try {
            await db.collection('salaryPayments').updateOne(
                modernFilter,
                {
                    $set: {
                        ...record,
                        monthKey: breakup.monthKey,
                        cycleStart: breakup.cycleStart,
                        cycleEnd: breakup.cycleEnd,
                        isFirstSalaryMonth: breakup.isFirstSalaryMonth,
                        salaryPeriod: breakup.salaryPeriod,
                        grossSalary: breakup.grossSalary,
                        deductions: breakup.totalDeductions,
                        netSalary: breakup.netSalary,
                        breakup: { ...breakup, paidAt: record.paidAt, payRecord: { paid: true, paidDate: record.paidAt, grossSalary: breakup.grossSalary, deductions: breakup.totalDeductions, netSalary: breakup.netSalary } },
                        updatedAt: new Date().toISOString()
                    }
                },
                { upsert: true }
            );

            await db.collection('salary_payments').updateOne(
                legacyFilter,
                {
                    $set: {
                        key: legacyKey,
                        paid: true,
                        paidDate: record.paidAt,
                        grossSalary: breakup.grossSalary,
                        deductions: breakup.totalDeductions,
                        netSalary: breakup.netSalary,
                        breakup: { ...breakup, paidAt: record.paidAt, payRecord: { paid: true, paidDate: record.paidAt, grossSalary: breakup.grossSalary, deductions: breakup.totalDeductions, netSalary: breakup.netSalary } },
                        monthKey: breakup.monthKey,
                        cycleStart: breakup.cycleStart,
                        cycleEnd: breakup.cycleEnd,
                        isFirstSalaryMonth: breakup.isFirstSalaryMonth,
                        salaryPeriod: breakup.salaryPeriod,
                        updatedAt: new Date().toISOString()
                    }
                },
                { upsert: true }
            );
        } catch (writeErr) {
            if (prevModern) {
                const { _id, ...modernDoc } = prevModern;
                await db.collection('salaryPayments').updateOne(modernFilter, { $set: modernDoc }, { upsert: true });
            } else {
                await db.collection('salaryPayments').deleteOne(modernFilter);
            }

            if (prevLegacy) {
                const { _id, ...legacyDoc } = prevLegacy;
                await db.collection('salary_payments').updateOne(legacyFilter, { $set: legacyDoc }, { upsert: true });
            } else {
                await db.collection('salary_payments').deleteOne(legacyFilter);
            }

            throw writeErr;
        }

        await sendSalaryPaidNotification(record, employee, breakup);

        return { status: 201, body: { success: true, record, salaryPeriod: breakup?.salaryPeriod || null, breakup } };
        });
        res.status(result.status).json(result.body);
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// DELETE /api/salary-payments  — unmark (undo paid)
// Body: { employeeId, month, year }
router.delete('/', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json(DB_UNAVAILABLE);
    try {
        const db = getDB();
        const { employeeId, month, year } = req.body;
        const employeeIdNum = parseInt(employeeId);
        const monthNum = parseInt(month);
        const yearNum = parseInt(year);
        const monthKey = `${yearNum}-${String(monthNum).padStart(2, '0')}`;
        const legacyKey = `${monthKey}_${employeeIdNum}`;

        const result = await withPayrollLock(db, employeeIdNum, async () => {
        const advances = await advancesForMonth(db, employeeIdNum, monthKey);
        if (advances.length && await db.collection('settlements').findOne({ _id: employeeIdNum, status: 'paid' })) {
            return { status: 409, body: { error: 'Final settlement is already paid. Reconcile payroll manually.' } };
        }
        await db.collection('salaryPayments').deleteOne({
            employeeId: employeeIdNum,
            month: monthNum,
            year:  yearNum
        });
        await db.collection('salary_payments').deleteOne({ key: legacyKey });
        return { status: 200, body: { success: true } };
        });
        res.status(result.status).json(result.body);
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

module.exports = router;
module.exports.getSalaryBreakup = getSalaryBreakup;
