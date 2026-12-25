import { AppError } from '../middleware/errorHandler.js';

export const ordinal = (n) => (n === 1 ? '1er versement' : `${n}ème versement`);

const ORDRE = 'ORDER BY date_verse ASC, num ASC, id ASC';

/** Élève de l'année (table composant), ligne verrouillée jusqu'à la fin de la transaction. */
export async function chargerEleve(conn, { matricule, annee, site }) {
  const params = [String(matricule).trim(), String(annee).trim()];
  let sql = 'SELECT * FROM composant WHERE TRIM(matricule) = ? AND TRIM(annee_scolaire) = ?';
  if (site) {
    sql += ' AND TRIM(id_site) = ?';
    params.push(String(site).trim());
  }
  const [rows] = await conn.query(`${sql} FOR UPDATE`, params);
  if (!rows.length) {
    throw new AppError(`Aucun élève ${params[0]} inscrit en ${params[1]} sur ce site.`, 404);
  }
  if (rows.length > 1) throw new AppError('Plusieurs élèves portent ce matricule : choisissez le site.', 409);
  return rows[0];
}

/** Frais dus : ceux de l'élève, sinon ceux du niveau (élève inscrit avant la saisie des frais). */
export async function fraisEleve(conn, eleve) {
  const frais = Number(eleve.frais) || 0;
  if (frais > 0) return frais;
  const [rows] = await conn.query(
    'SELECT frais FROM scolarite WHERE TRIM(annee_scolaire) = TRIM(?) AND TRIM(niveau) = TRIM(?) LIMIT 1',
    [eleve.annee_scolaire, eleve.niveau]
  );
  return Number(rows[0]?.frais) || 0;
}

const cle = (e) => [e.matricule, e.annee_scolaire, e.id_site];

export async function versementsEleve(conn, eleve) {
  const [rows] = await conn.query(
    `SELECT * FROM versement
     WHERE TRIM(matricule) = TRIM(?) AND TRIM(annee_scolaire) = TRIM(?) AND TRIM(id_site) = TRIM(?) ${ORDRE}`,
    cle(eleve)
  );
  return rows;
}

const somme = (ops) => ops.reduce((t, o) => t + (Number(o.montant_verse) || 0), 0);

/**
 * Situation de l'élève : frais, versé, reste.
 * `report` : montant présent dans recap mais sans ligne dans versement (saisi par une ancienne version) ; il est conservé.
 */
export async function situation(conn, eleve) {
  const [recaps] = await conn.query(
    `SELECT * FROM recap
     WHERE TRIM(matricule) = TRIM(?) AND TRIM(annee_scolaire) = TRIM(?) AND TRIM(id_site) = TRIM(?) LIMIT 1`,
    cle(eleve)
  );
  const recap = recaps[0] || null;
  const operations = await versementsEleve(conn, eleve);
  const report = Math.max(0, (Number(recap?.total_verse) || 0) - somme(operations));
  const frais = await fraisEleve(conn, eleve);
  const verse = somme(operations) + report;
  return { recap, operations, report, frais, verse, reste: Math.max(0, frais - verse) };
}

/** Reporte les versements dans recap (V1..V5, total, solde, taux) et dans composant (frais, solde). */
export async function synchroniser(conn, eleve, { report = 0, frais, utilisateur }) {
  const operations = await versementsEleve(conn, eleve);
  const total = somme(operations) + report;
  const solde = Math.max(0, frais - total);
  const taux = frais > 0 ? Number(Math.min(100, (total / frais) * 100).toFixed(2)) : 0;

  const v = [0, 0, 0, 0, 0];
  const d = [null, null, null, null, null];
  operations.forEach((op, i) => {
    const c = Math.min(i, 4); // au-delà du 5e, les versements se cumulent dans V5
    v[c] += Number(op.montant_verse) || 0;
    d[c] = op.date_verse;
  });

  const [maj] = await conn.query(
    'UPDATE composant SET frais = ?, solde = ? WHERE id = ?',
    [frais, solde, eleve.id]
  );
  if (!maj.affectedRows) throw new AppError('Élève introuvable', 404);

  const totaux = { total_verse: total, frais, solde, taux, users: utilisateur };
  // un ancien montant sans détail : on ne touche pas aux colonnes V1..V5 saisies autrefois
  const detail = report > 0 ? {} : Object.fromEntries([
    ...v.map((x, i) => [`V${i + 1}`, x]),
    ...d.map((x, i) => [`date${i + 1}`, x]),
  ]);
  const [res] = await conn.query(
    `UPDATE recap SET ? WHERE TRIM(matricule) = TRIM(?) AND TRIM(annee_scolaire) = TRIM(?) AND TRIM(id_site) = TRIM(?)`,
    [{ ...detail, ...totaux }, ...cle(eleve)]
  );
  if (!res.affectedRows) {
    await conn.query('INSERT INTO recap SET ?', [{
      matricule: eleve.matricule, annee_scolaire: eleve.annee_scolaire, id_site: eleve.id_site,
      V1: 0, V2: 0, V3: 0, V4: 0, V5: 0, ...detail, ...totaux,
    }]);
  }
  return { frais, total_verse: total, solde, taux, nb_versements: operations.length };
}
