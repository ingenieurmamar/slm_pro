import { useEffect, useState } from 'react';
import { Banknote, CircleAlert, RefreshCw, TrendingUp, UserPlus, Users } from 'lucide-react';
import logo from '../assets/Logo_CPFPT_HINDA.jpg';
import { Jauge } from '../components/ui';
import { api, fcfa, messageErreur, nombre } from '../utils/api';
import { ANNEE_ACTUELLE, ANNEES } from '../utils/annees';

const pct = (t) => `${Number(t || 0).toFixed(1).replace('.', ',')} %`;

function Bandeau({ nom, children }) {
  const h = new Date().getHours();
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-nuit via-marine to-azur p-6 text-white shadow-xl shadow-marine/20 sm:p-8">
      <img src={logo} alt="" className="absolute -bottom-10 -right-8 size-48 rounded-full opacity-15" />
      <p className="text-sm text-sky-100">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
      <h2 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{h < 18 ? 'Bonjour' : 'Bonsoir'} {nom}</h2>
      <div className="relative mt-4">{children}</div>
    </div>
  );
}

function Raccourcis({ menus, ouvrir }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {menus.map((m) => (
        <button key={m.id} type="button" onClick={() => ouvrir(m.id)} className="carte group flex items-center gap-3 p-4 text-left transition hover:-translate-y-0.5 hover:border-azur hover:shadow-md">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-marine/10 text-marine transition group-hover:bg-marine group-hover:text-white"><m.icone className="size-5" /></span>
          <span className="text-sm font-semibold text-slate-800">{m.label}</span>
        </button>
      ))}
    </div>
  );
}

function Carte({ icone: Icone, ton, label, valeur, detail }) {
  return (
    <div className="carte p-5">
      <div className="flex items-center justify-between"><p className="text-sm font-medium text-slate-500">{label}</p><span className={`grid size-9 place-items-center rounded-xl ${ton}`}><Icone className="size-4.5" /></span></div>
      <p className="mt-2 text-2xl font-extrabold tabular-nums tracking-tight text-slate-900">{valeur}</p>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
    </div>
  );
}

function Parite({ titre, g }) {
  const total = (g?.filles || 0) + (g?.garcons || 0);
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-sm"><span className="font-semibold text-slate-700">{titre}</span><span className="tabular-nums text-slate-500">{nombre(total)}</span></div>
      <div className="flex h-3 overflow-hidden rounded-full bg-slate-200">{total > 0 && <><div className="bg-pink-500" style={{ width: `${g.tauxFilles}%` }} /><div className="bg-azur" style={{ width: `${g.tauxGarcons}%` }} /></>}</div>
      <div className="mt-1.5 flex justify-between text-xs text-slate-600"><span><i className="mr-1.5 inline-block size-2 rounded-full bg-pink-500" />Filles {nombre(g?.filles)} ({pct(g?.tauxFilles)})</span><span><i className="mr-1.5 inline-block size-2 rounded-full bg-azur" />Garçons {nombre(g?.garcons)} ({pct(g?.tauxGarcons)})</span></div>
    </div>
  );
}

