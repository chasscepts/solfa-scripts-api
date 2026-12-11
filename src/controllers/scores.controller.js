import mongoose from 'mongoose';

import {
  Score,
  Song,
  fillScoreFields,
  getPagination,
  pickScoreFields,
  pickSongFields,
  withOptionalTransaction,
  withSession,
} from '../models/index.js';
import { handleError } from '../utils/errors/index.js';
import StatusCodes from '../utils/statusCodes.js';

const isValidObjectId = (id) => {
  return mongoose.isValidObjectId(id);
};

const sendValidationError = (res, error) => {
  if (error?.message?.startsWith('Invalid canonical score:')) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }

  if (error instanceof mongoose.Error.ValidationError) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed.',
      errors: Object.fromEntries(
        Object.entries(error.errors).map(([field, value]) => [
          field,
          value.message,
        ])
      ),
    });
  }

  return null;
};

export const createScore = async (req, res) => {
  let score;
  let song;

  const cleanup = async () => {
    if (score) {
      try {
        await Score.deleteOne({ _id: score._id });
      } catch {
        // ignore any errors while deleting the score
      }
    }
    if (song) {
      try {
        await Song.deleteOne({ _id: song._id });
      } catch {
        // ignore any errors while deleting the song
      }
    }
  };

  try {
    const result = await withOptionalTransaction(Score, async (session) => {
      const data = pickScoreFields(req.body);

      score = await withSession(Score.create(data), session);

      if (!score) {
        return { error: true, status: StatusCodes.UNPROCESSABLE_ENTITY, data: { message: 'Failed to create Score' } };
      }

      const songData = pickSongFields(req.body);

      song = await withSession(Song.create({
        ...songData,
        score: score._id,
      }), session);

      if (!song) {
        return { error: true, status: StatusCodes.UNPROCESSABLE_ENTITY, data: { message: 'Failed to create Song' } };
      }

      return { error: false, status: 200, data: score };
    });

    if (result.error) {
      cleanup();
    }

    return res.status(result.status).json(result.data);
  } catch (error) {
    cleanup();

    const handled = sendValidationError(res, error);

    if (handled) {
      return handled;
    }

    return handleError(error, res);
  }
};

/*
|--------------------------------------------------------------------------
| GET /api/scores
|--------------------------------------------------------------------------
*/

export const listScores = async (req, res) => {
  try {
    const { page, limit, skip } = getPagination(req);

    /*
     * Optional search:
     *
     * GET /api/scores?search=Amazing
     */
    const search = String(req.query.search || '').trim();

    const filter = {};

    if (search) {
      /*
       * Escape regex characters so user input cannot create
       * an uncontrolled regular expression.
       */
      const escapedSearch = search.replace(
        /[.*+?^${}()|[\]\\]/g,
        '\\$&'
      );

      filter.title = {
        $regex: escapedSearch,
        $options: 'i',
      };
    }

    const [scores, total] = await Promise.all([
      Score.find(filter)
        .select(
          'format version score.context createdAt updatedAt'
        )
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Score.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: scores,
      meta: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return handleError(error, res);
  }
};

/*
|--------------------------------------------------------------------------
|| GET /api/scores/:id
|--------------------------------------------------------------------------
*/
export const getScore = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(404).json({
        success: false,
        message: 'Score not found.',
      });
    }

    const score = await Score.findById(id).lean();

    if (!score) {
      return res.status(404).json({
        success: false,
        message: 'Score not found.',
      });
    }

    const song = await Song.findOne({ score: score._id }).lean();

    return res.status(200).json(song ? fillScoreFields(score, song) : score);
  } catch (error) {
    return handleError(error, res);
  }
};

/*
|--------------------------------------------------------------------------
|| PUT /api/scores/:id
|--------------------------------------------------------------------------
*/
export const updateScore = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(404).json({
        success: false,
        message: 'Score not found.',
      });
    }

    const updates = pickScoreFields(req.body);

    /*
     * Prevent PATCH {} from silently succeeding.
     */
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid fields were supplied for update.',
      });
    }

    const score = await Score.findById(id);

    if (!score) {
      return res.status(404).json({
        success: false,
        message: 'Score not found.',
      });
    }

    // preserve existing lyrics block if present. It can be updated separately using PATCH.
    if (score.lyrics?.block) {
      updates.lyrics = updates.lyrics || {};
      updates.lyrics.block = score.lyrics.block;
    }

    Object.assign(score, updates);
    await score.save();

    return res.status(200).json({
      success: true,
      message: 'Score updated successfully.',
      data: score,
    });
  } catch (error) {
    const handled = sendValidationError(res, error);

    if (handled) {
      return handled;
    }

    return handleError(error, res);
  }
};

/*
|--------------------------------------------------------------------------
||| PATCH /api/scores/:id
|--------------------------------------------------------------------------
*/
export const patchScore = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(404).json({
        success: false,
        message: 'Score not found.',
      });
    }

    const updates = pickScoreFields(req.body);

    /*
     * Prevent PATCH {} from silently succeeding.
     */
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid fields were supplied for update.',
      });
    }

    const score = await Score.findById(id);

    if (!score) {
      return res.status(404).json({
        success: false,
        message: 'Score not found.',
      });
    }

    const existing = score.toObject();

    for (const key of Object.keys(updates)) {
      const value = updates[key];
      const type = typeof value; 
      
      if (value === null || Array.isArray(value) || ['number', 'string', 'boolean'].includes(type)) {
        score[key] = value;
      } else {
        score[key] = { ...existing[key], ...value }
      }
    }

    await score.save();

    return res.status(200).json({
      success: true,
      message: 'Score updated successfully.',
      data: score,
    });
  } catch (error) {
    const handled = sendValidationError(res, error);

    if (handled) {
      return handled;
    }

    return handleError(error, res);
  }
};

/*
|--------------------------------------------------------------------------
| DELETE /api/scores/:id
|--------------------------------------------------------------------------
*/
export const deleteScore = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(404).json({
        success: false,
        message: 'Score not found.',
      });
    }

    const score = await Score.findOneAndUpdate(
      { _id: id },
      { $set: { isDeleted: true } },
      {
        
        context: 'query',
        returnDocument: 'after',
        runValidators: true,
      },
    );

    if (!score) {
      return res.status(404).json({
        success: false,
        message: 'Score not found.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Score deleted successfully.',
    });
  } catch (error) {
    return handleError(error, res);
  }
};

export const updateScoreSong = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(404).json({
        success: false,
        message: 'Score not found.',
      });
    }

    const updates = pickSongFields(req.body);

    /*
     * Prevent PATCH {} from silently succeeding.
     */
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid fields were supplied for update.',
      });
    }

    const song = await Song.findOne({ score: id });

    if (!song) {
      return res.status(404).json({
        success: false,
        message: 'Song not found.',
      });
    }

    const updated = await Song.findByIdAndUpdate(song._id, updates);

    return res.status(200).json({
      success: true,
      message: 'Score updated successfully.',
      data: updated,
    });
  } catch (err) {
    handleError(err, res);
  }
};
