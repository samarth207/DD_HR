/* employee-portal-script.js */
'use strict';

requireEmployee(); // redirect to login.html if not authenticated

const API = API_BASE_URL;
const auth = JSON.parse(localStorage.getItem('hrPortalAuth') || '{}');
const EMP_ID = auth.employeeId;
let employeeProfile = {};
const salaryCycleUtils = window.SalaryCycleUtils;
let isSubmittingMySalesRecord = false;

function isSalesDepartment(department) {
    return String(department || '').trim().toLowerCase().includes('sales');
}

function applyLeaveTypePolicy(profile = {}) {
    const leaveTypeSelect = document.getElementById('leaveType');
    if (!leaveTypeSelect) return;

    const isSalesEmp = isSalesDepartment(profile.department);
    const wfhOption = Array.from(leaveTypeSelect.options).find(opt => opt.value === 'Work From Home');

    if (isSalesEmp && wfhOption) {
        wfhOption.remove();
    }

    if (isSalesEmp && leaveTypeSelect.value === 'Work From Home') {
        leaveTypeSelect.value = 'Unpaid Leave';
    }

    const probationNoticeText = document.getElementById('probationNoticeText');
    if (probationNoticeText && profile.isOnProbation) {
        probationNoticeText.innerHTML = isSalesEmp
            ? 'During your probation period, <strong>Paid Leave</strong> is not available. You may only apply for <strong>Unpaid Leave</strong>.'
            : 'During your probation period, <strong>Paid Leave</strong> is not available. You may only apply for <strong>Unpaid Leave</strong> or <strong>Work From Home</strong>.';
    }
}

// â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function fmt(date) {
    if (!date) return '\u2014';
    const d = new Date(date + (date.includes('T') ? '' : 'T00:00:00'));
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtRupees(n, maximumFractionDigits = 0) {
    n = parseFloat(n) || 0;
    return '\u20B9' + n.toLocaleString('en-IN', { maximumFractionDigits });
}
function dayName(dateStr) {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long' });
}
function calcDays(start, end, isHalfDay = false) {
    if (isHalfDay) return 0.5;
    const s = new Date(start + 'T00:00:00'), e = new Date(end + 'T00:00:00');
    if (isNaN(s) || isNaN(e) || e < s) return 0;
    return Math.floor((e - s) / 86400000) + 1;
}
function monthKey(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
function isBonusVisibleForMonth(dateStr, month) {
    if (!dateStr || !dateStr.startsWith(month)) return false;
    const todayStr = new Date().toISOString().split('T')[0];
    const currentMonth = monthKey(new Date());
    // For current month, show only bonuses up to today. Past months show full month.
    return month === currentMonth ? dateStr <= todayStr : true;
}
function parseDateOnly(dateStr) {
    if (!dateStr) return null;
    const d = new Date(dateStr + 'T00:00:00');
    return Number.isNaN(d.getTime()) ? null : d;
}
function getCycleRangeForMonth(month, hireDate) {
    const cycle = salaryCycleUtils?.getSalaryCycleForMonth(month, hireDate);
    if (!cycle) {
        const [yr, mo] = month.split('-').map(Number);
        const start = new Date(yr, mo - 1, 1);
        const end = new Date(yr, mo, 0);
        end.setHours(23, 59, 59, 999);
        const days = Math.round((end - start) / 86400000) + 1;
        return {
            start,
            end,
            label: 'Calendar month',
            isFirstSalaryMonth: false,
            proratedDays: days,
            workingDays: days
        };
    }

    return {
        start: cycle.cycleStart,
        end: cycle.cycleEnd,
        label: 'Calendar month',
        isFirstSalaryMonth: cycle.isFirstSalaryMonth,
        proratedDays: cycle.proratedDays,
        workingDays: cycle.workingDays
    };
}
function getEmployeeJoinDate(employee) {
    return employee?.hireDate || employee?.joinDate || employee?.joiningDate || employee?.dateOfJoining || '';
}
function isAdmissionVisibleForEmployee(admission, employee) {
    const joinDateValue = getEmployeeJoinDate(employee);
    if (!joinDateValue) return true;
    const joinDate = parseDateOnly(joinDateValue);
    const admissionDate = parseDateOnly(admission?.admissionDate);
    if (!joinDate || !admissionDate) return true;
    return admissionDate >= joinDate;
}
function isJoinedByDate(hireDate, dateStr) {
    if (!hireDate) return true;
    const hire = parseDateOnly(hireDate);
    const current = parseDateOnly(dateStr);
    if (!hire || !current) return true;
    return current >= hire;
}
function statusBadge(s) {
    const map = {
        approved: 'badge-green', rejected: 'badge-red',
        pending: 'badge-amber', cancelled: 'badge-gray'
    };
    return `<span class="badge ${map[s] || 'badge-gray'}">${s}</span>`;
}

function getCurrentIncentiveSlab(achievementRate) {
    if (achievementRate >= 200) return 200;
    if (achievementRate >= 150) return 150;
    if (achievementRate >= 100) return 100;
    return 0;
}

function getMonthEndMotivationData(month, salesTarget, salesAchieved) {
    if (!salesTarget || salesAchieved >= salesTarget) return null;
    const today = new Date();
    const currentMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    if (month !== currentMonth) return null;

    const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const daysRemaining = daysInMonth - today.getDate();
    if (daysRemaining < 0 || daysRemaining > 5) return null;

    const quotes = [
        'A strong finish can still change the whole month.',
        'You are closer than it feels. One more push this week.',
        'Targets are not over until the month is over. Keep going.',
        'A focused final stretch can make the difference.'
    ];
    const quote = quotes[today.getDate() % quotes.length];
    const remainingTarget = Math.max(0, salesTarget - salesAchieved);
    return {
        daysRemaining,
        remainingTarget,
        quote,
        todayKey: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    };
}

function maybeShowMonthEndMotivationOverlay(month, empName, achievementPct, salesTarget, salesAchieved) {
    const motivation = getMonthEndMotivationData(month, salesTarget, salesAchieved);
    if (!motivation) return;

    const storageKey = `month_end_motivation_${EMP_ID}_${month}_${motivation.todayKey}`;
    if (localStorage.getItem(storageKey) === 'shown') return;

    localStorage.setItem(storageKey, 'shown');
    setTimeout(() => {
        showMonthEndMotivationOverlay(empName, achievementPct, motivation.remainingTarget, motivation.daysRemaining, motivation.quote);
    }, 800);
}

function admissionReviewMeta(admission) {
    const parts = [];
    if (Array.isArray(admission.editSummary) && admission.editSummary.length) {
        parts.push(`Edited by admin: ${admission.editSummary.join(', ')}`);
    }
    if (admission.reviewNote) {
        parts.push(admission.reviewNote);
    }
    if (!parts.length) return '';
    return `<div style="margin-top:6px;font-size:11px;line-height:1.45;color:var(--muted);">${parts.map(p => `<div>${p}</div>`).join('')}</div>`;
}

async function apiFetch(path, opts = {}) {
    opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    const r = await fetch(`${API}${path}`, opts);
    if (!r.ok) {
        const errBody = await r.json().catch(() => ({}));
        const err = new Error(errBody.error || r.statusText);
        Object.assign(err, errBody);
        throw err;
    }
    return r.json();
}

function notify(sectionId, msg, type = 'success') {
    showPortalToast(msg, type);

    const el = document.getElementById(sectionId);
    if (!el) return;
    el.innerHTML = `<div class="notify-bar notify-${type}"><i class="fas fa-${type === 'success' ? 'check-circle' : 'exclamation-circle'}"></i>${msg}</div>`;
    setTimeout(() => { el.innerHTML = ''; }, 4000);
}

function ensurePortalToastContainer() {
    let container = document.getElementById('portalToastContainer');
    if (container) return container;

    container = document.createElement('div');
    container.id = 'portalToastContainer';
    container.className = 'portal-toast-container';
    container.setAttribute('aria-live', 'polite');
    container.setAttribute('aria-atomic', 'false');
    document.body.appendChild(container);
    return container;
}

function showPortalToast(msg, type = 'success') {
    if (!msg) return;

    const normalizedType = type === 'error' ? 'error' : 'success';
    const container = ensurePortalToastContainer();
    const toast = document.createElement('div');
    toast.className = `portal-toast ${normalizedType}`;
    toast.innerHTML = `<i class="fas fa-${normalizedType === 'success' ? 'check-circle' : 'exclamation-circle'}"></i><span>${msg}</span>`;
    container.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('show'));

    const dismiss = () => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 220);
    };

    setTimeout(dismiss, 4200);
    toast.addEventListener('click', dismiss);
}

// â”€â”€ Tab navigation â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function showTab(name) {
    document.querySelectorAll('.tab-section').forEach(s => { s.classList.remove('active'); s.style.display = 'none'; });
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
    const section = document.getElementById('section-' + name);
    if (section) { section.classList.add('active'); section.style.display = 'block'; }
    document.getElementById('tab-' + name).classList.add('active');
    if (name === 'calendar')   renderCalendar();
    if (name === 'sales')      loadMySales();
    if (name === 'salary')     { loadSalaryBreakup(); loadSalaryTillDate(); loadSalaryHistory(); loadSalaryChanges(); }
    if (name === 'attendance') loadMyAttendance();
    if (name === 'leaves')     loadProbationStatus();
    if (name === 'documents')  loadMyDocuments();
}

function toggleLeavePolicy() {
    const content = document.getElementById('leavePolicyContent');
    const btn = document.getElementById('toggleLeavePolicyBtn');
    if (!content || !btn) return;
    const isHidden = content.style.display === 'none';
    content.style.display = isHidden ? 'flex' : 'none';
    btn.textContent = isHidden ? 'Hide Policy' : 'Show Policy';
    btn.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
}

function openOverviewSection(name) {
    showTab(name);
}

function overviewCardKey(event, targetSection) {
    if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openOverviewSection(targetSection);
    }
}

function goToSalesForm() {
    showTab('sales');
    // Allow section to render before scrolling to the form card.
    setTimeout(() => {
        const form = document.getElementById('mySalesForm');
        if (!form) return;
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const firstInput = document.getElementById('mySalesCustomerName');
        if (firstInput) firstInput.focus();
    }, 60);
}

// â”€â”€ Profile â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

async function loadProfile() {
    try {
        const me = await apiFetch('/auth/me', {
            headers: { Authorization: `Bearer ${auth.token}` }
        });
        const initials = (me.name || '').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
        document.getElementById('avatarInitials').textContent = initials;
        document.getElementById('topbarName').textContent = me.name || '';
        document.getElementById('topbarRole').textContent = `${me.position || ''} \u00B7 ${me.department || ''}`;
        employeeProfile = { ...employeeProfile, ...me };
        applyLeaveTypePolicy(employeeProfile);
        return me;
    } catch { return {}; }
}

// â”€â”€ Overview â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

async function loadOverview() {
    try {
        const currentMonth = monthKey(new Date());
        const [empData, leavesData, allSalesData, admissions] = await Promise.all([
            apiFetch(`/employees/${EMP_ID}`),
            apiFetch('/leaves'),
            apiFetch('/sales').catch(() => ({})),
            apiFetch(`/admissions?employeeId=${EMP_ID}&month=${currentMonth}`).catch(() => [])
        ]);
        const myLeaves = (leavesData.leaves || leavesData || []).filter(l => l.employeeId === EMP_ID);
        const pending  = myLeaves.filter(l => l.status === 'pending').length;

        document.getElementById('kpiPending').textContent = pending;

        // This month sales record: achieved/target
        const empSales = (allSalesData[currentMonth] || {})[EMP_ID]
            || (allSalesData[currentMonth] || {})[String(EMP_ID)]
            || {};
        const salesTarget = parseInt(empSales.salesTarget, 10) || 0;
        const admissionsList = Array.isArray(admissions)
            ? admissions.filter(admission => isAdmissionVisibleForEmployee(admission, empData))
            : [];
        const achievedSales = admissionsList.filter(a => (a.status || 'approved') === 'approved').length;

        const salesRecordEl = document.getElementById('kpiSalesRecord');
        const salesSubEl = document.getElementById('kpiSalesSub');
        if (salesRecordEl) {
            salesRecordEl.textContent = salesTarget > 0
                ? `${achievedSales}/${salesTarget}`
                : `${achievedSales}/—`;
        }
        if (salesSubEl) {
            salesSubEl.textContent = salesTarget > 0
                ? 'Approved / Target this month'
                : 'Target not set for this month';
        }

        // Recent leaves table
        const recent = [...myLeaves].sort((a, b) => new Date(b.startDate) - new Date(a.startDate)).slice(0, 5);
        const tbody = document.getElementById('recentLeavesBody');
        if (!recent.length) {
            tbody.innerHTML = '<tr><td colspan="5" class="no-data"><i class="fas fa-calendar"></i><br>No leave requests yet</td></tr>';
        } else {
            tbody.innerHTML = recent.map(l => `
                <tr>
                    <td>${l.leaveType || '—'}</td>
                    <td>${fmt(l.startDate)}</td>
                    <td>${fmt(l.endDate)}</td>
                    <td>${calcDays(l.startDate, l.endDate, l.halfDay === true || l.leaveType === 'Half Day')}</td>
                    <td>${statusBadge(l.status)}</td>
                </tr>`).join('');
        }
    } catch (e) {
        console.error('Overview error', e);
    }
}