export default function Accueil({ nom, isAdmin, menus, ouvrir }) {
  const [annee, setAnnee] = useState(ANNEE_ACTUELLE);
  const [stats, setStats] = useState(null);
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    if (!isAdmin) return undefined;
    let actif = true;
    const charger = () => {
      if (document.hidden) return;
      api.get('/inscription/stats-accueil', { annee })
        .then((s) => { if (actif) { setStats(s); setErreur(''); } })
        .catch((err) => actif && setErreur(messageErreur(err)));
    };
    charger();
    const t = setInterval(charger, 60000);
    return () => { actif = false; clearInterval(t); };
  }, [isAdmin, annee]);

  if (!isAdmin) {
    return <div className="space-y-4"><Bandeau nom={nom}><p className="text-sm text-sky-100">Choisissez une rubrique pour commencer.</p></Bandeau><Raccourcis menus={menus} ouvrir={ouvrir} /></div>;
  }

  const v = stats?.versements;
  return (
    <div className="space-y-4">
      <Bandeau nom={nom}>
        <label className="flex items-center gap-2 text-sm">Année scolaire
          <select value={annee} onChange={(e) => setAnnee(e.target.value)} className="rounded-lg border border-white/25 bg-white/15 px-3 py-1.5 font-semibold text-white [&>option]:text-slate-900">{ANNEES.map((a) => <option key={a}>{a}</option>)}</select>
        </label>
      </Bandeau>
      {erreur && <p role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><CircleAlert className="size-4" />{erreur}</p>}
      <div className={`space-y-4 transition-opacity ${stats && stats.annee_scolaire !== annee ? 'opacity-50' : ''}`}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Carte icone={UserPlus} ton="bg-sky-100 text-sky-700" label="Élèves inscrits" valeur={stats ? nombre(stats.inscription.total) : '…'} detail={`dont ${nombre(stats?.reinscription.total)} réinscrits`} />
          <Carte icone={Banknote} ton="bg-emerald-100 text-emerald-700" label="Encaissé" valeur={v ? fcfa(v.montantTotal) : '…'} detail={`${nombre(v?.nbTotal)} versement(s)`} />
          <Carte icone={RefreshCw} ton="bg-red-100 text-red-700" label="Reste à encaisser" valeur={v ? fcfa(v.resteTotal) : '…'} detail={`sur ${fcfa(v?.fraisTotal)} attendus`} />
          <Carte icone={TrendingUp} ton="bg-amber-100 text-amber-700" label="Taux de recouvrement" valeur={v ? pct(v.tauxGlobal) : '…'} detail={`Année ${annee}`} />
        </div>
        <div className="grid gap-4 xl:grid-cols-5">
          <section className="carte overflow-hidden xl:col-span-3">
            <h3 className="px-5 pt-5 text-sm font-bold text-slate-900">Par niveau</h3>
            <table className="table-liste mt-3">
              <thead><tr><th>Niveau</th><th className="text-right">Inscrits</th><th className="text-right">Réinscrits</th><th className="text-right">Encaissé</th><th className="w-36">Taux</th></tr></thead>
              <tbody>{(stats?.niveaux || []).map((n) => (
                <tr key={n}>
                  <td data-l="Niveau" className="font-semibold">{n}</td>
                  <td data-l="Inscrits" className="text-right tabular-nums">{nombre(stats.inscription.parNiveau[n])}</td>
                  <td data-l="Réinscrits" className="text-right tabular-nums">{nombre(stats.reinscription.parNiveau[n])}</td>
                  <td data-l="Encaissé" className="text-right tabular-nums">{fcfa(v.parNiveau[n].totalVerse)}</td>
                  <td data-l="Taux"><div className="w-28"><p className="mb-1 text-xs font-semibold tabular-nums">{pct(v.parNiveau[n].taux)}</p><Jauge taux={v.parNiveau[n].taux} /></div></td>
                </tr>))}</tbody>
            </table>
          </section>
          <section className="carte space-y-5 p-5 xl:col-span-2">
            <h3 className="text-sm font-bold text-slate-900">Filles et garçons</h3>
            <Parite titre="Inscrits" g={stats?.genreInscrits} />
            <Parite titre="Réinscrits" g={stats?.genreReinscrits} />
            <p className="flex items-center gap-2 border-t border-slate-100 pt-4 text-sm text-slate-600"><Users className="size-4" />{nombre(stats?.utilisateurs.actifs)} utilisateur(s) actif(s), {nombre(stats?.utilisateurs.nonActifs)} inactif(s)</p>
          </section>
        </div>
      </div>
      <Raccourcis menus={menus} ouvrir={ouvrir} />
    </div>
  );
}
