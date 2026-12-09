import {
  ReferenceScript,
  Score,
  Song,
  SongResource,
  getPagination,
  isValidObjectId,
  pickReferenceScriptFields,
  pickSongFields,
} from '../models/index.js';
import { checkDocumentStatus } from '../utils/canonicalScore.js';
import { SongResourceTypes } from '../utils/constants/songs.js';

import { handleError } from '../utils/errors/index.js';
import { assertEditorOrAdmin, Roles } from '../utils/roles.js';

const CATEGORIES = [
  { field: 'devotionalFocus', label: 'Devotional Focus' },
  { field: 'liturgicalFunction', label: 'Liturgical Function' },
  { field: 'liturgicalSeason', label: 'Liturgical Season' },
  { field: 'musicalStyle', label: 'Musical Style' },
];

const checkSongStatus = async (song, score) => {
  try {
    let songScore = score;

    if (!songScore) {
      songScore = await Score.findOne({ _id: song.score, isDeleted: false }).lean();
    }

    if (!songScore) {
      throw new Error('Score not found');
    }

    const songResources = await SongResource.find({
      song: song._id,
      isDeleted: false,
      $or: [
        { type: SongResourceTypes.STAFF_SHEET },
        { type: SongResourceTypes.SOLFA_SHEET }
      ],
    }).lean();
    const scoreStatus = checkDocumentStatus(songScore);
    const categorization = [];
    const resources = [];

    CATEGORIES.forEach((category) => {
      if (!song[category.field]) {
        categorization.push(category.label);
      }
    });

    [
      SongResourceTypes.STAFF_SHEET,
      SongResourceTypes.SOLFA_SHEET,
    ].forEach((type) => {
      if (!songResources.find((res) => res.type === type)) {
        resources.push(type);
      }
    });

    const data = {
      canPublish: categorization.length === 0 && resources.length === 0 && scoreStatus.length === 0,
      status: { categorization, resources, score:scoreStatus },
    };

    return { error: null, data };
  } catch (error) {
    return { error, data: { canPublish: false, status: null } };
  }
};