// â”€â”€ Leaves â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function calcLeaveDays() {
    const s = document.getElementById('leaveStart').value;
    // Employees apply one day at a time — end date always mirrors start date.
    const endEl = document.getElementById('leaveEnd');
    if (endEl) endEl.value = s;
    const info = document.getElementById('leaveDayInfo');
    if (s) {
        const isHalf = document.getElementById('halfDayCheckEmp')?.checked || false;
        info.innerHTML = isHalf ? '<strong>0.5</strong> day selected (half day)' : '<strong>1</strong> day selected';
    } else {
        info.textContent = '';
    }
}

function updateLeaveBalance() { /* balance is static label */ }

function toggleHalfDaySessionEmp() {
    const isChecked = document.getElementById('halfDayCheckEmp')?.checked || false;
    const sessionRow = document.getElementById('halfDaySessionRowEmp');
    if (sessionRow) sessionRow.style.display = isChecked ? 'block' : 'none';
    calcLeaveDays();
}

async function submitLeave(event) {
    event.preventDefault();
    const type  = document.getElementById('leaveType').value;
    const start = document.getElementById('leaveStart').value;
    const end   = document.getElementById('leaveEnd').value;
    const reason = document.getElementById('leaveReason').value;
    const isHalfDay = document.getElementById('halfDayCheckEmp')?.checked || false;
    const halfDaySession = isHalfDay ? (document.getElementById('halfDaySessionEmp')?.value || 'First Half') : null;

    if (isSalesDepartment(employeeProfile.department) && type === 'Work From Home') {
        notify('leaveNotify', 'Work From Home is not available for Sales department employees.', 'error');
        return;
    }

    // Employees can only apply for a single day at a time.
    if (!start) { notify('leaveNotify', 'Please select a leave date.', 'error'); return; }
    if (end && end !== start) { notify('leaveNotify', 'Only single-day leave requests are allowed. Please select one day.', 'error'); return; }
    // Ensure end is always in sync with start
    const endEl2 = document.getElementById('leaveEnd');
    if (endEl2) endEl2.value = start;
    const syncedEnd = start;

    // Overlap check — cannot apply on a date that has an existing non-rejected leave
    try {
        const leavesData = await apiFetch('/leaves');
        const myLeaves = (leavesData.leaves || leavesData || []).filter(l => l.employeeId === EMP_ID && l.status !== 'rejected');
        const newStart = new Date(start + 'T00:00:00');
        const newEnd   = new Date(syncedEnd + 'T00:00:00');
        const overlap = myLeaves.find(l => {
            const ls = new Date(l.startDate + 'T00:00:00');
            const le = new Date(l.endDate   + 'T00:00:00');
            return newStart <= le && newEnd >= ls;
        });
        if (overlap) {
            notify('leaveNotify', `You already have a ${overlap.status} leave request that overlaps with these dates.`, 'error');
            return;
        }
    } catch { /* non-critical */ }

    const btn = document.getElementById('submitLeaveBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Submittingâ€¦';

    try {
        const emp = await apiFetch(`/employees/${EMP_ID}`);
        const leaveData = {
            id: Date.now(),
            employeeId: EMP_ID,
            employeeName: `${emp.firstName} ${emp.lastName}`,
            leaveType: type,
            halfDay: isHalfDay,
            halfDaySession,
            startDate: start,
            endDate: syncedEnd,
            reason,
            status: 'pending',
            appliedDate: new Date().toISOString(),
            createdAt: new Date().toISOString()
        };
        await apiFetch('/leaves', { method: 'POST', body: JSON.stringify(leaveData) });
        notify('leaveNotify', 'Leave request submitted successfully!');
        document.getElementById('leaveForm').reset();
        const halfDaySessionRow = document.getElementById('halfDaySessionRowEmp');
        if (halfDaySessionRow) halfDaySessionRow.style.display = 'none';
        document.getElementById('leaveDayInfo').textContent = '';
        loadLeaveHistory();
        loadOverview();
    } catch (e) {
        if (e && e.probation) {
            notify('leaveNotify', 'You are currently on probation. Only Unpaid Leave or Work From Home is allowed.', 'error');
        } else if (e && e.paidLeaveLimit) {
            notify('leaveNotify', e.message || 'Only 1 paid leave is allowed per monthly salary cycle.', 'error');
        } else {
            notify('leaveNotify', e.message || 'Failed to submit leave request.', 'error');
        }
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Request';
    }
}

async function loadProbationStatus() {
    try {
        const emp = await apiFetch(`/employees/${EMP_ID}`);
        employeeProfile = { ...employeeProfile, ...emp };
        applyLeaveTypePolicy(employeeProfile);
        const notice = document.getElementById('probationNotice');
        if (notice) {
            notice.style.display = emp.isOnProbation ? 'flex' : 'none';
        }
    } catch { /* non-critical */ }
}

async function loadLeaveHistory() {
    const tbody = document.getElementById('leaveHistoryBody');
    try {
        const leavesData = await apiFetch('/leaves');
        const myLeaves = (leavesData.leaves || leavesData || [])
            .filter(l => l.employeeId === EMP_ID)
            .sort((a, b) => new Date(b.startDate) - new Date(a.startDate));

        if (!myLeaves.length) {
            tbody.innerHTML = '<tr><td colspan="6" class="no-data"><i class="fas fa-calendar"></i><br>No leave requests yet</td></tr>';
            return;
        }
        tbody.innerHTML = myLeaves.map(l => {
            const isHalfDay = l.halfDay === true || l.leaveType === 'Half Day';
            const rawDays = calcDays(l.startDate, l.endDate, isHalfDay);
            const sandwichDays = l.sandwichDays || 0;
            const totalDays = rawDays + sandwichDays;
            const sandwichBadge = sandwichDays > 0
                ? `<span style="background:#fde8ff;color:#7c3aed;padding:1px 6px;border-radius:6px;font-size:11px;font-weight:600;margin-left:4px;" title="Includes ${sandwichDays} sandwich day(s)">+${sandwichDays}d sandwich</span>`
                : '';
            return `
            <tr>
                <td>${l.leaveType || '—'}</td>
                <td>${fmt(l.startDate)}</td>
                <td>${fmt(l.endDate)}</td>
                <td>${totalDays}${sandwichBadge}</td>
                <td style="max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${l.reason || '—'}</td>
                <td>${statusBadge(l.status)}</td>
            </tr>`;
        }).join('');
    } catch {
        tbody.innerHTML = '<tr><td colspan="6" class="no-data">Failed to load leave history</td></tr>';
    }
}

// ── Documents ───────────────────────────────────────────────────────────────

let myDocumentTypes = [];
let myDocumentsByType = {};

function fmtFileSize(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function renderMyDocuments() {
    const grid = document.getElementById('myDocsGrid');
    const summary = document.getElementById('myDocsSummary');
    if (!grid || !summary) return;

    const uploadedCount = myDocumentTypes.filter(t => myDocumentsByType[t.key]).length;
    summary.textContent = `${uploadedCount}/${myDocumentTypes.length} document types uploaded`;

    grid.innerHTML = myDocumentTypes.map(t => {
        const doc = myDocumentsByType[t.key];
        const meta = doc
            ? `Uploaded ${fmt(doc.uploadedAt)} • ${fmtFileSize(doc.size)}${doc.locked ? ' • Locked' : ''}`
            : 'Not uploaded yet';

        return `
            <div class="doc-item">
                <h4>${t.label}</h4>
                <div class="doc-meta">${meta}</div>
                <div class="doc-actions">
                    ${doc ? `<button type="button" class="btn-doc" onclick="window.open('${doc.url}', '_blank')"><i class="fas fa-eye"></i> View</button>` : ''}
                    ${doc && !doc.locked ? `<button type="button" class="btn-doc primary" onclick="openMyDocPicker('${t.key}')">
                        <i class="fas fa-upload"></i> ${doc ? 'Replace' : 'Upload'}
                    </button>` : (!doc ? `<button type="button" class="btn-doc primary" onclick="openMyDocPicker('${t.key}')"><i class="fas fa-upload"></i> Upload</button>` : '')}
                    ${doc && !doc.locked ? `<button type="button" class="btn-doc" style="background:#e0f2fe;border-color:#bae6fd;color:#075985;" onclick="lockMyDocument('${t.key}')"><i class="fas fa-lock"></i> Lock</button>` : ''}
                    ${doc && !doc.locked ? `<button type="button" class="btn-doc danger" onclick="deleteMyDocument('${t.key}')"><i class="fas fa-trash"></i> Delete</button>` : ''}
                    ${doc && doc.locked ? `<span class="badge badge-gray" style="align-self:center;">Locked</span>` : ''}
                </div>
            </div>`;
    }).join('');
}

function openMyDocPicker(docType) {
    const input = document.getElementById('myDocFileInput');
    if (!input) return;
    input.value = '';
    input.dataset.docType = docType;
    input.click();
}

async function uploadMyDocument(file, docType) {
    const form = new FormData();
    form.append('file', file);
    form.append('docType', docType);

    const resp = await fetch(`${API}/employees/${EMP_ID}/documents`, {
        method: 'POST',
        body: form
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
        const err = new Error(data.error || 'Upload failed');
        Object.assign(err, data);
        throw err;
    }
    return data;
}

async function lockMyDocument(docType) {
    try {
        await apiFetch(`/employees/${EMP_ID}/documents/${docType}/lock`, {
            method: 'PATCH',
            body: JSON.stringify({ locked: true, lockedBy: 'employee' })
        });
        notify('documentsNotify', 'Document locked. Admin must unlock it before changes can be made.');
        await loadMyDocuments();
    } catch (e) {
        notify('documentsNotify', e.message || 'Failed to lock document.', 'error');
    }
}

async function deleteMyDocument(docType) {
    try {
        await apiFetch(`/employees/${EMP_ID}/documents/${docType}`, { method: 'DELETE' });
        notify('documentsNotify', 'Document deleted successfully.');
        await loadMyDocuments();
    } catch (e) {
        notify('documentsNotify', e.message || 'Failed to delete document.', 'error');
    }
}

async function loadMyDocuments() {
    const grid = document.getElementById('myDocsGrid');
    const summary = document.getElementById('myDocsSummary');
    if (!grid || !summary) return;

    grid.innerHTML = '<div class="no-data" style="padding:26px 10px;"><div class="spinner"></div></div>';
    summary.textContent = 'Loading documents...';

    try {
        const [typesRes, docsRes] = await Promise.all([
            apiFetch('/employees/document-types'),
            apiFetch(`/employees/${EMP_ID}/documents`)
        ]);
        myDocumentTypes = Array.isArray(typesRes) ? typesRes : [];
        myDocumentsByType = (docsRes && docsRes.documents) ? docsRes.documents : {};

        if (!myDocumentTypes.length) {
            grid.innerHTML = '<div class="no-data">No document types configured</div>';
            summary.textContent = '';
            return;
        }
        renderMyDocuments();
    } catch (e) {
        grid.innerHTML = '<div class="no-data">Failed to load documents</div>';
        summary.textContent = '';
        notify('documentsNotify', e.message || 'Failed to load documents.', 'error');
    }
}

// â”€â”€ Calendar â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

let calYear  = new Date().getFullYear();
let calMonth = new Date().getMonth(); // 0-based
let holidays  = [];
let myLeaves  = [];

async function loadCalendarData() {
    try {
        const hRes = await apiFetch('/holidays');
        holidays = hRes.holidays || hRes || [];
    } catch { holidays = []; }
    try {
        const lRes = await apiFetch('/leaves');
        myLeaves = (lRes.leaves || lRes || []).filter(l => l.employeeId === EMP_ID && l.status !== 'rejected');
    } catch { myLeaves = []; }
}

function renderCalendar() {
    const label = document.getElementById('calMonthLabel');
    label.textContent = new Date(calYear, calMonth).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

    const today = new Date(); today.setHours(0,0,0,0);
    const firstDay = new Date(calYear, calMonth, 1).getDay(); // 0=Sun
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

    // Build holiday set for this month
    const holidaySet = {};
    holidays.forEach(h => {
        const d = new Date(h.date + 'T00:00:00');
        if (d.getFullYear() === calYear && d.getMonth() === calMonth) {
            holidaySet[d.getDate()] = h.name || 'Holiday';
        }
    });

    // Build my-leave set
    const leaveSet = new Set();
    myLeaves.forEach(l => {
        const s = new Date(l.startDate + 'T00:00:00');
        const e = new Date(l.endDate   + 'T00:00:00');
        for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
            if (d.getFullYear() === calYear && d.getMonth() === calMonth) leaveSet.add(d.getDate());
        }
    });

    const DAY_NAMES = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    let html = DAY_NAMES.map(d => `<div class="cal-day-name">${d}</div>`).join('');

    // Empty cells before 1st
    for (let i = 0; i < firstDay; i++) html += '<div class="cal-day empty"></div>';

    for (let day = 1; day <= daysInMonth; day++) {
        const thisDate = new Date(calYear, calMonth, day); thisDate.setHours(0,0,0,0);
        const dow = thisDate.getDay();
        let cls = 'cal-day';
        if (thisDate.getTime() === today.getTime()) cls += ' today';
        if (holidaySet[day]) cls += ' holiday';
        else if (leaveSet.has(day)) cls += ' my-leave';
        else if (dow === 0) cls += ' sunday';

        const title = holidaySet[day] ? holidaySet[day] : (leaveSet.has(day) ? 'My Leave' : '');
        html += `<div class="${cls}" title="${title}">${day}</div>`;
    }

    document.getElementById('calGrid').innerHTML = html;

    // Upcoming holidays table
    const now = new Date(); now.setHours(0,0,0,0);
    const upcoming = holidays
        .filter(h => new Date(h.date + 'T00:00:00') >= now)
        .sort((a, b) => new Date(a.date) - new Date(b.date))
        .slice(0, 8);

    const htbody = document.getElementById('upcomingHolidaysBody');
    htbody.innerHTML = upcoming.length
        ? upcoming.map(h => `
            <tr>
                <td style="font-weight:600;">${h.name}</td>
                <td>${fmt(h.date)}</td>
                <td>${dayName(h.date)}</td>
                <td><span class="badge badge-amber">${h.type || 'Public'}</span></td>
            </tr>`).join('')
        : '<tr><td colspan="4" class="no-data"><i class="fas fa-check-circle"></i><br>No upcoming holidays</td></tr>';
}

function calPrev() { calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } renderCalendar(); }
function calNext() { calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } renderCalendar(); }

