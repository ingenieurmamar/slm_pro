import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';

export async function login(req, res, next) {
  try {
    const { username, password } = req.body;
    if (!username || !password) throw new AppError('Champs requis', 400);

    const [rows] = await pool.query(
      'SELECT * FROM users WHERE username = ? AND statut = ?',
      [username, 'actif']
    );
    if (!rows.length) throw new AppError('Identifiants incorrects', 401);

    const user = rows[0];
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) throw new AppError('Identifiants incorrects', 401);

    const token = jwt.sign(
      { username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES }
    );

    // Log
    await pool.query(
      `INSERT INTO logs (users, domaine, action, statut, date_heure, host_name, host_ip)
       VALUES (?, 'auth', 'connexion', 'succes', NOW(), ?, ?)`,
      [user.username, req.hostname, req.ip]
    );

    res.json({
      token,
      user: {
        username: user.username,
        nom: user.nom,
        fonction: user.fonction,
        type: user.type,
      },
    });
  } catch (err) {
    next(err);
  }
}