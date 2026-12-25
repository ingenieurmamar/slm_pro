import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { aPasshash, journaliser } from '../utils/schema.js';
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

    // La colonne passhash n'existe pas dans toutes les bases
    const avecPasshash = await aPasshash();

    // Recherche de l'utilisateur actif
    const [rows] = await pool.query(
      `SELECT username, password, ${avecPasshash ? 'passhash' : 'NULL AS passhash'}, nom, fonction, type, statut
       FROM users
       WHERE username = ? AND LOWER(TRIM(COALESCE(statut, ''))) = 'actif'
       LIMIT 1`,
      [username.trim()]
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

    const passwordValid = isBcrypt
      ? await bcrypt.compare(password, user.password)
      : password === user.password;

    if (!passwordValid) {
      throw new AppError('Identifiants incorrects', 401);
    }

    // Enregistrement du mot de passe en clair dans passhash + hash dans password
    // Sans colonne passhash, le mot de passe n'est pas converti : l'ancien logiciel le lit encore tel quel.
    if (!isBcrypt && avecPasshash) {
      const newHash = await bcrypt.hash(password, 12);

      await pool.query(
        `UPDATE users
         SET password = ?, passhash = ?
         WHERE username = ?`,
        [newHash, password, user.username]
      );
    } else if (avecPasshash && (!user.passhash || !String(user.passhash).trim())) {
      await pool.query(
        `UPDATE users
         SET passhash = ?
         WHERE username = ?`,
        [password, user.username]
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

    await journaliser(req, 'auth', 'connexion');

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