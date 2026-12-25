import { Router } from 'express';
import { pool } from '../config/db.js';
import { authenticate, requireDroit } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { journaliser } from '../utils/schema.js';

const router = Router();
const txt = (v) => String(v ?? '').trim();
const MEME = 'TRIM(classe) = ? AND TRIM(niveau) = ?';

function lireClasse(body) {
  const c = {
    classe: txt(body.classe),
    niveau: txt(body.niveau),
    classe_suiv: txt(body.classe_suiv),
    niv_suiv: txt(body.niv_suiv) || txt(body.niveau),
    unite: txt(body.unite) || null,
    unite_suiv: txt(body.unite_suiv) || null,
  };
  if (!c.classe || !c.niveau) throw new AppError('La classe et le niveau sont obligatoires.', 400);
  for (const [k, v] of Object.entries(c)) if (v && v.length > 50) throw new AppError(`« ${k} » : 50 caractères au maximum.`, 400);
  return c;
}

async function usage(conn, classe, niveau) {
  const [[r]] = await conn.query(
    `SELECT (SELECT COUNT(*) FROM composant WHERE TRIM(classe) = ? AND TRIM(niveau) = ?) AS eleves,
            (SELECT COUNT(*) FROM repartition WHERE TRIM(classe) = ?) AS matieres,
            (SELECT COUNT(*) FROM classe WHERE TRIM(classe) = ?) AS homonymes`,
    [classe, niveau, classe, classe]
  );
  return { eleves: Number(r.eleves), matieres: Number(r.matieres), homonymes: Number(r.homonymes) };
}

// GET /api/classes
router.get('/', authenticate, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT c.classe, c.niveau, c.classe_suiv, c.niv_suiv, c.unite, c.unite_suiv,
              (SELECT COUNT(*) FROM composant e WHERE TRIM(e.classe) = TRIM(c.classe) AND TRIM(e.niveau) = TRIM(c.niveau)) AS nb_eleves,
              (SELECT COUNT(*) FROM repartition r WHERE TRIM(r.classe) = TRIM(c.classe)) AS nb_matieres
       FROM classe c ORDER BY c.niveau, c.classe`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/classes
router.post('/', authenticate, requireDroit('classe'), async (req, res, next) => {
  try {
    const c = lireClasse(req.body);
    const [existe] = await pool.query(`SELECT 1 FROM classe WHERE ${MEME} LIMIT 1`, [c.classe, c.niveau]);
    if (existe.length) throw new AppError(`La classe « ${c.classe} » existe déjà pour le niveau « ${c.niveau} ».`, 409);
    await pool.query(
      `INSERT INTO classe (classe, id, niveau, classe_suiv, niv_suiv, unite, unite_suiv)
       SELECT ?, COALESCE(MAX(id), 0) + 1, ?, ?, ?, ?, ? FROM classe`,
      [c.classe, c.niveau, c.classe_suiv, c.niv_suiv, c.unite, c.unite_suiv]
    );
    await journaliser(req, 'classe', `Classe ajoutée : ${c.classe} (${c.niveau})`);
    res.status(201).json({ message: `Classe « ${c.classe} » ajoutée.` });
  } catch (err) {
    next(err.code === 'ER_DUP_ENTRY' ? new AppError('Cette classe existe déjà.', 409) : err);
  }
});

// PUT /api/classes : { ancienne_classe, ancien_niveau, ...classe }
router.put('/', authenticate, requireDroit('classe'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const c = lireClasse(req.body);
    const avant = [txt(req.body.ancienne_classe) || c.classe, txt(req.body.ancien_niveau) || c.niveau];
    await conn.beginTransaction();
    const [existe] = await conn.query(`SELECT 1 FROM classe WHERE ${MEME} LIMIT 1 FOR UPDATE`, avant);
    if (!existe.length) throw new AppError('Classe introuvable.', 404);

    if (c.classe !== avant[0] || c.niveau !== avant[1]) {
      const u = await usage(conn, ...avant);
      // les élèves, notes et versements portent le nom de la classe : la renommer les en détacherait
      if (u.eleves) throw new AppError(`${u.eleves} élève(s) sont inscrits dans « ${avant[0]} » : son nom et son niveau ne peuvent plus changer. Vous pouvez modifier la classe suivante.`, 409);
      const [autre] = await conn.query(`SELECT 1 FROM classe WHERE ${MEME} AND NOT (${MEME}) LIMIT 1`, [c.classe, c.niveau, ...avant]);
      if (autre.length) throw new AppError(`La classe « ${c.classe} » existe déjà pour le niveau « ${c.niveau} ».`, 409);
      if (c.classe !== avant[0] && u.homonymes === 1) {
        await conn.query('UPDATE repartition SET classe = ? WHERE TRIM(classe) = ?', [c.classe, avant[0]]);
        await conn.query('UPDATE classe SET classe_suiv = ? WHERE TRIM(classe_suiv) = ?', [c.classe, avant[0]]);
      }
    }
    await conn.query(
      `UPDATE classe SET classe = ?, niveau = ?, classe_suiv = ?, niv_suiv = ?, unite = ?, unite_suiv = ? WHERE ${MEME}`,
      [c.classe, c.niveau, c.classe_suiv, c.niv_suiv, c.unite, c.unite_suiv, ...avant]
    );
    await conn.commit();
    await journaliser(req, 'classe', `Classe modifiée : ${avant[0]} -> ${c.classe} (${c.niveau})`);
    res.json({ message: 'Classe modifiée.' });
  } catch (err) {
    await conn.rollback();
    next(err.code === 'ER_DUP_ENTRY' ? new AppError('Une matière ou une classe du même nom existe déjà.', 409) : err);
  } finally {
    conn.release();
  }
});

// DELETE /api/classes?classe=&niveau=
router.delete('/', authenticate, requireDroit('classe'), async (req, res, next) => {
  try {
    const cle = [txt(req.query.classe), txt(req.query.niveau)];
    if (!cle[0] || !cle[1]) throw new AppError('classe et niveau sont requis.', 400);
    const u = await usage(pool, ...cle);
    if (u.eleves) throw new AppError(`Suppression impossible : ${u.eleves} élève(s) sont inscrits dans cette classe.`, 409);
    if (u.matieres && u.homonymes === 1) throw new AppError(`Suppression impossible : ${u.matieres} matière(s) sont rattachées à cette classe. Supprimez-les d'abord dans « Matières ».`, 409);
    const [r] = await pool.query(`DELETE FROM classe WHERE ${MEME}`, cle);
    if (!r.affectedRows) throw new AppError('Classe introuvable.', 404);
    await journaliser(req, 'classe', `Classe supprimée : ${cle[0]} (${cle[1]})`);
    res.json({ message: `Classe « ${cle[0]} » supprimée.` });
  } catch (err) {
    next(err);
  }
});

export default router;
