import { Router } from 'express';
import {
  listerElevesVersement,
  listerOperationsVersement,
  creerVersement,
  modifierVersement,
  supprimerVersement,
} from '../controllers/versementController.js';
import { authenticate, requireDroit } from '../middleware/auth.js';

const router = Router();

router.use(authenticate, requireDroit('versement'));
router.get('/eleves', listerElevesVersement);
router.get('/operations', listerOperationsVersement);
router.post('/', creerVersement);
router.put('/:id', modifierVersement);
router.delete('/:id', supprimerVersement);

export default router;
