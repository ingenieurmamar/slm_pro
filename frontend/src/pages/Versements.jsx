import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Toast from '../components/Toast';

const API = '/api';
const VERSEMENTS_URL = `${API}/versements`;

const TYPES_VERSEMENT = [
  '1er versement',
  '2ème versement',
  '3ème versement',
  '4ème versement',
  'Solde',
];

const FORM_VIDE = {
  id: null,
  matricule: '',
  nom: '',
  annee_scolaire: '2026/2027',
  classe: '',
  type_verse: '1er versement',
  date_verse: new Date().toISOString().slice(0, 10),
  montant_verse: '',
  frais_scolarite: '',
  users: '',
  valide: 1,
  id_site: '',
};

function ouvrirFenetreImpression(titre, htmlBody) {
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) return;
  win.document.write(`
    <!doctype html>
    <html lang="fr">
      <head>
        <meta charset="utf-8" />
        <title>${titre}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 24px; color: #0f172a; font-size: 12px; }
          h1, h2, h3 { margin: 0 0 8px 0; color: #17406b; }
          .meta { margin-bottom: 14px; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; }
          .meta p { margin: 3px 0; }
          .classe-bloc { margin-top: 18px; page-break-inside: avoid; }
          .classe-titre { background: #17406b; color: #fff; padding: 6px 10px; font-weight: bold; font-size: 13px; border-radius: 4px 4px 0 0; }
          table { width: 100%; border-collapse: collapse; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
          th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; }
          tr.sous-total td { background: #f8fafc; font-weight: bold; }
          .right { text-align: right; }
          .total-general { margin-top: 18px; padding: 10px; border-top: 2px solid #17406b; font-weight: bold; font-size: 13px; }
          @media print { button { display: none; } }
        </style>
      </head>
      <body>
        ${htmlBody}
        <script>window.onload = function() { window.print(); };</script>
      </body>
    </html>
  `);
  win.document.close();
}

