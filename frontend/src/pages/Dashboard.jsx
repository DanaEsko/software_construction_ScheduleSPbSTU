import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import AccountBox from '../components/AccountBox';
import WeekSchedule from '../components/WeekSchedule';
import ItemModal from '../components/ItemModal';
import { getTasks, getNotes } from '../api';

const navLink = {
    display: 'block', padding: '14px 16px', border: '1px solid #d0d7de', borderRadius: 8,
    textDecoration: 'none', color: '#222', background: 'white', textAlign: 'left', fontSize: 16,
};

const sectionStyle = {
    border: '1px solid #d0d7de',
    borderRadius: 8,
    background: 'white',
    padding: 12,
};

const itemStyle = {
    display: 'block',
    width: '100%',
    padding: '10px',
    border: 'none',
    background: 'transparent',
    textAlign: 'left',
    cursor: 'pointer',
    fontSize: 14,
};

const summaryStyle = {
    cursor: 'pointer',
    fontWeight: 'bold',
    padding: '8px',
    fontSize: 16,
};

const allLinkStyle = {
    display: 'block',
    marginTop: 10,
    padding: 8,
    textAlign: 'center',
    color: '#0969da',
    textDecoration: 'none',
    fontSize: 14,
};

// Главный экран: слева боковая панель (аккаунт, задачи, заметки), справа расписание.
export default function Dashboard() {
    const [tasks, setTasks] = useState([]);
    const [notes, setNotes] = useState([]);
    const [selectedItem, setSelectedItem] = useState(null);

    useEffect(() => {
        async function loadData() {
            try {
                const [tasksRes, notesRes] = await Promise.all([
                    getTasks(),
                    getNotes(),
                ]);

                setTasks(Array.isArray(tasksRes.data) ? tasksRes.data : []);
                setNotes(Array.isArray(notesRes.data) ? notesRes.data : []);
            } catch (error) {
                console.error('Ошибка загрузки задач и заметок:', error);
            }
        }

        loadData();
    }, []);

    return (
        <div style={{ display: 'flex', alignItems: 'stretch', flex: 1, textAlign: 'left' }}>
            <aside style={{
                flex: '0 0 340px',
                maxWidth: '100%',
                boxSizing: 'border-box',
                padding: 14,
                background: 'transparent',
                borderRight: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
            }}>
                <AccountBox />

                <nav style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <details style={sectionStyle}>
                        <summary style={summaryStyle}>
                            📝 Мои задачи
                        </summary>

                        {tasks.length > 0 ? (
                            tasks.map((task) => (
                                <button
                                    key={task.id}
                                    type="button"
                                    style={itemStyle}
                                    onClick={() => setSelectedItem({
                                        type: 'task',
                                        data: task,
                                    })}
                                >
                                    {task.title}
                                </button>
                            ))
                        ) : (
                            <div style={{
                                ...itemStyle,
                                color: '#888',
                                cursor: 'default',
                            }}>
                                Задач пока нет
                            </div>
                        )}

                        <Link to="/tasks" style={allLinkStyle}>
                            Все задачи →
                        </Link>
                    </details>

                    <details style={sectionStyle}>
                        <summary style={summaryStyle}>
                            📓 Заметки
                        </summary>

                        {notes.length > 0 ? (
                            notes.map((note) => (
                                <button
                                    key={note.id}
                                    type="button"
                                    style={itemStyle}
                                    onClick={() => setSelectedItem({
                                        type: 'note',
                                        data: note,
                                    })}
                                >
                                    {note.title}
                                </button>
                            ))
                        ) : (
                            <div style={{
                                ...itemStyle,
                                color: '#888',
                                cursor: 'default',
                            }}>
                                Заметок пока нет
                            </div>
                        )}

                        <Link to="/notes" style={allLinkStyle}>
                            Все заметки →
                        </Link>
                    </details>
                </nav>
            </aside>

            <main style={{
                flex: '1 1 0',
                minWidth: 0,
                padding: '22px 24px',
                boxSizing: 'border-box',
            }}>
                <WeekSchedule />
            </main>

            {selectedItem && (
                <ItemModal
                    item={selectedItem.data}
                    type={selectedItem.type}
                    onClose={() => setSelectedItem(null)}
                />
            )}
        </div>
    );
}
