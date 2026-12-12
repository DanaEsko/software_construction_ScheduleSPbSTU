import axios from 'axios';

// Базовый URL нашего Go-бэкенда
const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8080' });

// Автоматически добавляем JWT-токен к каждому запросу, если он есть
api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

// Если сервер говорит «не авторизован» (токен истёк или пользователя уже нет в базе),
// стираем токен и отправляем на экран входа, а не показываем пустые страницы.
api.interceptors.response.use(
    (res) => res,
    (err) => {
        const url = err.config?.url || '';
        if (err.response?.status === 401 && !url.startsWith('/auth/')) {
            localStorage.removeItem('token');
            window.location.hash = '#/login';
        }
        return Promise.reject(err);
    }
);

// --- Аутентификация ---
export const login = (email, password) => api.post('/auth/login', { email, password });
export const register = (email, password, fullName = '') =>
    api.post('/auth/register', fullName ? { email, password, full_name: fullName } : { email, password });

// --- Задачи ---
export const getTasks = () => api.get('/tasks');
export const createTask = (data) => api.post('/tasks', data);
export const updateTask = (id, patch) => api.patch(`/tasks/${id}`, patch);
export const deleteTask = (id) => api.delete(`/tasks/${id}`);

// --- Профиль и группы ---
export const getMe = () => api.get('/me');
export const updateMe = (data) => api.patch('/me', data);
export const setMyGroup = (groupId) => api.put('/me/group', { group_id: groupId });
export const searchGroups = (q) => api.get('/groups/search', { params: { q } });

// --- Расписание ---
export const getSchedule = (groupId, date) => api.get(`/schedule?group_id=${groupId}&date=${date}`);

// --- Заметки (на будущее) ---
export const getNotes = (query = '') => api.get(`/notes?q=${encodeURIComponent(query)}`);
export const createNote = (data) => api.post('/notes', data);
export const updateNote = (id, patch) => api.patch(`/notes/${id}`, patch);
export const deleteNote = (id) => api.delete(`/notes/${id}`);