// â”€â”€ Sales â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

let mySalesUniversities = [];
let mySalesCoursesByUniversity = new Map();
let mySalesHandlersInitialized = false;
let mySalesLiveCalculation = null;
let mySalesInstallmentStatuses = {};
let mySalesInstallmentDiscounts = {};

function parseSalesNumber(value) {
    const num = Number(value);
    return Number.isFinite(num) ? num : 0;
}

function normalizeSalesAdmissionType(value) {
    const raw = String(value || '').trim().toLowerCase();
    if (raw === 'annual') return 'yearly';
    if (raw === 'semester') return 'semester-wise';
    return raw;
}

function getSalesRecommendedDiscountType(admissionType) {
    const normalized = normalizeSalesAdmissionType(admissionType);
    if (normalized === 'yearly') return 'yearly';
    if (normalized === 'semester-wise') return 'semester';
    return 'whole-fees';
}

function getAdmissionCreditedRevenue(admission) {
    const raw = parseFloat(admission?.creditedRevenue ?? admission?.revenue);
    return Number.isFinite(raw) ? raw : 0;
}

function getMySalesInstallmentStatus(installmentNumber) {
    return mySalesInstallmentStatuses[Number(installmentNumber)] === 'paid' ? 'paid' : 'pending';
}

function getMySalesInstallmentDiscounts() {
    const inputs = document.querySelectorAll('[data-my-installment-discount]');
    if (!inputs.length) return {};

    const discounts = {};
    inputs.forEach((input) => {
        const key = Number(input.getAttribute('data-my-installment-discount'));
        if (!Number.isFinite(key) || key < 1) return;
        discounts[key] = parseSalesNumber(input.value);
    });
    return discounts;
}

function getFirstInstallmentRevenue(calculation) {
    const firstInstallment = Array.isArray(calculation?.installments) ? calculation.installments[0] : null;
    const creditedRevenue = parseSalesNumber(firstInstallment?.calculatedFees);
    if (creditedRevenue > 0) return creditedRevenue;
    return parseSalesNumber(calculation?.summary?.totalFeesPayable);
}

function syncMySalesDiscountMode(discountType) {
    const group = document.getElementById('mySalesDiscountPercentGroup');
    if (!group) return;
    group.style.display = (discountType === 'yearly' || discountType === 'semester') ? 'none' : '';
}

function resetMySalesCourseSnapshot() {
    document.getElementById('mySalesCourse').value = '';
    document.getElementById('mySalesCourse').disabled = true;
    document.getElementById('mySalesCourse').innerHTML = '<option value="">Select course...</option>';
    document.getElementById('mySalesDuration').value = '';
    document.getElementById('mySalesDurationRaw').value = '';
    document.getElementById('mySalesTotalFees').value = '';
    document.getElementById('mySalesTotalFeesRaw').value = '';
    document.getElementById('mySalesRevenue').value = '';
    mySalesInstallmentStatuses = {};
    mySalesInstallmentDiscounts = {};
    renderMySalesLiveCalculation(null);
}

async function fetchMySalesUniversities() {
    if (mySalesUniversities.length) return mySalesUniversities;
    const payload = await apiFetch('/universities/dropdown?limit=100');
    mySalesUniversities = Array.isArray(payload?.data) ? payload.data : [];
    return mySalesUniversities;
}

async function fetchMySalesCourses(universityId) {
    const key = String(universityId || '').trim();
    if (!key) return [];
    if (mySalesCoursesByUniversity.has(key)) return mySalesCoursesByUniversity.get(key);

    const payload = await apiFetch(`/courses/dropdown?universityId=${encodeURIComponent(key)}&limit=200`);
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    mySalesCoursesByUniversity.set(key, rows);
    return rows;
}

async function populateMySalesUniversityDropdown() {
    const select = document.getElementById('mySalesUniversity');
    select.innerHTML = '<option value="">Select university...</option>';

    const rows = await fetchMySalesUniversities();
    rows.forEach((row) => {
        if (!row?._id) return;
        const option = document.createElement('option');
        option.value = String(row._id);
        option.textContent = row.code ? `${row.name} (${row.code})` : row.name;
        option.dataset.universityName = row.name || '';
        select.appendChild(option);
    });
}

async function populateMySalesCourseDropdown(universityId) {
    const select = document.getElementById('mySalesCourse');
    select.innerHTML = '<option value="">Select course...</option>';
    select.disabled = true;

    const key = String(universityId || '').trim();
    if (!key) {
        resetMySalesCourseSnapshot();
        return;
    }

    const rows = await fetchMySalesCourses(key);
    rows.forEach((row) => {
        const option = document.createElement('option');
        option.value = String(row._id);
        option.textContent = row.code ? `${row.name} (${row.code})` : row.name;
        option.dataset.courseName = row.name || '';
        option.dataset.universityName = row.universityName || '';
        option.dataset.duration = String(row.duration ?? '');
        option.dataset.totalFees = String(row.totalFees ?? '');
        select.appendChild(option);
    });
    select.disabled = rows.length === 0;
}

function setMySalesCourseSnapshot(courseOption) {
    if (!courseOption || !courseOption.value) {
        document.getElementById('mySalesDuration').value = '';
        document.getElementById('mySalesDurationRaw').value = '';
        document.getElementById('mySalesTotalFees').value = '';
        document.getElementById('mySalesTotalFeesRaw').value = '';
        document.getElementById('mySalesRevenue').value = '';
        mySalesInstallmentStatuses = {};
        mySalesInstallmentDiscounts = {};
        renderMySalesLiveCalculation(null);
        return;
    }

    const duration = parseSalesNumber(courseOption.dataset.duration);
    const totalFees = parseSalesNumber(courseOption.dataset.totalFees);
    document.getElementById('mySalesDuration').value = duration ? String(duration) : '';
    document.getElementById('mySalesDurationRaw').value = duration ? String(duration) : '';
    document.getElementById('mySalesTotalFees').value = totalFees ? fmtRupees(totalFees) : '';
    document.getElementById('mySalesTotalFeesRaw').value = totalFees ? String(totalFees) : '';
    mySalesInstallmentStatuses = {};
    mySalesInstallmentDiscounts = {};
    recalculateMySalesLiveFees();
}

function getMySalesLiveInputs() {
    const admissionType = normalizeSalesAdmissionType(document.getElementById('mySalesType').value);
    const discountType = String(document.getElementById('mySalesDiscountType').value || '').trim().toLowerCase();
    const useInstallmentDiscounts = discountType === 'yearly' || discountType === 'semester';

    return {
        admissionType,
        discountType,
        discountPercent: useInstallmentDiscounts ? 0 : parseSalesNumber(document.getElementById('mySalesDiscountPercent').value),
        duration: parseSalesNumber(document.getElementById('mySalesDurationRaw').value),
        totalFees: parseSalesNumber(document.getElementById('mySalesTotalFeesRaw').value),
        installmentDiscounts: useInstallmentDiscounts ? getMySalesInstallmentDiscounts() : undefined
    };
}

function renderMySalesValidation(calculation) {
    const box = document.getElementById('mySalesCalcValidation');
    const errors = Array.isArray(calculation?.validation?.errors) ? calculation.validation.errors : [];
    if (!errors.length) {
        box.style.display = 'none';
        box.innerHTML = '';
        return;
    }
    box.style.display = 'block';
    box.innerHTML = errors.map((err) => `<div>${err}</div>`).join('');
}

function renderMySalesLiveCalculation(calculation) {
    const actualFees = document.getElementById('mySalesActualFees');
    const totalDiscount = document.getElementById('mySalesTotalDiscount');
    const payable = document.getElementById('mySalesPayableFees');
    const credited = document.getElementById('mySalesCreditedRevenue');
    const outstanding = document.getElementById('mySalesOutstandingFees');
    const revenueInput = document.getElementById('mySalesRevenue');
    const tableBody = document.getElementById('mySalesInstallmentBody');

    const summary = calculation?.summary || {
        actualFees: 0,
        totalDiscount: 0,
        totalFeesPayable: 0,
        outstandingFees: 0
    };
    const creditedRevenue = getFirstInstallmentRevenue(calculation);

    actualFees.textContent = fmtRupees(summary.actualFees || 0);
    totalDiscount.textContent = fmtRupees(summary.totalDiscount || 0);
    payable.textContent = fmtRupees(summary.totalFeesPayable || 0);
    credited.textContent = fmtRupees(creditedRevenue || 0);
    outstanding.textContent = fmtRupees(summary.outstandingFees || 0);
    revenueInput.value = creditedRevenue ? fmtRupees(creditedRevenue) : '';

    renderMySalesValidation(calculation);
    syncMySalesDiscountMode(calculation?.discountType);

    if (!calculation?.installments?.length) {
        tableBody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:10px;">Select university and course to preview</td></tr>';
        return;
    }

    tableBody.innerHTML = calculation.installments.map((item) => {
        const status = getMySalesInstallmentStatus(item.installmentNumber);
        const isPaid = status === 'paid';
        const isInstallmentMode = calculation.discountType === 'yearly' || calculation.discountType === 'semester';
        return `
            <tr>
                <td>${item.installmentNumber}</td>
                <td>${item.installmentName}</td>
                <td>${fmtRupees(item.originalFees)}</td>
                <td>${isInstallmentMode ? `
                    <div class="installment-discount-cell">
                        <input type="number" class="installment-discount-input" data-my-installment-discount="${item.installmentNumber}" min="0" max="100" step="0.01" value="${parseSalesNumber(item.discountPercent)}" ${isPaid ? 'disabled' : ''} oninput="recalculateMySalesLiveFees()">
                        <span style="font-size:11px;color:var(--muted);">%</span>
                    </div>
                ` : `${item.discountPercent}% (${fmtRupees(item.discountAmount)})`}</td>
                <td><strong>${fmtRupees(item.calculatedFees)}</strong></td>
                <td><span class="badge ${isPaid ? 'badge-green' : 'badge-amber'}" style="font-size:10px;">${isPaid ? 'Paid' : 'Pending'}</span></td>
                <td>${isPaid
                    ? `<button type="button" class="edit-fee-action-btn secondary" onclick="markMySalesInstallmentPending(${item.installmentNumber})">Undo</button>`
                    : `<button type="button" class="edit-fee-action-btn primary" onclick="markMySalesInstallmentPaid(${item.installmentNumber})">Mark Paid</button>`}
                </td>
            </tr>`;
    }).join('');
}

function recalculateMySalesLiveFees() {
    if (!window.SalesFeeCalculator || typeof window.SalesFeeCalculator.buildLiveFeeCalculation !== 'function') return;

    mySalesInstallmentDiscounts = getMySalesInstallmentDiscounts();
    const inputs = getMySalesLiveInputs();
    mySalesLiveCalculation = window.SalesFeeCalculator.buildLiveFeeCalculation({
        ...inputs,
        installmentDiscounts: (inputs.discountType === 'yearly' || inputs.discountType === 'semester')
            ? mySalesInstallmentDiscounts
            : undefined
    });
    renderMySalesLiveCalculation(mySalesLiveCalculation);
}

function markMySalesInstallmentPaid(installmentNumber) {
    mySalesInstallmentStatuses[Number(installmentNumber)] = 'paid';
    renderMySalesLiveCalculation(mySalesLiveCalculation);
}

function markMySalesInstallmentPending(installmentNumber) {
    mySalesInstallmentStatuses[Number(installmentNumber)] = 'pending';
    renderMySalesLiveCalculation(mySalesLiveCalculation);
}

function markAllMySalesInstallmentsPaid() {
    if (!mySalesLiveCalculation?.installments?.length) return;
    mySalesLiveCalculation.installments.forEach((item) => {
        mySalesInstallmentStatuses[item.installmentNumber] = 'paid';
    });
    renderMySalesLiveCalculation(mySalesLiveCalculation);
}

function buildMySalesInstallmentsPayload() {
    if (!mySalesLiveCalculation?.installments?.length) return [];

    return mySalesLiveCalculation.installments.map((item) => {
        const status = getMySalesInstallmentStatus(item.installmentNumber);
        const isPaid = status === 'paid';
        return {
            installmentNumber: item.installmentNumber,
            installmentName: item.installmentName,
            discountPercent: item.discountPercent,
            originalFees: item.originalFees,
            calculatedFees: item.calculatedFees,
            remainingFees: isPaid ? 0 : item.calculatedFees,
            feesPaid: isPaid ? item.calculatedFees : 0,
            status
        };
    });
}

