import { useCallback, useEffect, useMemo, useState } from 'react';
import { Banknote, CircleCheck, Clock3, History, Pencil, Plus, Printer, RefreshCw, Search, Trash2, TrendingUp, Users, Wallet } from 'lucide-react';
import Toast from '../components/Toast';
import { Bouton, Champ, EnTetePage, Jauge, Modale, Vide, useConfirmation } from '../components/ui';
import { api, dateFr, fcfa, messageErreur, sansAccent } from '../utils/api';
import { ANNEE_ACTUELLE, ANNEES, dateDuJour } from '../utils/annees';
import { etatClasses, etatEleve, ouvrirFenetre, recu } from '../utils/impression';

const PAR_PAGE = 50;
const STATUTS = [['tous', 'Tous'], ['reste', 'Non soldés'], ['solde', 'Soldés'], ['aucun', 'Aucun versement']];
const montantSaisi = (v) => v.replace(/\D/g, '').slice(0, 9);

function Etat({ e }) {
  if (!e.frais) return <span className="puce bg-slate-100 text-slate-600">Frais non définis</span>;
  if (!e.solde) return <span className="puce bg-emerald-100 text-emerald-800"><CircleCheck className="size-3.5" />Soldé</span>;
  return e.total_verse ? <span className="puce bg-amber-100 text-amber-800">En cours</span> : <span className="puce bg-red-100 text-red-700">Non payé</span>;
}

