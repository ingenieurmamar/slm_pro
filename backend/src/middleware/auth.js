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
// Même règle que le frontend (Dashboard) et utilisateursRoutes :
// "admin" présent dans le type OU la fonction
// (Administrateur, admin, ADMIN, Administrateurs...)
// ------------------------------------------------------------
export function estAdmin(user) {
  const texte = `${user?.type ?? ''} ${user?.fonction ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return texte.includes('admin');
}

// ------------------------------------------------------------
// Middleware d'authentification (JWT + compte actif)
// ------------------------------------------------------------
export function requireAdmin(req, res, next) {
  next(estAdmin(req.user) ? undefined : new AppError("Action réservée à l'administrateur.", 403));
}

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
// Convention de la table droit : autorise = 0 → autorisé
//                                autorise = -1 → refusé
// ------------------------------------------------------------
const cleDomaine = (d) => normaliser(d).replace(/s$/, ''); // « Note » = « notes », « Matière » = « matieres »

/** @param {string|string[]} domaine un domaine, ou plusieurs dont un seul suffit */
export function requireDroit(domaine) {
  const voulus = new Set([].concat(domaine).map(cleDomaine));
  return async (req, res, next) => {
    try {
      // 1. Admin = accès total
      if (estAdmin(req.user)) return next();

      // 2. Sinon : vérifier la table droit
      const [rows] = await pool.query(
        'SELECT domaine FROM droit WHERE TRIM(users) = ? AND autorise = 0',
        [String(req.user.username).trim()]
      );

      if (!rows.some((r) => voulus.has(cleDomaine(r.domaine)))) {
        throw new AppError("Accès refusé : demandez ce droit à l'administrateur.", 403);
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}