import { pool } from '../config/db.js';

const cache = new Map();

/** Colonnes d'une table (mises en cache) : certaines bases n'ont pas toutes les colonnes. */
export async function colonnes(table) {
  if (!cache.has(table)) {
    const [rows] = await pool.query(`SHOW COLUMNS FROM \`${table}\``);
    cache.set(table, new Set(rows.map((r) => r.Field)));
  }
  return cache.get(table);
}

export const aPasshash = async () => (await colonnes('users')).has('passhash');

/** Journal des actions. Dans la base d'origine `logs.id` n'est pas automatique : on le calcule. Jamais bloquant. */
export async function journaliser(req, domaine, action, statut = 'succes') {
  try {
    await pool.query(
      `INSERT INTO logs (id, users, domaine, action, statut, date_heure, host_name, host_ip)
       SELECT COALESCE(MAX(id), 0) + 1, ?, ?, ?, ?, NOW(), ?, ? FROM logs`,
      [
        String(req.user?.username ?? req.body?.username ?? '').slice(0, 50),
        domaine,
        String(action).slice(0, 255),
        statut,
        String(req.hostname || '').slice(0, 100),
        String(req.ip || '').slice(0, 100),
      ]
    );
  } catch (err) {
    console.warn('Log non enregistré :', err.message);
  }
}
