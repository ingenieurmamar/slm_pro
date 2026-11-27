import { useEffect, useState } from 'react';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import logo from '../assets/Logo_CPFPT_HINDA.jpg';
import Profil from './Profil';
import Inscription from './Inscription';
import Reinscription from './Reinscription';
import Versements from './Versements';
import FraisScolarite from './FraisScolarite';
import Notes from './Notes';
import Matieres from './Matieres';
import RepartitionCrud from './RepartitionCrud';
import Utilisateurs from './Utilisateurs';
import ReleveNotes from './ReleveNotes';
import CertificatScolarite from './CertificatScolarite';


const API = '/api';
const NIVEAUX = ['Elementaire', 'Moyen', 'Superieur'];
const ANNEE_EN_COURS_DEFAUT = '2026/2027';

function SpinnerPatientez({ label = 'Patientez…', sousTitre = 'Chargement du module' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[65vh] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm"
    >
      <style>{`
        @keyframes spinCouleurs {
          0% {
            transform: rotate(0deg);
            border-top-color: #17406b;
            border-right-color: #c4923a;
            border-bottom-color: #059669;
            border-left-color: #e11d48;
          }
          33% {
            transform: rotate(120deg);
            border-top-color: #c4923a;
            border-right-color: #059669;
            border-bottom-color: #0284c7;
            border-left-color: #17406b;
          }
          66% {
            transform: rotate(240deg);
            border-top-color: #059669;
            border-right-color: #0284c7;
            border-bottom-color: #e11d48;
            border-left-color: #c4923a;
          }
          100% {
            transform: rotate(360deg);
            border-top-color: #17406b;
            border-right-color: #c4923a;
            border-bottom-color: #059669;
            border-left-color: #e11d48;
          }
        }
        .spinner-couleurs {
          animation: spinCouleurs 1.15s linear infinite;
        }
      `}</style>

      <div className="spinner-couleurs h-24 w-24 rounded-full border-8 border-slate-200 shadow-md" />
      <p className="mt-5 text-xl font-extrabold tracking-wide text-[#17406b]">
        {label}
      </p>
      {sousTitre && (
        <p className="mt-1 text-xs font-medium text-slate-500">{sousTitre}</p>
      )}
    </div>
  );
}

function PageProvisoire({ titre }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-slate-500">
      Le module « {titre} » n'est pas encore branché.
    </div>
  );
}

const PAGES = {
  profil: <Profil />,
  inscription: <Inscription />,
  reinscription: <Reinscription />,
  versement: <Versements />,
  frais: <FraisScolarite />,
  notes: <Notes />,
  releve: <ReleveNotes />,
  certificat: <CertificatScolarite />,
  matieres: <Matieres />,
  repartition: <RepartitionCrud />,
  utilisateur: <Utilisateurs />,
};

const MENUS = [
  { id: 'inscription',   label: 'Inscription',        domaine: 'inscription' },
  { id: 'reinscription', label: 'Réinscription',      domaine: 'reinscription' },
  { id: 'versement',     label: 'Versements',         domaine: 'versement' },
  { id: 'frais',         label: 'Frais scolarité',    domaine: 'frais' },
  { id: 'notes',         label: 'Notes',              domaine: 'note' },
  { id: 'releve',        label: 'Relevé notes',       domaine: 'bulletin' },
  { id: 'certificat',    label: 'Certificat scolarité', domaine: 'certificat' },
  { id: 'matieres',      label: 'Matières',           domaine: 'matiere' },
  { id: 'repartition',   label: 'Répartition',        domaine: 'repartition' },
  { id: 'enseignant',    label: 'Enseignant',         domaine: 'enseignant' },
  { id: 'sms',           label: 'Service SMS',        domaine: 'sms' },
  { id: 'utilisateur',   label: 'Utilisateur',        domaine: 'utilisateur' },
  { id: 'profil',        label: 'Profil',             toujours: true },
];

