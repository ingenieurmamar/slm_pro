import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Toast from '../components/Toast';

const API = '/api';
const BASE_URL = `${API}/utilisateurs`;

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

function normaliserTexte(val) {
  return String(val ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function estConcepteur(u) {
  return ['username', 'nom', 'type', 'fonction', 'role'].some(
    (champ) => normaliserTexte(u?.[champ]) === 'concepteur'
  );
}

function estAdministrateur(u) {
  const texte = `${u?.type ?? ''} ${u?.fonction ?? ''} ${u?.role ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return texte.includes('admin');
}

function estHashBcrypt(val) {
  return typeof val === 'string' && /^\$2[aby]\$\d{2}\$/.test(val.trim());
}

function extraireMotDePasseClair(u) {
  const clair =
    u?.passhash ??
    u?.password_clair ??
    u?.mot_de_passe ??
    u?.motDePasse ??
    u?.mdp ??
    u?.pwd ??
    '';

  if (clair && !estHashBcrypt(clair)) {
    return String(clair);
  }

  if (u?.password && !estHashBcrypt(u.password)) {
    return String(u.password);
  }

  return '';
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
  const [motsDePasseVisibles, setMotsDePasseVisibles] = useState({});

  const [modalOpen, setModalOpen] = useState(false);
  const [modeEdition, setModeEdition] = useState(false);
  const [form, setForm] = useState(FORM_VIDE);
  const [showPassword, setShowPassword] = useState(false);

  const chargerUtilisateurs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(BASE_URL, getAuthConfig());
      const liste = Array.isArray(res.data)
        ? res.data
        : res.data?.users || res.data?.data || [];
      setUsers(liste.filter((u) => !estConcepteur(u)));
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        'Erreur lors du chargement des utilisateurs';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    chargerUtilisateurs();
  }, [chargerUtilisateurs]);

  const toggleMotDePasseLigne = (key) => {
    setMotsDePasseVisibles((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toutAfficherOuMasquerMotsDePasse = (afficher) => {
    if (!afficher) {
      setMotsDePasseVisibles({});
      return;
    }
    const next = {};
    users.forEach((u, i) => {
      const key = u.username ?? String(i);
      next[key] = true;
    });
    setMotsDePasseVisibles(next);
  };

  const ouvrirAjout = () => {
    setModeEdition(false);
    setForm(FORM_VIDE);
    setShowPassword(true);
    setModalOpen(true);
  };

  const ouvrirModification = (user) => {
    setModeEdition(true);
    const mdpClair = extraireMotDePasseClair(user);
    setForm({
      username: user.username || '',
      password: mdpClair,
      nom: user.nom || '',
      fonction: user.fonction || '',
      type: user.type || '',
      service: user.service || '',
      statut: user.statut || 'Actif',
      tel: user.tel || '',
      horaire: user.horaire || '',
    });
    setShowPassword(Boolean(mdpClair));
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
      showToast(
        'Le mot de passe est obligatoire pour un nouvel utilisateur.',
        'error'
      );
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

      if (form.password !== '') {
        payload.password = form.password;
        payload.passhash = form.password;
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
          {
            username: usernameClean,
            password: form.password,
            passhash: form.password,
            ...payload,
          },
          getAuthConfig()
        );
        showToast('Utilisateur créé avec succès.', 'success');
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
    if (estAdministrateur(user)) {
      showToast(
        'La suppression d’un compte Administrateur est bloquée.',
        'error'
      );
      return;
    }

    const id = user.username;
    if (!id) return;

    const ok = window.confirm(
      `Supprimer définitivement l'utilisateur « ${user.nom || id} » (${id}) ?`
    );
    if (!ok) return;

    setDeletingUsername(id);
    try {
      await axios.delete(
        `${BASE_URL}/${encodeURIComponent(id)}`,
        getAuthConfig()
      );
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
    return users.filter((u) => {
      if (estConcepteur(u)) return false;
      if (!q) return true;
      return [u.username, u.nom, u.fonction, u.type, u.service, u.statut, u.tel]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [users, search]);

  const badgeStatut = (statut) => {
    const estActif = String(statut || '').trim().toLowerCase() === 'actif';
    return estActif
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : 'bg-slate-100 text-slate-600 border-slate-200';
  };

  const tousVisibles =
    usersFiltres.length > 0 &&
    usersFiltres.every((u, i) =>
      Boolean(motsDePasseVisibles[u.username ?? String(i)])
    );

  return (
    <div className="space-y-4">
      <Toast
        message={toast?.message}
        type={toast?.type}
        onClose={() => setToast(null)}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h1 className="text-lg font-bold text-marine">
            Gestion des utilisateurs
          </h1>
          <p className="text-xs text-slate-500">
            {users.length} compte{users.length > 1 ? 's' : ''} enregistré
            {users.length > 1 ? 's' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher (identifiant, nom, fonction...)"
            className="w-60 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-marine focus:outline-none"
          />

          <button
            type="button"
            onClick={() => toutAfficherOuMasquerMotsDePasse(!tousVisibles)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            {tousVisibles ? 'Masquer tout' : 'Afficher mots de passe'}
          </button>

          <button
            type="button"
            onClick={ouvrirAjout}
            className="rounded-lg bg-marine px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-nuit"
          >
            + Ajouter un utilisateur
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-700">
              <th className="px-3 py-2.5">Identifiant</th>
              <th className="px-3 py-2.5">Nom</th>
              <th className="px-3 py-2.5">Mot de passe</th>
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
                <td colSpan={10} className="px-3 py-6 text-center text-slate-500">
                  <Spinner label="Chargement des utilisateurs…" />
                </td>
              </tr>
            ) : usersFiltres.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-3 py-6 text-center text-slate-500">
                  Aucun utilisateur trouvé.
                </td>
              </tr>
            ) : (
              usersFiltres.map((u, i) => {
                const isAdminRow = estAdministrateur(u);
                const rowKey = u.username ?? String(i);
                const valeurMdp = extraireMotDePasseClair(u);
                const visible = Boolean(motsDePasseVisibles[rowKey]);

                return (
                  <tr key={rowKey} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono text-xs font-semibold text-slate-800">
                      {u.username || '—'}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {u.nom || '—'}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-slate-800">
                      {valeurMdp ? (
                        <div className="inline-flex items-center gap-2">
                          <span className="select-all">
                            {visible ? valeurMdp : '••••••••'}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleMotDePasseLigne(rowKey)}
                            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-marine hover:bg-slate-100"
                          >
                            {visible ? 'Masquer' : 'Afficher'}
                          </button>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {u.fonction || '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-700">{u.type || '—'}</td>
                    <td className="px-3 py-2 text-slate-700">
                      {u.service || '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-700">{u.tel || '—'}</td>
                    <td className="px-3 py-2 text-slate-700">
                      {u.horaire || '—'}
                    </td>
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
                          disabled={isAdminRow || deletingUsername === u.username}
                          title={
                            isAdminRow
                              ? 'Impossible de supprimer un Administrateur'
                              : undefined
                          }
                          className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-marine">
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
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm font-mono disabled:bg-slate-100 disabled:text-slate-500"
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
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Mot de passe (passhash en clair){' '}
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
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 pr-20 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-2 my-auto h-fit rounded px-2 py-0.5 text-xs font-semibold text-marine hover:bg-slate-100"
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
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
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
                    placeholder="Ex. Administrateur, Standard..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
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
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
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
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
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
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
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
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
                  />
                </div>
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
    </div>
  );
}