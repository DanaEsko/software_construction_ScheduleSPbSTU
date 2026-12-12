import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Tasks from './pages/Tasks';
import Notes from './pages/Notes';
import { useEffect, useState } from 'react';

function ProtectedRoute({ children }) {
  return localStorage.getItem('token') ? children : <Navigate to="/login" />;
}


function App() {
  const [theme, setTheme] = useState(
    localStorage.getItem('theme') || 'dark'
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);

  return (
    <HashRouter>
      <button
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        style={{
          position: 'fixed',
          top: 16,
          right: 20,
          zIndex: 1000,
          width: 36,
          height: 36,
          borderRadius: 50,
          border: '1px solid var(--border)',
          background: 'var(--social-bg)',
          color: 'var(--text-h)',
          cursor: 'pointer',
          fontSize: 17,
        }}
        title="Сменить тему"
      >
        {theme === 'dark' ? '☾' : '☀'}
      </button>

      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/tasks" element={<ProtectedRoute><Tasks /></ProtectedRoute>} />
        <Route path="/schedule" element={<Navigate to="/" replace />} />
        <Route path="/notes" element={<ProtectedRoute><Notes /></ProtectedRoute>} />
      </Routes>
    </HashRouter>
  );
}


export default App;