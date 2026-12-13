// Notes, scales and tunings.
// Everything is expressed in cents above the root so that quarter-tone scales
// (Bayati, Rast, Saba ...) and just intonation work the same way as 12-TET.

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// 5-limit just intonation ratios for the 12 chromatic steps above a root.
const JUST_RATIOS = [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 9 / 5, 15 / 8];

const DEGREE_LABELS = ['1', '♭2', '2', '♭3', '3', '4', '♯4', '5', '♭6', '6', '♭7', '7'];

/**
 * Scale library. `cents` lists the degrees inside one octave (root = 0).
 * `notes`, when given, are the notes the finger holes play by default for that scale.
 */
export const SCALES = {
  egyptian: { name: 'Egyptian (1 3 4 5 ♭6)', cents: [0, 400, 500, 700, 800], notes: [0, 400, 500, 700, 800, 1200] },
  // Five-hole kaval: the holes give 1 2 ♭3 ♯4 5 6; ♭7 and the octave are overblown harmonics.
  kaval: { name: 'Kaval (1 2 ♭3 ♯4 5 6 ♭7)', cents: [0, 200, 300, 600, 700, 900, 1000], notes: [0, 200, 300, 600, 700, 900] },
  gypsy: { name: 'Gypsy scale (1 2 ♭3 ♯4 5 ♭6)', cents: [0, 200, 300, 600, 700, 800], notes: [0, 200, 300, 600, 700, 800] },
  hijaz: { name: 'Hijaz (Phrygian dominant)', cents: [0, 100, 400, 500, 700, 800, 1000] },
  hijazkar: { name: 'Hijaz Kar (double harmonic)', cents: [0, 100, 400, 500, 700, 800, 1100] },
  kurd: { name: 'Kurd (Phrygian)', cents: [0, 100, 300, 500, 700, 800, 1000] },
  nahawand: { name: 'Nahawand (natural minor)', cents: [0, 200, 300, 500, 700, 800, 1000] },
  harmonicMinor: { name: 'Harmonic minor', cents: [0, 200, 300, 500, 700, 800, 1100] },
  dorian: { name: 'Dorian', cents: [0, 200, 300, 500, 700, 900, 1000] },
  major: { name: 'Major (Ajam)', cents: [0, 200, 400, 500, 700, 900, 1100] },
  mixolydian: { name: 'Mixolydian', cents: [0, 200, 400, 500, 700, 900, 1000] },
  minorPentatonic: { name: 'Minor pentatonic (Native American)', cents: [0, 300, 500, 700, 1000] },
  majorPentatonic: { name: 'Major pentatonic', cents: [0, 200, 400, 700, 900] },
  akebono: { name: 'Akebono (Japanese)', cents: [0, 200, 300, 700, 800] },
  insen: { name: 'In-sen (Japanese)', cents: [0, 100, 500, 700, 1000] },
  bayati: { name: 'Bayati (quarter tone)', cents: [0, 150, 300, 500, 700, 800, 1000] },
  rast: { name: 'Rast (quarter tone)', cents: [0, 200, 350, 500, 700, 900, 1050] },
  saba: { name: 'Saba (quarter tone)', cents: [0, 150, 300, 400, 700, 800, 1000] },
};

export function noteToMidi(note, octave) {
  let i = NOTE_NAMES.indexOf(note);
  if (i < 0) i = FLAT_NAMES.indexOf(note);
  if (i < 0) throw new Error(`Unknown note name: ${note}`);
  return 12 * (octave + 1) + i;
}

export function midiToFreq(midi, a4 = 440) {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

/** Cents between two frequencies (positive when f is sharp of ref). */
export function centsBetween(f, ref) {
  return 1200 * Math.log2(f / ref);
}

/**
 * Frequency of a scale step.
 * @param rootFreq frequency of the root
 * @param cents nominal cents above the root (may exceed 1200)
 * @param temperament 'equal' | 'just' — just only re-tunes steps that fall on a 12-TET semitone
 */
export function stepFreq(rootFreq, cents, temperament = 'equal') {
  if (temperament === 'just' && Math.abs(cents / 100 - Math.round(cents / 100)) < 1e-6) {
    const semis = Math.round(cents / 100);
    const oct = Math.floor(semis / 12);
    return rootFreq * JUST_RATIOS[((semis % 12) + 12) % 12] * Math.pow(2, oct);
  }
  return rootFreq * Math.pow(2, cents / 1200);
}

/** Human label for a scale degree given in cents above the root: 1, ♭2, 3 ... 8 */
export function degreeLabel(cents) {
  const semis = cents / 100;
  const near = Math.round(semis);
  const oct = Math.floor(near / 12);
  const within = ((near % 12) + 12) % 12;
  let label = DEGREE_LABELS[within];
  if (oct >= 1) {
    // 8, ♭9, 9 ...
    const m = label.match(/^([♭♯]?)(\d)$/);
    label = m[1] + (Number(m[2]) + 7 * oct);
  }
  const off = Math.round((semis - near) * 100);
  if (off > 5) label += '+'; // quarter tone above
  if (off < -5) label += '−';
  return label;
}

/** Nearest 12-TET note name (with octave) and the deviation in cents. */
export function freqToName(freq, a4 = 440, preferFlats = false) {
  const midiFloat = 69 + 12 * Math.log2(freq / a4);
  const midi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - midi) * 100);
  const names = preferFlats ? FLAT_NAMES : NOTE_NAMES;
  const name = names[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return { name, octave, cents, label: `${name}${octave}` + (Math.abs(cents) >= 5 ? (cents > 0 ? ` +${cents}¢` : ` −${-cents}¢`) : '') };
}

/**
 * Build the list of sounding notes of an instrument.
 * @returns [{cents, freq, degree, name}] ascending; first entry is the root (all holes closed).
 */
export function buildTargets({ key, a4 = 440, temperament = 'equal', notes }) {
  const rootFreq = midiToFreq(noteToMidi(key.note, key.octave), a4);
  const preferFlats = /b$/.test(key.note);
  return notes.map((cents) => {
    const freq = stepFreq(rootFreq, cents, temperament);
    return { cents, freq, degree: degreeLabel(cents), name: freqToName(freq, a4, preferFlats).label };
  });
}
