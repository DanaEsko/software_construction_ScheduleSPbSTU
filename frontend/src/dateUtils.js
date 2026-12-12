// Работа с датами в формате "2026-12-07" в местном времени.
// Не используем toISOString(): он даёт дату по UTC, и около полуночи день может «съехать».

export const WEEKDAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const pad = (n) => String(n).padStart(2, '0');

export function toISODate(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO() {
    return toISODate(new Date());
}

// Берём полдень, чтобы переход на летнее/зимнее время не сдвигал день
export function parseISODate(s) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
}

export function addDays(s, n) {
    const d = parseISODate(s);
    d.setDate(d.getDate() + n);
    return toISODate(d);
}

// Понедельник той недели, в которую попадает дата
export function mondayOf(s) {
    const d = parseISODate(s);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return toISODate(d);
}

// Семь дат недели, начиная с понедельника
export function weekDays(monday) {
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

// "Среда, 9 декабря"
export function formatDayTitle(s) {
    const t = parseISODate(s).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
    return t.charAt(0).toUpperCase() + t.slice(1);
}

// Название месяца в родительном падеже: "декабря"
const monthGenitive = (d) => d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }).replace(/^\d+\s*/, '');

// "7 – 13 декабря 2026", "28 декабря – 3 января 2027"
export function formatWeekRange(monday) {
    const a = parseISODate(monday);
    const b = parseISODate(addDays(monday, 6));
    if (a.getFullYear() !== b.getFullYear()) {
        return `${a.getDate()} ${monthGenitive(a)} ${a.getFullYear()} – ${b.getDate()} ${monthGenitive(b)} ${b.getFullYear()}`;
    }
    if (a.getMonth() !== b.getMonth()) {
        return `${a.getDate()} ${monthGenitive(a)} – ${b.getDate()} ${monthGenitive(b)} ${b.getFullYear()}`;
    }
    return `${a.getDate()} – ${b.getDate()} ${monthGenitive(b)} ${b.getFullYear()}`;
}
