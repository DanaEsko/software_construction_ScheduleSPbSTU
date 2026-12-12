
import { lessonTime, lessonType, lessonTeachers, lessonRooms, lessonTypeStyle } from '../lessonUtils';
import LessonNotes from './LessonNotes';

// Карточка пары: время, тип, преподаватель, аудитория и корпус, а под ней заметки к паре.
export default function LessonCard({ lesson, notes, onNotesChanged }) {
    const type = lessonType(lesson);
    const teachers = lessonTeachers(lesson);
    const rooms = lessonRooms(lesson);

    return (
        <div style={{
            padding: 20,
            border: '1px solid var(--border)',
            borderRadius: 12,
            background: 'var(--surface, #fafafa)',
            textAlign: 'left',
            boxShadow: 'var(--shadow)',
        }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 15 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 style={{ margin: '0 0 8px 0', color: 'var(--text-h)' }}>
                        {lesson.subject || lesson.name || 'Неизвестный предмет'}
                    </h3>

                    <div style={{
                        fontSize: 14,
                        color: 'var(--text)',
                        display: 'flex',
                        gap: 15,
                        flexWrap: 'wrap',
                    }}>
                        <span>🕒 {lessonTime(lesson) || 'Время не указано'}</span>
                        {teachers.length > 0 && <span>👨‍🏫 {teachers.join(', ')}</span>}
                        {rooms.length > 0 && (
                            <span>🚪 {rooms.map(r => (r.building ? `${r.room}, ${r.building}` : r.room)).join('; ')}</span>
                        )}
                    </div>

                    {lesson.additional_info && (
                        <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>
                            {lesson.additional_info}
                        </div>
                    )}
                </div>

                <div style={{
                    padding: '6px 12px',
                    borderRadius: 20,
                    fontSize: 14,
                    fontWeight: 'bold',
                    textAlign: 'center',
                    minWidth: 80,
                    ...lessonTypeStyle(type),
                }}>
                    {type || 'Занятие'}
                </div>
            </div>

            <LessonNotes lesson={lesson} notes={notes} onChanged={onNotesChanged} />
        </div>
    );
}
