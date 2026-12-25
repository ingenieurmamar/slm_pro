import { Router } from 'express';
import { pool } from '../config/db.js';
import { authenticate, requireDroit } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { journaliser } from '../utils/schema.js';

const router = Router();
const txt = (v) => String(v ?? '').trim();
const MEME = 'LOWER(TRIM(classe)) = LOWER(?) AND LOWER(TRIM(matiere)) = LOWER(?)';
const droit = requireDroit(['matiere', 'repartition']);

function nombre(v, nom, { entier = false, min = 0 } = {}) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || (entier && !Number.isInteger(n))) throw new AppError(`${nom} invalide.`, 400);
  return n;
}

function lireMatiere(body) {
  const matiere = txt(body.matiere);
  if (!matiere) throw new AppError('Le nom de la matière est obligatoire.', 400);
  if (matiere.length > 50) throw new AppError('Nom de matière trop long (50 caractères au maximum).', 400);
  return {
    matiere,
    coef: nombre(body.coef, 'Coefficient'),
    ordres: nombre(body.ordres, 'Ordre', { entier: true, min: 1 }),
    categorie: txt(body.categorie) || 'Autre',
  };
}

async function verifierClasse(conn, classe) {
  const [rows] = await conn.query('SELECT TRIM(classe) AS classe FROM classe WHERE LOWER(TRIM(classe)) = LOWER(?) LIMIT 1', [classe]);
  if (!rows.length) throw new AppError(`La classe « ${classe} » n'existe pas : ajoutez-la d'abord dans « Classes ».`, 400);
  return rows[0].classe;
}

// GET /api/repartition?classe=&categorie=
router.get('/', authenticate, async (req, res, next) => {
  try {
    let sql = `SELECT r.classe, r.matiere, r.coef, r.ordres, r.categorie, COALESCE(n.nb, 0) AS nb_notes
      FROM repartition r
      LEFT JOIN (SELECT TRIM(classe) AS classe, TRIM(matiere) AS matiere, COUNT(*) AS nb FROM note GROUP BY TRIM(classe), TRIM(matiere)) n
        ON n.classe = TRIM(r.classe) AND n.matiere = TRIM(r.matiere)
      WHERE 1=1`;
    const params = [];
    for (const champ of ['classe', 'categorie']) {
      if (txt(req.query[champ])) {
        sql += ` AND LOWER(TRIM(r.${champ})) = LOWER(?)`;
        params.push(txt(req.query[champ]));
      }
    }
    sql += ' ORDER BY r.classe ASC, COALESCE(r.ordres, 999999) ASC, r.matiere ASC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/repartition : une matière pour une classe (`classe`) ou plusieurs (`classes`)
router.post('/', authenticate, droit, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const m = lireMatiere(req.body);
    const demandees = (Array.isArray(req.body.classes) ? req.body.classes : [req.body.classe]).map(txt).filter(Boolean);
    if (!demandees.length) throw new AppError('Choisissez au moins une classe.', 400);

    await conn.beginTransaction();
    const ajoutees = [];
    const deja = [];
    for (const nom of new Set(demandees)) {
      const classe = await verifierClasse(conn, nom);
      const [existe] = await conn.query(`SELECT 1 FROM repartition WHERE ${MEME} LIMIT 1`, [classe, m.matiere]);
      if (existe.length) { deja.push(classe); continue; }
      let { ordres } = m;
      if (ordres === null) {
        const [[max]] = await conn.query('SELECT COALESCE(MAX(ordres), 0) AS n FROM repartition WHERE LOWER(TRIM(classe)) = LOWER(?)', [classe]);
        ordres = Number(max.n) + 1;
      }
      await conn.query('INSERT INTO repartition SET ?', [{ ...m, ordres, classe }]);
      ajoutees.push(classe);
    }
    if (!ajoutees.length) throw new AppError(`« ${m.matiere} » existe déjà pour ${deja.join(', ')}.`, 409);
    await conn.commit();
    await journaliser(req, 'matiere', `Matière ajoutée : ${m.matiere} (${ajoutees.join(', ')})`);
    res.status(201).json({
      message: `« ${m.matiere} » ajoutée à ${ajoutees.join(', ')}.${deja.length ? ` Déjà présente : ${deja.join(', ')}.` : ''}`,
      ajoutees, deja,
    });
  } catch (err) {
    await conn.rollback();
    next(err.code === 'ER_DUP_ENTRY' ? new AppError('Cette matière existe déjà pour cette classe.', 409) : err);
  } finally {
    conn.release();
  }
});

// PUT /api/repartition : { ancienne_classe, ancienne_matiere, ...matiere }
router.put('/', authenticate, droit, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const m = lireMatiere(req.body);
    const avant = [txt(req.body.ancienne_classe) || txt(req.body.classe), txt(req.body.ancienne_matiere) || m.matiere];
    await conn.beginTransaction();
    const [lignes] = await conn.query(`SELECT TRIM(classe) AS classe, TRIM(matiere) AS matiere FROM repartition WHERE ${MEME} FOR UPDATE`, avant);
    if (!lignes.length) throw new AppError('Matière introuvable.', 404);
    const demandee = txt(req.body.classe) || avant[0];
    const classe = demandee.toLowerCase() === lignes[0].classe.toLowerCase() ? lignes[0].classe : await verifierClasse(conn, demandee);

    await conn.query(
      `UPDATE repartition SET classe = ?, matiere = ?, coef = ?, ordres = COALESCE(?, ordres), categorie = ? WHERE ${MEME}`,
      [classe, m.matiere, m.coef, m.ordres, m.categorie, ...avant]
    );
    // les notes portent le nom de la matière : sans ce report, elles disparaîtraient de la grille
    let notes = 0;
    if (classe === lignes[0].classe && m.matiere !== lignes[0].matiere) {
      const [r] = await conn.query(`UPDATE note SET matiere = ? WHERE ${MEME}`, [m.matiere, ...avant]);
      notes = r.affectedRows;
    }
    await conn.commit();
    await journaliser(req, 'matiere', `Matière modifiée : ${avant[1]} (${avant[0]}) -> ${m.matiere} (${classe})`);
    res.json({ message: `Matière modifiée.${notes ? ` ${notes} note(s) mises à jour.` : ''}` });
  } catch (err) {
    await conn.rollback();
    next(err.code === 'ER_DUP_ENTRY' ? new AppError('Cette matière existe déjà pour cette classe.', 409) : err);
  } finally {
    conn.release();
  }
});

// DELETE /api/repartition?classe=&matiere= (les notes déjà saisies sont conservées)
router.delete('/', authenticate, droit, async (req, res, next) => {
  try {
    const cle = [txt(req.query.classe || req.body?.classe), txt(req.query.matiere || req.body?.matiere)];
    if (!cle[0] || !cle[1]) throw new AppError('classe et matiere sont requis.', 400);
    const [r] = await pool.query(`DELETE FROM repartition WHERE ${MEME}`, cle);
    if (!r.affectedRows) throw new AppError('Matière introuvable.', 404);
    await journaliser(req, 'matiere', `Matière supprimée : ${cle[1]} (${cle[0]})`);
    res.json({ message: `« ${cle[1]} » supprimée de ${cle[0]}.` });
  } catch (err) {
    next(err);
  }
});

export default router;
