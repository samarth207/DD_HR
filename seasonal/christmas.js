/* Seasonal Christmas layer — safe to delete. */
(() => {
    'use strict';

    const XMAS = { enabled: true, start: '12-01', end: '01-06', snow: true, santaHat: true, level: 'full' };
    const xmasPath = location.pathname.split('/').pop() || 'index.html';
    if (xmasPath === 'account.html') {
        const xmasOptions = document.querySelector('.security-options');
        if (xmasOptions) {
            const xmasSetting = document.createElement('div');
            xmasSetting.className = 'security-item xmas-theme-setting';
            xmasSetting.innerHTML = `<div class="security-info"><h4>Christmas Theme</h4><p>For this browser, during the holiday season. Other tabs update on reload; ?xmas=off overrides this setting.</p><p class="xmas-theme-status" role="status"></p></div><button type="button" class="btn btn-secondary btn-sm"></button>`;
            const xmasButton = xmasSetting.querySelector('button');
            const xmasStatus = xmasSetting.querySelector('.xmas-theme-status');
            try {
                const xmasEnabled = localStorage.getItem('xmas-theme') !== 'off';
                xmasButton.textContent = xmasEnabled ? 'Disable' : 'Enable';
                xmasButton.setAttribute('aria-label', `${xmasButton.textContent} Christmas theme`);
                xmasButton.addEventListener('click', () => {
                    try {
                        localStorage.setItem('xmas-theme', xmasEnabled ? 'off' : 'on');
                        location.reload();
                    } catch (xmasError) {
                        xmasStatus.textContent = 'Could not save your preference. Check browser storage settings.';
                        console.warn('Christmas preference could not be saved:', xmasError);
                    }
                });
            } catch (xmasError) {
                xmasButton.disabled = true;
                xmasButton.textContent = 'Unavailable';
                xmasStatus.textContent = 'Browser storage is unavailable.';
                console.warn('Christmas preference could not be read:', xmasError);
            }
            xmasOptions.appendChild(xmasIgnore(xmasSetting));
        } else {
            console.warn('Christmas theme setting is unavailable: account settings not found.');
        }
    }
    const xmasToday = new Date();
    const xmasMonthDay = `${String(xmasToday.getMonth() + 1).padStart(2, '0')}-${String(xmasToday.getDate()).padStart(2, '0')}`;
    const xmasInSeason = XMAS.start <= XMAS.end
        ? xmasMonthDay >= XMAS.start && xmasMonthDay <= XMAS.end
        : xmasMonthDay >= XMAS.start || xmasMonthDay <= XMAS.end;
    if (!XMAS.enabled || !xmasInSeason || xmasRead('xmas-theme') === 'off' ||
        new URLSearchParams(location.search).get('xmas') === 'off') return;
    if (XMAS.level !== 'full' && XMAS.level !== 'subtle') {
        console.error('Christmas layer: level must be "full" or "subtle".');
        return;
    }
    console.info('Christmas layer active');

    const xmasFull = XMAS.level === 'full';
    const xmasDashboard = xmasPath === 'index.html';
    const xmasLogin = xmasPath === 'login.html';
    const xmasEmployee = xmasPath === 'employee-portal.html';
    const xmasChat = xmasPath === 'chatbot.html';
    const xmasBellsUrl = new URL('../assets/freesound_community-the-bells-of-santa-claus-32086.mp3', document.currentScript.src).href;

    function xmasDateKey(xmasDate) {
        return `${xmasDate.getFullYear()}-${String(xmasDate.getMonth() + 1).padStart(2, '0')}-${String(xmasDate.getDate()).padStart(2, '0')}`;
    }

    function xmasRead(xmasKey) {
        try {
            return localStorage.getItem(xmasKey);
        } catch (xmasError) {
            console.warn('Christmas preferences could not be read:', xmasError);
            return null;
        }
    }

    function xmasWrite(xmasKey, xmasValue) {
        try {
            localStorage.setItem(xmasKey, xmasValue);
        } catch (xmasError) {
            console.warn('Christmas preferences could not be saved:', xmasError);
        }
    }

    function xmasIgnore(xmasElement) {
        xmasElement.setAttribute('data-html2canvas-ignore', 'true');
        xmasElement.querySelectorAll('*').forEach((xmasChild) => {
            xmasChild.setAttribute('data-html2canvas-ignore', 'true');
        });
        return xmasElement;
    }

    function xmasDecoration(xmasTag, xmasClass, xmasMarkup) {
        const xmasElement = document.createElement(xmasTag);
        xmasElement.className = xmasClass;
        xmasElement.setAttribute('aria-hidden', 'true');
        if (xmasMarkup) xmasElement.innerHTML = xmasMarkup;
        return xmasIgnore(xmasElement);
    }

    function xmasCard() {
        const xmasAlert = document.getElementById('emailDisabledBanner');
        if (!xmasAlert || xmasRead('xmas-dismissed') === xmasDateKey(new Date())) return;

        const xmasCardElement = document.createElement('section');
        xmasCardElement.className = 'xmas-card';
        xmasCardElement.innerHTML = xmasFull ? `
            <div class="xmas-card-copy">
                <p class="xmas-card-title"></p>
                <p class="xmas-card-team">Team DegreeDrishti</p>
                <div class="xmas-card-countdown" aria-label="Holiday countdown">
                    <span class="xmas-chip"><b class="xmas-days"></b><small>days</small></span>
                    <span class="xmas-chip"><b class="xmas-hours"></b><small>hours</small></span>
                    <span class="xmas-chip"><b class="xmas-minutes"></b><small>mins</small></span>
                </div>
            </div>
            <svg class="xmas-hero-art" aria-hidden="true" focusable="false" viewBox="0 0 200 150"><<defs><<linearGradient id="xmas-tree-shade" x2="1" y2="1"><stop stop-color="#287d53"/><stop offset="1" stop-color="#073c2b"/></linearGradient><<radialGradient id="xmas-star-glow"><stop stop-color="#ffe9a4" stop-opacity=".8"/><stop offset="1" stop-color="#d4af37" stop-opacity="0"/></radialGradient><<linearGradient id="xmas-gift-red" x2="1" y2="1"><stop stop-color="#d94a56"/><stop offset="1" stop-color="#8f1c30"/></linearGradient><<linearGradient id="xmas-gift-gold" x2="1" y2="1"><stop stop-color="#f8de8d"/><stop offset="1" stop-color="#bd8c29"/></linearGradient><</defs><<ellipse cx="104" cy="142" rx="96" ry="9" fill="#dce6f0" opacity=".8"/><<circle cx="106" cy="18" r="20" fill="url(#xmas-star-glow)"/><<path d="M106 4l2.2 7 7 .1-5.6 4.3 2 6.7-5.6-4-5.8 4 2.1-6.7-5.5-4.3 6.8-.1z" fill="#f3d87c"/><<path d="M100 121h12v17h-12z" fill="#714c32"/><<path d="M106 17L76 60h14L64 88h15l-29 34h112l-29-34h15l-26-28h14z" fill="url(#xmas-tree-shade)" stroke="#94b987" stroke-opacity=".5" stroke-width="1"/><<path d="M82 61q22 9 48 0M73 87q33 12 67 0M60 116q45 14 92 0" fill="none" stroke="#d4af37" stroke-width="2" opacity=".8"/><<g class="xmas-tree-lights"><<circle class="xmas-bulb" cx="105" cy="38" r="2" fill="#ffe5a0"/><circle class="xmas-bulb" cx="90" cy="63" r="2.3" fill="#e85759"/><circle class="xmas-bulb" cx="121" cy="65" r="2.3" fill="#f9de8d"/><<circle class="xmas-bulb" cx="78" cy="89" r="2.3" fill="#f6d884"/><circle class="xmas-bulb" cx="105" cy="94" r="2.3" fill="#e75a64"/><circle class="xmas-bulb" cx="136" cy="89" r="2.3" fill="#dce6f0"/><<circle class="xmas-bulb" cx="68" cy="117" r="2.3" fill="#e85759"/><circle class="xmas-bulb" cx="94" cy="121" r="2.3" fill="#ffe6a3"/><circle class="xmas-bulb" cx="123" cy="121" r="2.3" fill="#e85759"/><circle class="xmas-bulb" cx="148" cy="117" r="2.3" fill="#ffe6a3"/><</g><<g stroke="#f6d780" stroke-width="2"><<rect x="51" y="126" width="30" height="17" rx="2" fill="url(#xmas-gift-red)"/><path d="M66 126v17M51 132h30"/><<rect x="130" y="121" width="32" height="22" rx="2" fill="url(#xmas-gift-gold)"/><path d="M146 121v22M130 129h32" stroke="#a72438"/><<rect x="112" y="130" width="24" height="13" rx="2" fill="#b3263a"/><path d="M124 130v13M112 135h24"/><</g><<path d="M66 126q-11-8-7-8t7 8q5-9 9-7t-9 7M146 121q-8-8-11-5t11 5q9-9 12-5t-12 5" fill="none" stroke="#f6d780" stroke-width="2"/><</svg>
            <svg class="xmas-hero-snow" aria-hidden="true" focusable="false" viewBox="0 0 600 140" preserveAspectRatio="none"><<g class="xmas-flurry" fill="#fff"><circle cx="28" cy="11" r="1.5"/><circle cx="82" cy="38" r="1"/><circle cx="145" cy="7" r="1.4"/><circle cx="218" cy="31" r="1.1"/><circle cx="291" cy="14" r="1.6"/><circle cx="357" cy="41" r="1.2"/><circle cx="429" cy="8" r="1.4"/><circle cx="500" cy="35" r="1"/><circle cx="567" cy="13" r="1.5"/></g><<path d="M0 137q80-9 150 0t150 0 150 0 150 0v3H0z" fill="#e3eef1" opacity=".45"/><</svg>
            <button type="button" class="xmas-close" aria-label="Dismiss holiday greeting">×</button>` : `
            <div class="xmas-card-copy">
                <p class="xmas-card-title"></p>
                <p class="xmas-card-countdown"></p>
            </div>
            <svg class="xmas-sprig" aria-hidden="true" focusable="false" viewBox="0 0 112 72"><<path d="M108 5C77 22 48 36 7 64M85 17l-2-12M76 22l8 5M69 27l-3-13M59 32l9 5M50 37l-3-13M39 44l9 5M29 50l-3-12" fill="none" stroke="#f3e5ab" stroke-width="1.5" stroke-linecap="round"/><<circle cx="75" cy="27" r="3" fill="#b3263a"/><circle cx="80" cy="31" r="2.5" fill="#b3263a"/><circle cx="71" cy="32" r="2.5" fill="#b3263a"/><</svg>
            <button type="button" class="xmas-close" aria-label="Dismiss holiday greeting">×</button>`;
        const xmasTitle = xmasCardElement.querySelector('.xmas-card-title');
        const xmasCountdown = xmasCardElement.querySelector('.xmas-card-countdown');
        const xmasDaysChip = xmasCardElement.querySelector('.xmas-days');
        const xmasHoursChip = xmasCardElement.querySelector('.xmas-hours');
        const xmasMinutesChip = xmasCardElement.querySelector('.xmas-minutes');
        let xmasTimer;
        function xmasUpdateCard() {
            const xmasNow = new Date();
            const xmasAfterChristmas = xmasNow.getMonth() === 0 || (xmasNow.getMonth() === 11 && xmasNow.getDate() > 25);
            const xmasYear = xmasNow.getFullYear() + (xmasNow.getMonth() === 11 ? 1 : 0);
            const xmasDays = Math.max(0, Math.round(
                (Date.UTC(xmasNow.getFullYear(), 11, 25) -
                    Date.UTC(xmasNow.getFullYear(), xmasNow.getMonth(), xmasNow.getDate())) / 86400000
            ));
            if (xmasFull) {
                xmasTitle.textContent = xmasAfterChristmas ? `Happy New Year ${xmasYear}` : 'Merry Christmas';
                const xmasTarget = xmasAfterChristmas
                    ? new Date(xmasYear, 0, 1)
                    : new Date(xmasNow.getFullYear(), 11, 25);
                const xmasRemaining = Math.max(0, xmasTarget - xmasNow);
                xmasDaysChip.textContent = String(Math.floor(xmasRemaining / 86400000));
                xmasHoursChip.textContent = String(Math.floor(xmasRemaining / 3600000) % 24).padStart(2, '0');
                xmasMinutesChip.textContent = String(Math.floor(xmasRemaining / 60000) % 60).padStart(2, '0');
                xmasCountdown.setAttribute('aria-label', `${xmasAfterChristmas ? 'New Year' : 'Christmas'} countdown`);
                xmasTimer = setTimeout(xmasUpdateCard, 60050 - xmasNow.getSeconds() * 1000 - xmasNow.getMilliseconds());
            } else {
                xmasTitle.textContent = xmasAfterChristmas
                    ? `Wishing you a happy and successful ${xmasYear} ✨`
                    : 'Merry Christmas from Team DegreeDrishti 🎄';
                xmasCountdown.hidden = xmasAfterChristmas;
                xmasCountdown.textContent = xmasDays === 0
                    ? 'Merry Christmas!'
                    : `${xmasDays} ${xmasDays === 1 ? 'day' : 'days'} to Christmas`;
                const xmasMidnight = new Date(xmasNow.getFullYear(), xmasNow.getMonth(), xmasNow.getDate() + 1);
                xmasTimer = setTimeout(xmasUpdateCard, xmasMidnight - xmasNow + 50);
            }
        }
        xmasUpdateCard();
        xmasCardElement.querySelector('.xmas-close').addEventListener('click', () => {
            clearTimeout(xmasTimer);
            xmasWrite('xmas-dismissed', xmasDateKey(new Date()));
            xmasCardElement.remove();
        });
        xmasIgnore(xmasCardElement);
        xmasAlert.insertAdjacentElement('afterend', xmasCardElement);
    }

    function xmasLights() {
        const xmasHeader = document.querySelector(xmasEmployee ? '.topbar' : '.dash-header, main .header, main .page-header');
        if (!xmasHeader) return;
        if (xmasFull) {
            if (xmasEmployee) {
                const xmasEmployeeRight = xmasHeader.querySelector('.topbar-right');
                if (xmasEmployeeRight) {
                    const xmasGreeting = xmasDecoration('span', 'xmas-employee-greeting');
                    const xmasNewYear = xmasToday.getMonth() === 0 || (xmasToday.getMonth() === 11 && xmasToday.getDate() > 25);
                    xmasGreeting.textContent = xmasNewYear
                        ? `✦ Happy New Year ${xmasToday.getFullYear() + (xmasToday.getMonth() === 11 ? 1 : 0)} ✦`
                        : '✦ Merry Christmas ✦';
                    xmasHeader.insertBefore(xmasGreeting, xmasEmployeeRight);
                }
            }
            let xmasBranches = '';
            let xmasFairyLights = '';
            let xmasBows = '';
            for (let xmasIndex = 0; xmasIndex < 4; xmasIndex += 1) {
                const xmasX = xmasIndex * 200;
                xmasBranches += `<path d="M${xmasX} 4 Q${xmasX + 100} 23 ${xmasX + 200} 4"/>`;
            }
            for (let xmasIndex = 0; xmasIndex < 24; xmasIndex += 1) {
                const xmasX = 16 + xmasIndex * 33;
                const xmasOffset = (xmasX % 200 - 100) / 100;
                const xmasY = 4 + 9 * (1 - xmasOffset * xmasOffset);
                xmasFairyLights += `<circle class="xmas-bulb" cx="${xmasX}" cy="${xmasY}" r="2" fill="#fff0b2"/>`;
            }
            for (let xmasIndex = 0; xmasIndex < 5; xmasIndex += 1) {
                const xmasX = xmasIndex * 200;
                xmasBows += `<g transform="translate(${xmasX} 4)"><path d="M0 1q-11-10-12-4t11 6q-8 2-9 10l10-7 9 7q-1-8-8-10 12 0 11-6t-12 4z" fill="#9d1c30" stroke="#e08b82" stroke-width=".8"/><circle r="2.6" fill="#d4af37"/></g>`;
            }
            xmasHeader.appendChild(xmasDecoration('span', 'xmas-lights',
                `<svg viewBox="0 0 800 24" preserveAspectRatio="none" width="100%" height="100%" focusable="false"><<g fill="none" stroke="#0d4b31" stroke-width="9" stroke-linecap="round">${xmasBranches}</g><<g fill="none" stroke="#3b8b59" stroke-width="5" stroke-dasharray="2 3" stroke-linecap="round">${xmasBranches}</g><<g fill="none" stroke="#cbb16a" stroke-width=".8">${xmasBranches}</g>${xmasFairyLights}${xmasBows}
                </svg>`));
            if (!xmasChat) {
                xmasHeader.appendChild(xmasDecoration('span', 'xmas-ornaments',
                    `<svg viewBox="0 0 120 30" width="100%" height="100%" focusable="false"><<defs><radialGradient id="xmas-bauble-red" cx=".3" cy=".2"><stop stop-color="#ffb6a3"/><stop offset=".4" stop-color="#c83142"/><stop offset="1" stop-color="#791526"/></radialGradient><radialGradient id="xmas-bauble-gold" cx=".3" cy=".2"><stop stop-color="#fff5c9"/><stop offset=".45" stop-color="#e6bf59"/><stop offset="1" stop-color="#966d1f"/></radialGradient><radialGradient id="xmas-bauble-silver" cx=".3" cy=".2"><stop stop-color="#fff"/><stop offset=".45" stop-color="#dce6f0"/><stop offset="1" stop-color="#778595"/></radialGradient></defs><<g class="xmas-ornament"><path d="M17 0v9" stroke="#bd9b50"/><rect x="14" y="8" width="6" height="3" rx="1" fill="#dfc67c"/><circle cx="17" cy="17" r="7" fill="url(#xmas-bauble-red)"/><ellipse cx="14" cy="14" rx="2" ry="1" fill="#fff" opacity=".7"/></g><<g class="xmas-ornament"><path d="M46 0v13" stroke="#bd9b50"/><rect x="43" y="12" width="6" height="3" rx="1" fill="#dfc67c"/><circle cx="46" cy="21" r="7" fill="url(#xmas-bauble-gold)"/><ellipse cx="43" cy="18" rx="2" ry="1" fill="#fff" opacity=".7"/></g><<g class="xmas-ornament"><path d="M75 0v9" stroke="#bd9b50"/><rect x="72" y="8" width="6" height="3" rx="1" fill="#dfc67c"/><circle cx="75" cy="17" r="7" fill="url(#xmas-bauble-silver)"/><ellipse cx="72" cy="14" rx="2" ry="1" fill="#fff" opacity=".8"/></g><<g class="xmas-ornament"><path d="M104 0v13" stroke="#bd9b50"/><rect x="101" y="12" width="6" height="3" rx="1" fill="#dfc67c"/><circle cx="104" cy="21" r="7" fill="url(#xmas-bauble-red)"/><ellipse cx="101" cy="18" rx="2" ry="1" fill="#fff" opacity=".7"/></g><</svg>`));
            }
            return;
        }
        let xmasBulbs = '';
        const xmasColors = ['#b3263a', '#d4af37', '#1b5e45', '#c0c7d0'];
        for (let xmasIndex = 0; xmasIndex < 16; xmasIndex += 1) {
            const xmasX = 25 + xmasIndex * 50;
            const xmasY = 3 + 6 * (1 - Math.pow((xmasX - 400) / 400, 2));
            xmasBulbs += `<circle class="xmas-bulb" cx="${xmasX}" cy="${xmasY + 2}" r="2.3" fill="${xmasColors[xmasIndex % xmasColors.length]}"/>`;
        }
        xmasHeader.appendChild(xmasDecoration('span', 'xmas-lights',
            `<svg viewBox="0 0 800 18" preserveAspectRatio="none" width="100%" height="100%" focusable="false"><path d="M0 3 Q400 16 800 3" fill="none" stroke="#9eaa9f" stroke-width="1"/>${xmasBulbs}</svg>`));
    }

    function xmasLogo() {
        const xmasLogo = document.querySelector(xmasLogin ? '.login-wrapper .brand-icon' : '.sidebar .logo-icon');
        if (xmasLogo) {
            xmasLogo.appendChild(xmasDecoration('span', 'xmas-sparkle',
                '<svg viewBox="0 0 20 20" width="100%" height="100%" focusable="false"><path fill="#d4af37" d="M10 0 12 8 20 10 12 12 10 20 8 12 0 10 8 8z"/></svg>'));
            if (XMAS.santaHat) {
                xmasLogo.appendChild(xmasDecoration('span', 'xmas-hat',
                    `<svg viewBox="0 0 40 30" width="100%" height="100%" focusable="false"><<defs><linearGradient id="xmas-velvet" x2="1" y2="1"><stop stop-color="#ed7073"/><stop offset=".45" stop-color="#b3263a"/><stop offset="1" stop-color="#681326"/></linearGradient><linearGradient id="xmas-fur" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#c8d6df"/></linearGradient></defs><<path d="M5 22C7 9 12 2 22 3c7 1 11 5 13 12-6-4-10-5-14-4l-2 11z" fill="url(#xmas-velvet)" stroke="#791628" stroke-width=".8"/><<path d="M10 19q8-2 14 1l-1 6q-8-3-16 0L6 21z" fill="url(#xmas-fur)" stroke="#b8c5cb" stroke-width=".8"/><<circle cx="35" cy="15" r="4" fill="url(#xmas-fur)" stroke="#c0c7d0" stroke-width=".7"/><path d="M11 13q3-6 7-7" fill="none" stroke="#ffd1ca" stroke-opacity=".5" stroke-width="1.5"/><</svg>`));
            }
        }
    }

    function xmasSidebar() {
        if (xmasChat) return;
        const xmasHolidaysLink = document.querySelector('.sidebar a[href="holidays.html"]');
        const xmasHolidays = xmasHolidaysLink && xmasHolidaysLink.querySelector('span');
        const xmasAfter = xmasHolidaysLink && getComputedStyle(xmasHolidaysLink, '::after').content;
        if (xmasHolidays && (xmasAfter === 'none' || xmasAfter === 'normal')) {
            const xmasMark = xmasDecoration('span', 'xmas-holiday-mark');
            xmasMark.textContent = '🎄';
            xmasHolidays.appendChild(xmasMark);
        }

        const xmasFooter = document.querySelector('.sidebar .sidebar-footer');
        if (xmasFooter && parseFloat(getComputedStyle(xmasFooter).paddingBottom) >= 12) {
            xmasFooter.appendChild(xmasDecoration('span', 'xmas-bank',
                `<svg viewBox="0 0 260 28" width="100%" height="100%" preserveAspectRatio="none" focusable="false"><<path d="M0 23 Q35 12 68 23 T134 22 T198 22 T260 20 V28 H0Z" fill="#dce6f0" opacity=".6"/><<path d="M0 26q48-7 88 0t87 0 85-1v3H0z" fill="#f3f8f8" opacity=".7"/><<g fill="#a5c4ba"><path d="M34 23l4-7h-2l4-9 4 9h-2l4 7z"/><path d="M141 23l5-9h-2l5-11 5 11h-2l5 9z"/><path d="M181 23l4-7h-2l4-8 4 8h-2l4 7z"/></g><<g fill="none" stroke="#f7faf9" stroke-width="1"><path d="M38 16l2-2 2 2M147 13l2-2 2 2M185 16l2-2 2 2"/></g><</svg>`));
        }
    }

    function xmasCaps() {
        document.querySelectorAll('.qa-grid .qa-btn').forEach((xmasButton) => {
            const xmasBefore = getComputedStyle(xmasButton, '::before').content;
            const xmasAfter = getComputedStyle(xmasButton, '::after').content;
            if ((xmasBefore === 'none' || xmasBefore === 'normal') && (xmasAfter === 'none' || xmasAfter === 'normal')) {
                xmasButton.appendChild(xmasDecoration('span', 'xmas-cap'));
            }
        });
    }

    function xmasLoginDecor() {
        const xmasWrapper = document.querySelector('.login-wrapper');
        if (!xmasWrapper) return;
        const xmasLoginCard = xmasWrapper.querySelector('.card');
        const xmasBrand = xmasWrapper.querySelector('.brand');
        let xmasLoginCap;
        let xmasLoginOrnament;
        if (xmasFull) {
            document.body.appendChild(xmasDecoration('span', 'xmas-login-scene',
                `<svg viewBox="0 0 1200 800" width="100%" height="100%" preserveAspectRatio="xMidYMax slice" focusable="false"><<defs><radialGradient id="xmas-moon-glow"><stop stop-color="#f8eab9" stop-opacity=".5"/><stop offset="1" stop-color="#f8eab9" stop-opacity="0"/></radialGradient></defs><<circle cx="1000" cy="145" r="95" fill="url(#xmas-moon-glow)"/><circle cx="1000" cy="145" r="30" fill="#f3e5ab" opacity=".9"/><circle cx="1010" cy="138" r="27" fill="#183c48" opacity=".55"/><<g fill="#f8edc8" class="xmas-stars"><circle class="xmas-bulb" cx="70" cy="90" r="2"/><circle class="xmas-bulb" cx="200" cy="170" r="1.5"/><circle class="xmas-bulb" cx="300" cy="62" r="2"/><circle class="xmas-bulb" cx="455" cy="120" r="1.4"/><circle class="xmas-bulb" cx="620" cy="58" r="2"/><circle class="xmas-bulb" cx="740" cy="170" r="1.4"/><circle class="xmas-bulb" cx="860" cy="68" r="2"/><circle class="xmas-bulb" cx="1120" cy="215" r="1.8"/></g><<path d="M0 700Q150 655 310 705T620 700T920 690T1200 695V800H0Z" fill="#d7e8eb" opacity=".22"/><<g fill="#071f27"><path d="M0 730l35-100 35 100h-15l27-80 31 80h-16l32-97 35 97h-13v70H0zM1050 735l38-115 40 115h-17l29-90 32 90h-10l38-110v175h-150z"/><path d="M200 741v-49l45-37 45 37v49h16v-67l50-40 50 40v67h18v-51l39-31 39 31v51h180v-60l45-35 45 35v60h23v-47l38-30 38 30v47z"/></g><<g fill="#f8d786" opacity=".85"><path d="M224 699h10v12h-10zm24 0h10v12h-10zm82-15h11v13h-11zm25 0h11v13h-11zm89 14h9v12h-9zm266-7h10v12h-10zm23 0h10v12h-10zm104 10h10v11h-10z"/></g><<path d="M0 758q160-35 320-2t320 0 300 0 260-3v47H0z" fill="#dce6f0" opacity=".85"/><</svg>`));
            if (xmasLoginCard) {
                xmasLoginCap = xmasDecoration('span', 'xmas-login-cap');
                xmasLoginOrnament = xmasDecoration('span', 'xmas-login-ornament',
                    `<svg viewBox="0 0 50 24" width="100%" height="100%" focusable="false"><path d="M25 0v9" stroke="#d4af37"/><rect x="22" y="8" width="6" height="3" rx="1" fill="#e2c76f"/><circle cx="25" cy="17" r="7" fill="#b3263a"/><ellipse cx="22" cy="14" rx="2.3" ry="1.2" fill="#fff" opacity=".65"/></svg>`);
                xmasWrapper.appendChild(xmasLoginCap);
                xmasWrapper.appendChild(xmasLoginOrnament);
            }
        }
        xmasWrapper.appendChild(xmasDecoration('span', 'xmas-login-glow'));
        const xmasPill = xmasDecoration('span', 'xmas-login-pill');
        xmasPill.textContent = xmasFull ? 'SEASON’S GREETINGS' : '✨ Season’s Greetings';
        xmasWrapper.appendChild(xmasPill);
        const xmasPlaceLoginDecor = () => {
            if (!xmasLoginCard || !xmasBrand) {
                xmasPill.style.visibility = 'hidden';
                return;
            }
            if (xmasLoginCap && xmasLoginOrnament) {
                xmasLoginCap.style.top = `${xmasLoginCard.offsetTop}px`;
                xmasLoginOrnament.style.top = `${Math.max(0, xmasLoginCard.offsetTop - 24)}px`;
            }
            const xmasPillTop = xmasLoginCard.offsetTop - xmasPill.offsetHeight - 3;
            xmasPill.style.top = `${xmasPillTop}px`;
            xmasPill.style.visibility = xmasPillTop >= xmasBrand.offsetTop + xmasBrand.offsetHeight ? '' : 'hidden';
        };
        xmasPlaceLoginDecor();
        window.addEventListener('resize', xmasPlaceLoginDecor);
        if (document.fonts) document.fonts.ready.then(xmasPlaceLoginDecor);
    }

    function xmasFlyby() {
        const xmasMotion = matchMedia('(prefers-reduced-motion: reduce)');
        const xmasBells = new Audio();
        xmasBells.preload = 'none';
        xmasBells.loop = true;
        const xmasSoundButton = document.createElement('button');
        xmasSoundButton.type = 'button';
        xmasSoundButton.className = 'xmas-toggle xmas-sound-toggle';
        xmasIgnore(xmasSoundButton);
        const xmasSoundHost = xmasLogin ? document.querySelector('.login-wrapper') : document.body;
        if (!xmasSoundHost) {
            console.warn('Santa bells are unavailable: page chrome is not available.');
            return;
        }
        xmasSoundHost.appendChild(xmasSoundButton);
        let xmasSoundEnabled = xmasRead('xmas-bells') !== 'off';
        let xmasSoundBlocked = false;
        let xmasSoundTimer;
        let xmasSoundAttempt = 0;
        let xmasFlightStart = 0;
        let xmasFlybyNode;
        let xmasFlybyClip;
        function xmasSoundSync() {
            const xmasLabel = xmasSoundBlocked ? 'Enable Santa bells (playback unavailable)' :
                xmasSoundEnabled ? 'Mute Santa bells' : 'Unmute Santa bells';
            xmasSoundButton.textContent = xmasSoundEnabled && !xmasSoundBlocked ? '🔔' : '🔕';
            xmasSoundButton.setAttribute('aria-label', xmasLabel);
            xmasSoundButton.setAttribute('aria-pressed', String(xmasSoundEnabled && !xmasSoundBlocked));
            xmasSoundButton.title = xmasLabel;
        }
        function xmasStopSound() {
            xmasSoundAttempt++;
            clearInterval(xmasSoundTimer);
            xmasBells.pause();
        }
        function xmasPlayBells(xmasUnlockOnly) {
            if (!xmasSoundEnabled) return;
            const xmasAttempt = ++xmasSoundAttempt;
            const xmasFailed = (xmasError) => {
                if (xmasAttempt !== xmasSoundAttempt) return;
                console.warn('Santa bells could not play:', xmasError);
                xmasSoundBlocked = true;
                xmasSoundSync();
            };
            try {
                if (!xmasBells.src) xmasBells.src = xmasBellsUrl;
                xmasBells.currentTime = 0;
                xmasBells.volume = 0;
                Promise.resolve(xmasBells.play()).then(() => {
                    if (xmasAttempt !== xmasSoundAttempt) return;
                    xmasSoundBlocked = false;
                    xmasSoundSync();
                    if (xmasUnlockOnly || !xmasFlybyNode) {
                        xmasBells.pause();
                        return;
                    }
                    clearInterval(xmasSoundTimer);
                    const xmasFadeStart = performance.now();
                    xmasSoundTimer = setInterval(() => {
                        const xmasElapsed = performance.now() - xmasFlightStart;
                        xmasBells.volume = .25 * Math.max(0, Math.min(1, (performance.now() - xmasFadeStart) / 2000, (12000 - xmasElapsed) / 2000));
                    }, 100);
                }).catch(xmasFailed);
            } catch (xmasError) {
                xmasFailed(xmasError);
            }
        }
        function xmasPositionSound() {
            if (xmasLogin) return;
            const xmasSnowToggle = document.querySelector('.xmas-toggle:not(.xmas-sound-toggle)');
            if (!xmasSnowToggle) return;
            const xmasRect = xmasSnowToggle.getBoundingClientRect();
            xmasSoundButton.style.left = `${Math.min(innerWidth - 46, xmasRect.right + 10)}px`;
            xmasSoundButton.style.bottom = `${innerHeight - xmasRect.bottom}px`;
        }
        xmasSoundButton.addEventListener('click', () => {
            if (!xmasSoundBlocked) xmasSoundEnabled = !xmasSoundEnabled;
            xmasSoundBlocked = false;
            xmasWrite('xmas-bells', xmasSoundEnabled ? 'on' : 'off');
            xmasStopSound();
            xmasSoundSync();
            if (xmasSoundEnabled) xmasPlayBells(!xmasFlybyNode);
        });
        window.addEventListener('resize', xmasPositionSound);
        window.addEventListener('storage', (xmasEvent) => {
            if (xmasEvent.key !== 'xmas-bells') return;
            xmasSoundEnabled = xmasEvent.newValue !== 'off';
            xmasSoundBlocked = false;
            xmasStopSound();
            xmasSoundSync();
            if (xmasSoundEnabled && xmasFlybyNode) xmasPlayBells(false);
        });
        xmasPositionSound();
        xmasSoundSync();
        function xmasRemoveFlyby() {
            xmasStopSound();
            if (xmasFlybyClip) xmasFlybyClip.remove();
            else if (xmasFlybyNode) xmasFlybyNode.remove();
            xmasFlybyNode = null;
            xmasFlybyClip = null;
        }
        function xmasLaunch() {
            if (!xmasMotion.matches && !document.hidden && window.scrollY === 0) {
                xmasFlybyNode = xmasDecoration('span', 'xmas-flyby',
                    `<svg viewBox="0 0 300 32" width="100%" height="100%" focusable="false"><path d="M0 25q39-8 79-2" fill="none" stroke="#f1d582" stroke-opacity=".65" stroke-width="2"/><g class="xmas-flyby-team"><path d="M82 21h59l-5 7H91q-7 0-9-7z" fill="#b3263a" stroke="#f3d37e" stroke-width="1.5"/><path d="M88 30h48q6 0 8-4M95 27l-3 3m39-3 3 3" fill="none" stroke="#f3d37e" stroke-width="1.5" stroke-linecap="round"/><path d="M96 21q0-12 9-12 11 0 12 12z" fill="#d43343" stroke="#8c192b" stroke-width="1"/><path d="M96 19h21v3H96z" fill="#fff4e6"/><g class="xmas-santa-head"><circle cx="107" cy="8" r="5" fill="#f3bd9e"/><path d="M102 8q-2 9 5 10 5 0 6-7-3 2-5-1-3 3-6-2z" fill="#fff"/><path d="M101 6q1-9 8-5l5 3-3 2z" fill="#c52238"/><path d="M101 6h11" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="114" cy="4" r="2" fill="#fff"/></g><path d="M113 15q8-2 12-5" fill="none" stroke="#d43343" stroke-width="3" stroke-linecap="round"/><path d="M125 10Q154 12 185 14M125 10Q180 19 250 14" fill="none" stroke="#ffe8a6" stroke-width="1.3" stroke-linecap="round"/><g fill="#e9ce7a"><path d="M159 17q4-6 15-5h8l3-3 3 1-2 4 4 2-2 2-5-1-3 3h-15l-5 2-5-4 2-2z"/><path d="M185 10l2-6 2 4 4-4-2 7z"/><g class="xmas-deer-leg"><path d="M164 19h4l-3 5-4 4h-3l4-6z"/></g><g class="xmas-deer-leg xmas-deer-leg-back"><path d="M175 19h4l3 5 3 3-2 2-5-4z"/></g><g transform="translate(65 0)"><path d="M159 17q4-6 15-5h8l3-3 3 1-2 4 4 2-2 2-5-1-3 3h-15l-5 2-5-4 2-2z"/><path d="M185 10l2-6 2 4 4-4-2 7z"/><g class="xmas-deer-leg xmas-deer-leg-back"><path d="M164 19h4l-3 5-4 4h-3l4-6z"/></g><g class="xmas-deer-leg"><path d="M175 19h4l3 5 3 3-2 2-5-4z"/></g></g></g><circle cx="185" cy="14" r="1" fill="#fff2c4"/><circle cx="250" cy="14" r="1" fill="#fff2c4"/></g></svg>`);
                const xmasFlybyHost = xmasEmployee ? document.querySelector('.topbar') : document.body;
                if (!xmasFlybyHost) {
                    console.warn('Christmas flyby is unavailable: page header is not available.');
                    return;
                }
                if (xmasEmployee) {
                    xmasFlybyClip = xmasDecoration('span', 'xmas-flyby-clip');
                    xmasFlybyClip.appendChild(xmasFlybyNode);
                }
                xmasFlybyHost.insertBefore(xmasFlybyClip || xmasFlybyNode, xmasFlybyHost.firstChild);
                xmasFlightStart = performance.now();
                xmasPlayBells(false);
                setTimeout(xmasRemoveFlyby, 12000);
            }
            setTimeout(xmasLaunch, 180000);
        }
        window.addEventListener('scroll', () => {
            if (window.scrollY > 0) xmasRemoveFlyby();
        }, { passive: true });
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) xmasRemoveFlyby();
        });
        const xmasMotionChange = () => { if (xmasMotion.matches) xmasRemoveFlyby(); };
        if (xmasMotion.addEventListener) xmasMotion.addEventListener('change', xmasMotionChange);
        else xmasMotion.addListener(xmasMotionChange);
        setTimeout(xmasLaunch, 5000);
    }

    function xmasSnow() {
        let xmasEnabled = XMAS.snow && xmasRead('xmas-snow') !== 'off';
        const xmasMotion = matchMedia('(prefers-reduced-motion: reduce)');
        const xmasSnowHost = xmasLogin ? null : document.querySelector(xmasEmployee ? '.topbar' : '.sidebar');
        const xmasToggle = xmasChat ? null : document.createElement('button');
        if (xmasToggle) {
            xmasToggle.type = 'button';
            xmasToggle.className = 'xmas-toggle';
            xmasToggle.textContent = '❄';
            xmasIgnore(xmasToggle);
            document.body.appendChild(xmasToggle);
        }

        let xmasCanvas;
        let xmasContext;
        let xmasFlakes = [];
        let xmasFrame = 0;
        let xmasLastTime = 0;
        let xmasWidth = 0;
        let xmasHeight = 0;

        function xmasPositionToggle() {
            if (!xmasToggle) return;
            const xmasPageSidebar = document.querySelector('.sidebar');
            const xmasSidebarRect = xmasPageSidebar && xmasPageSidebar.getBoundingClientRect();
            let xmasLeft = xmasSidebarRect && xmasSidebarRect.right > 0 && xmasSidebarRect.left < innerWidth
                ? Math.max(12, xmasSidebarRect.right + 12) : 12;
            xmasLeft = Math.min(xmasLeft, Math.max(12, innerWidth - 46));
            const xmasChatButton = document.querySelector('.floating-chat-btn');
            const xmasChatRect = xmasChatButton && xmasChatButton.getBoundingClientRect();
            let xmasBottom = 12;
            if (xmasChatRect && xmasLeft < xmasChatRect.right && xmasLeft + 34 > xmasChatRect.left &&
                innerHeight - xmasBottom > xmasChatRect.top) {
                xmasBottom = Math.max(12, innerHeight - xmasChatRect.top + 10);
            }
            xmasToggle.style.left = `${xmasLeft}px`;
            xmasToggle.style.bottom = `${xmasBottom}px`;
        }

        function xmasResize() {
            xmasPositionToggle();
            if (!xmasCanvas) return;
            xmasWidth = xmasSnowHost ? xmasSnowHost.clientWidth : innerWidth;
            xmasHeight = xmasSnowHost ? xmasSnowHost.clientHeight : innerHeight;
            const xmasRatio = Math.min(devicePixelRatio || 1, 2);
            xmasCanvas.width = Math.round(xmasWidth * xmasRatio);
            xmasCanvas.height = Math.round(xmasHeight * xmasRatio);
            xmasContext.setTransform(xmasRatio, 0, 0, xmasRatio, 0, 0);
            const xmasCount = innerWidth <= 768 ? (xmasFull ? 25 : 12) : (xmasFull ? 70 : 30);
            xmasFlakes = Array.from({ length: xmasCount }, (xmasUnused, xmasIndex) => {
                const xmasFar = xmasFull && xmasIndex % 2 === 0;
                return {
                    x: Math.random() * xmasWidth,
                    y: Math.random() * xmasHeight,
                    radius: xmasFar ? .7 + Math.random() : 1 + Math.random() * 2,
                    opacity: xmasFar ? .12 + Math.random() * .1 : .18 + Math.random() * .28,
                    speed: xmasFar ? 5 + Math.random() * 7 : 8 + Math.random() * 12,
                    drift: (Math.random() - .5) * 8,
                    phase: Math.random() * Math.PI * 2,
                    far: xmasFar
                };
            });
        }

        function xmasDraw(xmasTime) {
            const xmasDelta = xmasLastTime ? Math.min((xmasTime - xmasLastTime) / 1000, .05) : 0;
            xmasLastTime = xmasTime;
            xmasContext.clearRect(0, 0, xmasWidth, xmasHeight);
            xmasFlakes.forEach((xmasFlake) => {
                const xmasWind = xmasFull ? Math.sin(xmasTime / 2000 + xmasFlake.phase) * 4 : 0;
                xmasFlake.x = (xmasFlake.x + (xmasFlake.drift + xmasWind) * xmasDelta + xmasWidth) % xmasWidth;
                xmasFlake.y = (xmasFlake.y + xmasFlake.speed * xmasDelta) % xmasHeight;
                if (xmasFlake.far) {
                    xmasContext.beginPath();
                    xmasContext.fillStyle = `rgba(220, 235, 244, ${xmasFlake.opacity * .3})`;
                    xmasContext.arc(xmasFlake.x, xmasFlake.y, xmasFlake.radius * 1.8, 0, Math.PI * 2);
                    xmasContext.fill();
                }
                xmasContext.beginPath();
                xmasContext.fillStyle = `rgba(210, 224, 235, ${xmasFlake.opacity})`;
                xmasContext.arc(xmasFlake.x, xmasFlake.y, xmasFlake.radius, 0, Math.PI * 2);
                xmasContext.fill();
            });
            xmasFrame = requestAnimationFrame(xmasDraw);
        }

        function xmasSync() {
            if (xmasToggle) {
                xmasToggle.setAttribute('aria-pressed', String(xmasEnabled));
                xmasToggle.setAttribute('aria-label', xmasEnabled ? 'Turn snowfall off' : 'Turn snowfall on');
            }
            if (xmasFrame) cancelAnimationFrame(xmasFrame);
            xmasFrame = 0;
            xmasLastTime = 0;
            if (xmasCanvas) {
                xmasContext.clearRect(0, 0, xmasWidth, xmasHeight);
                xmasCanvas.hidden = !xmasEnabled || xmasMotion.matches;
                if (xmasEnabled && !xmasMotion.matches && !document.hidden) {
                    xmasFrame = requestAnimationFrame(xmasDraw);
                }
            }
        }

        if (xmasFull || xmasDashboard || xmasLogin) {
            xmasCanvas = xmasDecoration('canvas', 'xmas-canvas');
            xmasContext = xmasCanvas.getContext('2d');
            if (xmasContext && (xmasLogin || xmasSnowHost)) {
                (xmasSnowHost || document.body).appendChild(xmasCanvas);
            }
            else {
                console.warn('Christmas snowfall is unavailable: canvas or page chrome is not available.');
                xmasCanvas = null;
            }
        }
        if (xmasToggle) {
            xmasToggle.addEventListener('click', () => {
                xmasEnabled = !xmasEnabled;
                xmasWrite('xmas-snow', xmasEnabled ? 'on' : 'off');
                xmasSync();
            });
        }
        document.addEventListener('visibilitychange', xmasSync);
        window.addEventListener('resize', xmasResize);
        if (xmasMotion.addEventListener) xmasMotion.addEventListener('change', xmasSync);
        else xmasMotion.addListener(xmasSync);
        xmasResize();
        xmasSync();
    }

    document.documentElement.classList.add('xmas');
    if (xmasFull) document.documentElement.classList.add('xmas-full');
    if (xmasLogin) document.documentElement.classList.add('xmas-login');
    if (xmasEmployee) document.documentElement.classList.add('xmas-employee');
    if (xmasChat) document.documentElement.classList.add('xmas-chat');
    if (xmasDashboard) xmasCard();
    if (!xmasEmployee && !xmasLogin) xmasSidebar();
    if (xmasDashboard) xmasCaps();
    if (xmasLogin) xmasLoginDecor();
    const xmasInit = () => {
        if (!xmasLogin) xmasLights();
        if (!xmasEmployee) xmasLogo();
        if (!xmasChat || xmasFull) xmasSnow();
        if (xmasFull && (xmasDashboard || xmasEmployee || xmasLogin)) xmasFlyby();
    };
    if ('requestIdleCallback' in window) window.requestIdleCallback(xmasInit);
    else setTimeout(xmasInit, 1);
})();
