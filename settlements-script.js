(function () {
    let selectedId = null;
    let expectedTotal = null;
    let fingerprint = null;
    const byId = id => document.getElementById(id);
    const indiaToday = () => {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
        }).formatToParts(new Date());
        const get = type => parts.find(part => part.type === type).value;
        return `${get('year')}-${get('month')}-${get('day')}`;
    };
    const money = value => `INR ${Number(value).toFixed(2)}`;

    function cell(row, value) {
        const td = document.createElement('td');
        td.textContent = value;
        row.appendChild(td);
        return td;
    }

    async function refresh() {
        const records = await apiCall('/settlements');
        const body = byId('settlementsTableBody');
        body.replaceChildren();
        if (!records.length) {
            const row = body.insertRow();
            const td = cell(row, 'No settlements recorded.');
            td.colSpan = 6;
        }
        for (const record of records) {
            const row = body.insertRow();
            cell(row, `${record.employeeName} (${record.employeeId})`);
            cell(row, record.lastWorkingDay);
            cell(row, record.dueDate);
            cell(row, record.status === 'paid' ? `Paid ${money(record.paidAmount)}` :
                record.dueDate <= indiaToday() ? 'Due / overdue' : 'Pending');
            cell(row, record.reminderSentAt ? 'Sent' : record.reminderError ? `Failed: ${record.reminderError}` : 'Not sent');
            const action = cell(row, '');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn';
            button.textContent = 'View';
            button.addEventListener('click', () => showDetails(record).catch(showError));
            action.appendChild(button);
            if (record.status === 'pending') {
                const edit = document.createElement('button');
                edit.type = 'button';
                edit.className = 'btn';
                edit.textContent = 'Change date';
                edit.addEventListener('click', async () => {
                    const date = window.prompt('Enter the last working day (YYYY-MM-DD):', record.lastWorkingDay);
                    if (date === null) return;
                    try {
                        await apiCall(`/settlements/${record.employeeId}`, 'PUT', { lastWorkingDay: date });
                        byId('settlementDetails').hidden = true;
                        await refresh();
                    } catch (error) { showError(error); }
                });
                action.appendChild(edit);
            }
        }
        byId('settlementStatus').textContent = '';
    }

    function showError(error) {
        byId('settlementStatus').textContent = error.message;
    }

    async function showDetails(record) {
        byId('settlementDetails').hidden = true;
        const data = await apiCall(`/settlements/${record.employeeId}/estimate`);
        selectedId = record.employeeId;
        expectedTotal = data.total;
        fingerprint = data.fingerprint;
        byId('settlementDetails').hidden = false;
        byId('settlementDetailsTitle').textContent = `F&F: ${record.employeeName} (${record.employeeId})`;
        const lines = data.periods.map(period => {
            if (period.paid) return `${period.month}: salary already paid; excluded`;
            const b = period.breakup;
            return `${period.month}: gross ${money(b.effectiveGross)}, bonuses ${money(b.dailyBonusTotal)}, incentives ${money(b.monthlyIncentive)}, unpaid leave -${money(b.unpaidLeaveDeduction)}, late attendance -${money(b.lateAttendanceDeduction)} = ${money(b.netSalary)}`;
        });
        if (record.status === 'pending' && record.lastWorkingDay > indiaToday()) {
            lines.unshift('Last working day is in the future; attendance, leave and bonuses may still change.');
        }
        if (data.advanceDeduction > 0) lines.push(`Outstanding salary advances: -${money(data.advanceDeduction)}`);
        lines.push(`Estimated total: ${money(data.total)}`);
        if (record.status === 'paid') lines.push(`Recorded payment: ${money(record.paidAmount)} on ${record.paidAt}`);
        byId('settlementBreakdown').textContent = lines.join('\n');
        byId('settlementPayForm').hidden = record.status === 'paid';
        byId('settlementAmount').value = data.total.toFixed(2);
    }

    document.addEventListener('DOMContentLoaded', async () => {
        if (!byId('settlementForm')) return;
        try {
            const employees = await apiCall('/employees');
            for (const employee of employees) {
                const option = document.createElement('option');
                option.value = employee.id;
                option.textContent = `${employee.firstName || ''} ${employee.lastName || ''} (${employee.id})`;
                byId('settlementEmployee').appendChild(option);
            }
            await refresh();
        } catch (error) { showError(error); }
    });

    document.addEventListener('DOMContentLoaded', () => {
        const form = byId('settlementForm');
        if (!form) return;
        form.addEventListener('submit', async event => {
            event.preventDefault();
            try {
                await apiCall('/settlements', 'POST', {
                    employeeId: Number(byId('settlementEmployee').value), lastWorkingDay: byId('settlementDate').value
                });
                form.reset();
                await refresh();
            } catch (error) { showError(error); }
        });
        byId('settlementPayForm').addEventListener('submit', async event => {
            event.preventDefault();
            if (!window.confirm('Record this F&F payment separately? Existing payroll records will not be changed.')) return;
            try {
                await apiCall(`/settlements/${selectedId}/pay`, 'POST', { amount: Number(byId('settlementAmount').value), expectedTotal, fingerprint });
                byId('settlementDetails').hidden = true;
                await refresh();
            } catch (error) { showError(error); }
        });
    });
})();
