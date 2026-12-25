import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { estAdmin } from '../middleware/auth.js';
import { aPasshash } from '../utils/schema.js';
import { AppError } from '../middleware/errorHandler.js';

function estAdminRow(u = {}) {
  const txt = `${u.type ?? ''} ${u.fonction ?? ''} ${u.role ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  return txt.includes('admin');
}

export async function listerUtilisateurs(req, res, next) {
  try {
    // mots de passe lisibles : administrateur seulement
    const voirMdp = estAdmin(req.user) && (await aPasshash());
    const [rows] = await pool.query(
      `SELECT username, ${voirMdp ? 'passhash, ' : ''}nom, fonction, type, service, statut, tel, horaire
       FROM users
       WHERE LOWER(TRIM(COALESCE(username, ''))) <> 'concepteur'
         AND LOWER(TRIM(COALESCE(nom, ''))) <> 'concepteur'
         AND LOWER(TRIM(COALESCE(type, ''))) <> 'concepteur'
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
    const plainPassword = String(password);

    const [exist] = await pool.query('SELECT username FROM users WHERE username = ? LIMIT 1', [
      userClean,
    ]);
    if (exist.length) {
      throw new AppError('Cet identifiant utilisateur existe déjà.', 409);
    }

    const passwordHash = await bcrypt.hash(plainPassword, 12);
    const avecPasshash = await aPasshash();

    await pool.query(
      `INSERT INTO users
        (username, password, ${avecPasshash ? 'passhash, ' : ''}nom, fonction, type, service, statut, tel, horaire)
       VALUES (${avecPasshash ? '?, ' : ''}?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userClean,
        passwordHash,
        ...(avecPasshash ? [plainPassword] : []),
        nomClean,
        fonction ? String(fonction).trim() : null,
        type ? String(type).trim() : null,
        service ? String(service).trim() : null,
        statut || 'Actif',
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
      statut || 'Actif',
      tel ? String(tel).trim() : null,
      horaire ? String(horaire).trim() : null,
    ];

    if (password !== undefined && String(password).length > 0 && !String(password).startsWith('$2')) {
      const plainPassword = String(password);
      const passwordHash = await bcrypt.hash(plainPassword, 12);
      champs.push('password = ?');
      params.push(passwordHash);
      if (await aPasshash()) {
        champs.push('passhash = ?');
        params.push(plainPassword);
      }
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

    const [rows] = await pool.query(
      'SELECT username, type, fonction FROM users WHERE username = ? LIMIT 1',
      [targetUsername]
    );
    if (!rows.length) {
      throw new AppError('Utilisateur introuvable.', 404);
    }
    if (estAdminRow(rows[0])) {
      throw new AppError('Impossible de supprimer un utilisateur Administrateur.', 403);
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