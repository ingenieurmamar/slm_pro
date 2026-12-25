import logo from '../assets/Logo_CPFPT_HINDA.jpg';
import { api, dateFr, nombre } from './api';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const STYLE = `
  * { box-sizing: border-box; }
  body { font-family: Arial, sans-serif; color: #0f172a; font-size: 12px; margin: 0; padding: 22px; }
  header { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid #17406b; padding-bottom: 10px; margin-bottom: 14px; }
  header img { width: 62px; height: 62px; border-radius: 50%; } header b { font-size: 17px; color: #17406b; } header p { margin: 2px 0; color: #475569; white-space: pre-line; }
  h1 { font-size: 17px; color: #17406b; margin: 0 0 10px; text-transform: uppercase; letter-spacing: .5px; } h2 { font-size: 13px; margin: 16px 0 6px; color: #17406b; }
  .infos { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 20px; margin-bottom: 12px; } .infos span { color: #64748b; }
  table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; } th { background: #eef3f9; font-size: 11px; }
  thead { display: table-header-group; } tr { break-inside: avoid; }
  .d { text-align: right; white-space: nowrap; } .fort td { font-weight: bold; background: #f8fafc; }
  .cachet { display: inline-block; margin-top: 12px; padding: 5px 16px; border: 3px solid #047857; color: #047857; font-weight: bold; font-size: 16px; letter-spacing: 3px; transform: rotate(-4deg); }
  .signes { display: flex; justify-content: space-between; margin-top: 34px; } .signes div { width: 40%; border-top: 1px solid #0f172a; text-align: center; padding-top: 4px; }`;

/** À appeler pendant le clic : sinon le navigateur bloque la fenêtre. */
export function ouvrirFenetre() {
  const w = window.open('', '_blank');
  w?.document.write('<p style="font-family:sans-serif;padding:24px">Préparation du document…</p>');
  return w;
}

let entete;
async function chargerEntete() {
  entete ??= await api.get('/inscription/entete').catch(() => null);
  return entete || {};
}

export async function imprimer(w, titre, corps, papier = 'A4') {
  if (!w) throw new Error("Le navigateur a bloqué la fenêtre d'impression : autorisez les fenêtres pour ce site.");
  const e = await chargerEntete();
  w.document.open();
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(titre)}</title>
    <style>@page { size: ${papier}; margin: 8mm; } ${STYLE}</style></head><body>
    <header><img src="${new URL(logo, location.origin).href}" alt=""><div><b>${esc(e.nom_ecole || 'CPFPT/HINDA')}</b><p>${esc(e.adresse_ecole || '')}</p></div></header>
    ${corps}</body></html>`);
  w.document.close();
  const lancer = () => setTimeout(() => { w.focus(); w.print(); }, 150);
  if (w.document.readyState === 'complete') lancer(); else w.addEventListener('load', lancer, { once: true });
}

const infos = (e, plus = []) => `<div class="infos">${[
  ['Élève', e.nom], ['Matricule', e.matricule], ['Classe', e.classe], ['Année scolaire', e.annee_scolaire], ...plus,
].map(([l, v]) => `<div><span>${l} :</span> <b>${esc(v || '—')}</b></div>`).join('')}</div>`;

export const recu = (w, op, eleve) => imprimer(w, `Reçu ${op.num}`, `
  <h1>Reçu de versement n° ${esc(op.num)}</h1>
  ${infos({ ...eleve, classe: op.classe || eleve.classe }, [['Date', `${dateFr(op.date_verse)} ${op.heure_verse || ''}`], ['Caissier', op.users]])}
  <table><tr><th>Type</th><td class="d">${esc(op.type_verse)}</td></tr>
  <tr><th>Frais de scolarité</th><td class="d">${nombre(op.frais ?? op.frais_scolarite)} F</td></tr>
  <tr><th>Reste avant ce versement</th><td class="d">${nombre(op.reste_avant ?? op.solde_ant)} F</td></tr>
  <tr class="fort"><td>Montant versé</td><td class="d">${nombre(op.montant_verse)} F</td></tr>
  <tr class="fort"><td>Reste à payer</td><td class="d">${nombre(op.reste_apres)} F</td></tr></table>
  ${Number(op.reste_apres) === 0 ? '<div class="cachet">SOLDÉ</div>' : ''}
  <div class="signes"><div>L'élève / le parent</div><div>Le caissier</div></div>`, 'A5');

export const etatEleve = (w, eleve, ops) => imprimer(w, `Versements ${eleve.matricule}`, `
  <h1>État des versements</h1>${infos(eleve, [['Frais', `${nombre(eleve.frais)} F`], ['Total versé', `${nombre(eleve.total_verse)} F`], ['Reste à payer', `${nombre(eleve.solde)} F`]])}
  <table><thead><tr><th>N°</th><th>Date</th><th>Type</th><th>Caissier</th><th class="d">Montant</th><th class="d">Reste</th></tr></thead><tbody>
  ${[...ops].reverse().map((o) => `<tr><td>${esc(o.num)}</td><td>${dateFr(o.date_verse)}</td><td>${esc(o.type_verse)}</td><td>${esc(o.users)}</td><td class="d">${nombre(o.montant_verse)}</td><td class="d">${nombre(o.reste_apres)}</td></tr>`).join('') || '<tr><td colspan="6">Aucun versement</td></tr>'}
  </tbody></table>${eleve.frais > 0 && eleve.solde === 0 ? '<div class="cachet">SOLDÉ</div>' : ''}`);

export function etatClasses(w, eleves, { annee, site }) {
  const groupes = new Map();
  eleves.forEach((e) => groupes.set(e.classe, [...(groupes.get(e.classe) || []), e]));
  const total = (l, k) => nombre(l.reduce((t, e) => t + Number(e[k] || 0), 0));
  const v = (e, i) => nombre(i < 3 ? e.versements[i] : e.versements.slice(3).reduce((a, b) => a + b, 0));
  return imprimer(w, `État des versements ${annee}`, `<h1>État des versements par classe</h1>
    <div class="infos"><div><span>Année scolaire :</span> <b>${esc(annee)}</b></div><div><span>Site :</span> <b>${esc(site)}</b></div></div>
    ${[...groupes].map(([c, l]) => `<h2>${esc(c)} — ${l.length} élève(s)</h2><table><thead><tr><th>Matricule</th><th>Nom</th><th class="d">Frais</th><th class="d">V1</th><th class="d">V2</th><th class="d">V3</th><th class="d">V4 et +</th><th class="d">Versé</th><th class="d">Reste</th></tr></thead><tbody>
    ${l.map((e) => `<tr><td>${esc(e.matricule)}</td><td>${esc(e.nom)}</td><td class="d">${nombre(e.frais)}</td>${[0, 1, 2, 3].map((i) => `<td class="d">${v(e, i)}</td>`).join('')}<td class="d">${nombre(e.total_verse)}</td><td class="d">${nombre(e.solde)}</td></tr>`).join('')}
    <tr class="fort"><td colspan="2">Total ${esc(c)}</td><td class="d">${total(l, 'frais')}</td><td colspan="4"></td><td class="d">${total(l, 'total_verse')}</td><td class="d">${total(l, 'solde')}</td></tr></tbody></table>`).join('') || '<p>Aucun élève.</p>'}
    <h2>Total général — Frais : ${total(eleves, 'frais')} F · Versé : ${total(eleves, 'total_verse')} F · Reste : ${total(eleves, 'solde')} F</h2>`, 'A4 landscape');
}
