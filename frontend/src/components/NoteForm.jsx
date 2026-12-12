import { useId, useState } from 'react';

const inputStyle = { padding: 10, fontSize: 15, borderRadius: 4, border: '1px solid #ccc', width: '100%', boxSizing: 'border-box' };
const labelStyle = { display: 'block', marginBottom: 4, fontSize: 14, color: '#666' };

// Форма заметки: используется и для создания, и для редактирования
// (на странице «Заметки» и под парой в расписании).
export default function NoteForm({ initial, showSubject = false, subjects = [], submitLabel, busy, onSubmit, onCancel }) {
    const [title, setTitle] = useState(initial?.title || '');
    const [body, setBody] = useState(initial?.body || '');
    const [subject, setSubject] = useState(initial?.subject || '');
    const listId = useId();

    const handleSubmit = (e) => {
        e.preventDefault();
        onSubmit({ title: title.trim(), body: body.trim(), subject_name: subject.trim() });
    };

    return (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
                <label style={labelStyle}>Заголовок *</label>
                <input
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    placeholder="Например, Лекция 3: нормальные формы"
                    required
                    maxLength={200}
                    style={inputStyle}
                />
            </div>

            {showSubject && (
                <div>
                    <label style={labelStyle}>Предмет</label>
                    <input
                        value={subject}
                        onChange={e => setSubject(e.target.value)}
                        placeholder="Например, Базы данных"
                        list={listId}
                        maxLength={100}
                        style={inputStyle}
                    />
                    <datalist id={listId}>
                        {subjects.map(s => <option key={s} value={s} />)}
                    </datalist>
                </div>
            )}

            <div>
                <label style={labelStyle}>Текст заметки</label>
                <textarea
                    value={body}
                    onChange={e => setBody(e.target.value)}
                    placeholder="Конспект, мысли, вопросы к преподавателю..."
                    rows={4}
                    maxLength={20000}
                    style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
                />
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
                <button
                    type="submit"
                    disabled={busy}
                    style={{ padding: '8px 18px', background: '#28a745', color: 'white', border: 'none', borderRadius: 4, cursor: busy ? 'not-allowed' : 'pointer' }}
                >
                    {busy ? 'Сохраняем...' : submitLabel}
                </button>
                {onCancel && (
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={busy}
                        style={{ padding: '8px 18px', background: 'white', border: '1px solid #ccc', borderRadius: 4, cursor: 'pointer' }}
                    >
                        Отмена
                    </button>
                )}
            </div>
        </form>
    );
}
