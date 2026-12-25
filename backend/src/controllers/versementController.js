import { pool } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';
import { journaliser } from '../utils/schema.js';
import { chargerEleve, ordinal, situation, synchroniser } from '../utils/solde.js';

const txt = (v) => String(v ?? '').trim();
const fcfa = (n) => `${Number(n || 0).toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ')} F`;

function lireMontant(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) {
    throw new AppError('Le montant versé doit être un entier strictement positif.', 400);
  }
  return n;
}

function lireDate(v) {
  const s = txt(v);
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new AppError('Date de versement invalide.', 400);
  return s;
}

/** Date et heure du Niger, quel que soit le fuseau du serveur. */
function maintenant() {
  const [date, heure] = new Date().toLocaleString('sv-SE', { timeZone: 'Africa/Niamey' }).split(' ');
  return { date, heure };
}

/** Une seule écriture de versement à la fois : numéros uniques et pas de double paiement. */
async function transaction(action) {
  const conn = await pool.getConnection();
  let verrou = false;
  try {
    const [[r]] = await conn.query("SELECT GET_LOCK('slm_versement', 10) AS ok");
    verrou = Number(r.ok) === 1;
    if (!verrou) throw new AppError('Un autre versement est en cours : réessayez.', 409);
    await conn.beginTransaction();
    const resultat = await action(conn);
    await conn.commit();
    return resultat;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    if (verrou) await conn.query("SELECT RELEASE_LOCK('slm_versement')").catch(() => {});
    conn.release();
  }
}

// GET /api/versements/eleves?annee=&id_site=&classe= : tous les élèves avec leur situation réelle
export async function listerElevesVersement(req, res, next) {
  try {
    const annee = txt(req.query.annee_scolaire ?? req.query.annee);
    const site = txt(req.query.id_site);
    const classe = txt(req.query.classe);
    if (!annee) throw new AppError("L'année scolaire est obligatoire.", 400);

    const cond = ['TRIM(c.annee_scolaire) = ?'];
    const params = [annee];
    if (site) { cond.push('TRIM(c.id_site) = ?'); params.push(site); }
    if (classe) { cond.push('TRIM(c.classe) = ?'); params.push(classe); }

    const [[eleves], [ops], [recaps], [tarifs]] = await Promise.all([
      pool.query(
        `SELECT c.id, c.matricule, c.nom, c.genre, c.classe, c.niveau, c.annee_scolaire, c.id_site, c.tel, c.frais, c.statut
         FROM composant c WHERE ${cond.join(' AND ')} ORDER BY c.classe, c.nom`, params),
      pool.query(
        `SELECT matricule, id_site, montant_verse, date_verse FROM versement
         WHERE TRIM(annee_scolaire) = ? ORDER BY date_verse, num, id`, [annee]),
      pool.query('SELECT matricule, id_site, total_verse FROM recap WHERE TRIM(annee_scolaire) = ?', [annee]),
      pool.query('SELECT niveau, frais FROM scolarite WHERE TRIM(annee_scolaire) = ?', [annee]),
    ]);

    const k = (r) => `${txt(r.matricule)}|${txt(r.id_site)}`.toLowerCase();
    const parEleve = new Map();
    for (const o of ops) {
      if (!parEleve.has(k(o))) parEleve.set(k(o), []);
      parEleve.get(k(o)).push(o);
    }
    const recapTotal = new Map(recaps.map((r) => [k(r), Number(r.total_verse) || 0]));
    const tarif = new Map(tarifs.map((t) => [txt(t.niveau).toLowerCase(), Number(t.frais) || 0]));

    res.json(eleves.map((e) => {
      const liste = parEleve.get(k(e)) || [];
      const montants = liste.map((o) => Number(o.montant_verse) || 0);
      const detail = montants.reduce((a, b) => a + b, 0);
      const verse = Math.max(detail, recapTotal.get(k(e)) || 0);
      const frais = Number(e.frais) || tarif.get(txt(e.niveau).toLowerCase()) || 0;
      return {
        ...e,
        frais,
        versements: montants,
        nb_versements: liste.length,
        dernier_versement: liste.at(-1)?.date_verse || null,
        report: verse - detail,
        total_verse: verse,
        solde: Math.max(0, frais - verse),
        trop_percu: Math.max(0, verse - frais),
        taux: frais > 0 ? Number(Math.min(100, (verse / frais) * 100).toFixed(1)) : 0,
      };
    }));
  } catch (err) {
    next(err);
  }
}

