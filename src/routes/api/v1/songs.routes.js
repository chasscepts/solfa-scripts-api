import express from 'express';

import {
  listSongs,
  listSongsAdmin,
  getSong,
  updateSong,
  deleteSong,
  getSongStatus,
  publishSong,
  createResource,
} from '../../../controllers/songs.controller.js';
import { authenticate, authorizeLeastComposer } from '../../../middlewares/authenticate.js';
import validate from '../../../middlewares/validations/index.js';
import { idCheck } from '../../../middlewares/validations/common.js';
import { updateSongSchema } from '../../../middlewares/validations/songs.js';

const router = express.Router();

router.get('/', listSongs);

router.use(authenticate);

router.get('/admin', authorizeLeastComposer(), listSongsAdmin);
router.get(
  '/:id/status',
  validate(idCheck, 'params'),
  authorizeLeastComposer(),
  getSongStatus,
);
router.get('/:id', validate(idCheck, 'params'), getSong);
router.put(
  '/:id',
  validate(updateSongSchema, 'body'),
  authorizeLeastComposer(),
  updateSong,
);
router.delete(
  '/:id',
  validate(idCheck, 'params'),
  authorizeLeastComposer(),
  deleteSong,
);
router.post(
  '/:id/publish',
  validate(idCheck, 'params'),
  authorizeLeastComposer(),
  publishSong,
);
router.post(
  '/:id/resources',
  validate(idCheck, 'params'),
  authorizeLeastComposer(),
  createResource,
);

export default router;
