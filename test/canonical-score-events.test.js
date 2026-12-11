import assert from 'node:assert/strict';

import {
  checkDocumentStatus,
  validateCanonicalScoreDocument,
} from '../src/utils/canonicalScore.js';

const fraction = (numerator, denominator) => ({ denominator, numerator });

const rest = (id, onset, duration, notation) => ({
  duration,
  id,
  notation,
  onset,
  type: 'rest',
  voiceId: 'soprano',
});

const note = (id, onset, duration, notation) => ({
  ...rest(id, onset, duration, notation),
  pitches: [{ alter: 1, octave: 4, step: 'F' }],
  type: 'note',
});

const document = () => ({
  definitions: {
    clefs: [{ id: 'G:2' }],
    keySignatures: [{ id: 'c-major' }],
    timeSignatures: [
      { denominator: 4, id: '3/4', numerator: 3 },
      { denominator: 4, id: '2/4', numerator: 2 },
    ],
    voices: [{ clef: 'G:2', id: 'soprano' }],
  },
  format: 'choirconnect-canonical-score',
  layout: {
    staff: {
      systems: [{
        voices: [{ id: 'soprano', measures: ['measure-1', 'measure-2', 'measure-3'] }],
      }],
    },
  },
  score: {
    context: {
      keySignature: 'c-major',
      meter: '3/4',
      tempo: 96,
    },
    voices: [{
      id: 'soprano',
      measures: [
        {
          events: [
            rest('event-1', fraction(0, 1), fraction(1, 4), { dots: 0, type: 'quarter' }),
            note('event-2', fraction(1, 4), fraction(1, 8), { dots: 0, type: 'eighth' }),
            note('event-3', fraction(3, 8), fraction(1, 8), { dots: 0, type: 'eighth' }),
            note('event-4', fraction(1, 2), fraction(1, 4), { dots: 0, type: 'quarter' }),
          ],
          id: 'measure-1',
          start: fraction(0, 1),
        },
        {
          events: [
            rest('event-5', fraction(0, 1), fraction(1, 2), { dots: 0, type: 'half' }),
          ],
          id: 'measure-2',
          start: fraction(3, 4),
          timeSignature: '2/4',
        },
        {
          events: [
            note('event-6', fraction(0, 1), fraction(1, 2), { dots: 0, type: 'half' }),
          ],
          id: 'measure-3',
          start: fraction(5, 4),
        },
      ],
    }],
  },
  version: 1,
});

describe('canonical score event validation', () => {
  it('accepts valid events and inherited time signatures', () => {
    const input = document();

    assert.equal(validateCanonicalScoreDocument(input), input);
    assert.deepEqual(checkDocumentStatus(input), []);
  });

  it('uses the most recent measure time signature', () => {
    const input = document();

    input.score.voices[0].measures[2].events[0] = note(
      'event-6',
      fraction(1, 4),
      fraction(1, 2),
      { dots: 0, type: 'half' },
    );

    assert.throws(() => validateCanonicalScoreDocument(input), /beyond time signature 2\/4/);
    assert(checkDocumentStatus(input).some((message) => /beyond time signature 2\/4/.test(message)));
  });

  it('requires measure time signatures to reference a definition', () => {
    const input = document();

    input.score.voices[0].measures[1].timeSignature = 'unknown-meter';

    assert.throws(() => validateCanonicalScoreDocument(input), /unknown definition/);
  });

  it('rejects malformed notes and mismatched notation durations', () => {
    const missingPitches = document();
    const mismatchedNotation = document();

    missingPitches.score.voices[0].measures[2].events[0].pitches = [];
    mismatchedNotation.score.voices[0].measures[2].events[0].notation.type = 'quarter';

    assert.throws(() => validateCanonicalScoreDocument(missingPitches), /pitches must be a non-empty array/);
    assert.throws(() => validateCanonicalScoreDocument(mismatchedNotation), /notation must match/);
  });

  it('rejects overlapping events', () => {
    const input = document();

    input.score.voices[0].measures[0].events[1].onset = fraction(0, 1);

    assert.throws(() => validateCanonicalScoreDocument(input), /overlapping events/);
  });
});
