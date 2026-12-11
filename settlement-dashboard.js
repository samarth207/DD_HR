document.addEventListener('DOMContentLoaded', async () => {
    const banner = document.getElementById('settlementReminder');
    const text = document.getElementById('settlementReminderText');
    try {
        const records = await apiCall('/settlements');
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
        }).formatToParts(new Date());
        const get = type => parts.find(part => part.type === type).value;
        const today = `${get('year')}-${get('month')}-${get('day')}`;
        const count = records.filter(record => record.status === 'pending' && record.dueDate <= today).length;
        if (count) {
            text.textContent = `${count} F&F settlement${count === 1 ? ' is' : 's are'} due or overdue.`;
            banner.hidden = false;
        }
    } catch (error) {
        text.textContent = `Unable to load F&F reminders: ${error.message}.`;
        banner.hidden = false;
    }
});
