import { useState } from 'react';
import { Link } from 'react-router-dom';
import { createNote, updateNote, deleteNote } from '../api';
import { lessonRef, notesForLesson, notesForSubject, preview } from '../noteUtils';
import NoteForm from './NoteForm';

const errorText = (err) => err.response?.data?.message || err.message;
const linkButton = (color) => ({ background: 'none', border: 'none', color, cursor: 'pointer', padding: 0, fontSize: 13 });

// Заметки под карточкой пары: те, что привязаны к этому занятию, и кнопка «Добавить».
export default function LessonNotes({ lesson, notes, onChanged }) {
    const [adding, setAdding] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [busyId, setBusyId] = useState(null);

    const ref = lessonRef(lesson);
    if (!ref.subject) return null; // без названия предмета заметку не к чему привязать

    const lessonNotes = notesForLesson(notes, lesson);
    const subjectCount = notesForSubject(notes, ref.subject).length;

    const run = async (id, action, errPrefix) => {
        setBusyId(id);
        try {
            await action();
            await onChanged();
            return true;
        } catch (err) {
            alert(`${errPrefix}: ${errorText(err)}`);
            return false;
        } finally {
            setBusyId(null);
        }
    };

    const handleCreate = async (data) => {
        const payload = { title: data.title, body: data.body, subject_name: ref.subject };
        if (ref.date) payload.lesson_date = ref.date;
        if (ref.date && ref.start) payload.lesson_start = ref.start;
        if (await run('new', () => createNote(payload), 'Не удалось сохранить заметку')) setAdding(false);
    };

    const handleSave = async (id, data) => {
        if (await run(id, () => updateNote(id, { title: data.title, body: data.body }), 'Не удалось изменить заметку')) {
            setEditingId(null);
        }
    };

    const handleDelete = async (note) => {
        if (!window.confirm(`Удалить заметку «${note.title}»?`)) return;
        await run(note.id, () => deleteNote(note.id), 'Не удалось удалить заметку');
    };

    return (
        <div style={{ borderTop: '1px dashed #d0d0d0', marginTop: 14, paddingTop: 12 }}>
            {lessonNotes.map(n => (
                editingId === n.id ? (
                    <div key={n.id} style={{ marginBottom: 10, padding: 12, border: '1px solid #007bff', borderRadius: 6, background: 'white' }}>
                        <NoteForm
                            initial={{ title: n.title, body: n.body }}
                            submitLabel="Сохранить"
                            busy={busyId === n.id}
                            onSubmit={(data) => handleSave(n.id, data)}
                            onCancel={() => setEditingId(null)}
                        />
                    </div>
                ) : (
                    <div key={n.id} style={{ marginBottom: 10, padding: 10, background: '#fffbe6', border: '1px solid #f0e6a8', borderRadius: 6 }}>
                        <div style={{ fontWeight: 'bold', fontSize: 14 }}>📓 {n.title}</div>
                        {n.body && (
                            <div style={{ fontSize: 14, color: '#444', marginTop: 4, whiteSpace: 'pre-wrap' }}>{preview(n.body)}</div>
                        )}
                        <div style={{ marginTop: 6, display: 'flex', gap: 12 }}>
                            <button onClick={() => setEditingId(n.id)} disabled={busyId === n.id} style={linkButton('#007bff')}>Изменить</button>
                            <button onClick={() => handleDelete(n)} disabled={busyId === n.id} style={linkButton('#dc3545')}>Удалить</button>
                        </div>
                    </div>
                )
            ))}

            {adding ? (
                <div style={{ padding: 12, border: '1px solid #28a745', borderRadius: 6, background: 'white' }}>
                    <NoteForm
                        submitLabel="Сохранить заметку"
                        busy={busyId === 'new'}
                        onSubmit={handleCreate}
                        onCancel={() => setAdding(false)}
                    />
                </div>
            ) : (
                <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button onClick={() => setAdding(true)} style={{ ...linkButton('#28a745'), fontSize: 14 }}>
                        ＋ Заметка к этой паре
                    </button>
                    {subjectCount > lessonNotes.length && (
                        <Link to={`/notes?subject=${encodeURIComponent(ref.subject)}`} style={{ fontSize: 13, color: '#007bff' }}>
                            Все заметки по предмету ({subjectCount})
                        </Link>
                    )}
                </div>
            )}
        </div>
    );
}