// GET /api/versements/operations?matricule=...&annee=...&id_site=...
export async function listerOperationsVersement(req, res, next) {
  try {
    const { matricule, annee, annee_scolaire, id_site } = req.query;
    const cond = [];
    const params = [];
    for (const [col, val] of [['matricule', matricule], ['annee_scolaire', annee_scolaire ?? annee], ['id_site', id_site]]) {
      if (txt(val)) { cond.push(`TRIM(${col}) = ?`); params.push(txt(val)); }
    }
    const [rows] = await pool.query(
      `SELECT * FROM versement${cond.length ? ` WHERE ${cond.join(' AND ')}` : ''}
       ORDER BY date_verse ASC, num ASC, id ASC`, params);

    // reste avant / après chaque versement, dans l'ordre des paiements
    if (txt(matricule) && txt(annee_scolaire ?? annee)) {
      const conn = await pool.getConnection();
      try {
        const eleve = await chargerEleve(conn, { matricule, annee: annee_scolaire ?? annee, site: id_site });
        const s = await situation(conn, eleve);
        let cumul = s.report;
        rows.forEach((r, i) => {
          r.rang = i + 1;
          r.frais = s.frais;
          r.reste_avant = Math.max(0, s.frais - cumul);
          cumul += Number(r.montant_verse) || 0;
          r.reste_apres = Math.max(0, s.frais - cumul);
        });
      } catch (err) {
        if (!(err instanceof AppError)) throw err; // élève supprimé : on montre quand même les versements
      } finally {
        conn.release();
      }
    }
    res.json(rows.reverse());
  } catch (err) {
    next(err);
  }
}

// POST /api/versements : autant de versements que nécessaire, jusqu'à solder la scolarité
export async function creerVersement(req, res, next) {
  try {
    const { matricule, id_site } = req.body;
    const annee = txt(req.body.annee_scolaire);
    if (!txt(matricule) || !annee) {
      throw new AppError('Le matricule et l’année scolaire sont obligatoires.', 400);
    }
    const montant = lireMontant(req.body.montant_verse);
    const date = lireDate(req.body.date_verse);

    const r = await transaction(async (conn) => {
      const eleve = await chargerEleve(conn, { matricule, annee, site: txt(id_site) });
      const s = await situation(conn, eleve);
      if (s.frais <= 0) {
        throw new AppError(`Aucun frais de scolarité défini pour ${eleve.niveau} en ${annee} : saisissez-le d'abord dans « Frais scolarité ».`, 400);
      }
      if (s.reste <= 0) throw new AppError('La scolarité de cet élève est déjà soldée.', 409);
      if (montant > s.reste) {
        throw new AppError(`Montant trop élevé : il reste ${fcfa(s.reste)} à payer.`, 400);
      }

      const [[max]] = await conn.query('SELECT COALESCE(MAX(id), 0) AS id, COALESCE(MAX(num), 0) AS num FROM versement');
      const t = maintenant();
      const ligne = {
        matricule: eleve.matricule,
        annee_scolaire: eleve.annee_scolaire,
        id: Number(max.id) + 1,
        type_verse: (txt(req.body.type_verse) || (montant === s.reste ? 'Solde' : ordinal(s.operations.length + 1))).slice(0, 50),
        date_verse: date || t.date,
        montant_verse: montant,
        frais_scolarite: s.frais,
        classe: eleve.classe,
        users: req.user.username, // toujours l'utilisateur connecté
        solde_ant: s.reste,
        num: Number(max.num) + 1,
        valide: 1,
        id_site: eleve.id_site,
        heure_verse: t.heure,
      };
      await conn.query('INSERT INTO versement SET ?', [ligne]);
      const etat = await synchroniser(conn, eleve, { report: s.report, frais: s.frais, utilisateur: req.user.username });
      return { ligne: { ...ligne, nom: eleve.nom, reste_avant: s.reste, reste_apres: etat.solde }, etat };
    });

    await journaliser(req, 'versement', `Versement ${r.ligne.num} : ${montant} F, ${r.ligne.matricule} (${annee})`);
    res.status(201).json({
      message: r.etat.solde === 0 ? 'Versement enregistré : scolarité soldée.' : `Versement enregistré. Reste à payer : ${fcfa(r.etat.solde)}.`,
      data: r.ligne,
      etat: r.etat,
    });
  } catch (err) {
    next(err);
  }
}

