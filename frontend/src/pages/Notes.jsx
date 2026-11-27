import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import Toast from '../components/Toast';

const API = '/api';

const ANNEE_DEBUT = 2024;
const ANNEE_COURANTE = 2026;

const ANNEES_SCOLAIRES = Array.from(
  { length: ANNEE_COURANTE - ANNEE_DEBUT + 1 },
  (_, i) => {
    const a = ANNEE_DEBUT + i;
    return `${a}/${a + 1}`;
  }
);
const ANNEE_ACTUELLE = `${ANNEE_COURANTE}/${ANNEE_COURANTE + 1}`;

const SEMESTRES = ['1er semestre', '2ème semestre'];

function formaterNom(nom = '') {
  return String(nom || '').replace('-', ' ');
}

function nettoyerSaisieVirgule(raw = '') {
  let s = String(raw ?? '')
    .replace(/\./g, ',')
    .replace(/[^0-9,]/g, '')
    .slice(0, 5);
  const parts = s.split(',');
  if (parts.length > 2) {
    s = `${parts[0]},${parts.slice(1).join('')}`;
  }
  return s;
}

function parseVirgule(val) {
  if (val === null || val === undefined) return null;
  const str = String(val).trim().replace(',', '.');
  if (str === '') return null;
  const n = Number(str);
  return Number.isFinite(n) ? n : null;
}

function fmtVirgule(num, dec = 2) {
  const n = Number(num);
  if (!Number.isFinite(n)) return (0).toFixed(dec).replace('.', ',');
  return n.toFixed(dec).replace('.', ',');
}

function formaterRang(pos) {
  if (pos === 1) return '1er';
  return `${pos}ème`;
}

function recalculerLigne(row) {
  const coef = Math.max(1, Number(row.coef) || 1);
  const ordres = Number(row.ordres) || 1;

  const notesEval = [
    parseVirgule(row.devoir1),
    parseVirgule(row.devoir2),
    parseVirgule(row.devoir3),
    parseVirgule(row.interro1),
    parseVirgule(row.interro2),
    parseVirgule(row.interro3),
  ].filter((v) => v !== null);

  const noteClasse =
    notesEval.length > 0
      ? Number((notesEval.reduce((a, b) => a + b, 0) / notesEval.length).toFixed(2))
      : 0;

  const compoNum = parseVirgule(row.compo1) ?? 0;
  const noteFinal = Number(((noteClasse + compoNum) / 2).toFixed(2));
  const noteSemest = Number((noteFinal * coef).toFixed(2));

  return {
    ...row,
    coef,
    ordres,
    note_classe: noteClasse,
    compo_finale: compoNum,
    note_semestre: noteSemest,
    note_finale: noteSemest,
  };
}

function appliquerRangsEtTrier(rows) {
  const parNoteDesc = [...rows].sort(
    (a, b) => (Number(b.note_semestre) || 0) - (Number(a.note_semestre) || 0)
  );

  const rangInfoMap = new Map();
  let rangCourant = 1;

  parNoteDesc.forEach((r, idx) => {
    if (
      idx > 0 &&
      (Number(r.note_semestre) || 0) < (Number(parNoteDesc[idx - 1].note_semestre) || 0)
    ) {
      rangCourant = idx + 1;
    }
    rangInfoMap.set(String(r.matricule), {
      rangNum: rangCourant,
      rang: formaterRang(rangCourant),
    });
  });

  return rows
    .map((r) => {
      const info = rangInfoMap.get(String(r.matricule)) || { rangNum: 9999, rang: '—' };
      return {
        ...r,
        rangNum: info.rangNum,
        rang: info.rang,
        rang_matiere: info.rang,
      };
    })
    .sort((a, b) => {
      if (a.rangNum !== b.rangNum) return a.rangNum - b.rangNum;
      return formaterNom(a.nom).localeCompare(formaterNom(b.nom), 'fr');
    });
}

