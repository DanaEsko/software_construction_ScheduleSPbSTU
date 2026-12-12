import { useState, useEffect } from 'react';
import { getTasks, createTask, updateTask, deleteTask } from '../api';

const STATUS_LABELS = {
    planned: 'Запланировано',
    in_progress: 'В процессе',
    done: 'Выполнено',
};

const STATUS_COLORS = {
    planned: { background: '#ffc107', color: 'black' },
    in_progress: { background: '#17a2b8', color: 'white' },
    done: { background: '#28a745', color: 'white' },
};

const pad = (n) => String(n).padStart(2, '0');

// ISO-дата -> значение для поля datetime-local (в местном времени)
function toInputValue(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// значение по умолчанию для нового дедлайна: завтра, 23:59
function defaultDeadline() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(23, 59, 0, 0);
    return toInputValue(d.toISOString());
}

function formatDeadline(iso) {
    if (!iso) return 'без срока';
    return new Date(iso).toLocaleString('ru-RU', {
        day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
}

// Загружает задачи. При ошибке возвращает пустой список, чтобы страница не падала.
async function fetchTasks() {
    try {
        const res = await getTasks();
        return Array.isArray(res.data) ? res.data : [];
    } catch (err) {
        console.error('Ошибка загрузки задач:', err);
        return [];
    }
}

const errorText = (err) => err.response?.data?.message || err.message;

const inputStyle = { padding: 10, fontSize: 16, borderRadius: 4, border: '1px solid #ccc', width: '100%', boxSizing: 'border-box' };
const labelStyle = { display: 'block', marginBottom: 4, fontSize: 14, color: '#666' };

// Форма задачи: используется и для создания, и для редактирования
function TaskForm({ initial, submitLabel, busy, onSubmit, onCancel }) {
    const [title, setTitle] = useState(initial.title);
    const [description, setDescription] = useState(initial.description);
    const [subject, setSubject] = useState(initial.subject);
    const [deadline, setDeadline] = useState(initial.deadline);

    const handleSubmit = (e) => {
        e.preventDefault();
        onSubmit({
            title: title.trim(),
            description: description.trim(),
            deadline: new Date(deadline).toISOString(),
            subject_name: subject.trim(),
        });
    };

    return (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
                <label style={labelStyle}>Название *</label>
                <input
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    placeholder="Например, Лабораторная №3"
                    required
                    maxLength={200}
                    style={inputStyle}
                />
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 220 }}>
                    <label style={labelStyle}>Срок сдачи *</label>
                    <input
                        type="datetime-local"
                        value={deadline}
                        onChange={e => setDeadline(e.target.value)}
                        required
                        style={inputStyle}
                    />
                </div>
                <div style={{ flex: 1, minWidth: 220 }}>
                    <label style={labelStyle}>Предмет</label>
                    <input
                        value={subject}
                        onChange={e => setSubject(e.target.value)}
                        placeholder="Например, КПО"
                        maxLength={100}
                        style={inputStyle}
                    />
                </div>
            </div>

            <div>
                <label style={labelStyle}>Описание</label>
                <textarea
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    placeholder="Что нужно сделать (необязательно)"
                    rows={3}
                    maxLength={5000}
                    style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
                />
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
                <button
                    type="submit"
                    disabled={busy}
                    style={{ padding: '10px 20px', background: '#28a745', color: 'white', border: 'none', borderRadius: 4, cursor: busy ? 'not-allowed' : 'pointer' }}
                >
                    {busy ? 'Сохраняем...' : submitLabel}
                </button>
                {onCancel && (
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={busy}
                        style={{ padding: '10px 20px', background: 'white', border: '1px solid #ccc', borderRadius: 4, cursor: 'pointer' }}
                    >
                        Отмена
                    </button>
                )}
            </div>
        </form>
    );
}

