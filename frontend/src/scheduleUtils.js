import { dateKey, timeKey } from './noteUtils';

// Разбирает ответ /schedule (ответ ruz за неделю) в удобный вид:
// { error, byDate: { "2026-12-07": [пары по времени начала] } }
// К каждой паре добавляется day_date (нужен для привязки заметок).
// Принимает основной формат ruz ({ days: [{ date, lessons }] }) и запасные варианты.
export function parseSchedule(data) {
    if (data && typeof data === 'object' && !Array.isArray(data) && data.error === true) {
        return { error: data.text || 'Ошибка получения данных', byDate: {} };
    }

    const flat = [];
    const push = (lesson, date) => {
        if (!lesson || typeof lesson !== 'object') return;
        flat.push({ ...lesson, day_date: dateKey(date || lesson.day_date || lesson.date) });
    };

    if (Array.isArray(data)) {
        data.forEach((l) => push(l));
    } else if (data && typeof data === 'object') {
        const days = Array.isArray(data.days) ? data.days : Array.isArray(data.schedules) ? data.schedules : null;
        if (days) {
            days.forEach((day) => {
                if (day && Array.isArray(day.lessons)) day.lessons.forEach((l) => push(l, day.date));
            });
        } else if (Array.isArray(data.lessons)) {
            data.lessons.forEach((l) => push(l));
        }
    }

    const byDate = {};
    flat.forEach((l) => {
        if (!l.day_date) return; // без даты пару некуда поставить
        (byDate[l.day_date] ||= []).push(l);
    });
    const start = (l) => timeKey(l.time_start || l.start_time);
    Object.values(byDate).forEach((list) => list.sort((a, b) => start(a).localeCompare(start(b))));

    return { error: '', byDate };
}
