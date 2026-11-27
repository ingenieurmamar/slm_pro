import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Toast from '../components/Toast';

const API = '/api';
const BASE_URL = `${API}/utilisateurs`;

const DOMAINES_DROITS = [
  { key: 'inscription', label: 'Inscription' },
  { key: 'reinscription', label: 'Reinscription' },
  { key: 'versement', label: 'Versement' },
  { key: 'note', label: 'Note' },
  { key: 'enseignant', label: 'Enseignant' },
  { key: 'matiere', label: 'Matiere' },
  { key: 'emploi', label: 'Emploi' },
  { key: 'retirement', label: 'Retirement' },
  { key: 'transfert', label: 'Transfert' },
  { key: 'absence', label: 'absence' },
  { key: 'signature', label: 'Signature' },
  { key: 'comptabilite', label: 'Comptabilite' },
  { key: 'liste', label: 'Liste' },
  { key: 'certificat', label: 'Certificat' },
  { key: 'bulletin', label: 'Bulletin' },
];

const FORM_VIDE = {
  username: '',
  password: '',
  nom: '',
  fonction: '',
  type: '',
  service: '',
  statut: 'Actif',
  tel: '',
  horaire: '',
};

function Spinner({ label = 'Chargement…' }) {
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

function estAdministrateur(u) {
  const texte = `${u?.type ?? ''} ${u?.fonction ?? ''} ${u?.role ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return texte.includes('admin');
}

function droitsVidesRefuses() {
  return DOMAINES_DROITS.reduce((acc, d) => {
    acc[d.key] = -1;
    return acc;
  }, {});
}

export default function Utilisateurs() {
  const [toast, setToast] = useState(null);
  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type });
  }, []);

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingUsername, setDeletingUsername] = useState(null);
  const [search, setSearch] = useState('');

  // Modale Création / Modification utilisateur
  const [modalOpen, setModalOpen] = useState(false);
  const [modeEdition, setModeEdition] = useState(false);
  const [form, setForm] = useState(FORM_VIDE);
  const [showPassword, setShowPassword] = useState(false);

  // Modale CRUD Droits d'accès (uniquement non-administrateurs)
  const [droitsModalOpen, setDroitsModalOpen] = useState(false);
  const [selectedUsername, setSelectedUsername] = useState('');
  const [droitsForm, setDroitsForm] = useState(droitsVidesRefuses);
  const [loadingDroits, setLoadingDroits] = useState(false);
  const [savingDroits, setSavingDroits] = useState(false);

  const chargerUtilisateurs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(BASE_URL, getAuthConfig());
      setUsers(Array.isArray(res.data) ? res.data : res.data?.users || []);
    } catch (err) {
      const msg =
        err?.response?.data?.message || 'Erreur lors du chargement des utilisateurs';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    chargerUtilisateurs();
  }, [chargerUtilisateurs]);

  const utilisateursNonAdmin = useMemo(
    () => users.filter((u) => !estAdministrateur(u) && u.username),
    [users]
  );

  const chargerDroitsUtilisateur = useCallback(
    async (username) => {
      if (!username) return;
      setLoadingDroits(true);
      const base = droitsVidesRefuses();
      try {
        const res = await axios.get(
          `${BASE_URL}/${encodeURIComponent(username)}/droits`,
          getAuthConfig()
        );
        const liste = Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.droits)
          ? res.data.droits
          : [];

        for (const item of liste) {
          const dom = String(item?.domaine || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim()
            .toLowerCase();
          if (dom in base) {
            base[dom] = Number(item?.autorise) === 0 ? 0 : -1;
          }
        }
        setDroitsForm(base);
      } catch (err) {
        setDroitsForm(base);
        const msg =
          err?.response?.data?.message ||
          "Erreur lors du chargement des droits de l'utilisateur";
        showToast(msg, 'error');
      } finally {
        setLoadingDroits(false);
      }
    },
    [showToast]
  );

  const ouvrirGestionDroits = (userCible = null) => {
    const liste = utilisateursNonAdmin;
    const choisi =
      userCible && !estAdministrateur(userCible)
        ? userCible.username
        : liste[0]?.username || '';

    setSelectedUsername(choisi);
    setDroitsModalOpen(true);

    if (choisi) {
      chargerDroitsUtilisateur(choisi);
    } else {
      setDroitsForm(droitsVidesRefuses());
    }
  };

  const handleChangerUtilisateurDroits = (username) => {
    setSelectedUsername(username);
    if (username) {
      chargerDroitsUtilisateur(username);
    } else {
      setDroitsForm(droitsVidesRefuses());
    }
  };

  const handleToggleDomaine = (domaineKey, autoriseVal) => {
    setDroitsForm((prev) => ({
      ...prev,
      [domaineKey]: autoriseVal === 0 ? 0 : -1,
    }));
  };

  const toutAccorderOuRefuser = (val) => {
    const next = {};
    for (const d of DOMAINES_DROITS) {
      next[d.key] = val === 0 ? 0 : -1;
    }
    setDroitsForm(next);
  };

  const handleEnregistrerDroits = async (e) => {
    e.preventDefault();
    if (!selectedUsername || savingDroits) return;

    setSavingDroits(true);
    try {
      const payloadDroits = DOMAINES_DROITS.map((d) => ({
        domaine: d.label,
        users: selectedUsername,
        autorise: droitsForm[d.key] === 0 ? 0 : -1,
      }));

      await axios.put(
        `${BASE_URL}/${encodeURIComponent(selectedUsername)}/droits`,
        { droits: payloadDroits },
        getAuthConfig()
      );
      showToast(
        `Droits enregistrés pour « ${selectedUsername} » (0 = accordé, -1 = refusé).`,
        'success'
      );
      setDroitsModalOpen(false);
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        "Erreur lors de l'enregistrement des droits d'accès.";
      showToast(msg, 'error');
    } finally {
      setSavingDroits(false);
    }
  };

  const ouvrirAjout = () => {
    setModeEdition(false);
    setForm(FORM_VIDE);
    setShowPassword(false);
    setModalOpen(true);
  };

  const ouvrirModification = (user) => {
    setModeEdition(true);
    setForm({
      username: user.username || '',
      password: '',
      nom: user.nom || '',
      fonction: user.fonction || '',
      type: user.type || '',
      service: user.service || '',
      statut: user.statut || 'Actif',
      tel: user.tel || '',
      horaire: user.horaire || '',
    });
    setShowPassword(false);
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

    const usernameClean = form.username.trim();
    const nomClean = form.nom.trim();

    if (!usernameClean || !nomClean) {
      showToast("L'identifiant et le nom sont obligatoires.", 'error');
      return;
    }

    if (!modeEdition && !form.password) {
      showToast('Le mot de passe est obligatoire pour un nouvel utilisateur.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        nom: nomClean,
        fonction: form.fonction.trim() || null,
        type: form.type.trim() || null,
        service: form.service.trim() || null,
        statut: form.statut || 'Actif',
        tel: form.tel.trim() || null,
        horaire: form.horaire.trim() || null,
      };

      if (form.password) {
        payload.password = form.password;
      }

      if (modeEdition) {
        await axios.put(
          `${BASE_URL}/${encodeURIComponent(usernameClean)}`,
          payload,
          getAuthConfig()
        );
        showToast('Utilisateur mis à jour avec succès.', 'success');
      } else {
        await axios.post(
          BASE_URL,
          { username: usernameClean, password: form.password, ...payload },
          getAuthConfig()
        );
        showToast(
          'Utilisateur créé avec aucun droit accordé par défaut (-1).',
          'success'
        );
      }

      setModalOpen(false);
      setForm(FORM_VIDE);
      await chargerUtilisateurs();
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        "Erreur lors de l'enregistrement de l'utilisateur.";
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSupprimer = async (user) => {
    const id = user.username;
    if (!id) return;

    const ok = window.confirm(
      `Supprimer définitivement l'utilisateur « ${user.nom || id} » (${id}) ?`
    );
    if (!ok) return;

    setDeletingUsername(id);
    try {
      await axios.delete(`${BASE_URL}/${encodeURIComponent(id)}`, getAuthConfig());
      showToast('Utilisateur supprimé.', 'success');
      setUsers((prev) => prev.filter((u) => u.username !== id));
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        "Erreur lors de la suppression de l'utilisateur.";
      showToast(msg, 'error');
    } finally {
      setDeletingUsername(null);
    }
  };

  const usersFiltres = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [u.username, u.nom, u.fonction, u.type, u.service, u.statut, u.tel]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q))
    );
  }, [users, search]);

  const badgeStatut = (statut) => {
    const estActif = String(statut || '').trim().toLowerCase() === 'actif';
    return estActif
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : 'bg-slate-100 text-slate-600 border-slate-200';
  };

  return (
    <div className="space-y-4">
      <Toast
        message={toast?.message}
        type={toast?.type}
        onClose={() => setToast(null)}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h1 className="text-lg font-bold text-[#17406b]">Gestion des utilisateurs</h1>
          <p className="text-xs text-slate-500">
            {users.length} compte{users.length > 1 ? 's' : ''} enregistré
            {users.length > 1 ? 's' : ''} · {utilisateursNonAdmin.length} non-admin
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher (identifiant, nom, fonction...)"
            className="w-60 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#17406b] focus:outline-none"
          />

          <button
            type="button"
            onClick={() => ouvrirGestionDroits(null)}
            className="rounded-lg border border-[#17406b] bg-white px-4 py-1.5 text-sm font-semibold text-[#17406b] transition hover:bg-blue-50"
          >
            Droits d&apos;accès (CRUD)
          </button>

          <button
            type="button"
            onClick={ouvrirAjout}
            className="rounded-lg bg-[#17406b] px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-[#10304f]"
          >
            + Ajouter un utilisateur
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-700">
              <th className="px-3 py-2.5">Identifiant</th>
              <th className="px-3 py-2.5">Nom</th>
              <th className="px-3 py-2.5">Fonction</th>
              <th className="px-3 py-2.5">Type</th>
              <th className="px-3 py-2.5">Service</th>
              <th className="px-3 py-2.5">Téléphone</th>
              <th className="px-3 py-2.5">Horaire</th>
              <th className="px-3 py-2.5">Statut</th>
              <th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-slate-500">
                  <Spinner label="Chargement des utilisateurs…" />
                </td>
              </tr>
            ) : usersFiltres.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-slate-500">
                  Aucun utilisateur trouvé.
                </td>
              </tr>
            ) : (
              usersFiltres.map((u, i) => {
                const isAdminRow = estAdministrateur(u);
                return (
                  <tr key={u.username ?? i} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono text-xs font-semibold text-slate-800">
                      {u.username || '—'}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {u.nom || '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-700">{u.fonction || '—'}</td>
                    <td className="px-3 py-2 text-slate-700">{u.type || '—'}</td>
                    <td className="px-3 py-2 text-slate-700">{u.service || '—'}</td>
                    <td className="px-3 py-2 text-slate-700">{u.tel || '—'}</td>
                    <td className="px-3 py-2 text-slate-700">{u.horaire || '—'}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeStatut(
                          u.statut
                        )}`}
                      >
                        {u.statut || '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {!isAdminRow && (
                          <button
                            type="button"
                            onClick={() => ouvrirGestionDroits(u)}
                            className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#17406b] hover:bg-blue-100"
                          >
                            Droits
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => ouvrirModification(u)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Modifier
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSupprimer(u)}
                          disabled={deletingUsername === u.username}
                          className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                        >
                          {deletingUsername === u.username ? (
                            <Spinner label="Suppression…" />
                          ) : (
                            'Supprimer'
                          )}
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

      {/* Modale Création / Modification Utilisateur */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-[#17406b]">
                {modeEdition ? 'Modifier un utilisateur' : 'Nouvel utilisateur'}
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
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Identifiant (username) *
                  </label>
                  <input
                    type="text"
                    name="username"
                    value={form.username}
                    onChange={handleChange}
                    disabled={modeEdition}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nom complet *
                  </label>
                  <input
                    type="text"
                    name="nom"
                    value={form.nom}
                    onChange={handleChange}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Mot de passe{' '}
                  {modeEdition ? (
                    <span className="font-normal text-slate-400">
                      (laisser vide pour ne pas modifier)
                    </span>
                  ) : (
                    '*'
                  )}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    value={form.password}
                    onChange={handleChange}
                    required={!modeEdition}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-20 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-2 my-auto h-fit rounded px-2 py-0.5 text-xs font-semibold text-[#17406b] hover:bg-slate-100"
                  >
                    {showPassword ? 'Masquer' : 'Afficher'}
                  </button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Fonction
                  </label>
                  <input
                    type="text"
                    name="fonction"
                    value={form.fonction}
                    onChange={handleChange}
                    placeholder="Ex. Secrétaire, Surveillant..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Type
                  </label>
                  <input
                    type="text"
                    name="type"
                    value={form.type}
                    onChange={handleChange}
                    placeholder="Ex. admin, user..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Service
                  </label>
                  <input
                    type="text"
                    name="service"
                    value={form.service}
                    onChange={handleChange}
                    placeholder="Ex. Scolarité, Comptabilité..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Statut
                  </label>
                  <select
                    name="statut"
                    value={form.statut}
                    onChange={handleChange}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Actif">Actif</option>
                    <option value="Inactif">Inactif</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Téléphone
                  </label>
                  <input
                    type="text"
                    name="tel"
                    value={form.tel}
                    onChange={handleChange}
                    placeholder="Ex. +227..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Horaire
                  </label>
                  <input
                    type="text"
                    name="horaire"
                    value={form.horaire}
                    onChange={handleChange}
                    placeholder="Ex. 08h00 - 17h00"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {!modeEdition && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Aucun droit d&apos;accès ne sera accordé par défaut lors de la création
                  (tous les domaines à -1).
                </p>
              )}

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
                  className="rounded-lg bg-[#17406b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#10304f] disabled:opacity-50"
                >
                  {saving ? (
                    <Spinner label="Enregistrement…" />
                  ) : modeEdition ? (
                    'Enregistrer les modifications'
                  ) : (
                    'Créer'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modale CRUD Gestion des Droits d'Accès */}
      {droitsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            {savingDroits && (
              <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-white/75 backdrop-blur-[1px]">
                <div className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-[#17406b] shadow-md">
                  <Spinner label="Enregistrement des droits en cours…" />
                </div>
              </div>
            )}

            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#17406b]">
                  Gestion des droits d&apos;accès
                </h2>
                <p className="text-xs text-slate-500">
                  0 = droit accordé · -1 = droit refusé (uniquement utilisateurs non
                  Administrateur)
                </p>
              </div>
              <button
                type="button"
                onClick={() => !savingDroits && setDroitsModalOpen(false)}
                disabled={savingDroits}
                className="rounded-lg px-2 py-1 text-sm font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleEnregistrerDroits}
              className="flex min-h-0 flex-1 flex-col space-y-4"
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-[240px] flex-1">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Utilisateur (non Administrateur)
                  </label>
                  <select
                    value={selectedUsername}
                    onChange={(e) => handleChangerUtilisateurDroits(e.target.value)}
                    disabled={
                      utilisateursNonAdmin.length === 0 || loadingDroits || savingDroits
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {utilisateursNonAdmin.length === 0 ? (
                      <option value="">
                        Aucun utilisateur non Administrateur disponible
                      </option>
                    ) : (
                      utilisateursNonAdmin.map((u) => (
                        <option key={u.username} value={u.username}>
                          {u.nom || u.username} ({u.username})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toutAccorderOuRefuser(0)}
                    disabled={!selectedUsername || loadingDroits || savingDroits}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    Tout accorder (0)
                  </button>
                  <button
                    type="button"
                    onClick={() => toutAccorderOuRefuser(-1)}
                    disabled={!selectedUsername || loadingDroits || savingDroits}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                  >
                    Tout refuser (-1)
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs font-bold uppercase text-slate-700">
                    <tr className="border-b border-slate-200">
                      <th className="px-4 py-2.5">Domaine</th>
                      <th className="px-4 py-2.5">État</th>
                      <th className="px-4 py-2.5 text-right">Autorisation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {!selectedUsername ? (
                      <tr>
                        <td colSpan={3} className="px-4 py-6 text-center text-slate-500">
                          Aucun utilisateur non Administrateur sélectionné.
                        </td>
                      </tr>
                    ) : loadingDroits ? (
                      <tr>
                        <td colSpan={3} className="px-4 py-6 text-center text-slate-500">
                          <Spinner label="Chargement des droits…" />
                        </td>
                      </tr>
                    ) : (
                      DOMAINES_DROITS.map((d) => {
                        const val = droitsForm[d.key] === 0 ? 0 : -1;
                        const accorde = val === 0;
                        return (
                          <tr key={d.key} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5 font-medium text-slate-800">
                              {d.label}
                            </td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                  accorde
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-rose-200 bg-rose-50 text-rose-700'
                                }`}
                              >
                                {accorde ? 'Accordé (0)' : 'Refusé (-1)'}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
                                <button
                                  type="button"
                                  disabled={savingDroits}
                                  onClick={() => handleToggleDomaine(d.key, 0)}
                                  className={`rounded-md px-2.5 py-1 transition ${
                                    accorde
                                      ? 'bg-emerald-600 text-white'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Accordé (0)
                                </button>
                                <button
                                  type="button"
                                  disabled={savingDroits}
                                  onClick={() => handleToggleDomaine(d.key, -1)}
                                  className={`rounded-md px-2.5 py-1 transition ${
                                    !accorde
                                      ? 'bg-rose-600 text-white'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Refusé (-1)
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

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setDroitsModalOpen(false)}
                  disabled={savingDroits}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  disabled={!selectedUsername || loadingDroits || savingDroits}
                  className="rounded-lg bg-[#17406b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#10304f] disabled:opacity-50"
                >
                  {savingDroits ? (
                    <Spinner label="Enregistrement…" />
                  ) : (
                    'Enregistrer les droits'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}