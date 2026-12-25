import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, GraduationCap, Pencil, Plus, School, Search, Trash2, Users } from 'lucide-react';
import Toast from '../components/Toast';
import { Bouton, Champ, EnTetePage, Modale, Vide, useConfirmation } from '../components/ui';
import { api, messageErreur, sansAccent } from '../utils/api';

const VIDE = { classe: '', niveau: '', classe_suiv: '', niv_suiv: '', unite: '', unite_suiv: '' };

export default function Classes() {
  const [toast, setToast] = useState(null);
  const notifier = useCallback((message, type) => setToast({ message, type }), []);
  const [classes, setClasses] = useState(null);
  const [niveaux, setNiveaux] = useState([]);
  const [recherche, setRecherche] = useState('');
  const [form, setForm] = useState(null); // { ...champs, origine }
  const [attente, setAttente] = useState(false);
  const [confirmer, fenetre] = useConfirmation();

  const charger = useCallback(() => Promise.all([api.get('/classes'), api.get('/inscription/niveaux')])
    .then(([c, n]) => { setClasses(c); setNiveaux(n); })
    .catch((err) => { setClasses((x) => x || []); notifier(messageErreur(err), 'error'); }), [notifier]);
  useEffect(() => { charger(); }, [charger]);

  const groupes = useMemo(() => {
    const q = sansAccent(recherche);
    const m = new Map();
    (classes || []).filter((c) => !q || sansAccent(`${c.classe} ${c.niveau}`).includes(q)).forEach((c) => m.set(c.niveau, [...(m.get(c.niveau) || []), c]));
    return [...m];
  }, [classes, recherche]);

  const occupee = form?.origine?.nb_eleves > 0;
  const champ = (k) => ({ value: form[k] ?? '', maxLength: 50, className: 'champ', onChange: (e) => setForm({ ...form, [k]: e.target.value }) });
  const choisirSuivante = (e) => {
    const c = classes.find((x) => x.classe === e.target.value);
    setForm({ ...form, classe_suiv: e.target.value, niv_suiv: c ? c.niveau : form.niv_suiv });
  };

  const enregistrer = async (e) => {
    e.preventDefault();
    const { origine, ...champs } = form;
    setAttente(true);
    try {
      const r = origine
        ? await api.put('/classes', { ...champs, ancienne_classe: origine.classe, ancien_niveau: origine.niveau })
        : await api.post('/classes', champs);
      notifier(r.message, 'success');
      setForm(null);
      await charger();
    } catch (err) { notifier(messageErreur(err), 'error'); } finally { setAttente(false); }
  };

  const supprimer = async (c) => {
    if (!(await confirmer({ titre: `Supprimer la classe « ${c.classe} » ?`, message: 'La classe disparaîtra des listes de choix.' }))) return;
    try {
      const r = await api.del('/classes', { classe: c.classe, niveau: c.niveau });
      notifier(r.message, 'success');
      await charger();
    } catch (err) { notifier(messageErreur(err), 'error'); }
  };

  return (
    <div className="space-y-4">
      <Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} />
      <EnTetePage icone={School} titre="Classes" sousTitre={classes ? `${classes.length} classe(s), par niveau` : 'Chargement…'}>
        <Bouton ton="primaire" icone={Plus} onClick={() => setForm({ ...VIDE })}>Nouvelle classe</Bouton>
      </EnTetePage>
      <div className="relative max-w-sm"><Search className="pointer-events-none absolute left-3 top-3 size-4 text-slate-400" /><input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher une classe ou un niveau…" className="champ pl-9" /></div>

      {classes && !groupes.length && <div className="carte"><Vide icone={School}>Aucune classe{recherche ? ' trouvée' : ' : ajoutez la première'}.</Vide></div>}
      {groupes.map(([niveau, liste]) => (
        <section key={niveau}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-600"><GraduationCap className="size-4 text-ambre" />{niveau}<span className="puce bg-slate-200 text-slate-600">{liste.length}</span></h3>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {liste.map((c) => (
              <article key={`${c.classe}|${c.niveau}`} className="carte p-4 transition hover:-translate-y-0.5 hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-base font-bold text-slate-900">{c.classe}</p>
                  <div className="flex gap-1.5">
                    <Bouton className="petit" icone={Pencil} aria-label={`Modifier ${c.classe}`} title="Modifier" onClick={() => setForm({ ...c, origine: c })} />
                    <Bouton className="petit" ton="danger" icone={Trash2} aria-label={`Supprimer ${c.classe}`} title="Supprimer" onClick={() => supprimer(c)} />
                  </div>
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500"><ArrowRight className="size-3.5" />{c.classe_suiv ? `Classe suivante : ${c.classe_suiv}` : 'Pas de classe suivante'}</p>
                <div className="mt-3 flex gap-2">
                  <span className="puce bg-sky-100 text-sky-800"><Users className="size-3.5" />{c.nb_eleves} inscription(s)</span>
                  <span className="puce bg-amber-100 text-amber-800"><BookOpen className="size-3.5" />{c.nb_matieres} matière(s)</span>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}

      {form && (
        <Modale titre={form.origine ? `Modifier « ${form.origine.classe} »` : 'Nouvelle classe'} icone={School} onClose={() => !attente && setForm(null)}>
          <form onSubmit={enregistrer} className="grid gap-3 sm:grid-cols-2">
            {occupee && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 sm:col-span-2">Des élèves sont inscrits dans cette classe : son nom et son niveau restent fixes.</p>}
            <Champ label="Classe *"><input autoFocus={!occupee} required disabled={occupee} placeholder="Ex. 1ère année Électricité" {...champ('classe')} /></Champ>
            <Champ label="Niveau *" aide={occupee ? null : 'Choisissez ou écrivez un nouveau niveau'}><input required disabled={occupee} list="niveaux" placeholder="Ex. Moyen" {...champ('niveau')} /></Champ>
            <Champ label="Classe suivante" aide="Proposée à la réinscription"><input list="classes" {...champ('classe_suiv')} onChange={choisirSuivante} /></Champ>
            <Champ label="Niveau suivant"><input list="niveaux" placeholder={form.niveau} {...champ('niv_suiv')} /></Champ>
            <Champ label="Unité"><input {...champ('unite')} /></Champ>
            <Champ label="Unité suivante"><input {...champ('unite_suiv')} /></Champ>
            <datalist id="niveaux">{niveaux.map((n) => <option key={n} value={n} />)}</datalist>
            <datalist id="classes">{[...new Set((classes || []).map((c) => c.classe))].map((c) => <option key={c} value={c} />)}</datalist>
            <div className="flex justify-end gap-2 pt-2 sm:col-span-2"><Bouton onClick={() => setForm(null)}>Annuler</Bouton><Bouton type="submit" ton="primaire" attente={attente}>{form.origine ? 'Enregistrer' : 'Ajouter la classe'}</Bouton></div>
          </form>
        </Modale>
      )}
      {fenetre}
    </div>
  );
}
