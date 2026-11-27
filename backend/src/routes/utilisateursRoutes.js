import { Router } from 'express';
import { pool } from '../config/db.js';
import {
  listerUtilisateurs,
  creerUtilisateur,
  modifierUtilisateur,
  supprimerUtilisateur,
} from '../controllers/utilisateursController.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

const DOMAINES_PAR_DEFAUT = [
  'Inscription',
  'Reinscription',
  'Versement',
  'Note',
  'Enseignant',
  'Matiere',
  'Emploi',
  'Retirement',
  'Transfert',
  'absence',
  'Signature',
  'Comptabilite',
  'Liste',
  'Certificat',
  'Bulletin',
];

let cachedDroitUserCol = null;

async function getDroitUserCol(executor = pool) {
  if (cachedDroitUserCol) return cachedDroitUserCol;
  const [cols] = await executor.query('SHOW COLUMNS FROM droit');
  const colNames = new Set(cols.map((c) => c.Field));
  cachedDroitUserCol = colNames.has('users')
    ? 'users'
    : colNames.has('username')
      ? 'username'
      : 'users';
  return cachedDroitUserCol;
}

function normaliserDomaine(val = '') {
  return String(val)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function estAdminUser(u = {}) {
  const txt = `${u.type ?? ''} ${u.fonction ?? ''} ${u.role ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  return txt.includes('admin');
}

// Écriture rapide des droits d'un utilisateur en une transaction groupée
async function enregistrerDroitsBatch(conn, targetUsername, parDomaine) {
  const userCol = await getDroitUserCol(conn);
  const entries = Array.from(parDomaine.values());

  await conn.beginTransaction();
  try {
    await conn.query(`DELETE FROM droit WHERE TRIM(${userCol}) = ?`, [targetUsername]);

    if (entries.length > 0) {
      const placeholders = entries.map(() => '(?, ?, ?)').join(', ');
      const values = [];
      for (const entry of entries) {
        values.push(entry.domaine, targetUsername, entry.autorise);
      }
      await conn.query(
        `INSERT INTO droit (domaine, ${userCol}, autorise) VALUES ${placeholders}`,
        values
      );
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  }
}

async function initialiserDroitsRefuses(username) {
  const cleanUser = String(username || '').trim();
  if (!cleanUser) return;

  const parDomaine = new Map();
  for (const dom of DOMAINES_PAR_DEFAUT) {
    parDomaine.set(normaliserDomaine(dom), { domaine: dom, autorise: -1 });
  }

  const conn = await pool.getConnection();
  try {
    await enregistrerDroitsBatch(conn, cleanUser, parDomaine);
  } finally {
    conn.release();
  }
}

router.get('/', authenticate, listerUtilisateurs);

// Création utilisateur : aucun droit accordé par défaut (autorise = -1 sur les 15 domaines)
router.post('/', authenticate, async (req, res, next) => {
  const origJson = res.json.bind(res);
  const origStatus = res.status.bind(res);
  let statusCode = 200;

  res.status = (code) => {
    statusCode = code;
    return res;
  };

  res.json = async (body) => {
    try {
      const createdUsername = String(req.body?.username || body?.username || '').trim();
      if (createdUsername && statusCode < 400) {
        await initialiserDroitsRefuses(createdUsername);
      }
    } catch (e) {
      return next(e);
    }
    return origStatus(statusCode).json(body);
  };

  return creerUtilisateur(req, res, next);
});

router.put('/:username', authenticate, modifierUtilisateur);
router.delete('/:username', authenticate, supprimerUtilisateur);

// Liste des utilisateurs non Administrateur pour la gestion des droits
router.get('/non-admin/liste', authenticate, async (req, res, next) => {
  try {
    const [cols] = await pool.query('SHOW COLUMNS FROM users');
    const colNames = new Set(cols.map((c) => c.Field));
    const safeCols = ['username', 'nom', 'fonction', 'type', 'service', 'statut', 'role'].filter(
      (c) => colNames.has(c)
    );
    const selectClause = safeCols.length
      ? safeCols.join(', ')
      : 'username, nom, fonction, type, statut';
    const [rows] = await pool.query(
      `SELECT ${selectClause} FROM users ORDER BY nom ASC, username ASC`
    );
    const nonAdmins = rows.filter((u) => !estAdminUser(u));
    res.json(nonAdmins);
  } catch (err) {
    next(err);
  }
});

// Lecture des droits (0 = accordé, -1 = refusé) d'un utilisateur non Administrateur
router.get('/:username/droits', authenticate, async (req, res, next) => {
  try {
    const targetUsername = String(req.params.username || '').trim();
    if (!targetUsername) {
      return res.status(400).json({ message: 'username requis' });
    }

    const [usersRows] = await pool.query(
      'SELECT type, fonction FROM users WHERE TRIM(username) = ? LIMIT 1',
      [targetUsername]
    );
    if (!usersRows.length) {
      return res.status(404).json({ message: 'Utilisateur introuvable' });
    }
    if (estAdminUser(usersRows[0])) {
      return res.status(403).json({
        message:
          'La gestion des droits concerne uniquement les utilisateurs non Administrateur',
      });
    }

    const userCol = await getDroitUserCol(pool);
    const [rows] = await pool.query(
      `SELECT domaine, ${userCol} AS users, autorise FROM droit WHERE TRIM(${userCol}) = ?`,
      [targetUsername]
    );

    const mapDroits = new Map();
    for (const dom of DOMAINES_PAR_DEFAUT) {
      mapDroits.set(normaliserDomaine(dom), {
        domaine: dom,
        users: targetUsername,
        autorise: -1,
      });
    }

    for (const r of rows) {
      const key = normaliserDomaine(r.domaine);
      if (!key) continue;
      const authVal = Number(r.autorise) === 0 ? 0 : -1;
      const existant = mapDroits.get(key);
      mapDroits.set(key, {
        domaine: existant ? existant.domaine : String(r.domaine).trim(),
        users: targetUsername,
        autorise: authVal,
      });
    }

    res.json(Array.from(mapDroits.values()));
  } catch (err) {
    next(err);
  }
});

// Mise à jour rapide des droits (0 = accordé, -1 = refusé)
router.put('/:username/droits', authenticate, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const targetUsername = String(req.params.username || '').trim();
    if (!targetUsername) {
      return res.status(400).json({ message: 'username requis' });
    }

    const [usersRows] = await conn.query(
      'SELECT type, fonction FROM users WHERE TRIM(username) = ? LIMIT 1',
      [targetUsername]
    );
    if (!usersRows.length) {
      return res.status(404).json({ message: 'Utilisateur introuvable' });
    }
    if (estAdminUser(usersRows[0])) {
      return res.status(403).json({
        message:
          'La modification des droits concerne uniquement les utilisateurs non Administrateur',
      });
    }

    const droitsEntree = Array.isArray(req.body?.droits) ? req.body.droits : [];
    const parDomaine = new Map();
    for (const dom of DOMAINES_PAR_DEFAUT) {
      parDomaine.set(normaliserDomaine(dom), { domaine: dom, autorise: -1 });
    }
    for (const item of droitsEntree) {
      const key = normaliserDomaine(item?.domaine);
      if (!key) continue;
      const prev = parDomaine.get(key);
      parDomaine.set(key, {
        domaine: prev ? prev.domaine : String(item.domaine).trim(),
        autorise: Number(item?.autorise) === 0 ? 0 : -1,
      });
    }

    await enregistrerDroitsBatch(conn, targetUsername, parDomaine);

    const resultat = Array.from(parDomaine.values()).map((entry) => ({
      domaine: entry.domaine,
      users: targetUsername,
      autorise: entry.autorise,
    }));

    res.json({
      message: 'Droits mis à jour avec succès',
      username: targetUsername,
      droits: resultat,
    });
  } catch (err) {
    next(err);
  } finally {
    conn.release();
  }
});

export default router;