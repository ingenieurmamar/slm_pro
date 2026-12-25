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

function formaterDateImpression(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function normaliser(s = '') {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function fmtNote(v, dec = 2) {
  const n = toNum(v);
  if (n === null) return v === null || v === undefined || v === '' ? '—' : String(v);
  return n.toFixed(dec).replace('.', ',');
}

function formatRangGeneral(rang, total) {
  const r = Number(rang);
  if (!Number.isFinite(r) || r < 1 || r > 5) return '';
  const libelle = r === 1 ? '1er' : `${r}ème`;
  return `${libelle}${total ? ` / ${total}` : ''}`;
}

function formatRangMatiere(val) {
  if (val === null || val === undefined) return '—';
  const raw = String(val).trim();
  if (!raw || raw === '—') return '—';
  const numMatch = raw.match(/\d+/);
  if (!numMatch) return raw;
  const n = Number(numMatch[0]);
  if (!Number.isFinite(n) || n <= 0) return raw;
  return n === 1 ? '1er' : `${n}ème`;
}

function noteEffective(n) {
  const finale = toNum(n.note_finale);
  if (finale !== null) return finale;
  return toNum(n.note_semestre);
}

function appreciationAutomatiqueMatiere(noteVal, coef = 1) {
  const n = toNum(noteVal);
  if (n === null) return '';
  const c = Math.max(1, toNum(coef) ?? 1);
  const sur20 = n > 20 && c > 1 ? n / c : n;

  if (sur20 >= 16) return 'Excellent';
  if (sur20 >= 14) return 'Très bien';
  if (sur20 >= 12) return 'Bien';
  if (sur20 >= 10) return 'Assez bien';
  if (sur20 >= 8) return 'Passable';
  if (sur20 >= 5) return 'Insuffisant';
  return 'Très faible';
}

function obtenirCategorie(n) {
  return normaliser(n.categ ?? n.categorie ?? n.category ?? '');
}

function estTechnologie(n) {
  const cat = obtenirCategorie(n);
  return cat === 'technologie' || cat.startsWith('tech');
}

function estLitterature(n) {
  const cat = obtenirCategorie(n);
  return cat === 'litterature' || cat === 'littérature' || cat.startsWith('litt');
}

function appreciationChef(moyenne) {
  if (moyenne >= 16) return 'Excellent travail';
  if (moyenne >= 14) return 'Très bon travail';
  if (moyenne >= 12) return 'Bon travail';
  if (moyenne >= 10) return 'Assez bon travail';
  if (moyenne >= 9) return 'Passable, peut mieux faire';
  return 'Travail insuffisant';
}

function calculerBilanNotes(notes = []) {
  let sommeCoef = 0;
  let sommeNoteSemestre = 0;

  let coefTech = 0;
  let sommeTech = 0;

  let coefLit = 0;
  let sommeLit = 0;

  for (const n of notes) {
    const noteSem = noteEffective(n);
    if (noteSem === null) continue;

    const coef = toNum(n.coef) ?? 0;
    sommeNoteSemestre += noteSem;

    if (coef > 0) {
      sommeCoef += coef;
    }

    if (estTechnologie(n)) {
      sommeTech += noteSem;
      if (coef > 0) coefTech += coef;
    } else if (estLitterature(n)) {
      sommeLit += noteSem;
      if (coef > 0) coefLit += coef;
    }
  }

  const moyenneSemestre = sommeCoef > 0 ? sommeNoteSemestre / sommeCoef : 0;
  const moyenneTech = coefTech > 0 ? sommeTech / coefTech : null;
  const moyenneLit = coefLit > 0 ? sommeLit / coefLit : null;

  return {
    sommeCoef,
    sommeNoteSemestre,
    moyenneSemestre,
    moyenneTech,
    moyenneLit,
  };
}

export default function BulletinNotesPrint() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const paramClasse = searchParams.get('classe') || '';
  const paramAnnee =
    searchParams.get('annee_scolaire') || searchParams.get('annee') || ANNEE_ACTUELLE;
  const paramSite = searchParams.get('id_site') || '';
  const paramSemestre = searchParams.get('semestre') || '1er semestre';

  const token = localStorage.getItem('token');
  const auth = useMemo(
    () => ({ headers: { Authorization: `Bearer ${token}` } }),
    [token]
  );

  const [toast, setToast] = useState(null);
  const showToast = (message, type = 'info') => setToast({ message, type });

  const [classes, setClasses] = useState([]);
  const [sites, setSites] = useState([]);

  const [classe, setClasse] = useState(paramClasse);
  const [anneeScolaire, setAnneeScolaire] = useState(paramAnnee);
  const [idSite, setIdSite] = useState(paramSite);
  const [semestre, setSemestre] = useState(paramSemestre);

  const [bulletinsClasse, setBulletinsClasse] = useState([]);
  const [statsClasse, setStatsClasse] = useState({
    maxMoyenne: 0,
    minMoyenne: 0,
    moyenneClasse: 0,
  });
  const [loading, setLoading] = useState(false);
  const [dateImpression, setDateImpression] = useState(() => formaterDateImpression());

  const autoLoadedRef = useRef(false);

  useEffect(() => {
    axios
      .get(`${API}/inscription/classes`, auth)
      .then((r) => {
        const list = r.data || [];
        setClasses(list);
        setClasse(
          (prev) => prev || paramClasse || (list[0]?.classe ? String(list[0].classe) : '')
        );
      })
      .catch(() => {});

    axios
      .get(`${API}/inscription/sites`, auth)
      .then((r) => {
        const list = r.data || [];
        setSites(list);
        setIdSite((prev) => prev || paramSite || (list[0] ? String(list[0].id) : ''));
      })
      .catch(() => {});
    // eslint-disable-next-line
  }, []);

  const handleRetourNote = () => {
    const params = new URLSearchParams();
    if (idSite) params.set('id_site', String(idSite).trim());
    if (anneeScolaire) params.set('annee', String(anneeScolaire).trim());
    if (semestre) params.set('semestre', String(semestre).trim());
    if (classe) params.set('classe', String(classe).trim());
    const qs = params.toString();
    navigate(`/dashboard?page=notes${qs ? `&${qs}` : ''}`);
  };

  const chargerBulletinsClasse = async (
    classeVal,
    anneeVal,
    siteVal,
    semVal,
    silencieux = false
  ) => {
    if (!classeVal || !anneeVal || !siteVal || !semVal) {
      if (!silencieux) {
        showToast(
          'Les filtres classe, annee_scolaire, id_site et semestre sont obligatoires',
          'error'
        );
      }
      return;
    }

    setLoading(true);
    try {
      const params = new URLSearchParams({
        classe: String(classeVal).trim(),
        annee_scolaire: String(anneeVal).trim(),
        id_site: String(siteVal).trim(),
        semestre: String(semVal).trim(),
      });

      const res = await axios.get(
        `${API}/inscription/bulletins-classe?${params.toString()}`,
        auth
      );
      const liste = Array.isArray(res.data?.bulletins) ? res.data.bulletins : [];

      const enrichis = liste.map((item) => ({
        eleve: item.eleve || null,
        notes: Array.isArray(item.notes) ? item.notes : [],
        bilan: calculerBilanNotes(item.notes || []),
      }));

      const moyennesValides = enrichis
        .filter((e) => e.bilan.sommeCoef > 0)
        .map((e) => e.bilan.moyenneSemestre);

      const maxMoyenne = moyennesValides.length > 0 ? Math.max(...moyennesValides) : 0;
      const minMoyenne = moyennesValides.length > 0 ? Math.min(...moyennesValides) : 0;
      const moyenneClasse =
        moyennesValides.length > 0
          ? moyennesValides.reduce((acc, v) => acc + v, 0) / moyennesValides.length
          : 0;

      setStatsClasse({ maxMoyenne, minMoyenne, moyenneClasse });

      const triesParMoyenne = [...enrichis].sort(
        (a, b) => b.bilan.moyenneSemestre - a.bilan.moyenneSemestre
      );
      const rangParItem = new WeakMap();
      let rangCourant = 0;
      let derniereMoyenne = null;

      triesParMoyenne.forEach((item, idx) => {
        const moyArrondie = Number(item.bilan.moyenneSemestre.toFixed(4));
        if (derniereMoyenne === null || moyArrondie < derniereMoyenne) {
          rangCourant = idx + 1;
          derniereMoyenne = moyArrondie;
        }
        rangParItem.set(item, rangCourant);
      });

      const avecRangs = enrichis
        .map((item) => ({
          ...item,
          rang: rangParItem.get(item) ?? null,
          effectif: enrichis.length,
        }))
        .sort((a, b) => {
          if (b.bilan.moyenneSemestre !== a.bilan.moyenneSemestre) {
            return b.bilan.moyenneSemestre - a.bilan.moyenneSemestre;
          }
          return String(a.eleve?.nom || '').localeCompare(String(b.eleve?.nom || ''), 'fr');
        });

      setBulletinsClasse(avecRangs);
      setDateImpression(formaterDateImpression(new Date()));

      if (avecRangs.length === 0 && !silencieux) {
        showToast(
          `Aucun bulletin trouvé pour la classe ${classeVal} (${anneeVal}, ${semVal}, site ${siteVal})`,
          'error'
        );
      }
    } catch (err) {
      if (!silencieux) {
        const status = err?.response?.status;
        const msg = err?.response?.data?.message || err?.message;
        showToast(
          `Erreur lors du chargement des bulletins${status ? ` (${status})` : ''} : ${msg}`,
          'error'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (autoLoadedRef.current) return;
    if (classe && anneeScolaire && idSite && semestre) {
      autoLoadedRef.current = true;
      chargerBulletinsClasse(classe, anneeScolaire, idSite, semestre, true);
    }
    // eslint-disable-next-line
  }, [classe, anneeScolaire, idSite, semestre]);

  const handlePrint = () => {
    setDateImpression(formaterDateImpression(new Date()));
    window.print();
  };

  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} />

      {/* Barre de filtres et impression */}
      <div className="mx-auto mb-6 max-w-[210mm] rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:hidden">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleRetourNote}
            className="text-sm font-medium text-[#17406b] hover:underline"
          >
            ← Retour sur Note
          </button>

          <span className="text-xs text-slate-500">
            Filtres : classe · année scolaire · site · semestre ({bulletinsClasse.length} bulletin
            {bulletinsClasse.length > 1 ? 's' : ''})
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Classe</label>
            <select
              value={classe}
              onChange={(e) => setClasse(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="">— Choisir classe —</option>
              {classes.map((c, idx) => (
                <option key={`${c.classe}__${c.niveau || ''}__${idx}`} value={c.classe}>
                  {c.classe}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Année scolaire
            </label>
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
            <label className="mb-1 block text-xs font-semibold text-slate-700">Site</label>
            <select
              value={idSite}
              onChange={(e) => setIdSite(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="">— Choisir site —</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nom}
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
              <option value="1er semestre">1er semestre</option>
              <option value="2ème semestre">2ème semestre</option>
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() =>
                chargerBulletinsClasse(classe, anneeScolaire, idSite, semestre, false)
              }
              disabled={loading}
              className="flex-1 rounded-lg bg-[#17406b] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1f5288] disabled:opacity-50"
            >
              {loading ? 'Chargement…' : 'Charger'}
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={bulletinsClasse.length === 0}
              className="rounded-lg border border-[#17406b] bg-white px-3 py-1.5 text-sm font-semibold text-[#17406b] hover:bg-slate-50 disabled:opacity-40"
            >
              Imprimer
            </button>
          </div>
        </div>
      </div>

      {/* Feuilles A4 de la classe */}
      {bulletinsClasse.length === 0 ? (
        <div className="mx-auto max-w-[210mm] rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 print:hidden">
          {loading
            ? 'Chargement des bulletins de la classe…'
            : 'Renseignez la classe, l’année scolaire, le site et le semestre puis cliquez sur « Charger ».'}
        </div>
      ) : (
        <div className="space-y-6 print:space-y-0">
          {bulletinsClasse.map(({ eleve, notes, bilan, rang, effectif }, index) => {
            const estDernier = index === bulletinsClasse.length - 1;
            const moyAnnuelle =
              eleve?.moyenne_annuelle !== undefined &&
              eleve?.moyenne_annuelle !== null &&
              eleve?.moyenne_annuelle !== ''
                ? fmtNote(eleve.moyenne_annuelle)
                : '';
            const rangGeneralTxt = formatRangGeneral(rang, effectif);

            return (
              <div
                key={eleve?.matricule || index}
                className={`bulletin-page mx-auto bg-white text-black shadow-md print:m-0 print:h-auto print:min-h-0 print:w-full print:p-0 print:shadow-none ${
                  !estDernier ? 'print:page-break-after' : ''
                }`}
                style={{
                  width: '210mm',
                  padding: '5mm 6mm',
                  fontFamily: 'Calibri, Arial, sans-serif',
                }}
              >
                <EnteteImpression idSite={idSite} logoMaxHeight="76px" className="mb-1 pb-0" />

                <div className="mb-1.5 text-center">
                  <h1
                    className="inline-block font-bold uppercase underline"
                    style={{
                      fontSize: '15pt',
                      lineHeight: 1.15,
                      fontFamily: 'Calibri, Arial, sans-serif',
                    }}
                  >
                    BULLETIN DE NOTES
                  </h1>
                </div>

                {/* Encadré élève */}
                <section
                  className="mb-2 border border-black px-3 py-1.5"
                  style={{ fontSize: '10.5pt', lineHeight: 1.25, borderWidth: '0.75pt' }}
                >
                  <div className="grid grid-cols-12 gap-x-3 gap-y-1">
                    <div className="col-span-7 flex items-baseline">
                      <span className="w-[125px] shrink-0 whitespace-nowrap font-bold">
                        Matricule :
                      </span>
                      <span>{eleve?.matricule || ''}</span>
                    </div>
                    <div className="col-span-5 flex items-baseline">
                      <span className="w-[115px] shrink-0 whitespace-nowrap font-bold">
                        Année scolaire :
                      </span>
                      <span>{eleve?.annee_scolaire || anneeScolaire || ''}</span>
                    </div>

                    <div className="col-span-7 flex items-baseline">
                      <span className="w-[125px] shrink-0 whitespace-nowrap font-bold">
                        Nom &amp; Prénoms :
                      </span>
                      <span className="font-semibold">
                        {eleve?.nom ? formaterNom(eleve.nom) : ''}
                      </span>
                    </div>
                    <div className="col-span-5 flex items-baseline">
                      <span className="w-[115px] shrink-0 whitespace-nowrap font-bold">
                        Semestre :
                      </span>
                      <span>{semestre || ''}</span>
                    </div>

                    <div className="col-span-7 flex items-baseline">
                      <span className="w-[125px] shrink-0 whitespace-nowrap font-bold">
                        Né(e) le :
                      </span>
                      <span>
                        {dateNaissance(eleve?.date_naissance)}
                        {eleve?.lieu_naissance ? ` à ${eleve.lieu_naissance}` : ''}
                      </span>
                    </div>
                    <div className="col-span-5 flex items-baseline">
                      <span className="w-[115px] shrink-0 whitespace-nowrap font-bold">
                        Classe :
                      </span>
                      <span>
                        {eleve?.classe || classe || ''}
                        {eleve?.niveau ? ` (${eleve.niveau})` : ''}
                      </span>
                    </div>

                    <div className="col-span-7 flex items-baseline">
                      <span className="w-[125px] shrink-0 whitespace-nowrap font-bold">
                        Effectif :
                      </span>
                      <span>{effectif || ''}</span>
                    </div>
                    <div className="col-span-5 flex items-baseline">
                      {rangGeneralTxt ? (
                        <>
                          <span className="w-[115px] shrink-0 whitespace-nowrap font-bold">
                            Rang :
                          </span>
                          <span className="font-bold">{rangGeneralTxt}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </section>

                {/* Tableau des notes */}
                <table
                  className="w-full border-collapse"
                  style={{ borderCollapse: 'collapse', fontSize: '10.5pt', lineHeight: 1.25 }}
                >
                  <thead>
                    <tr className="font-bold">
                      <th
                        className="border border-black px-1.5 py-[5px] text-left"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        Matière
                      </th>
                      <th
                        className="border border-black px-1 py-[5px] text-center"
                        style={{ width: '44px', borderWidth: '0.5pt' }}
                      >
                        Coef
                      </th>
                      <th
                        className="border border-black px-1 py-[5px] text-center"
                        style={{ width: '72px', borderWidth: '0.5pt' }}
                      >
                        Note classe
                      </th>
                      <th
                        className="border border-black px-1 py-[5px] text-center"
                        style={{ width: '58px', borderWidth: '0.5pt' }}
                      >
                        Compo
                      </th>
                      <th
                        className="border border-black px-1 py-[5px] text-center"
                        style={{ width: '82px', borderWidth: '0.5pt' }}
                      >
                        Note semestre
                      </th>
                      <th
                        className="border border-black px-1 py-[5px] text-center"
                        style={{ width: '52px', borderWidth: '0.5pt' }}
                      >
                        Rang
                      </th>
                      <th
                        className="border border-black px-1 py-[5px] text-left"
                        style={{ width: '82px', borderWidth: '0.5pt' }}
                      >
                        Appréciation
                      </th>
                      <th
                        className="border border-black px-1.5 py-[5px] text-center"
                        style={{ width: '95px', borderWidth: '0.5pt' }}
                      >
                        Signature
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {notes.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="border border-black px-2 py-4 text-center text-slate-600"
                          style={{ borderWidth: '0.5pt' }}
                        >
                          Aucune note enregistrée pour cet élève sur ce semestre.
                        </td>
                      </tr>
                    ) : (
                      notes.map((row, idx) => {
                        const coef = toNum(row.coef) ?? 0;
                        const noteSem = noteEffective(row);
                        const appreciationManuelle = String(
                          row.appreciation || row.apprec || ''
                        ).trim();
                        const appreciationAffichee =
                          appreciationManuelle || appreciationAutomatiqueMatiere(noteSem, coef);

                        return (
                          <tr key={`${row.matiere}-${idx}`} style={{ height: '26px' }}>
                            <td
                              className="border border-black px-1.5 py-[5px] text-left"
                              style={{ borderWidth: '0.5pt' }}
                            >
                              {row.matiere}
                            </td>
                            <td
                              className="border border-black px-1 py-[5px] text-center"
                              style={{ borderWidth: '0.5pt' }}
                            >
                              {coef || '—'}
                            </td>
                            <td
                              className="border border-black px-1 py-[5px] text-center"
                              style={{ borderWidth: '0.5pt' }}
                            >
                              {fmtNote(row.note_classe)}
                            </td>
                            <td
                              className="border border-black px-1 py-[5px] text-center"
                              style={{ borderWidth: '0.5pt' }}
                            >
                              {fmtNote(row.compo_finale)}
                            </td>
                            <td
                              className="border border-black px-1 py-[5px] text-center font-semibold"
                              style={{ borderWidth: '0.5pt' }}
                            >
                              {fmtNote(noteSem)}
                            </td>
                            <td
                              className="border border-black px-1 py-[5px] text-center"
                              style={{ borderWidth: '0.5pt' }}
                            >
                              {formatRangMatiere(row.rang_matiere)}
                            </td>
                            <td
                              className="border border-black px-1 py-[5px] text-left"
                              style={{ borderWidth: '0.5pt', fontSize: '9.5pt' }}
                            >
                              {appreciationAffichee}
                            </td>
                            <td
                              className="border border-black px-1.5 py-[5px]"
                              style={{ borderWidth: '0.5pt' }}
                            />
                          </tr>
                        );
                      })
                    )}

                    {/* Ligne TOTAL */}
                    <tr className="font-semibold" style={{ height: '26px' }}>
                      <td
                        className="border border-black px-1.5 py-[5px] text-left"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        TOTAL :
                      </td>
                      <td
                        className="border border-black px-1 py-[5px] text-center font-bold"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        {bilan.sommeCoef}
                      </td>
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td
                        className="border border-black px-1 py-[5px] text-center font-bold"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        {fmtNote(bilan.sommeNoteSemestre)}
                      </td>
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                    </tr>

                    {/* Moyenne semestre */}
                    <tr style={{ height: '26px' }}>
                      <td
                        className="border border-black px-1.5 py-[5px] text-left"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        Moyenne semestre
                      </td>
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td
                        className="border border-black px-1 py-[5px] text-center font-bold"
                        style={{ borderWidth: '0.5pt', fontSize: '11pt' }}
                      >
                        {fmtNote(bilan.moyenneSemestre)}
                      </td>
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                    </tr>

                    {/* Moyenne annuelle */}
                    <tr style={{ height: '26px' }}>
                      <td
                        className="border border-black px-1.5 py-[5px] text-left"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        Moyenne annuelle
                      </td>
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td
                        className="border border-black px-1 py-[5px] text-center font-bold"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        {moyAnnuelle}
                      </td>
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                      <td className="border border-black" style={{ borderWidth: '0.5pt' }} />
                    </tr>
                  </tbody>
                </table>

                {/* Bloc synthèses moyennes (Technique / Littérature) + Décision */}
                <table
                  className="-mt-[0.5pt] w-full border-collapse"
                  style={{ borderCollapse: 'collapse', fontSize: '9.5pt', lineHeight: 1.25 }}
                >
                  <tbody>
                    <tr style={{ height: '24px' }}>
                      <td
                        className="border border-black px-1.5 py-[4px] text-left"
                        style={{ width: '25%', borderWidth: '0.5pt' }}
                      >
                        Moyenne Technique
                      </td>
                      <td
                        className="border border-black px-1 py-[4px] text-center font-semibold"
                        style={{ width: '25%', borderWidth: '0.5pt' }}
                      >
                        {bilan.moyenneTech !== null ? fmtNote(bilan.moyenneTech) : '—'}
                      </td>
                      <td
                        rowSpan={5}
                        className="border border-black px-2.5 py-1.5 align-top"
                        style={{ width: '50%', borderWidth: '0.75pt' }}
                      >
                        <div className="mb-1.5 text-center font-semibold underline">
                          Décision :
                        </div>
                        <div className="space-y-2" style={{ fontSize: '9.5pt' }}>
                          <div className="flex items-baseline gap-1.5">
                            <span className="whitespace-nowrap">Admis en classe de :</span>
                            <span className="flex-1 border-b border-black" />
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <span className="whitespace-nowrap">Redouble la classe de :</span>
                            <span className="flex-1 border-b border-black" />
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <span className="whitespace-nowrap">Exclusion prononcée pour :</span>
                            <span className="flex-1 border-b border-black" />
                          </div>
                        </div>
                      </td>
                    </tr>

                    <tr style={{ height: '24px' }}>
                      <td
                        className="border border-black px-1.5 py-[4px] text-left"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        Moyenne Littéraire
                      </td>
                      <td
                        className="border border-black px-1 py-[4px] text-center font-semibold"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        {bilan.moyenneLit !== null ? fmtNote(bilan.moyenneLit) : '—'}
                      </td>
                    </tr>

                    <tr style={{ height: '24px' }}>
                      <td
                        className="border border-black px-1.5 py-[4px] text-left"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        Plus grande moyenne
                      </td>
                      <td
                        className="border border-black px-1 py-[4px] text-center font-semibold"
                        style={{ borderWidth: '0.5pt', color: '#339900' }}
                      >
                        {fmtNote(statsClasse.maxMoyenne)}
                      </td>
                    </tr>

                    <tr style={{ height: '24px' }}>
                      <td
                        className="border border-black px-1.5 py-[4px] text-left"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        Plus petite moyenne
                      </td>
                      <td
                        className="border border-black px-1 py-[4px] text-center font-semibold"
                        style={{ borderWidth: '0.5pt', color: '#FF0000' }}
                      >
                        {fmtNote(statsClasse.minMoyenne)}
                      </td>
                    </tr>

                    <tr style={{ height: '24px' }}>
                      <td
                        className="border border-black px-1.5 py-[4px] text-left"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        Moyenne de la classe
                      </td>
                      <td
                        className="border border-black px-1 py-[4px] text-center font-semibold"
                        style={{ borderWidth: '0.5pt', color: '#1d4ed8' }}
                      >
                        {fmtNote(statsClasse.moyenneClasse)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Grille Conduite / Travail / Tableau d'honneur / Assiduité */}
                <table
                  className="-mt-[0.5pt] w-full border-collapse"
                  style={{ borderCollapse: 'collapse', fontSize: '9pt', lineHeight: 1.2 }}
                >
                  <thead>
                    <tr className="text-center font-semibold">
                      <th
                        colSpan={2}
                        className="border border-black py-[3px]"
                        style={{ width: '25%', borderWidth: '0.5pt' }}
                      >
                        Conduite
                      </th>
                      <th
                        colSpan={2}
                        className="border border-black py-[3px]"
                        style={{ width: '25%', borderWidth: '0.5pt' }}
                      >
                        Travail
                      </th>
                      <th
                        colSpan={2}
                        className="border border-black py-[3px]"
                        style={{ width: '25%', borderWidth: '0.5pt' }}
                      >
                        Tableau d&apos;honneur
                      </th>
                      <th
                        colSpan={2}
                        className="border border-black py-[3px]"
                        style={{ width: '25%', borderWidth: '0.5pt' }}
                      >
                        Assuidité/Retard
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    <tr>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        BIEN
                      </td>
                      <td
                        className="border border-black text-center"
                        style={{ width: '26px', borderWidth: '0.5pt' }}
                      >
                        ☐
                      </td>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        AVERTISSEMENT
                      </td>
                      <td
                        className="border border-black text-center"
                        style={{ width: '26px', borderWidth: '0.5pt' }}
                      >
                        ☐
                      </td>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        Inscrit (e)
                      </td>
                      <td
                        className="border border-black text-center"
                        style={{ width: '26px', borderWidth: '0.5pt' }}
                      >
                        ☐
                      </td>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ width: '12%', borderWidth: '0.5pt' }}
                      >
                        absence :
                      </td>
                      <td
                        className="border border-black px-1 py-[3px]"
                        style={{ width: '13%', borderWidth: '0.5pt' }}
                      />
                    </tr>

                    <tr>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        PASSABLE
                      </td>
                      <td
                        className="border border-black text-center"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        ☐
                      </td>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        BLAME
                      </td>
                      <td
                        className="border border-black text-center"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        ☐
                      </td>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        Félicitation
                      </td>
                      <td
                        className="border border-black text-center"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        ☐
                      </td>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        perturbe :
                      </td>
                      <td
                        className="border border-black px-1 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      />
                    </tr>

                    <tr>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        MAL
                      </td>
                      <td
                        className="border border-black text-center"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        ☐
                      </td>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        REMARQUE
                      </td>
                      <td
                        className="border border-black text-center"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        ☐
                      </td>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        Encouragement
                      </td>
                      <td
                        className="border border-black text-center"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        ☐
                      </td>
                      <td
                        colSpan={2}
                        className="border border-black px-1 py-[3px] text-center"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        Appréciation de l&apos;assuidité
                      </td>
                    </tr>

                    <tr>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        AVERTISSEMENT
                      </td>
                      <td
                        className="border border-black text-center"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        ☐
                      </td>
                      <td
                        colSpan={2}
                        rowSpan={2}
                        className="border border-black"
                        style={{ borderWidth: '0.5pt' }}
                      />
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        Non inscrit (e)
                      </td>
                      <td
                        className="border border-black text-center"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        ☐
                      </td>
                      <td
                        colSpan={2}
                        rowSpan={2}
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      />
                    </tr>

                    <tr>
                      <td
                        className="border border-black px-1.5 py-[3px]"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        BLAME
                      </td>
                      <td
                        className="border border-black text-center"
                        style={{ borderWidth: '0.5pt' }}
                      >
                        ☐
                      </td>
                      <td
                        colSpan={2}
                        className="border border-black"
                        style={{ borderWidth: '0.5pt' }}
                      />
                    </tr>
                  </tbody>
                </table>

                {/* Appréciation du Chef d'établissement & Visa des Parents */}
                <table
                  className="-mt-[0.5pt] w-full border-collapse"
                  style={{ borderCollapse: 'collapse', fontSize: '9.5pt', lineHeight: 1.25 }}
                >
                  <thead>
                    <tr className="text-center font-semibold">
                      <th
                        className="border border-black py-[3px]"
                        style={{ width: '50%', borderWidth: '0.5pt' }}
                      >
                        Appréciation du Chef d&apos;établissement
                      </th>
                      <th
                        className="border border-black py-[3px]"
                        style={{ width: '50%', borderWidth: '0.5pt' }}
                      >
                        Visa des Parents
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td
                        className="border border-black px-2 py-3 text-center font-semibold"
                        style={{
                          height: '52px',
                          borderWidth: '0.5pt',
                          color: '#FF0000',
                          fontSize: '11.5pt',
                        }}
                      >
                        {eleve?.appreciation_chef || appreciationChef(bilan.moyenneSemestre)}
                      </td>
                      <td
                        className="border border-black px-2 py-3"
                        style={{ height: '52px', borderWidth: '0.5pt' }}
                      />
                    </tr>
                  </tbody>
                </table>

                {/* Date d'impression */}
                <div className="mt-1.5 text-right text-slate-700" style={{ fontSize: '9pt' }}>
                  Imprimé à Agadez, le {dateImpression}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 5mm;
          }
          html, body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            height: auto !important;
          }
          .print\\:page-break-after {
            break-after: page;
            page-break-after: always;
          }
        }
      `}</style>
    </div>
  );
}