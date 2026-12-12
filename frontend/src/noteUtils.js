// Связь заметки с занятием: «предмет + дата + время начала».
// Так заметка переживает обновление расписания (id занятий в ruz могут меняться).

export const normSubject = (s) => (typeof s === 'string' ? s.trim().toLowerCase() : '');

// "2026-12-07" (и "2026.12.07" на всякий случай) -> "2026-12-07"
export function dateKey(d) {
    const m = String(d || '').match(/^(\d{4})[-.](\d{2})[-.](\d{2})/);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

// "9:00" или "09:00:00" -> "09:00"
export function timeKey(t) {
    const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
    return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
}

// Что записывать в заметку, чтобы привязать её к этой паре
export function lessonRef(lesson) {
    return {
        subject: typeof lesson.subject === 'string' ? lesson.subject.trim() : '',
        date: dateKey(lesson.day_date),
        start: timeKey(lesson.time_start || lesson.start_time),
    };
}

// Заметки, привязанные именно к этой паре
export function notesForLesson(notes, lesson) {
    const ref = lessonRef(lesson);
    if (!ref.subject || !ref.date) return [];
    return notes.filter(
        (n) =>
            normSubject(n.subject_name) === normSubject(ref.subject) &&
            n.lesson_date === ref.date &&
            (n.lesson_start || '') === ref.start
    );
}

// Все заметки по предмету (и привязанные к парам, и общие)
export function notesForSubject(notes, subject) {
    const key = normSubject(subject);
    if (!key) return [];
    return notes.filter((n) => normSubject(n.subject_name) === key);
}

export function preview(text, max = 200) {
    const t = (text || '').trim();
    return t.length > max ? t.slice(0, max).trimEnd() + '…' : t;
}

// "7 декабря, 10:00"
export function formatLessonBinding(date, start) {
    if (!date) return '';
    const d = new Date(`${date}T12:00:00`);
    const day = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    return start ? `${day}, ${start}` : day;
}
