import { useState, useEffect } from 'react';
import { getSchedule, getMe, searchGroups, setMyGroup, getNotes } from '../api';
import { parseSchedule } from '../scheduleUtils';
import { WEEKDAY_SHORT, todayISO, parseISODate, addDays, mondayOf, weekDays, formatDayTitle, formatWeekRange } from '../dateUtils';
import LessonCard from './LessonCard';

// Заметки пользователя; при ошибке пустой список (расписание от этого не зависит)
async function fetchNotes() {
    try {
        const res = await getNotes();
        return Array.isArray(res.data) ? res.data : [];
    } catch (err) {
        console.error('Не удалось загрузить заметки:', err);
        return [];
    }
}

// Расписание недели, в которую попадает date. Не бросает исключений: ошибка приходит в поле error.
async function fetchWeek(groupId, date) {
    try {
        const res = await getSchedule(groupId, date);
        const status = res.headers?.['x-cache-status'];
        return { ...parseSchedule(res.data), stale: status === 'stale' || status === 'stale-error' };
    } catch (err) {
        console.error('Не удалось загрузить расписание:', err);
        let error = 'Не удалось загрузить расписание.';
        if (err.response?.status === 400) error = 'Неверный формат запроса.';
        else if (err.response?.status === 503) error = 'Внешний сервис РУЖ недоступен, а в кэше нет данных.';
        else if (err.code === 'ERR_NETWORK' || err.message?.includes('Network Error')) error = 'Ошибка сети. Убедитесь, что бэкенд запущен.';
        return { error, byDate: {}, stale: false };
    }
}

const arrowStyle = {
    width: 44,
    border: '1px solid var(--border)',
    borderRadius: 12,
    background: 'var(--surface)',
    color: 'var(--text-h)',
    fontSize: 26,
    cursor: 'pointer',
    flexShrink: 0,
    transition: '0.2s',
};

const linkButton = {
    background: 'none',
    border: 'none',
    color: 'var(--accent)',
    cursor: 'pointer',
    padding: 0,
    fontSize: 14,
};

const banner = (bg, border, color) => ({ padding: 12, background: bg, border: `1px solid ${border}`, borderRadius: 6, marginBottom: 16, color, textAlign: 'left' });