export default function Versements() {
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

  const [sites, setSites] = useState([]);
  const [classes, setClasses] = useState([]);
  const [elevesFiltres, setElevesFiltres] = useState([]);

  const [idSite, setIdSite] = useState('');
  const [annee, setAnnee] = useState('2026/2027');
  const [classeFiltre, setClasseFiltre] = useState('');
  const [nomFiltre, setNomFiltre] = useState('');
  const [matricule, setMatricule] = useState('');

  const [lignes, setLignes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [printingEtat, setPrintingEtat] = useState(false);

  // Modale CRUD
  const [modalOpen, setModalOpen] = useState(false);
  const [modeEdition, setModeEdition] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(FORM_VIDE);

  // Modale État de versement individuel
  const [etatEleve, setEtatEleve] = useState(null);
  const [operationsEleve, setOperationsEleve] = useState([]);
  const [loadingEtat, setLoadingEtat] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  // Chargement initial des sites et classes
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
      .then((r) => {
        const list = Array.isArray(r.data) ? r.data : r.data?.classes || [];
        setClasses(list);
      })
      .catch(() => {});
    // eslint-disable-next-line
  }, []);

  // Chargement de la liste des élèves/noms filtrée par id_site, annee_scolaire et classe
  useEffect(() => {
    if (!idSite || !annee) {
      setElevesFiltres([]);
      return;
    }
    const params = new URLSearchParams({
      id_site: String(idSite),
      annee: String(annee),
      ...(classeFiltre ? { classe: String(classeFiltre) } : {}),
    });
    axios
      .get(`${API}/inscription/eleves?${params}`, auth)
      .then((r) => {
        const list = Array.isArray(r.data) ? r.data : r.data?.eleves || [];
        setElevesFiltres(list);
      })
      .catch(() => setElevesFiltres([]));
    // eslint-disable-next-line
  }, [idSite, annee, classeFiltre]);

  const chargerVersements = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        ...(idSite ? { id_site: String(idSite) } : {}),
        ...(annee ? { annee: String(annee) } : {}),
        ...(classeFiltre ? { classe: String(classeFiltre) } : {}),
        ...(nomFiltre.trim() ? { nom: nomFiltre.trim() } : {}),
        ...(matricule.trim() ? { matricule: matricule.trim() } : {}),
      });
      const res = await axios.get(`${API}/inscription/versements?${params}`, auth);
      setLignes(Array.isArray(res.data) ? res.data : []);
    } catch {
      showToast('Erreur lors du chargement des versements', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (idSite && annee) chargerVersements();
    // eslint-disable-next-line
  }, [idSite, annee, classeFiltre]);

  // Impression de l'état global filtré par annee_scolaire et id_site, groupé par classe
  const imprimerEtatGlobalParClasse = async () => {
    if (!annee || !idSite) {
      showToast("Sélectionnez l'année scolaire et le site pour imprimer l'état.", 'error');
      return;
    }

    setPrintingEtat(true);
    try {
      const params = new URLSearchParams({
        annee: String(annee),
        id_site: String(idSite),
        ...(classeFiltre ? { classe: String(classeFiltre) } : {}),
      });

      let sourceRows = [];
      try {
        const res = await axios.get(`${VERSEMENTS_URL}/etat?${params}`, auth);
        sourceRows = Array.isArray(res.data) ? res.data : [];
      } catch {
        // Repli sur la liste déjà chargée si /etat n'est pas encore déployé
        sourceRows = lignes;
      }

      // Enrichit avec le nom si disponible dans lignes ou elevesFiltres
      const nomParMatricule = new Map();
      [...lignes, ...elevesFiltres].forEach((item) => {
        if (item?.matricule && item?.nom) {
          nomParMatricule.set(String(item.matricule), item.nom);
        }
      });

      const groupes = new Map();
      sourceRows.forEach((row) => {
        const nomClasse = row.classe || 'Sans classe';
        if (!groupes.has(nomClasse)) groupes.set(nomClasse, []);
        groupes.get(nomClasse).push({
          ...row,
          nom: row.nom || nomParMatricule.get(String(row.matricule)) || '—',
        });
      });

      const nomSite =
        sites.find((s) => String(s.id) === String(idSite))?.nom || idSite;

      let grandFrais = 0;
      let grandVerse = 0;
      let grandSolde = 0;

      const blocsHtml = Array.from(groupes.entries())
        .sort(([a], [b]) => String(a).localeCompare(String(b)))
        .map(([nomClasse, items]) => {
          const sousFrais = items.reduce((acc, r) => acc + Number(r.frais ?? 0), 0);
          const sousVerse = items.reduce((acc, r) => acc + Number(r.total_verse ?? 0), 0);
          const sousSolde = items.reduce((acc, r) => acc + Number(r.solde ?? 0), 0);
          grandFrais += sousFrais;
          grandVerse += sousVerse;
          grandSolde += sousSolde;

          const rowsHtml = items
            .map(
              (r) => `
              <tr>
                <td>${r.matricule}</td>
                <td>${r.nom || '—'}</td>
                <td class="right">${Number(r.frais ?? 0).toLocaleString('fr-FR')}</td>
                <td class="right">${Number(r.V1 ?? 0).toLocaleString('fr-FR')}</td>
                <td class="right">${Number(r.V2 ?? 0).toLocaleString('fr-FR')}</td>
                <td class="right">${Number(r.V3 ?? 0).toLocaleString('fr-FR')}</td>
                <td class="right">${Number(r.total_verse ?? 0).toLocaleString('fr-FR')}</td>
                <td class="right">${Number(r.solde ?? 0).toLocaleString('fr-FR')}</td>
              </tr>
            `
            )
            .join('');

          return `
            <div class="classe-bloc">
              <div class="classe-titre">Classe : ${nomClasse} (${items.length} élève(s))</div>
              <table>
                <thead>
                  <tr>
                    <th>Matricule</th>
                    <th>Nom</th>
                    <th class="right">Frais</th>
                    <th class="right">1er / V1</th>
                    <th class="right">2ème / V2</th>
                    <th class="right">3ème / V3</th>
                    <th class="right">Total Versé</th>
                    <th class="right">Solde</th>
                  </tr>
                </thead>
                <tbody>
                  ${rowsHtml}
                  <tr class="sous-total">
                    <td colspan="2">Sous-total ${nomClasse}</td>
                    <td class="right">${sousFrais.toLocaleString('fr-FR')}</td>
                    <td colspan="3"></td>
                    <td class="right">${sousVerse.toLocaleString('fr-FR')}</td>
                    <td class="right">${sousSolde.toLocaleString('fr-FR')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          `;
        })
        .join('');

      ouvrirFenetreImpression(
        `État des versements par classe - ${annee}`,
        `
          <h2>État général des versements par classe</h2>
          <div class="meta">
            <p><strong>Année scolaire :</strong> ${annee} &nbsp;|&nbsp; <strong>Site :</strong> ${nomSite}${classeFiltre ? ` &nbsp;|&nbsp; <strong>Classe :</strong> ${classeFiltre}` : ''}</p>
          </div>
          ${blocsHtml || '<p>Aucun versement trouvé pour ces critères.</p>'}
          <div class="total-general">
            Total général — Frais : ${grandFrais.toLocaleString('fr-FR')} &nbsp;|&nbsp;
            Total Versé : ${grandVerse.toLocaleString('fr-FR')} &nbsp;|&nbsp;
            Solde : ${grandSolde.toLocaleString('fr-FR')}
          </div>
        `
      );
    } catch {
      showToast("Erreur lors de la préparation de l'état de versement.", 'error');
    } finally {
      setPrintingEtat(false);
    }
  };

  const chargerOperationsEleve = async (eleve) => {
    setLoadingEtat(true);
    try {
      const params = new URLSearchParams({
        matricule: eleve.matricule,
        ...(annee ? { annee: String(annee) } : {}),
        ...(idSite ? { id_site: String(idSite) } : {}),
      });
      const res = await axios.get(`${VERSEMENTS_URL}/operations?${params}`, auth);
      setOperationsEleve(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      showToast(
        err?.response?.data?.message || "Erreur lors du chargement de l'état de versement.",
        'error'
      );
    } finally {
      setLoadingEtat(false);
    }
  };

  const ouvrirEtatVersement = async (eleve) => {
    setEtatEleve(eleve);
    await chargerOperationsEleve(eleve);
  };

  const imprimerRecuOperation = (op, eleve = null) => {
    const nomEleve = eleve?.nom || '—';
    const classeEleve = op.classe || eleve?.classe || '—';
    ouvrirFenetreImpression(
      `Reçu #${op.num || op.id} - ${op.matricule}`,
      `
        <h1>Reçu de versement</h1>
        <div class="meta">
          <p><strong>Reçu N° :</strong> ${op.num ?? op.id} &nbsp;|&nbsp; <strong>Date :</strong> ${String(op.date_verse || '').slice(0, 10)} ${op.heure_verse || ''}</p>
          <p><strong>Matricule :</strong> ${op.matricule} &nbsp;|&nbsp; <strong>Nom :</strong> ${nomEleve}</p>
          <p><strong>Classe :</strong> ${classeEleve} &nbsp;|&nbsp; <strong>Année scolaire :</strong> ${op.annee_scolaire}</p>
          <p><strong>Type de versement :</strong> ${op.type_verse || '—'} &nbsp;|&nbsp; <strong>Utilisateur :</strong> ${op.users || '—'}</p>
        </div>
        <table>
          <thead>
            <tr>
              <th>Frais scolarité</th>
              <th class="right">Solde antérieur</th>
              <th class="right">Montant versé</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>${Number(op.frais_scolarite ?? eleve?.frais ?? 0).toLocaleString('fr-FR')}</td>
              <td class="right">${Number(op.solde_ant ?? 0).toLocaleString('fr-FR')}</td>
              <td class="right"><strong>${Number(op.montant_verse ?? 0).toLocaleString('fr-FR')}</strong></td>
            </tr>
          </tbody>
        </table>
      `
    );
  };

  const imprimerRecuEleve = async (eleve) => {
    try {
      const params = new URLSearchParams({
        matricule: eleve.matricule,
        ...(annee ? { annee: String(annee) } : {}),
        ...(idSite ? { id_site: String(idSite) } : {}),
      });
      const res = await axios.get(`${VERSEMENTS_URL}/operations?${params}`, auth);
      const ops = Array.isArray(res.data) ? res.data : [];
      if (ops.length === 0) {
        showToast('Aucune écriture de versement trouvée pour cet élève.', 'error');
        return;
      }
      imprimerRecuOperation(ops[0], eleve);
    } catch {
      showToast("Impossible de charger le reçu de l'élève.", 'error');
    }
  };

  const imprimerEtatEleve = (eleve, ops) => {
    const rowsHtml = ops
      .map(
        (op) => `
        <tr>
          <td>${op.num ?? op.id}</td>
          <td>${String(op.date_verse || '').slice(0, 10)}</td>
          <td>${op.type_verse || '—'}</td>
          <td>${op.users || '—'}</td>
          <td class="right">${Number(op.montant_verse ?? 0).toLocaleString('fr-FR')}</td>
        </tr>
      `
      )
      .join('');

    ouvrirFenetreImpression(
      `État de versement - ${eleve.matricule}`,
      `
        <h2>État de versement</h2>
        <div class="meta">
          <p><strong>Matricule :</strong> ${eleve.matricule} &nbsp;|&nbsp; <strong>Nom :</strong> ${eleve.nom || '—'}</p>
          <p><strong>Classe :</strong> ${eleve.classe || '—'} &nbsp;|&nbsp; <strong>Année scolaire :</strong> ${annee || '—'}</p>
          <p><strong>Frais :</strong> ${Number(eleve.frais ?? 0).toLocaleString('fr-FR')} &nbsp;|&nbsp; <strong>Total Versé :</strong> ${Number(eleve.total_verse ?? 0).toLocaleString('fr-FR')} &nbsp;|&nbsp; <strong>Solde :</strong> ${Number(eleve.solde ?? 0).toLocaleString('fr-FR')}</p>
        </div>
        <table>
          <thead>
            <tr>
              <th>N°</th>
              <th>Date</th>
              <th>Type de versement</th>
              <th>Utilisateur</th>
              <th class="right">Montant</th>
            </tr>
          </thead>
          <tbody>${rowsHtml || '<tr><td colspan="5">Aucune opération</td></tr>'}</tbody>
        </table>
      `
    );
  };

  const ouvrirAjout = (eleve = null) => {
    setModeEdition(false);
    setForm({
      ...FORM_VIDE,
      matricule: eleve?.matricule || matricule.trim() || '',
      nom: eleve?.nom || '',
      annee_scolaire: annee || '2026/2027',
      classe: eleve?.classe || classeFiltre || '',
      type_verse: TYPES_VERSEMENT[0],
      frais_scolarite: eleve?.frais ?? '',
      users: currentUser,
      id_site: idSite || (sites[0] ? String(sites[0].id) : ''),
      date_verse: new Date().toISOString().slice(0, 10),
    });
    setModalOpen(true);
  };

  const ouvrirModification = (op) => {
    setModeEdition(true);
    setForm({
      id: op.id,
      matricule: op.matricule,
      nom: etatEleve?.nom || '',
      annee_scolaire: op.annee_scolaire,
      classe: op.classe || '',
      type_verse: op.type_verse || TYPES_VERSEMENT[0],
      date_verse: String(op.date_verse || '').slice(0, 10),
      montant_verse: op.montant_verse ?? '',
      frais_scolarite: op.frais_scolarite ?? '',
      users: op.users || currentUser,
      valide: op.valide ?? 1,
      id_site: op.id_site || idSite,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const montantNum = Number(form.montant_verse);
    if (!form.matricule.trim() || !form.annee_scolaire.trim()) {
      showToast('Le matricule et l’année scolaire sont obligatoires.', 'error');
      return;
    }
    if (!Number.isFinite(montantNum) || montantNum <= 0 || !Number.isInteger(montantNum)) {
      showToast('Le montant versé doit être un entier positif.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (modeEdition && form.id) {
        await axios.put(
          `${VERSEMENTS_URL}/${form.id}`,
          {
            type_verse: form.type_verse,
            date_verse: form.date_verse,
            montant_verse: montantNum,
            valide: Number(form.valide) ? 1 : 0,
            users: (form.users || currentUser).trim(),
          },
          auth
        );
        showToast('Versement mis à jour.', 'success');
      } else {
        await axios.post(
          VERSEMENTS_URL,
          {
            matricule: form.matricule.trim(),
            annee_scolaire: form.annee_scolaire.trim(),
            classe: form.classe.trim(),
            type_verse: form.type_verse,
            date_verse: form.date_verse,
            montant_verse: montantNum,
            frais_scolarite: form.frais_scolarite === '' ? undefined : Number(form.frais_scolarite),
            users: (form.users || currentUser).trim(),
            valide: Number(form.valide) ? 1 : 0,
            id_site: form.id_site || idSite,
          },
          auth
        );
        showToast('Versement enregistré.', 'success');
      }

      setModalOpen(false);
      await chargerVersements();
      if (etatEleve) {
        await chargerOperationsEleve(etatEleve);
      }
    } catch (err) {
      showToast(
        err?.response?.data?.message || "Erreur lors de l'enregistrement du versement.",
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSupprimerOperation = async (op) => {
    const ok = window.confirm(
      `Supprimer le versement #${op.num || op.id} (${op.type_verse}) ?`
    );
    if (!ok) return;

    setDeletingId(op.id);
    try {
      await axios.delete(`${VERSEMENTS_URL}/${op.id}`, auth);
      showToast('Versement supprimé.', 'success');
      await chargerVersements();
      if (etatEleve) {
        await chargerOperationsEleve(etatEleve);
      }
    } catch (err) {
      showToast(
        err?.response?.data?.message || 'Erreur lors de la suppression.',
        'error'
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} />

      {/* Filtres (id_site, annee_scolaire, classe, nom, matricule) + actions */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="grid gap-3 sm:grid-cols-5">
          <select
            value={idSite}
            onChange={(e) => setIdSite(e.target.value)}
            aria-label="Site"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">— Site —</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>{s.nom}</option>
            ))}
          </select>

          <input
            type="text"
            value={annee}
            onChange={(e) => setAnnee(e.target.value)}
            placeholder="Année scolaire (ex. 2026/2027)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <select
            value={classeFiltre}
            onChange={(e) => setClasseFiltre(e.target.value)}
            aria-label="Classe"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Toutes les classes</option>
            {classes.map((c, idx) => {
              const val = typeof c === 'string' ? c : c.classe;
              return (
                <option key={`${val}-${idx}`} value={val}>
                  {val}
                </option>
              );
            })}
          </select>

          <input
            type="text"
            list="liste-noms-filtres"
            value={nomFiltre}
            onChange={(e) => {
              const val = e.target.value;
              setNomFiltre(val);
              const match = elevesFiltres.find(
                (el) => String(el.nom || '').toLowerCase() === val.trim().toLowerCase()
              );
              if (match?.matricule) setMatricule(match.matricule);
            }}
            placeholder="Nom (filtré par site, année, classe)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <datalist id="liste-noms-filtres">
            {elevesFiltres.map((el, i) => (
              <option key={`${el.matricule}-${i}`} value={el.nom} />
            ))}
          </datalist>

          <input
            type="text"
            value={matricule}
            onChange={(e) => setMatricule(e.target.value)}
            placeholder="Filtrer par matricule"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={chargerVersements}
              disabled={loading}
              className="rounded-lg bg-[#17406b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1f5288]"
            >
              {loading ? 'Chargement…' : 'Actualiser'}
            </button>

            <button
              type="button"
              onClick={imprimerEtatGlobalParClasse}
              disabled={printingEtat}
              className="rounded-lg border border-[#17406b] bg-white px-4 py-2 text-sm font-semibold text-[#17406b] hover:bg-slate-50"
            >
              {printingEtat ? 'Préparation…' : 'Imprimer état (par classe)'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => ouvrirAjout(null)}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            + Nouveau versement
          </button>
        </div>
      </div>

      {/* Tableau récapitulatif */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 font-bold uppercase text-slate-700">
              <th className="px-2 py-2">Matricule</th>
              <th className="px-2 py-2">Nom</th>
              <th className="px-2 py-2">Classe</th>
              <th className="px-2 py-2 text-right">Frais</th>
              <th className="px-2 py-2 text-right">V1</th>
              <th className="px-2 py-2 text-right">V2</th>
              <th className="px-2 py-2 text-right">V3</th>
              <th className="px-2 py-2 text-right">Total Versé</th>
              <th className="px-2 py-2 text-right">Solde</th>
              <th className="px-2 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lignes.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-3 py-6 text-center text-slate-500">
                  Aucun versement trouvé.
                </td>
              </tr>
            ) : (
              lignes.map((r, i) => (
                <tr key={`${r.matricule}-${i}`} className="hover:bg-slate-50/70">
                  <td className="px-2 py-1.5 font-mono">{r.matricule}</td>
                  <td className="px-2 py-1.5 font-medium">{r.nom || '—'}</td>
                  <td className="px-2 py-1.5">{r.classe || '—'}</td>
                  <td className="px-2 py-1.5 text-right">{r.frais ?? 0}</td>
                  <td className="px-2 py-1.5 text-right">{r.V1 ?? 0}</td>
                  <td className="px-2 py-1.5 text-right">{r.V2 ?? 0}</td>
                  <td className="px-2 py-1.5 text-right">{r.V3 ?? 0}</td>
                  <td className="px-2 py-1.5 text-right font-semibold text-emerald-700">
                    {r.total_verse ?? 0}
                  </td>
                  <td className="px-2 py-1.5 text-right font-bold text-red-700">
                    {r.solde ?? 0}
                  </td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => ouvrirAjout(r)}
                        className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        + Verser
                      </button>
                      <button
                        type="button"
                        onClick={() => imprimerRecuEleve(r)}
                        className="rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Imprimer reçu
                      </button>
                      <button
                        type="button"
                        onClick={() => ouvrirEtatVersement(r)}
                        className="rounded border border-[#17406b]/30 bg-[#17406b]/10 px-2 py-0.5 font-semibold text-[#17406b] hover:bg-[#17406b]/20"
                      >
                        État de versement
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modale État de versement individuel */}
      {etatEleve && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#17406b]">
                  État de versement — {etatEleve.nom || etatEleve.matricule}
                </h2>
                <p className="text-xs text-slate-500">
                  Matricule : <span className="font-mono">{etatEleve.matricule}</span> • Classe : {etatEleve.classe || '—'} • Frais : {Number(etatEleve.frais ?? 0).toLocaleString('fr-FR')} • Total versé : {Number(etatEleve.total_verse ?? 0).toLocaleString('fr-FR')} • Solde : {Number(etatEleve.solde ?? 0).toLocaleString('fr-FR')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => imprimerEtatEleve(etatEleve, operationsEleve)}
                  className="rounded-lg bg-[#17406b] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#10304f]"
                >
                  Imprimer l'état
                </button>
                <button
                  type="button"
                  onClick={() => setEtatEleve(null)}
                  className="rounded-lg px-2 py-1 text-sm font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-bold uppercase text-slate-700">
                    <th className="px-2 py-2">N°</th>
                    <th className="px-2 py-2">Date</th>
                    <th className="px-2 py-2">Type de versement</th>
                    <th className="px-2 py-2">Utilisateur</th>
                    <th className="px-2 py-2 text-right">Montant</th>
                    <th className="px-2 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingEtat ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                        Chargement…
                      </td>
                    </tr>
                  ) : operationsEleve.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                        Aucune opération enregistrée.
                      </td>
                    </tr>
                  ) : (
                    operationsEleve.map((op) => (
                      <tr key={op.id}>
                        <td className="px-2 py-1.5 font-mono">{op.num ?? op.id}</td>
                        <td className="px-2 py-1.5">{String(op.date_verse || '').slice(0, 10)}</td>
                        <td className="px-2 py-1.5">{op.type_verse || '—'}</td>
                        <td className="px-2 py-1.5 font-mono">{op.users || '—'}</td>
                        <td className="px-2 py-1.5 text-right font-semibold">
                          {Number(op.montant_verse ?? 0).toLocaleString('fr-FR')}
                        </td>
                        <td className="px-2 py-1.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => imprimerRecuOperation(op, etatEleve)}
                              className="rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              Reçu
                            </button>
                            <button
                              type="button"
                              onClick={() => ouvrirModification(op)}
                              className="rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              Modifier
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSupprimerOperation(op)}
                              disabled={deletingId === op.id}
                              className="rounded border border-red-200 bg-red-50 px-2 py-0.5 font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                            >
                              {deletingId === op.id ? '…' : 'Supprimer'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modale Ajout / Modification versement */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-[#17406b]">
                {modeEdition ? 'Modifier le versement' : 'Nouveau versement'}
              </h2>
              <button
                type="button"
                onClick={() => !saving && setModalOpen(false)}
                className="rounded-lg px-2 py-1 text-sm font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Matricule *</label>
                <input
                  type="text"
                  value={form.matricule}
                  disabled={modeEdition}
                  onChange={(e) => setForm((p) => ({ ...p, matricule: e.target.value }))}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Année scolaire *</label>
                  <input
                    type="text"
                    value={form.annee_scolaire}
                    disabled={modeEdition}
                    onChange={(e) => setForm((p) => ({ ...p, annee_scolaire: e.target.value }))}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Classe</label>
                  <input
                    type="text"
                    value={form.classe}
                    disabled={modeEdition}
                    onChange={(e) => setForm((p) => ({ ...p, classe: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Type de versement</label>
                  <select
                    value={form.type_verse}
                    onChange={(e) => setForm((p) => ({ ...p, type_verse: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {TYPES_VERSEMENT.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Date *</label>
                  <input
                    type="date"
                    value={form.date_verse}
                    onChange={(e) => setForm((p) => ({ ...p, date_verse: e.target.value }))}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Montant versé *</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={form.montant_verse}
                    onChange={(e) => setForm((p) => ({ ...p, montant_verse: e.target.value }))}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Utilisateur (users)</label>
                  <input
                    type="text"
                    value={form.users}
                    onChange={(e) => setForm((p) => ({ ...p, users: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => !saving && setModalOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#17406b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#10304f] disabled:opacity-50"
                >
                  {saving ? 'Enregistrement…' : modeEdition ? 'Enregistrer' : 'Créer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}