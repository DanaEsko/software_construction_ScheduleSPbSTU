import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getNotes, createNote, updateNote, deleteNote } from '../api';
import { normSubject, formatLessonBinding } from '../noteUtils';
import NoteForm from '../components/NoteForm';

// Загружает заметки (q — поисковый запрос). Возвращает { list, failed }.
async function fetchNotes(q = '') {
    try {
        const res = await getNotes(q);
        return { list: Array.isArray(res.data) ? res.data : [], failed: false };
    } catch (err) {
        console.error('Ошибка загрузки заметок:', err);
        return { list: [], failed: true };
    }
}

const errorText = (err) => err.response?.data?.message || err.message;
const linkButton = (color) => ({ background: 'none', border: 'none', color, cursor: 'pointer', padding: 0, fontSize: 14 });

export default function Notes() {
    const [params, setParams] = useSearchParams();
    const subjectFilter = params.get('subject') || '';

    const [notes, setNotes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [query, setQuery] = useState('');          // то, что напечатано в поиске
    const [appliedQuery, setAppliedQuery] = useState(''); // по чему реально искали
    const [searching, setSearching] = useState(false);
    const [creating, setCreating] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [busyId, setBusyId] = useState(null);

    useEffect(() => {
        let cancelled = false;
        fetchNotes().then(({ list, failed }) => {
            if (!cancelled) {
                setNotes(list);
                setFailed(failed);
                setLoading(false);
            }
        });
        return () => { cancelled = true; };
    }, []);

    const reload = async (q = appliedQuery) => {
        const { list, failed } = await fetchNotes(q);
        setNotes(list);
        setFailed(failed);
    };

    const handleSearch = async (e) => {
        e.preventDefault();
        const q = query.trim();
        setSearching(true);
        setAppliedQuery(q);
        await reload(q);
        setSearching(false);
    };

    const resetSearch = async () => {
        setQuery('');
        setAppliedQuery('');
        await reload('');
    };

    const setSubjectFilter = (value) => {
        if (value) setParams({ subject: value });
        else setParams({});
    };

    const handleCreate = async (data) => {
        setBusyId('new');
        try {
            await createNote(data);
            setCreating(false);
            await reload();
        } catch (err) {
            alert('Не удалось сохранить заметку: ' + errorText(err));
        } finally {
            setBusyId(null);
        }
    };

    const handleSave = async (id, data) => {
        setBusyId(id);
        try {
            await updateNote(id, data);
            setEditingId(null);
            await reload();
        } catch (err) {
            alert('Не удалось изменить заметку: ' + errorText(err));
        } finally {
            setBusyId(null);
        }
    };

    const handleDelete = async (note) => {
        if (!window.confirm(`Удалить заметку «${note.title}»?`)) return;
        setBusyId(note.id);
        try {
            await deleteNote(note.id);
            if (editingId === note.id) setEditingId(null);
            await reload();
        } catch (err) {
            alert('Не удалось удалить заметку: ' + errorText(err));
        } finally {
            setBusyId(null);
        }
    };

    // предметы для фильтра и подсказок в форме
    const subjects = [...new Set(notes.map(n => (n.subject_name || '').trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, 'ru'));
    const subjectOptions = subjectFilter && !subjects.some(s => normSubject(s) === normSubject(subjectFilter))
        ? [subjectFilter, ...subjects]
        : subjects;

    const visible = subjectFilter
        ? notes.filter(n => normSubject(n.subject_name) === normSubject(subjectFilter))
        : notes;

    let emptyText = 'Заметок пока нет. Создайте первую!';
    if (appliedQuery) emptyText = `По запросу «${appliedQuery}» ничего не найдено. Поиск работает по целым словам.`;
    else if (subjectFilter) emptyText = `По предмету «${subjectFilter}» заметок пока нет.`;

    return (
        <div style={{ padding: 40, maxWidth: 800, margin: '0 auto' }}>
            <h2>Мои заметки</h2>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 20 }}>
                <form onSubmit={handleSearch} style={{ display: 'flex', gap: 8, flex: 1, minWidth: 240 }}>
                    <input
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder="Поиск по заголовку и тексту"
                        aria-label="Поиск по заметкам"
                        style={{ padding: 10, flex: 1, minWidth: 0, borderRadius: 4, border: '1px solid #ccc', fontSize: 15 }}
                    />
                    <button type="submit" disabled={searching} style={{ padding: '10px 16px', cursor: 'pointer' }}>
                        {searching ? 'Ищем...' : 'Найти'}
                    </button>
                    {appliedQuery && (
                        <button type="button" onClick={resetSearch} style={{ padding: '10px 16px', cursor: 'pointer' }}>
                            Сбросить
                        </button>
                    )}
                </form>

                <select
                    value={subjectFilter}
                    onChange={e => setSubjectFilter(e.target.value)}
                    aria-label="Фильтр по предмету"
                    style={{ padding: 10, borderRadius: 4, border: '1px solid #ccc', fontSize: 15 }}
                >
                    <option value="">Все предметы</option>
                    {subjectOptions.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
            </div>

            {creating ? (
                <div style={{ marginBottom: 25, padding: 20, border: '1px solid #28a745', borderRadius: 8 }}>
                    <NoteForm
                        initial={{ subject: subjectFilter }}
                        showSubject
                        subjects={subjects}
                        submitLabel="Сохранить заметку"
                        busy={busyId === 'new'}
                        onSubmit={handleCreate}
                        onCancel={() => setCreating(false)}
                    />
                </div>
            ) : (
                <button
                    onClick={() => setCreating(true)}
                    style={{ marginBottom: 25, padding: '10px 20px', background: '#28a745', color: 'white', border: 'none', borderRadius: 4, cursor: 'pointer' }}
                >
                    ＋ Новая заметка
                </button>
            )}

            {loading ? (
                <p style={{ color: '#666' }}>Загрузка заметок...</p>
            ) : failed ? (
                <p style={{ padding: 15, background: '#f8d7da', color: '#721c24', borderRadius: 6 }}>
                    Не удалось загрузить заметки. Попробуйте обновить страницу.
                </p>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {visible.map(n => (
                        editingId === n.id ? (
                            <div key={n.id} style={{ padding: 15, border: '1px solid #007bff', borderRadius: 8 }}>
                                <NoteForm
                                    initial={{ title: n.title, body: n.body, subject: n.subject_name || '' }}
                                    showSubject
                                    subjects={subjects}
                                    submitLabel="Сохранить"
                                    busy={busyId === n.id}
                                    onSubmit={(data) => handleSave(n.id, data)}
                                    onCancel={() => setEditingId(null)}
                                />
                            </div>
                        ) : (
                            <div key={n.id} style={{ padding: 15, border: '1px solid #e0e0e0', borderRadius: 8, background: '#fafafa' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                                    <strong style={{ fontSize: 17 }}>{n.title}</strong>
                                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                        {n.subject_name && (
                                            <span style={{ padding: '2px 10px', borderRadius: 12, background: '#e3f2fd', color: '#1976d2', fontSize: 13 }}>
                                                {n.subject_name}
                                            </span>
                                        )}
                                        {n.lesson_date && (
                                            <span style={{ padding: '2px 10px', borderRadius: 12, background: '#fff3e0', color: '#e65100', fontSize: 13 }}>
                                                📅 {formatLessonBinding(n.lesson_date, n.lesson_start)}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                {n.body && (
                                    <div style={{ marginTop: 8, color: '#333', whiteSpace: 'pre-wrap' }}>{n.body}</div>
                                )}
                                <div style={{ marginTop: 10, display: 'flex', gap: 14 }}>
                                    <button onClick={() => setEditingId(n.id)} disabled={busyId === n.id} style={linkButton('#007bff')}>Изменить</button>
                                    <button onClick={() => handleDelete(n)} disabled={busyId === n.id} style={linkButton('#dc3545')}>Удалить</button>
                                </div>
                            </div>
                        )
                    ))}

                    {visible.length === 0 && (
                        <p style={{ color: '#888', textAlign: 'center', marginTop: 20 }}>{emptyText}</p>
                    )}
                </div>
            )}

            <button onClick={() => window.history.back()} style={{ marginTop: 25, padding: 10, cursor: 'pointer' }}>
                ← Назад
            </button>
        </div>
    );
}
