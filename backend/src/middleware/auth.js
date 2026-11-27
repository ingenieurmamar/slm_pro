import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { AppError } from './errorHandler.js';

// ------------------------------------------------------------
// Normalisation (accents, casse, espaces)
// ------------------------------------------------------------
export function normaliser(valeur = '') {
  return String(valeur)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')  // enlève accents
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');              // enlève espaces
}

// ------------------------------------------------------------
// Détecte si l'utilisateur est administrateur
// Accepte : Administrateur, administrateur, ADMIN, admin, Administrateurs...
// ------------------------------------------------------------
export function estAdmin(user) {
  if (!user?.type) return false;
  const t = normaliser(user.type);
  return ['administrateur', 'administrateurs', 'admin', 'admins'].includes(t);
}

// ------------------------------------------------------------
// Middleware d'authentification (JWT + compte actif)
// ------------------------------------------------------------
export async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new AppError('Token manquant', 401);
    }

    const token = header.split(' ')[1];
    const payload = jwt.verify(token, process.env.JWT_SECRET);

    const [rows] = await pool.query(
      'SELECT username, nom, fonction, type, service, statut FROM users WHERE username = ?',
      [payload.username]
    );

    if (!rows.length) throw new AppError('Compte introuvable', 401);

    const statut = normaliser(rows[0].statut);
    if (!['actif', 'active', 'actifs', 'actives'].includes(statut)) {
      throw new AppError(`Compte inactif (statut = "${rows[0].statut}")`, 401);
    }

    req.user = rows[0];
    next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return next(new AppError('Token invalide/expire', 401));
    }
    next(err);
  }
}

// ------------------------------------------------------------
// Contrôle de droit : admin passe toujours, sinon table droit
// ------------------------------------------------------------
export function requireDroit(domaine, niveau = 1) {
  return async (req, res, next) => {
    try {
      // 1. Admin = accès total
      if (estAdmin(req.user)) return next();

      // 2. Sinon : vérifier la table droit
      const [rows] = await pool.query(
        'SELECT autorise FROM droit WHERE users = ? AND domaine = ?',
        [req.user.username, domaine]
      );
      if (!rows.length || rows[0].autorise < niveau) {
        throw new AppError('Acces refuse', 403);
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}