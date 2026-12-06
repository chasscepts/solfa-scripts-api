export const VOICES = new Set(['soprano', 'alto', 'tenor', 'bass']);
export const VERSION = 1;
export const SCORE_VERSIONS = [VERSION];
export const CANONICAL_SCORE_FORMAT = 'choirconnect-canonical-score';
export const SCORE_FORMATS = [CANONICAL_SCORE_FORMAT];
export const METERS = new Set([ '2/4', '3/4', '4/4', '6/8', '9/8', '12/8']);
export const KEY_SIGNATURES = new Set([
  'c-major', 'g-major', 'd-major', 'a-major', 'e-major', 'b-major',
  'f-sharp-major', 'c-sharp-major', 'f-major', 'b-flat-major', 'e-flat-major',
  'a-flat-major', 'd-flat-major', 'g-flat-major', 'c-flat-major',
  'a-minor', 'e-minor', 'b-minor', 'f-sharp-minor', 'c-sharp-minor',
  'g-sharp-minor', 'd-sharp-minor', 'a-sharp-minor', 'd-minor', 'g-minor',
  'c-minor', 'f-minor', 'b-flat-minor', 'e-flat-minor', 'a-flat-minor'
]);
export const BASS_CLEF_VALUE = 'F:4';
export const ALTO_CLEF_VALUE = 'C:3';
export const TENOR_CLEF_VALUE = 'C:4';
export const TREBLE_CLEF_VALUE = 'G:2';
export const CLEFS = new Set([
  TREBLE_CLEF_VALUE, ALTO_CLEF_VALUE, TENOR_CLEF_VALUE, BASS_CLEF_VALUE,
]);

const NOTATION_VALUES = {
  whole: 1,
  half: 2,
  quarter: 4,
  eighth: 8,
  sixteenth: 16,
  'thirty-second': 32,
  'sixty-fourth': 64,
};
const TIME_SIGNATURE_DENOMINATORS = new Set([1, 2, 4, 8, 16, 32, 64, 128]);

const capitalize = (str) => {
  if (!str || typeof str !== 'string') return '';

  return str.charAt(0).toUpperCase() + str.slice(1);
};

const invalid = (message) => {
  throw new Error('Invalid canonical score: ' + message);
};
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonEmptyArray = (value) => Array.isArray(value) && value.length > 0;
const nonEmptyId = (value) => typeof value === 'string' && value.trim().length > 0;
const integer = Number.isSafeInteger;
const fraction = (value, allowZero = false) => object(value)
  && integer(value.numerator)
  && integer(value.denominator)
  && value.denominator > 0
  && (allowZero ? value.numerator >= 0 : value.numerator > 0);
const timeSignatureDefinition = (value) => object(value)
  && integer(value.numerator)
  && value.numerator > 0
  && integer(value.denominator)
  && TIME_SIGNATURE_DENOMINATORS.has(value.denominator);
const addFractions = (left, right) => ({
  denominator: BigInt(left.denominator) * BigInt(right.denominator),
  numerator: (BigInt(left.numerator) * BigInt(right.denominator))
    + (BigInt(right.numerator) * BigInt(left.denominator)),
});
const compareFractions = (left, right) => {
  const leftValue = BigInt(left.numerator) * BigInt(right.denominator);
  const rightValue = BigInt(right.numerator) * BigInt(left.denominator);

  return leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0;
};
const writtenDuration = (notation) => {
  if (!object(notation)
    || !Object.hasOwn(NOTATION_VALUES, notation.type)
    || !integer(notation.dots)
    || notation.dots < 0
    || notation.dots > 3) {
    return null;
  }

  const { tuplet } = notation;
  const actual = tuplet === undefined ? 1 : tuplet?.actual;
  const normal = tuplet === undefined ? 1 : tuplet?.normal;

  if (!integer(actual)
    || !integer(normal)
    || actual < 1
    || normal < 1
    || actual > 32
    || normal > 32
    || (tuplet !== undefined && actual === normal)) {
    return null;
  }

  return {
    denominator: (2 ** notation.dots) * NOTATION_VALUES[notation.type] * actual,
    numerator: (2 ** (notation.dots + 1) - 1) * normal,
  };
};
const assert = (condition, message) => {
  if (!condition) invalid(message);
};

