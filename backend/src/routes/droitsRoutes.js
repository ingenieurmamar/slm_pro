import { Router } from 'express';
import { pool } from '../config/db.js';
import { authenticate, estAdmin } from '../middleware/auth.js';

const router = Router();

// Liste des domaines existants (utilisée pour un admin)
const TOUS_LES_DOMAINES = [
  'inscription',
  'reinscription',
  'versement',
  'frais scolarite',
  'notes',
  'classe',
  'matieres',
  'repartition',
  'enseignant',
  'bulletin',
  'certificat',
  'releve',
  'sms',
  'utilisateur',
  'profil',
];

router.get('/me', authenticate, async (req, res, next) => {
  try {
    // Admin → tous les droits
    if (estAdmin(req.user)) {
      return res.json(TOUS_LES_DOMAINES);
    }

    // Sinon → ceux de la table droit
    // Convention : autorise = 0 → autorisé, autorise = -1 → refusé
    const [rows] = await pool.query(
      'SELECT TRIM(domaine) AS domaine FROM droit WHERE TRIM(users) = ? AND autorise = 0',
      [String(req.user.username).trim()]
    );
    res.json(rows.map((r) => r.domaine));
  } catch (err) {
    next(err);
  }
});

export default router;