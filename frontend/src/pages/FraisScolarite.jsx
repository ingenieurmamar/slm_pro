import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { ANNEE_ACTUELLE, ANNEES } from '../utils/annees';
import Toast from '../components/Toast';

const API = '/api';
const BASE_URL = `${API}/scolarite`;
const NIVEAUX_URL = `${API}/inscription/niveaux`;

const ANNEES_SCOLAIRES = ANNEES;

const FORM_VIDE = {
  annee_scolaire: ANNEE_ACTUELLE,
  niveau: '',
  frais: '',
  users: '',
};

export default function FraisScolarite() {
  const token = localStorage.getItem('token');
  const auth = useMemo(
    () => ({ headers: { Authorization: `Bearer ${token}` } }),
    [token]
  );

  const currentUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('user');
      return raw ? JSON.parse(raw)?.username || '' : '';
    } catch {
      return '';
    }
  }, []);

  const [toast, setToast] = useState(null);
  const showToast = (message, type = 'info') => setToast({ message, type });

  const [annee, setAnnee] = useState(ANNEE_ACTUELLE);
  const [fraisList, setFraisList] = useState([]);
  const [niveauxDb, setNiveauxDb] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingKey, setDeletingKey] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modeEdition, setModeEdition] = useState(false);
  const [form, setForm] = useState(FORM_VIDE);

  const optionsAnnees = useMemo(() => {
    const set = new Set([
      ...ANNEES_SCOLAIRES,
      ...fraisList.map((r) => r.annee_scolaire).filter(Boolean),
      form.annee_scolaire,
      annee,
    ].filter(Boolean));
    return Array.from(set);
  }, [fraisList, form.annee_scolaire, annee]);

  const optionsNiveaux = useMemo(() => {
    const extraits = niveauxDb.map((item) =>
      typeof item === 'string' ? item : item?.niveau
    );
    const set = new Set(
      [...extraits, form.niveau].map((v) => String(v || '').trim()).filter(Boolean)
    );
    return Array.from(set);
  }, [niveauxDb, form.niveau]);

  const chargerNiveaux = async () => {
    try {
      const res = await axios.get(NIVEAUX_URL, auth);
      setNiveauxDb(Array.isArray(res.data) ? res.data : res.data?.niveaux || []);
    } catch (err) {
      const msg =
        err?.response?.data?.message || 'Erreur lors du chargement des niveaux.';
      showToast(msg, 'error');
    }
  };

  const chargerFrais = async (anneeFiltre = annee) => {
    setLoading(true);
    try {
      const res = await axios.get(
        `${BASE_URL}${anneeFiltre ? `?annee=${encodeURIComponent(anneeFiltre.trim())}` : ''}`,
        auth
      );
      setFraisList(Array.isArray(res.data) ? res.data : res.data?.scolarite || []);
    } catch (err) {
      const msg =
        err?.response?.data?.message || 'Erreur lors du chargement des frais de scolarité';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    chargerNiveaux();
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    chargerFrais(annee);
    // eslint-disable-next-line
  }, [annee]);

  const ouvrirAjout = () => {
    setModeEdition(false);
    setForm({
      annee_scolaire: annee || ANNEE_ACTUELLE,
      niveau: optionsNiveaux[0] || '',
      frais: '',
      users: currentUser,
    });
    setModalOpen(true);
  };

  const ouvrirModification = (row) => {
    setModeEdition(true);
    setForm({
      annee_scolaire: row.annee_scolaire || '',
      niveau: row.niveau || '',
      frais: row.frais ?? '',
      users: row.users || currentUser,
    });
    setModalOpen(true);
  };

  const fermerModal = () => {
    if (saving) return;
    setModalOpen(false);
    setForm(FORM_VIDE);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const anneeClean = form.annee_scolaire.trim();
    const niveauClean = form.niveau.trim();
    const fraisNum = Number(form.frais);
    const userClean = (form.users || currentUser).trim();

    if (!anneeClean || !niveauClean) {
      showToast("L'année scolaire et le niveau sont obligatoires.", 'error');
      return;
    }
    if (!Number.isFinite(fraisNum) || fraisNum < 0 || !Number.isInteger(fraisNum)) {
      showToast('Les frais doivent être un nombre entier positif ou nul.', 'error');
      return;
    }
    if (!userClean) {
      showToast("L'utilisateur (users) est obligatoire.", 'error');
      return;
    }

    setSaving(true);
    try {
      if (modeEdition) {
        await axios.put(
          `${BASE_URL}?${new URLSearchParams({ annee_scolaire: anneeClean, niveau: niveauClean })}`,
          { frais: fraisNum, users: userClean },
          auth
        );
        showToast('Frais de scolarité mis à jour.', 'success');
      } else {
        await axios.post(
          BASE_URL,
          {
            annee_scolaire: anneeClean,
            niveau: niveauClean,
            frais: fraisNum,
            users: userClean,
          },
          auth
        );
        showToast('Frais de scolarité ajoutés.', 'success');
      }

      setModalOpen(false);
      setForm(FORM_VIDE);
      await chargerFrais(annee);
    } catch (err) {
      const msg =
        err?.response?.data?.message || "Erreur lors de l'enregistrement.";
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSupprimer = async (row) => {
    const key = `${row.annee_scolaire}__${row.niveau}`;
    const ok = window.confirm(
      `Supprimer la scolarité pour « ${row.niveau} » (${row.annee_scolaire}) ?`
    );
    if (!ok) return;

    setDeletingKey(key);
    try {
      await axios.delete(
        `${BASE_URL}?${new URLSearchParams({ annee_scolaire: row.annee_scolaire, niveau: row.niveau })}`,
        auth
      );
      showToast('Scolarité supprimée.', 'success');
      setFraisList((prev) =>
        prev.filter(
          (item) =>
            !(item.annee_scolaire === row.annee_scolaire && item.niveau === row.niveau)
        )
      );
    } catch (err) {
      const msg =
        err?.response?.data?.message || 'Erreur lors de la suppression.';
      showToast(msg, 'error');
    } finally {
      setDeletingKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={annee}
            onChange={(e) => setAnnee(e.target.value)}
            aria-label="Filtrer par année scolaire"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm font-medium focus:border-marine focus:outline-none"
          >
            <option value="">Toutes les années</option>
            {optionsAnnees.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => chargerFrais(annee)}
            disabled={loading}
            className="rounded-lg bg-marine px-4 py-2 text-sm font-semibold text-white hover:bg-nuit"
          >
            {loading ? 'Chargement…' : 'Actualiser'}
          </button>
        </div>

        <button
          type="button"
          onClick={ouvrirAjout}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          + Ajouter un tarif
        </button>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-700">
              <th className="px-3 py-2">Année scolaire</th>
              <th className="px-3 py-2">Niveau</th>
              <th className="px-3 py-2 text-right">Montant frais</th>
              <th className="px-3 py-2">Utilisateur</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {fraisList.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                  Aucun tarif configuré pour cette année.
                </td>
              </tr>
            ) : (
              fraisList.map((row, i) => {
                const key = `${row.annee_scolaire}__${row.niveau}`;
                return (
                  <tr key={key || i} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono text-xs">{row.annee_scolaire}</td>
                    <td className="px-3 py-2 font-medium">{row.niveau}</td>
                    <td className="px-3 py-2 text-right font-semibold">
                      {Number(row.frais).toLocaleString('fr-FR')}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-slate-600">
                      {row.users || '—'}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => ouvrirModification(row)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Modifier
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSupprimer(row)}
                          disabled={deletingKey === key}
                          className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                        >
                          {deletingKey === key ? 'Suppression…' : 'Supprimer'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-marine">
                {modeEdition ? 'Modifier les frais' : 'Ajouter des frais de scolarité'}
              </h2>
              <button
                type="button"
                onClick={fermerModal}
                className="rounded-lg px-2 py-1 text-sm font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Année scolaire *
                </label>
                <select
                  name="annee_scolaire"
                  value={form.annee_scolaire}
                  onChange={handleChange}
                  disabled={modeEdition}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm font-mono disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {optionsAnnees.map((a) => (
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
                  value={form.niveau}
                  onChange={handleChange}
                  disabled={modeEdition}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm disabled:bg-slate-100 disabled:text-slate-500"
                >
                  <option value="">-- Sélectionner un niveau --</option>
                  {optionsNiveaux.map((niv) => (
                    <option key={niv} value={niv}>
                      {niv}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Montant frais *
                </label>
                <input
                  type="number"
                  name="frais"
                  min="0"
                  step="1"
                  value={form.frais}
                  onChange={handleChange}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Utilisateur (users) *
                </label>
                <input
                  type="text"
                  name="users"
                  value={form.users}
                  onChange={handleChange}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={fermerModal}
                  disabled={saving}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-marine px-4 py-2 text-sm font-semibold text-white hover:bg-nuit disabled:opacity-50"
                >
                  {saving
                    ? 'Enregistrement…'
                    : modeEdition
                    ? 'Enregistrer'
                    : 'Créer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}