const validatePitch = (pitch, path, report) => {
  const isPitch = object(pitch);

  report(isPitch, `${path} must be an object.`);

  if (!isPitch) return;

  report(['A', 'B', 'C', 'D', 'E', 'F', 'G'].includes(pitch.step),
    `${path}.step must be a pitch letter from A to G.`);
  report(integer(pitch.octave) && pitch.octave >= -1 && pitch.octave <= 9,
    `${path}.octave must be an integer between -1 and 9.`);
  report(integer(pitch.alter) && pitch.alter >= -2 && pitch.alter <= 2,
    `${path}.alter must be an integer between -2 and 2.`);

  if (pitch.courtesy !== undefined) {
    report(typeof pitch.courtesy === 'boolean', `${path}.courtesy must be a boolean.`);
  }

  if (pitch.accidental !== undefined && pitch.accidental !== null) {
    report(integer(pitch.accidental) && pitch.accidental === pitch.alter,
      `${path}.accidental must match the sounding alteration.`);
  }
};

const validateEvent = (event, path, voiceId, report) => {
  const isEvent = object(event);

  report(isEvent, `${path} must be an object.`);

  if (!isEvent) return null;

  report(nonEmptyId(event.id), `${path}.id must be a non-empty string.`);
  report(['note', 'rest'].includes(event.type), `${path}.type must be "note" or "rest".`);

  const validOnset = fraction(event.onset, true);
  const validDuration = fraction(event.duration);

  report(validOnset, `${path}.onset must be a non-negative musical fraction.`);
  report(validDuration, `${path}.duration must be a positive musical fraction.`);

  if (event.voiceId !== undefined) {
    report(event.voiceId === voiceId, `${path}.voiceId belongs to a different voice.`);
  }

  if (event.notation !== undefined) {
    const duration = writtenDuration(event.notation);

    report(duration !== null, `${path}.notation has an invalid written value, dot count, or tuplet.`);

    if (duration !== null && validDuration) {
      report(compareFractions(duration, event.duration) === 0,
        `${path}.notation must match the event duration.`);
    }
  }

  if (event.type === 'note') {
    const validPitches = nonEmptyArray(event.pitches);

    report(validPitches, `${path}.pitches must be a non-empty array for a note.`);

    if (validPitches) {
      const pitches = new Set();

      event.pitches.forEach((pitch, index) => {
        const pitchPath = `${path}.pitches[${index}]`;

        validatePitch(pitch, pitchPath, report);

        if (object(pitch)) {
          const key = `${pitch.step}:${pitch.alter}:${pitch.octave}`;

          report(!pitches.has(key), `${pitchPath} duplicates another pitch in the event.`);
          pitches.add(key);
        }
      });
    }
  } else if (event.type === 'rest') {
    report(event.pitches === undefined
      || (Array.isArray(event.pitches) && event.pitches.length === 0),
    `${path}.pitches must be absent or empty for a rest.`);
  }

  if (!validOnset || !validDuration) return null;

  return {
    end: addFractions(event.onset, event.duration),
    id: event.id,
    start: event.onset,
  };
};

