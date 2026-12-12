// Достаёт из пары расписания ruz то, что показываем студенту.
// Основные имена полей — как в ответе ruz СПбПУ (time_start, teachers, auditories, typeObj),
// запасные нужны на случай, если формат немного отличается.

const text = (v) => (typeof v === 'string' ? v.trim() : '');

// "10:00–11:30"
export function lessonTime(lesson) {
    const start = text(lesson.time_start) || text(lesson.start_time);
    const end = text(lesson.time_end) || text(lesson.end_time);
    if (start && end) return `${start}–${end}`;
    return start || text(lesson.time);
}

// "Лекции", "Практика", "Лабораторные" и т.д.
export function lessonType(lesson) {
    const obj = lesson.typeObj || lesson.type_obj;
    if (obj && typeof obj === 'object') {
        return text(obj.name) || text(obj.abbr);
    }
    return text(lesson.type);
}

// ["Иванов Иван Иванович", ...]
export function lessonTeachers(lesson) {
    let list = [];
    if (Array.isArray(lesson.teachers)) list = lesson.teachers;
    else if (lesson.teacher) list = [lesson.teacher];

    return list
        .map((t) => {
            if (typeof t === 'string') return t.trim();
            if (!t || typeof t !== 'object') return '';
            return (
                text(t.full_name) ||
                [t.last_name, t.first_name, t.middle_name].map(text).filter(Boolean).join(' ') ||
                text(t.name)
            );
        })
        .filter(Boolean);
}

// [{ room: "302", building: "Гидробашня" }, ...]
export function lessonRooms(lesson) {
    let list = [];
    if (Array.isArray(lesson.auditories)) list = lesson.auditories;
    else if (lesson.auditory || lesson.room || lesson.audience) {
        list = [lesson.auditory || lesson.room || lesson.audience];
    }

    return list
        .map((a) => {
            if (typeof a === 'string') return { room: a.trim(), building: '' };
            if (!a || typeof a !== 'object') return { room: '', building: '' };
            const b = a.building;
            const building = b && typeof b === 'object' ? text(b.name) || text(b.abbr) : text(b);
            return { room: text(a.name) || text(a.number), building };
        })
        .filter((r) => r.room || r.building);
}

// Цвет плашки с типом занятия
export function lessonTypeStyle(typeName) {
    const t = (typeName || '').toLowerCase();
    if (t.includes('лекц')) return { background: '#e3f2fd', color: '#1976d2' };
    if (t.includes('лаб')) return { background: '#fff3e0', color: '#e65100' };
    if (t.includes('практ') || t.includes('семинар')) return { background: '#e8f5e9', color: '#2e7d32' };
    if (t.includes('экзам') || t.includes('зач') || t.includes('консульт')) return { background: '#fdecea', color: '#c62828' };
    return { background: '#eeeeee', color: '#555555' };
}