/** Dans la base d'origine, `versement.id` n'est pas unique : on refuse d'agir si la ligne visée est ambiguë. */
async function trouverVersement(conn, req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('Identifiant de versement invalide.', 400);
  const src = { ...req.query, ...req.body };
  const cond = ['id = ?'];
  const params = [id];
  if (src.num !== undefined && txt(src.num) !== '') { cond.push('num = ?'); params.push(Number(src.num)); }
  for (const col of ['matricule', 'annee_scolaire', 'id_site']) {
    if (txt(src[col])) { cond.push(`TRIM(${col}) = ?`); params.push(txt(src[col])); }
  }
  const [rows] = await conn.query(`SELECT * FROM versement WHERE ${cond.join(' AND ')} FOR UPDATE`, params);
  if (!rows.length) throw new AppError('Versement introuvable.', 404);
  if (rows.length > 1) throw new AppError('Plusieurs versements portent ce numéro : ouvrez l’état de l’élève pour choisir.', 409);
  return { v: rows[0], where: cond.join(' AND '), params };
}

// PUT /api/versements/:id
export async function modifierVersement(req, res, next) {
  try {
    const montant = lireMontant(req.body.montant_verse);
    const date = lireDate(req.body.date_verse);
    const r = await transaction(async (conn) => {
      const { v, where, params } = await trouverVersement(conn, req);
      const eleve = await chargerEleve(conn, { matricule: v.matricule, annee: v.annee_scolaire, site: v.id_site });
      const s = await situation(conn, eleve);
      const max = Math.max(s.frais - (s.verse - Number(v.montant_verse)), 0);
      if (montant > max && montant > Number(v.montant_verse)) {
        throw new AppError(`Montant trop élevé : ${fcfa(max)} au maximum pour ce versement.`, 400);
      }
      await conn.query(
        `UPDATE versement SET montant_verse = ?, type_verse = ?, date_verse = ? WHERE ${where}`,
        [montant, (txt(req.body.type_verse) || v.type_verse).slice(0, 50), date || v.date_verse, ...params]
      );
      return { v, etat: await synchroniser(conn, eleve, { report: s.report, frais: s.frais, utilisateur: req.user.username }) };
    });
    await journaliser(req, 'versement', `Versement ${r.v.num} (${r.v.matricule}) modifié : ${r.v.montant_verse} F -> ${montant} F`);
    res.json({ message: 'Versement mis à jour.', etat: r.etat });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/versements/:id
export async function supprimerVersement(req, res, next) {
  try {
    const r = await transaction(async (conn) => {
      const { v, where, params } = await trouverVersement(conn, req);
      let eleve = null;
      try {
        eleve = await chargerEleve(conn, { matricule: v.matricule, annee: v.annee_scolaire, site: v.id_site });
      } catch (err) {
        if (err.status !== 404) throw err; // élève déjà supprimé
      }
      const s = eleve && (await situation(conn, eleve));
      await conn.query(`DELETE FROM versement WHERE ${where}`, params);
      const etat = eleve && (await synchroniser(conn, eleve, { report: s.report, frais: s.frais, utilisateur: req.user.username }));
      return { v, etat };
    });
    await journaliser(req, 'versement', `Versement ${r.v.num} (${r.v.matricule}) supprimé : ${r.v.montant_verse} F`);
    res.json({ message: 'Versement supprimé.', etat: r.etat });
  } catch (err) {
    next(err);
  }
}