export default function Tasks() {
    const [tasks, setTasks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState(null);       // id задачи (или 'new'), с которой сейчас работаем
    const [editingId, setEditingId] = useState(null); // id задачи, открытой на редактирование
    const [formKey, setFormKey] = useState(0);        // меняем, чтобы очистить форму создания
    const [now] = useState(() => Date.now());         // для подсветки просроченных задач

    useEffect(() => {
        let cancelled = false;
        fetchTasks().then(list => {
            if (!cancelled) {
                setTasks(list);
                setLoading(false);
            }
        });
        return () => { cancelled = true; };
    }, []);

    const reload = async () => setTasks(await fetchTasks());

    const handleCreate = async (data) => {
        setBusyId('new');
        try {
            await createTask({ ...data, status: 'planned' });
            setFormKey(k => k + 1);
            await reload();
        } catch (err) {
            alert('Ошибка создания задачи: ' + errorText(err));
        } finally {
            setBusyId(null);
        }
    };

    // Изменение задачи (поля или статус). Возвращает true, если получилось.
    const handleUpdate = async (id, patch) => {
        setBusyId(id);
        try {
            await updateTask(id, patch);
            await reload();
            return true;
        } catch (err) {
            alert('Не удалось изменить задачу: ' + errorText(err));
            return false;
        } finally {
            setBusyId(null);
        }
    };

    const handleSave = async (id, data) => {
        if (await handleUpdate(id, data)) setEditingId(null);
    };

    const handleDelete = async (task) => {
        if (!window.confirm(`Удалить задачу «${task.title}»?`)) return;
        setBusyId(task.id);
        try {
            await deleteTask(task.id);
            if (editingId === task.id) setEditingId(null);
            await reload();
        } catch (err) {
            alert('Не удалось удалить задачу: ' + errorText(err));
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div style={{ padding: 40, maxWidth: 800, margin: '0 auto' }}>
            <h2>Мои задачи</h2>

            <div style={{ marginBottom: 30, padding: 20, border: '1px solid #eee', borderRadius: 8 }}>
                <TaskForm
                    key={formKey}
                    initial={{ title: '', description: '', subject: '', deadline: defaultDeadline() }}
                    submitLabel="Добавить задачу"
                    busy={busyId === 'new'}
                    onSubmit={handleCreate}
                />
            </div>

            {loading ? (
                <p style={{ color: '#666' }}>Загрузка задач...</p>
            ) : (
                <ul style={{ listStyle: 'none', padding: 0 }}>
                    {tasks.map(t => {
                        const overdue = t.status !== 'done' && t.deadline && new Date(t.deadline).getTime() < now;
                        const busy = busyId === t.id;

                        if (editingId === t.id) {
                            return (
                                <li key={t.id} style={{ marginBottom: 10, padding: 15, border: '1px solid #007bff', borderRadius: 6 }}>
                                    <TaskForm
                                        initial={{
                                            title: t.title,
                                            description: t.description || '',
                                            subject: t.subject_name || '',
                                            deadline: toInputValue(t.deadline),
                                        }}
                                        submitLabel="Сохранить"
                                        busy={busy}
                                        onSubmit={(data) => handleSave(t.id, data)}
                                        onCancel={() => setEditingId(null)}
                                    />
                                </li>
                            );
                        }

                        return (
                            <li key={t.id} style={{
                                marginBottom: 10,
                                padding: 15,
                                border: overdue ? '1px solid #dc3545' : '1px solid #eee',
                                borderRadius: 6,
                                display: 'flex',
                                justifyContent: 'space-between',
                                gap: 15,
                                opacity: t.status === 'done' ? 0.7 : 1,
                            }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <strong style={{ textDecoration: t.status === 'done' ? 'line-through' : 'none' }}>{t.title}</strong>
                                    {t.subject_name && (
                                        <div style={{ fontSize: 14, color: '#666' }}>{t.subject_name}</div>
                                    )}
                                    {t.description && (
                                        <div style={{ fontSize: 14, color: '#444', marginTop: 6, whiteSpace: 'pre-wrap' }}>{t.description}</div>
                                    )}
                                    <div style={{ fontSize: 13, marginTop: 6, color: overdue ? '#dc3545' : '#888' }}>
                                        ⏰ {formatDeadline(t.deadline)}{overdue ? ' — просрочено' : ''}
                                    </div>
                                    <div style={{ marginTop: 8, display: 'flex', gap: 12 }}>
                                        <button
                                            onClick={() => setEditingId(t.id)}
                                            disabled={busy}
                                            style={{ background: 'none', border: 'none', color: '#007bff', cursor: 'pointer', padding: 0 }}
                                        >
                                            Изменить
                                        </button>
                                        <button
                                            onClick={() => handleDelete(t)}
                                            disabled={busy}
                                            style={{ background: 'none', border: 'none', color: '#dc3545', cursor: 'pointer', padding: 0 }}
                                        >
                                            Удалить
                                        </button>
                                    </div>
                                </div>
                                <select
                                    value={t.status}
                                    disabled={busy}
                                    onChange={e => handleUpdate(t.id, { status: e.target.value })}
                                    aria-label={`Статус задачи «${t.title}»`}
                                    style={{
                                        padding: '4px 8px',
                                        borderRadius: 4,
                                        border: 'none',
                                        height: 'fit-content',
                                        fontSize: 14,
                                        cursor: 'pointer',
                                        ...(STATUS_COLORS[t.status] || { background: '#ddd', color: 'black' }),
                                    }}
                                >
                                    {Object.entries(STATUS_LABELS).map(([value, label]) => (
                                        <option key={value} value={value} style={{ background: 'white', color: 'black' }}>{label}</option>
                                    ))}
                                </select>
                            </li>
                        );
                    })}

                    {tasks.length === 0 && (
                        <p style={{ color: '#888', textAlign: 'center', marginTop: 20 }}>
                            Задач пока нет. Создайте первую!
                        </p>
                    )}
                </ul>
            )}

            <button onClick={() => window.history.back()} style={{ marginTop: 20, padding: 10, cursor: 'pointer' }}>
                ← Назад
            </button>
        </div>
    );
}
