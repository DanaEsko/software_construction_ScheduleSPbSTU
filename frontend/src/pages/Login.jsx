import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { login, register } from '../api';

export default function Login() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [fullName, setFullName] = useState('');
    const [isRegister, setIsRegister] = useState(false);
    const navigate = useNavigate();

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            const res = isRegister
                ? await register(email, password, fullName.trim())
                : await login(email, password);
            localStorage.setItem('token', res.data.token);
            navigate('/');
        } catch (err) {
            alert('Ошибка: ' + (err.response?.data?.message || err.message));
        }
    };

    return (
        <div style={{ padding: 40, maxWidth: 400, margin: '0 auto' }}>
            <h2>{isRegister ? 'Регистрация' : 'Вход'}</h2>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
                {isRegister && (
                    <input type="text" placeholder="ФИО (необязательно)" value={fullName} onChange={e => setFullName(e.target.value)} maxLength={100} style={{ padding: 10, fontSize: 16 }} />
                )}
                <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required style={{ padding: 10, fontSize: 16 }} />
                <input type="password" placeholder="Пароль (мин. 8 символов)" value={password} onChange={e => setPassword(e.target.value)} required style={{ padding: 10, fontSize: 16 }} />
                <button type="submit" style={{ padding: 12, fontSize: 16, cursor: 'pointer', background: '#007bff', color: 'white', border: 'none', borderRadius: 4 }}>
                    {isRegister ? 'Зарегистрироваться' : 'Войти'}
                </button>
            </form>
            <p style={{ marginTop: 20, textAlign: 'center', cursor: 'pointer', color: '#007bff' }} onClick={() => setIsRegister(!isRegister)}>
                {isRegister ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Зарегистрироваться'}
            </p>
        </div>
    );
}