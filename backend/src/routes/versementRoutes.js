import { Router } from 'express';
import {
  listerOperationsVersement,
  etatVersementsParClasse,
  creerVersement,
  modifierVersement,
  supprimerVersement,
} from '../controllers/versementController.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

router.get('/operations', authenticate, listerOperationsVersement);
router.get('/etat', authenticate, etatVersementsParClasse);
router.post('/', authenticate, creerVersement);
router.put('/:id', authenticate, modifierVersement);
router.delete('/:id', authenticate, supprimerVersement);

export default router;