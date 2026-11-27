import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';

export async function listerUtilisateurs(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT username, nom, fonction, type, service, statut, tel, horaire
       FROM users
       ORDER BY nom ASC, username ASC`
    );
    return res.status(200).json(rows);
  } catch (err) {
    next(err);
  }
}

export async function creerUtilisateur(req, res, next) {
  try {
    const { username, password, nom, fonction, type, service, statut, tel, horaire } = req.body;

    if (!username || !String(username).trim() || !password || !nom || !String(nom).trim()) {
      throw new AppError("L'identifiant, le mot de passe et le nom sont obligatoires.", 400);
    }

    const userClean = String(username).trim();
    const nomClean = String(nom).trim();

    const [exist] = await pool.query('SELECT username FROM users WHERE username = ? LIMIT 1', [
      userClean,
    ]);
    if (exist.length) {
      throw new AppError('Cet identifiant utilisateur existe déjà.', 409);
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await pool.query(
      `INSERT INTO users
        (username, password, nom, fonction, type, service, statut, tel, horaire)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userClean,
        passwordHash,
        nomClean,
        fonction ? String(fonction).trim() : null,
        type ? String(type).trim() : null,
        service ? String(service).trim() : null,
        statut || 'actif',
        tel ? String(tel).trim() : null,
        horaire ? String(horaire).trim() : null,
      ]
    );

    return res.status(201).json({ message: 'Utilisateur créé avec succès.' });
  } catch (err) {
    next(err);
  }
}

export async function modifierUtilisateur(req, res, next) {
  try {
    const targetUsername = decodeURIComponent(req.params.username || '').trim();
    const { password, nom, fonction, type, service, statut, tel, horaire } = req.body;

    if (!targetUsername) {
      throw new AppError('Identifiant manquant.', 400);
    }
    if (!nom || !String(nom).trim()) {
      throw new AppError('Le nom est obligatoire.', 400);
    }

    const [exist] = await pool.query('SELECT username FROM users WHERE username = ? LIMIT 1', [
      targetUsername,
    ]);
    if (!exist.length) {
      throw new AppError('Utilisateur introuvable.', 404);
    }

    const champs = [
      'nom = ?',
      'fonction = ?',
      'type = ?',
      'service = ?',
      'statut = ?',
      'tel = ?',
      'horaire = ?',
    ];
    const params = [
      String(nom).trim(),
      fonction ? String(fonction).trim() : null,
      type ? String(type).trim() : null,
      service ? String(service).trim() : null,
      statut || 'actif',
      tel ? String(tel).trim() : null,
      horaire ? String(horaire).trim() : null,
    ];

    if (password && String(password).length > 0) {
      const passwordHash = await bcrypt.hash(password, 12);
      champs.push('password = ?');
      params.push(passwordHash);
    }

    params.push(targetUsername);

    await pool.query(`UPDATE users SET ${champs.join(', ')} WHERE username = ?`, params);

    return res.status(200).json({ message: 'Utilisateur mis à jour.' });
  } catch (err) {
    next(err);
  }
}

export async function supprimerUtilisateur(req, res, next) {
  try {
    const targetUsername = decodeURIComponent(req.params.username || '').trim();

    if (!targetUsername) {
      throw new AppError('Identifiant manquant.', 400);
    }

    const [result] = await pool.query('DELETE FROM users WHERE username = ?', [targetUsername]);
    if (result.affectedRows === 0) {
      throw new AppError('Utilisateur introuvable.', 404);
    }

    return res.status(200).json({ message: 'Utilisateur supprimé.' });
  } catch (err) {
    next(err);
  }
}