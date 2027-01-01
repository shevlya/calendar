const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const DEFAULT_YEAR = 2027;
const DATA_URL = 'data.json';
const BOOK_URL = 'draft.txt';
const SOURCE_LABEL = 'Дуглас Адамс, «Автостопом по Галактике»';
const YEAR_FROM = 2024;
const YEAR_COUNT = 12;

let data = null;
let bookSnippets = [];
let currentYear = DEFAULT_YEAR;
let popupMonth = 1;
let popupYear = DEFAULT_YEAR;
const yearMaps = {};
let lastSurpriseKey = null;

const monthsGrid = document.getElementById('monthsGrid');
const yearSelect = document.getElementById('yearSelect');
const monthOverlay = document.getElementById('monthOverlay');
const monthContent = document.getElementById('monthContent');
const dayOverlay = document.getElementById('dayOverlay');
const dayContent = document.getElementById('dayContent');
const surpriseOverlay = document.getElementById('surpriseOverlay');
const surpriseContent = document.getElementById('surpriseContent');
const boneButton = document.getElementById('boneButton');
const prevMonthBtn = document.getElementById('prevMonth');
const nextMonthBtn = document.getElementById('nextMonth');

function getDaysInMonth(year, month) {
    return new Date(year, month, 0).getDate();
}

