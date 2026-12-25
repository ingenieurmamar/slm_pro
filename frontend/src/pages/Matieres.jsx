import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import Toast from '../components/Toast';
import { Bouton, Champ, EnTetePage, Modale, Vide, useConfirmation } from '../components/ui';
import { api, messageErreur, sansAccent } from '../utils/api';

const CATEGORIES = ['Science', 'Technologie', 'Litterature', 'Autre'];
const TONS = { science: 'bg-sky-100 text-sky-800', technologie: 'bg-amber-100 text-amber-800', litterature: 'bg-violet-100 text-violet-800' };

export default function Matieres() {
  const [toast, setToast] = useState(null);
  const notifier = useCallback((message, type) => setToast({ message, type }), []);
  const [classes, setClasses] = useState([]);
  const [matieres, setMatieres] = useState(null);
  const [classe, setClasse] = useState('');
  const [categorie, setCategorie] = useState('');
  const [recherche, setRecherche] = useState('');
  const [form, setForm] = useState(null); // ajout : classes[] ; modification : origine
  const [attente, setAttente] = useState(false);
  const [confirmer, fenetre] = useConfirmation();

  const charger = useCallback(() => Promise.all([api.get('/repartition'), api.get('/inscription/classes')])
    .then(([m, c]) => { setMatieres(m); setClasses([...new Set(c.map((x) => String(x.classe).trim()))]); })
    .catch((err) => { setMatieres((x) => x || []); notifier(messageErreur(err), 'error'); }), [notifier]);
  useEffect(() => { charger(); }, [charger]);

  const visibles = useMemo(() => {
    const q = sansAccent(recherche);
    return (matieres || []).filter((m) => (!classe || sansAccent(m.classe) === sansAccent(classe))
      && (!categorie || sansAccent(m.categorie || 'Autre') === sansAccent(categorie))
      && (!q || sansAccent(`${m.matiere} ${m.classe}`).includes(q)));
  }, [matieres, classe, categorie, recherche]);
  const noms = useMemo(() => [...new Set((matieres || []).map((m) => m.matiere))].sort((a, b) => a.localeCompare(b, 'fr')), [matieres]);
  const totalCoef = visibles.reduce((t, m) => t + (Number(m.coef) || 0), 0);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const basculer = (c) => setForm({ ...form, classes: form.classes.includes(c) ? form.classes.filter((x) => x !== c) : [...form.classes, c] });
  const modifier = (m) => setForm({ origine: m, classe: m.classe, matiere: m.matiere, coef: m.coef ?? '', ordres: m.ordres ?? '', categorie: CATEGORIES.find((c) => sansAccent(c) === sansAccent(m.categorie)) || 'Autre' });

  const enregistrer = async (e) => {
    e.preventDefault();
    const { origine, ...champs } = form;
    if (!origine && !champs.classes.length) { notifier('Choisissez au moins une classe.', 'error'); return; }
    setAttente(true);
    try {
      const r = origine
        ? await api.put('/repartition', { ...champs, ancienne_classe: origine.classe, ancienne_matiere: origine.matiere })
        : await api.post('/repartition', champs);
      notifier(r.message, 'success');
      setForm(null);
      await charger();
    } catch (err) { notifier(messageErreur(err), 'error'); } finally { setAttente(false); }
  };

  const supprimer = async (m) => {
    const notes = Number(m.nb_notes) ? ` ${m.nb_notes} note(s) déjà saisies sont conservées et resteront sur les bulletins.` : '';
    if (!(await confirmer({ titre: `Supprimer « ${m.matiere} » ?`, message: `La matière sera retirée de la classe ${m.classe}.${notes}` }))) return;
    try {
      const r = await api.del('/repartition', { classe: m.classe, matiere: m.matiere });
      notifier(r.message, 'success');
      await charger();
    } catch (err) { notifier(messageErreur(err), 'error'); }
  };

  return (
    <div className="space-y-4">
      <Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} />
      <EnTetePage icone={BookOpen} titre="Matières" sousTitre="Matières, coefficients et ordre du bulletin, classe par classe">
        <Bouton ton="primaire" icone={Plus} onClick={() => setForm({ classes: classe ? [classe] : [], matiere: '', coef: '1', ordres: '', categorie: 'Science' })}>Nouvelle matière</Bouton>
      </EnTetePage>

      <div className="carte overflow-hidden">
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-3">
          <select aria-label="Classe" value={classe} onChange={(e) => setClasse(e.target.value)} className="champ"><option value="">Toutes les classes</option>{classes.map((c) => <option key={c}>{c}</option>)}</select>
          <select aria-label="Catégorie" value={categorie} onChange={(e) => setCategorie(e.target.value)} className="champ"><option value="">Toutes les catégories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 size-4 text-slate-400" /><input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher une matière…" className="champ pl-9" /></div>
        </div>
        {matieres === null ? <Vide icone={BookOpen}>Chargement…</Vide> : !visibles.length ? <Vide icone={BookOpen}>Aucune matière{classe ? ` pour ${classe}` : ''}.</Vide> : (
          <table className="table-liste">
            <thead><tr><th className="w-20">Ordre</th><th>Matière</th><th>Classe</th><th>Coefficient</th><th>Catégorie</th><th /></tr></thead>
            <tbody>
              {visibles.map((m) => (
                <tr key={`${m.classe}|${m.matiere}`}>
                  <td data-l="Ordre" className="tabular-nums text-slate-500">{m.ordres ?? '—'}</td>
                  <td data-l="Matière" className="font-semibold text-slate-900">{m.matiere}</td>
                  <td data-l="Classe">{m.classe}</td>
                  <td data-l="Coefficient" className="font-semibold tabular-nums">{m.coef ?? '—'}</td>
                  <td data-l="Catégorie"><span className={`puce ${TONS[sansAccent(m.categorie)] || 'bg-slate-100 text-slate-700'}`}>{m.categorie || 'Autre'}</span></td>
                  <td><div className="flex w-full justify-end gap-1.5">
                    <Bouton className="petit" icone={Pencil} onClick={() => modifier(m)}>Modifier</Bouton>
                    <Bouton className="petit" ton="danger" icone={Trash2} onClick={() => supprimer(m)}>Supprimer</Bouton>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {visibles.length > 0 && <p className="bg-slate-50 px-4 py-2.5 text-right text-xs font-semibold text-slate-600">{visibles.length} matière(s){classe && ` · total des coefficients : ${String(totalCoef).replace('.', ',')}`}</p>}
      </div>

      {form && (
        <Modale titre={form.origine ? `Modifier « ${form.origine.matiere} »` : 'Nouvelle matière'} icone={BookOpen} onClose={() => !attente && setForm(null)}>
          <form onSubmit={enregistrer} className="grid gap-3 sm:grid-cols-2">
            <Champ label="Matière *" className="sm:col-span-2" aide={Number(form.origine?.nb_notes) > 0 ? `${form.origine.nb_notes} note(s) suivront le nouveau nom.` : null}>
              <input autoFocus required maxLength={50} list="matieres" value={form.matiere} onChange={set('matiere')} placeholder="Ex. Dessin technique" className="champ" />
            </Champ>
            <datalist id="matieres">{noms.map((n) => <option key={n} value={n} />)}</datalist>
            {form.origine ? (
              <Champ label="Classe *" className="sm:col-span-2"><select value={form.classe} onChange={set('classe')} className="champ" disabled={Number(form.origine.nb_notes) > 0}>{[...new Set([form.origine.classe, ...classes])].map((c) => <option key={c}>{c}</option>)}</select></Champ>
            ) : (
              <fieldset className="sm:col-span-2">
                <legend className="mb-1 text-xs font-semibold text-slate-600">Classes * ({form.classes.length} choisie{form.classes.length > 1 ? 's' : ''})</legend>
                <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto rounded-xl border border-slate-200 p-3">
                  {classes.map((c) => <button key={c} type="button" aria-pressed={form.classes.includes(c)} onClick={() => basculer(c)} className={`puce border py-1.5 ${form.classes.includes(c) ? 'border-marine bg-marine text-white' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}>{c}</button>)}
                  {!classes.length && <span className="text-sm text-slate-500">Ajoutez d'abord une classe dans « Classes ».</span>}
                </div>
              </fieldset>
            )}
            <Champ label="Coefficient"><input type="number" min="0" step="0.5" value={form.coef} onChange={set('coef')} className="champ" /></Champ>
            <Champ label="Ordre sur le bulletin" aide={form.origine ? null : 'Vide : à la suite'}><input type="number" min="1" step="1" value={form.ordres} onChange={set('ordres')} className="champ" /></Champ>
            <Champ label="Catégorie" className="sm:col-span-2"><select value={form.categorie} onChange={set('categorie')} className="champ">{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Champ>
            <div className="flex justify-end gap-2 pt-2 sm:col-span-2"><Bouton onClick={() => setForm(null)}>Annuler</Bouton><Bouton type="submit" ton="primaire" attente={attente}>{form.origine ? 'Enregistrer' : 'Ajouter'}</Bouton></div>
          </form>
        </Modale>
      )}
      {fenetre}
    </div>
  );
}
