import { pool } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';

// GET /api/versements/operations?matricule=...&annee=...&id_site=...
export async function listerOperationsVersement(req, res, next) {
  try {
    const { matricule, annee, annee_scolaire, id_site } = req.query;
    const anneeFiltre = annee_scolaire ?? annee;
    const conditions = [];
    const params = [];

    if (matricule && String(matricule).trim()) {
      conditions.push('matricule = ?');
      params.push(String(matricule).trim());
    }
    if (anneeFiltre && String(anneeFiltre).trim()) {
      conditions.push('annee_scolaire = ?');
      params.push(String(anneeFiltre).trim());
    }
    if (id_site && String(id_site).trim()) {
      conditions.push('id_site = ?');
      params.push(String(id_site).trim());
    }

    let sql = `
      SELECT
        matricule, annee_scolaire, id, type_verse, date_verse,
        montant_verse, frais_scolarite, classe, users, solde_ant,
        num, valide, id_site, heure_verse
      FROM versement
    `;
    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }
    sql += ` ORDER BY date_verse DESC, id DESC`;

    const [rows] = await pool.query(sql, params);
    return res.status(200).json(rows);
  } catch (err) {
    next(err);
  }
}

// POST /api/versements
export async function creerVersement(req, res, next) {
  try {
    const {
      matricule,
      annee_scolaire,
      type_verse,
      date_verse,
      montant_verse,
      frais_scolarite,
      classe,
      users,
      solde_ant,
      valide = 1,
      id_site,
      heure_verse,
    } = req.body;

    const matClean = String(matricule || '').trim();
    const anneeClean = String(annee_scolaire || '').trim();
    const typeClean = String(type_verse || 'Espèces').trim();
    const classeClean = String(classe || '').trim();
    const siteClean = String(id_site || '').trim();
    const userClean = String(users || req.user?.username || '').trim();
    const montantNum = Number(montant_verse);

    if (!matClean || !anneeClean || !siteClean) {
      throw new AppError('Le matricule, l’année scolaire et le site sont obligatoires.', 400);
    }
    if (!Number.isFinite(montantNum) || montantNum <= 0 || !Number.isInteger(montantNum)) {
      throw new AppError('Le montant versé doit être un entier strictement positif.', 400);
    }
    if (!userClean) {
      throw new AppError("L'utilisateur (users) est obligatoire.", 400);
    }

    const [maxRows] = await pool.query(
      'SELECT COALESCE(MAX(id), 0) AS maxId, COALESCE(MAX(num), 0) AS maxNum FROM versement'
    );
    const nextId = Number(maxRows[0].maxId) + 1;
    const nextNum = Number(maxRows[0].maxNum) + 1;

    // Récupère les frais de scolarité si non fournis
    let fraisNum = Number(frais_scolarite);
    if (!Number.isFinite(fraisNum) || fraisNum < 0) {
      const [scolRows] = await pool.query(
        `SELECT s.frais
         FROM scolarite s
         INNER JOIN classe c ON c.niveau = s.niveau
         WHERE s.annee_scolaire = ? AND c.classe = ?
         LIMIT 1`,
        [anneeClean, classeClean]
      );
      fraisNum = scolRows.length > 0 ? Number(scolRows[0].frais) : 0;
    }

    // Calcule le solde antérieur si non fourni
    let soldeAntNum = Number(solde_ant);
    if (!Number.isFinite(soldeAntNum)) {
      const [sumRows] = await pool.query(
        `SELECT COALESCE(SUM(montant_verse), 0) AS totalVerse
         FROM versement
         WHERE matricule = ? AND annee_scolaire = ?`,
        [matClean, anneeClean]
      );
      soldeAntNum = Math.max(0, fraisNum - Number(sumRows[0].totalVerse));
    }

    const now = new Date();
    const dateSql =
      date_verse && String(date_verse).trim()
        ? String(date_verse).trim()
        : now.toISOString().slice(0, 10);
    const heureSql =
      heure_verse && String(heure_verse).trim()
        ? String(heure_verse).trim()
        : now.toTimeString().slice(0, 8);

    const payload = {
      matricule: matClean,
      annee_scolaire: anneeClean,
      id: nextId,
      type_verse: typeClean,
      date_verse: dateSql,
      montant_verse: montantNum,
      frais_scolarite: fraisNum,
      classe: classeClean || '—',
      users: userClean,
      solde_ant: soldeAntNum,
      num: nextNum,
      valide: Number(valide) ? 1 : 0,
      id_site: siteClean,
      heure_verse: heureSql,
    };

    await pool.query(
      `INSERT INTO versement (
        matricule, annee_scolaire, id, type_verse, date_verse,
        montant_verse, frais_scolarite, classe, users, solde_ant,
        num, valide, id_site, heure_verse
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        payload.matricule,
        payload.annee_scolaire,
        payload.id,
        payload.type_verse,
        payload.date_verse,
        payload.montant_verse,
        payload.frais_scolarite,
        payload.classe,
        payload.users,
        payload.solde_ant,
        payload.num,
        payload.valide,
        payload.id_site,
        payload.heure_verse,
      ]
    );

    return res.status(201).json({
      message: 'Versement enregistré avec succès.',
      data: payload,
    });
  } catch (err) {
    next(err);
  }
}

// PUT /api/versements/:id
export async function modifierVersement(req, res, next) {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      throw new AppError('Identifiant de versement invalide.', 400);
    }

    const { type_verse, date_verse, montant_verse, valide, users } = req.body;
    const montantNum = Number(montant_verse);
    if (!Number.isFinite(montantNum) || montantNum <= 0 || !Number.isInteger(montantNum)) {
      throw new AppError('Le montant versé doit être un entier strictement positif.', 400);
    }

    const [exist] = await pool.query('SELECT id FROM versement WHERE id = ? LIMIT 1', [targetId]);
    if (exist.length === 0) {
      throw new AppError('Versement introuvable.', 404);
    }

    const typeClean = String(type_verse || 'Espèces').trim();
    const dateClean = String(date_verse || '').trim();
    const userClean = String(users || req.user?.username || '').trim();
    const valideNum = valide === undefined ? 1 : Number(valide) ? 1 : 0;

    await pool.query(
      `UPDATE versement
       SET type_verse = ?,
           date_verse = COALESCE(NULLIF(?, ''), date_verse),
           montant_verse = ?,
           valide = ?,
           users = COALESCE(NULLIF(?, ''), users)
       WHERE id = ?`,
      [typeClean, dateClean, montantNum, valideNum, userClean, targetId]
    );

    return res.status(200).json({ message: 'Versement mis à jour avec succès.' });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/versements/:id
export async function supprimerVersement(req, res, next) {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      throw new AppError('Identifiant de versement invalide.', 400);
    }

    const [result] = await pool.query('DELETE FROM versement WHERE id = ?', [targetId]);
    if (result.affectedRows === 0) {
      throw new AppError('Versement introuvable.', 404);
    }

    return res.status(200).json({ message: 'Versement supprimé avec succès.' });
  } catch (err) {
    next(err);
  }
}
// GET /api/versements/etat?annee=...&id_site=...&classe=...
export async function etatVersementsParClasse(req, res, next) {
  try {
    const anneeFiltre = String(req.query.annee_scolaire ?? req.query.annee ?? '').trim();
    const siteFiltre = String(req.query.id_site ?? '').trim();
    const classeFiltre = String(req.query.classe ?? '').trim();

    const conditions = [];
    const params = [];

    if (anneeFiltre) {
      conditions.push('v.annee_scolaire = ?');
      params.push(anneeFiltre);
    }
    if (siteFiltre) {
      conditions.push('v.id_site = ?');
      params.push(siteFiltre);
    }
    if (classeFiltre) {
      conditions.push('v.classe = ?');
      params.push(classeFiltre);
    }

    let sql = `
      SELECT
        v.matricule,
        v.annee_scolaire,
        v.id_site,
        v.classe,
        MAX(v.frais_scolarite) AS frais,
        COALESCE(SUM(CASE WHEN v.type_verse LIKE '1%' THEN v.montant_verse ELSE 0 END), 0) AS V1,
        COALESCE(SUM(CASE WHEN v.type_verse LIKE '2%' THEN v.montant_verse ELSE 0 END), 0) AS V2,
        COALESCE(SUM(CASE WHEN v.type_verse LIKE '3%' THEN v.montant_verse ELSE 0 END), 0) AS V3,
        COALESCE(SUM(v.montant_verse), 0) AS total_verse,
        GREATEST(
          COALESCE(MAX(v.frais_scolarite), 0) - COALESCE(SUM(v.montant_verse), 0),
          0
        ) AS solde
      FROM versement v
    `;

    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }

    sql += `
      GROUP BY v.classe, v.matricule, v.annee_scolaire, v.id_site
      ORDER BY v.classe ASC, v.matricule ASC
    `;

    const [rows] = await pool.query(sql, params);
    return res.status(200).json(rows);
  } catch (err) {
    next(err);
  }
}