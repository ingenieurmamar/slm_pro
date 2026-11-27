import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import Toast from '../components/Toast';
import EnteteImpression from '../components/EnteteImpression';

const API = '/api';

const ANNEE_DEBUT = 2024;
const ANNEE_COURANTE = 2026;

const ANNEES_PAR_DEFAUT = Array.from(
  { length: ANNEE_COURANTE - ANNEE_DEBUT + 1 },
  (_, i) => {
    const a = ANNEE_DEBUT + i;
    return `${a}/${a + 1}`;
  }
).reverse();

const ANNEE_DEFAUT = `${ANNEE_COURANTE}/${ANNEE_COURANTE + 1}`;
const SEMESTRES = ['1er semestre', '2ème semestre'];
const MODES_RELEVE = [
  { value: 'vierge', label: 'Relevés vierge' },
  { value: 'avec_notes', label: 'Relevés avec notes' },
];

function Spinner({ label = 'Génération en cours…' }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg
        className="h-4 w-4 animate-spin text-current"
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
        />
      </svg>
      <span>{label}</span>
    </span>
  );
}

function getAuthConfig() {
  const token = localStorage.getItem('token');
  return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
}

function extraireGroupByComposant(eleves = []) {
  const anneesSet = new Set(ANNEES_PAR_DEFAUT);
  const classesParAnnee = new Map();
  const toutesClassesSet = new Set();

  for (const el of eleves) {
    const an = String(el?.annee_scolaire || '').trim();
    const cl = String(el?.classe || '').trim();

    if (an) anneesSet.add(an);
    if (cl) toutesClassesSet.add(cl);

    if (an && cl) {
      if (!classesParAnnee.has(an)) {
        classesParAnnee.set(an, new Set());
      }
      classesParAnnee.get(an).add(cl);
    }
  }

  const annees = Array.from(anneesSet).sort((a, b) => b.localeCompare(a, 'fr'));
  const mapFinal = new Map();

  for (const [an, setCl] of classesParAnnee.entries()) {
    mapFinal.set(
      an,
      Array.from(setCl).sort((a, b) => a.localeCompare(b, 'fr'))
    );
  }

  const toutesClasses = Array.from(toutesClassesSet).sort((a, b) =>
    a.localeCompare(b, 'fr')
  );

  return { annees, mapFinal, toutesClasses };
}

