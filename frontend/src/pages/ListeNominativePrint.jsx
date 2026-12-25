import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { ANNEE_COURANTE } from '../utils/annees';
import { dateNaissance } from '../utils/api';
import Toast from '../components/Toast';
import EnteteImpression from '../components/EnteteImpression';

const API = '/api';

const ANNEE_DEBUT = 2024;

const ANNEES_SCOLAIRES = Array.from(
  { length: ANNEE_COURANTE - ANNEE_DEBUT + 1 },
  (_, i) => {
    const a = ANNEE_DEBUT + i;
    return `${a}/${a + 1}`;
  }
);
const ANNEE_ACTUELLE = `${ANNEE_COURANTE}/${ANNEE_COURANTE + 1}`;

function formaterNom(nom = '') {
  return String(nom || '').replace('-', ' ');
}

export default function ListeNominativePrint() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const paramAnnee = searchParams.get('annee') || ANNEE_ACTUELLE;
  const paramClasse = searchParams.get('classe') || '';
  const paramSite = searchParams.get('id_site') || '';

  const token = localStorage.getItem('token');
  const auth = { headers: { Authorization: `Bearer ${token}` } };

  const [toast, setToast] = useState(null);
  const showToast = (message, type = 'info') => setToast({ message, type });

  const [sites, setSites] = useState([]);
  const [classes, setClasses] = useState([]);

  const [idSite, setIdSite] = useState(paramSite);
  const [anneeScolaire, setAnneeScolaire] = useState(paramAnnee);
  const [classe, setClasse] = useState(paramClasse);

  const [eleves, setEleves] = useState([]);
  const [loading, setLoading] = useState(false);

  const autoLoadedRef = useRef(false);

  useEffect(() => {
    axios
      .get(`${API}/inscription/sites`, auth)
      .then((r) => {
        const list = r.data || [];
        setSites(list);
        setIdSite((prev) => prev || paramSite || (list[0] ? String(list[0].id) : ''));
      })
      .catch(() => showToast('Impossible de charger les sites', 'error'));

    axios
      .get(`${API}/inscription/classes`, auth)
      .then((r) => setClasses(r.data || []))
      .catch(() => showToast('Impossible de charger les classes', 'error'));
    // eslint-disable-next-line
  }, []);

  const classeSelectionnee = useMemo(
    () => classes.find((c) => c.classe === classe) || null,
    [classes, classe]
  );

  const chargerListeAvec = async (siteVal, anneeVal, classeVal, silencieux = false) => {
    if (!siteVal || !anneeVal || !classeVal) {
      if (!silencieux) {
        showToast('Veuillez sélectionner le site, l’année scolaire et la classe', 'error');
      }
      return;
    }

    setLoading(true);
    try {
      const params = new URLSearchParams({
        id_site: String(siteVal),
        annee: String(anneeVal),
        classe: String(classeVal),
      });

      const res = await axios.get(`${API}/inscription/eleves?${params.toString()}`, auth);
      const exclusStatuts = new Set(['transfere', 'abandon', 'exclu']);

      const filtered = (res.data || [])
        .filter((e) => {
          const opt = String(e.options || '').trim().toUpperCase();
          const st = String(e.statut || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim()
            .toLowerCase();
          return opt !== 'C' && !exclusStatuts.has(st);
        })
        .sort((a, b) => String(a.nom || '').localeCompare(String(b.nom || ''), 'fr'));

      setEleves(filtered);
    } catch {
      showToast('Erreur lors du chargement de la liste nominative', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (autoLoadedRef.current) return;
    if (anneeScolaire && classe && idSite) {
      autoLoadedRef.current = true;
      chargerListeAvec(idSite, anneeScolaire, classe, true);
    }
    // eslint-disable-next-line
  }, [idSite, anneeScolaire, classe]);

  const stats = useMemo(() => {
    let filles = 0;
    let garcons = 0;
    let total = 0;

    for (const e of eleves) {
      total += 1;
      const g = String(e.genre || '').trim().toUpperCase();
      if (g === 'F') filles += 1;
      else if (g === 'M') garcons += 1;
    }

    return { filles, garcons, total };
  }, [eleves]);

  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <Toast
        message={toast?.message}
        type={toast?.type}
        onClose={() => setToast(null)}
      />

      {/* Barre de filtres et actions (masquée à l'impression) */}
      <div className="mx-auto mb-6 max-w-[210mm] rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:hidden">
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="text-sm font-medium text-[#17406b] hover:underline"
          >
            ← Retour aux inscriptions
          </button>
          <span className="text-xs text-slate-500">Format A4 Portrait</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Site</label>
            <select
              value={idSite}
              onChange={(e) => setIdSite(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">— Site —</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nom}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Année scolaire</label>
            <select
              value={anneeScolaire}
              onChange={(e) => setAnneeScolaire(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {ANNEES_SCOLAIRES.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Classe</label>
            <select
              value={classe}
              onChange={(e) => setClasse(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">— Choisir une classe —</option>
              {classes.map((c) => (
                <option key={c.classe} value={c.classe}>
                  {c.classe}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => chargerListeAvec(idSite, anneeScolaire, classe, false)}
              disabled={loading}
              className="flex-1 rounded-lg bg-[#17406b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1f5288] disabled:opacity-50"
            >
              {loading ? 'Chargement…' : 'Afficher'}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              disabled={eleves.length === 0}
              className="rounded-lg border border-[#17406b] bg-white px-4 py-2 text-sm font-semibold text-[#17406b] hover:bg-slate-50 disabled:opacity-40"
            >
              Imprimer
            </button>
          </div>
        </div>
      </div>

      {/* Feuille A4 */}
      <div
        className="mx-auto bg-white text-black shadow-md print:m-0 print:h-auto print:min-h-0 print:w-full print:p-0 print:shadow-none"
        style={{
          width: '210mm',
          padding: '6mm 7mm',
          fontFamily: 'Arial, sans-serif',
        }}
      >
        <EnteteImpression
          idSite={idSite}
          titre="LISTE NOMINTIVE DES ELEVES"
          logoMaxHeight="96px"
        />

        {/* Métadonnées à gauche + Effectifs à droite */}
        <section className="mb-2 flex items-start justify-between" style={{ fontSize: '10.5pt' }}>
          <div className="space-y-0.5">
            <div>
              <span>Année scolaire : </span>
              <span>{anneeScolaire || eleves[0]?.annee_scolaire || ''}</span>
            </div>
            <div>
              <span>niveau : </span>
              <span>{classeSelectionnee?.niveau || eleves[0]?.niveau || ''}</span>
            </div>
            <div>
              <span>Classe de : </span>
              <span>{classe || eleves[0]?.classe || ''}</span>
            </div>
          </div>

          <div className="min-w-[175px] space-y-0.5">
            <div className="flex justify-between gap-3">
              <span>Effectif Filles : </span>
              <span>{stats.filles}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span>Effectif Garçons : </span>
              <span>{stats.garcons}</span>
            </div>
            <div className="flex justify-between gap-3 font-bold">
              <span>Effectif Total : </span>
              <span>{stats.total}</span>
            </div>
          </div>
        </section>

        {/* Tableau à 8 colonnes avec taille de texte réduite */}
        <table
          className="w-full border-collapse"
          style={{ borderCollapse: 'collapse', fontSize: '9pt' }}
        >
          <thead>
            <tr className="font-bold" style={{ fontSize: '9.5pt' }}>
              <th className="border border-black px-1 py-1 text-center" style={{ width: '30px', borderWidth: '0.5pt' }}>
                N°
              </th>
              <th className="border border-black px-1 py-1 text-center" style={{ width: '160px', borderWidth: '0.5pt' }}>
                Noms et Prénoms
              </th>
              <th className="border border-black px-1 py-1 text-center" style={{ width: '30px', borderWidth: '0.5pt' }}>
                Sexe
              </th>
              <th className="border border-black px-1 py-1 text-center" style={{ width: '49px', borderWidth: '0.5pt' }}>
                Mle
              </th>
              <th className="border border-black px-1 py-1 text-center" style={{ width: '65px', borderWidth: '0.5pt' }}>
                Né (e) le
              </th>
              <th className="border border-black px-1 py-1 text-center" style={{ width: '95px', borderWidth: '0.5pt' }}>
                Lieu naissance
              </th>
              <th className="border border-black px-1 py-1 text-center" style={{ width: '54px', borderWidth: '0.5pt' }}>
                Redouble
              </th>
              <th className="border border-black px-1 py-1 text-center" style={{ width: '72px', borderWidth: '0.5pt' }}>
                Observation
              </th>
            </tr>
          </thead>

          <tbody>
            {eleves.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="border border-black px-2 py-4 text-center text-slate-600"
                  style={{ borderWidth: '0.5pt', fontSize: '9.5pt' }}
                >
                  {loading
                    ? 'Chargement de la liste…'
                    : 'Aucun élève à afficher. Sélectionnez les critères puis cliquez sur Afficher.'}
                </td>
              </tr>
            ) : (
              eleves.map((e, index) => (
                <tr key={e.id ?? `${e.matricule}-${index}`} style={{ height: '16pt' }}>
                  <td className="border border-black px-1 py-0 text-center align-middle" style={{ borderWidth: '0.5pt' }}>
                    {index + 1}
                  </td>
                  <td className="border border-black px-1 py-0 text-left align-middle" style={{ borderWidth: '0.5pt', paddingLeft: '2px' }}>
                    {formaterNom(e.nom)}
                  </td>
                  <td className="border border-black px-1 py-0 text-center align-middle" style={{ borderWidth: '0.5pt', paddingLeft: '2px' }}>
                    {e.genre || ''}
                  </td>
                  <td className="border border-black px-1 py-0 text-left align-middle" style={{ borderWidth: '0.5pt', paddingLeft: '3px' }}>
                    {e.matricule || ''}
                  </td>
                  <td className="border border-black px-1 py-0 text-center align-middle" style={{ borderWidth: '0.5pt', paddingLeft: '2px' }}>
                    {dateNaissance(e.date_naissance)}
                  </td>
                  <td className="border border-black px-1 py-0 text-justify align-middle" style={{ borderWidth: '0.5pt', paddingLeft: '2px' }}>
                    {e.lieu_naissance || ''}
                  </td>
                  <td className="border border-black px-1 py-0 text-justify align-middle" style={{ borderWidth: '0.5pt', paddingLeft: '2px' }}>
                    {e.classe_redouble || ''}
                  </td>
                  <td className="border border-black px-1 py-0 align-top" style={{ borderWidth: '0.5pt', paddingLeft: '3px' }}>
                    {''}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Numéro de page (écran) */}
        <footer className="mt-3 pt-1 text-right text-[9pt] text-slate-700 print:hidden">
          Page 1 / 1
        </footer>
      </div>

      {/* Numéros de page automatiques à l'impression sans page vide en trop */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 6mm 7mm 12mm 7mm;
            @bottom-right {
              content: "Page " counter(page) " / " counter(pages);
              font-family: Arial, sans-serif;
              font-size: 9pt;
              color: #000000;
            }
          }
          html, body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            height: auto !important;
          }
          table, tr, td, th {
            break-inside: avoid;
            page-break-inside: avoid;
          }
        }
      `}</style>
    </div>
  );
}