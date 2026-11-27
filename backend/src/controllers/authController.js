import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';

export async function login(req, res, next) {
  try {
    const { username, password } = req.body;

    // Vérification des champs
    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      !username.trim() ||
      !password
    ) {
      throw new AppError('Nom utilisateur et mot de passe requis', 400);
    }

    // Recherche de l'utilisateur actif
    const [rows] = await pool.query(
      `SELECT username, password, nom, fonction, type, statut
       FROM users
       WHERE username = ? AND statut = ?
       LIMIT 1`,
      [username.trim(), 'actif']
    );

    if (!rows.length) {
      throw new AppError('Identifiants incorrects', 401);
    }

    const user = rows[0];

    if (typeof user.password !== 'string') {
      throw new AppError('Identifiants incorrects', 401);
    }

    // Détection d'un hash bcrypt
    const isBcrypt = /^\$2[aby]\$\d{2}\$/.test(user.password);

    let passwordValid = false;

    if (isBcrypt) {
      passwordValid = await bcrypt.compare(password, user.password);
    } else {
      passwordValid = password === user.password;
    }

    if (!passwordValid) {
      throw new AppError('Identifiants incorrects', 401);
    }

    // Migration automatique vers bcrypt
    if (!isBcrypt) {
      const newHash = await bcrypt.hash(password, 12);

      await pool.query(
        `UPDATE users
         SET password = ?
         WHERE username = ? AND password = ?`,
        [newHash, user.username, user.password]
      );
    }

    if (!process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET non configuré');
    }

    const token = jwt.sign(
      { username: user.username },
      process.env.JWT_SECRET,
      {
        expiresIn: process.env.JWT_EXPIRES || '8h',
      }
    );

    try {
      await pool.query(
        `INSERT INTO logs
        (users, domaine, action, statut, date_heure, host_name, host_ip)
        VALUES (?, 'auth', 'connexion', 'succes', NOW(), ?, ?)`,
        [user.username, req.hostname, req.ip]
      );
    } catch (error) {
      console.warn('Log non enregistré :', error.message);
    }

    return res.status(200).json({
      success: true,
      message: 'Connexion réussie',
      token,
      user: {
        username: user.username,
        nom: user.nom,
        fonction: user.fonction,
        type: user.type,
      },
    });
  } catch (error) {
    next(error);
  }
}