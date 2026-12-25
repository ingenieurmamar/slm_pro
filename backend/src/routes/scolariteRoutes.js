import { Router } from 'express';
import {
  listerScolarite,
  creerScolarite,
  modifierScolarite,
  supprimerScolarite,
} from '../controllers/scolariteController.js';
import { authenticate, requireDroit } from '../middleware/auth.js';

const router = Router();
const droit = requireDroit(['frais scolarite', 'frais']);

router.get('/', authenticate, listerScolarite);
router.post('/', authenticate, droit, creerScolarite);
// l'année contient un « / » : elle passe aussi en paramètre (?annee_scolaire=&niveau=), plus sûr derrière un proxy
router.put(['/', '/:annee_scolaire/:niveau'], authenticate, droit, modifierScolarite);
router.delete(['/', '/:annee_scolaire/:niveau'], authenticate, droit, supprimerScolarite);

export default router;
