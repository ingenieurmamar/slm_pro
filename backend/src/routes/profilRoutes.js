import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';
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

    const ok = await bcrypt.compare(oldPassword, rows[0].password);
    if (!ok) throw new AppError('Ancien mot de passe incorrect', 400);

    // Hash et mise à jour
    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query(
      'UPDATE users SET password = ? WHERE username = ?',
      [hash, req.user.username]
    );

    // Log (optionnel)
    try {
      await pool.query(
        `INSERT INTO logs (users, domaine, action, statut, date_heure, host_name, host_ip)
         VALUES (?, 'profil', 'changement_mot_de_passe', 'succes', NOW(), ?, ?)`,
        [req.user.username, req.hostname, req.ip]
      );
    } catch (e) {
      console.warn('Log non enregistré :', e.message);
    }

    res.json({ message: 'Mot de passe modifié avec succès' });
  } catch (err) {
    next(err);
  }
});

export default router;