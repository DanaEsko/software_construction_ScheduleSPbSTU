import { useState, useEffect } from 'react';
import { getSchedule, getMe, searchGroups, setMyGroup, getNotes } from '../api';
import { lessonTime, lessonType, lessonTeachers, lessonRooms, lessonTypeStyle } from '../lessonUtils';
import LessonNotes from '../components/LessonNotes';

// Загружает заметки пользователя; при ошибке возвращает пустой список (расписание от этого не зависит).
async function fetchNotes() {
    try {
        const res = await getNotes();
        return Array.isArray(res.data) ? res.data : [];
    } catch (err) {
        console.error('Не удалось загрузить заметки:', err);
        return [];
    }
}

export default function Schedule() {
    const [groupInput, setGroupInput] = useState('');   // что печатает студент, например 5130904/40108
    const [group, setGroup] = useState(null);           // выбранная группа { id, name }
    const [candidates, setCandidates] = useState([]);   // варианты, если поиск нашёл несколько групп
    const [searching, setSearching] = useState(false);
    const [notice, setNotice] = useState('');           // некритичное предупреждение
    const [notes, setNotes] = useState([]);              // заметки пользователя (для блока под парой)
    const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
    const [schedule, setSchedule] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [isStale, setIsStale] = useState(false);

    const loadSchedule = async (groupId = group?.id) => {
        if (!groupId) {
            setError('Сначала найдите свою группу');
            return;
        }

        setLoading(true);
        setError('');
        setIsStale(false);

        try {
            console.log("🚀 Отправляем запрос к бэкенду...");
            const res = await getSchedule(groupId, date);

            console.log("📦 ПОЛНЫЙ ОТВЕТ (res):", res);
            console.log("📦 ТИП res.data:", typeof res.data);
            console.log("📦 СОДЕРЖИМОЕ res.data:", res.data);

            const cacheStatus = res.headers['x-cache-status'];
            if (cacheStatus === 'stale' || cacheStatus === 'stale-error') {
                setIsStale(true);
            }

            let lessons = [];

            // 1. Обработка закэшированной ошибки (если вдруг пришла)
            if (res.data && res.data.error === true) {
                console.warn("⚠️ Бэкенд вернул ошибку из кэша:", res.data.text);
                setError(res.data.text || "Ошибка получения данных");
                setLoading(false);
                return; // Прерываем выполнение, чтобы не показывать пустой список
            }

            // 2. МАКСИМАЛЬНО ГИБКИЙ ПАРСИНГ РЕАЛЬНОЙ СТРУКТУРЫ РУЖ
            if (Array.isArray(res.data)) {
                console.log("✅ Вариант 1: res.data - это сразу массив");
                lessons = res.data;
            } else if (res.data && typeof res.data === 'object') {

                // ГЛАВНОЕ ИСПРАВЛЕНИЕ: ищем массив days
                if (res.data.days && Array.isArray(res.data.days)) {
                    console.log("✅ Вариант 2: Найдено поле 'days', распаковываем 'lessons' из каждого дня...");
                    res.data.days.forEach(day => {
                        if (day.lessons && Array.isArray(day.lessons)) {
                            // Добавляем дату дня к каждому уроку, чтобы красиво показать её в интерфейсе
                            const lessonsWithDate = day.lessons.map(lesson => ({
                                ...lesson,
                                day_date: day.date
                            }));
                            lessons = lessons.concat(lessonsWithDate);
                        }
                    });
                }
                // Запасные варианты на случай изменения API
                else if (res.data.schedules && Array.isArray(res.data.schedules)) {
                    console.log("✅ Вариант 3: Найдено поле 'schedules'");
                    res.data.schedules.forEach(daySchedule => {
                        if (daySchedule.lessons && Array.isArray(daySchedule.lessons)) {
                            lessons = lessons.concat(daySchedule.lessons);
                        }
                    });
                } else if (res.data.lessons && Array.isArray(res.data.lessons)) {
                    console.log("✅ Вариант 4: Найдено поле 'lessons' в корне");
                    lessons = res.data.lessons;
                } else {
                    console.warn("⚠️ Неизвестная структура JSON, ключи:", Object.keys(res.data));
                }
            }

            console.log("🎯 ИТОГОВЫЙ МАССИВ lessons для отрисовки:", lessons);
            console.log("🎯 Длина массива lessons:", lessons.length);

            setSchedule(lessons);

        } catch (err) {
            console.error("❌ ПОЛНАЯ ОШИБКА:", err);
            if (err.response?.status === 400) {
                setError('Неверный формат запроса.');
            } else if (err.response?.status === 503) {
                setError('Внешний сервис РУЖ недоступен, а в кэше нет данных.');
            } else if (err.code === 'ERR_NETWORK' || err.message.includes('Network Error')) {
                setError('Ошибка сети. Убедитесь, что бэкенд запущен.');
            } else {
                setError('Не удалось загрузить расписание.');
            }
        } finally {
            setLoading(false);
        }
    };

    // Студент выбрал группу: запоминаем её в профиле и сразу показываем расписание
    const selectGroup = async (g) => {
        setGroup(g);
        setGroupInput(g.name);
        setCandidates([]);
        setNotice('');
        try {
            await setMyGroup(g.id);
        } catch (err) {
            // не смогли запомнить — расписание всё равно покажем, но скажем об этом
            console.error('Не удалось запомнить группу:', err);
            const code = err.response?.status || err.code || 'нет связи с сервером';
            setNotice(`Группа выбрана, но не сохранилась в профиле (ошибка: ${code}). При следующем заходе её придётся ввести заново.`);
        }
        loadSchedule(g.id);
    };

    // Ищем группу по номеру вида 5130904/40108
    const handleFindGroup = async (e) => {
        e.preventDefault();
        const q = groupInput.trim();
        if (q.length < 3) {
            setError('Введите номер группы, например 5130904/40108');
            return;
        }

        setSearching(true);
        setError('');
        setCandidates([]);
        try {
            const res = await searchGroups(q);
            const found = Array.isArray(res.data) ? res.data : [];
            if (found.length === 0) {
                setError(`Группа «${q}» не найдена. Проверьте номер.`);
                return;
            }
            const exact = found.filter(g => g.name.toLowerCase() === q.toLowerCase());
            if (exact.length === 1) {
                await selectGroup(exact[0]);
            } else if (found.length === 1) {
                await selectGroup(found[0]);
            } else {
                setCandidates(found);
            }
        } catch (err) {
            console.error('Ошибка поиска группы:', err);
            if (err.response?.status === 503) {
                setError('Не удалось найти группу: РУЖ недоступен, а в сохранённых группах такой нет.');
            } else if (err.response?.status === 400) {
                setError('Введите номер группы целиком, например 5130904/40108.');
            } else {
                setError('Не удалось найти группу. Попробуйте позже.');
            }
        } finally {
            setSearching(false);
        }
    };

    // Заметки подгружаем один раз при открытии страницы
    useEffect(() => {
        let cancelled = false;
        fetchNotes().then(list => {
            if (!cancelled) setNotes(list);
        });
        return () => { cancelled = true; };
    }, []);

    const reloadNotes = async () => setNotes(await fetchNotes());

    // При открытии страницы подставляем группу, которую студент выбрал раньше
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await getMe();
                const saved = res.data?.group;
                if (!cancelled && saved) {
                    setGroup(saved);
                    setGroupInput(saved.name);
                    loadSchedule(saved.id);
                }
            } catch (err) {
                console.error('Не удалось получить профиль:', err);
            }
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <div style={{ padding: 40, maxWidth: 800, margin: '0 auto' }}>
            <h2>📅 Расписание занятий</h2>

            <div style={{ display: 'flex', gap: 15, marginBottom: 20, flexWrap: 'wrap' }}>
                <form onSubmit={handleFindGroup} style={{ flex: 1, minWidth: 200 }}>
                    <label style={{ display: 'block', marginBottom: 5, fontSize: 14, color: '#666' }}>
                        Номер группы (например, 5130904/40108)
                    </label>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <input
                            type="text"
                            value={groupInput}
                            onChange={e => setGroupInput(e.target.value)}
                            placeholder="5130904/40108"
                            style={{ padding: 8, flex: 1, minWidth: 0, borderRadius: 4, border: '1px solid #ccc' }}
                        />
                        <button
                            type="submit"
                            disabled={searching}
                            style={{
                                padding: '8px 16px',
                                background: '#28a745',
                                color: 'white',
                                border: 'none',
                                borderRadius: 4,
                                cursor: searching ? 'not-allowed' : 'pointer'
                            }}
                        >
                            {searching ? 'Ищем...' : 'Найти'}
                        </button>
                    </div>
                    {group && (
                        <small style={{ color: '#999', fontSize: 12 }}>
                            Выбрана группа {group.name}
                        </small>
                    )}
                </form>

                <div>
                    <label style={{ display: 'block', marginBottom: 5, fontSize: 14, color: '#666' }}>Дата</label>
                    <input
                        type="date"
                        value={date}
                        onChange={e => setDate(e.target.value)}
                        style={{ padding: 8, borderRadius: 4, border: '1px solid #ccc' }}
                    />
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <button
                        onClick={() => loadSchedule()}
                        disabled={loading || !group}
                        style={{
                            padding: '8px 16px',
                            background: '#007bff',
                            color: 'white',
                            border: 'none',
                            borderRadius: 4,
                            cursor: (loading || !group) ? 'not-allowed' : 'pointer'
                        }}
                    >
                        {loading ? 'Загрузка...' : 'Показать'}
                    </button>
                </div>
            </div>

            {notice && (
                <div style={{ padding: 12, background: '#fff3cd', border: '1px solid #ffeeba', borderRadius: 6, marginBottom: 20, color: '#856404' }}>
                    {notice}
                </div>
            )}

            {candidates.length > 0 && (
                <div style={{ marginBottom: 20 }}>
                    <div style={{ fontSize: 14, color: '#666', marginBottom: 8 }}>
                        Найдено несколько групп, выберите свою:
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {candidates.map(g => (
                            <button
                                key={g.id}
                                onClick={() => selectGroup(g)}
                                style={{ padding: 10, textAlign: 'left', cursor: 'pointer', border: '1px solid #ccc', borderRadius: 4, background: 'white' }}
                            >
                                <strong>{g.name}</strong>{g.faculty_name ? ` — ${g.faculty_name}` : ''}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {!group && candidates.length === 0 && !error && (
                <p style={{ textAlign: 'center', color: '#666', padding: 40 }}>
                    Введите номер своей группы, например 5130904/40108. Мы её запомним.
                </p>
            )}

            {isStale && (
                <div style={{
                    padding: 12,
                    background: '#fff3cd',
                    border: '1px solid #ffeeba',
                    borderRadius: 6,
                    marginBottom: 20,
                    color: '#856404',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10
                }}>
                    <span>⚠️</span>
                    <span>Внешний API временно недоступен. Показаны последние сохраненные данные из кэша.</span>
                </div>
            )}

            {error && (
                <div style={{
                    padding: 15,
                    background: '#f8d7da',
                    color: '#721c24',
                    borderRadius: 6,
                    marginBottom: 20
                }}>
                    {error}
                </div>
            )}

            {!loading && !error && group && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
                    {schedule.length === 0 ? (
                        <p style={{ textAlign: 'center', color: '#666', padding: 40 }}>
                            На выбранную дату занятий не найдено. Попробуйте другую дату.
                        </p>
                    ) : (
                        schedule.map((lesson, index) => {
                            const type = lessonType(lesson);
                            const teachers = lessonTeachers(lesson);
                            const rooms = lessonRooms(lesson);
                            // дату дня показываем только у первой пары этого дня
                            const showDate = lesson.day_date && (index === 0 || schedule[index - 1].day_date !== lesson.day_date);
                            return (
                                <div key={index}>
                                    {showDate && (
                                        <div style={{ fontSize: 14, color: '#007bff', fontWeight: 'bold', margin: '10px 0 8px' }}>
                                            📅 {new Date(lesson.day_date).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}
                                        </div>
                                    )}
                                    <div style={{
                                        padding: 20,
                                        border: '1px solid #e0e0e0',
                                        borderRadius: 8,
                                        background: '#fafafa'
                                    }}>
                                    <div style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: 15
                                    }}>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <h3 style={{ margin: '0 0 8px 0', color: '#333' }}>
                                                {lesson.subject || lesson.name || 'Неизвестный предмет'}
                                            </h3>
                                            <div style={{ fontSize: 14, color: '#666', display: 'flex', gap: 15, flexWrap: 'wrap' }}>
                                                <span>🕒 {lessonTime(lesson) || 'Время не указано'}</span>
                                                {teachers.length > 0 && <span>👨‍🏫 {teachers.join(', ')}</span>}
                                                {rooms.length > 0 && (
                                                    <span>
                                                        🚪 {rooms.map(r => (r.building ? `${r.room}, ${r.building}` : r.room)).join('; ')}
                                                    </span>
                                                )}
                                            </div>
                                            {lesson.additional_info && (
                                                <div style={{ fontSize: 13, color: '#888', marginTop: 6 }}>{lesson.additional_info}</div>
                                            )}
                                        </div>
                                        <div style={{
                                            padding: '6px 12px',
                                            borderRadius: 20,
                                            fontSize: 14,
                                            fontWeight: 'bold',
                                            textAlign: 'center',
                                            minWidth: 80,
                                            ...lessonTypeStyle(type)
                                        }}>
                                            {type || 'Занятие'}
                                        </div>
                                    </div>
                                    <LessonNotes lesson={lesson} notes={notes} onChanged={reloadNotes} />
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            )}

            <button
                onClick={() => window.history.back()}
                style={{
                    marginTop: 30,
                    padding: 10,
                    cursor: 'pointer',
                    background: 'none',
                    border: 'none',
                    color: '#007bff',
                    fontSize: 16
                }}
            >
                ← Назад на главную
            </button>
        </div>
    );
}