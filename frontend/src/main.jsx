import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// В Electron на Windows после alert/confirm поля ввода перестают работать — возвращаем фокус
const refocus = () => setTimeout(() => window.electronAPI?.refocus?.(), 0);
const nativeAlert = window.alert.bind(window);
const nativeConfirm = window.confirm.bind(window);
window.alert = (msg) => { nativeAlert(msg); refocus(); };
window.confirm = (msg) => { const r = nativeConfirm(msg); refocus(); return r; };

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
