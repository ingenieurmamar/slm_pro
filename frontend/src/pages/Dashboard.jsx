import { Suspense, lazy, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Award, BookOpen, ClipboardList, Coins, FileText, House, Loader2, LogOut, Menu, MessageSquare, NotebookPen, RefreshCw, School, UserCog, UserPlus, UserRound, Users, Wallet, X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import logo from '../assets/Logo_CPFPT_HINDA.jpg';
import { Vide } from '../components/ui';
import { api, messageErreur } from '../utils/api';
import Accueil from './Accueil';

const MENUS = [
  { titre: 'Élèves', items: [
    { id: 'inscription', label: 'Inscription', icone: UserPlus, domaines: ['inscription'], page: lazy(() => import('./Inscription')) },
    { id: 'reinscription', label: 'Réinscription', icone: RefreshCw, domaines: ['reinscription'], page: lazy(() => import('./Reinscription')) },
    { id: 'certificat', label: 'Certificat de scolarité', icone: Award, domaines: ['certificat'], page: lazy(() => import('./CertificatScolarite')) },
  ] },
  { titre: 'Scolarité', items: [
    { id: 'versement', label: 'Versements', icone: Wallet, domaines: ['versement'], page: lazy(() => import('./Versements')) },
    { id: 'frais', label: 'Frais de scolarité', icone: Coins, domaines: ['frais', 'frais scolarite'], page: lazy(() => import('./FraisScolarite')) },
  ] },
  { titre: 'Pédagogie', items: [
    { id: 'classes', label: 'Classes', icone: School, domaines: ['classe'], page: lazy(() => import('./Classes')) },
    { id: 'matieres', label: 'Matières', icone: BookOpen, domaines: ['matiere', 'repartition'], page: lazy(() => import('./Matieres')) },
    { id: 'notes', label: 'Notes', icone: NotebookPen, domaines: ['note'], page: lazy(() => import('./Notes')) },
    { id: 'releve', label: 'Relevé de notes', icone: ClipboardList, domaines: ['bulletin', 'releve'], page: lazy(() => import('./ReleveNotes')) },
    { id: 'enseignant', label: 'Enseignants', icone: Users, domaines: ['enseignant'], bientot: true },
  ] },
  { titre: 'Administration', items: [
    { id: 'sms', label: 'Service SMS', icone: MessageSquare, domaines: ['sms'], bientot: true },
    { id: 'utilisateur', label: 'Utilisateurs', icone: UserCog, admin: true, page: lazy(() => import('./Utilisateurs')) },
    { id: 'profil', label: 'Mon profil', icone: UserRound, toujours: true, page: lazy(() => import('./Profil')) },
  ] },
];

const normaliser = (s = '') =>
  String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '').replace(/s$/, '');