async function enregistrerCsvAvecChoixEmplacement(csvContent, suggestedName) {
  if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName,
        types: [
          {
            description: 'Fichier CSV (Excel)',
            accept: { 'text/csv': ['.csv'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(csvContent);
      await writable.close();
      return { saved: true, pickerUsed: true };
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { saved: false, cancelled: true };
      }
      throw err;
    }
  }

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = suggestedName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { saved: true, pickerUsed: false };
}

function SpinnerChargementGrille({ libelle = 'Chargement de la grille des notes…' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px]"
    >
      <div className="flex w-72 flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-5 shadow-xl">
        <div className="relative flex h-14 w-14 items-center justify-center">
          <svg className="h-14 w-14 animate-spin" viewBox="0 0 56 56" aria-hidden="true">
            <circle
              cx="28"
              cy="28"
              r="22"
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="4.5"
            />
            <circle
              cx="28"
              cy="28"
              r="22"
              fill="none"
              stroke="#17406b"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray="36 104"
            />
          </svg>
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
        </div>

        <div className="text-center">
          <p className="text-sm font-semibold text-slate-800">{libelle}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Récupération des élèves et des notes…
          </p>
        </div>
      </div>
    </div>
  );
}

function SpinnerProgressionNotes({
  pourcentage = 0,
  libelle = 'Enregistrement des notes…',
}) {
  const pct = Math.max(0, Math.min(100, Math.round(pourcentage)));
  const rayon = 22;
  const circonference = 2 * Math.PI * rayon;
  const offset = circonference - (pct / 100) * circonference;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px]"
    >
      <div className="flex w-72 flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-5 shadow-xl">
        <div className="relative flex h-16 w-16 items-center justify-center">
          <svg className="h-16 w-16 -rotate-90" viewBox="0 0 56 56" aria-hidden="true">
            <circle
              cx="28"
              cy="28"
              r={rayon}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="4.5"
            />
            <circle
              cx="28"
              cy="28"
              r={rayon}
              fill="none"
              stroke="#17406b"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={circonference}
              strokeDashoffset={offset}
              className="transition-all duration-200 ease-out"
            />
          </svg>
          <span className="absolute text-xs font-extrabold text-[#17406b]">{pct}%</span>
        </div>

        <div className="text-center">
          <p className="text-sm font-semibold text-slate-800">{libelle}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Veuillez patienter…</p>
        </div>
      </div>
    </div>
  );
}

