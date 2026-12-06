import mongoose from 'mongoose';

import { validateCanonicalScoreDocument, SCORE_FORMATS, SCORE_VERSIONS } from '../utils/canonicalScore.js';

const { Schema } = mongoose;

const DefaultLyrics = {
  block: null,
  inline: { solfa: [], staff: [] },
};

const InlineLyricsSchema = new Schema({
  solfa: { type: [Schema.Types.Mixed], required: false, default: [] },
  staff: { type: [Schema.Types.Mixed], required: false, default: [] },
}, {
  _id: false,
  timestamps: false,
  versionKey: false,
});

const LyricsSchema = new Schema({
  block: { type: Schema.Types.Mixed, required: false, default: null },
  inline: { type: InlineLyricsSchema, required: false, default: { solfa: [], staff: [] } },
}, {
  _id: false,
  timestamps: false,
  versionKey: false,
});

const ScoreSchema = new Schema({
  annotations: { type: Schema.Types.Mixed, required: false },
  definitions: { type: Schema.Types.Mixed, required: true },
  format: { type: String, enum: SCORE_FORMATS, required: true },
  isDeleted: { type: Boolean, default: false },
  layout: { type: Schema.Types.Mixed, required: true },
  lyrics: { type: LyricsSchema, required: false, default: DefaultLyrics },
  score: { type: Schema.Types.Mixed, required: true },
  version: { type: Number, enum: SCORE_VERSIONS, required: true },
}, {
  minimize: false,
  strict: true,
  timestamps: true,
  versionKey: false,
});

ScoreSchema.pre('validate', function () {
  validateCanonicalScoreDocument(this.toObject());
});

const Score = mongoose.model('Score', ScoreSchema);

export default Score;
