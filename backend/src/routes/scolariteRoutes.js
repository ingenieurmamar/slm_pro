import { Router } from 'express';
import {
  listerScolarite,
  creerScolarite,
  modifierScolarite,
  supprimerScolarite,
} from '../controllers/scolariteController.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

router.get('/', authenticate, listerScolarite);
router.post('/', authenticate, creerScolarite);
router.put('/:annee_scolaire/:niveau', authenticate, modifierScolarite);
router.delete('/:annee_scolaire/:niveau', authenticate, supprimerScolarite);

export default router;