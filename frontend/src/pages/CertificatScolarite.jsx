import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import Toast from '../components/Toast';
import EnteteImpression from '../components/EnteteImpression';

const API = '/api';

const DATE_NAISSANCE_VIDE = '______ / ______ / ______';
const LIEU_NAISSANCE_VIDE = '________________________________';

function Spinner({ label = 'Chargement en cours…' }) {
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

function formaterDateHeure(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function normaliserTexteCle(v = '') {
  return String(v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export default function CertificatScolarite() {
  const [toast, setToast] = useState(null);
  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type });
  }, []);

  const [filtres, setFiltres] = useState({
    annee_scolaire: '',
    classe: '',
    matricule: '',
    type_obs: 'frequente',
    classe_suivante: '',
    observations: '',
  });

  const [options, setOptions] = useState({
    annees: [],
    classes: [],
    eleves: [],
    classesSuivMap: {},
    entete: null,
  });

  const cacheRef = useRef({
    annees: null,
    entete: null,
    classesSuivMap: {},
    classesParAnnee: new Map(),
    elevesParCle: new Map(),
  });

  const [chargementStep, setChargementStep] = useState('');
  const [loading, setLoading] = useState(false);
  const [erreurMsg, setErreurMsg] = useState('');
  const [certificat, setCertificat] = useState(null);

  const verrouille = loading;

  const trouverClasseSuivante = useCallback((mapObj, classeVal, niveauVal) => {
    const c = String(classeVal || '').trim();
    const n = String(niveauVal || '').trim();
    if (!c || !mapObj) return '';

    if (n && mapObj[`${c}|||${n}`]) return mapObj[`${c}|||${n}`];
    if (mapObj[c]) return mapObj[c];

    const cNorm = normaliserTexteCle(c);
    const nNorm = normaliserTexteCle(n);

    for (const [cle, val] of Object.entries(mapObj)) {
      const suiv = String(val || '').trim();
      if (!suiv) continue;
      const [kClasse, kNiveau] = cle.split('|||');
      if (
        normaliserTexteCle(kClasse) === cNorm &&
        (!nNorm || !kNiveau || normaliserTexteCle(kNiveau) === nNorm)
      ) {
        return suiv;
      }
    }
    return '';
  }, []);

  useEffect(() => {
    if (cacheRef.current.annees) {
      setOptions((prev) => ({
        ...prev,
        annees: cacheRef.current.annees,
        entete: cacheRef.current.entete,
        classesSuivMap: cacheRef.current.classesSuivMap || {},
      }));
      return;
    }

    let annule = false;
    setChargementStep('Chargement groupé des données…');

    axios
      .get(`${API}/certificat-scolarite/options`, {
        params: { step: 'all' },
        ...getAuthConfig(),
      })
      .then((res) => {
        if (annule) return;
        const data = res.data || {};
        const annees = Array.isArray(data.annees) ? data.annees : [];
        const entete = data.entete || null;
        const classesSuivMap = data.classesSuivMap || {};

        if (data.classesParAnnee && typeof data.classesParAnnee === 'object') {
          for (const [an, listCl] of Object.entries(data.classesParAnnee)) {
            cacheRef.current.classesParAnnee.set(
              String(an).trim(),
              Array.isArray(listCl) ? listCl : []
            );
          }
        }

        if (
          data.elevesParAnneeClasse &&
          typeof data.elevesParAnneeClasse === 'object'
        ) {
          for (const [cle, listEl] of Object.entries(data.elevesParAnneeClasse)) {
            cacheRef.current.elevesParCle.set(
              String(cle).trim(),
              Array.isArray(listEl) ? listEl : []
            );
          }
        }

        cacheRef.current.annees = annees;
        cacheRef.current.entete = entete;
        cacheRef.current.classesSuivMap = classesSuivMap;

        setOptions((prev) => ({
          ...prev,
          annees,
          entete,
          classesSuivMap,
        }));
      })
      .catch(() => {
        if (!annule) {
          showToast(
            "Erreur lors du chargement des années scolaires.",
            'error'
          );
        }
      })
      .finally(() => {
        if (!annule) setChargementStep('');
      });

    return () => {
      annule = true;
    };
  }, [showToast]);

  const chargerClassesPourAnnee = useCallback(
    async (valAnnee) => {
      const anneeTrim = String(valAnnee || '').trim();
      if (!anneeTrim) {
        setOptions((prev) => ({ ...prev, classes: [], eleves: [] }));
        return;
      }

      if (cacheRef.current.classesParAnnee.has(anneeTrim)) {
        setOptions((prev) => ({
          ...prev,
          classes: cacheRef.current.classesParAnnee.get(anneeTrim) || [],
          eleves: [],
        }));
        return;
      }

      setChargementStep('Chargement des classes…');
      try {
        const res = await axios.get(`${API}/certificat-scolarite/options`, {
          params: { step: 'classes', annee_scolaire: anneeTrim },
          ...getAuthConfig(),
        });
        const classes = Array.isArray(res.data?.classes) ? res.data.classes : [];
        cacheRef.current.classesParAnnee.set(anneeTrim, classes);
        setOptions((prev) => ({
          ...prev,
          classes,
          eleves: [],
        }));
      } catch {
        showToast('Erreur lors du chargement des classes.', 'error');
      } finally {
        setChargementStep('');
      }
    },
    [showToast]
  );

  const chargerElevesPourClasse = useCallback(
    async (valAnnee, valClasse) => {
      const anneeTrim = String(valAnnee || '').trim();
      const classeTrim = String(valClasse || '').trim();
      if (!anneeTrim || !classeTrim) {
        setOptions((prev) => ({ ...prev, eleves: [] }));
        return;
      }

      const cle = `${anneeTrim}|||${classeTrim}`;
      if (cacheRef.current.elevesParCle.has(cle)) {
        setOptions((prev) => ({
          ...prev,
          eleves: cacheRef.current.elevesParCle.get(cle) || [],
        }));
        return;
      }

      setChargementStep('Chargement des matricules et noms…');
      try {
        const res = await axios.get(`${API}/certificat-scolarite/options`, {
          params: {
            step: 'eleves',
            annee_scolaire: anneeTrim,
            classe: classeTrim,
          },
          ...getAuthConfig(),
        });
        const eleves = Array.isArray(res.data?.eleves) ? res.data.eleves : [];
        cacheRef.current.elevesParCle.set(cle, eleves);
        setOptions((prev) => ({
          ...prev,
          eleves,
        }));
      } catch {
        showToast('Erreur lors du chargement des élèves.', 'error');
      } finally {
        setChargementStep('');
      }
    },
    [showToast]
  );

  const handleAnneeChange = async (e) => {
    const valAnnee = e.target.value;
    setErreurMsg('');
    setCertificat(null);

    setFiltres((prev) => ({
      ...prev,
      annee_scolaire: valAnnee,
      classe: '',
      matricule: '',
      classe_suivante: '',
    }));

    if (valAnnee && cacheRef.current.annees?.includes(valAnnee)) {
      await chargerClassesPourAnnee(valAnnee);
    } else if (!valAnnee) {
      setOptions((prev) => ({ ...prev, classes: [], eleves: [] }));
    }
  };

  const handleAnneeBlur = async () => {
    const valAnnee = filtres.annee_scolaire.trim();
    if (valAnnee) {
      await chargerClassesPourAnnee(valAnnee);
    }
  };

  const handleClasseChange = async (e) => {
    const valClasse = e.target.value;
    setErreurMsg('');
    setCertificat(null);

    const suivAuto = trouverClasseSuivante(options.classesSuivMap, valClasse, '');
    setFiltres((prev) => ({
      ...prev,
      classe: valClasse,
      matricule: '',
      classe_suivante: suivAuto,
    }));

    if (filtres.annee_scolaire && valClasse) {
      await chargerElevesPourClasse(filtres.annee_scolaire, valClasse);
    } else {
      setOptions((prev) => ({ ...prev, eleves: [] }));
    }
  };

  const handleClasseBlur = async () => {
    if (filtres.annee_scolaire.trim() && filtres.classe.trim()) {
      await chargerElevesPourClasse(filtres.annee_scolaire, filtres.classe);
    }
  };

  const handleSelectEleve = (e) => {
    const mat = e.target.value;
    setErreurMsg('');
    const trouve = options.eleves.find(
      (el) => String(el.matricule || '').trim() === mat.trim()
    );
    const classeRef = trouve?.classe
      ? String(trouve.classe).trim()
      : filtres.classe;
    const nivRef = trouve?.niveau ? String(trouve.niveau).trim() : '';
    const suivAuto = trouverClasseSuivante(
      options.classesSuivMap,
      classeRef,
      nivRef
    );

    setFiltres((prev) => ({
      ...prev,
      matricule: mat,
      classe: classeRef || prev.classe,
      classe_suivante: suivAuto || prev.classe_suivante,
    }));
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setErreurMsg('');
    setFiltres((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'type_obs' && value === 'passe' && !next.classe_suivante) {
        const eleveTrouve = options.eleves.find(
          (el) =>
            String(el.matricule || '').trim() ===
            String(prev.matricule || '').trim()
        );
        next.classe_suivante = trouverClasseSuivante(
          options.classesSuivMap,
          prev.classe,
          eleveTrouve?.niveau || ''
        );
      }
      return next;
    });
  };

  const apercuObservation = () => {
    const act = filtres.classe.trim();
    const suiv = filtres.classe_suivante.trim();
    if (filtres.type_obs === 'passe') {
      return `Passe en classe de ${suiv || '(ClasseSuivante)'}`;
    }
    if (filtres.type_obs === 'redouble') {
      return `Redouble la classe de ${act || '(ClasseActuelle)'}`;
    }
    if (filtres.type_obs === 'frequente') {
      return `Fréquente la classe de ${act || '(ClasseActuelle)'}`;
    }
    return filtres.observations;
  };

  const handleGenerer = async (e) => {
    e.preventDefault();
    setErreurMsg('');

    const anneeScolaire = filtres.annee_scolaire.trim();
    const classe = filtres.classe.trim();
    const matricule = filtres.matricule.trim();

    if (!anneeScolaire || !classe || !matricule) {
      const msg =
        'Veuillez renseigner année scolaire, classe et matricule — nom.';
      setErreurMsg(msg);
      showToast(msg, 'error');
      return;
    }

    if (filtres.type_obs === 'passe' && !filtres.classe_suivante.trim()) {
      const msg =
        'Veuillez renseigner ou vérifier la classe suivante (classe_suiv).';
      setErreurMsg(msg);
      showToast(msg, 'error');
      return;
    }

    setLoading(true);
    try {
      const res = await axios.get(`${API}/certificat-scolarite`, {
        params: {
          annee_scolaire: anneeScolaire,
          classe,
          matricule,
          type_obs: filtres.type_obs,
          classe_suivante: filtres.classe_suivante.trim(),
          observations: filtres.observations.trim(),
        },
        ...getAuthConfig(),
      });

      setCertificat(res.data?.certificat || null);
      showToast('Certificat de scolarité généré avec succès.', 'success');
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        'Erreur lors de la génération du certificat de scolarité.';
      setErreurMsg(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const villeAffichage = certificat?.ville || options.entete?.ville || 'Agadez';
  const fonctionAffichage =
    certificat?.fonction || options.entete?.fonction || 'Le Directeur';

  const dateNaissanceAff = String(certificat?.date_naissance ?? '').trim()
    ? String(certificat.date_naissance).trim()
    : DATE_NAISSANCE_VIDE;

  const lieuNaissanceAff = String(certificat?.lieu_naissance ?? '').trim()
    ? String(certificat.lieu_naissance).trim()
    : LIEU_NAISSANCE_VIDE;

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
          .certificat-print-sheet {
            box-shadow: none !important;
            border: none !important;
            margin: 0 auto !important;
            max-width: 100% !important;
          }
        }
      `}</style>

      <form
        onSubmit={handleGenerer}
        className="no-print rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#17406b]">
              Certificat de scolarité (tables composant &amp; classe)
            </h2>
            <p className="text-xs text-slate-500">
              {chargementStep ? (
                <Spinner label={chargementStep} />
              ) : loading ? (
                <Spinner label="Génération du certificat…" />
              ) : (
                '1. Année scolaire → 2. Classe → 3. Matricule — nom & observation.'
              )}
            </p>
          </div>
        </div>

        {erreurMsg && (
          <div
            role="alert"
            className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
          >
            {erreurMsg}
          </div>
        )}

        <fieldset disabled={verrouille} className="disabled:opacity-70">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                1. Année scolaire *
              </label>
              <input
                type="text"
                name="annee_scolaire"
                list="liste-annees-cert"
                value={filtres.annee_scolaire}
                onChange={handleAnneeChange}
                onBlur={handleAnneeBlur}
                placeholder="Saisir ou choisir l'année scolaire"
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#17406b] focus:outline-none disabled:bg-slate-100"
              />
              <datalist id="liste-annees-cert">
                {options.annees.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                2. Classe *
              </label>
              <input
                type="text"
                name="classe"
                list="liste-classes-cert"
                value={filtres.classe}
                onChange={handleClasseChange}
                onBlur={handleClasseBlur}
                placeholder="Saisir ou choisir la classe"
                required
                disabled={verrouille || !filtres.annee_scolaire}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#17406b] focus:outline-none disabled:bg-slate-100"
              />
              <datalist id="liste-classes-cert">
                {options.classes.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                3. Matricule — Nom *
              </label>
              <select
                name="matricule"
                value={filtres.matricule}
                onChange={handleSelectEleve}
                required
                disabled={verrouille || !filtres.classe}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#17406b] focus:outline-none disabled:bg-slate-100"
              >
                <option value="">
                  -- Choisir matricule — nom ({options.eleves.length}) --
                </option>
                {options.eleves.map((el) => {
                  const mat = String(el.matricule || '').trim();
                  return (
                    <option
                      key={`${el.annee_scolaire}-${el.classe}-${mat}`}
                      value={mat}
                    >
                      {mat} — {el.nom}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="mt-3 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Observation ({filtres.classe || 'Classe'})
              </label>
              <select
                name="type_obs"
                value={filtres.type_obs}
                onChange={handleChange}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#17406b] focus:outline-none disabled:bg-slate-100"
              >
                <option value="frequente">
                  Fréquente la classe de ({filtres.classe || 'ClasseActuelle'})
                </option>
                <option value="redouble">
                  Redouble la classe de ({filtres.classe || 'ClasseActuelle'})
                </option>
                <option value="passe">
                  Passe en classe de ({filtres.classe_suivante || 'ClasseSuivante'})
                </option>
                <option value="libre">Observation personnalisée</option>
              </select>
            </div>

            {filtres.type_obs === 'passe' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Classe suivante (classe_suiv) *
                </label>
                <input
                  type="text"
                  name="classe_suivante"
                  value={filtres.classe_suivante}
                  onChange={handleChange}
                  placeholder="Classe suivante"
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#17406b] focus:outline-none disabled:bg-slate-100"
                />
              </div>
            )}

            {filtres.type_obs === 'libre' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Observation libre
                </label>
                <input
                  type="text"
                  name="observations"
                  value={filtres.observations}
                  onChange={handleChange}
                  placeholder="Saisir l'observation..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#17406b] focus:outline-none disabled:bg-slate-100"
                />
              </div>
            )}

            <div className="flex flex-col justify-center rounded-lg bg-slate-50 px-3 py-2 text-xs">
              <span className="font-semibold text-slate-500">
                Observation générée :
              </span>
              <span className="mt-0.5 font-bold text-slate-800">
                {apercuObservation()}
              </span>
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={verrouille}
              className="rounded-lg bg-[#17406b] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#10304f] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {verrouille ? (
                <Spinner label={chargementStep || 'Génération…'} />
              ) : (
                'Générer le certificat'
              )}
            </button>
          </div>
        </fieldset>
      </form>

      {certificat && (
        <div className="certificat-print-sheet mx-auto max-w-4xl rounded-xl border border-slate-300 bg-white p-8 text-slate-900 shadow-sm">
          <EnteteImpression logoMaxHeight="76px" className="mb-6 pb-2" />

          <h2 className="mb-7 text-center text-2xl font-bold underline">
            Certificat de Scolarité
          </h2>

          <div className="space-y-4 text-base leading-relaxed">
            <p>{certificat.signataire_intro}</p>

            <p className="font-medium italic">
              {certificat.nom}, {certificat.ne_mention}
              {dateNaissanceAff} à {lieuNaissanceAff}
            </p>

            <div className="grid grid-cols-[minmax(280px,auto)_1fr] gap-x-4 gap-y-2 pt-1">
              <span className="whitespace-nowrap font-bold">
                Inscrit (e) au numéro Matricule :
              </span>
              <span>{certificat.matricule}</span>

              <span className="whitespace-nowrap font-bold">En classe de :</span>
              <span>{certificat.classe}</span>

              <span className="whitespace-nowrap font-bold">
                Au titre de l&apos;année académique :
              </span>
              <span>{certificat.annee_scolaire}</span>
            </div>

            <div className="pt-2">
              <p className="font-bold underline">Observations :</p>
              <p className="mt-1 min-h-[1.5rem] font-semibold">
                {certificat.observations || ''}
              </p>
            </div>

            <div className="mt-8 flex flex-wrap items-start justify-between gap-6 pt-4">
              <p className="italic">
                Fait à {villeAffichage} le {formaterDateHeure(certificat.genere_le)}
              </p>
              <p className="min-w-[160px] text-center font-bold underline">
                {fonctionAffichage}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}