const validateMeasureEvents = (
  measure,
  path,
  voiceId,
  timeSignature,
  eventIds,
  report,
) => {
  const measureDuration = measure.duration || {
    denominator: timeSignature.denominator,
    numerator: timeSignature.numerator,
  };
  const validMeasureDuration = fraction(measureDuration);

  report(validMeasureDuration, `${path}.duration must be a positive musical fraction.`);

  if (!Array.isArray(measure.events) || !validMeasureDuration) return;

  const intervals = [];

  measure.events.forEach((event, index) => {
    const eventPath = `${path}.events[${index}]`;
    const interval = validateEvent(event, eventPath, voiceId, report);

    if (object(event) && nonEmptyId(event.id)) {
      report(!eventIds.has(event.id), `${eventPath}.id duplicates another event ID.`);
      eventIds.add(event.id);
    }

    if (!interval) return;

    report(compareFractions(interval.end, measureDuration) <= 0,
      `${eventPath} extends beyond time signature ${timeSignature.id}.`);
    intervals.push(interval);
  });

  intervals.sort((left, right) => compareFractions(left.start, right.start));

  for (let index = 1; index < intervals.length; index += 1) {
    report(compareFractions(intervals[index].start, intervals[index - 1].end) >= 0,
      `${path} has overlapping events ${intervals[index - 1].id} and ${intervals[index].id}.`);
  }
};

export const validateCanonicalScoreDocument = (document) => {
  assert(object(document), 'Expected an object.');
  assert(document.format === CANONICAL_SCORE_FORMAT && document.version === VERSION,
    'Unsupported format or version.');

  /////////////////// Definitions validation ///////////////////
  assert(object(document.definitions), 'Expected definitions object.');
  const { definitions, layout, score } = document;
  const { clefs, keySignatures, timeSignatures, voices: voicesDef } = definitions;

  assert(nonEmptyArray(clefs), 'Expected non-empty clefs definitions.');
  for (const clef of clefs) {
    assert(CLEFS.has(clef.id), 'Unsupported clef value.');
  }

  assert(nonEmptyArray(keySignatures), 'Expected non-empty key signatures definitions.');
  for (const keySignature of keySignatures) {
    assert(KEY_SIGNATURES.has(keySignature.id), 'Unsupported key signature.');
  }

  assert(nonEmptyArray(timeSignatures), 'Expected non-empty time signatures definitions.');
  const timeSignaturesById = new Map();

  for (const timeSignature of timeSignatures) {
    assert(METERS.has(timeSignature.id), 'Unsupported time signature.');
    assert(timeSignatureDefinition(timeSignature), 'Invalid time signature definition.');
    timeSignaturesById.set(timeSignature.id, timeSignature);
  }

  assert(nonEmptyArray(voicesDef), 'Expected non-empty voices definitions.');
  for (const voice of voicesDef) {
    assert(VOICES.has(voice.id), 'Unsupported voice.');
    assert(clefs.find((c) => c.id === voice.clef), 'Unsupported clef for voice.');
  }

  /////////////////////// Layout validation ///////////////////////
  assert(object(layout), 'Layout must be an object.');
  assert(object(layout.staff), 'Layout must have a staff object.');

  const { staff } = layout;

  assert(Array.isArray(staff.systems) && staff.systems.length > 0, 'Staff systems must be a non-empty array.');

  const measuresIds = new Set();

  for (const system of staff.systems) {
    assert(Array.isArray(system.voices) && system.voices.length > 0, 'System voices must be a non-empty array.');
    let measuresCount = 0;

    for (const voice of system.voices) {
      assert(voicesDef.find((v) => v.id === voice.id), 'Unsupported voice in system.');

      if (measuresCount === 0) {
        measuresCount = voice.measures.length;

        assert(measuresCount > 0, 'Voice must have at least one measure.');
      } else {
        assert(voice.measures.length === measuresCount, 'All voices in a system must have the same number of measures.');
      }

      for (const measure of voice.measures) {
        measuresIds.add(measure);
      }
    }
  }

  /////////////////////// Score validation ///////////////////////
  assert(object(score) && object(score.context) &&
    nonEmptyArray(score.voices), 'Missing score voices or context.');
  const { context, voices } = score;

  assert(timeSignaturesById.has(context.meter), 'Unsupported meter.');
  assert(Number.isFinite(context.tempo) && context.tempo > 0,
    'Tempo must be positive.');
  assert(
    keySignatures.find((ks) => ks.id === context.keySignature),
    'Unsupported key signature.',
  );
  assert(voices.length <= 4, 'More than four voices is not allowed.');
  const voicesSet = new Set();
  const eventIds = new Set();

  for (const voice of voices) {
    assert(
      object(voice)
        && voicesDef.find((v) => v.id === voice.id)
        && !voicesSet.has(voice.id),
      'Duplicate or unknown voice.',
    );
    voicesSet.add(voice.id);
    assert(nonEmptyArray(voice.measures), 'Voice measures must be an array.');
    let activeTimeSignature = timeSignaturesById.get(context.meter);

    for (let measureIndex = 0; measureIndex < voice.measures.length; measureIndex += 1) {
      const measure = voice.measures[measureIndex];
      const measurePath = `score.voices.${voice.id}.measures[${measureIndex}]`;
      const validMeasure = object(measure);

      assert(validMeasure, `${measurePath} must be an object.`);

      if (!validMeasure) continue;

      assert(measuresIds.has(measure.id), 'Measure ID not found in layout.');

      if (measure.timeSignature !== undefined) {
        const nextTimeSignature = timeSignaturesById.get(measure.timeSignature);

        assert(nextTimeSignature,
          `${measurePath}.timeSignature references an unknown definition.`);
        activeTimeSignature = nextTimeSignature;
      }

      assert(Array.isArray(measure.events), `${measurePath}.events must be an array.`);

      validateMeasureEvents(
        measure,
        measurePath,
        voice.id,
        activeTimeSignature,
        eventIds,
        assert,
      );
    }
  }

  if (document.lyrics) {
    assert(object(document.lyrics), 'Lyrics must be an object.');

    if (document.lyrics.inline !== undefined) {
      assert(object(document.lyrics.inline), 'Lyrics inline must be an object.');
      assert(Array.isArray(document.lyrics.inline.solfa), 'Lyrics inline solfa must be an array.');
      assert(Array.isArray(document.lyrics.inline.staff), 'Lyrics inline staff must be an array.');
    }
  }

  return document;
};

