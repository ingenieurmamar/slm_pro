import { useEffect, useState } from 'react';
import axios from 'axios';
import { ANNEE_COURANTE } from '../utils/annees';
import Toast from '../components/Toast';

const API = '/api';
const ANNEE_DEBUT = 2024;
const ANNEES_SCOLAIRES = Array.from(
  { length: ANNEE_COURANTE - ANNEE_DEBUT + 2 },
  (_, i) => {
    const a = ANNEE_DEBUT + i;
    return `${a}/${a + 1}`;
  }
);

export default function Reinscription() {
  const token = localStorage.getItem('token');
  const auth = { headers: { Authorization: `Bearer ${token}` } };

  const [toast, setToast] = useState(null);
  const showToast = (message, type = 'info') => setToast({ message, type });

  const [sites, setSites] = useState([]);
  const [niveaux, setNiveaux] = useState([]);
  const [classes, setClasses] = useState([]);
  const [eleves, setEleves] = useState([]);

  const [idSite, setIdSite] = useState('');
  const [anneeOrigine, setAnneeOrigine] = useState(`${ANNEE_COURANTE - 1}/${ANNEE_COURANTE}`);
  const [classeOrigine, setClasseOrigine] = useState('');

  const [matricule, setMatricule] = useState('');
  const [anneeCible, setAnneeCible] = useState(`${ANNEE_COURANTE}/${ANNEE_COURANTE + 1}`);
  const [niveauCible, setNiveauCible] = useState('');
  const [classeCible, setClasseCible] = useState('');
  const [redoubleAnt, setRedoubleAnt] = useState('Non');
  const [classeRedouble, setClasseRedouble] = useState('');
  const [saving, setSaving] = useState(false);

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
      .get(`${API}/inscription/niveaux`, auth)
      .then((r) => setNiveaux(r.data || []))
      .catch(() => {});

    axios
      .get(`${API}/inscription/classes`, auth)
      .then((r) => setClasses(r.data || []))
      .catch(() => {});
    // eslint-disable-next-line
  }, []);

  const chargerEleves = async () => {
    if (!idSite || !anneeOrigine) {
      showToast('Sélectionnez le site et l’année d’origine', 'error');
      return;
    }
    try {
      const params = new URLSearchParams({
        id_site: String(idSite),
        annee: String(anneeOrigine),
        ...(classeOrigine ? { classe: String(classeOrigine) } : {}),
      });
      const res = await axios.get(`${API}/inscription/reinscription/eleves?${params}`, auth);
      setEleves(res.data || []);
    } catch {
      showToast('Erreur lors du chargement des élèves', 'error');
    }
  };

  const selectionnerEleve = (el) => {
    setMatricule(el.matricule);
    if (el.classe_suiv) setClasseCible(el.classe_suiv);
    if (el.niv_suiv) setNiveauCible(el.niv_suiv);
    else if (el.niveau) setNiveauCible(el.niveau);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!matricule || !anneeCible || !classeCible || !niveauCible || !idSite) {
      showToast('Veuillez remplir tous les champs obligatoires', 'error');
      return;
    }
    setSaving(true);
    try {
      await axios.post(
        `${API}/inscription/reinscription`,
        {
          matricule: matricule.trim(),
          annee_scolaire: anneeCible,
          classe: classeCible,
          niveau: niveauCible,
          id_site: idSite,
          redouble_ant: redoubleAnt,
          classe_redouble: redoubleAnt === 'Oui' ? classeRedouble || null : null,
        },
        auth
      );
      showToast('Réinscription enregistrée avec succès', 'success');
      setMatricule('');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Erreur de réinscription', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} />

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-bold uppercase text-marine">
          Rechercher un élève inscrit
        </h2>
        <div className="grid gap-3 sm:grid-cols-4">
          <select
            value={idSite}
            onChange={(e) => setIdSite(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
          >
            <option value="">— Site —</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>{s.nom}</option>
            ))}
          </select>

          <select
            value={anneeOrigine}
            onChange={(e) => setAnneeOrigine(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
          >
            {ANNEES_SCOLAIRES.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>

          <select
            value={classeOrigine}
            onChange={(e) => setClasseOrigine(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
          >
            <option value="">Toutes classes</option>
            {classes.map((c) => (
              <option key={`${c.classe}-${c.niveau}`} value={c.classe}>{c.classe}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={chargerEleves}
            className="rounded-lg bg-marine px-4 py-2 text-sm font-semibold text-white hover:bg-nuit"
          >
            Charger la liste
          </button>
        </div>

        {eleves.length > 0 && (
          <div className="mt-4 max-h-56 overflow-y-auto border-t border-slate-100 pt-3">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="py-1.5">Matricule</th>
                  <th className="py-1.5">Nom</th>
                  <th className="py-1.5">Classe actuelle</th>
                  <th className="py-1.5">Classe suiv.</th>
                  <th className="py-1.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {eleves.map((el) => (
                  <tr key={el.matricule}>
                    <td className="py-1.5 font-mono">{el.matricule}</td>
                    <td className="py-1.5 font-medium">{el.nom}</td>
                    <td className="py-1.5">{el.classe}</td>
                    <td className="py-1.5">{el.classe_suiv || '—'}</td>
                    <td className="py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => selectionnerEleve(el)}
                        className="rounded border border-marine px-2 py-0.5 text-marine hover:bg-slate-50"
                      >
                        Sélectionner
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 className="mb-3 text-sm font-bold uppercase text-marine">
          Valider la réinscription
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold">Matricule *</label>
            <input
              type="text"
              value={matricule}
              onChange={(e) => setMatricule(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Année scolaire cible *</label>
            <select
              value={anneeCible}
              onChange={(e) => setAnneeCible(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
            >
              {ANNEES_SCOLAIRES.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Niveau cible *</label>
            <select
              value={niveauCible}
              onChange={(e) => setNiveauCible(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
              required
            >
              <option value="">— Niveau —</option>
              {niveaux.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Classe cible *</label>
            <select
              value={classeCible}
              onChange={(e) => setClasseCible(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
              required
            >
              <option value="">— Classe —</option>
              {classes.map((c) => (
                <option key={`${c.classe}-${c.niveau}`} value={c.classe}>{c.classe}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Redoublant</label>
            <select
              value={redoubleAnt}
              onChange={(e) => setRedoubleAnt(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
            >
              <option value="Non">Non</option>
              <option value="Oui">Oui</option>
            </select>
          </div>

          {redoubleAnt === 'Oui' && (
            <div>
              <label className="mb-1 block text-xs font-semibold">Classe redoublée</label>
              <input
                type="text"
                value={classeRedouble}
                onChange={(e) => setClasseRedouble(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 transition focus:border-azur focus:outline-none focus:ring-4 focus:ring-azur/15 text-sm"
              />
            </div>
          )}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-marine px-5 py-2 text-sm font-semibold text-white hover:bg-nuit disabled:opacity-50"
          >
            {saving ? 'Enregistrement…' : 'Enregistrer la réinscription'}
          </button>
        </div>
      </form>
    </div>
  );
}