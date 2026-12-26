const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { getDB, isDBConnected } = require('../db');
const salaryCycleUtils = require('../../salary-cycle-utils');
const { salaryForMonth, buildSalaryChange, withCurrentSalary } = require('../utils/salary-history');
const salaryBreakupUtils = require('../../salary-breakup-utils');
const { withPayrollLock } = require('../utils/salary-advances');

const DB_UNAVAILABLE = { error: 'Database not connected', dbUnavailable: true };
const MAX_SHORT_EMPLOYEE_ID = 999999;

function normalizePayslipDetails(employee) {
    const limits = { gender: 30, pan: 10, location: 100, unit: 100, dateOfBirth: 10 };
    for (const [key, maxLength] of Object.entries(limits)) {
        if (!Object.prototype.hasOwnProperty.call(employee, key)) continue;
        if (typeof employee[key] !== 'string') throw new Error(`${key} must be text`);
        employee[key] = employee[key].trim();
        if (employee[key].length > maxLength) throw new Error(`${key} must be at most ${maxLength} characters`);
    }
    if (employee.pan) {
        employee.pan = employee.pan.toUpperCase();
        if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(employee.pan)) throw new Error('Enter a valid PAN (for example ABCDE1234F)');
    }
    if (employee.dateOfBirth) {
        const date = new Date(`${employee.dateOfBirth}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(employee.dateOfBirth) || Number.isNaN(date.getTime()) ||
            date.toISOString().slice(0, 10) !== employee.dateOfBirth || employee.dateOfBirth > new Date().toISOString().slice(0, 10)) {
            throw new Error('Date of birth must be a valid date that is not in the future');
        }
    }
}

function extractEmployeeIdFromPath(pathname) {
    const match = String(pathname || '').match(/^\/(\d+)(?:\/|$)/);
    return match ? parseInt(match[1], 10) : null;
}

function isEmployeeSelfRequest(req) {
    if (req.auth?.role !== 'employee') return false;
    const pathEmployeeId = extractEmployeeIdFromPath(req.path);
    return Number.isInteger(pathEmployeeId) && pathEmployeeId === parseInt(req.auth.employeeId, 10);
}

// Critical security guard for employee-sensitive APIs.
// Admin can access all routes; employee can only access own record/salary/documents.
router.use((req, res, next) => {
    // Backward compatibility for test harnesses where auth middleware is disabled at app level.
    if (!req.auth) return next();
    if (req.auth.role === 'admin' || req.auth.role === 'hr') return next();
    if (req.auth.role !== 'employee') return res.status(403).json({ error: 'Forbidden' });

    if (req.method === 'GET' && req.path === '/document-types') return next();

    const isSelf = isEmployeeSelfRequest(req);
    if (!isSelf) return res.status(403).json({ error: 'Forbidden' });

    const isSelfProfile = req.method === 'GET' && /^\/\d+$/.test(req.path);
    const isSelfSalaryTillDate = req.method === 'GET' && /^\/\d+\/salary-till-date$/.test(req.path);
    const isSelfDocsRead = req.method === 'GET' && /^\/\d+\/documents$/.test(req.path);
    const isSelfDocsUpload = req.method === 'POST' && /^\/\d+\/documents$/.test(req.path);
    const isSelfDocsDelete = req.method === 'DELETE' && /^\/\d+\/documents\/[^/]+$/.test(req.path);

    if (isSelfProfile || isSelfSalaryTillDate || isSelfDocsRead || isSelfDocsUpload || isSelfDocsDelete) {
        return next();
    }

    return res.status(403).json({ error: 'Forbidden' });
});

// Document types list
const DOCUMENT_TYPES = [
    { key: 'marksheet_10th', label: '10th Marksheet' },
    { key: 'marksheet_12th', label: '12th Marksheet' },
    { key: 'salary_slips', label: 'Salary Slips / Salary Certificate' },
    { key: 'relieving_letter', label: 'Relieving Letter' },
    { key: 'cv_resume', label: 'CV / Resume' },
    { key: 'passport_photos', label: 'Passport-size Photographs' },
    { key: 'age_proof', label: 'Proof of Age' },
    { key: 'address_proof', label: 'Proof of Address' },
    { key: 'pan_card', label: 'PAN Card Copy' },
    { key: 'bank_passbook', label: 'Bank Passbook Copy' }
];

// Multer storage config — files saved to uploads/employee-{id}/
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const employeeId = req.params.id;
        const dir = path.join(__dirname, '..', '..', 'uploads', `employee-${employeeId}`);
        fs.mkdir(dir, { recursive: true }, error => cb(error, dir));
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, `${crypto.randomUUID()}${ext}`);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
    fileFilter: (req, file, cb) => {
        const allowedMimeTypes = [
            'application/pdf',
            'image/jpeg',
            'image/png',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        ];
        const allowedExtensions = ['.pdf', '.jpg', '.jpeg', '.png', '.doc', '.docx'];
        
        // Check MIME type
        if (!allowedMimeTypes.includes(file.mimetype)) {
            return cb(new Error('Invalid file type. Only PDF, images, and Word documents are allowed.'), false);
        }
        
        // Check file extension
        const ext = path.extname(file.originalname).toLowerCase();
        if (!allowedExtensions.includes(ext)) {
            return cb(new Error('Invalid file extension. Only PDF, images, and Word documents are allowed.'), false);
        }
        
        // Sanitize filename to prevent path traversal
        const sanitizedFilename = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
        file.originalname = sanitizedFilename;
        
        cb(null, true);
    }
});

function getDocumentPaths(employeeId, filename) {
    return [
        path.join(__dirname, '..', 'uploads', `employee-${employeeId}`, filename),
        path.join(__dirname, '..', '..', 'uploads', `employee-${employeeId}`, filename)
    ];
}

function removeDocumentFile(employeeId, filename) {
    for (const filePath of getDocumentPaths(employeeId, filename)) {
        try {
            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        } catch (_) { /* non-critical */ }
    }
}

function normalizeDocument(doc) {
    if (!doc) return null;
    return { locked: false, ...doc, locked: !!doc.locked };
}

async function allocateNextEmployeeId(db) {
    const rows = await db.collection('employees').find({}, { projection: { id: 1 } }).toArray();
    const ids = rows
        .map(r => parseInt(r.id, 10))
        .filter(id => Number.isInteger(id) && id >= 1);

    const maxExisting = ids.length > 0 ? Math.max(...ids) : 0;
    const currentSequence = await db.collection('sequences').findOne({ _id: 'employeeId' });
    if (!currentSequence) {
        await db.collection('sequences').insertOne({ _id: 'employeeId', value: maxExisting });
    } else if ((parseInt(currentSequence.value, 10) || 0) < maxExisting) {
        await db.collection('sequences').updateOne(
            { _id: 'employeeId' },
            { $set: { value: maxExisting } }
        );
    }

    await db.collection('sequences').updateOne(
        { _id: 'employeeId' },
        { $inc: { value: 1 } },
        { upsert: true }
    );
    const seqDoc = await db.collection('sequences').findOne({ _id: 'employeeId' });
    const nextId = parseInt(seqDoc?.value, 10) || 1;
    if (nextId > MAX_SHORT_EMPLOYEE_ID) return null;
    return nextId;
}

async function syncEmployeeSequence(db, usedId) {
    const numericId = parseInt(usedId, 10);
    if (!Number.isInteger(numericId) || numericId < 1) return;

    const currentSequence = await db.collection('sequences').findOne({ _id: 'employeeId' });
    if (!currentSequence) {
        await db.collection('sequences').insertOne({ _id: 'employeeId', value: numericId });
        return;
    }

    const currentValue = parseInt(currentSequence.value, 10) || 0;
    if (numericId > currentValue) {
        await db.collection('sequences').updateOne(
            { _id: 'employeeId' },
            { $set: { value: numericId } }
        );
    }
}

// Get all employees
router.get('/', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json(DB_UNAVAILABLE);
    try {
        const db = getDB();
        const employees = await db.collection('employees').find({}).toArray();
        res.json(employees.map(withCurrentSalary));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get document types list
router.get('/document-types', (req, res) => {
    res.json(DOCUMENT_TYPES);
});

// Get employee by ID
router.get('/:id', async (req, res) => {
    try {
        const db = getDB();
        const employee = await db.collection('employees').findOne({ id: parseInt(req.params.id) });
        if (!employee) {
            return res.status(404).json({ error: 'Employee not found' });
        }
        res.json(withCurrentSalary(employee));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// GET /api/employees/:id/salary-till-date
// Calculates salary under centralized monthly cycle policy:
// first salary month is join-date -> month-end, then 1st -> month-end.
// Result is calculated up to today with bonus/incentive adjustments.
router.get('/:id/salary-till-date', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json(DB_UNAVAILABLE);
    try {
        const db = getDB();
        const employeeId = parseInt(req.params.id);
        const employee = await db.collection('employees').findOne({ id: employeeId });
        if (!employee) return res.status(404).json({ error: 'Employee not found' });

        const today = new Date(); today.setHours(0, 0, 0, 0);
        const year = today.getFullYear();
        const month = today.getMonth();
        const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`;

        const monthCycle = salaryCycleUtils.getSalaryCycleForMonth(monthStr, employee.hireDate || null);
        const daysInMonth = monthCycle ? monthCycle.totalDaysInMonth : new Date(year, month + 1, 0).getDate();
        const monthStart = monthCycle ? new Date(monthCycle.monthStart) : new Date(year, month, 1);
        const monthEnd = monthCycle ? new Date(monthCycle.monthEnd) : new Date(year, month + 1, 0);
        monthEnd.setHours(23, 59, 59, 999);

        const gross = salaryForMonth(employee, monthStr);
        const dailyRate = gross / daysInMonth;

        // New policy: salary month is centralized via helper.
        // Joining date affects only the first salary month prorated window.
        let effectiveStart = monthCycle ? new Date(monthCycle.cycleStart) : monthStart;
        let joiningNote = null;
        if (monthCycle?.isFirstSalaryMonth && employee.hireDate) {
            joiningNote = employee.hireDate;
        }

        // Guard against future joining dates in the same month.
        const daysWorked = Math.max(0, Math.floor((today - effectiveStart) / 86400000) + 1);
        const proRatedGross = Math.round(dailyRate * daysWorked * 100) / 100;

        // Unpaid leaves in the period
        const unpaidLeaveTypes = new Set(['Unpaid Leave', 'Maternity Leave', 'Paternity Leave']);
        const leaves = await db.collection('leaves').find({
            employeeId,
            status: 'approved',
            leaveType: { $in: [...unpaidLeaveTypes] }
        }).toArray();

        let unpaidDays = 0;
        for (const leave of leaves) {
            const ls = new Date(leave.startDate + 'T00:00:00');
            const le = new Date(leave.endDate + 'T00:00:00');
            const os = ls < effectiveStart ? effectiveStart : ls;
            const oe = le > today ? today : le;
            if (os <= oe) {
                if (leave.halfDay) unpaidDays += 0.5;
                else {
                    unpaidDays += Math.floor((oe - os) / 86400000) + 1;
                    // Sandwich Sundays on this leave are also unpaid (they follow Monday's type)
                    unpaidDays += leave.sandwichDays || 0;
                }
            }
        }
        const unpaidDeduction = Math.round(unpaidDays * dailyRate * 100) / 100;

        // Monthly incentive (if paid)
        let incentive = 0;
        const monthKey = `${monthStr}_${employeeId}`;
        const incData = await db.collection('monthly_incentives').findOne({ key: monthKey });
        if (incData && incData.paid) incentive = parseFloat(incData.amount) || 0;

        // Daily bonuses this month up to today
        const bonuses = await db.collection('daily_bonuses').find({
            employeeId,
            date: { $gte: `${monthStr}-01`, $lte: today.toISOString().split('T')[0] }
        }).toArray();
        const bonusTotal = bonuses.reduce((s, b) => s + (parseFloat(b.amount) || 0), 0);

        const netPayable = Math.max(0, proRatedGross - unpaidDeduction + incentive + bonusTotal);

        res.json({
            employeeId,
            employeeName: `${employee.firstName} ${employee.lastName}`,
            grossSalary: gross,
            dailyRate: Math.round(dailyRate * 100) / 100,
            daysInMonth,
            daysWorked,
            joiningDate: joiningNote,
            proRatedGross,
            unpaidDays,
            unpaidDeduction,
            incentive,
            bonusTotal,
            netPayable,
            asOfDate: today.toISOString().split('T')[0],
            month: monthStr
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get documents for an employee
router.get('/:id/documents', async (req, res) => {
    try {
        const db = getDB();
        const employee = await db.collection('employees').findOne({ id: parseInt(req.params.id) });
        if (!employee) return res.status(404).json({ error: 'Employee not found' });
        const documents = {};
        for (const [key, doc] of Object.entries(employee.documents || {})) {
            documents[key] = normalizeDocument(doc);
        }
        res.json({ documents });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Upload a document for an employee
router.post('/:id/documents', upload.single('file'), async (req, res) => {
    try {
        const db = getDB();
        const employeeId = parseInt(req.params.id);
        const docType = req.body.docType;

        if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
        if (!docType) {
            removeDocumentFile(employeeId, req.file.filename);
            return res.status(400).json({ error: 'docType is required' });
        }

        const validTypes = DOCUMENT_TYPES.map(d => d.key);
        if (!validTypes.includes(docType)) {
            removeDocumentFile(employeeId, req.file.filename);
            return res.status(400).json({ error: 'Invalid document type' });
        }

        const employee = await db.collection('employees').findOne({ id: employeeId });
        if (!employee) {
            if (req.file?.path) removeDocumentFile(employeeId, req.file.filename);
            return res.status(404).json({ error: 'Employee not found' });
        }

        const existingDoc = normalizeDocument((employee.documents || {})[docType]);
        if (existingDoc?.locked) {
            if (req.file?.path) removeDocumentFile(employeeId, req.file.filename);
            return res.status(423).json({ error: 'Document is locked. Ask admin to unlock it before replacing.' });
        }

        const fileUrl = `/uploads/employee-${employeeId}/${req.file.filename}`;
        const docInfo = {
            filename: req.file.filename,
            originalName: req.file.originalname,
            url: fileUrl,
            uploadedAt: new Date().toISOString(),
            size: req.file.size,
            locked: false,
            lockedAt: null,
            lockedBy: null
        };

        const result = await db.collection('employees').updateOne(
            { id: employeeId },
            { $set: { [`documents.${docType}`]: docInfo } }
        );
        if (result.matchedCount === 0) {
            removeDocumentFile(employeeId, req.file.filename);
            return res.status(404).json({ error: 'Employee not found' });
        }

        if (existingDoc?.filename && existingDoc.filename !== req.file.filename) {
            removeDocumentFile(employeeId, existingDoc.filename);
        }

        res.json({ success: true, document: docInfo });
    } catch (error) {
        if (req.file?.filename) removeDocumentFile(parseInt(req.params.id), req.file.filename);
        res.status(500).json({ error: error.message });
    }
});

// Lock or unlock a document for an employee
router.patch('/:id/documents/:docType/lock', async (req, res) => {
    try {
        const db = getDB();
        const employeeId = parseInt(req.params.id);
        const docType = req.params.docType;
        const locked = req.body?.locked !== false;
        const lockedBy = req.body?.lockedBy || (locked ? 'employee' : 'admin');

        const validTypes = DOCUMENT_TYPES.map(d => d.key);
        if (!validTypes.includes(docType)) return res.status(400).json({ error: 'Invalid document type' });

        const employee = await db.collection('employees').findOne({ id: employeeId });
        if (!employee) return res.status(404).json({ error: 'Employee not found' });

        const existingDoc = normalizeDocument((employee.documents || {})[docType]);
        if (!existingDoc) return res.status(404).json({ error: 'Document not found' });

        const updatedDoc = {
            ...existingDoc,
            locked,
            lockedBy: locked ? lockedBy : null,
            lockedAt: locked ? new Date().toISOString() : null
        };

        await db.collection('employees').updateOne(
            { id: employeeId },
            { $set: { [`documents.${docType}`]: updatedDoc } }
        );

        res.json({ success: true, document: updatedDoc });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete a document for an employee
router.delete('/:id/documents/:docType', async (req, res) => {
    try {
        const db = getDB();
        const employeeId = parseInt(req.params.id);
        const docType = req.params.docType;
        const validTypes = DOCUMENT_TYPES.map(d => d.key);
        if (!validTypes.includes(docType)) return res.status(400).json({ error: 'Invalid document type' });

        const employee = await db.collection('employees').findOne({ id: employeeId });
        if (!employee) return res.status(404).json({ error: 'Employee not found' });

        const doc = normalizeDocument((employee.documents || {})[docType]);
        if (doc?.locked) {
            return res.status(423).json({ error: 'Document is locked. Ask admin to unlock it before deleting.' });
        }
        if (doc) {
            removeDocumentFile(employeeId, doc.filename);
        }

        await db.collection('employees').updateOne(
            { id: employeeId },
            { $unset: { [`documents.${docType}`]: '' } }
        );

        res.json({ success: true, message: 'Document deleted' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Add new employee
router.post('/', async (req, res) => {
    try {
        const db = getDB();
        const employee = req.body;
        try {
            normalizePayslipDetails(employee);
            employee.salary = salaryBreakupUtils.calculate(employee.salary).ctc.monthly;
        } catch (error) {
            return res.status(400).json({ error: error.message });
        }
        employee.salaryBreakupEnabled = true;
        delete employee.salaryHistory;

        let requestedId = parseInt(employee.id, 10);
        if (!Number.isInteger(requestedId) || requestedId < 1 || requestedId > MAX_SHORT_EMPLOYEE_ID) {
            requestedId = await allocateNextEmployeeId(db);
            if (!requestedId) {
                return res.status(400).json({ error: `Employee ID limit reached (${MAX_SHORT_EMPLOYEE_ID})` });
            }
        }
        employee.id = requestedId;

        await syncEmployeeSequence(db, employee.id);
        
        // Check if email already exists
        const existing = await db.collection('employees').findOne({ email: employee.email });
        if (existing) {
            return res.status(400).json({ error: 'Email already exists' });
        }
        const existingId = await db.collection('employees').findOne({ id: employee.id });
        if (existingId) {
            return res.status(400).json({ error: `Employee ID ${employee.id} already exists` });
        }

        // Set initial password = phone number (hashed)
        if (employee.phone) {
            const salt = crypto.randomBytes(32).toString('hex');
            const hash = crypto.scryptSync(employee.phone.trim(), salt, 64).toString('hex');
            employee.passwordHash = hash;
            employee.passwordSalt = salt;
        }
        
        const result = await db.collection('employees').insertOne(employee);
        res.status(201).json({ success: true, employee });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Update employee
router.put('/:id', async (req, res) => {
    try {
        const db = getDB();
        const employeeId = parseInt(req.params.id);
        const updates = { ...req.body };
        try {
            normalizePayslipDetails(updates);
        } catch (error) {
            return res.status(400).json({ error: error.message });
        }

        const existingEmployee = await db.collection('employees').findOne({ id: employeeId });
        if (!existingEmployee) {
            return res.status(404).json({ error: 'Employee not found' });
        }
        
        // Remove _id from updates as it's immutable in MongoDB
        delete updates._id;
        delete updates.salaryHistory;
        delete updates.id;
        if (Object.prototype.hasOwnProperty.call(updates, 'salaryBreakupEnabled') &&
            typeof updates.salaryBreakupEnabled !== 'boolean') {
            return res.status(400).json({ error: 'Salary breakup flag must be a boolean' });
        }
        if (updates.salaryBreakupEnabled === true && !Object.prototype.hasOwnProperty.call(updates, 'salary')) {
            return res.status(400).json({ error: 'Monthly CTC is required to record salary components' });
        }
        if (Object.prototype.hasOwnProperty.call(updates, 'salary')) {
            let history;
            try {
                updates.salary = salaryBreakupUtils.calculate(updates.salary).ctc.monthly;
                history = buildSalaryChange(existingEmployee, updates, req.auth);
            } catch (error) {
                return res.status(400).json({ error: error.message });
            }
            if (history) {
                const effectiveMonth = updates.salaryEffectiveDate.slice(0, 7);
                const [modernPayments, legacyPayments] = await Promise.all([
                    db.collection('salaryPayments').find({ employeeId }).toArray(),
                    db.collection('salary_payments').find({ key: { $regex: `_${employeeId}$` }, paid: true }).toArray()
                ]);
                if (modernPayments.some(payment => `${payment.year}-${String(payment.month).padStart(2, '0')}` >= effectiveMonth) ||
                    legacyPayments.some(payment => payment.key.slice(0, 7) >= effectiveMonth)) {
                    return res.status(409).json({ error: 'Salary change overlaps paid payroll. Choose a later effective month.' });
                }
                updates.salaryHistory = history;
            }
            if (history) updates.salary = Number(updates.salary);
            else delete updates.salary;
        }
        delete updates.salaryEffectiveDate;
        delete updates.salaryChangeReason;
        delete updates.salaryBreakupEnabled;

        if (typeof updates.email === 'string') updates.email = updates.email.trim().toLowerCase();
        if (typeof updates.companyEmail === 'string') updates.companyEmail = updates.companyEmail.trim().toLowerCase();
        if (typeof updates.phone === 'string') updates.phone = updates.phone.trim();
        
        // If email is being updated, check it doesn't already exist for another employee
        if (updates.email) {
            const existing = await db.collection('employees').findOne({ 
                email: updates.email,
                id: { $ne: employeeId }  // Exclude current employee
            });
            if (existing) {
                return res.status(400).json({ error: 'Email already exists' });
            }
        }

        const phoneChanged = typeof updates.phone === 'string' && updates.phone.length > 0 && updates.phone !== (existingEmployee.phone || '').trim();
        if (phoneChanged) {
            const salt = crypto.randomBytes(32).toString('hex');
            const hash = crypto.scryptSync(updates.phone, salt, 64).toString('hex');
            updates.passwordHash = hash;
            updates.passwordSalt = salt;
        }
        
        const result = await db.collection('employees').updateOne(
            { id: employeeId, salary: existingEmployee.salary, salaryHistory: existingEmployee.salaryHistory ?? { $exists: false } },
            { $set: updates }
        );
        if (!result.matchedCount) return res.status(409).json({ error: 'Employee changed during editing. Reload and try again.' });

        res.json({ success: true, message: 'Employee updated' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete employee + cascade-delete all related data
router.delete('/:id', async (req, res) => {
    if (!isDBConnected()) return res.status(503).json(DB_UNAVAILABLE);
    try {
        const db = getDB();
        const employeeId = parseInt(req.params.id);

        const result = await withPayrollLock(db, employeeId, async () => {
        const existing = await db.collection('employees').findOne({ id: employeeId });
        if (!existing) return { status: 404, body: { error: 'Employee not found' } };

        // Cascade deletes — run in parallel for speed
        await Promise.all([
            // Employee record
            db.collection('employees').deleteOne({ id: employeeId }),
            // Leave requests
            db.collection('leaves').deleteMany({ employeeId }),
            // Daily bonuses
            db.collection('daily_bonuses').deleteMany({ employeeId }),
            // Salary advances
            db.collection('salary_advances').deleteMany({ employeeId }),
            db.collection('salaryAdvanceLedgers').updateOne({ _id: employeeId }, { $set: { advances: [] } }),
            // Salary payments (dedicated collection)
            db.collection('salary_payments').deleteMany({ employeeId }),
            // Modern salary payments collection
            db.collection('salaryPayments').deleteMany({ employeeId }),
            // Monthly incentives — key is "${month}_${employeeId}"
            db.collection('monthly_incentives').deleteMany({
                key: { $regex: `_${employeeId}$` }
            }),
            // Salary payments inside incentives collection (same key format)
            db.collection('salary_payments').deleteMany({
                key: { $regex: `_${employeeId}$` }
            }),
            // Admission records
            db.collection('admissions').deleteMany({ employeeId }),
            // Sales aggregates
            db.collection('sales').deleteMany({ employeeId }),
        ]);

        // Remove uploaded documents folder
        const uploadsDir = require('path').join(__dirname, '..', 'uploads', `employee-${employeeId}`);
        try {
            require('fs').rmSync(uploadsDir, { recursive: true, force: true });
        } catch (_) { /* non-critical */ }

        return { status: 200, body: { success: true, message: 'Employee and all related data deleted' } };
        });
        res.status(result.status).json(result.body);
    } catch (error) {
        res.status(error.status || 500).json({ error: error.message });
    }
});

module.exports = router;
