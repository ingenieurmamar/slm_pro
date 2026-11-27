import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Toast from '../components/Toast';

const API = '/api';

const CATEGORIES = ['Science', 'Technologie', 'Litterature', 'Autre'];

const FORM_VIDE = {
  classe: '',
  matiere: '',
  coef: '',
  ordres: '',
  categorie: 'Science',
};

function getAuthConfig() {
  const token = localStorage.getItem('token');
  return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
}

export default function RepartitionCrud() {
  const [toast, setToast] = useState(null);
  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type });
  }, []);

  const [classes, setClasses] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Filtres
  const [filtreClasse, setFiltreClasse] = useState('');
  const [filtreCategorie, setFiltreCategorie] = useState('');
  const [recherche, setRecherche] = useState('');

  // Formulaire création / édition
  const [form, setForm] = useState(FORM_VIDE);
  const [editingKey, setEditingKey] = useState(null); // { classe, matiere }

  useEffect(() => {
    let cancelled = false;
    axios
      .get(`${API}/inscription/classes`, getAuthConfig())
      .then((r) => {
        if (!cancelled && Array.isArray(r.data)) {
          setClasses(r.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const chargerRepartitions = useCallback(
    async (classeFiltre = filtreClasse, catFiltre = filtreCategorie) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (classeFiltre) params.set('classe', classeFiltre);
        if (catFiltre) params.set('categorie', catFiltre);

        const url = `${API}/repartition${params.toString() ? `?${params.toString()}` : ''}`;
        const res = await axios.get(url, getAuthConfig());
        setItems(Array.isArray(res.data) ? res.data : []);
      } catch {
        showToast('Erreur lors du chargement de la répartition', 'error');
      } finally {
        setLoading(false);
      }
    },
    [filtreClasse, filtreCategorie, showToast]
  );

  useEffect(() => {
    chargerRepartitions(filtreClasse, filtreCategorie);
  }, [filtreClasse, filtreCategorie, chargerRepartitions]);

  const itemsFiltres = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        String(it.classe || '').toLowerCase().includes(q) ||
        String(it.matiere || '').toLowerCase().includes(q) ||
        String(it.categorie || '').toLowerCase().includes(q)
    );
  }, [items, recherche]);

  const prochainOrdreApercu = useMemo(() => {
    const cible = form.classe.trim().toLowerCase();
    if (!cible) return 1;
    const maxOrdre = items
      .filter((it) => String(it.classe || '').trim().toLowerCase() === cible)
      .reduce((acc, cur) => Math.max(acc, Number(cur.ordres) || 0), 0);
    return maxOrdre + 1;
  }, [form.classe, items]);

  const reinitialiserForm = useCallback(() => {
    setForm((prev) => ({
      ...FORM_VIDE,
      classe: filtreClasse || prev.classe || '',
    }));
    setEditingKey(null);
  }, [filtreClasse]);

  const handleEdit = (row) => {
    setEditingKey({ classe: row.classe, matiere: row.matiere });
    setForm({
      classe: row.classe || '',
      matiere: row.matiere || '',
      coef: row.coef !== null && row.coef !== undefined ? String(row.coef) : '',
      ordres: row.ordres !== null && row.ordres !== undefined ? String(row.ordres) : '',
      categorie: CATEGORIES.includes(row.categorie) ? row.categorie : 'Autre',
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const classeClean = form.classe.trim();
    const matiereClean = form.matiere.trim();

    if (!classeClean || !matiereClean) {
      showToast('Veuillez renseigner la classe et la matière', 'error');
      return;
    }

    let coefVal = null;
    if (form.coef !== '') {
      const parsedCoef = Number(form.coef);
      if (!Number.isFinite(parsedCoef) || parsedCoef < 0) {
        showToast('Le coefficient doit être un nombre positif ou nul', 'error');
        return;
      }
      coefVal = parsedCoef;
    }

    let ordreVal;
    if (form.ordres !== '') {
      const parsedOrdre = Number(form.ordres);
      if (!Number.isInteger(parsedOrdre) || parsedOrdre < 1) {
        showToast("L'ordre doit être un entier supérieur ou égal à 1", 'error');
        return;
      }
      ordreVal = parsedOrdre;
    } else if (!editingKey) {
      ordreVal = prochainOrdreApercu;
    }

    setSaving(true);
    try {
      const payload = {
        classe: classeClean,
        matiere: matiereClean,
        coef: coefVal,
        categorie: form.categorie,
        ...(ordreVal !== undefined ? { ordres: ordreVal } : {}),
      };

      if (editingKey) {
        await axios.put(
          `${API}/repartition`,
          {
            ...payload,
            ancienne_classe: editingKey.classe,
            ancienne_matiere: editingKey.matiere,
          },
          getAuthConfig()
        );
        showToast('Répartition modifiée avec succès', 'success');
      } else {
        await axios.post(`${API}/repartition`, payload, getAuthConfig());
        showToast('Matière ajoutée à la répartition', 'success');
      }

      reinitialiserForm();
      await chargerRepartitions(filtreClasse, filtreCategorie);
    } catch (err) {
      const msg = err?.response?.data?.message || 'Erreur lors de l’enregistrement';
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row) => {
    const ok = window.confirm(
      `Supprimer la matière "${row.matiere}" de la classe "${row.classe}" ?`
    );
    if (!ok) return;

    try {
      await axios.delete(`${API}/repartition`, {
        ...getAuthConfig(),
        params: { classe: row.classe, matiere: row.matiere },
      });
      showToast('Répartition supprimée', 'success');
      if (
        editingKey &&
        String(editingKey.classe).trim().toLowerCase() === String(row.classe).trim().toLowerCase() &&
        String(editingKey.matiere).trim().toLowerCase() === String(row.matiere).trim().toLowerCase()
      ) {
        reinitialiserForm();
      }
      await chargerRepartitions(filtreClasse, filtreCategorie);
    } catch (err) {
      const msg = err?.response?.data?.message || 'Erreur lors de la suppression';
      showToast(msg, 'error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6">
      <Toast
        message={toast?.message}
        type={toast?.type}
        onClose={() => setToast(null)}
      />

      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Répartition des matières par classe
            </h1>
            <p className="text-sm text-slate-600">
              Gestion des coefficients, catégories et ordre d’enregistrement par classe
            </p>
          </div>
        </div>

        {/* Formulaire Création / Modification */}
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#17406b]">
              {editingKey ? 'Modifier une matière' : 'Ajouter une matière'}
            </h2>
            {editingKey && (
              <button
                type="button"
                onClick={reinitialiserForm}
                className="text-xs font-medium text-slate-600 hover:underline"
              >
                Annuler la modification
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Classe *
              </label>
              <input
                list="liste-classes-repartition"
                type="text"
                value={form.classe}
                onChange={(e) => setForm((p) => ({ ...p, classe: e.target.value }))}
                placeholder="Ex. 6ème A"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
              <datalist id="liste-classes-repartition">
                {classes.map((c, idx) => (
                  <option key={`${c.classe}-${idx}`} value={c.classe} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Matière *
              </label>
              <input
                type="text"
                value={form.matiere}
                onChange={(e) => setForm((p) => ({ ...p, matiere: e.target.value }))}
                placeholder="Ex. Mathématiques"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Coefficient
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={form.coef}
                onChange={(e) => setForm((p) => ({ ...p, coef: e.target.value }))}
                placeholder="Ex. 2"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Catégorie
              </label>
              <select
                value={form.categorie}
                onChange={(e) => setForm((p) => ({ ...p, categorie: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Ordre (auto : {editingKey ? form.ordres || '—' : prochainOrdreApercu})
              </label>
              <input
                type="number"
                min="1"
                value={form.ordres}
                onChange={(e) => setForm((p) => ({ ...p, ordres: e.target.value }))}
                placeholder={editingKey ? '' : `Auto (${prochainOrdreApercu})`}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={reinitialiserForm}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Vider
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#17406b] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1f5288] disabled:opacity-50"
            >
              {saving
                ? 'Enregistrement…'
                : editingKey
                  ? 'Mettre à jour'
                  : 'Enregistrer'}
            </button>
          </div>
        </form>

        {/* Filtres + Tableau */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Filtrer par classe
              </label>
              <select
                value={filtreClasse}
                onChange={(e) => setFiltreClasse(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Toutes les classes</option>
                {classes.map((c, idx) => (
                  <option key={`${c.classe}-${idx}`} value={c.classe}>
                    {c.classe}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Filtrer par catégorie
              </label>
              <select
                value={filtreCategorie}
                onChange={(e) => setFiltreCategorie(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Toutes les catégories</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Recherche rapide
              </label>
              <input
                type="text"
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                placeholder="Classe, matière, catégorie…"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-700">
                  <th className="px-3 py-2.5">Ordre</th>
                  <th className="px-3 py-2.5">Classe</th>
                  <th className="px-3 py-2.5">Matière</th>
                  <th className="px-3 py-2.5">Coefficient</th>
                  <th className="px-3 py-2.5">Catégorie</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                      Chargement…
                    </td>
                  </tr>
                ) : itemsFiltres.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                      Aucune répartition enregistrée.
                    </td>
                  </tr>
                ) : (
                  itemsFiltres.map((row, idx) => (
                    <tr
                      key={`${row.classe}__${row.matiere}__${idx}`}
                      className="hover:bg-slate-50"
                    >
                      <td className="px-3 py-2 font-semibold text-slate-700">
                        {row.ordres ?? '—'}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {row.classe}
                      </td>
                      <td className="px-3 py-2 text-slate-800">{row.matiere}</td>
                      <td className="px-3 py-2 text-slate-700">
                        {row.coef !== null && row.coef !== undefined ? row.coef : '—'}
                      </td>
                      <td className="px-3 py-2">
                        <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-800">
                          {row.categorie || 'Autre'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleEdit(row)}
                          className="mr-2 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Modifier
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(row)}
                          className="rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}