export default function ReleveNotes() {
  const [toast, setToast] = useState(null);
  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type });
  }, []);

  const [filtres, setFiltres] = useState({
    annee_scolaire: ANNEE_DEFAUT,
    classe: '',
    matiere: '',
    semestre: '1er semestre',
    mode_releve: 'vierge',
  });

  const [annees, setAnnees] = useState(ANNEES_PAR_DEFAUT);
  const [classes, setClasses] = useState([]);
  const [matieres, setMatieres] = useState([]);

  const [chargementFiltres, setChargementFiltres] = useState(false);
  const [loading, setLoading] = useState(false);
  const [releve, setReleve] = useState(null);

  const cacheRef = useRef({
    annees: ANNEES_PAR_DEFAUT,
    classesParAnnee: new Map(),
    toutesClasses: [],
    matieresParClasse: new Map(),
    elevesCharges: false,
  });

  const initialiserDepuisComposant = useCallback(async (anneeCible) => {
    if (cacheRef.current.elevesCharges) {
      const clCache =
        cacheRef.current.classesParAnnee.get(anneeCible) ||
        cacheRef.current.toutesClasses;
      setAnnees(cacheRef.current.annees);
      setClasses(clCache);
      return;
    }

    setChargementFiltres(true);
    try {
      const res = await axios.get(`${API}/inscription/eleves`, getAuthConfig());
      const rows = Array.isArray(res.data) ? res.data : [];
      const { annees: listeAnnees, mapFinal, toutesClasses } =
        extraireGroupByComposant(rows);

      cacheRef.current.annees = listeAnnees;
      cacheRef.current.classesParAnnee = mapFinal;
      cacheRef.current.toutesClasses = toutesClasses;
      cacheRef.current.elevesCharges = true;

      setAnnees(listeAnnees);
      const classesAnnee = mapFinal.get(anneeCible) || toutesClasses;
      setClasses(classesAnnee);
    } catch {
      try {
        const resCl = await axios.get(`${API}/inscription/classes`, getAuthConfig());
        const listCl = Array.from(
          new Set(
            (Array.isArray(resCl.data) ? resCl.data : [])
              .map((c) => String(c?.classe || '').trim())
              .filter(Boolean)
          )
        ).sort((a, b) => a.localeCompare(b, 'fr'));
        cacheRef.current.toutesClasses = listCl;
        setClasses(listCl);
      } catch {
        // Ignore si indisponible
      }
    } finally {
      setChargementFiltres(false);
    }
  }, []);

  useEffect(() => {
    initialiserDepuisComposant(ANNEE_DEFAUT);
  }, [initialiserDepuisComposant]);

  const handleAnneeChange = async (e) => {
    const valAnnee = e.target.value;
    setReleve(null);
    setMatieres([]);

    setFiltres((prev) => ({
      ...prev,
      annee_scolaire: valAnnee,
      classe: '',
      matiere: '',
    }));

    if (!valAnnee) {
      setClasses([]);
      return;
    }

    if (!cacheRef.current.elevesCharges) {
      await initialiserDepuisComposant(valAnnee);
      return;
    }

    const clAnnee =
      cacheRef.current.classesParAnnee.get(valAnnee) ||
      cacheRef.current.toutesClasses;
    setClasses(clAnnee);
  };

  const chargerMatieresRepartition = useCallback(
    async (classeVal) => {
      const classeTrim = String(classeVal || '').trim();
      if (!classeTrim) {
        setMatieres([]);
        return;
      }

      if (cacheRef.current.matieresParClasse.has(classeTrim)) {
        const cached = cacheRef.current.matieresParClasse.get(classeTrim) || [];
        setMatieres(cached);
        setFiltres((prev) => ({
          ...prev,
          matiere: cached.some((m) => m.matiere === prev.matiere)
            ? prev.matiere
            : cached[0]?.matiere || '',
        }));
        return;
      }

      setChargementFiltres(true);
      try {
        const res = await axios.get(`${API}/inscription/matieres`, {
          params: { classe: classeTrim },
          ...getAuthConfig(),
        });

        const rawList = Array.isArray(res.data) ? res.data : [];
        const ordonnee = [...rawList].sort((a, b) => {
          const oa = Number.isFinite(Number(a?.ordres)) ? Number(a.ordres) : 999999;
          const ob = Number.isFinite(Number(b?.ordres)) ? Number(b.ordres) : 999999;
          if (oa !== ob) return oa - ob;
          return String(a?.matiere || '').localeCompare(String(b?.matiere || ''), 'fr');
        });

        const dedoublonnee = [];
        const vus = new Set();
        for (const item of ordonnee) {
          const nomMat = String(item?.matiere || '').trim();
          if (nomMat && !vus.has(nomMat)) {
            vus.add(nomMat);
            dedoublonnee.push({
              classe: String(item?.classe || classeTrim).trim(),
              matiere: nomMat,
              coef: item?.coef ?? null,
              ordres: item?.ordres ?? null,
              categorie: item?.categorie ?? null,
            });
          }
        }

        cacheRef.current.matieresParClasse.set(classeTrim, dedoublonnee);
        setMatieres(dedoublonnee);
        setFiltres((prev) => ({
          ...prev,
          matiere: dedoublonnee[0]?.matiere || '',
        }));
      } catch {
        showToast(
          'Erreur lors du chargement des matières depuis la répartition.',
          'error'
        );
        setMatieres([]);
      } finally {
        setChargementFiltres(false);
      }
    },
    [showToast]
  );

  const handleClasseChange = async (e) => {
    const valClasse = e.target.value;
    setReleve(null);
    setFiltres((prev) => ({
      ...prev,
      classe: valClasse,
      matiere: '',
    }));

    if (valClasse) {
      await chargerMatieresRepartition(valClasse);
    } else {
      setMatieres([]);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFiltres((prev) => ({ ...prev, [name]: value }));
  };

  const handleGenerer = async (e) => {
    e.preventDefault();

    const anneeScolaire = filtres.annee_scolaire.trim();
    const classe = filtres.classe.trim();
    const matiere = filtres.matiere.trim();
    const semestre = filtres.semestre.trim();
    const modeReleve = filtres.mode_releve;

    if (!anneeScolaire || !classe || !matiere || !semestre) {
      showToast(
        'Veuillez renseigner l’année scolaire, la classe, la matière et le semestre.',
        'error'
      );
      return;
    }

    setLoading(true);
    try {
      const res = await axios.get(`${API}/releve-notes`, {
        params: {
          annee_scolaire: anneeScolaire,
          classe,
          matiere,
          semestre,
          mode_releve: modeReleve,
        },
        ...getAuthConfig(),
      });

      const data = res.data || {};
      const estVierge = modeReleve === 'vierge';
      const lignesNormalisees = (data.lignes || []).map((row) =>
        estVierge
          ? {
              ...row,
              dev1: '',
              dev2: '',
              dev3: '',
              dev4: '',
              int1: '',
              int2: '',
              int3: '',
              int4: '',
              compo: '',
              note_classe: '',
              observation: '',
            }
          : {
              ...row,
              note_classe: row.note_classe ?? '',
            }
      );

      setReleve({
        ...data,
        entete: {
          ...(data.entete || {}),
          mode: estVierge ? 'vierge' : 'avec_notes',
        },
        lignes: lignesNormalisees,
      });

      showToast(
        estVierge
          ? 'Relevé de notes vierge généré.'
          : 'Relevé de notes avec notes généré.',
        'success'
      );
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        'Erreur lors de la génération du relevé de notes.';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleImprimer = () => {
    if (!releve) return;
    window.print();
  };

  const entete = releve?.entete;
  const lignes = releve?.lignes || [];

  return (
    <div className="space-y-4">
      <Toast
        message={toast?.message}
        type={toast?.type}
        onClose={() => setToast(null)}
      />

      <style>{`
        @media print {
          aside, header, .no-print {
            display: none !important;
          }
          body, main {
            background: #ffffff !important;
          }
          .releve-print-sheet {
            box-shadow: none !important;
            border: none !important;
            padding: 0 !important;
          }
        }
      `}</style>

      {/* Formulaire de paramètres */}
      <form
        onSubmit={handleGenerer}
        className="no-print rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#17406b]">
              Paramètres du relevé de notes
            </h2>
            <p className="text-xs text-slate-500">
              {chargementFiltres ? (
                <Spinner label="Chargement rapide des listes…" />
              ) : (
                'Chargement groupé depuis composant & matières issues de la répartition.'
              )}
            </p>
          </div>

          {releve && (
            <button
              type="button"
              onClick={handleImprimer}
              className="rounded-lg border border-[#17406b] bg-white px-4 py-1.5 text-sm font-semibold text-[#17406b] transition hover:bg-blue-50"
            >
              Imprimer le relevé
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Année scolaire *
            </label>
            <select
              name="annee_scolaire"
              value={filtres.annee_scolaire}
              onChange={handleAnneeChange}
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#17406b] focus:outline-none"
            >
              <option value="">— Choisir année scolaire —</option>
              {annees.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Classe *
            </label>
            <select
              name="classe"
              value={filtres.classe}
              onChange={handleClasseChange}
              required
              disabled={!filtres.annee_scolaire}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#17406b] focus:outline-none disabled:bg-slate-100"
            >
              <option value="">— Choisir classe ({classes.length}) —</option>
              {classes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Matière *
            </label>
            <select
              name="matiere"
              value={filtres.matiere}
              onChange={handleChange}
              required
              disabled={!filtres.classe || matieres.length === 0}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#17406b] focus:outline-none disabled:bg-slate-100"
            >
              <option value="">
                {filtres.classe
                  ? `— Choisir matière (${matieres.length}) —`
                  : '— Choisir d’abord une classe —'}
              </option>
              {matieres.map((m) => (
                <option key={`${m.classe}-${m.matiere}`} value={m.matiere}>
                  {m.matiere}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Semestre *
            </label>
            <select
              name="semestre"
              value={filtres.semestre}
              onChange={handleChange}
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#17406b] focus:outline-none"
            >
              {SEMESTRES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Type de relevé *
            </label>
            <select
              name="mode_releve"
              value={filtres.mode_releve}
              onChange={handleChange}
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#17406b] focus:outline-none"
            >
              {MODES_RELEVE.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-[#17406b] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#10304f] disabled:opacity-50"
          >
            {loading ? <Spinner label="Génération…" /> : 'Générer le relevé'}
          </button>
        </div>
      </form>

      {/* Aperçu du relevé de notes */}
      {releve && (
        <div className="releve-print-sheet overflow-x-auto rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <EnteteImpression logoMaxHeight="76px" className="mb-4 pb-2" />

          <div className="mb-4 text-center">
            <h2 className="inline-block text-lg font-extrabold tracking-wide text-slate-900 underline">
              RELEVE DE NOTES
            </h2>
          </div>

          <div className="mb-4 grid gap-4 text-xs text-slate-800 sm:grid-cols-2">
            <div className="space-y-1">
              <p>
                <span className="font-semibold">Année scolaire :</span>{' '}
                {entete?.annee_scolaire || filtres.annee_scolaire}
              </p>
              <p>
                <span className="font-semibold">Classe de :</span>{' '}
                {entete?.classe || filtres.classe}
              </p>
              <p>
                <span className="font-semibold">Semestre :</span>{' '}
                {entete?.semestre || filtres.semestre}
              </p>
              <p>
                <span className="font-semibold">Matière de :</span>{' '}
                {entete?.matiere ||
                  filtres.matiere ||
                  '___________________________________'}
              </p>
            </div>

            <div className="space-y-1 sm:text-right">
              <p>
                <span className="font-semibold">Effectif Filles :</span>{' '}
                {entete?.effectif_filles ?? 0}
              </p>
              <p>
                <span className="font-semibold">Effectif Garçons :</span>{' '}
                {entete?.effectif_garcons ?? 0}
              </p>
              <p className="font-bold">
                <span>Effectif Total :</span> {entete?.effectif_total ?? 0}
              </p>
              <p className="pt-1">
                <span className="font-semibold">Enseignant :</span>{' '}
                ________________________________________
              </p>
            </div>
          </div>

          <table className="w-full min-w-[860px] border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-50 font-bold text-slate-900">
                <th className="w-10 border border-slate-400 px-2 py-1.5 text-center">
                  N°
                </th>
                <th className="border border-slate-400 px-2 py-1.5 text-left">
                  Noms et Prénoms
                </th>
                <th className="w-14 border border-slate-400 px-1.5 py-1.5 text-center">
                  Genre
                </th>
                <th className="w-14 border border-slate-400 px-1.5 py-1.5 text-center">
                  Dev 1
                </th>
                <th className="w-14 border border-slate-400 px-1.5 py-1.5 text-center">
                  Dev 2
                </th>
                <th className="w-14 border border-slate-400 px-1.5 py-1.5 text-center">
                  Dev 3
                </th>
                <th className="w-14 border border-slate-400 px-1.5 py-1.5 text-center">
                  Dev 4
                </th>
                <th className="w-12 border border-slate-400 px-1.5 py-1.5 text-center">
                  Int 1
                </th>
                <th className="w-12 border border-slate-400 px-1.5 py-1.5 text-center">
                  Int 2
                </th>
                <th className="w-12 border border-slate-400 px-1.5 py-1.5 text-center">
                  Int 3
                </th>
                <th className="w-12 border border-slate-400 px-1.5 py-1.5 text-center">
                  Int 4
                </th>
                <th className="w-14 border border-slate-400 px-1.5 py-1.5 text-center">
                  Compo
                </th>
                <th className="w-16 border border-slate-400 px-1.5 py-1.5 text-center">
                  Note classe
                </th>
                <th className="w-28 border border-slate-400 px-2 py-1.5 text-left">
                  Observation
                </th>
              </tr>
            </thead>
            <tbody>
              {lignes.length === 0 ? (
                <tr>
                  <td
                    colSpan={14}
                    className="border border-slate-400 px-3 py-6 text-center text-slate-500"
                  >
                    Aucun élève trouvé pour ces critères.
                  </td>
                </tr>
              ) : (
                lignes.map((row) => (
                  <tr key={`${row.matricule || row.nom}-${row.numero}`}>
                    <td className="border border-slate-400 px-2 py-2 text-center">
                      {row.numero}
                    </td>
                    <td className="border border-slate-400 px-2 py-2 font-medium text-slate-900">
                      {row.nom}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-2 text-center">
                      {row.genre}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-2 text-center">
                      {row.dev1}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-2 text-center">
                      {row.dev2}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-2 text-center">
                      {row.dev3}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-2 text-center">
                      {row.dev4}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-2 text-center">
                      {row.int1}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-2 text-center">
                      {row.int2}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-2 text-center">
                      {row.int3}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-2 text-center">
                      {row.int4}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-2 text-center">
                      {row.compo}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-2 text-center">
                      {row.note_classe}
                    </td>
                    <td className="border border-slate-400 px-2 py-2">
                      {row.observation}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