async function initializeMySalesForm() {
    if (mySalesHandlersInitialized) return;

    const universitySelect = document.getElementById('mySalesUniversity');
    const courseSelect = document.getElementById('mySalesCourse');
    const typeSelect = document.getElementById('mySalesType');
    const discountTypeSelect = document.getElementById('mySalesDiscountType');
    const discountPercentInput = document.getElementById('mySalesDiscountPercent');
    document.getElementById('mySalesAdmissionYear').value = String(new Date().getFullYear());

    universitySelect.addEventListener('change', async function() {
        try {
            await populateMySalesCourseDropdown(this.value);
        } catch (error) {
            notify('salesNotify', 'Failed to load courses for selected university.', 'error');
        }
    });

    courseSelect.addEventListener('change', function() {
        const selected = this.options[this.selectedIndex];
        setMySalesCourseSnapshot(selected);
    });

    typeSelect.addEventListener('change', function() {
        discountTypeSelect.value = getSalesRecommendedDiscountType(this.value);
        syncMySalesDiscountMode(discountTypeSelect.value);
        recalculateMySalesLiveFees();
    });

    discountTypeSelect.addEventListener('change', function() {
        syncMySalesDiscountMode(this.value);
        recalculateMySalesLiveFees();
    });

    discountPercentInput.addEventListener('input', recalculateMySalesLiveFees);

    try {
        await populateMySalesUniversityDropdown();
    } catch (error) {
        notify('salesNotify', 'Failed to load university master data.', 'error');
    }

    mySalesHandlersInitialized = true;
    syncMySalesDiscountMode(discountTypeSelect.value);
    renderMySalesLiveCalculation(null);
}

function initSalesMonths() {
    const sel = document.getElementById('salesMonthFilter');
    sel.innerHTML = '';
    const now = new Date();
    for (let i = 0; i < 12; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = monthKey(d);
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
        sel.appendChild(opt);
    }
}

async function loadMySales() {
    const month = document.getElementById('salesMonthFilter').value;
    const tbody = document.getElementById('salesHistoryBody');
    const kpiDiv = document.getElementById('salesKPIs');
            tbody.innerHTML = '<tr><td colspan="11" class="no-data"><div class="spinner"></div></td></tr>';

    try {
        const [currentEmployee, data, config, allSalesData, admissions] = await Promise.all([
            apiFetch(`/employees/${EMP_ID}`).catch(() => null),
            apiFetch('/incentives/data'),
            apiFetch('/incentives/config').catch(() => ({})),
            apiFetch('/sales').catch(() => ({})),
            apiFetch(`/admissions?employeeId=${EMP_ID}&month=${month}`).catch(() => [])
        ]);
        const allBonuses   = (data.dailyBonuses || []).filter(b => b.employeeId === EMP_ID || b.employeeId === String(EMP_ID));
        const monthBonuses = allBonuses.filter(b => isBonusVisibleForMonth(b.date || '', month));

        const totalBonuses    = monthBonuses.reduce((s, b) => s + (parseFloat(b.amount) || 0), 0);
        const admList = Array.isArray(admissions)
            ? admissions.filter(admission => isAdmissionVisibleForEmployee(admission, currentEmployee))
            : [];
        const approvedAdmList = admList.filter(a => (a.status || 'approved') === 'approved');
        const approvedAdmissions = approvedAdmList.length;
        const pendingAdmissions = admList.filter(a => (a.status || 'pending') === 'pending').length;
        const totalAdmissions = approvedAdmissions;

        // Monthly sales/revenue target from sales tracking
        const empSales      = (allSalesData[month] || {})[EMP_ID] || (allSalesData[month] || {})[String(EMP_ID)] || {};
        const salesTarget   = empSales.salesTarget    || 0;
        const revTarget     = empSales.revenueTarget  || 0;
        // Source of truth for achieved values is approved admissions list.
        const salesAchieved = approvedAdmissions;
        const revAchieved   = approvedAdmList.reduce((sum, a) => sum + getAdmissionCreditedRevenue(a), 0);

        // Monthly incentive — if already PAID use locked DB amount, else always recalculate live
        const monthlyKey     = `${month}_${EMP_ID}`;
        const monthlyInc     = (data.monthlyIncentives || {})[monthlyKey];
        const monthlyIncPaid = monthlyInc?.paid || false;
        let monthlyIncAmount  = 0;
        if (monthlyIncPaid) {
            // Already paid — use the locked stored amount
            monthlyIncAmount = parseFloat(monthlyInc.amount) || 0;
        } else {
            // Not paid — recalculate live from slabs so deletions/changes are reflected
            let achievementRate = 0;
            if (salesTarget > 0)       achievementRate = salesAchieved / salesTarget * 100;
            else if (revTarget > 0)    achievementRate = revAchieved   / revTarget   * 100;
            if (achievementRate >= 100) {
                const slabs = (config && config.slabs) ? config.slabs : {};
                const pct = achievementRate >= 200 ? (slabs[200] || 0)
                          : achievementRate >= 150 ? (slabs[150] || 0)
                          :                          (slabs[100] || 0);
                monthlyIncAmount = Math.round(revAchieved * pct / 100);
            }
        }

        // Refresh navbar piggy bank whenever sales tab loads
        updatePiggyBank(monthlyIncAmount, monthlyIncPaid);

        kpiDiv.innerHTML = `
            <div class="kpi"><div class="kpi-label">This Month Bonus</div><div class="kpi-value" style="color:var(--green);">${fmtRupees(totalBonuses)}</div><div class="kpi-sub">Daily bonuses earned</div></div>
            <div class="kpi"><div class="kpi-label">Approved Admissions</div><div class="kpi-value">${totalAdmissions}</div><div class="kpi-sub">Counted in targets</div></div>
            ${pendingAdmissions > 0 ? `<div class="kpi"><div class="kpi-label">Pending Review</div><div class="kpi-value" style="color:var(--amber);">${pendingAdmissions}</div><div class="kpi-sub">Waiting for admin approval</div></div>` : ''}
            ${revAchieved > 0 ? `<div class="kpi"><div class="kpi-label">Revenue This Month</div><div class="kpi-value" style="color:var(--primary);">${fmtRupees(revAchieved)}</div><div class="kpi-sub">Achieved</div></div>` : ''}
            ${monthlyIncAmount > 0 ? `<div class="kpi"><div class="kpi-label">Monthly Incentive</div><div class="kpi-value" style="color:var(--amber);">${fmtRupees(monthlyIncAmount)}</div><div class="kpi-sub">${monthlyIncPaid ? '<span class="badge badge-green" style="font-size:10px;">Paid</span>' : '<span class="badge badge-amber" style="font-size:10px;">Pending</span>'}</div></div>` : ''}`;

        // Build target card
        const courseRewards = config.courseRewards || {};
        const slabs         = config.slabs         || {};

        // Achievement % for target bar (admissions only; revenue target removed)
        let achievePct = 0, targetLabel = '', targetValue = '', achievedValue = '';
        if (salesTarget > 0) {
            achievePct    = Math.min(Math.round((salesAchieved / salesTarget) * 100), 200);
            targetLabel   = 'Admissions Target';
            targetValue   = `${salesTarget} admissions`;
            achievedValue = `${salesAchieved} achieved`;
        }
        const barColor = achievePct >= 200 ? '#16a34a' : achievePct >= 150 ? '#059669' : achievePct >= 100 ? '#2563eb' : achievePct >= 50 ? '#d97706' : '#dc2626';

        // Build slab rows
        const slabThresholds = [100, 150, 200];
        const currentSlab = getCurrentIncentiveSlab(achievePct);
        const slabRows = slabThresholds
            .filter(t => slabs[t] !== undefined)
            .map(t => {
                const isCurrent = currentSlab === t;
                return `<tr style="${isCurrent ? 'background:#ecfeff;' : ''}"><td><span class="badge badge-${t >= 200 ? 'green' : t >= 150 ? 'amber' : 'blue'}">${t}%+</span>${isCurrent ? ' <span style="font-size:10px;color:#0f766e;font-weight:700;">Current</span>' : ''}</td><td style="font-weight:700;">${slabs[t]}% of revenue</td></tr>`;
            })
            .join('');
        const slabStatusLabel = currentSlab
            ? `${currentSlab}% slab`
            : (salesTarget > 0 || revTarget > 0 ? 'Below 100% slab' : 'No active slab');
        const monthEndMotivation = '';

        const targetCard = document.getElementById('salesTargetCard');
        const targetInfo = document.getElementById('salesTargetInfo');
        if (targetCard) {
            targetCard.style.display = '';
            targetInfo.innerHTML = `
                <div class="info-grid">
                    <div class="info-block">
                        <div class="info-block-title"><i class="fas fa-bullseye" style="margin-right:5px;color:var(--primary);"></i>Monthly Target</div>
                        ${(salesTarget > 0 || revTarget > 0) ? `
                        <div style="font-size:20px;font-weight:800;color:var(--primary);margin-bottom:4px;">${targetValue}</div>
                        <div style="font-size:12px;color:var(--muted);margin-bottom:10px;">${achievedValue}</div>
                        <div style="background:var(--border);border-radius:6px;height:8px;overflow:hidden;margin-bottom:6px;">
                            <div style="height:100%;width:${Math.min(achievePct,100)}%;background:${barColor};border-radius:6px;transition:width .4s;"></div>
                        </div>
                        <div style="font-size:12px;font-weight:700;color:${barColor};">${achievePct}% achieved</div>
                        ` : `<div style="font-size:13px;color:var(--muted);">No target set for this month</div>`}
                    </div>
                    ${revAchieved > 0 ? `
                    <div class="info-block">
                        <div class="info-block-title"><i class="fas fa-coins" style="margin-right:5px;color:var(--primary);"></i>Revenue This Month</div>
                        <div style="font-size:22px;font-weight:800;color:var(--primary);margin-bottom:4px;">${fmtRupees(revAchieved)}</div>
                    </div>` : ''}
                    ${(courseRewards.onetime || courseRewards.annual || courseRewards.semester) ? `
                    <div class="info-block">
                        <div class="info-block-title"><i class="fas fa-graduation-cap" style="margin-right:5px;color:var(--primary);"></i>Today's Per Admission Earnings</div>
                        <div style="display:flex;flex-direction:column;gap:6px;font-size:13px;">
                            <div style="display:flex;justify-content:space-between;"><span style="color:var(--muted);">One-Time Course</span> <strong style="color:#16a34a;">${fmtRupees(courseRewards.onetime || 0)}</strong></div>
                            <div style="display:flex;justify-content:space-between;"><span style="color:var(--muted);">Annual Course</span>   <strong style="color:#16a34a;">${fmtRupees(courseRewards.annual   || 0)}</strong></div>
                            <div style="display:flex;justify-content:space-between;"><span style="color:var(--muted);">Semester Course</span> <strong style="color:#16a34a;">${fmtRupees(courseRewards.semester || 0)}</strong></div>
                        </div>
                    </div>` : ''}
                    <div class="info-block info-block-wide">
                        <div class="info-block-title"><i class="fas fa-trophy" style="margin-right:5px;color:var(--primary);"></i>Monthly Incentive Slabs</div>
                        <div style="font-size:12px;font-weight:700;color:${currentSlab ? '#0f766e' : '#b45309'};margin-bottom:10px;">Current position: ${slabStatusLabel}</div>
                        <div style="overflow-x:auto;">
                            <table class="mini-table">
                                <thead><tr><th>Achievement</th><th>Incentive</th></tr></thead>
                                <tbody>${slabRows || '<tr><td colspan="2" style="color:var(--muted);text-align:center;">No slabs configured</td></tr>'}</tbody>
                            </table>
                        </div>
                        <div style="font-size:11px;color:var(--muted);margin-top:8px;"><i class="fas fa-info-circle"></i> Incentive % is applied on monthly revenue achieved. Eligible when 100% of target is met.</div>
                        ${monthEndMotivation}
                    </div>
                    ${monthlyIncAmount > 0 ? `
                    <div class="info-block">
                        <div class="info-block-title"><i class="fas fa-star" style="margin-right:5px;color:var(--amber);"></i>This Month's Incentive</div>
                        <div style="font-size:22px;font-weight:800;color:#d97706;margin-bottom:4px;">${fmtRupees(monthlyIncAmount)}</div>
                        <div>${monthlyIncPaid ? '<span class="badge badge-green"><i class="fas fa-check"></i> Credited</span>' : '<span class="badge badge-amber"><i class="fas fa-clock"></i> Pending</span>'}</div>
                    </div>` : ''}
                    <div class="info-block">
                        <div class="info-block-title"><i class="fas fa-calendar-check" style="margin-right:5px;color:var(--primary);"></i>This Month Summary</div>
                        <div style="display:flex;flex-direction:column;gap:6px;font-size:13px;">
                            <div style="display:flex;justify-content:space-between;"><span style="color:var(--muted);">Approved admissions</span> <strong>${totalAdmissions}</strong></div>
                            <div style="display:flex;justify-content:space-between;"><span style="color:var(--muted);">Daily bonuses earned</span> <strong style="color:#16a34a;">${fmtRupees(totalBonuses)}</strong></div>
                        </div>
                    </div>
                </div>`;
        }

        // 🎉 Show congratulations after every new admission that keeps/pushes target at/above 100%
        if (achievePct >= 100 && salesTarget > 0) {
            const countKey = `congrats_count_${month}_${EMP_ID}`;
            const lastSeen = parseInt(sessionStorage.getItem(countKey) || '0', 10);
            if (totalAdmissions > lastSeen) {
                sessionStorage.setItem(countKey, String(totalAdmissions));
                const empName = document.getElementById('empName')?.textContent?.trim() || 'Superstar';
                setTimeout(() => showCongratsOverlay(empName, achievePct, monthlyIncAmount), 800);
            }
        } else if (salesTarget > 0) {
            const empName = document.getElementById('empName')?.textContent?.trim() || 'Superstar';
            maybeShowMonthEndMotivationOverlay(month, empName, achievePct, salesTarget, salesAchieved);
        }

        // Render admission records table
        if (!admList.length) {
            tbody.innerHTML = '<tr><td colspan="11" class="no-data"><i class="fas fa-graduation-cap"></i><br>No admissions recorded for this month</td></tr>';
            return;
        }

        const typeLabel = {
            'one-time': 'One-Time',
            yearly: 'Yearly',
            'semester-wise': 'Semester-Wise',
            semester: 'Semester (Legacy)',
            annual: 'Annual (Legacy)'
        };
        const typeBadge = {
            'one-time': 'badge-blue',
            yearly: 'badge-green',
            'semester-wise': 'badge-amber',
            semester: 'badge-amber',
            annual: 'badge-green'
        };

        tbody.innerHTML = admList
            .sort((a, b) => new Date(b.admissionDate) - new Date(a.admissionDate))
            .map(a => `<tr>
                <td>${fmt(a.admissionDate)}</td>
                <td style="color:var(--muted);font-size:12px;white-space:nowrap;">${a.admissionYear ?? 'Unallocated'} / ${a.admissionDrive || 'Unallocated'}</td>
                <td style="font-weight:600;">${a.customerName || '—'}</td>
                <td style="color:var(--muted);font-size:12px;">${a.customerPhone || '—'}${a.alternateCustomerPhone ? `<br><span style="color:#9ca3af;">Alt: ${a.alternateCustomerPhone}</span>` : ''}</td>
                <td style="color:var(--muted);font-size:12px;">${a.customerEmail || '—'}${a.alternateCustomerEmail ? `<br><span style="color:#9ca3af;">Alt: ${a.alternateCustomerEmail}</span>` : ''}</td>
                <td style="color:var(--muted);font-size:12px;">${a.course || '—'}</td>
                <td><span class="badge ${typeBadge[a.admissionType] || 'badge-blue'}" style="font-size:11px;">${typeLabel[a.admissionType] || a.admissionType || '—'}</span></td>
                <td style="color:var(--muted);font-size:12px;">${a.universityName || '—'}</td>
                <td style="color:var(--green);font-weight:700;">${fmtRupees(getAdmissionCreditedRevenue(a))}</td>
                <td>${(a.status || 'approved') === 'approved'
                    ? '<span class="badge badge-green" style="font-size:10px;">Approved</span>'
                    : ((a.status || 'pending') === 'rejected'
                        ? '<span class="badge badge-red" style="font-size:10px;">Rejected</span>'
                        : '<span class="badge badge-amber" style="font-size:10px;">Pending Review</span>')}
                    ${admissionReviewMeta(a)}</td>
                <td><button type="button" class="btn-doc" onclick="openAdmissionReregistrationById('${String(a._id || '')}')">Period Fees</button></td>
            </tr>`).join('');
    } catch (e) {
        console.error('Sales load error:', e);
        tbody.innerHTML = '<tr><td colspan="11" class="no-data">Failed to load sales data</td></tr>';
    }
}

