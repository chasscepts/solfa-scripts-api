import { Schema, model } from 'mongoose';

import {
  SONG_RESOURCE_MEDIA_TYPES,
  SONG_RESOURCE_TYPES,
} from '../utils/constants/songs.js';

const songResourceSchema = new Schema({
  description: { type: String, required: false, default: '' },
  isDeleted: { type: Boolean, default: false },
  mediaType: { type: String, enum: SONG_RESOURCE_MEDIA_TYPES, required: true },
  song: { type: Schema.Types.ObjectId, ref: 'Song', required: true },
  title: { type: String, required: true },
  type: { type: String, enum: SONG_RESOURCE_TYPES, default: 'other' },
  url: { type: String, required: true },
}, { timestamps: true });

const SongResource = model('SongResource', songResourceSchema);

export default SongResource;
