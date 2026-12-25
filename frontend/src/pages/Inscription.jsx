import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { ANNEE_COURANTE } from '../utils/annees';
import Toast from '../components/Toast';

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

function getTodayDateInput() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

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

function formatDateInput(val) {
  if (!val) return '';
  const s = String(val);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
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
  const [toutesClasses, setToutesClasses] = useState([]); // filtre de la liste des inscrits
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fraisTrouve, setFraisTrouve] = useState(false);

  const [loadingMatricule, setLoadingMatricule] = useState(false);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [loadingFrais, setLoadingFrais] = useState(false);

  const [filtreClasse, setFiltreClasse] = useState('');
  const [filtreAnnee, setFiltreAnnee] = useState(ANNEE_ACTUELLE);
  const [rechercheNom, setRechercheNom] = useState('');
  const [eleves, setEleves] = useState([]);
  const [loadingEleves, setLoadingEleves] = useState(false);
  const [rechercheLancee, setRechercheLancee] = useState(false);

  const [editingEleve, setEditingEleve] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editClasses, setEditClasses] = useState([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const matriculeReqId = useRef(0);

  const fetchNextMatricule = async (niveau, signal, overrides = {}) => {
    const reqId = ++matriculeReqId.current;
    const anneeVal = overrides.annee_scolaire ?? form.annee_scolaire;
    const siteVal = overrides.id_site ?? form.id_site;

    setLoadingMatricule(true);
    setForm((f) => ({ ...f, matricule: '' }));

    try {
      const params = new URLSearchParams({ niveau });
      if (anneeVal) params.append('annee_scolaire', anneeVal);
      if (siteVal) params.append('id_site', String(siteVal));

      const r = await axios.get(
        `${API}/inscription/next-matricule?${params.toString()}`,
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
      .get(`${API}/inscription/classes`, auth)
      .then((r) => setToutesClasses(r.data))
      .catch(() => {});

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
  }, [form.niveau, form.annee_scolaire, form.id_site]);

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

  const elevesFiltres = useMemo(() => {
    const terme = rechercheNom
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();

    if (!terme) return eleves;

    return eleves.filter((e) => {
      const nomNorm = String(e.nom || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      const matNorm = String(e.matricule || '').toLowerCase();
      const classeNorm = String(e.classe || '').toLowerCase();
      return (
        nomNorm.includes(terme) ||
        matNorm.includes(terme) ||
        classeNorm.includes(terme)
      );
    });
  }, [eleves, rechercheNom]);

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
        next.matricule = '';
      }
      if (name === 'niveau') {
        next.classe = '';
        next.matricule = '';
      }
      if (name === 'id_site') {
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
      showToast(
        "Le matricule n'a pas encore été généré. Patientez ou vérifiez le niveau.",
        'error'
      );
      return;
    }
    setLoading(true);
    try {
      const payload = {
        ...form,
        date_naissance: String(form.date_naissance || '').trim() || getTodayDateInput(),
      };
      const res = await axios.post(`${API}/inscription`, payload, auth);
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
      const msg =
        err.response?.data?.message || "Erreur lors de l'inscription";
      showToast(msg, 'error');
      if (form.niveau && /exist|doublon|unique|duplicate/i.test(msg)) {
        await fetchNextMatricule(form.niveau);
      }
    } finally {
      setLoading(false);
    }
  };

  const ouvrirEditionEleve = async (eleve) => {
    setEditingEleve(eleve);
    setEditForm({
      nom: eleve.nom || '',
      genre: eleve.genre || 'M',
      date_naissance: formatDateInput(eleve.date_naissance),
      lieu_naissance: eleve.lieu_naissance || '',
      niveau: eleve.niveau || '',
      classe: eleve.classe || '',
      annee_scolaire: eleve.annee_scolaire || ANNEE_ACTUELLE,
      tel: eleve.tel || '',
      id_site: eleve.id_site || '',
      statut: eleve.statut || 'Inscrit',
    });

    if (eleve.niveau) {
      try {
        const r = await axios.get(
          `${API}/inscription/classes?niveau=${encodeURIComponent(eleve.niveau)}`,
          auth
        );
        setEditClasses(r.data);
      } catch {
        setEditClasses([]);
      }
    } else {
      setEditClasses([]);
    }
  };

  const onEditChange = async (e) => {
    const { name, value } = e.target;
    setEditForm((prev) => ({
      ...prev,
      [name]: value,
      ...(name === 'niveau' ? { classe: '' } : {}),
    }));

    if (name === 'niveau') {
      if (!value) {
        setEditClasses([]);
        return;
      }
      try {
        const r = await axios.get(
          `${API}/inscription/classes?niveau=${encodeURIComponent(value)}`,
          auth
        );
        setEditClasses(r.data);
      } catch {
        setEditClasses([]);
      }
    }
  };

  const sauvegarderEditionEleve = async (e) => {
    e.preventDefault();
    if (!editingEleve?.id || !editForm) return;

    setSavingEdit(true);
    try {
      const payload = {
        ...editForm,
        date_naissance: String(editForm.date_naissance || '').trim() || getTodayDateInput(),
      };
      await axios.put(`${API}/inscription/${editingEleve.id}`, payload, auth);
      showToast(`Élève ${editingEleve.matricule} mis à jour avec succès`, 'success');
      setEditingEleve(null);
      setEditForm(null);
      chargerEleves();
    } catch (err) {
      showToast(
        err.response?.data?.message || 'Erreur lors de la mise à jour',
        'error'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const supprimerEleve = async (eleve) => {
    if (!eleve?.id) return;
    const ok = window.confirm(
      `Supprimer définitivement l'élève « ${eleve.nom} » (${eleve.matricule}) ?`
    );
    if (!ok) return;

    setDeletingId(eleve.id);
    try {
      await axios.delete(`${API}/inscription/${eleve.id}`, auth);
      showToast(`Élève ${eleve.matricule} supprimé`, 'success');
      setEleves((prev) => prev.filter((item) => item.id !== eleve.id));
      if (form.niveau) {
        await fetchNextMatricule(form.niveau);
      }
    } catch (err) {
      showToast(
        err.response?.data?.message || 'Erreur lors de la suppression',
        'error'
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <Toast
        message={toast?.message}
        type={toast?.type}
        onClose={() => setToast(null)}
      />

      <h2 className="text-lg font-semibold text-marine">Nouvelle inscription</h2>

      <form
        onSubmit={onSubmit}
        className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-6 md:grid-cols-2"
      >
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Année scolaire *
          </label>
          <select
            name="annee_scolaire"
            value={form.annee_scolaire}
            onChange={onChange}
            required
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15"
          >
            {ANNEES_SCOLAIRES.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Niveau *
          </label>
          <select
            name="niveau"
            value={form.niveau}
            onChange={onChange}
            required
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15"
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
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Classe *
          </label>
          <select
            name="classe"
            value={form.classe}
            onChange={onChange}
            required
            disabled={!form.niveau || loadingClasses}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 disabled:bg-slate-100"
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
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Matricule
          </label>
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
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Nom complet *
          </label>
          <input
            name="nom"
            value={form.nom}
            onChange={onChange}
            required
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Genre *
          </label>
          <select
            name="genre"
            value={form.genre}
            onChange={onChange}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15"
          >
            <option value="M">M — Masculin</option>
            <option value="F">F — Féminin</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Date de naissance
          </label>
          <input
            type="date"
            name="date_naissance"
            value={form.date_naissance}
            onChange={onChange}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Lieu de naissance
          </label>
          <input
            name="lieu_naissance"
            value={form.lieu_naissance}
            onChange={onChange}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Téléphone
          </label>
          <input
            name="tel"
            value={form.tel}
            onChange={onChange}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Site *
          </label>
          <select
            name="id_site"
            value={form.id_site}
            onChange={onChange}
            required
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15"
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
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Frais de scolarité
          </label>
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
            <p
              className={`mt-1 text-xs ${
                fraisTrouve ? 'text-green-600' : 'text-orange-600'
              }`}
            >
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
            className="inline-flex items-center gap-2 rounded-lg bg-marine px-6 py-2 font-semibold text-white hover:bg-nuit disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading && <Spinner size={16} color="#ffffff" />}
            {loading ? 'Inscription...' : "Inscrire l'élève"}
          </button>
        </div>
      </form>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-marine">Élèves inscrits</h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filtreAnnee}
              onChange={(e) => setFiltreAnnee(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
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
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
            >
              <option value="">Toutes les classes</option>
              {[...new Set(toutesClasses.map((c) => c.classe))].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <div className="relative">
              <input
                type="text"
                value={rechercheNom}
                onChange={(e) => setRechercheNom(e.target.value)}
                placeholder="Chercher un nom…"
                className="w-48 rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 pr-7 text-sm focus:border-marine focus:outline-none"
              />
              {rechercheNom && (
                <button
                  type="button"
                  onClick={() => setRechercheNom('')}
                  title="Effacer la recherche"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-slate-700"
                >
                  ✕
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={chargerEleves}
              disabled={loadingEleves}
              className="inline-flex items-center gap-2 rounded-lg bg-marine px-3 py-2 text-sm font-semibold text-white hover:bg-nuit disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loadingEleves && <Spinner size={14} color="#ffffff" />}
              {loadingEleves ? 'Recherche...' : 'Rechercher'}
            </button>

            <button
              type="button"
              onClick={ouvrirImpression}
              className="inline-flex items-center gap-2 rounded-lg border border-marine bg-white px-3 py-2 text-sm font-semibold text-marine hover:bg-slate-50"
            >
              Imprimer la liste
            </button>
          </div>
        </div>

        {!rechercheLancee && !loadingEleves && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">
            Sélectionnez une année et/ou une classe puis cliquez sur{' '}
            <span className="font-semibold">Rechercher</span> pour afficher les élèves
            inscrits.
          </div>
        )}

        {loadingEleves && <SpinnerCentered label="Chargement des élèves…" />}

        {rechercheLancee && !loadingEleves && elevesFiltres.length === 0 && (
          <p className="text-sm text-slate-500">
            Aucun élève trouvé pour ces critères.
          </p>
        )}

        {rechercheLancee && !loadingEleves && elevesFiltres.length > 0 && (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">
                    Matricule
                  </th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">
                    Nom
                  </th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">
                    Genre
                  </th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">
                    Classe
                  </th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">
                    Niveau
                  </th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">
                    Année
                  </th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">
                    Site
                  </th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">
                    Date insc.
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-700">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {elevesFiltres.map((e) => (
                  <tr
                    key={e.id ?? `${e.matricule}-${e.id_site}-${e.annee_scolaire}`}
                    className="hover:bg-slate-50"
                  >
                    <td className="px-3 py-2 font-mono text-xs">{e.matricule}</td>
                    <td className="px-3 py-2">{e.nom}</td>
                    <td className="px-3 py-2">{e.genre}</td>
                    <td className="px-3 py-2">{e.classe}</td>
                    <td className="px-3 py-2">{e.niveau}</td>
                    <td className="px-3 py-2">{e.annee_scolaire}</td>
                    <td className="px-3 py-2">{e.id_site}</td>
                    <td className="px-3 py-2">{formatDateInput(e.date_inscrire)}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => ouvrirEditionEleve(e)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Éditer
                        </button>
                        <button
                          type="button"
                          onClick={() => supprimerEleve(e)}
                          disabled={deletingId === e.id}
                          className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                        >
                          {deletingId === e.id ? 'Suppression…' : 'Supprimer'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editingEleve && editForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-marine">
                Modifier l&apos;élève — {editingEleve.matricule}
              </h3>
              <button
                type="button"
                onClick={() => {
                  if (!savingEdit) {
                    setEditingEleve(null);
                    setEditForm(null);
                  }
                }}
                className="rounded-lg px-2 py-1 text-sm font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <form onSubmit={sauvegarderEditionEleve} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nom complet *
                  </label>
                  <input
                    name="nom"
                    value={editForm.nom}
                    onChange={onEditChange}
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Genre *
                  </label>
                  <select
                    name="genre"
                    value={editForm.genre}
                    onChange={onEditChange}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                  >
                    <option value="M">M — Masculin</option>
                    <option value="F">F — Féminin</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Date de naissance
                  </label>
                  <input
                    type="date"
                    name="date_naissance"
                    value={editForm.date_naissance}
                    onChange={onEditChange}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Lieu de naissance
                  </label>
                  <input
                    name="lieu_naissance"
                    value={editForm.lieu_naissance}
                    onChange={onEditChange}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Année scolaire *
                  </label>
                  <select
                    name="annee_scolaire"
                    value={editForm.annee_scolaire}
                    onChange={onEditChange}
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                  >
                    {ANNEES_SCOLAIRES.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Niveau *
                  </label>
                  <select
                    name="niveau"
                    value={editForm.niveau}
                    onChange={onEditChange}
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                  >
                    <option value="">— Choisir —</option>
                    {niveaux.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Classe *
                  </label>
                  <select
                    name="classe"
                    value={editForm.classe}
                    onChange={onEditChange}
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                  >
                    <option value="">— Choisir —</option>
                    {editClasses.map((c) => (
                      <option key={c.classe} value={c.classe}>
                        {c.classe}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Site
                  </label>
                  <select
                    name="id_site"
                    value={editForm.id_site}
                    onChange={onEditChange}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                  >
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nom} ({s.id})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Téléphone
                  </label>
                  <input
                    name="tel"
                    value={editForm.tel}
                    onChange={onEditChange}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Statut
                  </label>
                  <input
                    name="statut"
                    value={editForm.statut}
                    onChange={onEditChange}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    if (!savingEdit) {
                      setEditingEleve(null);
                      setEditForm(null);
                    }
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-lg bg-marine px-4 py-2 text-sm font-semibold text-white hover:bg-nuit disabled:opacity-50"
                >
                  {savingEdit ? 'Enregistrement…' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}