async function submitMySalesRecord(event) {
    event.preventDefault();
    if (isSubmittingMySalesRecord) return;
    const btn = document.getElementById('mySalesSubmitBtn');
    const currentMonth = document.getElementById('salesMonthFilter').value;
    const customerName = document.getElementById('mySalesCustomerName').value.trim();
    const customerPhone = document.getElementById('mySalesCustomerPhone').value.trim();
    const customerEmail = document.getElementById('mySalesCustomerEmail').value.trim();
    const alternateCustomerPhone = document.getElementById('mySalesAlternatePhone').value.trim();
    const alternateCustomerEmail = document.getElementById('mySalesAlternateEmail').value.trim();
    const universitySelect = document.getElementById('mySalesUniversity');
    const courseSelect = document.getElementById('mySalesCourse');
    const selectedUniversity = universitySelect.options[universitySelect.selectedIndex];
    const selectedCourse = courseSelect.options[courseSelect.selectedIndex];
    const universityId = universitySelect.value;
    const courseId = courseSelect.value;
    const course = selectedCourse?.dataset?.courseName || '';
    const universityName = selectedUniversity?.dataset?.universityName || '';
    const admissionDate = document.getElementById('mySalesDate').value;
    const admissionYear = Number(document.getElementById('mySalesAdmissionYear').value);
    const admissionDrive = document.getElementById('mySalesAdmissionDrive').value.trim();
    const admissionType = normalizeSalesAdmissionType(document.getElementById('mySalesType').value);
    const discountType = String(document.getElementById('mySalesDiscountType').value || '').trim().toLowerCase();
    const discountPercent = parseSalesNumber(document.getElementById('mySalesDiscountPercent').value);
    const duration = parseSalesNumber(document.getElementById('mySalesDurationRaw').value);
    const totalFees = parseSalesNumber(document.getElementById('mySalesTotalFeesRaw').value);

    mySalesLiveCalculation = window.SalesFeeCalculator.buildLiveFeeCalculation({
        admissionType,
        discountType,
        discountPercent: (discountType === 'yearly' || discountType === 'semester') ? 0 : discountPercent,
        duration,
        totalFees,
        installmentDiscounts: (discountType === 'yearly' || discountType === 'semester')
            ? getMySalesInstallmentDiscounts()
            : undefined
    });

    const revenue = getFirstInstallmentRevenue(mySalesLiveCalculation);
    const installments = buildMySalesInstallmentsPayload();

    if (!mySalesLiveCalculation?.validation?.isValid) {
        const firstError = mySalesLiveCalculation?.validation?.errors?.[0] || 'Please fix validation errors before submitting.';
        notify('salesNotify', firstError, 'error');
        renderMySalesLiveCalculation(mySalesLiveCalculation);
        return;
    }

    if (!Number.isInteger(admissionYear) || admissionYear < 1900 || admissionYear > 9999) {
        notify('salesNotify', 'Enter a valid admission year.', 'error');
        document.getElementById('mySalesAdmissionYear').focus();
        return;
    }

    if (!['Drive 1', 'Drive 2'].includes(admissionDrive)) {
        notify('salesNotify', 'Select Drive 1 or Drive 2 for this admission.', 'error');
        document.getElementById('mySalesAdmissionDrive').focus();
        return;
    }

    if (!customerName || !customerPhone || !customerEmail || !courseId || !universityId || !admissionDate || !admissionType || !discountType || revenue <= 0) {
        notify('salesNotify', 'Please fill all required fields with valid values.', 'error');
        return;
    }

    btn.disabled = true;
    isSubmittingMySalesRecord = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';

    try {
        await apiFetch('/admissions', {
            method: 'POST',
            body: JSON.stringify({
                employeeId: EMP_ID,
                month: currentMonth,
                customerName,
                customerPhone,
                customerEmail,
                alternateCustomerPhone,
                alternateCustomerEmail,
                universityId,
                courseId,
                course,
                universityName,
                courseDuration: duration,
                courseTotalFees: totalFees,
                duration,
                totalFees,
                fees: totalFees,
                admissionDate,
                admissionYear,
                admissionDrive,
                admissionType,
                discountType,
                discountPercent,
                revenue,
                feeManagement: {
                    admissionType,
                    discountType,
                    duration,
                    totalFees,
                    discountPercent: (discountType === 'yearly' || discountType === 'semester') ? 0 : discountPercent,
                    installmentDiscounts: (discountType === 'yearly' || discountType === 'semester') ? getMySalesInstallmentDiscounts() : undefined,
                    installments
                },
                status: 'pending',
                submittedBy: 'employee'
            })
        });

        notify('salesNotify', `Sales record for ${admissionYear}, ${admissionDrive} submitted. Waiting for admin approval.`);
        document.getElementById('mySalesForm').reset();
        document.getElementById('mySalesDate').value = new Date().toISOString().split('T')[0];
        document.getElementById('mySalesAdmissionYear').value = String(new Date().getFullYear());
        document.getElementById('mySalesAdmissionDrive').value = '';
        document.getElementById('mySalesRevenue').value = '';
        document.getElementById('mySalesDuration').value = '';
        document.getElementById('mySalesDurationRaw').value = '';
        document.getElementById('mySalesTotalFees').value = '';
        document.getElementById('mySalesTotalFeesRaw').value = '';
        document.getElementById('mySalesCourse').innerHTML = '<option value="">Select course...</option>';
        document.getElementById('mySalesCourse').disabled = true;
        mySalesInstallmentStatuses = {};
        mySalesInstallmentDiscounts = {};
        mySalesLiveCalculation = null;
        renderMySalesLiveCalculation(null);
        await loadMySales();
    } catch (e) {
        notify('salesNotify', e.message || 'Failed to submit sales record.', 'error');
    } finally {
        isSubmittingMySalesRecord = false;
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit for Approval';
    }
}

window.recalculateMySalesLiveFees = recalculateMySalesLiveFees;
window.markMySalesInstallmentPaid = markMySalesInstallmentPaid;
window.markMySalesInstallmentPending = markMySalesInstallmentPending;
window.markAllMySalesInstallmentsPaid = markAllMySalesInstallmentsPaid;
// â”€â”€ Salary Breakup â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

let isSalaryBreakupVisible = false;
let isSalaryHistoryVisible = false;
let isSalaryTillDateVisible = false;

function salaryDisplay(amount, maximumFractionDigits = 0) {
    return isSalaryBreakupVisible ? fmtRupees(amount, maximumFractionDigits) : '••••';
}

function toggleSalaryBreakupVisibility() {
    isSalaryBreakupVisible = !isSalaryBreakupVisible;
    const btn = document.getElementById('salaryVisibilityBtn');
    if (btn) btn.textContent = isSalaryBreakupVisible ? 'Hide Salary' : 'Show Salary';
    loadSalaryBreakup();
}

function toggleSalaryHistoryVisibility() {
    isSalaryHistoryVisible = !isSalaryHistoryVisible;
    const btn = document.getElementById('salaryHistoryVisibilityBtn');
    const content = document.getElementById('salaryHistoryContent');
    if (btn) btn.textContent = isSalaryHistoryVisible ? 'Hide History' : 'Show History';
    if (content) content.style.display = isSalaryHistoryVisible ? 'block' : 'none';
}

function toggleSalaryTillDateVisibility() {
    isSalaryTillDateVisible = !isSalaryTillDateVisible;
    const btn = document.getElementById('salaryTillDateVisibilityBtn');
    const content = document.getElementById('salaryTillDateContent');
    if (btn) btn.textContent = isSalaryTillDateVisible ? 'Hide Salary' : 'Show Salary';
    if (content) content.style.display = isSalaryTillDateVisible ? 'block' : 'none';
}

function initSalaryMonths() {
    const sel = document.getElementById('salaryMonthFilter');
    sel.innerHTML = '';
    const now = new Date();
    for (let i = 0; i < 12; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = monthKey(d);
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
        sel.appendChild(opt);
    }
}

