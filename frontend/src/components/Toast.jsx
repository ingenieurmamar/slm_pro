import { useEffect, useState } from 'react';

export default function Toast({ message, type = 'info', onClose, duration = 4000 }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!message) return;
    setVisible(true);
    const t = setTimeout(() => {
      setVisible(false);
      setTimeout(() => onClose?.(), 300);
    }, duration);
    return () => clearTimeout(t);
  }, [message, duration, onClose]);

  if (!message) return null;

  const styles = {
    success: 'bg-green-600 border-green-700',
    error:   'bg-red-600 border-red-700',
    warning: 'bg-orange-500 border-orange-600',
    info:    'bg-blue-600 border-blue-700',
  };
  const icons = {
    success: '✅',
    error:   '❌',
    warning: '⚠️',
    info:    'ℹ️',
  };

  return (
    <div
      className={`fixed top-4 right-4 z-50 flex items-center gap-3 rounded-lg border px-5 py-3 text-white shadow-lg transition-all duration-300 ${styles[type]} ${
        visible ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0'
      }`}
      role="alert"
    >
      <span className="text-lg">{icons[type]}</span>
      <span className="text-sm font-medium">{message}</span>
      <button
        onClick={() => { setVisible(false); setTimeout(() => onClose?.(), 300); }}
        className="ml-2 rounded p-1 text-white/80 hover:bg-white/10"
        aria-label="Fermer"
      >
        ✕
      </button>
    </div>
  );
}