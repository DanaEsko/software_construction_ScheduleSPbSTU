import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMe, updateMe } from '../api';
import { initials } from '../accountUtils';

const linkButton = (color) => ({ background: 'none', border: 'none', color, cursor: 'pointer', padding: 0, fontSize: 13 });

// Окошко аккаунта в правом верхнем углу главного экрана: ФИО, почта, группа и выход.
export default function AccountBox() {
    const navigate = useNavigate();
    const [profile, setProfile] = useState(null); // { email, full_name, group }
    const [loadFailed, setLoadFailed] = useState(false);
    const [editing, setEditing] = useState(false);
    const [nameInput, setNameInput] = useState('');
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');

    useEffect(() => {
        let cancelled = false;
        getMe()
            .then(res => { if (!cancelled) setProfile(res.data); })
            .catch(err => {
                console.error('Не удалось загрузить профиль:', err);
                if (!cancelled) setLoadFailed(true);
            });
        return () => { cancelled = true; };
    }, []);

    const handleLogout = () => {
        localStorage.removeItem('token');
        navigate('/login', { replace: true });
    };

    const startEditing = () => {
        setNameInput(profile?.full_name || '');
        setSaveError('');
        setEditing(true);
    };

    const handleSave = async (e) => {
        e.preventDefault();
        setSaving(true);
        setSaveError('');
        try {
            const res = await updateMe({ full_name: nameInput.trim() });
            setProfile(p => ({ ...p, full_name: res.data.full_name }));
            setEditing(false);
        } catch (err) {
            setSaveError(err.response?.data?.message || 'Не удалось сохранить');
        } finally {
            setSaving(false);
        }
    };

    const fullName = profile?.full_name || '';

    return (
        <div
            aria-label="Аккаунт"
            style={{
                width: '100%',
                padding: 18,
                textAlign: 'left',
                border: '1px solid var(--border)',
                borderRadius: 18,
                background: 'var(--surface)',
                boxShadow: 'var(--shadow)',
                boxSizing: 'border-box',
                transition: '0.2s',
            }}
        >
            {!profile && !loadFailed && <div style={{ color: '#888', fontSize: 14 }}>Загрузка профиля...</div>}

            {loadFailed && (
                <div style={{ color: '#a94442', fontSize: 14, marginBottom: 10 }}>Не удалось загрузить профиль</div>
            )}

            {profile && (
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <div
                        aria-hidden="true"
                        style={{
                            width: 48,
                            height: 48,
                            borderRadius: 15,
                            background: 'linear-gradient(135deg, #A78BFA, #7556D8)',
                            color: '#FFFFFF',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 700,
                            fontSize: 16,
                            flexShrink: 0,
                            boxShadow: '0 4px 14px rgba(167, 139, 250, 0.25)',
                        }}
                    >
                        {initials(fullName, profile.email)}
                    </div>
                    <div style={{ minWidth: 0 }}>
                        {editing ? null : (
                            <div style={{ fontWeight: 'bold', color: fullName ? 'var(--text-h)' : 'var(--muted)', overflowWrap: 'anywhere' }}>
                                {fullName || 'ФИО не указано'}
                            </div>
                        )}
                        <div style={{ fontSize: 13, color: '#666', overflowWrap: 'anywhere' }}>{profile.email}</div>
                        {profile.group && (
                            <div style={{ fontSize: 13, color: '#666' }}>
                                Группа: {profile.group.name}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {profile && editing && (
                <form onSubmit={handleSave} style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input
                        value={nameInput}
                        onChange={e => setNameInput(e.target.value)}
                        placeholder="Иванов Иван Иванович"
                        aria-label="ФИО"
                        maxLength={100}
                        autoFocus
                        style={{ padding: 8, fontSize: 14, borderRadius: 4, border: '1px solid #ccc' }}
                    />
                    {saveError && <div style={{ color: '#a94442', fontSize: 13 }}>{saveError}</div>}
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button type="submit" disabled={saving} style={{ padding: '6px 14px', background: '#28a745', color: 'white', border: 'none', borderRadius: 4, cursor: saving ? 'not-allowed' : 'pointer' }}>
                            {saving ? 'Сохраняем...' : 'Сохранить'}
                        </button>
                        <button type="button" onClick={() => setEditing(false)} disabled={saving} style={{ padding: '6px 14px', background: 'white', border: '1px solid #ccc', borderRadius: 4, cursor: 'pointer' }}>
                            Отмена
                        </button>
                    </div>
                </form>
            )}

            <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #eee', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                {profile && !editing ? (
                    <button onClick={startEditing} style={linkButton('#007bff')}>
                        {fullName ? 'Изменить ФИО' : 'Указать ФИО'}
                    </button>
                ) : <span />}
                <button
                    onClick={handleLogout}
                    style={{ padding: '6px 12px', background: '#dc3545', color: 'white', border: 'none', borderRadius: 4, cursor: 'pointer' }}
                >
                    Выйти из аккаунта
                </button>
            </div>
        </div>
    );
}