async function loadSalaryBreakup() {
    const month   = document.getElementById('salaryMonthFilter').value;
    const content = document.getElementById('salaryBreakupContent');
    const downloadButton = document.getElementById('downloadPayslipBtn');
    const downloadStatus = document.getElementById('payslipDownloadStatus');
    downloadButton.disabled = true;
    downloadButton.dataset.month = '';
    downloadStatus.textContent = 'Checking payslip availability...';
    content.innerHTML = '<div class="no-data"><div class="spinner"></div></div>';

    try {
        const [yearStr, monthStr] = String(month || '').split('-');
        const year = parseInt(yearStr, 10);
        const monthNumber = parseInt(monthStr, 10);
        if (!year || !monthNumber) {
            throw new Error('Invalid month selected');
        }

        // Use the canonical payroll breakup API to avoid duplicated salary logic in frontend.
        const preview = await apiFetch(`/salary-payments/preview?employeeId=${EMP_ID}&month=${monthNumber}&year=${year}`);
        const breakup = preview?.breakup;
        if (!breakup) {
            throw new Error('Salary breakup unavailable');
        }
        if (document.getElementById('salaryMonthFilter').value !== month) return;

        const gross = parseFloat(breakup.grossSalary) || 0;
        const dailyRate = parseFloat(breakup.dailyRate) || 0;
        const effectiveGross = parseFloat(breakup.effectiveGross) || 0;
        const joiningDays = parseFloat(breakup.joiningDays) || 0;
        const unpaidLeaveDays = parseFloat(breakup.unpaidLeaveDays) || 0;
        const unpaidLeaveDeduction = parseFloat(breakup.unpaidLeaveDeduction) || 0;
        const lateCount = parseFloat(breakup.lateCount) || 0;
        const halfDayAttDays = parseFloat(breakup.lateDays) || 0;
        const halfDayAttDeduction = parseFloat(breakup.lateAttendanceDeduction) || 0;
        const incentive = parseFloat(breakup.monthlyIncentive) || 0;
        const bonusTotal = parseFloat(breakup.dailyBonusTotal) || 0;
        const lopDays = parseFloat(breakup.lopDays) || 0;
        const lopDeduction = parseFloat(breakup.lopDeduction) || 0;
        const advanceDeduction = parseFloat(breakup.advanceDeduction) || 0;
        const net = parseFloat(breakup.netSalary) || 0;
        const isPaid = Boolean(breakup.payRecord?.paid);
        downloadButton.disabled = !isPaid;
        downloadButton.dataset.month = isPaid ? month : '';
        downloadStatus.textContent = isPaid
            ? 'Download the paid payslip for the selected month as a PDF.'
            : 'Payslip is available after this month\'s salary is marked paid.';

        const paidBadge = isPaid
            ? `<div style="text-align:center;margin-bottom:16px;"><span class="badge badge-green"><i class="fas fa-check-circle"></i> Salary Credited</span></div>`
            : `<div style="text-align:center;margin-bottom:16px;"><span class="badge badge-amber"><i class="fas fa-clock"></i> Pending Credit</span></div>`;

        content.innerHTML = `
            ${paidBadge}
            ${SalaryBreakupUtils.renderTable(breakup.salaryComponents, amount => salaryDisplay(amount, 2))}
            ${joiningDays > 0 ? `
            <div style="margin-bottom:12px;padding:10px 14px;background:#1e3a5f;border-left:4px solid #3b82f6;border-radius:10px;font-size:12px;color:#93c5fd;">
                <i class="fas fa-user-plus"></i> <strong>First salary month proration:</strong> ${joiningDays} day${joiningDays !== 1 ? 's' : ''} worked x INR ${Math.round(dailyRate)}/day = ${salaryDisplay(effectiveGross)}
            </div>` : ''}
            <div class="salary-row earning">
                <span class="label"><i class="fas fa-plus-circle" style="color:var(--green);margin-right:6px;"></i>${joiningDays > 0 ? `Salary (${joiningDays}d in month)` : 'Gross Salary'}</span>
                <span class="amount">${salaryDisplay(effectiveGross)}</span>
            </div>
            ${incentive > 0 ? `
            <div class="salary-row earning">
                <span class="label"><i class="fas fa-star" style="color:var(--amber);margin-right:6px;"></i>Monthly Incentive</span>
                <span class="amount">${salaryDisplay(incentive)}</span>
            </div>` : ''}
            ${bonusTotal > 0 ? `
            <div class="salary-row earning">
                <span class="label"><i class="fas fa-gift" style="color:var(--green);margin-right:6px;"></i>Daily Bonuses</span>
                <span class="amount">${salaryDisplay(bonusTotal)}</span>
            </div>` : ''}
            ${unpaidLeaveDeduction > 0 ? `
            <div class="salary-row deduction">
                <span class="label"><i class="fas fa-calendar-times" style="color:var(--red);margin-right:6px;"></i>Unpaid Leave (${unpaidLeaveDays}d × ₹${Math.round(dailyRate)})</span>
                <span class="amount">- ${salaryDisplay(unpaidLeaveDeduction)}</span>
            </div>` : ''}
            ${halfDayAttDeduction > 0 ? `
            <div class="salary-row deduction">
                <span class="label"><i class="fas fa-adjust" style="color:var(--amber);margin-right:6px;"></i>Late Half Days (${halfDayAttDays}d × ₹${Math.round(dailyRate)})</span>
                <span class="amount">- ${salaryDisplay(halfDayAttDeduction)}</span>
            </div>` : ''}
            ${lopDeduction > 0 ? `
            <div class="salary-row deduction">
                <span class="label"><i class="fas fa-calculator" style="color:var(--red);margin-right:6px;"></i>LOP Total (${lopDays}d)</span>
                <span class="amount">- ${salaryDisplay(lopDeduction)}</span>
            </div>` : ''}
            ${advanceDeduction > 0 ? `
            <div class="salary-row deduction">
                <span class="label"><i class="fas fa-wallet" style="color:var(--red);margin-right:6px;"></i>Salary Advance</span>
                <span class="amount">- ${salaryDisplay(advanceDeduction, 2)}</span>
            </div>` : ''}
            ${breakup.advanceExceedsAvailable ? '<div class="salary-row deduction">Advance exceeds available salary. Contact HR.</div>' : ''}
            <div style="border-top:2px solid var(--border);margin:8px 0;"></div>
            <div class="salary-row net">
                <span class="label" style="color:var(--text);font-weight:700;">Net Payable</span>
                <span class="amount">${salaryDisplay(net, advanceDeduction > 0 ? 2 : 0)}</span>
            </div>
            ${unpaidLeaveDays > 0 || halfDayAttDays > 0 ? `
            <div style="margin-top:14px;padding:12px 14px;background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;font-size:12px;color:#c2410c;line-height:1.7;">
                <i class="fas fa-info-circle"></i>
                ${unpaidLeaveDays > 0 ? `<strong>Unpaid leave:</strong> ${unpaidLeaveDays} day${unpaidLeaveDays !== 1 ? 's' : ''} × ₹${Math.round(dailyRate)}/day<br>` : ''}
                ${halfDayAttDays > 0 ? `<strong>Late attendance:</strong> ${lateCount} late day${lateCount !== 1 ? 's' : ''} \u2192 ${halfDayAttDays} half-day deduction${halfDayAttDays !== 0.5 ? 's' : ''} \u00d7 \u20b9${Math.round(dailyRate)}/day<br>` : ''}
                ${lopDeduction > 0 ? `<strong>LOP total:</strong> ${lopDays} day${lopDays !== 1 ? 's' : ''} = ${salaryDisplay(lopDeduction)}` : ''}
            </div>` : ''}`;
    } catch (e) {
        if (document.getElementById('salaryMonthFilter').value !== month) return;
        downloadStatus.textContent = 'Unable to check payslip availability. Please reload this month.';
        content.innerHTML = `<div class="no-data">Failed to load salary breakup</div>`;
    }
}

