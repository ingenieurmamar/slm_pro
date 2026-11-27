import { useEffect, useRef, useState } from 'react';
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

function Spinner({ size = 16, color = '#17406b', className = '' }) {
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-solid border-r-transparent align-[-0.125em] motion-reduce:animate-[spin_1.5s_linear_infinite] ${className}`}
      style={{
        width: size,
        height: size,
        color,
        borderColor: `${color} transparent ${color} ${color}`,
      }}
      role="status"
      aria-label="Chargement"
    />
  );
}

function SpinnerCentered({ label = 'Chargement…' }) {
  return (
    <div className="flex items-center justify-center gap-3 py-8 text-sm text-slate-500">
      <Spinner size={22} />
      <span>{label}</span>
    </div>
  );
}

export default function Inscription() {
  const navigate = useNavigate();
  const token = localStorage.getItem('token');
  const auth = { headers: { Authorization: `Bearer ${token}` } };

  const [toast, setToast] = useState(null);
  const showToast = (message, type = 'info') => setToast({ message, type });

  const [form, setForm] = useState({
    matricule: '',
    nom: '',
    genre: 'M',
    date_naissance: '',
    lieu_naissance: '',
    niveau: '',
    classe: '',
    annee_scolaire: ANNEE_ACTUELLE,
    tel: '',
    id_site: '',
    frais: '',
  });

  const [niveaux, setNiveaux] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fraisTrouve, setFraisTrouve] = useState(false);

  const [loadingMatricule, setLoadingMatricule] = useState(false);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [loadingFrais, setLoadingFrais] = useState(false);

  const [filtreClasse, setFiltreClasse] = useState('');
  const [filtreAnnee, setFiltreAnnee] = useState(ANNEE_ACTUELLE);
  const [eleves, setEleves] = useState([]);
  const [loadingEleves, setLoadingEleves] = useState(false);
  const [rechercheLancee, setRechercheLancee] = useState(false);

  const matriculeReqId = useRef(0);

  const fetchNextMatricule = async (niveau, signal) => {
    const reqId = ++matriculeReqId.current;
    setLoadingMatricule(true);
    setForm((f) => ({ ...f, matricule: '' }));

    try {
      const r = await axios.get(
        `${API}/inscription/next-matricule?niveau=${encodeURIComponent(niveau)}`,
        { ...auth, signal }
      );
      if (signal?.aborted || reqId !== matriculeReqId.current) return;
      const m = r.data?.matricule ?? '';
      if (!m) {
        showToast('Aucun matricule disponible pour ce niveau', 'error');
      }
      setForm((f) => ({ ...f, matricule: m }));
    } catch (err) {
      if (axios.isCancel(err) || signal?.aborted || reqId !== matriculeReqId.current) return;
      showToast(
        err.response?.data?.message ||
          'Impossible de générer le matricule. Vérifiez la configuration côté serveur.',
        'error'
      );
      setForm((f) => ({ ...f, matricule: '' }));
    } finally {
      if (!signal?.aborted && reqId === matriculeReqId.current) {
        setLoadingMatricule(false);
      }
    }
  };

  useEffect(() => {
    axios
      .get(`${API}/inscription/niveaux`, auth)
      .then((r) => setNiveaux(r.data))
      .catch(() => showToast('Impossible de charger les niveaux', 'error'));

    axios
      .get(`${API}/inscription/sites`, auth)
      .then((r) => {
        setSites(r.data);
        if (r.data.length) {
          setForm((f) => (f.id_site ? f : { ...f, id_site: r.data[0].id }));
        }
      })
      .catch(() => showToast('Impossible de charger les sites', 'error'));
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    if (!form.niveau) {
      setClasses([]);
      setFraisTrouve(false);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    setLoadingClasses(true);
    axios
      .get(`${API}/inscription/classes?niveau=${encodeURIComponent(form.niveau)}`, {
        ...auth,
        signal,
      })
      .then((r) => setClasses(r.data))
      .catch((err) => {
        if (axios.isCancel(err)) return;
        setClasses([]);
        showToast('Impossible de charger les classes', 'error');
      })
      .finally(() => {
        if (!signal.aborted) setLoadingClasses(false);
      });

    setLoadingFrais(true);
    axios
      .get(
        `${API}/inscription/frais?annee=${encodeURIComponent(form.annee_scolaire)}&niveau=${encodeURIComponent(form.niveau)}`,
        { ...auth, signal }
      )
      .then((r) => {
        const montant = Number(r.data.frais) || 0;
        setFraisTrouve(montant > 0);
        setForm((f) => ({ ...f, frais: montant }));
      })
      .catch((err) => {
        if (axios.isCancel(err)) return;
        setFraisTrouve(false);
        setForm((f) => ({ ...f, frais: 0 }));
      })
      .finally(() => {
        if (!signal.aborted) setLoadingFrais(false);
      });

    return () => controller.abort();
    // eslint-disable-next-line
  }, [form.niveau, form.annee_scolaire]);

  useEffect(() => {
    if (!form.niveau) {
      matriculeReqId.current += 1;
      setLoadingMatricule(false);
      setForm((f) => ({ ...f, matricule: '' }));
      return;
    }

    const controller = new AbortController();
    fetchNextMatricule(form.niveau, controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line
  }, [form.niveau]);

  const chargerEleves = () => {
    setLoadingEleves(true);
    setRechercheLancee(true);
    const params = new URLSearchParams();
    if (filtreClasse) params.append('classe', filtreClasse);
    if (filtreAnnee) params.append('annee', filtreAnnee);

    axios
      .get(`${API}/inscription/eleves?${params.toString()}`, auth)
      .then((r) => setEleves(r.data))
      .catch(() => showToast('Impossible de charger les élèves', 'error'))
      .finally(() => setLoadingEleves(false));
  };

  const ouvrirImpression = () => {
    const params = new URLSearchParams();
    if (filtreAnnee) params.set('annee', filtreAnnee);
    if (filtreClasse) params.set('classe', filtreClasse);
    if (form.id_site) params.set('id_site', String(form.id_site));

    navigate(`/impression/liste-nominative?${params.toString()}`);
  };

  const onChange = (e) => {
    const { name, value } = e.target;

    setForm((f) => {
      const next = { ...f, [name]: value };
      if (name === 'annee_scolaire') {
        next.classe = '';
        next.frais = '';
      }
      if (name === 'niveau') {
        next.classe = '';
        next.matricule = '';
      }
      return next;
    });

    if (name === 'annee_scolaire') {
      setFiltreAnnee(value);
      setFiltreClasse('');
    }
    if (name === 'classe') {
      setFiltreClasse(value);
    }
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!form.matricule) {
      showToast("Le matricule n'a pas encore été généré. Patientez ou vérifiez le niveau.", 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await axios.post(`${API}/inscription`, form, auth);
      showToast(`Élève ${res.data.matricule} inscrit avec succès`, 'success');

      setForm((f) => ({
        ...f,
        nom: '',
        date_naissance: '',
        lieu_naissance: '',
        tel: '',
        classe: '',
        matricule: '',
      }));

      await fetchNextMatricule(form.niveau);

      if (rechercheLancee) chargerEleves();
    } catch (err) {
      showToast(err.response?.data?.message || "Erreur lors de l'inscription", 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} />

      <h2 className="text-lg font-semibold text-[#17406b]">Nouvelle inscription</h2>

      <form
        onSubmit={onSubmit}
        className="grid gap-4 rounded-xl border border-slate-200 bg-white p-6 md:grid-cols-2"
      >
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Année scolaire *</label>
          <select
            name="annee_scolaire"
            value={form.annee_scolaire}
            onChange={onChange}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          >
            {ANNEES_SCOLAIRES.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Niveau *</label>
          <select
            name="niveau"
            value={form.niveau}
            onChange={onChange}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          >
            <option value="">— Choisir un niveau —</option>
            {niveaux.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Classe *</label>
          <select
            name="classe"
            value={form.classe}
            onChange={onChange}
            required
            disabled={!form.niveau || loadingClasses}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 disabled:bg-slate-100"
          >
            <option value="">
              {!form.niveau
                ? "Sélectionnez d'abord un niveau"
                : loadingClasses
                  ? 'Chargement des classes…'
                  : '— Choisir une classe —'}
            </option>
            {classes.map((c) => (
              <option key={c.classe} value={c.classe}>
                {c.classe}
              </option>
            ))}
          </select>
          {loadingClasses && (
            <p className="mt-1 flex items-center gap-2 text-xs text-slate-500">
              <Spinner size={12} /> Chargement des classes…
            </p>
          )}
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Matricule</label>
          <div className="relative">
            <input
              name="matricule"
              value={loadingMatricule ? '' : form.matricule}
              readOnly
              placeholder={loadingMatricule ? 'Génération…' : ''}
              className="w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 pr-10"
            />
            {loadingMatricule && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2">
                <Spinner size={16} />
              </span>
            )}
          </div>
          {loadingMatricule && (
            <p className="mt-1 flex items-center gap-2 text-xs text-slate-500">
              <Spinner size={12} /> Génération du matricule…
            </p>
          )}
          {!loadingMatricule && !form.matricule && form.niveau && (
            <p className="mt-1 text-xs text-red-600">
              Aucun matricule généré — vérifiez que le serveur fonctionne pour ce niveau.
            </p>
          )}
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Nom complet *</label>
          <input
            name="nom"
            value={form.nom}
            onChange={onChange}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Genre *</label>
          <select
            name="genre"
            value={form.genre}
            onChange={onChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          >
            <option value="M">M — Masculin</option>
            <option value="F">F — Féminin</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Date de naissance *</label>
          <input
            type="date"
            name="date_naissance"
            value={form.date_naissance}
            onChange={onChange}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Lieu de naissance</label>
          <input
            name="lieu_naissance"
            value={form.lieu_naissance}
            onChange={onChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Téléphone</label>
          <input
            name="tel"
            value={form.tel}
            onChange={onChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Site *</label>
          <select
            name="id_site"
            value={form.id_site}
            onChange={onChange}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          >
            <option value="">— Choisir —</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nom} ({s.id})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Frais de scolarité</label>
          <div className="relative">
            <input
              type="number"
              value={loadingFrais ? '' : form.frais}
              readOnly
              placeholder={loadingFrais ? 'Chargement…' : ''}
              className="w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 pr-10"
            />
            {loadingFrais && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2">
                <Spinner size={16} />
              </span>
            )}
          </div>
          {!loadingFrais && (
            <p className={`mt-1 text-xs ${fraisTrouve ? 'text-green-600' : 'text-orange-600'}`}>
              {fraisTrouve
                ? `Montant issu de la table scolarité (${form.annee_scolaire} / ${form.niveau})`
                : `Aucun frais configuré pour ${form.annee_scolaire} / ${form.niveau || '—'}`}
            </p>
          )}
          {loadingFrais && (
            <p className="mt-1 flex items-center gap-2 text-xs text-slate-500">
              <Spinner size={12} /> Recherche du montant…
            </p>
          )}
        </div>

        <div className="md:col-span-2 flex justify-end">
          <button
            type="submit"
            disabled={
              loading ||
              !form.niveau ||
              !form.classe ||
              !form.id_site ||
              !form.matricule ||
              loadingMatricule ||
              loadingClasses
            }
            className="inline-flex items-center gap-2 rounded-lg bg-[#17406b] px-6 py-2 font-semibold text-white hover:bg-[#1f5288] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading && <Spinner size={16} color="#ffffff" />}
            {loading ? 'Inscription...' : "Inscrire l'élève"}
          </button>
        </div>
      </form>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-[#17406b]">Élèves inscrits</h3>
          <div className="flex flex-wrap gap-2">
            <select
              value={filtreAnnee}
              onChange={(e) => setFiltreAnnee(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Toutes les années</option>
              {ANNEES_SCOLAIRES.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>

            <select
              value={filtreClasse}
              onChange={(e) => setFiltreClasse(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Toutes les classes</option>
              {classes.map((c) => (
                <option key={c.classe} value={c.classe}>
                  {c.classe}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={chargerEleves}
              disabled={loadingEleves}
              className="inline-flex items-center gap-2 rounded-lg bg-[#17406b] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1f5288] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loadingEleves && <Spinner size={14} color="#ffffff" />}
              {loadingEleves ? 'Recherche...' : 'Rechercher'}
            </button>

            <button
              type="button"
              onClick={ouvrirImpression}
              className="inline-flex items-center gap-2 rounded-lg border border-[#17406b] bg-white px-3 py-2 text-sm font-semibold text-[#17406b] hover:bg-slate-50"
            >
              Imprimer la liste
            </button>
          </div>
        </div>

        {!rechercheLancee && !loadingEleves && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">
            Sélectionnez une année et/ou une classe puis cliquez sur{' '}
            <span className="font-semibold">Rechercher</span> pour afficher les élèves inscrits.
          </div>
        )}

        {loadingEleves && <SpinnerCentered label="Chargement des élèves…" />}

        {rechercheLancee && !loadingEleves && eleves.length === 0 && (
          <p className="text-sm text-slate-500">Aucun élève trouvé pour ces critères.</p>
        )}

        {rechercheLancee && !loadingEleves && eleves.length > 0 && (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Matricule</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Nom</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Genre</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Classe</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Niveau</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Année</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Site</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Date insc.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {eleves.map((e) => (
                  <tr key={`${e.matricule}-${e.id_site}-${e.annee_scolaire}`} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono text-xs">{e.matricule}</td>
                    <td className="px-3 py-2">{e.nom}</td>
                    <td className="px-3 py-2">{e.genre}</td>
                    <td className="px-3 py-2">{e.classe}</td>
                    <td className="px-3 py-2">{e.niveau}</td>
                    <td className="px-3 py-2">{e.annee_scolaire}</td>
                    <td className="px-3 py-2">{e.id_site}</td>
                    <td className="px-3 py-2">{e.date_inscrire}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}