import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { authenticate, estAdmin } from '../middleware/auth.js';
import { aPasshash, journaliser } from '../utils/schema.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();

// ============================================================
// GET /api/profil/me — Infos du profil connecté
// ============================================================
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT username, nom, fonction, type, service, statut, tel, horaire
       FROM users WHERE username = ?`,
      [req.user.username]
    );
    if (!rows.length) throw new AppError('Utilisateur introuvable', 404);
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// ============================================================
// PUT /api/profil/me — Modifier infos (nom, tel, fonction, horaire)
// ============================================================
router.put('/me', authenticate, async (req, res, next) => {
  try {
    const { nom, tel, fonction, horaire } = req.body;

    // la fonction donne les droits d'administrateur : on ne se l'attribue pas soi-même
    if (fonction !== undefined && !estAdmin(req.user) && estAdmin({ fonction })) {
      throw new AppError("Seul l'administrateur peut attribuer cette fonction", 403);
    }
    if (nom !== undefined && !String(nom).trim()) throw new AppError('Le nom est obligatoire', 400);

    // Champs autorisés uniquement (pas de type/service/statut par soi-même)
    const updates = [];
    const params = [];
    if (nom !== undefined)      { updates.push('nom = ?');      params.push(nom); }
    if (tel !== undefined)      { updates.push('tel = ?');      params.push(tel); }
    if (fonction !== undefined) { updates.push('fonction = ?'); params.push(fonction); }
    if (horaire !== undefined)  { updates.push('horaire = ?');  params.push(horaire); }

    if (!updates.length) throw new AppError('Aucun champ à mettre à jour', 400);

    params.push(req.user.username);
    await pool.query(
      `UPDATE users SET ${updates.join(', ')} WHERE username = ?`,
      params
    );

    res.json({ message: 'Profil mis à jour' });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// PUT /api/profil/me/password — Changer le mot de passe
// ============================================================
router.put('/me/password', authenticate, async (req, res, next) => {
  try {
    const { oldPassword, newPassword } = req.body;

    if (!oldPassword || !newPassword) {
      throw new AppError('Ancien et nouveau mot de passe requis', 400);
    }
    if (newPassword.length < 6) {
      throw new AppError('Le nouveau mot de passe doit faire au moins 6 caractères', 400);
    }
    if (oldPassword === newPassword) {
      throw new AppError('Le nouveau mot de passe doit être différent de l\'ancien', 400);
    }

    // Récupérer le hash actuel
    const [rows] = await pool.query(
      'SELECT password FROM users WHERE username = ?',
      [req.user.username]
    );
    if (!rows.length) throw new AppError('Utilisateur introuvable', 404);

    const actuel = String(rows[0].password || '');
    const ok = actuel.startsWith('$2') ? await bcrypt.compare(oldPassword, actuel) : oldPassword === actuel;
    if (!ok) throw new AppError('Ancien mot de passe incorrect', 400);

    // Hash et mise à jour
    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query(
      'UPDATE users SET password = ? WHERE username = ?',
      [hash, req.user.username]
    );
    if (await aPasshash()) {
      await pool.query('UPDATE users SET passhash = ? WHERE username = ?', [newPassword, req.user.username]);
    }

    await journaliser(req, 'profil', 'changement_mot_de_passe');

    res.json({ message: 'Mot de passe modifié avec succès' });
  } catch (err) {
    next(err);
  }
});

export default router;