function Tuile({ icone: Icone, label, valeur, ton }) {
  return (
    <div className="carte flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:gap-3">
      <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${ton}`}><Icone className="size-5" /></span>
      <div className="min-w-0"><p className="text-xs font-medium text-slate-500">{label}</p><p className="text-base font-extrabold tabular-nums sm:text-lg text-slate-900">{valeur}</p></div>
    </div>
  );
}

/** Fiche de l'élève : on y enchaîne les versements jusqu'à solder la scolarité. */
function FicheEleve({ eleve, onClose, onChange, notifier }) {
  const [ops, setOps] = useState(null);
  const [montant, setMontant] = useState('');
  const [date, setDate] = useState(dateDuJour);
  const [imprimerRecu, setImprimerRecu] = useState(true);
  const [edition, setEdition] = useState(null);
  const [attente, setAttente] = useState(false);
  const [confirmer, fenetre] = useConfirmation();

  const cle = useMemo(() => ({ matricule: eleve.matricule, annee_scolaire: eleve.annee_scolaire, id_site: eleve.id_site }), [eleve.matricule, eleve.annee_scolaire, eleve.id_site]);
  const charger = useCallback(async () => {
    try { setOps(await api.get('/versements/operations', cle)); } catch (err) { setOps([]); notifier(messageErreur(err), 'error'); }
  }, [cle, notifier]);
  useEffect(() => { let actif = true; api.get('/versements/operations', cle).then((r) => actif && setOps(r)).catch((err) => actif && (setOps([]), notifier(messageErreur(err), 'error'))); return () => { actif = false; }; }, [cle, notifier]);

  const n = Number(montant) || 0;
  const trop = n > eleve.solde;

  const verser = async (e) => {
    e.preventDefault();
    if (!n || trop) return;
    const w = imprimerRecu ? ouvrirFenetre() : null;
    setAttente(true);
    try {
      const r = await api.post('/versements', { ...cle, montant_verse: n, date_verse: date });
      notifier(r.message, 'success');
      setMontant('');
      if (w) recu(w, r.data, eleve).catch((err) => notifier(err.message, 'warning'));
      await Promise.all([charger(), onChange()]);
    } catch (err) {
      w?.close();
      notifier(messageErreur(err), 'error');
    } finally { setAttente(false); }
  };

  const enregistrerEdition = async (e) => {
    e.preventDefault();
    setAttente(true);
    try {
      const r = await api.put(`/versements/${edition.id}`, { ...cle, num: edition.num, montant_verse: Number(edition.montant_verse), date_verse: edition.date_verse, type_verse: edition.type_verse });
      notifier(r.message, 'success');
      setEdition(null);
      await Promise.all([charger(), onChange()]);
    } catch (err) { notifier(messageErreur(err), 'error'); } finally { setAttente(false); }
  };

  const supprimer = async (op) => {
    if (!(await confirmer({ titre: 'Supprimer ce versement ?', message: `Versement n° ${op.num} de ${fcfa(op.montant_verse)} du ${dateFr(op.date_verse)}. Le reste à payer de ${eleve.nom} augmentera d'autant.` }))) return;
    try {
      const r = await api.del(`/versements/${op.id}`, { ...cle, num: op.num });
      notifier(r.message, 'success');
      await Promise.all([charger(), onChange()]);
    } catch (err) { notifier(messageErreur(err), 'error'); }
  };

  const document = (action) => action(ouvrirFenetre()).catch((err) => notifier(err.message, 'warning'));

  return (
    <Modale large titre={eleve.nom} sousTitre={`${eleve.matricule} · ${eleve.classe} · ${eleve.annee_scolaire}`} icone={Wallet} onClose={onClose}
      pied={<><Bouton icone={Printer} disabled={!ops} onClick={() => document((w) => etatEleve(w, eleve, ops))}>Imprimer l'état</Bouton><Bouton ton="primaire" onClick={onClose}>Fermer</Bouton></>}>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[['Frais', eleve.frais, 'text-slate-900'], ['Versé', eleve.total_verse, 'text-emerald-700'], ['Reste', eleve.solde, eleve.solde ? 'text-red-600' : 'text-emerald-700']].map(([l, v, c]) => (
          <div key={l} className="rounded-xl bg-slate-50 px-2 py-3"><p className="text-xs text-slate-500">{l}</p><p className={`text-base font-extrabold tabular-nums sm:text-xl ${c}`}>{fcfa(v)}</p></div>
        ))}
      </div>
      <div className="my-3"><Jauge taux={eleve.taux} /></div>
      {eleve.trop_percu > 0 && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Trop-perçu de {fcfa(eleve.trop_percu)} : vérifiez les versements ci-dessous.</p>}
      {eleve.report > 0 && <p className="mb-3 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800">{fcfa(eleve.report)} viennent de l'ancien récapitulatif, sans détail de versement.</p>}

      {!eleve.frais ? (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Aucun frais défini pour le niveau {eleve.niveau} : ajoutez-le dans « Frais scolarité » avant d'enregistrer un versement.</p>
      ) : eleve.solde > 0 ? (
        <form onSubmit={verser} className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
          <p className="mb-3 text-sm font-bold text-emerald-900">Nouveau versement ({(ops?.length ?? 0) + 1}{ops?.length ? 'ème' : 'er'})</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Champ label="Montant versé (F)" aide={trop ? <span className="font-semibold text-red-600">Il ne reste que {fcfa(eleve.solde)}</span> : n ? `Restera à payer : ${fcfa(eleve.solde - n)}` : null}>
              <input autoFocus inputMode="numeric" value={montant} onChange={(e) => setMontant(montantSaisi(e.target.value))} placeholder="0" className="champ text-lg font-bold tabular-nums" />
            </Champ>
            <Champ label="Date"><input type="date" required max={dateDuJour()} value={date} onChange={(e) => setDate(e.target.value)} className="champ" /></Champ>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className="puce border border-emerald-300 bg-white py-1.5 text-emerald-800 hover:bg-emerald-100" onClick={() => setMontant(String(eleve.solde))}>Tout solder · {fcfa(eleve.solde)}</button>
            <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={imprimerRecu} onChange={(e) => setImprimerRecu(e.target.checked)} className="size-4 accent-emerald-700" />Imprimer le reçu</label>
            <Bouton type="submit" ton="succes" icone={Banknote} attente={attente && !edition} disabled={!n || trop} className="w-full sm:ml-auto sm:w-auto">Enregistrer le versement</Bouton>
          </div>
        </form>
      ) : (
        <p className="flex items-center gap-2 rounded-2xl bg-emerald-50 p-4 font-semibold text-emerald-800"><CircleCheck className="size-5" />Scolarité soldée. Aucun versement n'est plus attendu.</p>
      )}

      <h3 className="mb-2 mt-5 flex items-center gap-2 text-sm font-bold text-slate-700"><History className="size-4" />Versements enregistrés</h3>
      {ops === null ? <Vide icone={Clock3}>Chargement…</Vide> : !ops.length ? <Vide icone={Banknote}>Aucun versement pour le moment.</Vide> : (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
          {ops.map((op) => (
            <li key={`${op.id}-${op.num}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold tabular-nums text-slate-900">{fcfa(op.montant_verse)} <span className="ml-1 text-xs font-medium text-slate-500">{op.type_verse}</span></p>
                <p className="text-xs text-slate-500">Reçu {op.num} · {dateFr(op.date_verse)} · {op.users} · reste {fcfa(op.reste_apres)}</p>
              </div>
              <div className="flex gap-1.5">
                <Bouton className="petit" icone={Printer} onClick={() => document((w) => recu(w, op, eleve))}>Reçu</Bouton>
                <Bouton className="petit" icone={Pencil} aria-label="Modifier" title="Modifier" onClick={() => setEdition({ ...op, montant_verse: String(op.montant_verse) })} />
                <Bouton className="petit" ton="danger" icone={Trash2} aria-label="Supprimer" title="Supprimer" onClick={() => supprimer(op)} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {edition && (
        <Modale titre={`Modifier le versement n° ${edition.num}`} icone={Pencil} onClose={() => setEdition(null)}>
          <form onSubmit={enregistrerEdition} className="space-y-3">
            <Champ label="Montant versé (F)"><input required inputMode="numeric" value={edition.montant_verse} onChange={(e) => setEdition({ ...edition, montant_verse: montantSaisi(e.target.value) })} className="champ" /></Champ>
            <Champ label="Type"><input required maxLength={50} value={edition.type_verse} onChange={(e) => setEdition({ ...edition, type_verse: e.target.value })} className="champ" /></Champ>
            <Champ label="Date"><input required type="date" value={String(edition.date_verse).slice(0, 10)} onChange={(e) => setEdition({ ...edition, date_verse: e.target.value })} className="champ" /></Champ>
            <div className="flex justify-end gap-2 pt-2"><Bouton onClick={() => setEdition(null)}>Annuler</Bouton><Bouton type="submit" ton="primaire" attente={attente}>Enregistrer</Bouton></div>
          </form>
        </Modale>
      )}
      {fenetre}
    </Modale>
  );
}

export default function Versements() {
  const [toast, setToast] = useState(null);
  const notifier = useCallback((message, type = 'info') => setToast({ message, type }), []);
  const [sites, setSites] = useState([]);
  const [filtres, setFiltres] = useState({ id_site: '', annee: ANNEE_ACTUELLE });
  const [classe, setClasse] = useState('');
  const [statut, setStatut] = useState('tous');
  const [recherche, setRecherche] = useState('');
  const [limite, setLimite] = useState(PAR_PAGE);
  const [eleves, setEleves] = useState(null);
  const [ouvert, setOuvert] = useState(null);

  useEffect(() => {
    api.get('/inscription/sites')
      .then((l) => { setSites(l); if (l.length) setFiltres((f) => ({ ...f, id_site: String(l[0].id) })); })
      .catch((err) => notifier(messageErreur(err), 'error'));
  }, [notifier]);

  const charger = useCallback(async () => {
    try { setEleves(await api.get('/versements/eleves', filtres)); } catch (err) { setEleves((e) => e || []); notifier(messageErreur(err), 'error'); }
  }, [filtres, notifier]);
  useEffect(() => {
    if (!filtres.id_site) return undefined;
    let actif = true;
    api.get('/versements/eleves', filtres).then((l) => actif && setEleves(l)).catch((err) => actif && (setEleves([]), notifier(messageErreur(err), 'error')));
    return () => { actif = false; };
  }, [filtres, notifier]);

  const filtrer = (f) => { setEleves(null); setClasse(''); setLimite(PAR_PAGE); setFiltres((x) => ({ ...x, ...f })); };
  const classes = useMemo(() => [...new Set((eleves || []).map((e) => e.classe))].sort((a, b) => a.localeCompare(b, 'fr')), [eleves]);
  const deLaClasse = useMemo(() => (eleves || []).filter((e) => !classe || e.classe === classe), [eleves, classe]);
  const total = (k) => deLaClasse.reduce((t, e) => t + e[k], 0);
  const visibles = useMemo(() => {
    const q = sansAccent(recherche);
    return deLaClasse.filter((e) => (!q || sansAccent(`${e.nom} ${e.matricule}`).includes(q))
      && (statut === 'tous' || (statut === 'solde' ? e.frais > 0 && !e.solde : statut === 'reste' ? e.solde > 0 : !e.total_verse)));
  }, [deLaClasse, recherche, statut]);
  const eleveOuvert = ouvert && eleves?.find((e) => e.id === ouvert);
  const attendu = total('frais');

  return (
    <div className="space-y-4">
      <Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} />
      <EnTetePage icone={Wallet} titre="Versements" sousTitre="Choisissez un élève et enregistrez autant de versements que nécessaire, jusqu'au solde">
        <Bouton icone={RefreshCw} onClick={charger}>Actualiser</Bouton>
        <Bouton icone={Printer} disabled={!deLaClasse.length}
          onClick={() => etatClasses(ouvrirFenetre(), deLaClasse, { annee: filtres.annee, site: sites.find((s) => String(s.id) === filtres.id_site)?.nom || '' }).catch((err) => notifier(err.message, 'warning'))}>
          État par classe
        </Bouton>
      </EnTetePage>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tuile icone={Users} label={classe || 'Toutes les classes'} valeur={`${deLaClasse.length} élève(s)`} ton="bg-sky-100 text-sky-700" />
        <Tuile icone={Banknote} label="Encaissé" valeur={fcfa(total('total_verse'))} ton="bg-emerald-100 text-emerald-700" />
        <Tuile icone={Clock3} label="Reste à encaisser" valeur={fcfa(total('solde'))} ton="bg-red-100 text-red-700" />
        <Tuile icone={TrendingUp} label="Taux de recouvrement" valeur={`${attendu ? ((1 - total('solde') / attendu) * 100).toFixed(1).replace('.', ',') : 0} %`} ton="bg-amber-100 text-amber-700" />
      </div>

      <div className="carte overflow-hidden">
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <select aria-label="Site" value={filtres.id_site} onChange={(e) => filtrer({ id_site: e.target.value })} className="champ">{sites.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}</select>
          <select aria-label="Année scolaire" value={filtres.annee} onChange={(e) => filtrer({ annee: e.target.value })} className="champ">{ANNEES.map((a) => <option key={a}>{a}</option>)}</select>
          <select aria-label="Classe" value={classe} onChange={(e) => { setClasse(e.target.value); setLimite(PAR_PAGE); }} className="champ"><option value="">Toutes les classes</option>{classes.map((c) => <option key={c}>{c}</option>)}</select>
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 size-4 text-slate-400" /><input value={recherche} onChange={(e) => { setRecherche(e.target.value); setLimite(PAR_PAGE); }} placeholder="Nom ou matricule…" className="champ pl-9" /></div>
          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
            {STATUTS.map(([k, l]) => <button key={k} type="button" aria-pressed={statut === k} onClick={() => { setStatut(k); setLimite(PAR_PAGE); }} className={`puce py-1.5 transition ${statut === k ? 'bg-marine text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{l}</button>)}
          </div>
        </div>
        {eleves === null ? <Vide icone={Clock3}>Chargement des élèves…</Vide> : !visibles.length ? <Vide icone={Users}>Aucun élève ne correspond à ces filtres.</Vide> : (
          <table className="table-liste">
            <thead><tr><th>Élève</th><th>Classe</th><th className="text-right">Frais</th><th className="text-right">Versé</th><th className="text-right">Reste</th><th>État</th><th /></tr></thead>
            <tbody>
              {visibles.slice(0, limite).map((e) => (
                <tr key={e.id}>
                  <td><div className="min-w-0"><p className="font-semibold text-slate-900">{e.nom}</p><p className="font-mono text-xs text-slate-500">{e.matricule}</p></div></td>
                  <td data-l="Classe">{e.classe}</td>
                  <td data-l="Frais" className="text-right tabular-nums">{fcfa(e.frais)}</td>
                  <td data-l="Versé" className="text-right tabular-nums"><div className="ml-auto w-28"><p className="font-semibold text-emerald-700">{fcfa(e.total_verse)}</p><Jauge taux={e.taux} /></div></td>
                  <td data-l="Reste" className="text-right font-bold tabular-nums text-slate-900">{fcfa(e.solde)}</td>
                  <td data-l="État"><Etat e={e} /></td>
                  <td><div className="flex w-full justify-end"><Bouton className="petit w-full md:w-auto" ton={e.solde ? 'succes' : 'clair'} icone={e.solde ? Plus : History} onClick={() => setOuvert(e.id)}>{e.solde ? 'Verser' : 'Détail'}</Bouton></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {visibles.length > limite && <div className="p-3 text-center"><Bouton onClick={() => setLimite(limite + PAR_PAGE)}>Afficher la suite ({visibles.length - limite})</Bouton></div>}
      </div>
      {eleveOuvert && <FicheEleve key={eleveOuvert.id} eleve={eleveOuvert} onClose={() => setOuvert(null)} onChange={charger} notifier={notifier} />}
    </div>
  );
}
