import { Router } from 'express';
import { pool } from '../config/db.js';
import { authenticate, requireDroit } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();

// GET /api/repartition?classe=&categorie=
router.get('/', authenticate, async (req, res, next) => {
  try {
    const { classe, categorie } = req.query;
    let sql = 'SELECT classe, matiere, coef, ordres, categorie FROM repartition WHERE 1=1';
    const params = [];

    if (classe && String(classe).trim()) {
      sql += ' AND LOWER(TRIM(classe)) = LOWER(TRIM(?))';
      params.push(String(classe).trim());
    }
    if (categorie && String(categorie).trim()) {
      sql += ' AND LOWER(TRIM(categorie)) = LOWER(TRIM(?))';
      params.push(String(categorie).trim());
    }

    sql += ' ORDER BY classe ASC, COALESCE(ordres, 999999) ASC, matiere ASC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/repartition
router.post('/', authenticate, requireDroit('repartition', 1), async (req, res, next) => {
  try {
    const classe = String(req.body.classe || '').trim();
    const matiere = String(req.body.matiere || '').trim();
    const categorie = String(req.body.categorie || 'Autre').trim();
    const coef =
      req.body.coef === null || req.body.coef === undefined || req.body.coef === ''
        ? null
        : Number(req.body.coef);

    if (!classe || !matiere) {
      throw new AppError('classe et matiere sont obligatoires', 400);
    }

    let ordres =
      req.body.ordres === null || req.body.ordres === undefined || req.body.ordres === ''
        ? null
        : Number(req.body.ordres);

    if (ordres === null) {
      const [maxRows] = await pool.query(
        'SELECT COALESCE(MAX(ordres), 0) AS maxOrdre FROM repartition WHERE LOWER(TRIM(classe)) = LOWER(TRIM(?))',
        [classe]
      );
      ordres = Number(maxRows[0]?.maxOrdre || 0) + 1;
    }

    await pool.query(
      `INSERT INTO repartition (classe, matiere, coef, ordres, categorie)
       VALUES (?, ?, ?, ?, ?)`,
      [classe, matiere, coef, ordres, categorie]
    );

    res.status(201).json({ message: 'Répartition ajoutée avec succès' });
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return next(new AppError('Cette matière existe déjà pour cette classe', 409));
    }
    next(err);
  }
});

// PUT /api/repartition
router.put('/', authenticate, requireDroit('repartition', 1), async (req, res, next) => {
  try {
    const ancienneClasse = String(req.body.ancienne_classe || req.body.classe || '').trim();
    const ancienneMatiere = String(req.body.ancienne_matiere || req.body.matiere || '').trim();
    const classe = String(req.body.classe || '').trim();
    const matiere = String(req.body.matiere || '').trim();
    const categorie = String(req.body.categorie || 'Autre').trim();
    const coef =
      req.body.coef === null || req.body.coef === undefined || req.body.coef === ''
        ? null
        : Number(req.body.coef);
    const ordres =
      req.body.ordres === null || req.body.ordres === undefined || req.body.ordres === ''
        ? null
        : Number(req.body.ordres);

    if (!ancienneClasse || !ancienneMatiere || !classe || !matiere) {
      throw new AppError('Paramètres de modification invalides', 400);
    }

    const [result] = await pool.query(
      `UPDATE repartition
       SET classe = ?, matiere = ?, coef = ?, ordres = COALESCE(?, ordres), categorie = ?
       WHERE LOWER(TRIM(classe)) = LOWER(TRIM(?))
         AND LOWER(TRIM(matiere)) = LOWER(TRIM(?))`,
      [classe, matiere, coef, ordres, categorie, ancienneClasse, ancienneMatiere]
    );

    if (result.affectedRows === 0) {
      throw new AppError('Répartition introuvable', 404);
    }

    res.json({ message: 'Répartition modifiée avec succès' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/repartition?classe=&matiere=
router.delete('/', authenticate, requireDroit('repartition', 1), async (req, res, next) => {
  try {
    const classe = String(req.query.classe || req.body?.classe || '').trim();
    const matiere = String(req.query.matiere || req.body?.matiere || '').trim();

    if (!classe || !matiere) {
      throw new AppError('classe et matiere sont requis', 400);
    }

    const [result] = await pool.query(
      `DELETE FROM repartition
       WHERE LOWER(TRIM(classe)) = LOWER(TRIM(?))
         AND LOWER(TRIM(matiere)) = LOWER(TRIM(?))`,
      [classe, matiere]
    );

    if (result.affectedRows === 0) {
      throw new AppError('Répartition introuvable', 404);
    }

    res.json({ message: 'Répartition supprimée avec succès' });
  } catch (err) {
    next(err);
  }
});

export default router;