async function downloadPayslip() {
    const button = document.getElementById('downloadPayslipBtn');
    const month = document.getElementById('salaryMonthFilter').value;
    if (button.disabled || button.dataset.month !== month) return;
    const [year, monthNumber] = month.split('-').map(Number);
    button.disabled = true;
    document.getElementById('payslipDownloadStatus').textContent = 'Preparing payslip PDF...';
    try {
        const response = await fetch(`${API}/salary-payments/payslip?employeeId=${EMP_ID}&month=${monthNumber}&year=${year}`);
        if (!response.ok) {
            const body = await response.json();
            throw new Error(body.error || 'Failed to download payslip');
        }
        if (!response.headers.get('Content-Type')?.includes('application/pdf')) {
            throw new Error('The server did not return a payslip PDF. Please contact HR.');
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const filename = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1];
        link.href = url;
        link.download = filename || `Payslip_${EMP_ID}_${month}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (document.getElementById('salaryMonthFilter').value === month) {
            document.getElementById('payslipDownloadStatus').textContent = 'Payslip PDF downloaded.';
        }
    } catch (error) {
        console.error('Payslip download failed:', error);
        showPortalToast(error.message, 'error');
        if (document.getElementById('salaryMonthFilter').value === month) {
            document.getElementById('payslipDownloadStatus').textContent = error.message;
        }
    } finally {
        if (document.getElementById('salaryMonthFilter').value === month && button.dataset.month === month) {
            button.disabled = false;
        }
    }
}

function toggleSalaryChangesVisibility() {
    const container = document.getElementById('salaryChangesContent');
    const button = document.getElementById('salaryChangesVisibilityBtn');
    container.hidden = !container.hidden;
    const label = container.hidden ? 'Show salary changes' : 'Hide salary changes';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-expanded', String(!container.hidden));
    button.innerHTML = `<i class="fas ${container.hidden ? 'fa-eye' : 'fa-eye-slash'}"></i>`;
}

async function loadSalaryChanges() {
    const container = document.getElementById('salaryChangesContent');
    if (!container) return;
    container.className = 'salary-change-state';
    container.textContent = 'Loading...';
    try {
        const profile = await apiFetch(`/employees/${EMP_ID}`);
        const changes = (profile.salaryHistory || []).filter(entry => !entry.initial)
            .sort((first, second) => second.effectiveDate.localeCompare(first.effectiveDate));
        container.replaceChildren();
        if (!changes.length) {
            container.textContent = 'No salary changes recorded yet';
            return;
        }
        container.className = '';
        const columns = document.createElement('div');
        columns.className = 'salary-change-columns';
        columns.setAttribute('aria-hidden', 'true');
        columns.innerHTML = '<span>Effective date</span><span>Monthly salary</span>';
        container.appendChild(columns);
        for (const change of changes) {
            const entry = document.createElement('details');
            entry.className = 'salary-change-entry';
            entry.innerHTML = `<summary class="salary-change-summary" title="Salary change details">
                <span class="salary-change-date"><strong></strong><span class="salary-change-status"></span></span>
                <span class="salary-change-value"><strong></strong><span class="salary-change-delta"></span></span>
                <i class="fas fa-chevron-down salary-change-chevron" aria-hidden="true"></i>
            </summary>`;
            const scheduled = change.effectiveDate.slice(0, 7) > monthKey();
            entry.querySelector('.salary-change-date strong').textContent = fmt(change.effectiveDate);
            const status = entry.querySelector('.salary-change-status');
            status.classList.toggle('scheduled', scheduled);
            status.innerHTML = `<i class="fas ${scheduled ? 'fa-clock' : 'fa-check-circle'}" aria-hidden="true"></i>`;
            status.appendChild(document.createTextNode(scheduled ? 'Scheduled' : 'Applied'));
            entry.querySelector('.salary-change-value > strong').textContent = fmtRupees(change.salary);
            const difference = Number(change.salary) - Number(change.previousSalary);
            const percentage = Number(change.previousSalary) > 0 ? ` (${(difference / Number(change.previousSalary) * 100).toFixed(1)}%)` : '';
            const delta = entry.querySelector('.salary-change-delta');
            delta.textContent = difference === 0 ? 'No salary change' : `${difference > 0 ? '+' : '-'}${fmtRupees(Math.abs(difference))}${percentage}`;
            delta.classList.toggle('decrease', difference < 0);
            delta.classList.toggle('unchanged', difference === 0);
            const details = document.createElement('dl');
            details.className = 'salary-change-details';
            for (const [label, value] of [
                ['Previous salary', fmtRupees(change.previousSalary)],
                ['Revised salary', fmtRupees(change.salary)],
                ['Department', change.department || 'Not recorded'],
                ['Designation', change.position || 'Not recorded'],
                ['Recorded by', change.recordedBy || 'Management'],
                ['Recorded on', change.recordedAt ? fmt(change.recordedAt) : 'Not recorded'],
                ['Reason', change.reason]
            ]) {
                if (!value) continue;
                const group = document.createElement('div');
                if (label === 'Reason') group.className = 'reason';
                const term = document.createElement('dt');
                term.textContent = label;
                const description = document.createElement('dd');
                description.textContent = value;
                if (label === 'Designation' && change.previousPosition != null && change.position !== change.previousPosition) {
                    const designation = document.createElement('strong');
                    designation.textContent = value;
                    description.replaceChildren(designation);
                }
                group.append(term, description);
                details.appendChild(group);
            }
            entry.appendChild(details);
            container.appendChild(entry);
        }
    } catch {
        container.className = 'salary-change-state';
        container.textContent = 'Failed to load salary changes';
    }
}

async function loadSalaryHistory() {
    const container = document.getElementById('salaryHistoryContent');
    if (!container) return;
    try {
        const incData = await apiFetch('/incentives/data');
        const payments = incData.salaryPayments || {};
        const empIdStr = String(EMP_ID);
        const history = Object.entries(payments)
            .filter(([key, val]) => {
                if (!val.paid) return false;
                // key format: YYYY-MM_empId
                const empPart = key.substring(key.indexOf('_') + 1);
                return empPart === empIdStr;
            })
            .map(([key, val]) => ({ month: key.substring(0, 7), ...val }))
            .sort((a, b) => b.month.localeCompare(a.month));

        if (!history.length) {
            container.innerHTML = '<div class="no-data" style="padding:20px 0;"><i class="fas fa-history"></i><br>No salary payments recorded yet</div>';
            return;
        }
        const fmt2 = v => `\u20b9${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        container.innerHTML = `
            <table style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead>
                    <tr style="border-bottom:1px solid var(--border);">
                        <th style="text-align:left;padding:8px 6px;color:var(--muted);font-weight:600;">Month</th>
                        <th style="text-align:right;padding:8px 6px;color:var(--muted);font-weight:600;">Gross</th>
                        <th style="text-align:right;padding:8px 6px;color:var(--muted);font-weight:600;">Deductions</th>
                        <th style="text-align:right;padding:8px 6px;color:var(--muted);font-weight:600;">Net Paid</th>
                        <th style="text-align:center;padding:8px 6px;color:var(--muted);font-weight:600;">Date</th>
                    </tr>
                </thead>
                <tbody>
                    ${history.map(h => {
                        const [yr, mo] = h.month.split('-').map(Number);
                        const monthLabel = new Date(yr, mo - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
                        const paidDate = h.paidDate ? new Date(h.paidDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '\u2014';
                        return `<tr style="border-bottom:1px solid var(--border);">
                            <td style="padding:10px 6px;font-weight:600;">${monthLabel}</td>
                            <td style="padding:10px 6px;text-align:right;">${h.grossSalary ? fmt2(h.grossSalary) : '\u2014'}</td>
                            <td style="padding:10px 6px;text-align:right;color:var(--red);">${h.deductions ? '\u2212\u00a0' + fmt2(h.deductions) : '\u2014'}</td>
                            <td style="padding:10px 6px;text-align:right;font-weight:700;color:var(--green);">${h.netSalary ? fmt2(h.netSalary) : '\u2014'}</td>
                            <td style="padding:10px 6px;text-align:center;font-size:12px;color:var(--muted);">${paidDate}</td>
                        </tr>`;
                    }).join('')}
                </tbody>
            </table>`;
    } catch {
        container.innerHTML = '<div class="no-data">Failed to load salary history</div>';
    }
}

async function loadSalaryTillDate() {
    const container = document.getElementById('salaryTillDateContent');
    if (!container) return;
    container.innerHTML = '<div class="no-data"><div class="spinner"></div></div>';
    try {
        const d = await apiFetch(`/employees/${EMP_ID}/salary-till-date`);
        const fmt2 = v => `\u20b9${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        container.innerHTML = `
            <div style="font-size:13px;color:var(--muted);margin-bottom:14px;">As of <strong>${d.asOfDate}</strong> \u2014 ${d.daysWorked} of ${d.daysInMonth} days worked this month</div>
            <div class="salary-row"><span class="label">Gross Salary</span><span class="amount">${fmt2(d.grossSalary)}</span></div>
            <div class="salary-row"><span class="label">Daily Rate</span><span class="amount">${fmt2(d.dailyRate)} / day</span></div>
            ${d.joiningDate ? `<div class="salary-row"><span class="label" style="color:var(--muted);">Joining Date (this month)</span><span class="amount">${d.joiningDate}</span></div>` : ''}
            <div class="salary-row"><span class="label">Pro-rated Gross</span><span class="amount">${fmt2(d.proRatedGross)}</span></div>
            ${d.unpaidDays > 0 ? `<div class="salary-row deduction"><span class="label"><i class="fas fa-minus-circle" style="color:var(--red);margin-right:5px;"></i>Unpaid Leave (${d.unpaidDays} days)</span><span class="amount">- ${fmt2(d.unpaidDeduction)}</span></div>` : ''}
            ${d.incentive > 0 ? `<div class="salary-row"><span class="label"><i class="fas fa-plus-circle" style="color:var(--green);margin-right:5px;"></i>Monthly Incentive</span><span class="amount">+ ${fmt2(d.incentive)}</span></div>` : ''}
            ${d.bonusTotal > 0 ? `<div class="salary-row"><span class="label"><i class="fas fa-plus-circle" style="color:var(--green);margin-right:5px;"></i>Daily Bonuses</span><span class="amount">+ ${fmt2(d.bonusTotal)}</span></div>` : ''}
            <div style="border-top:2px solid var(--border);margin:10px 0;"></div>
            <div class="salary-row net"><span class="label" style="font-weight:700;">Net Payable Till Today</span><span class="amount" style="color:var(--green);font-size:18px;font-weight:800;">${fmt2(d.netPayable)}</span></div>`;
    } catch {
        container.innerHTML = '<div class="no-data">Failed to load salary till date</div>';
    }
}

// â”€â”€ Attendance â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

let attSettings = { officeStartTime: '09:00', lateThresholdMins: 10, lateDaysHalfDay: 3 };

async function loadAttSettings() {
    // Fetch from server so employee portal always uses the admin-configured office time
    try {
        const data = await apiFetch('/attendance/settings');
        attSettings = { ...attSettings, ...data };
        localStorage.setItem('attendanceSettings', JSON.stringify(attSettings));
    } catch (e) {
        const saved = localStorage.getItem('attendanceSettings');
        if (saved) { try { attSettings = { ...attSettings, ...JSON.parse(saved) }; } catch(_) {} }
    }
}
function fmt12h(t) {
    if (!t) return '—';
    const [h, m] = t.split(':').map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2,'0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

function isLateEntry(t) {
    const [oh, om] = attSettings.officeStartTime.split(':').map(Number);
    const [eh, em] = t.split(':').map(Number);
    return (eh * 60 + em) - (oh * 60 + om) > attSettings.lateThresholdMins;
}

function minsLate(t) {
    const [oh, om] = attSettings.officeStartTime.split(':').map(Number);
    const [eh, em] = t.split(':').map(Number);
    return (eh * 60 + em) - (oh * 60 + om);
}

function initAttendanceMonths() {
    const sel = document.getElementById('attendanceMonthFilter');
    if (!sel) return;
    sel.innerHTML = '';
    const now = new Date();
    for (let i = 0; i < 12; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = monthKey(d);
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
        sel.appendChild(opt);
    }
}

async function loadMyAttendance() {
    await loadAttSettings();
    const month     = document.getElementById('attendanceMonthFilter').value;
    const tbody     = document.getElementById('attendanceBody');
    const statsDiv  = document.getElementById('attendanceStats');
    const policyBox = document.getElementById('attendancePolicyInfo');

    policyBox.innerHTML = `<i class="fas fa-info-circle"></i><span>Office start: <strong>${fmt12h(attSettings.officeStartTime)}</strong> &nbsp;&middot;&nbsp; Late threshold: <strong>${attSettings.lateThresholdMins} min</strong> &nbsp;&middot;&nbsp; Every <strong>${attSettings.lateDaysHalfDay}</strong> late days = <strong>0.5 day</strong> deducted from leave balance</span>`;
    tbody.innerHTML = '<tr><td colspan="5" class="no-data"><div class="spinner"></div></td></tr>';

    try {
        const [docs, leavesData, profile, reportData] = await Promise.all([
            apiFetch(`/attendance/month/${month}`),
            apiFetch('/leaves'),
            apiFetch(`/employees/${EMP_ID}`).catch(() => null),
            apiFetch(`/attendance/report/monthly?employeeId=${EMP_ID}&month=${encodeURIComponent(month)}`).catch(() => null)
        ]);

        const attMap = {};
        docs.forEach(doc => {
            const rec = (doc.records || {})[EMP_ID] || (doc.records || {})[String(EMP_ID)];
            if (rec) attMap[doc.date] = rec;
        });

        const myLeaves = (leavesData.leaves || leavesData || [])
            .filter(l => (l.employeeId === EMP_ID || l.employeeId === String(EMP_ID)) && l.status === 'approved');

        const [yr, mo] = month.split('-').map(Number);
        const daysInMonth = new Date(yr, mo, 0).getDate();
        const today = new Date(); today.setHours(0,0,0,0);

        let presentDays = 0, lateDays = 0, absentDays = 0, lateCount = 0;
        const rows = [];

        for (let d = 1; d <= daysInMonth; d++) {
            const dateStr  = `${month}-${String(d).padStart(2,'0')}`;
            const thisDate = new Date(dateStr + 'T00:00:00');
            if (thisDate > today) continue;
            if (!isJoinedByDate(profile?.hireDate, dateStr)) continue;
            if (thisDate.getDay() === 0) continue; // skip Sundays

            const dayLabel = thisDate.toLocaleDateString('en-IN', { weekday: 'short' });
            const rec      = attMap[dateStr];
            const onLeave  = myLeaves.find(l => dateStr >= l.startDate && dateStr <= l.endDate);

            let statusHtml, entryTime = '\u2014', lateBy = '\u2014';

            if (onLeave) {
                statusHtml = '<span class="badge badge-purple">On Leave</span>';
            } else if (rec && rec.time) {
                const late = isLateEntry(rec.time);
                entryTime  = fmt12h(rec.time);
                if (late) {
                    const mins = minsLate(rec.time);
                    lateBy     = `${mins} min`;
                    statusHtml = '<span class="badge badge-amber">Late</span>';
                    lateDays++; lateCount++;
                } else {
                    statusHtml = '<span class="badge badge-green">Present</span>';
                    presentDays++;
                }
            } else if (rec && rec.status === 'absent') {
                statusHtml = '<span class="badge badge-red">Absent</span>';
                absentDays++;
            } else {
                statusHtml = '<span class="badge badge-gray">No Record</span>';
            }
            rows.push({ dateStr, dayLabel, entryTime, statusHtml, lateBy });
        }

        // Use backend monthly report summary as source of truth to keep dashboard cards
        // aligned with centralized salary-cycle policy and future API refinements.
        const summary = reportData?.summary || null;
        const presentForCard = summary ? (summary.presentDays ?? 0) : presentDays;
        const lateForCard = summary ? (summary.lateDays ?? 0) : lateDays;
        const absentForCard = summary ? (summary.absentDays ?? 0) : absentDays;
        const halfDays = summary
            ? (summary.lateHalfDays ?? 0)
            : (Math.floor(lateCount / attSettings.lateDaysHalfDay) * 0.5);

        statsDiv.innerHTML = `
            <div class="kpi-grid" style="margin-bottom:0;">
                <div class="kpi"><div class="kpi-label">Present</div><div class="kpi-value" style="color:#16a34a;">${presentForCard}</div><div class="kpi-sub">On time</div></div>
                <div class="kpi"><div class="kpi-label">Late</div><div class="kpi-value" style="color:#d97706;">${lateForCard}</div><div class="kpi-sub">Arrived late</div></div>
                <div class="kpi"><div class="kpi-label">Absent</div><div class="kpi-value" style="color:#dc2626;">${absentForCard}</div><div class="kpi-sub">Days absent</div></div>
                <div class="kpi"><div class="kpi-label">Half Day Deductions</div><div class="kpi-value" style="color:#7c3aed;">${halfDays}</div><div class="kpi-sub">From leave balance</div></div>
            </div>`;

        if (!rows.length) {
            tbody.innerHTML = '<tr><td colspan="5" class="no-data"><i class="fas fa-calendar"></i><br>No records for this month</td></tr>';
            return;
        }
        tbody.innerHTML = rows.reverse().map(r => `
            <tr>
                <td><strong>${fmt(r.dateStr)}</strong></td>
                <td>${r.dayLabel}</td>
                <td>${r.entryTime}</td>
                <td>${r.statusHtml}</td>
                <td>${r.lateBy !== '\u2014' ? `<span style="color:#d97706;font-weight:600;">${r.lateBy}</span>` : '\u2014'}</td>
            </tr>`).join('');
    } catch(e) {
        console.error('Attendance load error:', e);
        tbody.innerHTML = '<tr><td colspan="5" class="no-data">Failed to load attendance</td></tr>';
    }
}

// ── Security / Change Password ──────────────────────────────────────────────

function togglePortalPwd(id, btn) {
    const inp  = document.getElementById(id);
    const icon = btn.querySelector('i');
    if (inp.type === 'password') { inp.type = 'text';     icon.className = 'fas fa-eye-slash'; }
    else                         { inp.type = 'password'; icon.className = 'fas fa-eye'; }
}

async function changeEmployeePassword() {
    const currentPwd = document.getElementById('pwdCurrent').value.trim();
    const newPwd     = document.getElementById('pwdNew').value.trim();
    const confirmPwd = document.getElementById('pwdConfirm').value.trim();
    const msgEl      = document.getElementById('pwdChangeMsg');
    const btn        = document.getElementById('pwdChangeBtn');

    const showMsg = (text, ok) => {
        msgEl.textContent = text;
        msgEl.style.display = 'block';
        msgEl.style.background = ok ? '#d1fae5' : '#fee2e2';
        msgEl.style.color      = ok ? '#065f46' : '#991b1b';
        msgEl.style.border     = `1px solid ${ok ? '#6ee7b7' : '#fca5a5'}`;
    };

    if (!currentPwd || !newPwd || !confirmPwd) return showMsg('Please fill in all fields.', false);
    if (newPwd.length < 6)                     return showMsg('New password must be at least 6 characters.', false);
    if (newPwd !== confirmPwd)                 return showMsg('New passwords do not match.', false);

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Updating\u2026';

    try {
        const res = await apiFetch('/auth/change-employee-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
            body: JSON.stringify({ currentPassword: currentPwd, newPassword: newPwd })
        });
        if (res && res.success) {
            showMsg('\u2713 Password changed successfully!', true);
            document.getElementById('pwdCurrent').value = '';
            document.getElementById('pwdNew').value     = '';
            document.getElementById('pwdConfirm').value = '';
        } else {
            showMsg(res?.error || 'Failed to change password.', false);
        }
    } catch (e) {
        showMsg(e?.message || 'Server error. Please try again.', false);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-lock"></i> Update Password';
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    await loadProfile();
    initSalesMonths();
    await initializeMySalesForm();
    initSalaryMonths();
    initAttendanceMonths();
    await loadCalendarData();
    loadOverview();
    loadLeaveHistory();
    loadProbationStatus();
    loadSalaryTillDate();
    loadSalaryHistory();
    loadNavIncentive();  // piggy bank widget

    const docsInput = document.getElementById('myDocFileInput');
    if (docsInput) {
        docsInput.addEventListener('change', async (event) => {
            const file = event.target.files && event.target.files[0];
            const docType = event.target.dataset.docType;
            if (!file || !docType) return;
            try {
                notify('documentsNotify', 'Uploading document...');
                await uploadMyDocument(file, docType);
                notify('documentsNotify', 'Document uploaded successfully.');
                await loadMyDocuments();
            } catch (e) {
                notify('documentsNotify', e.message || 'Failed to upload document.', 'error');
            }
        });
    }

    const salesDateInput = document.getElementById('mySalesDate');
    if (salesDateInput) salesDateInput.value = new Date().toISOString().split('T')[0];
});

window.submitMySalesRecord = submitMySalesRecord;
window.toggleLeavePolicy = toggleLeavePolicy;
window.toggleHalfDaySessionEmp = toggleHalfDaySessionEmp;
window.toggleSalaryBreakupVisibility = toggleSalaryBreakupVisibility;
window.toggleSalaryHistoryVisibility = toggleSalaryHistoryVisibility;
window.openOverviewSection = openOverviewSection;
window.overviewCardKey = overviewCardKey;
window.goToSalesForm = goToSalesForm;
window.openMyDocPicker = openMyDocPicker;
window.lockMyDocument = lockMyDocument;
window.deleteMyDocument = deleteMyDocument;

// ══════════════════════════════════════════════
//  CONGRATULATIONS OVERLAY
// ══════════════════════════════════════════════

// ── Piggy Bank Navbar Widget ──────────────────
async function loadNavIncentive() {
    try {
        const now   = new Date();
        const month = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
        const [data, config, salesData, admissions] = await Promise.all([
            apiFetch('/incentives/data').catch(() => null),
            apiFetch('/incentives/config').catch(() => ({})),
            apiFetch('/sales').catch(() => ({})),
            apiFetch(`/admissions?employeeId=${EMP_ID}&month=${month}`).catch(() => [])
        ]);
        if (!data) return;

        const monthlyKey = `${month}_${EMP_ID}`;
        const rec        = (data.monthlyIncentives || {})[monthlyKey];
        const paid       = rec?.paid || false;
        let amount       = 0;

        if (paid) {
            // Already paid — use locked stored amount
            amount = parseFloat(rec.amount) || 0;
        } else {
            // Not paid — recalculate live from slabs so deletions are reflected
            const empSales      = (salesData[month] || {})[EMP_ID] || (salesData[month] || {})[String(EMP_ID)] || {};
            const salesTarget   = empSales.salesTarget   || 0;
            const revTarget     = empSales.revenueTarget || 0;
            const approvedAdmissions = (Array.isArray(admissions) ? admissions : [])
                .filter(a => (a.status || 'approved') === 'approved');
            const salesAchieved = approvedAdmissions.length;
            const revAchieved   = approvedAdmissions.reduce((sum, a) => sum + getAdmissionCreditedRevenue(a), 0);
            let achievementRate = 0;
            if (salesTarget > 0)    achievementRate = salesAchieved / salesTarget * 100;
            else if (revTarget > 0) achievementRate = revAchieved   / revTarget   * 100;
            if (achievementRate >= 100) {
                const slabs = (config && config.slabs) ? config.slabs : {};
                const pct = achievementRate >= 200 ? (slabs[200] || 0)
                          : achievementRate >= 150 ? (slabs[150] || 0)
                          :                          (slabs[100] || 0);
                amount = Math.round(revAchieved * pct / 100);
            }
        }

        updatePiggyBank(amount, paid);
    } catch (e) { /* silent — widget just stays in loading state */ }
}

let _piggyCoinsTimer = null;

function updatePiggyBank(amount, paid) {
    const widget = document.getElementById('piggyWidget');
    const amtEl  = document.getElementById('piggyAmt');
    const statEl = document.getElementById('piggyStatus');
    if (!widget || !amtEl) return;

    if (amount > 0) {
        widget.classList.add('piggy-has-amount');
        widget.classList.remove('piggy-zero');
        amtEl.textContent = fmtRupees(amount);
        statEl.innerHTML  = paid
            ? '<span class="piggy-paid-tag" style="background:#dcfce7;color:#16a34a;">&#10003; Paid</span>'
            : '<span class="piggy-paid-tag" style="background:#fef3c7;color:#d97706;">Pending</span>';
        // Coins rain for a few seconds
        if (!_piggyCoinsTimer) {
            let drops = 0;
            _piggyCoinsTimer = setInterval(() => {
                const coin = document.createElement('span');
                coin.className = 'piggy-coin';
                coin.textContent = ['\uD83E\uDE99','\u2728','\uD83D\uDCB0'][Math.floor(Math.random()*3)];
                coin.style.left = (Math.random() * 75 + 8) + '%';
                coin.style.animationDuration = (1 + Math.random() * .8) + 's';
                widget.appendChild(coin);
                setTimeout(() => coin.remove(), 1800);
                if (++drops >= 10) {
                    clearInterval(_piggyCoinsTimer);
                    _piggyCoinsTimer = null;
                }
            }, 300);
        }
    } else {
        widget.classList.remove('piggy-has-amount');
        widget.classList.add('piggy-zero');
        amtEl.textContent = 'Keep going!';
        statEl.innerHTML  = '';
    }
}

let _congratsConfettiTimer = null;

function setCongratsOverlayState({
    ribbon,
    trophy,
    headline,
    subline,
    name,
    pct,
    pctLabelHtml,
    message,
    buttonText,
    barWidth,
    incentiveAmount = 0,
    incentiveLabel = '🎁 Incentive Earned This Month'
}) {
    document.querySelector('#congratsCard .congrats-ribbon').textContent = ribbon;
    document.querySelector('#congratsCard .congrats-trophy').textContent = trophy;
    document.querySelector('#congratsCard .congrats-headline').textContent = headline;
    document.querySelector('#congratsCard .congrats-subline').textContent = subline;
    document.getElementById('congratsName').textContent = name;
    document.getElementById('congratsPct').textContent = pct;
    document.querySelector('#congratsCard .congrats-pct-label').innerHTML = pctLabelHtml;
    document.getElementById('congratsMsg').textContent = message;
    document.querySelector('#congratsCard .congrats-btn').textContent = buttonText;
    document.getElementById('congratsBarFill').style.width = `${Math.max(0, Math.min(barWidth, 100))}%`;

    const incBox = document.getElementById('congratsIncentiveBox');
    if (incentiveAmount > 0) {
        document.querySelector('#congratsIncentiveBox .congrats-incentive-label').textContent = incentiveLabel;
        document.getElementById('congratsIncentiveAmt').textContent = fmtRupees(incentiveAmount);
        incBox.style.display = '';
    } else {
        incBox.style.display = 'none';
    }
}

function buildCongratsStars() {
    const starsBg = document.getElementById('congratsStarsBg');
    starsBg.innerHTML = '';
    for (let i = 0; i < 80; i++) {
        const s = document.createElement('div');
        s.className = 'congrats-star-dot';
        const size = Math.random() * 3 + 1;
        s.style.cssText = `width:${size}px;height:${size}px;top:${Math.random()*100}%;left:${Math.random()*100}%;opacity:${Math.random()*.8+.2};animation-duration:${Math.random()*3+1}s;animation-delay:${Math.random()*2}s;`;
        starsBg.appendChild(s);
    }
}

function openCongratsOverlay({ festive = true } = {}) {
    const overlay = document.getElementById('congratsOverlay');
    if (!overlay) return null;
    buildCongratsStars();
    overlay.style.display = 'flex';

    const canvas = document.getElementById('congratsCanvas');
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;

    if (!festive) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (_congratsConfettiTimer) { clearInterval(_congratsConfettiTimer); _congratsConfettiTimer = null; }
        return overlay;
    }

    const ctx = canvas.getContext('2d');
    const colors = ['#ff6b6b','#feca57','#48dbfb','#ff9ff3','#54a0ff','#5f27cd','#00d2d3','#ff9f43','#ffd700','#c0392b','#1abc9c'];
    const shapes = ['rect','circle','triangle'];
    const particles = [];

    for (let i = 0; i < 200; i++) {
        particles.push({
            x:   Math.random() * canvas.width,
            y:   Math.random() * canvas.height - canvas.height,
            w:   Math.random() * 12 + 6,
            h:   Math.random() * 7 + 4,
            color:    colors[Math.floor(Math.random() * colors.length)],
            shape:    shapes[Math.floor(Math.random() * shapes.length)],
            vx:  (Math.random() - .5) * 4,
            vy:  Math.random() * 4 + 2,
            rot: Math.random() * 360,
            rotSpeed: (Math.random() - .5) * 12,
            wobble: Math.random() * 2,
            wobbleSpeed: Math.random() * .08 + .04,
            wobbleAngle: Math.random() * Math.PI * 2,
        });
    }

    function drawParticle(p) {
        ctx.save();
        ctx.translate(p.x + p.w / 2, p.y + p.h / 2);
        ctx.rotate(p.rot * Math.PI / 180);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, Math.min(1, 1 - (p.y / canvas.height) * .3));
        if (p.shape === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
            ctx.fill();
        } else if (p.shape === 'triangle') {
            ctx.beginPath();
            ctx.moveTo(0, -p.h / 2);
            ctx.lineTo(p.w / 2, p.h / 2);
            ctx.lineTo(-p.w / 2, p.h / 2);
            ctx.closePath();
            ctx.fill();
        } else {
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
    }

    if (_congratsConfettiTimer) clearInterval(_congratsConfettiTimer);
    _congratsConfettiTimer = setInterval(() => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        for (const p of particles) {
            p.wobbleAngle += p.wobbleSpeed;
            p.x += p.vx + Math.sin(p.wobbleAngle) * p.wobble;
            p.y += p.vy;
            p.rot += p.rotSpeed;
            if (p.y > canvas.height + 20) {
                p.y = -20;
                p.x = Math.random() * canvas.width;
            }
            drawParticle(p);
        }
    }, 16);

    _launchFireworks(overlay);
    return overlay;
}

function showCongratsOverlay(empName, achievePct, incentiveAmount) {
    const overlay = openCongratsOverlay({ festive: true });
    if (!overlay) return;

    let message;
    if (achievePct >= 200)
        message = 'INCREDIBLE! You\'ve doubled your target — you are unstoppable! 🚀';
    else if (achievePct >= 150)
        message = 'Outstanding! You\'ve gone 50% beyond the target. Pure excellence! 🌟';
    else
        message = 'You\'ve hit 100% and earned your incentive this month. Keep this energy going!';

    setCongratsOverlayState({
        ribbon: '🌟 TARGET ACHIEVED 🌟',
        trophy: '🏆',
        headline: 'CONGRATULATIONS!',
        subline: 'You crushed it this month!',
        name: empName,
        pct: achievePct + '%',
        pctLabelHtml: 'of your<br>target met',
        message,
        buttonText: 'Keep Crushing It! 🎊',
        barWidth: achievePct,
        incentiveAmount
    });

    // Auto-close after 12 seconds
    setTimeout(() => closeCongratsOverlay(), 12000);
}

function showMonthEndMotivationOverlay(empName, achievePct, remainingTarget, daysRemaining, quote) {
    const overlay = openCongratsOverlay({ festive: false });
    if (!overlay) return;

    setCongratsOverlayState({
        ribbon: '⚡ FINAL STRETCH ⚡',
        trophy: '💪',
        headline: 'YOU\'RE CLOSE!',
        subline: `${daysRemaining} day${daysRemaining !== 1 ? 's' : ''} left this month`,
        name: empName,
        pct: `${Math.max(0, Math.min(Math.round(achievePct), 99))}%`,
        pctLabelHtml: 'of your<br>target done',
        message: `You need ${remainingTarget} more admission${remainingTarget !== 1 ? 's' : ''} to hit target. “${quote}”`,
        buttonText: 'I Got This',
        barWidth: achievePct,
        incentiveAmount: 0
    });
}

function _launchFireworks(container) {
    const bursts = [
        { left: '15%', top: '20%' }, { left: '80%', top: '15%' },
        { left: '10%', top: '70%' }, { left: '85%', top: '75%' },
        { left: '50%', top: '10%' },
    ];
    const fwColors = ['#ffd700','#ff6b6b','#48dbfb','#ff9ff3','#54a0ff','#feca57'];

    bursts.forEach((pos, bi) => {
        setTimeout(() => {
            const burst = document.createElement('div');
            burst.style.cssText = `position:absolute;left:${pos.left};top:${pos.top};pointer-events:none;`;
            container.appendChild(burst);

            for (let i = 0; i < 16; i++) {
                const dot = document.createElement('div');
                dot.className = 'congrats-firework-dot';
                const angle = (i / 16) * Math.PI * 2;
                const dist  = 60 + Math.random() * 60;
                const fx = Math.cos(angle) * dist + 'px';
                const fy = Math.sin(angle) * dist + 'px';
                dot.style.cssText = `background:${fwColors[Math.floor(Math.random()*fwColors.length)]};--fx:${fx};--fy:${fy};animation-duration:${.6+Math.random()*.4}s;animation-delay:${Math.random()*.2}s;`;
                burst.appendChild(dot);
            }

            setTimeout(() => burst.remove(), 1200);
        }, bi * 400 + 300);
    });
}

function closeCongratsOverlay() {
    const overlay = document.getElementById('congratsOverlay');
    if (overlay) {
        overlay.style.animation = 'congratsFadeIn .3s ease reverse forwards';
        setTimeout(() => { overlay.style.display = 'none'; overlay.style.animation = ''; }, 300);
    }
    if (_congratsConfettiTimer) { clearInterval(_congratsConfettiTimer); _congratsConfettiTimer = null; }
}

// Close on backdrop click
document.addEventListener('click', e => {
    const overlay = document.getElementById('congratsOverlay');
    if (e.target === overlay) closeCongratsOverlay();
});