export const listSongs = async (req, res) => {
  try {
    const {
      editor,
      devotionalFocus,
      liturgicalFunction,
      liturgicalSeason,
      musicalStyle,
      q,
    } = req.query;
    const { limit, page, skip } = getPagination(req);

    let query = {
      isDeleted: false,
      // isPublished: true,
    };

    if (q && typeof q === 'string') {
      const search = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { composer: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }

    if (devotionalFocus) {
      query.devotionalFocus = devotionalFocus;
    }
    if (liturgicalFunction) {
      query.liturgicalFunction = liturgicalFunction;
    }
    if (liturgicalSeason) {
      query.liturgicalSeason = liturgicalSeason;
    }
    if (musicalStyle) {
      query.musicalStyle = musicalStyle;
    }

    const [songs, total] = await Promise.all([
      Song.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Song.countDocuments(query),
    ]);

    const songIds = songs.map((song) => song._id);
    const songResources = await SongResource.find({
      song: { $in: songIds },
      isDeleted: false,
    }).lean();

    songs.forEach((song) => {
      const id = song._id.toString();

      song.resources = songResources.filter((res) => res.song.toString() === id);
    });

    return res.status(200).json({
      success: true,
      items: songs,
      pagination: {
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

export const listSongsAdmin = async (req, res) => {
  try {
    const {
      editor,
      devotionalFocus,
      liturgicalFunction,
      liturgicalSeason,
      musicalStyle,
      published,
      q,
    } = req.query;
    const { limit, page, skip } = getPagination(req);

    let query;

    if (q && typeof q === 'string') {
      const search = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

      query = {
        $or: [
          { title: { $regex: search, $options: 'i' } },
          { composer: { $regex: search, $options: 'i' } },
          { description: { $regex: search, $options: 'i' } },
        ],
      };
    }
    if (editor) {
      query ||= {};

      if (isValidObjectId(editor)) {
        query.editor = editor;
      } else {
        query.editor = req.user._id;
      }
    }

    if (!query) {
      if (req.user.role === Roles.ADMIN || req.user.role === Roles.SUPER_ADMIN) {
        query = {};
      } else {
        query = { editor: req.user._id };
      }
    }

    if (published === 'true') {
      query.isPublished = true;
    } else if (published === 'false') {
      query.isPublished = false;
    }
    if (devotionalFocus) {
      query.devotionalFocus = devotionalFocus;
    }
    if (liturgicalFunction) {
      query.liturgicalFunction = liturgicalFunction;
    }
    if (liturgicalSeason) {
      query.liturgicalSeason = liturgicalSeason;
    }
    if (musicalStyle) {
      query.musicalStyle = musicalStyle;
    }

    const [songs, total] = await Promise.all([
      Song.find(query).skip(skip).limit(limit).lean(),
      Song.countDocuments(query)
    ]);

    res.status(200).json({
      items: songs,
      pagination: {
        limit,
        page,
        pages: Math.ceil(total / limit),
        total,
      },
    });
  } catch (error) {
    console.log(error);
    return handleError(error, res);
  }
};

export const getSong = async (req, res) => {
  try {
    const { id } = req.params;

    const song = await Song.findById(id).lean();

    if (!song) {
      return res.status(404).json({ message: 'Song not found' });
    }

    res.status(200).json(song);
  } catch (error) {
    return handleError(error, res);
  }
};

export const updateSong = async (req, res) => {
  try {
    const { id } = req.params;
    const songData = req.body;
    
    const fields = pickSongFields(songData, { throwOnTitleMissing: false });

    const song = await Song.findByIdAndUpdate(id, fields, { new: true }).lean();

    if (!song) {
      return res.status(404).json({ message: 'Song not found' });
    }

    const scriptFields = pickReferenceScriptFields(fields);

    if (Object.keys(scriptFields).length > 0) {
      await ReferenceScript.findOneAndUpdate(
        { song: song._id },
        { $set: scriptFields },
      );
    }

    res.status(200).json(song);
  } catch (error) {
    return handleError(error, res);
  }
};

export const deleteSong = async (req, res) => {
  try {
    const { id } = req.params;

    const song = await Song.findByIdAndUpdate(id, { isDeleted: true });

    if (!song) {
      return res.status(404).json({ message: 'Song not found' });
    }

    res.status(200).json({ message: 'Song deleted successfully' });
  } catch (error) {
    return handleError(error, res);
  }
};

export const getSongStatus = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(404).json({
        success: false,
        message: 'Song not found.',
      });
    }

    const song = await Song
      .findOne({ _id: id, isDeleted: false })
      .populate('score')
      .lean();

    if (!song) {
      return res.status(404).json({
        success: false,
        message: 'Song not found.',
      });
    }

    const { data, error } = await checkSongStatus(song, song.score);

    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message || 'An error occurred.',
      });
    }

    if (!data.status) {
      return res.status(400).json({
        success: false,
        message: 'Song status could not be determined.',
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        isPublished: song.isPublished,
        canPublish: data.canPublish,
        status: data.status,
        song: { ...song, score: song.score._id },
      },
    });
  } catch (error) {
    return handleError(error, res);
  }
};

export const publishSong = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(404).json({
        success: false,
        message: 'Song not found.',
      });
    }

    const song = await Song
      .findOne({ _id: id, isDeleted: false })
      .populate('score')
      .lean();

    if (!song) {
      return res.status(404).json({
        success: false,
        message: 'Song not found.',
      });
    }

    assertEditorOrAdmin(req, song);

    const { data, error } = await checkSongStatus(song, song.score);

    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message || 'An error occurred.',
      });
    }

    if (!data.canPublish) {
      return res.status(400).json({
        success: false,
        message: 'Song cannot be published. Please check the song status.',
      });
    }

    await Song.findByIdAndUpdate(id, { isPublished: true });

    return res.status(200).json({
      success: true,
      message: 'Song published successfully.',
    });
  } catch (error) {
    return handleError(error, res);
  }
};

export const createResource = async (req, res) => {
  try {
    const songId = req.params.id;
    const { title, description, mediaType, type, url } = req.body;

    if (!isValidObjectId(songId)) {
      return res.status(404).json({
        success: false,
        message: 'Song not found.',
      });
    }

    const song = await Song.findOne({ _id: songId, isDeleted: false });

    if (!song) {
      return res.status(404).json({
        success: false,
        message: 'Song not found.',
      });
    }

    assertEditorOrAdmin(req, song);

    const resource = await SongResource.create({
      song: song._id,
      title,
      description: description || '',
      mediaType,
      type,
      url,
    });

    return res.status(201).json({
      success: true,
      data: resource,
    });
  } catch (error) {
    return handleError(error, res);
  }
};
