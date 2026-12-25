import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';

const TONS = {
  primaire: 'btn-primaire', succes: 'btn-succes', clair: 'btn-clair', danger: 'btn-danger',
};

export function Bouton({ ton = 'clair', icone: Icone, attente, children, className = '', ...props }) {
  return (
    <button type="button" {...props} disabled={props.disabled || attente} className={`btn ${TONS[ton]} ${className}`}>
      {attente ? <Loader2 className="size-4 animate-spin" /> : Icone && <Icone className="size-4" />}
      {children}
    </button>
  );
}

export function Champ({ label, aide, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
      {children}
      {aide && <span className="mt-1 block text-xs text-slate-500">{aide}</span>}
    </label>
  );
}

export function Modale({ titre, sousTitre, icone: Icone, large, onClose, children, pied }) {
  const fermer = useRef(onClose);
  useEffect(() => { fermer.current = onClose; });
  useEffect(() => {
    const touche = (e) => e.key === 'Escape' && fermer.current?.();
    window.addEventListener('keydown', touche);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', touche); document.body.style.overflow = ''; };
  }, []);
  return createPortal(
    <div className="modale-fond" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div role="dialog" aria-modal="true" aria-label={titre} className={`modale ${large ? 'max-w-3xl' : 'max-w-lg'}`}>
        <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
          {Icone && <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-marine/10 text-marine"><Icone className="size-5" /></span>}
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-marine">{titre}</h2>
            {sousTitre && <p className="text-xs text-slate-500">{sousTitre}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="size-5" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {pied && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">{pied}</div>}
      </div>
    </div>,
    document.body
  );
}

/** Demande de confirmation : const [confirmer, fenetre] = useConfirmation(); if (await confirmer({...})) … */
export function useConfirmation() {
  const [q, setQ] = useState(null);
  const confirmer = useCallback((options) => new Promise((resolve) => setQ({ ...options, resolve })), []);
  const repondre = (v) => { q.resolve(v); setQ(null); };
  const fenetre = q && (
    <Modale titre={q.titre} onClose={() => repondre(false)} pied={<>
      <Bouton onClick={() => repondre(false)}>Annuler</Bouton>
      <Bouton ton="danger" onClick={() => repondre(true)}>{q.action || 'Supprimer'}</Bouton>
    </>}>
      <p className="text-sm leading-relaxed text-slate-700">{q.message}</p>
    </Modale>
  );
  return [confirmer, fenetre];
}

export function EnTetePage({ icone: Icone, titre, sousTitre, children }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="grid size-11 place-items-center rounded-2xl bg-marine text-white shadow-lg shadow-marine/25"><Icone className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-extrabold tracking-tight text-slate-900">{titre}</h2>
        <p className="text-sm text-slate-500">{sousTitre}</p>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function Vide({ icone: Icone, children }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center text-sm text-slate-500">
      {Icone && <Icone className="size-9 text-slate-300" />}
      {children}
    </div>
  );
}

export function Jauge({ taux }) {
  const t = Math.max(0, Math.min(100, Number(taux) || 0));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={t} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full transition-[width] duration-700 ${t >= 100 ? 'bg-emerald-500' : t > 0 ? 'bg-ambre' : ''}`} style={{ width: `${t}%` }} />
    </div>
  );
}