function getFirstWeekday(year, month) {
    return (new Date(year, month - 1, 1).getDay() + 6) % 7;
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function findCharacter(month) {
    return data.characters.find(c => c.month === month);
}

function extractSnippets(text) {
    text = text.replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ');
    text = text.replace(/Глава\s+\d+/g, ' ');
    text = text.replace(/\s+/g, ' ').trim();

    const rawSentences = text.match(/[^.!?…]+[.!?…]+/g) || [text];
    const sentences = rawSentences.map(s => s.trim()).filter(s => s.length >= 20);

    const seen = new Set();
    const snippets = [];
    let buf = '';

    const push = str => {
        const clean = str.replace(/\s+/g, ' ').trim();
        if (clean.length < 50 || seen.has(clean)) return;
        seen.add(clean);
        snippets.push(clean);
    };

    for (const s of sentences) {
        const candidate = buf ? `${buf} ${s}` : s;
        if (buf && candidate.length > 300) {
            push(buf);
            buf = s;
        } else {
            buf = candidate;
        }
        if (buf.length >= 180) {
            push(buf);
            buf = '';
        }
    }
    if (buf.length >= 60) push(buf);

    return snippets;
}

function mulberry32(a) {
    return function () {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

function makeYearMap(year) {
    if (yearMaps[year]) return yearMaps[year];

    const pool = bookSnippets.slice();
    const rng = mulberry32((year * 2654435761) >>> 0);
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const map = {};
    let idx = 0;
    for (let m = 1; m <= 12; m++) {
        const cnt = getDaysInMonth(year, m);
        for (let d = 1; d <= cnt; d++) {
            map[`${m}-${d}`] = pool[idx % pool.length];
            idx++;
        }
    }
    yearMaps[year] = map;
    return map;
}

function getQuote(year, month, day) {
    if (bookSnippets.length) {
        return makeYearMap(year)[`${month}-${day}`] || 'Фрагмент не найден.';
    }
    const list = data?.quotes?.[String(month)];
    if (!list || !list.length) return 'Цитата не найдена.';
    return list[(day - 1) % list.length];
}

async function loadBook() {
    try {
        const res = await fetch(BOOK_URL);
        if (!res.ok) return false;
        bookSnippets = extractSnippets(await res.text());
        console.log(`draft.txt: ${bookSnippets.length} уникальных фрагментов`);
        return bookSnippets.length > 0;
    } catch {
        return false;
    }
}

function buildWeekdaysHeader(tag) {
    const cells = WEEKDAYS.map(d => `<span>${d}</span>`).join('');
    return `<${tag} class="cal-head">${cells}</${tag}>`;
}

function buildEmptyCells(count) {
    return '<span class="empty"></span>'.repeat(count);
}

function buildMiniCalendar(year, month) {
    const days = getDaysInMonth(year, month);
    const offset = getFirstWeekday(year, month);
    const cells = Array.from({ length: days }, (_, i) =>
        `<span class="mini-day">${i + 1}</span>`
    ).join('');
    return `${buildWeekdaysHeader('span')}<span class="cal-grid">${buildEmptyCells(offset)}${cells}</span>`;
}

function buildFullCalendar(year, month) {
    const days = getDaysInMonth(year, month);
    const offset = getFirstWeekday(year, month);
    const cells = Array.from({ length: days }, (_, i) =>
        `<button class="day" data-day="${i + 1}" type="button">${i + 1}</button>`
    ).join('');
    return `${buildWeekdaysHeader('div')}<div class="cal-grid">${buildEmptyCells(offset)}${cells}</div>`;
}

function buildDayHtml(year, month, day, badge = '') {
    const quote = getQuote(year, month, day);
    const ch = findCharacter(month);
    return `
    ${badge}
    <div class="day-date">${day} ${escapeHtml(ch.name)} ${year}</div>
    <div class="day-quote">${escapeHtml(quote)}</div>
    <div class="day-source">${SOURCE_LABEL}</div>
  `;
}

function renderYearSelect() {
    yearSelect.innerHTML = Array.from({ length: YEAR_COUNT }, (_, i) => YEAR_FROM + i)
        .map(y => `<option value="${y}" ${y === currentYear ? 'selected' : ''}>${y}</option>`)
        .join('');
}

function renderMainGrid() {
    if (!data) return;
    monthsGrid.innerHTML = data.characters.map(ch => `
    <button class="month-card ${ch.color}" data-month="${ch.month}" type="button" title="Открыть ${escapeHtml(ch.name)}">
      <span class="emoji">${ch.emoji}</span>
      <span class="mname">${escapeHtml(ch.name)}</span>
      <span class="hero">${escapeHtml(ch.hero)}</span>
      ${buildMiniCalendar(currentYear, ch.month)}
    </button>
  `).join('');
}

function renderMonthPopup() {
    const ch = findCharacter(popupMonth);
    monthContent.innerHTML = `
    <div class="month-title">
      <span class="emoji">${ch.emoji}</span>
      <div>
        <h2>${escapeHtml(ch.name)} ${popupYear}</h2>
        <div class="hero">${escapeHtml(ch.hero)}</div>
      </div>
    </div>
    <div class="full-cal">${buildFullCalendar(popupYear, popupMonth)}</div>
  `;
}

function openMonthPopup(month) {
    popupMonth = month;
    popupYear = currentYear;
    renderMonthPopup();
    monthOverlay.classList.remove('hidden');
}

function openDayPopup(day) {
    dayContent.innerHTML = buildDayHtml(popupYear, popupMonth, day);
    dayOverlay.classList.remove('hidden');
}

function pickRandomDate() {
    const month = 1 + Math.floor(Math.random() * 12);
    const days = getDaysInMonth(currentYear, month);
    const day = 1 + Math.floor(Math.random() * days);
    return { month, day };
}

function showSurprise() {
    let { month, day } = pickRandomDate();
    let key = `${currentYear}-${month}-${day}`;
    let guard = 0;
    while (key === lastSurpriseKey && guard < 12) {
        ({ month, day } = pickRandomDate());
        key = `${currentYear}-${month}-${day}`;
        guard++;
    }
    lastSurpriseKey = key;

    surpriseContent.innerHTML = buildDayHtml(
        currentYear, month, day,
        '<div class="surprise-badge">🦴 Кость брошена</div>'
    );
    surpriseOverlay.classList.remove('hidden');
}

function bindOverlayClose(overlay, onClose) {
    overlay.addEventListener('click', e => {
        if (e.target !== overlay) return;
        overlay.classList.add('hidden');
        if (onClose) onClose();
    });
}

function bindMonthNav(delta) {
    const btn = delta < 0 ? prevMonthBtn : nextMonthBtn;
    btn.addEventListener('click', e => {
        e.stopPropagation();
        popupMonth = ((popupMonth - 1 + delta + 12) % 12) + 1;
        renderMonthPopup();
    });
}

if (boneButton) {
    boneButton.addEventListener('click', () => {
        if (!data || !data.characters) return;
        boneButton.classList.add('shaking');
        setTimeout(() => boneButton.classList.remove('shaking'), 500);
        showSurprise();
    });
}

monthsGrid.addEventListener('click', e => {
    const card = e.target.closest('.month-card');
    if (card) openMonthPopup(Number(card.dataset.month));
});

yearSelect.addEventListener('change', e => {
    currentYear = Number(e.target.value);
    renderMainGrid();
    if (!monthOverlay.classList.contains('hidden')) {
        popupYear = currentYear;
        renderMonthPopup();
    }
});

bindMonthNav(-1);
bindMonthNav(1);

monthContent.addEventListener('click', e => {
    const dayBtn = e.target.closest('.day');
    if (dayBtn) openDayPopup(Number(dayBtn.dataset.day));
});

bindOverlayClose(monthOverlay, () => dayOverlay.classList.add('hidden'));
bindOverlayClose(dayOverlay);
bindOverlayClose(surpriseOverlay);

async function init() {
    try {
        const res = await fetch(DATA_URL);
        if (!res.ok) throw new Error(`data.json: HTTP ${res.status}`);
        data = await res.json();
    } catch (err) {
        monthsGrid.innerHTML =
            '<p>Не удалось загрузить <code>data.json</code></p>';
        return;
    }

    const bookOk = await loadBook();
    if (!bookOk) {
        console.warn('draft.txt не загружен, используются короткие цитаты из data.json');
    }

    renderYearSelect();
    renderMainGrid();
}

init();