import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';

const STYLES = {
  success: ['border-l-emerald-500', 'text-emerald-600', CircleCheck],
  error: ['border-l-red-500', 'text-red-600', CircleAlert],
  warning: ['border-l-amber-500', 'text-amber-600', TriangleAlert],
  info: ['border-l-sky-500', 'text-sky-600', Info],
};

function Bulle({ message, type, onClose, duration }) {
  const [visible, setVisible] = useState(true);
  const fermer = useRef(onClose);
  useEffect(() => { fermer.current = onClose; });

  useEffect(() => {
    const t = setTimeout(() => setVisible(false), duration);
    return () => clearTimeout(t);
  }, [duration]);
  useEffect(() => {
    if (visible) return undefined;
    const t = setTimeout(() => fermer.current?.(), 250);
    return () => clearTimeout(t);
  }, [visible]);

  const [bord, couleur, Icone] = STYLES[type] || STYLES.info;
  return createPortal(
    <div role="alert" className={`fixed right-4 top-4 z-[100] flex max-w-[calc(100vw-2rem)] items-start gap-3 rounded-xl border border-l-4 border-slate-200 bg-white px-4 py-3 shadow-xl transition-all duration-300 print:hidden sm:max-w-md ${bord} ${visible ? 'toast-entree' : 'translate-x-8 opacity-0'}`}>
      <Icone className={`mt-0.5 size-5 shrink-0 ${couleur}`} />
      <span className="text-sm font-medium text-slate-800">{message}</span>
      <button type="button" onClick={() => setVisible(false)} aria-label="Fermer" className="rounded p-0.5 text-slate-400 hover:text-slate-700"><X className="size-4" /></button>
    </div>,
    document.body
  );
}

export default function Toast({ message, type = 'info', onClose, duration = 5000 }) {
  return message ? <Bulle key={`${type}|${message}`} message={message} type={type} onClose={onClose} duration={duration} /> : null;
}