const normaliser = (s = '') =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/s$/, '');

const estAdministrateur = (u) => {
  const roleTexte = `${u?.fonction ?? ''} ${u?.type ?? ''} ${u?.role ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return roleTexte.includes('admin');
};

const fmtNombre = (n) => Number(n || 0).toLocaleString('fr-FR');
const fmtTaux = (t) => `${Number(t || 0).toFixed(2).replace('.', ',')} %`;

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [droits, setDroits] = useState(null);
  const [erreur, setErreur] = useState('');
  const [actif, setActif] = useState('accueil');
  const [ouvert, setOuvert] = useState(false);
  const [navigationLoading, setNavigationLoading] = useState(false);

  const [anneeStats, setAnneeStats] = useState(ANNEE_EN_COURS_DEFAUT);
  const [stats, setStats] = useState(null);
  const [loadingStats, setLoadingStats] = useState(false);

  const isAdmin = estAdministrateur(user);
  const nomUsers = user?.nom || user?.username || 'Utilisateur';

  useEffect(() => {
    if (!user?.username) return;

    const jeton = localStorage.getItem('token');
    if (!jeton) {
      setErreur('Session expirée, veuillez vous reconnecter.');
      setDroits([]);
      return;
    }

    let annule = false;
    axios
      .get(`${API}/droits/me`, {
        headers: { Authorization: `Bearer ${jeton}` },
      })
      .then((res) => {
        if (annule) return;
        const liste = Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.droits)
          ? res.data.droits
          : [];
        const domaines = liste.map((d) =>
          normaliser(typeof d === 'string' ? d : d.domaine)
        );
        setDroits(domaines);
      })
      .catch((err) => {
        if (annule) return;
        setDroits([]);
        setErreur(
          `Impossible de charger vos droits d'accès (${
            err.response?.status ?? 'serveur injoignable'
          }).`
        );
      });

    return () => {
      annule = true;
    };
  }, [user?.username]);

  useEffect(() => {
    if (!isAdmin || actif !== 'accueil') return;
    const jeton = localStorage.getItem('token');
    if (!jeton) return;

    let annule = false;

    const recupererStats = (silencieux = false) => {
      if (!silencieux) setLoadingStats(true);
      axios
        .get(`${API}/inscription/stats-accueil`, {
          params: { annee: anneeStats },
          headers: { Authorization: `Bearer ${jeton}` },
        })
        .then((res) => {
          if (!annule) setStats(res.data);
        })
        .catch(() => {
          if (!annule && !silencieux) setStats(null);
        })
        .finally(() => {
          if (!annule && !silencieux) setLoadingStats(false);
        });
    };

    recupererStats(false);
    const interval = setInterval(() => recupererStats(true), 15000);

    return () => {
      annule = true;
      clearInterval(interval);
    };
  }, [isAdmin, actif, anneeStats]);

  useEffect(() => {
    if (!navigationLoading) return;
    const timer = setTimeout(() => {
      setNavigationLoading(false);
    }, 350);
    return () => clearTimeout(timer);
  }, [navigationLoading, actif]);

  const menusAutorises = droits
    ? MENUS.filter(
        (m) =>
          m.toujours ||
          droits.includes(normaliser(m.domaine || m.label)) ||
          droits.includes(normaliser(m.label))
      )
    : [];

  const menuActif = menusAutorises.find((m) => m.id === actif);

  const choisir = (id) => {
    setOuvert(false);
    setActif(id);
    setNavigationLoading(true);
  };

  const itemClass = (id) =>
    `block w-full border-l-4 px-5 py-2 text-left text-sm hover:bg-white/10 ${
      actif === id
        ? 'border-[#c4923a] bg-white/10 font-semibold'
        : 'border-transparent'
    }`;

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <aside
        className={`fixed inset-y-0 left-0 z-20 flex w-60 flex-col bg-[#17406b] text-blue-50 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          ouvert ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center gap-3 px-4 py-4">
          <img
            src={logo}
            alt="Logo"
            className="h-10 w-10 rounded-full object-cover ring-2 ring-white/30"
          />
          <div className="leading-tight">
            <p className="text-sm font-bold text-white">CPFPT HINDA</p>
            <p className="text-[11px] text-blue-200">Gestion scolaire</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-1" aria-label="Menu principal">
          <button onClick={() => choisir('accueil')} className={itemClass('accueil')}>
            Accueil
          </button>
          {menusAutorises.map((m) => (
            <button key={m.id} onClick={() => choisir(m.id)} className={itemClass(m.id)}>
              {m.label}
            </button>
          ))}
        </nav>

        <div className="border-t border-white/10 px-4 py-3 text-xs">
          <p className="truncate font-semibold text-white">{user?.nom}</p>
          <p className="mb-2.5 truncate text-blue-200">{user?.fonction}</p>
          <button
            onClick={logout}
            className="w-full rounded-lg bg-white/10 px-3 py-1.5 font-semibold text-white hover:bg-red-500"
          >
            Déconnexion
          </button>
        </div>
      </aside>

      {ouvert && (
        <div
          className="fixed inset-0 z-10 bg-black/40 lg:hidden"
          onClick={() => setOuvert(false)}
          aria-hidden="true"
        />
      )}

      <main className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-5 py-2.5">
          <div className="flex items-center gap-3">
            <button
              className="rounded p-1 text-xl text-[#17406b] lg:hidden"
              onClick={() => setOuvert(true)}
              aria-label="Ouvrir le menu"
            >
              ☰
            </button>
            <h1 className="text-lg font-bold text-[#17406b]">
              {actif === 'accueil'
                ? isAdmin
                  ? `Bienvenue, ${nomUsers}`
                  : `Bonjour ${nomUsers}`
                : menuActif?.label}
            </h1>
          </div>

          {isAdmin && actif === 'accueil' && (
            <div className="flex items-center gap-2 text-xs">
              <input
                type="text"
                value={anneeStats}
                onChange={(e) => setAnneeStats(e.target.value)}
                aria-label="Année scolaire en cours"
                className="w-24 rounded-lg border border-slate-300 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800 focus:border-[#17406b] focus:bg-white focus:outline-none"
              />
            </div>
          )}
        </header>

        <div className="p-3.5 sm:p-4">
          {erreur && (
            <p
              role="alert"
              className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {erreur}
            </p>
          )}

          {droits === null && (
            <SpinnerPatientez
              label="Patientez…"
              sousTitre="Chargement de vos accès"
            />
          )}

          {droits !== null && navigationLoading && (
            <SpinnerPatientez
              label="Patientez…"
              sousTitre={
                actif === 'accueil'
                  ? 'Ouverture de l’accueil'
                  : `Ouverture de ${menuActif?.label || 'la page'}`
              }
            />
          )}

          {droits !== null && !navigationLoading && actif === 'accueil' && !isAdmin && (
            <div className="flex min-h-[75vh] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
              <img
                src={logo}
                alt="Logo CPFPT HINDA"
                className="mb-6 h-48 w-48 rounded-full object-cover shadow-md ring-4 ring-[#17406b]/15 sm:h-60 sm:w-60"
              />
              <h2 className="text-2xl font-extrabold text-[#17406b] sm:text-3xl">
                Bonjour {nomUsers}
              </h2>
            </div>
          )}

          {droits !== null && !navigationLoading && actif === 'accueil' && isAdmin && (
            <div className="space-y-3">
              {loadingStats && !stats ? (
                <SpinnerPatientez
                  label="Patientez…"
                  sousTitre="Chargement des statistiques"
                />
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {/* Carte 1 : Inscription par niveau + Total toujours en bas */}
                    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Inscription ({stats?.annee_scolaire || anneeStats})
                          </span>
                          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#17406b]">
                            Par niveau
                          </span>
                        </div>

                        <div className="mt-2 space-y-1 text-xs">
                          {NIVEAUX.map((niv) => (
                            <div
                              key={niv}
                              className="flex items-center justify-between rounded-md bg-slate-50/90 px-2.5 py-1"
                            >
                              <span className="text-slate-700">{niv}</span>
                              <span className="font-bold text-slate-900">
                                {fmtNombre(stats?.inscription?.parNiveau?.[niv])}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2">
                        <span className="text-[11px] font-bold uppercase text-slate-600">
                          Total inscriptions
                        </span>
                        <span className="text-lg font-extrabold text-[#17406b]">
                          {fmtNombre(stats?.inscription?.total)}
                        </span>
                      </div>
                    </div>

                    {/* Carte 2 : Réinscription */}
                    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Réinscription
                          </span>
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            Matricule ≥ 2x
                          </span>
                        </div>

                        <div className="mt-2 space-y-1 text-xs">
                          {NIVEAUX.map((niv) => (
                            <div
                              key={niv}
                              className="flex items-center justify-between rounded-md bg-amber-50/40 px-2.5 py-1"
                            >
                              <span className="text-slate-700">{niv}</span>
                              <span className="font-bold text-amber-800">
                                {fmtNombre(stats?.reinscription?.parNiveau?.[niv])}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2">
                        <span className="text-[11px] font-bold uppercase text-slate-600">
                          Total réinscriptions
                        </span>
                        <span className="text-lg font-extrabold text-amber-700">
                          {fmtNombre(stats?.reinscription?.total)}
                        </span>
                      </div>
                    </div>

                    {/* Carte 3 : Versements & Taux */}
                    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Versements & Taux
                          </span>
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                            {fmtTaux(stats?.versements?.tauxGlobal)}
                          </span>
                        </div>

                        <p className="mt-1.5 text-lg font-extrabold text-emerald-700">
                          {fmtNombre(stats?.versements?.montantTotal)}{' '}
                          <span className="text-[11px] font-semibold text-slate-500">
                            ({fmtNombre(stats?.versements?.nbTotal)} vers.)
                          </span>
                        </p>

                        <div className="mt-1.5 space-y-1 border-t border-slate-100 pt-1.5 text-[11px]">
                          {NIVEAUX.map((niv) => {
                            const item = stats?.versements?.parNiveau?.[niv];
                            return (
                              <div key={niv} className="flex items-center justify-between gap-2">
                                <span className="text-slate-600">{niv}</span>
                                <span className="font-semibold text-slate-800">
                                  {fmtNombre(item?.nbVersements)} vers. ·{' '}
                                  <span className="text-emerald-700">{fmtTaux(item?.taux)}</span>
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2">
                        <span className="text-[11px] font-bold uppercase text-slate-600">
                          Taux global
                        </span>
                        <span className="text-sm font-extrabold text-emerald-700">
                          {fmtTaux(stats?.versements?.tauxGlobal)}
                        </span>
                      </div>
                    </div>

                    {/* Carte 4 : Inscrits Filles (F) & Garçons (M) */}
                    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Inscrits (F / M)
                          </span>
                          <span className="rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-semibold text-pink-700">
                            Parité
                          </span>
                        </div>

                        <div className="mt-2 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between rounded-lg bg-pink-50/70 px-2.5 py-1.5">
                            <span className="font-semibold text-pink-900">
                              Filles (F) ·{' '}
                              <span className="text-[11px] text-pink-700">
                                {fmtTaux(stats?.genreInscrits?.tauxFilles)}
                              </span>
                            </span>
                            <span className="text-base font-extrabold text-pink-800">
                              {fmtNombre(stats?.genreInscrits?.filles)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between rounded-lg bg-sky-50/70 px-2.5 py-1.5">
                            <span className="font-semibold text-sky-900">
                              Garçons (M) ·{' '}
                              <span className="text-[11px] text-sky-700">
                                {fmtTaux(stats?.genreInscrits?.tauxGarcons)}
                              </span>
                            </span>
                            <span className="text-base font-extrabold text-sky-800">
                              {fmtNombre(stats?.genreInscrits?.garcons)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2 text-[11px]">
                        <span className="font-bold uppercase text-slate-600">Total inscrits</span>
                        <span className="text-sm font-extrabold text-[#17406b]">
                          {fmtNombre(stats?.inscription?.total)}
                        </span>
                      </div>
                    </div>

                    {/* Carte 5 : Réinscrits Filles (F) & Garçons (M) */}
                    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Réinscrits (F / M)
                          </span>
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            Parité
                          </span>
                        </div>

                        <div className="mt-2 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between rounded-lg bg-pink-50/60 px-2.5 py-1.5">
                            <span className="font-semibold text-pink-900">
                              Filles (F) ·{' '}
                              <span className="text-[11px] text-pink-700">
                                {fmtTaux(stats?.genreReinscrits?.tauxFilles)}
                              </span>
                            </span>
                            <span className="text-base font-extrabold text-pink-800">
                              {fmtNombre(stats?.genreReinscrits?.filles)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between rounded-lg bg-sky-50/60 px-2.5 py-1.5">
                            <span className="font-semibold text-sky-900">
                              Garçons (M) ·{' '}
                              <span className="text-[11px] text-sky-700">
                                {fmtTaux(stats?.genreReinscrits?.tauxGarcons)}
                              </span>
                            </span>
                            <span className="text-base font-extrabold text-sky-800">
                              {fmtNombre(stats?.genreReinscrits?.garcons)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2 text-[11px]">
                        <span className="font-bold uppercase text-slate-600">Total réinscrits</span>
                        <span className="text-sm font-extrabold text-amber-700">
                          {fmtNombre(stats?.reinscription?.total)}
                        </span>
                      </div>
                    </div>

                    {/* Carte 6 : Utilisateurs actifs / non actifs */}
                    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Utilisateurs
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            Total : {fmtNombre(stats?.utilisateurs?.total)}
                          </span>
                        </div>

                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <div className="rounded-lg bg-emerald-50/80 p-2.5">
                            <p className="text-[10px] font-semibold text-emerald-800">Actifs</p>
                            <span className="mt-0.5 block text-xl font-extrabold text-emerald-700">
                              {fmtNombre(stats?.utilisateurs?.actifs)}
                            </span>
                          </div>
                          <div className="rounded-lg bg-slate-100 p-2.5">
                            <p className="text-[10px] font-semibold text-slate-700">Non actifs</p>
                            <span className="mt-0.5 block text-xl font-extrabold text-slate-800">
                              {fmtNombre(stats?.utilisateurs?.nonActifs)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2 text-[11px]">
                        <span className="font-bold uppercase text-slate-600">Total utilisateurs</span>
                        <span className="text-sm font-extrabold text-[#17406b]">
                          {fmtNombre(stats?.utilisateurs?.total)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Grand logo en bas sans animation */}
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-4 text-center shadow-sm">
                    <img
                      src={logo}
                      alt="Logo CPFPT HINDA"
                      className="h-32 w-32 rounded-full object-cover shadow-md ring-4 ring-[#17406b]/15 sm:h-40 sm:w-40"
                    />
                    <span className="mt-2.5 text-xs font-bold uppercase tracking-wider text-[#17406b]">
                      CPFPT HINDA · Année scolaire {stats?.annee_scolaire || anneeStats}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          {droits !== null &&
            !navigationLoading &&
            actif !== 'accueil' &&
            menuActif &&
            (PAGES[actif] || <PageProvisoire titre={menuActif.label} />)}
        </div>
      </main>
    </div>
  );
}