export default function Notes() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const token = localStorage.getItem('token');
  const auth = useMemo(
    () => ({ headers: { Authorization: `Bearer ${token}` } }),
    [token]
  );

  const [toast, setToast] = useState(null);
  const showToast = (message, type = 'info') => setToast({ message, type });

  const [sites, setSites] = useState([]);
  const [classes, setClasses] = useState([]);
  const [matieresClasse, setMatieresClasse] = useState([]);

  const [idSite, setIdSite] = useState('');
  const [anneeScolaire, setAnneeScolaire] = useState(ANNEE_ACTUELLE);
  const [semestre, setSemestre] = useState(SEMESTRES[0]);
  const [classe, setClasse] = useState('');
  const [matiere, setMatiere] = useState('');
  const [rechercheNom, setRechercheNom] = useState('');

  const [lignes, setLignes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progressionEnregistrement, setProgressionEnregistrement] = useState(0);

  useEffect(() => {
    axios
      .get(`${API}/inscription/sites`, auth)
      .then((r) => {
        const list = r.data || [];
        setSites(list);
        setIdSite((prev) => prev || (list[0] ? String(list[0].id) : ''));
      })
      .catch(() => {});

    axios
      .get(`${API}/inscription/classes`, auth)
      .then((r) => setClasses(r.data || []))
      .catch(() => {});
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    if (!classe) {
      setMatieresClasse([]);
      setMatiere('');
      return;
    }

    axios
      .get(`${API}/inscription/matieres?classe=${encodeURIComponent(classe)}`, auth)
      .then((r) => {
        const list = r.data || [];
        setMatieresClasse(list);
        if (list.length > 0 && !list.some((m) => m.matiere === matiere)) {
          setMatiere(list[0].matiere);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line
  }, [classe]);

  const chargerGrilleNotes = async (silencieux = false) => {
    if (!idSite || !anneeScolaire || !semestre || !classe) {
      if (!silencieux) {
        showToast('Veuillez sélectionner le site, l’année, le semestre et la classe', 'error');
      }
      return;
    }

    setLoading(true);
    try {
      const [elevesRes, notesRes] = await Promise.all([
        axios.get(
          `${API}/inscription/eleves?${new URLSearchParams({
            id_site: String(idSite),
            annee: String(anneeScolaire),
            classe: String(classe),
          }).toString()}`,
          auth
        ),
        axios.get(
          `${API}/inscription/notes?${new URLSearchParams({
            id_site: String(idSite),
            annee: String(anneeScolaire),
            semestre: String(semestre),
            classe: String(classe),
            ...(matiere ? { matiere: String(matiere) } : {}),
          }).toString()}`,
          auth
        ),
      ]);

      const exclus = new Set(['transfere', 'abandon', 'exclu']);
      const elevesActifs = (elevesRes.data || []).filter((e) => {
        const opt = String(e.options || '').trim().toUpperCase();
        const st = String(e.statut || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
          .toLowerCase();
        return opt !== 'C' && !exclus.has(st);
      });

      const repMatiere = matieresClasse.find((m) => m.matiere === matiere) || null;
      const notesMap = new Map();

      for (const n of notesRes.data || []) {
        const key = `${String(n.matricule).trim()}__${String(n.matiere).trim()}`;
        notesMap.set(key, n);
      }

      const formatChampExist = (val, fallback = '') => {
        if (val === null || val === undefined || String(val).trim() === '') return fallback;
        return nettoyerSaisieVirgule(String(val));
      };

      const grilleBrute = elevesActifs.map((el) => {
        const matCourante = matiere || notesRes.data?.[0]?.matiere || '';
        const exist =
          notesMap.get(`${String(el.matricule).trim()}__${String(matCourante).trim()}`) || {};

        const dev1Exist = formatChampExist(exist.devoir1, '');
        const dev2Exist = formatChampExist(exist.devoir2, '');
        const dev3Exist = formatChampExist(exist.devoir3, '');
        const int1Exist = formatChampExist(exist.interro1, '');
        const int2Exist = formatChampExist(exist.interro2, '');
        const int3Exist = formatChampExist(exist.interro3, '');
        const compoExist = formatChampExist(exist.compo1 ?? exist.compo_finale, '');

        const aAuMoinsUneNote = [
          dev1Exist,
          dev2Exist,
          dev3Exist,
          int1Exist,
          int2Exist,
          int3Exist,
          compoExist,
        ].some((v) => v !== '');

        return recalculerLigne({
          matricule: el.matricule,
          nom: el.nom,
          classe: el.classe,
          niveau: el.niveau,
          annee_scolaire: anneeScolaire,
          semestre,
          id_site: idSite,
          matiere: matCourante,
          coef: repMatiere?.coef ?? exist.coef ?? 1,
          ordres: repMatiere?.ordres ?? exist.ordres ?? 1,
          categ: repMatiere?.categorie ?? exist.categ ?? 'Autre',
          devoir1: aAuMoinsUneNote ? dev1Exist : '0',
          devoir2: dev2Exist,
          devoir3: dev3Exist,
          interro1: int1Exist,
          interro2: int2Exist,
          interro3: int3Exist,
          compo1: compoExist,
          appreciation: exist.appreciation ?? '',
        });
      });

      setLignes(appliquerRangsEtTrier(grilleBrute));
    } catch {
      if (!silencieux) {
        showToast('Erreur lors du chargement des notes', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  const modifierNoteChamp = (matriculeCible, champ, valeurBrute) => {
    const valClean = nettoyerSaisieVirgule(valeurBrute);
    setLignes((prev) => {
      const majListe = prev.map((row) => {
        if (String(row.matricule) !== String(matriculeCible)) return row;
        return recalculerLigne({ ...row, [champ]: valClean });
      });
      return appliquerRangsEtTrier(majListe);
    });
  };

  const enregistrerNotes = async () => {
    if (!matiere) {
      showToast('Veuillez sélectionner une matière avant d’enregistrer', 'error');
      return;
    }
    if (lignes.length === 0) {
      showToast('Aucune ligne de notes à enregistrer', 'error');
      return;
    }

    const lignesClassees = appliquerRangsEtTrier(lignes);
    setLignes(lignesClassees);

    const repMatiere = matieresClasse.find((m) => m.matiere === matiere) || null;
    const coefGlobal = Math.max(1, Number(repMatiere?.coef) || 1);
    const ordresGlobal = Number(repMatiere?.ordres) || 1;
    const categGlobal = repMatiere?.categorie || 'Autre';

    const tailleLot = 5;
    const totalLignes = lignesClassees.length;

    setSaving(true);
    setProgressionEnregistrement(0);

    try {
      for (let i = 0; i < totalLignes; i += tailleLot) {
        const lot = lignesClassees.slice(i, i + tailleLot);

        await axios.post(
          `${API}/inscription/notes/batch`,
          {
            id_site: idSite,
            annee_scolaire: anneeScolaire,
            semestre,
            classe,
            matiere,
            coef: coefGlobal,
            ordres: ordresGlobal,
            notes: lot.map((r) => {
              const rangVal = r.rang || r.rang_matiere || '';
              return {
                matricule: r.matricule,
                classe: r.classe,
                niveau: r.niveau,
                matiere: r.matiere || matiere,
                devoir1: r.devoir1 ?? '',
                devoir2: r.devoir2 ?? '',
                devoir3: r.devoir3 ?? '',
                interro1: r.interro1 ?? '',
                interro2: r.interro2 ?? '',
                interro3: r.interro3 ?? '',
                note_classe: Number(r.note_classe) || 0,
                compo1: parseVirgule(r.compo1) ?? 0,
                compo2: 0,
                compo_finale: Number(r.compo_finale) || 0,
                note_semestre: Number(r.note_semestre) || 0,
                note_finale: Number(r.note_finale) || 0,
                rang_matiere: rangVal,
                rang: rangVal,
                rang_num: Number(r.rangNum) || null,
                coef: Number(r.coef) || coefGlobal,
                ordres: Number(r.ordres) || ordresGlobal,
                categ: r.categ || categGlobal,
                appreciation: r.appreciation || '',
              };
            }),
          },
          auth
        );

        const traites = Math.min(totalLignes, i + lot.length);
        setProgressionEnregistrement(Math.round((traites / totalLignes) * 100));
      }

      await chargerGrilleNotes(true);
      showToast('Notes, coefficient, ordre et rang enregistrés avec succès', 'success');
    } catch (err) {
      showToast(
        err?.response?.data?.message || 'Erreur lors de l’enregistrement des notes',
        'error'
      );
    } finally {
      setSaving(false);
      setTimeout(() => setProgressionEnregistrement(0), 250);
    }
  };

  const supprimerNotes = async () => {
    if (!idSite || !anneeScolaire || !classe || !matiere) {
      showToast(
        'Sélectionnez le site, l’année scolaire, la classe et la matière avant de supprimer',
        'error'
      );
      return;
    }

    const ok = window.confirm(
      `Confirmer la suppression des notes pour la matière "${matiere}" (${classe} · ${anneeScolaire} · ${semestre}) ? Cette action est irréversible.`
    );
    if (!ok) return;

    setDeleting(true);
    try {
      const payload = {
        id_site: String(idSite).trim(),
        annee_scolaire: String(anneeScolaire).trim(),
        semestre: String(semestre).trim(),
        classe: String(classe).trim(),
        matiere: String(matiere).trim(),
      };

      const res = await axios.delete(`${API}/inscription/notes`, {
        ...auth,
        params: payload,
        data: payload,
      });

      const nbSuppr = res?.data?.deletedCount ?? res?.data?.affectedRows;
      await chargerGrilleNotes(true);
      showToast(
        `Notes supprimées pour "${matiere}"${
          nbSuppr !== undefined ? ` (${nbSuppr} ligne(s))` : ''
        }`,
        'success'
      );
    } catch (err) {
      showToast(
        err?.response?.data?.message || 'Erreur lors de la suppression des notes',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  const lignesFiltrees = useMemo(() => {
    const q = rechercheNom.trim().toLowerCase();
    const base = !q
      ? lignes
      : lignes.filter(
          (r) =>
            formaterNom(r.nom).toLowerCase().includes(q) ||
            String(r.matricule || '').toLowerCase().includes(q)
        );
    return [...base].sort((a, b) => (a.rangNum ?? 9999) - (b.rangNum ?? 9999));
  }, [lignes, rechercheNom]);

  const statsGrille = useMemo(() => {
    if (lignesFiltrees.length === 0) return { count: 0, moyenne: '0,00' };
    const vals = lignesFiltrees.map((r) => Number(r.note_semestre) || 0);
    const moy = vals.reduce((a, b) => a + b, 0) / vals.length;
    return { count: lignesFiltrees.length, moyenne: fmtVirgule(moy, 2) };
  }, [lignesFiltrees]);

  const exporterExcel = async () => {
    if (lignesFiltrees.length === 0) {
      showToast('Aucune donnée à exporter', 'error');
      return;
    }

    setExporting(true);
    try {
      const entetes = [
        'Mle',
        'Nom',
        'Dev1',
        'Dev2',
        'Dev3',
        'Int1',
        'Int2',
        'Int3',
        'Note CL',
        'Compo',
        'Note Final',
        'Note Semest.',
        'Rang',
      ];

      const lignesCsv = lignesFiltrees.map((r) =>
        [
          r.matricule,
          formaterNom(r.nom),
          r.devoir1 ?? '',
          r.devoir2 ?? '',
          r.devoir3 ?? '',
          r.interro1 ?? '',
          r.interro2 ?? '',
          r.interro3 ?? '',
          fmtVirgule(r.note_classe, 2),
          r.compo1 ?? '',
          fmtVirgule(r.note_finale, 2),
          fmtVirgule(r.note_semestre, 2),
          r.rang ?? '',
        ]
          .map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`)
          .join(';')
      );

      const csvContent = `\uFEFF${[entetes.join(';'), ...lignesCsv].join('\n')}`;
      const nomFichier = `notes_${classe || 'classe'}_${semestre.replace(/\s+/g, '_')}.csv`;
      const res = await enregistrerCsvAvecChoixEmplacement(csvContent, nomFichier);

      if (res.cancelled) {
        showToast('Exportation annulée', 'info');
      } else {
        showToast(
          res.pickerUsed
            ? 'Fichier CSV enregistré à l’emplacement choisi'
            : 'Export Excel (CSV) généré',
          'success'
        );
      }
    } catch {
      showToast('Erreur lors de l’exportation du fichier', 'error');
    } finally {
      setExporting(false);
    }
  };

  const importerExcel = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        showToast('Fichier vide ou invalide', 'error');
        return;
      }

      const sep = lines[0].includes(';') ? ';' : ',';
      const headers = lines[0]
        .split(sep)
        .map((h) => h.replace(/^"|"$/g, '').trim().toLowerCase());

      const idxMle = headers.findIndex((h) => ['mle', 'matricule'].includes(h));
      const idxDev1 = headers.findIndex((h) => ['dev1', 'devoir1'].includes(h));
      const idxDev2 = headers.findIndex((h) => ['dev2', 'devoir2'].includes(h));
      const idxDev3 = headers.findIndex((h) => ['dev3', 'devoir3'].includes(h));
      const idxInt1 = headers.findIndex((h) => ['int1', 'interro1'].includes(h));
      const idxInt2 = headers.findIndex((h) => ['int2', 'interro2'].includes(h));
      const idxInt3 = headers.findIndex((h) => ['int3', 'interro3'].includes(h));
      const idxCompo = headers.findIndex((h) => ['compo', 'compo1'].includes(h));

      if (idxMle === -1) {
        showToast('Colonne Mle / matricule introuvable dans le fichier', 'error');
        return;
      }

      const importMap = new Map();
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i]
          .split(sep)
          .map((c) => c.replace(/^"|"$/g, '').trim());
        const mle = cols[idxMle];
        if (!mle) continue;
        importMap.set(mle, {
          devoir1: idxDev1 >= 0 ? nettoyerSaisieVirgule(cols[idxDev1]) : undefined,
          devoir2: idxDev2 >= 0 ? nettoyerSaisieVirgule(cols[idxDev2]) : undefined,
          devoir3: idxDev3 >= 0 ? nettoyerSaisieVirgule(cols[idxDev3]) : undefined,
          interro1: idxInt1 >= 0 ? nettoyerSaisieVirgule(cols[idxInt1]) : undefined,
          interro2: idxInt2 >= 0 ? nettoyerSaisieVirgule(cols[idxInt2]) : undefined,
          interro3: idxInt3 >= 0 ? nettoyerSaisieVirgule(cols[idxInt3]) : undefined,
          compo1: idxCompo >= 0 ? nettoyerSaisieVirgule(cols[idxCompo]) : undefined,
        });
      }

      let majCount = 0;
      setLignes((prev) => {
        const next = prev.map((row) => {
          const patch = importMap.get(String(row.matricule).trim());
          if (!patch) return row;
          majCount += 1;
          return recalculerLigne({
            ...row,
            ...(patch.devoir1 !== undefined ? { devoir1: patch.devoir1 } : {}),
            ...(patch.devoir2 !== undefined ? { devoir2: patch.devoir2 } : {}),
            ...(patch.devoir3 !== undefined ? { devoir3: patch.devoir3 } : {}),
            ...(patch.interro1 !== undefined ? { interro1: patch.interro1 } : {}),
            ...(patch.interro2 !== undefined ? { interro2: patch.interro2 } : {}),
            ...(patch.interro3 !== undefined ? { interro3: patch.interro3 } : {}),
            ...(patch.compo1 !== undefined ? { compo1: patch.compo1 } : {}),
          });
        });
        return appliquerRangsEtTrier(next);
      });

      showToast(`${majCount} ligne(s) importée(s) et recalculée(s)`, 'success');
    } catch {
      showToast('Erreur lors de la lecture du fichier importé', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <Toast
        message={toast?.message}
        type={toast?.type}
        onClose={() => setToast(null)}
      />

      {loading && (
        <SpinnerChargementGrille
          libelle={
            classe
              ? `Chargement des notes (${classe})…`
              : 'Chargement de la grille des notes…'
          }
        />
      )}

      {saving && (
        <SpinnerProgressionNotes
          pourcentage={progressionEnregistrement}
          libelle={`Enregistrement des notes (${matiere})`}
        />
      )}

      {/* Filtres */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#17406b]">Saisie et suivi des notes</h2>
            <p className="text-xs text-slate-500">
              Tri par rang croissant (1er → Nème) · Enregistrement de coef, ordres (répartition) et rang_matiere
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              navigate(
                `/impression/bulletin-notes?${new URLSearchParams({
                  id_site: idSite,
                  annee: anneeScolaire,
                  semestre,
                  classe,
                  ...(lignesFiltrees[0]?.matricule
                    ? { matricule: lignesFiltrees[0].matricule }
                    : {}),
                }).toString()}`
              )
            }
            className="rounded-lg border border-[#17406b] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#17406b] hover:bg-slate-50"
          >
            Ouvrir l’impression du bulletin
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Site</label>
            <select
              value={idSite}
              onChange={(e) => setIdSite(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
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
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              {ANNEES_SCOLAIRES.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Semestre</label>
            <select
              value={semestre}
              onChange={(e) => setSemestre(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              {SEMESTRES.map((sem) => (
                <option key={sem} value={sem}>
                  {sem}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Classe</label>
            <select
              value={classe}
              onChange={(e) => setClasse(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="">— Classe —</option>
              {classes.map((c) => (
                <option key={c.classe} value={c.classe}>
                  {c.classe}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Matière</label>
            <select
              value={matiere}
              onChange={(e) => setMatiere(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="">— Toutes / Choisir —</option>
              {matieresClasse.map((m) => (
                <option key={`${m.classe}-${m.matiere}`} value={m.matiere}>
                  {m.matiere} (coef {m.coef ?? 1} · ordre {m.ordres ?? 1})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => chargerGrilleNotes(false)}
              disabled={loading}
              className="flex-1 rounded-lg bg-[#17406b] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1f5288] disabled:opacity-50"
            >
              {loading ? 'Chargement…' : 'Charger'}
            </button>
          </div>
        </div>
      </div>

      {/* Barre recherche + Import / Export / Supprimer note / Enregistrer */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <input
              type="text"
              value={rechercheNom}
              onChange={(e) => setRechercheNom(e.target.value)}
              placeholder="Rechercher par nom ou matricule…"
              className="w-60 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-[#17406b] focus:outline-none"
            />
            <span>
              Élèves : <strong>{statsGrille.count}</strong> · Moyenne semest. :{' '}
              <strong>{statsGrille.moyenne}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt"
              onChange={importerExcel}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Importer
            </button>
            <button
              type="button"
              onClick={exporterExcel}
              disabled={exporting || lignesFiltrees.length === 0}
              className="rounded-lg border border-[#17406b] bg-white px-3 py-1.5 text-xs font-semibold text-[#17406b] hover:bg-slate-50 disabled:opacity-40"
            >
              {exporting ? 'Export…' : 'Exporter Excel'}
            </button>
            <button
              type="button"
              onClick={supprimerNotes}
              disabled={deleting || !idSite || !anneeScolaire || !classe || !matiere}
              className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40"
            >
              {deleting ? 'Suppression…' : 'Supprimer note'}
            </button>
            <button
              type="button"
              onClick={enregistrerNotes}
              disabled={saving || lignes.length === 0}
              className="rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-40"
            >
              {saving ? 'Enregistrement…' : 'Enregistrer les notes'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-bold uppercase text-slate-700">
                <th className="px-2 py-2">Mle</th>
                <th className="px-2 py-2">Nom</th>
                <th className="px-1.5 py-2 text-center">Dev1</th>
                <th className="px-1.5 py-2 text-center">Dev2</th>
                <th className="px-1.5 py-2 text-center">Dev3</th>
                <th className="px-1.5 py-2 text-center">Int1</th>
                <th className="px-1.5 py-2 text-center">Int2</th>
                <th className="px-1.5 py-2 text-center">Int3</th>
                <th className="px-2 py-2 text-center">Note CL</th>
                <th className="px-1.5 py-2 text-center">Compo</th>
                <th className="px-2 py-2 text-center">Note Final</th>
                <th className="px-2 py-2 text-center">Note Semest.</th>
                <th className="px-2 py-2 text-center">Rang</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lignesFiltrees.length === 0 ? (
                <tr>
                  <td colSpan={13} className="px-3 py-6 text-center text-slate-500">
                    {loading
                      ? 'Chargement de la grille…'
                      : 'Sélectionnez les critères puis cliquez sur Charger.'}
                  </td>
                </tr>
              ) : (
                lignesFiltrees.map((row) => (
                  <tr key={row.matricule} className="hover:bg-slate-50">
                    <td className="px-2 py-1.5 font-mono">{row.matricule}</td>
                    <td className="px-2 py-1.5 font-medium text-slate-900">
                      {formaterNom(row.nom)}
                    </td>
                    <td className="px-1 py-1 text-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        maxLength={5}
                        value={row.devoir1}
                        onChange={(e) =>
                          modifierNoteChamp(row.matricule, 'devoir1', e.target.value)
                        }
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center"
                      />
                    </td>
                    <td className="px-1 py-1 text-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        maxLength={5}
                        value={row.devoir2}
                        onChange={(e) =>
                          modifierNoteChamp(row.matricule, 'devoir2', e.target.value)
                        }
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center"
                      />
                    </td>
                    <td className="px-1 py-1 text-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        maxLength={5}
                        value={row.devoir3}
                        onChange={(e) =>
                          modifierNoteChamp(row.matricule, 'devoir3', e.target.value)
                        }
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center"
                      />
                    </td>
                    <td className="px-1 py-1 text-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        maxLength={5}
                        value={row.interro1}
                        onChange={(e) =>
                          modifierNoteChamp(row.matricule, 'interro1', e.target.value)
                        }
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center"
                      />
                    </td>
                    <td className="px-1 py-1 text-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        maxLength={5}
                        value={row.interro2}
                        onChange={(e) =>
                          modifierNoteChamp(row.matricule, 'interro2', e.target.value)
                        }
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center"
                      />
                    </td>
                    <td className="px-1 py-1 text-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        maxLength={5}
                        value={row.interro3}
                        onChange={(e) =>
                          modifierNoteChamp(row.matricule, 'interro3', e.target.value)
                        }
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center"
                      />
                    </td>
                    <td
                      aria-readonly="true"
                      className="bg-slate-50 px-2 py-1.5 text-center font-semibold text-slate-700 select-none"
                    >
                      {fmtVirgule(row.note_classe, 2)}
                    </td>
                    <td className="px-1 py-1 text-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        maxLength={5}
                        value={row.compo1}
                        onChange={(e) =>
                          modifierNoteChamp(row.matricule, 'compo1', e.target.value)
                        }
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center"
                      />
                    </td>
                    <td
                      aria-readonly="true"
                      className="bg-slate-50 px-2 py-1.5 text-center font-semibold text-slate-700 select-none"
                    >
                      {fmtVirgule(row.note_finale, 2)}
                    </td>
                    <td
                      aria-readonly="true"
                      className="bg-slate-50 px-2 py-1.5 text-center font-bold text-[#17406b] select-none"
                    >
                      {fmtVirgule(row.note_semestre, 2)}
                    </td>
                    <td
                      aria-readonly="true"
                      className="bg-slate-50 px-2 py-1.5 text-center font-semibold text-emerald-800 select-none"
                    >
                      {row.rang}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}