const estAdministrateur = (u) =>
  `${u?.fonction ?? ''} ${u?.type ?? ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes('admin');

const Attente = () => <div role="status" className="grid min-h-[50vh] place-items-center text-marine"><Loader2 className="size-10 animate-spin" /><span className="sr-only">Chargement…</span></div>;

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [params, setParams] = useSearchParams();
  const [droits, setDroits] = useState(null);
  const [erreur, setErreur] = useState('');
  const [ouvert, setOuvert] = useState(false);
  const isAdmin = estAdministrateur(user);
  const nom = user?.nom || user?.username || '';

  useEffect(() => {
    let actif = true;
    api.get('/droits/me')
      .then((l) => actif && setDroits(l.map(normaliser)))
      .catch((err) => { if (actif) { setDroits([]); setErreur(messageErreur(err, "Impossible de charger vos droits d'accès.")); } });
    return () => { actif = false; };
  }, [user?.username]);

  const permis = (m) => m.toujours || isAdmin || (!m.admin && m.domaines.some((d) => droits?.includes(normaliser(d))));
  const groupes = droits ? MENUS.map((g) => ({ ...g, items: g.items.filter(permis) })).filter((g) => g.items.length) : [];
  const menus = groupes.flatMap((g) => g.items);
  // la page est dans l'adresse : actualiser ou revenir en arrière garde sa place
  const courant = menus.find((m) => m.id === params.get('page'));
  const ouvrir = (id) => { setOuvert(false); setParams(id ? { page: id } : {}); window.scrollTo(0, 0); };
  const Page = courant?.page;

  const lien = (id, label, Icone, bientot) => {
    const on = (courant?.id || '') === id;
    return (
      <button key={id || 'accueil'} type="button" onClick={() => ouvrir(id)} aria-current={on ? 'page' : undefined}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${on ? 'bg-white font-bold text-marine shadow-lg shadow-black/10' : 'font-medium text-sky-100 hover:bg-white/10 hover:text-white'}`}>
        <Icone className={`size-4.5 shrink-0 ${on ? 'text-ambre' : ''}`} />{label}
        {bientot && <span className="ml-auto rounded-full bg-white/15 px-2 py-0.5 text-[10px] text-sky-100">bientôt</span>}
      </button>
    );
  };

  return (
    <div className="min-h-screen lg:flex">
      <aside className={`print:hidden fixed inset-y-0 left-0 z-40 flex w-68 flex-col bg-gradient-to-b from-nuit to-marine text-white transition-transform duration-300 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${ouvert ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}>
        <div className="flex items-center gap-3 px-5 py-5">
          <img src={logo} alt="" className="size-11 rounded-full object-cover ring-2 ring-white/30" />
          <div className="flex-1 leading-tight"><p className="font-extrabold tracking-tight">CPFPT HINDA</p><p className="text-xs text-sky-200">SLM Pro</p></div>
          <button type="button" onClick={() => setOuvert(false)} aria-label="Fermer le menu" className="rounded-lg p-2 hover:bg-white/10 lg:hidden"><X className="size-5" /></button>
        </div>
        <nav aria-label="Menu principal" className="flex-1 space-y-5 overflow-y-auto px-3 pb-4 [scrollbar-width:thin]">
          {lien('', 'Accueil', House)}
          {groupes.map((g) => <div key={g.titre} className="space-y-1"><p className="px-3 pb-1 text-xs font-semibold text-sky-300/80">{g.titre}</p>{g.items.map((m) => lien(m.id, m.label, m.icone, m.bientot))}</div>)}
        </nav>
        <div className="flex items-center gap-3 border-t border-white/10 px-4 py-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ambre font-bold">{nom.slice(0, 2).toUpperCase()}</span>
          <div className="min-w-0 flex-1 text-sm leading-tight"><p className="truncate font-semibold">{nom}</p><p className="truncate text-xs text-sky-200">{user?.fonction}</p></div>
          <button type="button" onClick={logout} aria-label="Déconnexion" title="Déconnexion" className="rounded-lg p-2 text-sky-100 hover:bg-red-500 hover:text-white"><LogOut className="size-5" /></button>
        </div>
      </aside>
      {ouvert && <div className="fixed inset-0 z-30 bg-nuit/60 lg:hidden" onClick={() => setOuvert(false)} aria-hidden="true" />}

      <main className="min-w-0 flex-1">
        <header className="print:hidden sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <button type="button" onClick={() => setOuvert(true)} aria-label="Ouvrir le menu" className="rounded-lg p-1.5 text-marine hover:bg-slate-100"><Menu className="size-6" /></button>
          <h1 className="font-bold text-marine">{courant?.label || 'Accueil'}</h1>
        </header>
        <div className="mx-auto max-w-7xl p-4 sm:p-6 print:max-w-none print:p-0">
          {erreur && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}
          {droits === null ? <Attente /> : (
            <div key={courant?.id || 'accueil'} className="page-entree">
              {!courant ? <Accueil nom={nom} isAdmin={isAdmin} menus={menus.filter((m) => !m.bientot && m.id !== 'profil')} ouvrir={ouvrir} />
                : Page ? <Suspense fallback={<Attente />}><Page /></Suspense>
                  : <div className="carte"><Vide icone={FileText}>Le module « {courant.label} » n'est pas encore disponible.</Vide></div>}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