export const checkDocumentStatus = (document) => {
  const missingFields = [];

  const assert = (condition, message) => {
    if (!condition) {
      missingFields.push(message);
    }
  };

  assert(object(document), 'Expected document to be an object.');
  assert(document.format === CANONICAL_SCORE_FORMAT && document.version === VERSION,
    'Unsupported format or version.');

  /////////////////// Definitions validation ///////////////////
  assert(object(document.definitions), 'Expected definitions to be an object.');
  const { definitions, layout, score } = document;
  const { clefs, keySignatures, timeSignatures, voices: voicesDef } = definitions;

  assert(nonEmptyArray(clefs), 'Expected a non-empty clefs definitions.');
  for (const clef of clefs) {
    assert(CLEFS.has(clef.id), `Unsupported clef value: ${clef.id}`);
  }

  assert(nonEmptyArray(keySignatures), 'Expected a non-empty key signatures definitions.');
  for (const keySignature of keySignatures) {
    assert(KEY_SIGNATURES.has(keySignature.id), `Unsupported key signature: ${keySignature.id}`);
  }

  assert(nonEmptyArray(timeSignatures), 'Expected non-empty time signatures definitions.');
  const timeSignaturesById = new Map();

  for (const timeSignature of timeSignatures) {
    assert(METERS.has(timeSignature.id), `Unsupported time signature: ${timeSignature.id}`);
    assert(timeSignatureDefinition(timeSignature),
      `Invalid time signature definition: ${timeSignature.id}`);
    timeSignaturesById.set(timeSignature.id, timeSignature);
  }

  assert(nonEmptyArray(voicesDef), 'Expected non-empty voices definitions.');
  for (const voice of voicesDef) {
    assert(VOICES.has(voice.id), `Unsupported voice: ${voice.id}`);
    assert(clefs.find((c) => c.id === voice.clef), `Unsupported clef for voice: ${voice.id}`);
  }

  /////////////////////// Layout validation ///////////////////////
  assert(object(layout), 'Layout must be an object.');
  assert(object(layout.staff), 'Layout must have a staff object.');

  const { staff } = layout;

  assert(Array.isArray(staff.systems) && staff.systems.length > 0, 'Staff systems must be a non-empty array.');

  const measuresIds = new Set();

  for (const system of staff.systems) {
    assert(Array.isArray(system.voices) && system.voices.length > 0, 'System voices must be a non-empty array.');
    let measuresCount = 0;

    for (const voice of system.voices) {
      assert(voicesDef.find((v) => v.id === voice.id), `Voice not found in definitions: ${voice.id}`);

      if (measuresCount === 0) {
        measuresCount = voice.measures.length;

        assert(measuresCount > 0, 'Voice must have at least one measure.');
      } else {
        assert(voice.measures.length === measuresCount, `Voice ${voice.id} must have the same number of measures as others (expected: ${measuresCount}, actual: ${voice.measures.length}).`);
      }

      for (const measure of voice.measures) {
        measuresIds.add(measure);
      }
    }
  }

  /////////////////////// Score validation ///////////////////////
  assert(object(score) && object(score.context) &&
    nonEmptyArray(score.voices), 'Missing score voices or context.');
  const { context, voices } = score;

  assert(timeSignaturesById.has(context.meter),
    `Meter not found in definitions: ${context.meter}`);
  assert(Number.isFinite(context.tempo) && context.tempo > 0,
    'Tempo must be positive.');
  assert(
    keySignatures.find((ks) => ks.id === context.keySignature),
    `Key signature not found in definitions: ${context.keySignature}`,
  );
  assert(voices.length <= 4, 'More than four voices is not allowed.');
  const voicesSet = new Set();
  const eventIds = new Set();

  for (const voice of voices) {
    assert(
      object(voice)
        && voicesDef.find((v) => v.id === voice.id)
        && !voicesSet.has(voice.id),
      `Duplicate or unknown voice: ${voice.id}`,
    );
    voicesSet.add(voice.id);
    assert(nonEmptyArray(voice.measures), `Voice measures must be an array for voice: ${voice.id}`);
    let activeTimeSignature = timeSignaturesById.get(context.meter);

    for (let measureIndex = 0; measureIndex < voice.measures.length; measureIndex += 1) {
      const measure = voice.measures[measureIndex];
      const measurePath = `score.voices.${voice.id}.measures[${measureIndex}]`;
      const validMeasure = object(measure);

      assert(validMeasure, `Measure must be an object for voice: ${voice.id}`);

      if (!validMeasure) continue;

      assert(measuresIds.has(measure.id), `Measure ID not found in layout: ${measure.id}`);

      if (measure.timeSignature !== undefined) {
        const nextTimeSignature = timeSignaturesById.get(measure.timeSignature);

        assert(nextTimeSignature,
          `${measurePath}.timeSignature references an unknown definition.`);

        if (nextTimeSignature) activeTimeSignature = nextTimeSignature;
      }
      
      if (!measure.events?.length) { 
        assert(false, `Measure has no events: ${capitalize(voice.id)}:measure ${measureIndex + 1}`);
        
      }

      assert(
        Array.isArray(measure.events),
        `Measure events must be an array for measure: ${measure.id}`,
      );

      if (activeTimeSignature) {
        validateMeasureEvents(
          measure,
          measurePath,
          voice.id,
          activeTimeSignature,
          eventIds,
          assert,
        );
      }
    }
  }

  if (document.lyrics) {
    assert(object(document.lyrics), 'Lyrics must be an object.');

    if (document.lyrics.inline !== undefined) {
      assert(object(document.lyrics.inline), 'Lyrics inline must be an object.');
      assert(Array.isArray(document.lyrics.inline.solfa), 'Lyrics inline solfa must be an array.');
      assert(Array.isArray(document.lyrics.inline.staff), 'Lyrics inline staff must be an array.');
    }
  }

  return missingFields;
};
