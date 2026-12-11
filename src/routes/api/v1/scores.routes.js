import { Router } from 'express';

import {
  createScore,
  listScores,
  getScore,
  updateScore,
  patchScore,
  deleteScore,
  updateScoreSong,
} from '../../../controllers/scores.controller.js';
import { authenticate, authorizeLeastComposer } from '../../../middlewares/authenticate.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(authorizeLeastComposer());

router.post('/', createScore);
router.get('/', listScores);
router.get('/:id', getScore);
router.put('/:id', updateScore);
router.patch('/:id', patchScore);
router.delete('/:id', deleteScore);
router.put('/:id/song', updateScoreSong);

export default router;