// Расписание на главном экране: выбранный день, дни недели сверху, стрелки недель по бокам.
export default function WeekSchedule() {
    const [today] = useState(todayISO);
    const [selectedDate, setSelectedDate] = useState(todayISO);
    const [profileLoaded, setProfileLoaded] = useState(false);
    const [group, setGroup] = useState(null);             // выбранная группа { id, name }
    const [changingGroup, setChangingGroup] = useState(false);
    const [groupInput, setGroupInput] = useState('');     // что печатает студент, например 5130904/40108
    const [candidates, setCandidates] = useState([]);     // варианты, если поиск нашёл несколько групп
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState('');
    const [notice, setNotice] = useState('');
    const [notes, setNotes] = useState([]);
    const [result, setResult] = useState(null);           // { key, error, stale, byDate }
    const [reloadToken, setReloadToken] = useState(0);

    const weekStart = mondayOf(selectedDate);
    const days = weekDays(weekStart);
    const groupId = group?.id;
    const key = `${groupId}|${weekStart}|${reloadToken}`;
    const loading = Boolean(groupId) && result?.key !== key;
    const current = groupId && !loading ? result : null;
    const lessons = current ? current.byDate[selectedDate] || [] : [];

    // Группа студента из профиля
    useEffect(() => {
        let cancelled = false;
        getMe()
            .then(res => {
                if (cancelled) return;
                const saved = res.data?.group;
                if (saved) {
                    setGroup(saved);
                    setGroupInput(saved.name);
                }
                setProfileLoaded(true);
            })
            .catch(err => {
                console.error('Не удалось получить профиль:', err);
                if (!cancelled) setProfileLoaded(true);
            });
        return () => { cancelled = true; };
    }, []);

    // Заметки подгружаем один раз
    useEffect(() => {
        let cancelled = false;
        fetchNotes().then(list => { if (!cancelled) setNotes(list); });
        return () => { cancelled = true; };
    }, []);

    // Расписание недели: при смене группы, недели или по кнопке «Повторить»
    useEffect(() => {
        if (!groupId) return;
        let cancelled = false;
        fetchWeek(groupId, weekStart).then(r => {
            if (!cancelled) setResult({ key: `${groupId}|${weekStart}|${reloadToken}`, ...r });
        });
        return () => { cancelled = true; };
    }, [groupId, weekStart, reloadToken]);

    const reloadNotes = async () => setNotes(await fetchNotes());

    const selectGroup = async (g) => {
        setGroup(g);
        setGroupInput(g.name);
        setCandidates([]);
        setChangingGroup(false);
        setSearchError('');
        setNotice('');
        try {
            await setMyGroup(g.id);
        } catch (err) {
            // не смогли запомнить — расписание всё равно покажем, но скажем об этом
            console.error('Не удалось запомнить группу:', err);
            const code = err.response?.status || err.code || 'нет связи с сервером';
            setNotice(`Группа выбрана, но не сохранилась в профиле (ошибка: ${code}). При следующем заходе её придётся ввести заново.`);
        }
    };

    // Ищем группу по номеру вида 5130904/40108
    const handleFindGroup = async (e) => {
        e.preventDefault();
        const q = groupInput.trim();
        if (q.length < 3) {
            setSearchError('Введите номер группы, например 5130904/40108');
            return;
        }
        setSearching(true);
        setSearchError('');
        setCandidates([]);
        try {
            const res = await searchGroups(q);
            const found = Array.isArray(res.data) ? res.data : [];
            if (found.length === 0) {
                setSearchError(`Группа «${q}» не найдена. Проверьте номер.`);
                return;
            }
            const exact = found.filter(g => g.name.toLowerCase() === q.toLowerCase());
            if (exact.length === 1) await selectGroup(exact[0]);
            else if (found.length === 1) await selectGroup(found[0]);
            else setCandidates(found);
        } catch (err) {
            console.error('Ошибка поиска группы:', err);
            if (err.response?.status === 503) setSearchError('Не удалось найти группу: РУЖ недоступен, а в сохранённых группах такой нет.');
            else if (err.response?.status === 400) setSearchError('Введите номер группы целиком, например 5130904/40108.');
            else setSearchError('Не удалось найти группу. Попробуйте позже.');
        } finally {
            setSearching(false);
        }
    };

    if (!profileLoaded) {
        return <p style={{ color: '#888' }}>Загрузка...</p>;
    }

    // Группа ещё не выбрана (или студент хочет её сменить)
    if (!group || changingGroup) {
        return (
            <div style={{ textAlign: 'left', maxWidth: 520 }}>
                <h2 style={{ marginTop: 0 }}>{group ? 'Смена группы' : 'Выберите свою группу'}</h2>
                <p style={{ color: '#666' }}>Введите номер группы, например 5130904/40108. Мы её запомним, и расписание будет открываться сразу.</p>
                <form onSubmit={handleFindGroup} style={{ display: 'flex', gap: 8 }}>
                    <input
                        value={groupInput}
                        onChange={e => setGroupInput(e.target.value)}
                        placeholder="5130904/40108"
                        aria-label="Номер группы"
                        style={{ padding: 10, flex: 1, minWidth: 0, borderRadius: 4, border: '1px solid #ccc', fontSize: 16 }}
                    />
                    <button type="submit" disabled={searching} style={{ padding: '10px 18px', background: '#28a745', color: 'white', border: 'none', borderRadius: 4, cursor: searching ? 'not-allowed' : 'pointer' }}>
                        {searching ? 'Ищем...' : 'Найти'}
                    </button>
                    {group && (
                        <button type="button" onClick={() => { setChangingGroup(false); setCandidates([]); setSearchError(''); }} style={{ padding: '10px 18px', cursor: 'pointer' }}>
                            Отмена
                        </button>
                    )}
                </form>

                {searchError && <div style={{ ...banner('#f8d7da', '#f5c6cb', '#721c24'), marginTop: 16 }}>{searchError}</div>}

                {candidates.length > 0 && (
                    <div style={{ marginTop: 16 }}>
                        <div style={{ fontSize: 14, color: '#666', marginBottom: 8 }}>Найдено несколько групп, выберите свою:</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {candidates.map(g => (
                                <button key={g.id} onClick={() => selectGroup(g)} style={{ padding: 10, textAlign: 'left', cursor: 'pointer', border: '1px solid #ccc', borderRadius: 4, background: 'white' }}>
                                    <strong>{g.name}</strong>{g.faculty_name ? ` — ${g.faculty_name}` : ''}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        );
    }

    return (
        <div style={{ textAlign: 'left' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
                <div style={{ color: '#555', fontSize: 15 }}>
                    Группа <strong>{group.name}</strong>{' · '}
                    <button onClick={() => setChangingGroup(true)} style={linkButton}>сменить</button>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ color: '#555', fontSize: 15 }}>{formatWeekRange(weekStart)}</span>
                    {selectedDate !== today && (
                        <button onClick={() => setSelectedDate(today)} style={linkButton}>Сегодня</button>
                    )}
                </div>
            </div>

            {notice && <div style={banner('#fff3cd', '#ffeeba', '#856404')}>{notice}</div>}

            {current?.stale && (
                <div style={{ ...banner('#fff3cd', '#ffeeba', '#856404'), display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span>⚠️</span>
                    <span>Внешний API временно недоступен. Показаны последние сохраненные данные из кэша.</span>
                </div>
            )}

            <div style={{ display: 'flex', alignItems: 'stretch', gap: 8, marginBottom: 20 }}>
                <button aria-label="Предыдущая неделя" title="Предыдущая неделя" onClick={() => setSelectedDate(d => addDays(d, -7))} style={arrowStyle}>‹</button>
                <div role="tablist" style={{ flex: 1, display: 'flex', gap: 6, minWidth: 0 }}>
                    {days.map((d, i) => {
                        const selected = d === selectedDate;
                        const dayNum = parseISODate(d).getDate();
                        const hasLessons = Boolean(current && (current.byDate[d] || []).length > 0);
                        return (
                            <button
                                key={d}
                                role="tab"
                                aria-selected={selected}
                                aria-current={d === today ? 'date' : undefined}
                                aria-label={`${WEEKDAY_SHORT[i]} ${dayNum}`}
                                onClick={() => setSelectedDate(d)}
                                style={{
                                    flex: 1,
                                    minWidth: 0,
                                    padding: '12px 2px',
                                    borderRadius: 12,
                                    cursor: 'pointer',
                                    border: selected
                                        ? '1px solid var(--accent)'
                                        : d === today
                                            ? '1px solid var(--accent-border)'
                                            : '1px solid var(--border)',
                                    background: selected
                                        ? 'var(--accent)'
                                        : 'var(--surface)',
                                    color: '#F1F2F8',
                                    boxShadow: selected
                                        ? '0 4px 16px rgba(167, 139, 250, 0.25)'
                                        : 'none',
                                    transition: '0.2s',
                                }}
                            >
                                <div style={{ fontSize: 13 }}>{WEEKDAY_SHORT[i]}</div>
                                <div style={{ fontSize: 20, fontWeight: 'bold' }}>{dayNum}</div>
                                <div style={{ height: 8, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                                    {hasLessons && <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: selected ? 'white' : '#007bff' }} />}
                                </div>
                            </button>
                        );
                    })}
                </div>
                <button aria-label="Следующая неделя" title="Следующая неделя" onClick={() => setSelectedDate(d => addDays(d, 7))} style={arrowStyle}>›</button>
            </div>

            <h3 style={{
                margin: '0 0 18px 0',
                color: 'var(--text-h)',
                fontSize: 24,
                fontWeight: 600,
                letterSpacing: '-0.5px',
            }}>
                {formatDayTitle(selectedDate)}
            </h3>

            {loading && <p style={{ color: '#888' }}>Загрузка расписания...</p>}

            {current?.error && (
                <div style={banner('#f8d7da', '#f5c6cb', '#721c24')}>
                    {current.error}{' '}
                    <button onClick={() => setReloadToken(t => t + 1)} style={{ ...linkButton, color: '#721c24', textDecoration: 'underline' }}>Повторить</button>
                </div>
            )}

            {current && !current.error && lessons.length === 0 && (
                <p style={{ color: '#888', padding: '30px 0' }}>В этот день занятий нет.</p>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {lessons.map((lesson, i) => (
                    <LessonCard
                        key={`${lesson.day_date}|${lesson.time_start}|${lesson.subject}|${i}`}
                        lesson={lesson}
                        notes={notes}
                        onNotesChanged={reloadNotes}
                    />
                ))}
            </div>
        </div>
    );
}
