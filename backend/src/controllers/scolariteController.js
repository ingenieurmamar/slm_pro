import { pool } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';

// GET /api/scolarite (filtrage optionnel ?annee=... ou ?annee_scolaire=...&niveau=...)
export async function listerScolarite(req, res, next) {
  try {
    const anneeParam = req.query.annee_scolaire ?? req.query.annee;
    const niveauParam = req.query.niveau;

    const conditions = [];
    const params = [];

    if (anneeParam && String(anneeParam).trim()) {
      conditions.push('TRIM(annee_scolaire) = ?');
      params.push(String(anneeParam).trim());
    }
    if (niveauParam && String(niveauParam).trim()) {
      conditions.push('TRIM(niveau) = ?');
      params.push(String(niveauParam).trim());
    }

    let sql = `
      SELECT annee_scolaire, niveau, frais, users
      FROM scolarite
    `;
    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }
    sql += ` ORDER BY annee_scolaire DESC, niveau ASC`;

    const [rows] = await pool.query(sql, params);
    return res.status(200).json(rows);
  } catch (err) {
    next(err);
  }
}

// POST /api/scolarite
export async function creerScolarite(req, res, next) {
  try {
    const { annee_scolaire, niveau, frais, users } = req.body;

    const anneeClean = String(annee_scolaire || '').trim();
    const niveauClean = String(niveau || '').trim();
    const fraisNum = Number(frais);
    const userClean = String(users || req.user?.username || '').trim();

    if (!anneeClean || !niveauClean) {
      throw new AppError("L'année scolaire et le niveau sont obligatoires.", 400);
    }
    if (!Number.isFinite(fraisNum) || fraisNum < 0 || !Number.isInteger(fraisNum)) {
      throw new AppError('Les frais doivent être un entier positif ou nul.', 400);
    }
    if (!userClean) {
      throw new AppError("L'utilisateur (users) est obligatoire.", 400);
    }

    const [exist] = await pool.query(
      'SELECT annee_scolaire FROM scolarite WHERE TRIM(annee_scolaire) = ? AND TRIM(niveau) = ? LIMIT 1',
      [anneeClean, niveauClean]
    );
    if (exist.length > 0) {
      throw new AppError(
        `Une scolarité existe déjà pour l'année « ${anneeClean} » et le niveau « ${niveauClean} ».`,
        409
      );
    }

    await pool.query(
      'INSERT INTO scolarite (annee_scolaire, niveau, frais, users) VALUES (?, ?, ?, ?)',
      [anneeClean, niveauClean, fraisNum, userClean]
    );

    return res.status(201).json({
      message: 'Scolarité ajoutée avec succès.',
      data: {
        annee_scolaire: anneeClean,
        niveau: niveauClean,
        frais: fraisNum,
        users: userClean,
      },
    });
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return next(
        new AppError(
          `Une scolarité existe déjà pour l'année « ${String(req.body?.annee_scolaire || '').trim()} » et le niveau « ${String(req.body?.niveau || '').trim()} ».`,
          409
        )
      );
    }
    next(err);
  }
}

// PUT /api/scolarite/:annee_scolaire/:niveau
export async function modifierScolarite(req, res, next) {
  try {
    const targetAnnee = String(req.params.annee_scolaire || req.query.annee_scolaire || '').trim();
    const targetNiveau = String(req.params.niveau || req.query.niveau || '').trim();
    const { frais, users } = req.body;

    if (!targetAnnee || !targetNiveau) {
      throw new AppError("L'année scolaire et le niveau sont requis dans l'URL.", 400);
    }

    const fraisNum = Number(frais);
    if (!Number.isFinite(fraisNum) || fraisNum < 0 || !Number.isInteger(fraisNum)) {
      throw new AppError('Les frais doivent être un entier positif ou nul.', 400);
    }

    const userClean = String(users || req.user?.username || '').trim();
    if (!userClean) {
      throw new AppError("L'utilisateur (users) est obligatoire.", 400);
    }

    const [exist] = await pool.query(
      'SELECT annee_scolaire FROM scolarite WHERE TRIM(annee_scolaire) = ? AND TRIM(niveau) = ? LIMIT 1',
      [targetAnnee, targetNiveau]
    );
    if (exist.length === 0) {
      throw new AppError('Enregistrement de scolarité introuvable.', 404);
    }

    await pool.query(
      'UPDATE scolarite SET frais = ?, users = ? WHERE TRIM(annee_scolaire) = ? AND TRIM(niveau) = ?',
      [fraisNum, userClean, targetAnnee, targetNiveau]
    );

    return res.status(200).json({
      message: 'Scolarité mise à jour avec succès.',
      data: {
        annee_scolaire: targetAnnee,
        niveau: targetNiveau,
        frais: fraisNum,
        users: userClean,
      },
    });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/scolarite/:annee_scolaire/:niveau
export async function supprimerScolarite(req, res, next) {
  try {
    const targetAnnee = String(req.params.annee_scolaire || req.query.annee_scolaire || '').trim();
    const targetNiveau = String(req.params.niveau || req.query.niveau || '').trim();

    if (!targetAnnee || !targetNiveau) {
      throw new AppError("L'année scolaire et le niveau sont requis dans l'URL.", 400);
    }

    const [result] = await pool.query(
      'DELETE FROM scolarite WHERE TRIM(annee_scolaire) = ? AND TRIM(niveau) = ?',
      [targetAnnee, targetNiveau]
    );

    if (result.affectedRows === 0) {
      throw new AppError('Enregistrement de scolarité introuvable.', 404);
    }

    return res.status(200).json({ message: 'Scolarité supprimée avec succès.' });
  } catch (err) {
    next(err);
  }
}

// GET /api/scolarite/niveaux
export async function listerNiveaux(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT DISTINCT TRIM(niveau) AS niveau
       FROM classe
       WHERE niveau IS NOT NULL AND TRIM(niveau) <> ''
       ORDER BY niveau ASC`
    );
    return res.status(200).json(rows.map((r) => r.niveau));
  } catch (err) {
    next(err);
  }
}
