import { useEffect, useState } from 'react';
import axios from 'axios';

const API = '/api';

export default function Profil() {
  const [profil, setProfil] = useState(null);
  const [erreur, setErreur] = useState('');
  const [succes, setSucces] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingInfo, setSavingInfo] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);

  const [infos, setInfos] = useState({
    nom: '',
    tel: '',
    fonction: '',
    horaire: '',
  });

  const [pwd, setPwd] = useState({
    oldPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  const token = localStorage.getItem('token');
  const authHeaders = { headers: { Authorization: `Bearer ${token}` } };

  // Charger le profil
  useEffect(() => {
    axios
      .get(`${API}/profil/me`, authHeaders)
      .then((res) => {
        setProfil(res.data);
        setInfos({
          nom: res.data.nom || '',
          tel: res.data.tel || '',
          fonction: res.data.fonction || '',
          horaire: res.data.horaire || '',
        });
      })
      .catch((err) => {
        setErreur(
          err.response?.data?.message ||
            `Impossible de charger le profil (${err.response?.status ?? 'injoignable'})`
        );
      })
      .finally(() => setLoading(false));
  }, []);

  const resetMessages = () => {
    setErreur('');
    setSucces('');
  };

  // Mettre à jour infos
  const handleInfos = async (e) => {
    e.preventDefault();
    resetMessages();
    setSavingInfo(true);
    try {
      await axios.put(`${API}/profil/me`, infos, authHeaders);
      setSucces('Profil mis à jour ✅');
      setProfil((p) => ({ ...p, ...infos }));
    } catch (err) {
      setErreur(err.response?.data?.message || 'Erreur lors de la mise à jour');
    } finally {
      setSavingInfo(false);
    }
  };

  // Changer mot de passe
  const handlePassword = async (e) => {
    e.preventDefault();
    resetMessages();

    if (pwd.newPassword !== pwd.confirmPassword) {
      setErreur('Les deux mots de passe ne correspondent pas');
      return;
    }
    if (pwd.newPassword.length < 6) {
      setErreur('Le nouveau mot de passe doit faire au moins 6 caractères');
      return;
    }

    setSavingPwd(true);
    try {
      await axios.put(
        `${API}/profil/me/password`,
        { oldPassword: pwd.oldPassword, newPassword: pwd.newPassword },
        authHeaders
      );
      setSucces('Mot de passe modifié ✅');
      setPwd({ oldPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setErreur(
        err.response?.data?.message ||
          'Erreur lors du changement de mot de passe'
      );
    } finally {
      setSavingPwd(false);
    }
  };

  if (loading) return <p className="p-6 text-slate-500">Chargement…</p>;

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <h1 className="text-2xl font-bold text-marine">Mon profil</h1>

      {erreur && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {erreur}
        </p>
      )}
      {succes && (
        <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {succes}
        </p>
      )}

      {/* Infos générales */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="mb-4 text-lg font-semibold text-marine">Informations</h2>

        <div className="mb-4 grid grid-cols-2 gap-3 text-sm text-slate-600">
          <div><span className="font-medium">Identifiant :</span> {profil?.username}</div>
          <div><span className="font-medium">Statut :</span> {profil?.statut}</div>
          <div><span className="font-medium">Type :</span> {profil?.type}</div>
          <div><span className="font-medium">Service :</span> {profil?.service || '—'}</div>
        </div>

        <form onSubmit={handleInfos} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Nom</label>
            <input
              type="text"
              value={infos.nom}
              onChange={(e) => setInfos({ ...infos, nom: e.target.value })}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 focus:border-[#3f86d0] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Téléphone</label>
            <input
              type="tel"
              value={infos.tel}
              onChange={(e) => setInfos({ ...infos, tel: e.target.value })}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 focus:border-[#3f86d0] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Fonction</label>
            <input
              type="text"
              value={infos.fonction}
              onChange={(e) => setInfos({ ...infos, fonction: e.target.value })}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 focus:border-[#3f86d0] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Horaire</label>
            <input
              type="text"
              value={infos.horaire}
              onChange={(e) => setInfos({ ...infos, horaire: e.target.value })}
              placeholder="ex : 07h-15h"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 focus:border-[#3f86d0] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={savingInfo}
            className="rounded-lg bg-marine px-4 py-2 font-semibold text-white hover:bg-nuit disabled:opacity-50"
          >
            {savingInfo ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </form>
      </section>

      {/* Changement de mot de passe */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="mb-4 text-lg font-semibold text-marine">Changer le mot de passe</h2>

        <form onSubmit={handlePassword} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Ancien mot de passe
            </label>
            <input
              type="password"
              value={pwd.oldPassword}
              onChange={(e) => setPwd({ ...pwd, oldPassword: e.target.value })}
              required
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 focus:border-[#3f86d0] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Nouveau mot de passe
            </label>
            <input
              type="password"
              value={pwd.newPassword}
              onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })}
              required
              minLength={6}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 focus:border-[#3f86d0] focus:outline-none"
            />
            <p className="mt-1 text-xs text-slate-500">Au moins 6 caractères.</p>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Confirmer le nouveau mot de passe
            </label>
            <input
              type="password"
              value={pwd.confirmPassword}
              onChange={(e) => setPwd({ ...pwd, confirmPassword: e.target.value })}
              required
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 focus:border-[#3f86d0] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={savingPwd}
            className="rounded-lg bg-[#c4923a] px-4 py-2 font-semibold text-white hover:bg-[#a87830] disabled:opacity-50"
          >
            {savingPwd ? 'Modification…' : 'Modifier le mot de passe'}
          </button>
        </form>
      </section>
    </div>
  );
}