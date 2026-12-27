import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import Module from './vendor/manifold-3d/manifold.js';
import { SCALES, NOTE_NAMES, degreeLabel } from './src/music.js';
import { designInstrument, analyseTuning, filingChart, upperMultiple, calibrateFromPlainTube, headTest, boreAdvice, wallAdvice, holeAdvice, completeSpec, layoutHead, ductParams, beakLayout, windwayShape } from './src/design.js';
import { TECHNIQUES, addOps, shapeText } from './src/filing.js';
import { headDrawing } from './headdrawing.js';
import { Tuner } from './tuner.js';
import { freqToName } from './src/music.js';
import { createGeometry, partFiles, toZip } from './src/geometry.js';
import { PATTERNS, MARKS, FINISHES, patternSvg, markScaleText } from './src/decor.js';
import { PRESETS } from './src/presets.js';
import { report, fileBase } from './src/report.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null) e.append(kid);
  return e;
};

// ------------------------------------------------------------------ state
const STORE = 'flute-generator-v1';
const state = {
  presetId: 'kaval-g-gypsy-template',
  spec: completeSpec(PRESETS['kaval-g-gypsy-template']),
  viewMode: 'assembled',
  tab: 'play',
  tune: null, // tuning session of the instrument on screen (see tuneSession)
  tuneResult: null,
};
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (saved?.spec) {
    state.spec = completeSpec(saved.spec);
    state.presetId = saved.presetId || '';
  }
} catch {
  /* start fresh */
}
const persist = () => localStorage.setItem(STORE, JSON.stringify({ spec: state.spec, presetId: state.presetId }));

let geo = null;
let design = null;
let built = []; // [{part, assembled, print, stats}]
let tied = null; // all printed pieces linked by break-off ties: {print, stats, members, ties}

// --------------------------------------------------------------- controls
const HEADS = [
  { id: 'clarinet', title: 'Clarinet', text: 'your own mouthpiece and reed' },
  { id: 'fipple', title: 'Fipple', text: 'kaval style, printed' },
  { id: 'whistle', title: 'Irish whistle', text: 'beak and front window, printed' },
  { id: 'naf', title: 'Native', text: 'air chamber and block, printed' },
];

function scaleCents() {
  const sc = SCALES[state.spec.scale];
  return sc ? sc.cents : [...new Set(state.spec.notes.map((c) => ((c % 1200) + 1200) % 1200))].sort((a, b) => a - b);
}

function setNotesFromChips(mask, octave) {
  const cents = scaleCents().filter((_, i) => mask[i]);
  if (octave) cents.push(1200);
  state.spec.notes = cents;
}

function currentMask() {
  const cents = scaleCents();
  return { mask: cents.map((c) => state.spec.notes.includes(c)), octave: state.spec.notes.includes(1200) };
}

function num(label, get, set, { min, max, step = 1, hint, key, badge } = {}) {
  const input = el('input', { type: 'number', min, max, step, value: get() });
  input.addEventListener('change', () => {
    let v = parseFloat(input.value);
    if (Number.isNaN(v)) v = get();
    if (min != null) v = Math.max(min, v);
    if (max != null) v = Math.min(max, v);
    set(v);
    input.value = get(); // a setter may correct the value
    changed();
  });
  return el(
    'label',
    { class: 'field', 'data-key': key },
    el('span', {}, badge ? el('i', { class: 'badge' }, String(badge)) : null, label, hint ? el('small', {}, hint) : null),
    input,
  );
}

function pick(label, options, get, set, hint) {
  const select = el('select', {}, options.map(([v, t]) => el('option', { value: v }, t)));
  select.value = get();
  select.addEventListener('change', () => {
    set(select.value);
    changed(true);
  });
  return el('label', { class: 'field' }, el('span', {}, label, hint ? el('small', {}, hint) : null), select);
}

function check(label, get, set, hint) {
  const input = el('input', { type: 'checkbox' });
  input.checked = get();
  input.addEventListener('change', () => {
    set(input.checked);
    changed(true);
  });
  return el('label', { class: 'field' }, el('span', {}, label, hint ? el('small', {}, hint) : null), input);
}

// Settings are grouped in tabs; only the open tab is built.
const SETTINGS_TABS = [
  ['tuning', 'Tuning'],
  ['mouth', 'Mouthpiece'],
  ['finger', 'Fingering'],
  ['body', 'Body'],
  ['decor', 'Decoration'],
  ['print', 'Print'],
];
const TAB_STORE = 'flute-generator-settings-tab';
state.stab = SETTINGS_TABS.some(([id]) => id === localStorage.getItem(TAB_STORE)) ? localStorage.getItem(TAB_STORE) : 'tuning';

function openSettings(tab) {
  const was = state.stab;
  state.stab = tab;
  localStorage.setItem(TAB_STORE, tab);
  if (tab === 'mouth' && state.viewMode !== 'mouth') setViewMode('mouth');
  else if (was === 'mouth' && tab !== 'mouth' && state.viewMode === 'mouth') setViewMode(state.lastView3d || 'assembled');
  renderControls();
}

function renderControls() {
  const root = $('#controls');
  state.refreshers = []; // guided sliders and the drawing re-read the settings through these
  const nav = el(
    'nav',
    { class: 'stabs', role: 'tablist' },
    SETTINGS_TABS.map(([id, title]) => el('button', { class: state.stab === id ? 'on' : '', role: 'tab', 'aria-selected': state.stab === id ? 'true' : 'false', onclick: () => openSettings(id) }, title)),
  );
  const pane = el('div', { class: 'spane' });
  ({ tuning: tuningSettings, mouth: mouthSettings, finger: fingerSettings, body: bodySettings, decor: decorSettings, print: printSettings })[state.stab](pane, state.spec);
  root.replaceChildren(nav, pane);
}

function tuningSettings(root, s) {
  root.append(el('h2', {}, 'Key'));
  const noteSel = el('select', {}, NOTE_NAMES.map((n) => el('option', { value: n }, n)));
  noteSel.value = s.key.note;
  noteSel.addEventListener('change', () => {
    s.key.note = noteSel.value;
    changed();
  });
  const octSel = el('select', {}, [2, 3, 4, 5].map((o) => el('option', { value: o }, String(o))));
  octSel.value = s.key.octave;
  octSel.addEventListener('change', () => {
    s.key.octave = Number(octSel.value);
    changed();
  });
  root.append(el('label', { class: 'field' }, el('span', {}, 'Lowest note', el('small', {}, 'all holes closed')), el('span', { class: 'row' }, noteSel, octSel)));
  root.append(num('A4 reference (Hz)', () => s.a4, (v) => (s.a4 = v), { min: 400, max: 470, step: 1 }));
  root.append(
    pick(
      'Temperament',
      [
        ['equal', 'Equal (plays with other instruments)'],
        ['just', 'Just (pure against a drone)'],
      ],
      () => s.temperament,
      (v) => (s.temperament = v),
    ),
  );
  root.append(num('Air temperature (°C)', () => s.tempC, (v) => (s.tempC = v), { min: 10, max: 37, step: 1, hint: 'inside the warmed-up flute' }));

  root.append(el('h2', {}, 'Scale'));
  const scaleOptions = Object.entries(SCALES).map(([id, sc]) => [id, sc.name]);
  if (!SCALES[s.scale]) scaleOptions.push([s.scale, 'Custom']);
  root.append(
    pick('Scale', scaleOptions, () => s.scale, (v) => {
      s.scale = v;
      const sc = SCALES[v];
      if (sc.notes) s.notes = [...sc.notes]; // the notes this scale's holes usually play
      else setNotesFromChips(sc.cents.map((_, i) => i < 8), true);
    }),
  );
  const { mask, octave } = currentMask();
  const cents = scaleCents();
  root.append(
    el(
      'div',
      { class: 'chips' },
      cents.map((c, i) =>
        el(
          'span',
          {
            class: 'chip' + (mask[i] ? ' on' : '') + (i === 0 ? ' locked' : ''),
            title: i === 0 ? 'The root is always there' : 'Click to add or remove this note',
            onclick: () => {
              if (i === 0) return;
              mask[i] = !mask[i];
              setNotesFromChips(mask, octave);
              changed(true);
            },
          },
          degreeLabel(c),
        ),
      ),
      el(
        'span',
        {
          class: 'chip' + (octave ? ' on' : ''),
          title: 'Octave above the root',
          onclick: () => {
            setNotesFromChips(mask, !octave);
            changed(true);
          },
        },
        '8',
      ),
    ),
  );
  const holes = s.notes.length - 1;
  root.append(el('p', { class: 'hint' }, `${s.notes.length} notes → ${holes} finger hole${holes === 1 ? '' : 's'}. Each note you switch on adds one hole.`));
}

// Settings of each mouthpiece, in the order of the numbers on the drawing. `key` ties a
// setting to its dimension on the drawing.
function mouthFields(s) {
  const head = layoutHead(s);
  const glued = s.head !== 'clarinet' && s.headJoint === 'glued';
  const slide = glued ? [
    { group: 'Glued head joint', label: 'Root starts flat (cents)', hint: design?.footAllowance ? `foot printed ${design.footAllowance.toFixed(1)} mm long; sand it to raise the root` : 'the foot is printed long; sand it to raise the root', get: () => s.rootFlat, set: (v) => (s.rootFlat = v), min: 0, max: 60, step: 5 },
  ] : [
    { group: 'Tuning slide', key: 'slideLength', label: 'Slide length (mm)', hint: 'depth of the socket the body slides in', get: () => s.slide.length, set: (v) => (s.slide.length = v), min: 12, max: 40, step: 1 },
    { key: 'slideGap', label: 'Slide gap (mm)', hint: 'designed position; push in to go sharp', get: () => s.slide.nominal, set: (v) => (s.slide.nominal = v), min: 0, max: 12, step: 0.5 },
  ];
  if (s.head === 'clarinet') {
    const c = s.clarinet;
    return [
      { group: 'Socket for your mouthpiece', key: 'socketDiameter', label: 'Socket Ø (mm)', hint: 'cork tenon of your mouthpiece', get: () => c.socketDiameter, set: (v) => (c.socketDiameter = v), min: 14, max: 30, step: 0.1 },
      { key: 'socketDepth', label: 'Socket depth (mm)', get: () => c.socketDepth, set: (v) => (c.socketDepth = v), min: 10, max: 30, step: 0.5 },
      { key: 'pullOut', label: 'Pulled out (mm)', hint: 'designed position; push in to go sharp', get: () => c.pullOut, set: (v) => (c.pullOut = v), min: 0, max: 8, step: 0.5 },
      { group: 'Your mouthpiece', key: 'mouthpieceBore', label: 'Mouthpiece bore (mm)', hint: 'inside, at the tenon end', get: () => c.mouthpieceBore, set: (v) => (c.mouthpieceBore = v), min: 10, max: 20, step: 0.1 },
      { label: 'Acoustic length (mm)', hint: 'mouthpiece + reed; set by the Tune tab', get: () => s.cal.mouthpieceLength, set: (v) => (s.cal.mouthpieceLength = v), min: 30, max: 160, step: 0.5 },
    ];
  }
  const naf = s.head === 'naf';
  const p = ductParams(s);
  const kk = s.bore / 18; // window sizes are stored for an 18 mm bore and follow the bore
  const window = [
    { group: 'Window and edge', key: 'windowLength', label: 'Window length (mm)', hint: 'from the windway exit to the edge', get: () => head.windowLength, set: (v) => (p.windowLength = v / kk), min: 3, max: 14, step: 0.5 },
    { key: 'windowWidth', label: 'Window width (mm)', hint: 'also the width of the windway', get: () => head.windowWidth, set: (v) => (p.windowWidth = v / kk), min: 4, max: 18, step: 0.5 },
    { key: 'edgeThickness', label: 'Edge thickness (mm)', hint: 'thinner = crisper, but fragile', get: () => p.edgeThickness, set: (v) => (p.edgeThickness = v), min: 0.2, max: 1.5, step: 0.1 },
    { key: 'rampAngle', label: 'Ramp angle (°)', hint: 'steeper = louder, more breathy', get: () => p.rampAngle, set: (v) => (p.rampAngle = v), min: 10, max: 40, step: 1 },
    ...(naf
      ? []
      : [
          {
            label: 'Exit bow (mm)',
            hint: 'seen from the window side: the middle of the windway exit this much nearer the mouth end than its sides, as on wooden kavals; 0 = straight',
            get: () => p.windowBow || 0,
            set: (v) => (p.windowBow = v),
            min: -3,
            max: 3,
            step: 0.1,
          },
          {
            label: 'Edge bow (mm)',
            hint: 'the middle of the edge this much further from the mouth end than its sides: the other way, as a ramp cut through to the round bore leaves it; 0 = straight',
            get: () => p.edgeBow || 0,
            set: (v) => (p.edgeBow = v),
            min: -3,
            max: 3,
            step: 0.1,
          },
        ]),
  ];
  if (naf) {
    return [
      { group: 'Air chamber', key: 'breathHole', label: 'Breath hole Ø (mm)', get: () => p.breathHole, set: (v) => (p.breathHole = v), min: 3, max: 12, step: 0.5 },
      { key: 'sacLength', label: 'Air chamber length (mm)', get: () => p.sacLength, set: (v) => (p.sacLength = v), min: 40, max: 140, step: 5 },
      { group: 'Flue (under the block)', key: 'flueLength', label: 'Flue length (mm)', get: () => p.flueLength, set: (v) => (p.flueLength = v), min: 5, max: 25, step: 1 },
      { key: 'flueDepth', label: 'Flue depth (mm)', hint: 'height of the air channel', get: () => p.flueDepth, set: (v) => (p.flueDepth = v), min: 0.6, max: 2, step: 0.1 },
      ...window,
      ...slide,
      { group: 'Calibration', label: 'Window factor', hint: 'set by the Tune tab', get: () => s.cal.windowFactor, set: (v) => (s.cal.windowFactor = v), min: 0.3, max: 3, step: 0.01 },
    ];
  }
  return [
    { group: 'Windway', key: 'windwayLength', label: 'Windway length (mm)', get: () => p.windwayLength, set: (v) => (p.windwayLength = v), min: 8, max: 40, step: 1 },
    { key: 'windwayHeightIn', label: 'Windway height at the mouth (mm)', get: () => p.windwayHeightIn, set: (v) => (p.windwayHeightIn = Math.max(v, p.windwayHeightOut)), min: 0.8, max: 4, step: 0.1 },
    { key: 'windwayHeightOut', label: 'Windway height at the exit (mm)', hint: 'lower = less air, softer', get: () => p.windwayHeightOut, set: (v) => (p.windwayHeightOut = Math.min(v, p.windwayHeightIn)), min: 0.6, max: 2, step: 0.1 },
    ...(windwayShape(p) === 'curved'
      ? [
          {
            label: 'Arch (mm)',
            hint: `seen from the mouth end: how much lower the sides of the windway and edge are than the middle; 0 = follow the bore (${(s.bore / 2 - Math.sqrt(Math.max(0, (s.bore / 2) ** 2 - (head.windowWidth / 2) ** 2))).toFixed(1)} mm)`,
            get: () => p.windwayArch || 0,
            set: (v) => (p.windwayArch = v),
            min: 0,
            max: 3,
            step: 0.1,
          },
        ]
      : []),
    ...(p.beak
      ? [
          { group: 'Beak', key: 'beakLength', label: 'Beak length (mm)', hint: 'how far back the underside is shaped', get: () => beakLayout(s, head).L, set: (v) => (p.beakLength = v), min: 6, max: 60, step: 1 },
          { key: 'beakTip', label: 'Tip thickness (mm)', hint: 'material under the windway at the tip', get: () => p.beakTip, set: (v) => (p.beakTip = v), min: 1.2, max: 6, step: 0.1 },
          { key: 'beakWidth', label: 'Tip width (mm)', hint: 'narrower sits deeper between the lips', get: () => beakLayout(s, head).wTip, set: (v) => (p.beakWidth = v), min: 6, max: 40, step: 0.5 },
          { label: 'Beak curve', hint: '0 = straight slant, 1 = scooped like a tin whistle', get: () => p.beakCurve, set: (v) => (p.beakCurve = v), min: 0, max: 1, step: 0.05 },
        ]
      : []),
    ...window,
    ...slide,
    { group: 'Calibration', label: 'Window factor', hint: 'set by the Tune tab', get: () => s.cal.windowFactor, set: (v) => (s.cal.windowFactor = v), min: 0.3, max: 3, step: 0.01 },
  ];
}

function mouthSettings(root, s) {
  root.append(
    el(
      'div',
      { class: 'cards' },
      HEADS.map((h) =>
        el(
          'div',
          {
            class: 'card' + (s.head === h.id ? ' on' : ''),
            role: 'button',
            tabindex: 0,
            onclick: () => switchHead(h.id),
            onkeydown: (e) => (e.key === 'Enter' || e.key === ' ') && switchHead(h.id),
          },
          el('b', {}, h.title),
          h.text,
        ),
      ),
    ),
  );
  if (s.head !== 'clarinet') {
    const JOINTS = [
      ['slide', 'Tuning slide', 'the head slides over the body: push in or pull out to tune the root'],
      ['glued', 'Glued, flush', 'the same glued joint as the body pieces, outside flush; no slide, the root is set by the foot'],
    ];
    const cur = s.headJoint === 'glued' ? 'glued' : 'slide';
    const sel = el('select', {}, JOINTS.map(([v, t]) => el('option', { value: v, selected: v === cur }, t)));
    sel.addEventListener('change', () => {
      s.headJoint = sel.value;
      changed(true);
    });
    root.append(el('label', { class: 'field' }, el('span', {}, 'Head joint', el('small', {}, JOINTS.find((x) => x[0] === cur)[2])), sel));
    const hp = ductParams(s);
    if (cur === 'glued') root.append(check('Head as wide as the body', () => !!hp.headSlim, (v) => (hp.headSlim = v), s.head === 'naf' ? 'one straight tube from end to end, as on most Native American flutes' : 'one straight tube from end to end, like a one-piece wooden kaval'));
  }
  if (s.head === 'fipple' || s.head === 'whistle') {
    const p = ductParams(s);
    root.append(check('Window at the back', () => p.windowBack, (v) => (p.windowBack = v), 'kaval style: played with the window facing you'));
    root.append(check('Beak', () => p.beak, (v) => (p.beak = v), 'shaped mouth end like a whistle or recorder; off = flat end'));
    const SHAPES = [
      ['flat', 'Flat', 'rectangular, as on Generation and Overton: bright and easy'],
      ['curved', 'Curved', 'windway and edge arched round the bore, as on Burke and Susato: a purer tone'],
      ['d', 'D-shaped', 'flat floor under an arched roof, as in a Clarke: breathy and chiffy, the jet thickest in the middle'],
    ];
    const cur = windwayShape(p);
    const sel = el('select', {}, SHAPES.map(([v, t]) => el('option', { value: v, selected: v === cur }, t)));
    sel.addEventListener('change', () => {
      p.windwayShape = sel.value;
      p.windwayCurved = sel.value === 'curved';
      changed(true);
    });
    root.append(el('label', { class: 'field' }, el('span', {}, 'Windway shape', el('small', {}, SHAPES.find((x) => x[0] === cur)[2])), sel));
  }
  root.append(
    el(
      'p',
      { class: 'hint' },
      'The numbers match the dimensions on the drawing in the Mouthpiece view on the right. Point at one to find the other, or click a dimension to edit it.',
      state.viewMode === 'mouth' ? null : el('button', { class: 'ghost inline', onclick: () => setViewMode('mouth') }, 'Show the drawing'),
    ),
  );
  const fields = mouthFields(s);
  const badges = drawBadges(s);
  for (const f of fields) {
    if (f.group) root.append(el('h2', {}, f.group));
    root.append(num(f.label, f.get, f.set, { ...f, badge: badges[f.key] }));
  }
}

function fingerSettings(root, s) {
  root.append(el('h2', {}, 'Hands'));
  const holes = s.notes.length - 1;
  root.append(check('Thumb hole', () => s.thumbHole, (v) => (s.thumbHole = v), 'the highest note is played with the thumb, on the back'));
  const front = holes - (s.thumbHole && holes >= 2 ? 1 : 0);
  s.lowerHand = Math.max(0, Math.min(front, s.lowerHand));
  root.append(
    pick(
      'Holes for the lower hand',
      Array.from({ length: front + 1 }, (_, i) => [String(i), `${i} lower · ${front - i} upper`]),
      () => String(s.lowerHand),
      (v) => (s.lowerHand = Number(v)),
    ),
  );
  root.append(
    pick(
      'Hand size',
      [
        ['0.9', 'Small'],
        ['1', 'Medium'],
        ['1.1', 'Large'],
      ],
      () => String(s.handSize),
      (v) => (s.handSize = Number(v)),
      'sets how far apart holes may be',
    ),
  );
  root.append(el('p', { class: 'hint' }, `${holes} finger hole${holes === 1 ? '' : 's'}: one for each note above the lowest. Add or remove notes in the Tuning tab.`));
  root.append(el('h2', {}, 'Finger holes'));
  root.append(holeControl('max'));
  root.append(holeControl('min'));
  root.append(num('Print holes smaller by (mm)', () => s.holeUndersize, (v) => (s.holeUndersize = v), { min: 0, max: 2, step: 0.1, hint: 'room to tune by enlarging' }));
  root.append(num('Finger hole chamfer (mm)', () => s.holeChamfer, (v) => (s.holeChamfer = v), { min: 0, max: 2, step: 0.1, hint: 'soft edge under the finger, 0 = none' }));
}

function bodySettings(root, s) {
  root.append(el('h2', {}, 'Tube'));
  root.append(boreControl());
  root.append(wallControl());
  root.append(el('h2', {}, 'Glued joints between body pieces'));
  root.append(num('Joint minimum wall (mm)', () => s.joint.minWall, (v) => (s.joint.minWall = v), { min: 0.8, max: 4, step: 0.1, hint: 'tenon and socket each; a wall of twice this stays straight' }));
  root.append(num('Joint clearance (mm)', () => s.joint.clearance, (v) => (s.joint.clearance = v), { min: 0, max: 0.6, step: 0.05, hint: 'on the diameter, room for glue' }));
  root.append(num('Joint length (mm)', () => s.joint.length, (v) => (s.joint.length = v), { min: 8, max: 30, step: 1, hint: 'depth of the glued overlap' }));
}

// Which ring the pattern thumbnails set: 'both', 'ringHead' or 'ringHoles'.
state.ringPlace = 'both';

function decorSettings(root, s) {
  const d = s.decor;
  const finishes = Object.entries(FINISHES);
  const ground = d.baseColor || '#d9a56c';
  root.append(el('h2', {}, 'Root note'));
  root.append(pick('Marking', [['none', 'None'], ...Object.entries(MARKS)], () => d.mark, (v) => (d.mark = v), 'on the back, near the foot'));
  if (d.mark !== 'none') {
    root.append(pick('Finish', finishes, () => d.markFinish, (v) => (d.markFinish = v)));
    root.append(num('Letter height (mm)', () => d.markSize, (v) => (d.markSize = v), { min: 6, max: 16, step: 1, hint: 'made smaller when there is no room' }));
    if (d.mark === 'scale') {
      const input = el('input', { type: 'text', value: d.markText, maxlength: 24, placeholder: markScaleText({ ...s, decor: { ...d, markText: '' } }) || 'text', style: 'width:150px' });
      input.addEventListener('change', () => {
        d.markText = input.value.trim();
        changed();
      });
      root.append(el('label', { class: 'field' }, el('span', {}, 'Second line', el('small', {}, 'empty = the name of the scale')), input));
    }
  }

  root.append(el('h2', {}, 'Pattern rings'));
  const places = [['both', 'Both'], ['ringHead', 'Below the head'], ['ringHoles', 'Above the holes']];
  root.append(
    el('div', { class: 'seg ringplace', role: 'group', 'aria-label': 'Ring to change' }, places.map(([id, t]) => el('button', { class: state.ringPlace === id ? 'on' : '', 'aria-pressed': String(state.ringPlace === id), onclick: () => ((state.ringPlace = id), renderControls()) }, t))),
  );
  const keys = state.ringPlace === 'both' ? ['ringHead', 'ringHoles'] : [state.ringPlace];
  const thumb = (id, name, art) =>
    el(
      'button',
      {
        class: 'pat' + (keys.every((k) => d[k] === id) ? ' on' : ''),
        'aria-pressed': String(keys.every((k) => d[k] === id)),
        onclick: () => {
          for (const k of keys) d[k] = id;
          changed(true);
        },
      },
      art,
      el('span', {}, name),
    );
  const picture = (id) => {
    const box = el('i', { class: 'art' });
    box.innerHTML = patternSvg(id, { ink: d.color, ground, seed: d.seed, swap: d.ringSwap });
    return box;
  };
  root.append(el('div', { class: 'pats' }, thumb('none', 'None', el('i', { class: 'art', style: `background:${ground}` })), ...Object.entries(PATTERNS).map(([id, p]) => thumb(id, p.name, picture(id)))));
  const used = [d.ringHead, d.ringHoles];
  if (used.some((r) => r !== 'none')) {
    if (used.includes('beads')) {
      root.append(num('Beadwork number', () => d.seed, (v) => (d.seed = Math.round(v)), { min: 1, max: 9999, step: 1, hint: 'every number is another pattern' }));
      root.append(
        el('button', {
          onclick: () => {
            d.seed = 1 + Math.floor(Math.random() * 9999);
            changed(true);
          },
        }, 'New random beadwork'),
      );
    }
    root.append(pick('Finish', finishes, () => d.ringFinish, (v) => (d.ringFinish = v)));
    root.append(num('Pattern height (mm)', () => d.ringHeight, (v) => (d.ringHeight = v), { min: 9, max: 18, step: 1, hint: 'along the flute; the border lines come on top' }));
    root.append(check('Swap the colours', () => d.ringSwap, (v) => (d.ringSwap = v), 'the background in the second colour'));
  }

  root.append(el('h2', {}, 'Colours on screen'));
  const colour = (label, get, set) => {
    const input = el('input', { type: 'color', value: get() });
    input.addEventListener('change', () => {
      set(input.value);
      changed(true);
    });
    return el('label', { class: 'field' }, el('span', {}, label), input);
  };
  root.append(colour('Flute', () => ground, (v) => (d.baseColor = v)));
  root.append(colour('Second colour', () => d.color, (v) => (d.color = v)));
  root.append(el('p', { class: 'hint' }, 'Two colours: a flush inlay 0.8 mm deep, downloaded as a 3MF file with both colours. The flute prints standing up, so the printer changes filament on every layer of the decoration. Raised and engraved need one filament. The bore and the tuning stay the same.'));
}

function printSettings(root, s) {
  root.append(el('h2', {}, 'Pieces'));
  root.append(num('Longest printable piece (mm)', () => s.maxSegment, (v) => (s.maxSegment = v), { min: 100, max: 400, step: 10, hint: 'your printer height; shorter pieces stand more steadily' }));
  if (s.head === 'fipple' || s.head === 'whistle') root.append(check('Print the head too', () => s.includeHead, (v) => (s.includeHead = v), 'off = body only, for a head you already have'));
  root.append(el('h2', {}, 'Break-off ties'));
  root.append(check('Break-off ties between pieces', () => s.ties.enabled, (v) => (s.ties.enabled = v), 'pieces print side by side, linked so tall ones cannot tip over'));
  if (s.ties.enabled) {
    root.append(num('Tie every (mm)', () => s.ties.spacing, (v) => (s.ties.spacing = v), { min: 15, max: 100, step: 5, hint: 'of height' }));
    root.append(num('Gap between pieces (mm)', () => s.ties.gap, (v) => (s.ties.gap = v), { min: 4, max: 20, step: 1, hint: 'room for side cutters' }));
  }
  root.append(el('p', { class: 'hint' }, 'Download the files and read the print notes in the Print tab below the 3D view.'));
}

// Numbers shared by the drawing and the settings of the Mouthpiece tab.
function drawBadges(s) {
  const badges = {};
  mouthFields(s)
    .filter((f) => f.key)
    .forEach((f, i) => (badges[f.key] = i + 1));
  return badges;
}

// The Mouthpiece view: the technical drawing in place of the 3D view.
function renderMouthView() {
  const host = $('#bigDrawing');
  const show = state.viewMode === 'mouth';
  host.hidden = !show;
  // In a wide view the window view goes beside the section, so the drawing can be larger.
  const wide = host.parentElement.clientWidth > 1.6 * host.parentElement.clientHeight;
  if (show) host.innerHTML = headDrawing(state.spec, drawBadges(state.spec), { wide });
  else host.replaceChildren();
}

function setViewMode(mode) {
  state.viewMode = mode;
  for (const x of $('#viewMode').children) x.classList.toggle('on', x.dataset.mode === mode);
  renderMouthView();
  if (mode !== 'mouth') {
    state.lastView3d = mode;
    if (design) renderScene();
  }
  if (state.stab === 'mouth') renderControls(); // the "Show the drawing" button
}

// A dimension on the drawing and its setting light up together; clicking a dimension
// jumps to its setting.
function wireDrawingLinks() {
  const keyOf = (e) => e.target.closest?.('[data-key]')?.dataset.key;
  const light = (key) => {
    for (const x of document.querySelectorAll('.hot')) x.classList.remove('hot');
    if (key) for (const x of document.querySelectorAll(`[data-key="${key}"]`)) x.classList.add('hot');
  };
  document.addEventListener('mouseover', (e) => light(keyOf(e)));
  document.addEventListener('focusin', (e) => light(keyOf(e)));
  document.addEventListener('click', (e) => {
    const dim = e.target.closest?.('svg .dim[data-key]');
    if (!dim) return;
    const key = dim.dataset.key;
    if (key === 'bore') return openSettings('body');
    if (state.stab !== 'mouth') openSettings('mouth');
    const input = $(`#controls .field[data-key="${key}"] input`);
    if (input) {
      input.focus();
      input.select?.();
    }
  });
}

// Guided sliders for bore and wall: the sensible range with coloured zones, a suggested
// range and a plain description of what the current choice does.
const ZONE_COLORS = ['#e8b0a0', '#f1dc9c', '#b5d9b5', '#f1dc9c', '#e8b0a0'];

function guidedSlider({ label, hint, get, set, advice, ends, headline, limitMin, limitMax }) {
  const slider = el('input', { type: 'range', class: 'boreslider', 'aria-label': label });
  const number = el('input', { type: 'number', step: 0.5, min: limitMin, max: limitMax });
  const band = el('div', { class: 'boreband' });
  const mark = el('div', { class: 'boremark', title: 'Suggested range' });
  const endRow = el('div', { class: 'boreends' });
  const verdict = el('div', { class: 'boreverdict' });
  const suggest = el('div', { class: 'boresuggest' });
  const effects = el('div', { class: 'hint' });

  const refresh = () => {
    const a = advice();
    const v = get();
    slider.min = a.min;
    slider.max = a.max;
    slider.step = a.step;
    slider.value = v;
    if (document.activeElement !== number) number.value = v;
    const pct = (x) => Math.max(0, Math.min(100, ((x - a.min) / (a.max - a.min)) * 100));
    const stops = [0, ...a.limits.map(pct), 100];
    band.style.background = `linear-gradient(90deg, ${ZONE_COLORS.map((c, i) => `${c} ${stops[i]}%, ${c} ${stops[i + 1]}%`).join(', ')})`;
    mark.style.left = pct(a.suggested[0]) + '%';
    mark.style.width = Math.max(1.5, pct(a.suggested[1]) - pct(a.suggested[0])) + '%';
    endRow.replaceChildren(el('span', {}, `${a.min} mm · ${ends[0]}`), el('span', {}, `${ends[1]} · ${a.max} mm`));
    verdict.className = 'boreverdict ' + a.zone;
    verdict.replaceChildren(el('b', {}, `${a.title} · ${v} mm`), el('span', {}, ` (${headline(a)})`), el('div', {}, a.text));
    const range = a.suggested[0] === a.suggested[1] ? `${a.suggested[0]} mm` : `${a.suggested[0]}–${a.suggested[1]} mm`;
    const inRange = v >= a.suggested[0] && v <= a.suggested[1];
    suggest.replaceChildren(
      el('span', {}, `Suggested for this flute: ${range}. `),
      inRange
        ? el('span', { class: 'okmark' }, 'You are in it.')
        : el(
            'button',
            {
              class: 'ghost',
              onclick: () => {
                set(a.pick);
                changed();
              },
            },
            `Use ${a.pick} mm`,
          ),
    );
    effects.replaceChildren(el('div', {}, a.smaller), el('div', {}, a.larger), ...a.notes.map((t) => el('div', {}, t)));
  };
  state.refreshers.push(refresh);
  slider.addEventListener('input', () => {
    set(parseFloat(slider.value));
    changed();
  });
  number.addEventListener('change', () => {
    const v = parseFloat(number.value);
    if (!Number.isNaN(v)) set(Math.max(limitMin, Math.min(limitMax, v)));
    number.value = get();
    changed();
  });
  refresh();
  return el('div', { class: 'bore' }, el('label', { class: 'field' }, el('span', {}, label, el('small', {}, hint)), number), el('div', { class: 'boretrack' }, band, mark, slider), endRow, verdict, suggest, effects);
}

function boreControl() {
  const s = state.spec;
  return guidedSlider({
    label: 'Bore (mm)',
    hint: 'inner diameter',
    get: () => s.bore,
    set: (v) => (s.bore = v),
    advice: () => boreAdvice(s),
    ends: ['slim, bright', 'fat, dark'],
    headline: (a) => `${a.outerDiameter.toFixed(1)} mm outside, ${a.ratio.toFixed(0)}× as long as it is wide`,
    limitMin: 6,
    limitMax: 45,
  });
}

function wallControl() {
  const s = state.spec;
  // Use the hole sizes of the design on screen when it belongs to these settings.
  const holes = () => (design && design.spec.bore === s.bore && design.spec.head === s.head ? design.holes.map((h) => h.d) : null);
  return guidedSlider({
    label: 'Wall (mm)',
    hint: 'also the depth of the finger holes',
    get: () => s.wall,
    set: (v) => (s.wall = v),
    advice: () => wallAdvice(s, holes()),
    ends: ['thin, bright', 'thick, mellow'],
    headline: (a) => `${a.outerDiameter.toFixed(1)} mm outside, holes ${(a.holeDepthRatio * 100).toFixed(0)}% as deep as they are wide`,
    limitMin: 1.5,
    limitMax: 10,
  });
}

// Smallest and largest finger hole: the fingers set the largest, the bore the smallest.
function holeControl(which) {
  const s = state.spec;
  const current = () => (design && design.spec.bore === s.bore && design.spec.head === s.head ? design : null);
  const max = which === 'max';
  return guidedSlider({
    label: max ? 'Largest hole (mm)' : 'Smallest hole (mm)',
    hint: max ? 'what your fingers can seal' : 'how far a hole may shrink to fit your hand',
    get: () => (max ? s.holeMax : s.holeMin),
    set: (v) => {
      if (max) {
        s.holeMax = v;
        s.holeMin = Math.min(s.holeMin, v);
      } else {
        s.holeMin = v;
        s.holeMax = Math.max(s.holeMax, v);
      }
    },
    advice: () => holeAdvice(s, which, current()),
    ends: max ? ['small, veiled', 'big, hard to seal'] : ['tiny, stuffy', 'no room to fit'],
    headline: () => `${Math.round(((max ? s.holeMax : s.holeMin) / s.bore) * 100)}% of the ${s.bore} mm bore`,
    limitMin: max ? 5 : 2.5,
    limitMax: max ? 16 : 14,
  });
}

function switchHead(head) {
  const s = state.spec;
  if (s.head === head) return;
  // Only the mouthpiece changes: key, scale, bore, wall and every other setting stay as they
  // are. Each mouthpiece keeps its own settings (spec.fipple, spec.whistle ...) anyway.
  s.head = head;
  s.includeHead = true; // a printed head is printed with it
  state.presetId = '';
  $('#preset').value = '';
  changed(true);
}

function changed(rerenderControls = false) {
  state.tuneResult = null;
  state.presetId = state.presetId && JSON.stringify(completeSpec(PRESETS[state.presetId])) === JSON.stringify(state.spec) ? state.presetId : '';
  $('#preset').value = state.presetId;
  persist();
  if (rerenderControls) renderControls();
  else for (const f of state.refreshers || []) f(); // the advice follows the other settings
  renderMouthView();
  scheduleUpdate();
}

// ----------------------------------------------------------------- update
let timer = null;
function scheduleUpdate() {
  $('#busy').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(update, 60);
}

function update() {
  try {
    design = designInstrument(state.spec);
    built = [];
    const parts = [...design.parts];
    if (design.spec.head === 'clarinet') parts.unshift({ id: 'mouthpiece', kind: 'mouthpiece-ghost', label: 'Your mouthpiece', ghost: true });
    for (const part of parts) {
      try {
        built.push({ part, ...geo.buildPart(design, part) });
      } catch (err) {
        console.error(part.id, err);
        design.warnings.push(`${part.label} could not be built with these values.`);
      }
    }
    tied = null;
    if (design.spec.ties?.enabled) {
      try {
        tied = geo.buildTiedGroup(design, design.parts);
      } catch (err) {
        console.error('ties', err);
        design.warnings.push('The pieces could not be tied together with these values; print them one by one.');
      }
    }
    window.__design = design;
    window.__built = built;
    window.__tied = tied;
    renderScene();
    renderSummary();
    renderTabs();
    for (const f of state.refreshers || []) f(); // advice that depends on the finished design
  } catch (err) {
    console.error(err);
    $('#warnings').replaceChildren(el('ul', {}, el('li', {}, `These values do not give a playable instrument (${err.message}).`)));
  }
  $('#busy').hidden = true;
}

function renderSummary() {
  const s = design.spec;
  const len = design.totalLength.toFixed(0);
  const printed = built.filter((b) => !b.part.ghost).length;
  $('#summary').textContent = `${s.key.note}${s.key.octave} · ${design.notes.length} notes · ${len} mm${s.head === 'clarinet' ? ' + mouthpiece' : ''} · ${printed} part${printed === 1 ? '' : 's'} to print`;
  const w = design.warnings;
  $('#warnings').replaceChildren(...(w.length ? [el('ul', {}, w.map((t) => el('li', {}, t)))] : []));
}

// --------------------------------------------------------------- 3D view
const view = { renderer: null, scene: null, camera: null, controls: null, group: null, fitKey: '' };
window.__view = view; // handy when inspecting the model from the console

function initView() {
  const host = $('#view3d');
  view.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  view.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  host.append(view.renderer.domElement);
  view.scene = new THREE.Scene();
  view.camera = new THREE.PerspectiveCamera(32, 2, 1, 6000);
  view.controls = new OrbitControls(view.camera, view.renderer.domElement);
  view.controls.enableDamping = true;
  view.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f70, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(200, 400, 300);
  view.scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.5);
  fill.position.set(-300, 100, -200);
  view.scene.add(fill);
  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    view.renderer.setSize(w, h, false);
    view.renderer.domElement.style.width = w + 'px';
    view.renderer.domElement.style.height = h + 'px';
    view.camera.aspect = w / h;
    view.camera.updateProjectionMatrix();
    if (view.group) fitCamera(state.viewMode); // keep the whole instrument in view
    if (state.viewMode === 'mouth') renderMouthView();
    sizeTunerCanvases();
  };
  new ResizeObserver(resize).observe(host);
  resize();
  const loop = () => {
    view.controls.update();
    view.renderer.render(view.scene, view.camera);
    requestAnimationFrame(loop);
  };
  loop();
}

const COLORS = { 'fipple-head': 0xc98b54, 'naf-head': 0xc98b54, 'naf-block': 0x7a4a2a, body: 0xd9a56c, 'mouthpiece-ghost': 0x2b2b2e };

function meshFor(data, kind, index, paint) {
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  g.setIndex(new THREE.BufferAttribute(data.indices, 1));
  g = toCreasedNormals(g, Math.PI / 5);
  const own = kind !== 'mouthpiece-ghost' && design.spec.decor.baseColor;
  const color = new THREE.Color(paint || own || (COLORS[kind] ?? 0xd9a56c));
  if (!paint && !own && kind === 'body' && index % 2 === 1) color.offsetHSL(0, 0, -0.035);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: kind === 'mouthpiece-ghost' ? 0.35 : 0.75, metalness: 0.02 });
  return new THREE.Mesh(g, mat);
}

/** On screen only: raised shapes a little lighter, engraved ones darker, so they can be seen. */
function shadeRelief(mesh, part) {
  const items = design.decor.filter((i) => i.part === part.id && i.finish !== 'two');
  if (!items.length) return;
  const pos = mesh.geometry.attributes.position;
  const R = design.head.bodyOD / 2;
  const colors = new Float32Array(pos.count * 3).fill(1);
  for (let i = 0; i < pos.count; i += 3) {
    const zs = [0, 1, 2].map((k) => pos.getZ(i + k));
    const rs = [0, 1, 2].map((k) => Math.hypot(pos.getX(i + k), pos.getY(i + k)));
    const item = items.find((it) => zs.every((z) => Math.abs(z - it.z) < it.half + 0.5));
    if (!item) continue;
    const up = item.finish === 'raised';
    if (up ? Math.min(...rs) > R + 0.3 : Math.max(...rs) < R - 0.3 && Math.min(...rs) > R - 0.8) colors.fill(up ? 1.3 : 0.55, i * 3, i * 3 + 9);
  }
  mesh.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  mesh.material.vertexColors = true;
}

/** A part with its decoration in the second colour. */
function paintedMesh(data, ink, kind, index, part = null) {
  const m = meshFor(data, kind, index);
  if (part) shadeRelief(m, part);
  if (ink) m.add(meshFor(ink, kind, index, design.spec.decor.color));
  return m;
}

function renderScene() {
  if (view.group) {
    view.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    view.scene.remove(view.group);
  }
  const group = new THREE.Group();
  const mode = state.viewMode;
  if (mode === 'print') {
    // Parts standing on the bed as they should be printed.
    let x = 0;
    if (tied) {
      const m = paintedMesh(tied.print, tied.inkPrint, 'body', 0);
      m.rotation.x = -Math.PI / 2;
      m.position.x = tied.stats.size[0] / 2;
      x = tied.stats.size[0] + 22;
      group.add(m);
    }
    const printable = built.filter((b) => !b.part.ghost && !tied?.members.includes(b.part.id));
    printable.forEach((b, i) => {
      const m = paintedMesh(b.print, b.inkPrint, b.part.kind, i);
      m.rotation.x = -Math.PI / 2; // print Z up -> scene Y up
      const w = b.stats.size[0];
      m.position.x = x + w / 2;
      x += w + 22;
      group.add(m);
    });
    const span = Math.max(120, x + 40);
    const grid = new THREE.GridHelper(Math.ceil(span / 20) * 20, Math.ceil(span / 20), 0xb9ae9c, 0xd8cfbf);
    grid.position.set(x / 2 - 11, 0, 0);
    group.add(grid);
  } else {
    // Instrument lying horizontally, mouth end on the left, finger holes on top.
    const inner = new THREE.Group();
    let shift = 0;
    let bodyIndex = 0;
    built.forEach((b) => {
      const m = paintedMesh(b.assembled, b.ink, b.part.kind, bodyIndex, b.part);
      if (b.part.kind === 'body') bodyIndex++;
      if (mode === 'exploded') {
        if (b.part.kind === 'naf-block') m.position.y = 26;
        else {
          m.position.z = shift;
          shift += 34;
        }
      }
      inner.add(m);
    });
    inner.rotation.y = Math.PI / 2; // instrument Z -> scene X
    group.add(inner);
  }
  view.scene.add(group);
  view.group = group;
  const fitKey = `${mode}|${Math.round(design.totalLength / 25)}|${built.length}`;
  if (fitKey !== view.fitKey) {
    view.fitKey = fitKey;
    fitCamera(mode);
  }
}

function fitCamera(mode) {
  const box = new THREE.Box3().setFromObject(view.group);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const aspect = view.camera.aspect || 2;
  const fov = (view.camera.fov * Math.PI) / 180;
  const fitH = size.y / 2 / Math.tan(fov / 2);
  const fitW = size.x / 2 / Math.tan(fov / 2) / aspect;
  const dist = Math.max(fitH, fitW) * 1.25 + size.z;
  const dir = mode === 'print' ? new THREE.Vector3(0.25, 0.45, 1) : new THREE.Vector3(-0.18, 0.5, 1);
  dir.normalize();
  view.camera.position.copy(centre).addScaledVector(dir, dist);
  view.camera.near = dist / 100;
  view.camera.far = dist * 10;
  view.camera.updateProjectionMatrix();
  view.controls.target.copy(centre);
  view.controls.update();
}

// ------------------------------------------------------------------ sound
let audio = null;
function playNote(freq, when = 0, dur = 0.9) {
  audio ??= new AudioContext();
  if (audio.state === 'suspended') audio.resume();
  const t0 = audio.currentTime + when;
  const reed = design.spec.head === 'clarinet';
  const partials = reed
    ? [
        [1, 1],
        [3, 0.42],
        [5, 0.2],
        [7, 0.09],
        [2, 0.04],
      ]
    : [
        [1, 1],
        [2, 0.3],
        [3, 0.1],
        [4, 0.04],
      ];
  const out = audio.createGain();
  out.gain.setValueAtTime(0, t0);
  out.gain.linearRampToValueAtTime(0.22, t0 + 0.05);
  out.gain.setValueAtTime(0.22, t0 + dur - 0.12);
  out.gain.linearRampToValueAtTime(0, t0 + dur);
  out.connect(audio.destination);
  for (const [h, a] of partials) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = freq * h;
    g.gain.value = a;
    o.connect(g).connect(out);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }
}

function playScale() {
  const fs = design.notes.map((n) => n.freq);
  const seq = [...fs, ...fs.slice(0, -1).reverse()];
  seq.forEach((f, i) => playNote(f, i * 0.42, 0.4));
  const cards = [...document.querySelectorAll('.note')];
  const order = [...fs.keys(), ...[...fs.keys()].slice(0, -1).reverse()];
  order.forEach((k, i) => {
    setTimeout(() => cards[k]?.classList.add('playing'), i * 420);
    setTimeout(() => cards[k]?.classList.remove('playing'), i * 420 + 380);
  });
}

// ------------------------------------------------------------------- tabs
function fingeringSvg(note) {
  const holes = [...design.holes].reverse(); // top hole first
  const open = [...note.fingering].reverse();
  const step = 19;
  let y = 12;
  const parts = [];
  const W = 62;
  let prevHand = null;
  const ys = [];
  holes.forEach((h, i) => {
    if (prevHand && h.side === 'front' && prevHand !== h.hand) y += 9; // gap between the hands
    if (h.side === 'front') prevHand = h.hand;
    ys.push(y);
    y += step;
  });
  const H = y + 2;
  parts.push(`<rect x="${W / 2 - 9}" y="2" width="18" height="${H - 4}" rx="9" fill="#ead9c2" stroke="#c9b596"/>`);
  holes.forEach((h, i) => {
    const cx = h.side === 'back' ? W / 2 - 16 : W / 2;
    const fill = open[i] ? '#fffdf8' : '#3a2f27';
    parts.push(`<circle cx="${cx}" cy="${ys[i]}" r="${h.side === 'back' ? 5.5 : 6}" fill="${fill}" stroke="#3a2f27" stroke-width="1.4"${h.side === 'back' ? ' stroke-dasharray="2.2 1.6"' : ''}/>`);
    if (h.side === 'back') parts.push(`<text x="${cx - 11}" y="${ys[i] + 3.2}" font-size="9" fill="#756c61" text-anchor="middle">T</text>`);
  });
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${parts.join('')}</svg>`;
}

function renderPlay() {
  const root = $('#tab-play');
  const chart = el('div', { id: 'chart' });
  design.notes.forEach((n, i) => {
    const card = el('div', { class: 'note', role: 'button', tabindex: 0, title: 'Click to hear this note' });
    card.innerHTML = `<div class="name">${n.name.replace(/ .*/, '')}</div><div class="deg">${n.degree}</div>${fingeringSvg(n)}<div class="hz">${n.freq.toFixed(1)} Hz</div>`;
    const go = () => {
      playNote(n.freq);
      card.classList.add('playing');
      setTimeout(() => card.classList.remove('playing'), 700);
    };
    card.addEventListener('click', go);
    card.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && go());
    chart.append(card);
  });
  const reed = design.spec.head === 'clarinet';
  // Notes reached by blowing harder on the same fingering.
  const a4 = design.spec.a4;
  const regCount = Math.min(reed ? 2 : 3, Math.max(...design.notes.map((n) => n.registers.length)));
  const cell = (f, i) => {
    if (!f) return el('td', {}, '–');
    const btn = el('button', { class: 'ghost reg', title: 'Click to hear it', onclick: () => playNote(f) }, freqToName(f, a4).label.replace('¢', ' c'));
    return el('td', {}, btn);
  };
  const regTable = el(
    'table',
    { class: 'registers' },
    el('thead', {}, el('tr', {}, el('th', {}, 'Fingering'), ...Array.from({ length: regCount }, (_, r) => el('th', {}, r === 0 ? 'Low register' : r === 1 ? 'Blown harder' : 'Harder still')))),
    el(
      'tbody',
      {},
      design.notes.map((n, i) => el('tr', {}, el('td', {}, i === 0 ? 'all closed' : i === 1 ? 'hole 1 open' : `holes 1–${i} open`), ...Array.from({ length: regCount }, (_, r) => cell(n.registers[r], r)))),
    ),
  );
  root.replaceChildren(
    el('div', { class: 'playrow' }, el('button', { onclick: playScale }, '▶ Play the scale'), el('span', { class: 'legend' }, '● closed  ○ open  ·  T = thumb hole on the back  ·  click a note to hear it')),
    chart,
    el(
      'p',
      { class: 'hint' },
      'Fingering is as simple as it gets: start with every hole closed and lift one finger at a time, from the foot upwards. ' +
        (reed ? 'A clarinet mouthpiece on a cylindrical tube overblows a twelfth, so the instrument is played in its low register only.' : 'Blowing harder jumps to the octave above each fingering, and harder still to the fifth above that.'),
    ),
    el('h3', { style: 'margin-top:18px' }, 'All the notes, register by register'),
    el('p', { class: 'hint' }, reed ? 'Predicted pitch of each fingering and of its overblown twelfth.' : 'Predicted pitch of each fingering in every register. A long narrow flute such as a kaval is played mostly in the upper registers; that is where its extra scale notes come from. The highest register is the least certain: open holes pull those notes about.'),
    regTable,
  );
}

function renderDims() {
  const s = design.spec;
  const root = $('#tab-dims');
  const rows = [...design.holes].reverse().map((h) =>
    el(
      'tr',
      {},
      el('td', {}, `${h.index}`),
      el('td', {}, h.opens.replace(/ .*/, '')),
      el('td', {}, h.side === 'back' ? 'back · thumb' : `front · ${h.hand} hand`),
      el('td', { class: 'num' }, h.z.toFixed(1)),
      el('td', { class: 'num' }, h.fromFoot.toFixed(1)),
      el('td', { class: 'num' }, h.d.toFixed(1)),
      el('td', { class: 'num' }, h.dPrint.toFixed(1)),
    ),
  );
  const gaps = [];
  const front = design.holes.filter((h) => h.side === 'front');
  for (let i = 1; i < front.length; i++) gaps.push(`${front[i - 1].index}–${front[i].index}: ${(front[i - 1].z - front[i].z).toFixed(0)} mm`);
  const thumb = design.holes.find((h) => h.side === 'back');
  if (thumb && front.length) gaps.push(`thumb above hole ${front[front.length - 1].index}: ${(front[front.length - 1].z - thumb.z).toFixed(0)} mm`);
  root.replaceChildren(
    el('h3', {}, 'Finger holes'),
    el('p', {}, 'Holes are numbered from the foot upwards. “From top” is measured from the ' + (s.head === 'clarinet' ? 'rim of the mouthpiece socket' : 'mouth end of the head') + '.'),
    el(
      'table',
      {},
      el('thead', {}, el('tr', {}, ['Hole', 'Opens', 'Position', 'From top (mm)', 'From foot (mm)', 'Final Ø', 'Printed Ø'].map((t, i) => el('th', { class: i > 2 ? 'num' : '' }, t)))),
      el('tbody', {}, rows),
    ),
    el('p', { class: 'hint' }, 'Distance between holes — ' + gaps.join(' · ')),
    el('h3', { style: 'margin-top:18px' }, 'Instrument'),
    el(
      'table',
      {},
      el(
        'tbody',
        {},
        [
          ['Total length', `${design.totalLength.toFixed(1)} mm` + (s.head === 'clarinet' ? ' (without mouthpiece)' : '')],
          ['Bore', `${s.bore} mm`],
          ['Outer diameter', `${design.head.bodyOD.toFixed(1)} mm`],
          ...(design.parts.filter((p) => p.kind === 'body').length > 1
            ? [
                [
                  'Body joints (glued)',
                  `${s.joint.length} mm long · tenon Ø ${(2 * design.head.joint.tenonR).toFixed(1)} mm, wall ${design.head.joint.tenonWall.toFixed(2)} · socket Ø ${(2 * design.head.joint.socketR).toFixed(1)} mm, wall ${design.head.joint.socketWall.toFixed(2)} · ` +
                    (design.head.joint.flush ? 'outside straight' : `outside swells to Ø ${(2 * design.head.joint.outerR).toFixed(1)} mm over ${design.head.joint.blend.toFixed(0)} mm`),
                ],
              ]
            : []),
          ...(design.head.type === 'flute' ? [['Window', `${design.head.windowWidth} × ${design.head.windowLength} mm`], ['Head diameter', `${design.head.headOD.toFixed(1)} mm` + (design.head.glued ? ` · ${design.head.collarOD.toFixed(1)} mm at the glued joint` : design.head.collarOD > design.head.headOD + 0.05 ? ` · ${design.head.collarOD.toFixed(1)} mm round the tuning slide` : '')]] : [['Mouthpiece socket', `${s.clarinet.socketDiameter} × ${s.clarinet.socketDepth} mm`]]),
        ].map(([a, b]) => el('tr', {}, el('td', {}, a), el('td', {}, b))),
      ),
    ),
  );
}

// ------------------------------------------------------------- tune tab
// One tuning session per printed instrument, kept in the browser: readings in both
// registers, where the slide is, and the filing done so far. The tuner can fill in the
// readings by itself while you play.
const TUNE_STORE = 'flute-generator-tune';
const LOCK_WINDOW = 600; // cents a chosen fingering may be off and still be read as that fingering
const tuneKey = (d) => `${fileBase(d.spec)}|${d.holes.map((h) => h.z.toFixed(1) + '/' + h.dPrint).join(',')}|${d.zFoot.toFixed(1)}`;

function tuneSession() {
  const key = tuneKey(design);
  if (state.tune?.key === key) return state.tune;
  const n = design.notes.length;
  const blank = {
    key,
    low: Array(n).fill(null),
    high: Array(n).fill(null),
    est: { low: Array(n).fill(false), high: Array(n).fill(false) },
    slide: null,
    filed: design.holes.map(() => []),
    lock: null,
    lockReg: null,
  };
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(TUNE_STORE) || '{}')[key];
  } catch {
    /* none */
  }
  state.tune = saved && saved.low?.length === n ? { ...blank, ...saved, lock: null, lockReg: null } : blank;
  state.tuneResult = null;
  runTuneAnalysis();
  return state.tune;
}

function saveTune() {
  const T = state.tune;
  if (!T) return;
  let all = {};
  try {
    all = JSON.parse(localStorage.getItem(TUNE_STORE) || '{}');
  } catch {
    /* start again */
  }
  const { lock, lockReg, ...keep } = T;
  all[T.key] = { ...keep, t: Date.now() };
  // Keep the dozen most recent instruments.
  const keys = Object.keys(all).sort((a, b) => (all[b].t || 0) - (all[a].t || 0));
  for (const k of keys.slice(12)) delete all[k];
  localStorage.setItem(TUNE_STORE, JSON.stringify(all));
}

function runTuneAnalysis() {
  const T = state.tune;
  const any = T && (T.low.some((v) => v != null) || T.high.some((v) => v != null));
  state.tuneResult = any ? analyseTuning(design, T.low, { upper: T.high, slide: T.slide, filed: T.filed }) : null;
}

/** A reading came in (typed or from the tuner). */
function setReading(i, reg, cents, fromTuner = false) {
  const T = tuneSession();
  const v = cents == null || Number.isNaN(cents) ? null : Math.round(cents);
  T[reg][i] = v;
  T.est[reg][i] = false;
  saveTune();
  runTuneAnalysis();
  if (fromTuner) {
    const cell = $(`#tu-${reg}-${i}`);
    if (cell) {
      cell.value = v ?? '';
      cell.classList.remove('est');
      cell.classList.remove('flash');
      void cell.offsetWidth;
      cell.classList.add('flash');
    }
  }
  renderTuneResult();
  renderSent();
}

let filingCache = null;
function filingFor(d) {
  if (filingCache?.design !== d) filingCache = { design: d, chart: filingChart(d) };
  return filingCache.chart;
}

const slideWord = (s) => (s.head === 'clarinet' ? 'mouthpiece pulled out' : 'slide gap');
const slideNominal = (s) => (s.head === 'clarinet' ? s.clarinet.pullOut : s.slide.nominal);

function renderTune() {
  const s = design.spec;
  const root = $('#tab-tune');
  const reed = s.head === 'clarinet';
  const T = tuneSession();
  const upper = upperMultiple(s) === 2 ? 'octave' : 'twelfth';

  // Live strip: the shared tuner, listening for the notes of this table.
  const strip = el(
    'div',
    { class: 'tustrip' },
    el('button', { class: tuner.running ? '' : 'primary', onclick: () => toggleTuner() }, tuner.running ? '■ Stop listening' : '● Listen with the microphone'),
    el('div', { class: 'meter', title: 'Input level' }, el('i', { id: 'tuLevel' })),
    el('div', { class: 'tulive' }, el('b', { id: 'tuNote' }, '–'), el('span', { id: 'tuCents' }, tuner.running ? 'play a note from the table' : 'or type the readings of any tuner')),
    el('div', { class: 'tuhold' }, el('i', { id: 'tuHold' })),
  );

  // Which fingering is being played: automatic, or one chosen so a note far off (or an
  // overblown note that sounds like another fingering) still lands in the right row.
  const pickNote = el(
    'select',
    { id: 'tuPick' },
    el('option', { value: '', selected: T.lock == null }, 'Recognise automatically'),
    design.notes.map((n, i) => el('option', { value: i, selected: T.lock === i }, `${n.name.replace(/ .*/, '')} · ${fingeringText(i)}`)),
  );
  pickNote.addEventListener('change', () => {
    T.lock = pickNote.value === '' ? null : +pickNote.value;
    renderTune();
  });
  const regBtn = (v, label) =>
    el(
      'button',
      {
        class: (T.lockReg ?? null) === v ? 'on' : '',
        disabled: T.lock == null,
        onclick: () => {
          T.lockReg = v;
          renderTune();
        },
      },
      label,
    );
  const picker = el(
    'div',
    { class: 'tupick' },
    el('label', {}, 'Testing ', pickNote),
    el('div', { class: 'seg', title: T.lock == null ? 'Choose a fingering first' : 'Which register you are blowing' }, regBtn(null, 'Either register'), regBtn(0, 'Low'), regBtn(1, 'Blown harder')),
    el(
      'span',
      { class: 'hint' },
      T.lock == null
        ? 'Notes within 60 cents of a design note are recognised by themselves. Choose a fingering when a note is further off, or when blowing harder sounds like another fingering (an Egyptian root blown harder is the thumb-hole note).'
        : `Every steady note up to ${LOCK_WINDOW / 100} semitones off is read as ${design.notes[T.lock].name.replace(/ .*/, '')}${T.lockReg == null ? ', in the register nearest to it' : T.lockReg === 0 ? ', low register' : ', blown harder'}.`,
    ),
  );

  const grid = el(
    'div',
    { class: 'tune-grid' },
    el('span', { class: 'h' }, 'Note'),
    el('span', { class: 'h' }, 'Fingering'),
    el('span', { class: 'h' }, 'Low (cents)'),
    el('span', { class: 'h' }, `Blown harder (cents from the ${upper})`),
    el('span', { class: 'h' }, 'Filed so far'),
  );
  design.notes.forEach((n, i) => {
    const cell = (reg) => {
      const input = el('input', { type: 'number', step: 1, placeholder: '–', id: `tu-${reg}-${i}`, value: T[reg][i] ?? '', class: T.est[reg][i] ? 'est' : '', title: T.est[reg][i] ? 'Estimated after a change: play the note again to measure it' : '' });
      input.addEventListener('change', () => setReading(i, reg, input.value === '' ? null : parseFloat(input.value)));
      return input;
    };
    const k = i - 1;
    const filed = i > 0 && T.filed[k]?.length ? T.filed[k] : null;
    const name = el(
      'button',
      {
        class: 'tunote' + (T.lock === i ? ' locked' : ''),
        id: `tu-row-${i}`,
        title: 'Click to send the tuner’s readings to this note only (for notes that sound alike)',
        onclick: () => {
          T.lock = T.lock === i ? null : i;
          renderTune();
        },
      },
      n.name.replace(/ .*/, ''),
      T.lock === i ? ' 🔒' : '',
    );
    grid.append(
      name,
      el('span', {}, fingeringText(i)),
      cell('low'),
      cell('high'),
      filed
        ? el(
            'span',
            { class: 'tufiled' },
            shapeText({ d: design.holes[k].dPrint }, filed),
            ' ',
            el(
              'button',
              {
                class: 'ghost inline',
                title: 'Forget this filing (if you did not do it after all)',
                onclick: () => {
                  T.filed[k] = [];
                  saveTune();
                  runTuneAnalysis();
                  renderTune();
                },
              },
              '×',
            ),
          )
        : el('span', { class: 'hint' }, i === 0 && !design.head.glued ? `${slideWord(s)} ${(T.slide ?? slideNominal(s)).toFixed(1)} mm` : ''),
    );
  });

  // Quick head test, as before: the first body piece doubles as the test tube.
  const test = headTest(design);
  const firstBore = test.bore;
  const firstTail = test.tail;
  const tubeKind = el('select', {}, el('option', { value: 'piece' }, `${test.label} of this design`), el('option', { value: 'tube' }, 'Another plain tube, bore length:'));
  const tubeLen = el('input', { type: 'number', step: 1, placeholder: 'mm', value: firstBore.toFixed(0), disabled: true });
  tubeKind.addEventListener('change', () => {
    tubeLen.disabled = tubeKind.value === 'piece';
    if (tubeLen.disabled) tubeLen.value = firstBore.toFixed(0);
  });
  const tubeHz = el('input', { type: 'number', step: 0.1, placeholder: 'Hz played' });
  const tubeOut = el('span', { class: 'hint' });

  root.replaceChildren(
    el('h3', {}, 'Tune the printed instrument'),
    el(
      'ol',
      { class: 'steps' },
      el('li', {}, 'Play for a minute so the instrument is warm.'),
      el(
        'li',
        {},
        T.slide != null && T.slide !== slideNominal(s)
          ? `Keep the ${reed ? 'mouthpiece pulled out' : 'tuning slide at a gap of'} ${T.slide.toFixed(1)} mm, where the corrections put it.`
          : reed
            ? `Put the mouthpiece on, pulled out ${slideNominal(s)} mm.`
            : design.head.glued
              ? `Push the head fully onto the body, without glue. The foot was printed ${design.footAllowance.toFixed(1)} mm long, so the root starts about ${s.rootFlat} cents flat: the corrections say how much to sand off.`
              : `Set the tuning slide to a ${slideNominal(s)} mm gap.`,
      ),
      el(
        'li',
        {},
        'Start listening and play each note of the table, low and blown harder, holding it steady for a second: the reading is filled in by itself. ',
        el('span', { class: 'hint' }, 'You can also type what any tuner shows. Readings stay in this browser, so you can stop and go on another day.'),
      ),
      el('li', {}, 'Work through the corrections below from the top, mark each one done, then play that note again to check it.'),
    ),
    strip,
    picker,
    grid,
    el('div', { id: 'tuResult' }),
    filingGuide(),
    el(
      'div',
      { class: 'box' },
      el('h3', {}, 'Quick head test before printing the whole flute'),
      el('p', {}, (reed ? 'Print only the first body piece, push your mouthpiece in' : 'Print only the head and the first body piece, put them together') + ' and play the one note it gives. Enter the pitch your tuner shows in Hz. The model then knows your ' + (reed ? 'mouthpiece and reed' : 'head') + ' before you print the pieces with the holes.'),
      el(
        'div',
        { class: 'row', style: 'flex-wrap:wrap' },
        tubeKind,
        tubeLen,
        tubeHz,
        el(
          'button',
          {
            onclick: () => {
              const piece = tubeKind.value === 'piece';
              const v = calibrateFromPlainTube(state.spec, piece ? firstBore : parseFloat(tubeLen.value), parseFloat(tubeHz.value), piece ? firstTail : null);
              if (v == null) {
                tubeOut.textContent = 'That pitch does not fit this tube; check the number (Hz, not cents).';
                return;
              }
              if (reed) state.spec.cal.mouthpieceLength = v;
              else state.spec.cal.windowFactor = v;
              state.presetId = '';
              $('#preset').value = '';
              persist();
              renderControls();
              scheduleUpdate();
            },
          },
          'Apply',
        ),
        el('button', { class: 'ghost', title: 'Use the pitch the tuner hears right now', onclick: () => tn.last && (tubeHz.value = tn.last.toFixed(1)) }, 'From the tuner'),
        tubeOut,
      ),
      test.expectedHz ? el('p', { class: 'hint' }, `The model expects about ${test.expectedHz.toFixed(0)} Hz (${freqToName(test.expectedHz, s.a4).label.replace('¢', ' cents')}) from that piece. If you measure something else, enter it and the whole design follows.`) : null,
    ),
  );
  renderTuneResult();
}

function renderTuneResult() {
  const box = $('#tuResult');
  if (!box) return;
  const T = state.tune;
  const r = state.tuneResult;
  if (!r) {
    box.replaceChildren(el('p', { class: 'hint', style: 'margin-top:10px' }, 'The corrections appear here as soon as there is a reading.'));
    return;
  }
  const items = r.actions.map((a) => {
    const done = a.kind === 'slide' || (a.kind === 'trim' && a.slide != null) || ((a.kind === 'file' || a.kind === 'fill') && a.ops);
    const li = el('li', { class: a.kind, id: a.note >= 0 ? `tu-act-${a.note}` : null }, el('div', {}, a.text));
    if (a.ops) {
      li.append(
        el('div', { class: 'tushape' }, `The hole becomes ${a.shape}.`),
        el(
          'ul',
          { class: 'tuhow' },
          a.ops.map((o) => el('li', {}, el('b', {}, `${TECHNIQUES[o.op].label} ${o.mm.toFixed(1)} mm: `), TECHNIQUES[o.op].how)),
        ),
        el('div', { class: 'hint' }, a.ops.some((o) => o.op !== 'fill') ? 'Take off half, play, and let the tuner show how much is left: filing cannot be undone.' : 'Add a little at a time and play; wax can be scraped back.'),
      );
    }
    if (a.note >= 0 && a.kind !== 'ok' && a.kind !== 'info') li.append(el('div', { class: 'tuaim', id: `tu-aim-${a.note}` }));
    if (done)
      li.append(
        el(
          'button',
          {
            class: 'ghost',
            onclick: () => {
              if (a.slide != null) {
                // The readings now are what the model expects with the slide moved, until measured again.
                T.slide = a.slide;
                r.afterSlide.low.forEach((v, i) => v != null && ((T.low[i] = Math.round(v)), (T.est.low[i] = true)));
                r.afterSlide.high.forEach((v, i) => v != null && ((T.high[i] = Math.round(v)), (T.est.high[i] = true)));
              } else {
                const k = a.note - 1;
                T.filed[k] = addOps(T.filed[k], a.ops);
                if (a.after.low != null) (T.low[a.note] = Math.round(a.after.low)), (T.est.low[a.note] = true);
                if (a.after.high != null) (T.high[a.note] = Math.round(a.after.high)), (T.est.high[a.note] = true);
              }
              saveTune();
              runTuneAnalysis();
              renderTune();
            },
          },
          a.slide != null ? 'Done: moved' : 'Done: filed',
        ),
      );
    return li;
  });
  const est = T.est.low.some(Boolean) || T.est.high.some(Boolean);
  box.replaceChildren(
    el('h3', { style: 'margin-top:14px' }, 'Corrections'),
    ...(est ? [el('p', { class: 'hint' }, 'Readings in italics are what the model expects after a change you marked done. Play those notes again to replace them with real readings.')] : []),
    el('ul', { class: 'actions' }, items),
    el(
      'div',
      { class: 'row' },
      el(
        'button',
        {
          onclick: () => {
            state.spec = completeSpec(r.correctedSpec);
            state.presetId = '';
            $('#preset').value = '';
            persist();
            renderControls();
            state.tuneResult = null;
            scheduleUpdate();
          },
        },
        'Use the corrected design',
      ),
      el('span', { class: 'hint' }, 'For a reprint: keeps what your readings taught the model about the head and the holes.'),
      el(
        'button',
        {
          class: 'ghost',
          onclick: () => {
            const n = design.notes.length;
            Object.assign(T, { low: Array(n).fill(null), high: Array(n).fill(null), est: { low: Array(n).fill(false), high: Array(n).fill(false) }, slide: null, filed: design.holes.map(() => []) });
            saveTune();
            runTuneAnalysis();
            renderTune();
            renderSent();
          },
        },
        'Start over',
      ),
    ),
  );
}

// What each kind of filing does on this instrument, worked out with the acoustic model.
function filingGuide() {
  const det = el('details', { class: 'box filing' });
  const sum = el('summary', {}, el('b', {}, 'Filing finger holes, the kaval maker’s way'), el('span', { class: 'hint' }, ' · what each technique does on this flute'));
  det.append(sum);
  det.addEventListener('toggle', () => {
    if (!det.open || det.dataset.filled) return;
    det.dataset.filled = '1';
    const chart = filingFor(design);
    const ops = ['top', 'bottom', 'utop', 'ubottom', 'fill'];
    const avg = (op, reg) => chart.reduce((s, c) => s + (c.techniques[op][reg] || 0), 0) / chart.length;
    const ratio = (op) => avg(op, 'high') / (avg(op, 'low') || 1e-9);
    const upper = upperMultiple(design.spec) === 2 ? 'octave' : 'twelfth';
    const sign = (v) => (v == null ? '–' : (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1));
    det.append(
      el('p', {}, 'A hole sounds higher the bigger it is and the higher up the tube it sits. Filing changes both at once, and not in the same way for the low note and the note blown harder: that is what lets a maker set each register.'),
      el(
        'ul',
        { class: 'tuhow' },
        el('li', {}, el('b', {}, 'File the top: '), `raises the note most for the material removed, low and high almost alike (high ×${ratio('top').toFixed(2)}). The main tool.`),
        el('li', {}, el('b', {}, 'File the bottom: '), `raises it less, the note blown harder ${ratio('bottom') > 1 ? 'more' : 'less'} than the low one (high ×${ratio('bottom').toFixed(2)}). Use it when the ${upper} is narrow.`),
        el('li', {}, el('b', {}, 'Undercut (angle-file inside): '), 'a slanted cut on the inside edge, top or bottom. A small, gentle change that the finger cannot feel, and it frees the response of the note. The model only estimates it roughly.'),
        el('li', {}, el('b', {}, 'Fill the top: '), 'wax or UV resin on the upper edge is the only way to lower a note. Together with filing the bottom it moves a hole down without changing its size.'),
      ),
      el('p', { class: 'hint' }, `Cents per 0.5 mm on the holes as printed: low note / note blown harder (${upper}).`),
      el(
        'div',
        { class: 'tufiling' },
        el('span', { class: 'h' }, 'Hole'),
        ...ops.map((op) => el('span', { class: 'h' }, TECHNIQUES[op].label)),
        ...chart.flatMap((c) => [el('span', {}, `${c.hole} · ${c.name} · ${c.d} mm`), ...ops.map((op) => el('span', {}, `${sign(c.techniques[op].low)} / ${sign(c.techniques[op].high)}`))]),
      ),
    );
  });
  return det;
}

function download(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Downloads are named after what is selected: mouthpiece, lowest note and scale.
const slug = () => fileBase(design.spec);

// One colour: the STL. Two colours: a 3MF with both, or the two STL files that line up.
function partButtons(stem, item, name) {
  const files = () => partFiles(stem, item, design.spec.decor, name);
  if (!item.inkPrint) return [el('button', { onclick: () => download(`${stem}.stl`, files()[0].data, 'model/stl') }, 'Download STL')];
  return [
    el('button', { onclick: () => download(files()[0].name, files()[0].data, 'model/3mf') }, 'Download 3MF, 2 colours'),
    el('button', { onclick: () => download(`${stem}-2-stl.zip`, toZip(files().slice(1)), 'application/zip') }, 'As two STL files'),
  ];
}

function renderPrint() {
  const root = $('#tab-print');
  const s = design.spec;
  const tiedCard = tied
    ? [
        el(
          'div',
          { class: 'part' },
          el('b', {}, 'All pieces, tied'),
          el('small', {}, `${tied.stats.size.map((v) => v.toFixed(0)).join(' × ')} mm · ${tied.ties} ties · ${(tied.stats.volume / 1000).toFixed(0)} cm³`),
          ...partButtons(`${slug()}-tied`, tied, 'tied'),
        ),
      ]
    : [];
  const cards = built
    .filter((b) => !b.part.ghost)
    .map((b) =>
      el(
        'div',
        { class: 'part' },
        el('b', {}, b.part.label + (tied?.members.includes(b.part.id) ? ' (alone)' : '')),
        el('small', {}, `${b.stats.size.map((v) => v.toFixed(0)).join(' × ')} mm · ${(b.stats.volume / 1000).toFixed(0)} cm³`),
        ...partButtons(`${slug()}-${b.part.id}`, b, b.part.id),
      ),
    );
  root.replaceChildren(
    el('div', { class: 'parts' }, [...tiedCard, ...cards]),
    el(
      'ol',
      { class: 'steps', style: 'margin-top:16px' },
      el('li', {}, 'Every file is already oriented: print it standing up, as shown in “Print layout”. Body pieces stand on their socket end: turn on support “on build plate only” for the small ledge at the bottom of each socket.'),
      el(
        'li',
        {},
        tied
          ? '“All pieces, tied” prints everything in one go, linked by thin ties every ' + s.ties.spacing + ' mm so nothing can tip over. Snip the ties at their thin neck with side cutters and sand the spots. Use the single pieces to reprint one part.'
          : 'Tall single pieces can tip over: use a brim, or switch on “Break-off ties between pieces”.',
      ),
      ...(design.decor.some((i) => i.finish === 'two') ? [el('li', {}, 'Two colours: open the 3MF file and give the part “Decoration” its own filament. The main STL has recesses for the second colour, so do not print it on its own.')] : []),
      el('li', {}, '0.2 mm layers or finer, at least 3 walls, 5 mm brim. PLA works; wood-filled PLA or PETG feels warmer.'),
      el('li', {}, 'Bore and windway must be smooth and airtight. Leaky walls make a flute hard to play: print slowly and a little hot.'),
      el('li', {}, 'Dry-fit first, then glue the body pieces: a thin layer on the tenon, push in fully, line up the holes, wipe off what squeezes into the bore. ' + (s.head === 'clarinet' ? 'The mouthpiece cork goes into the top socket.' : design.head.glued ? 'The head has the same socket as the body joints: tune the root and the holes with it dry-fitted, then glue it on with the window lined up.' : 'Do not glue the head: its joint is the tuning slide and should slide but hold.')),
      ...(s.head === 'naf' ? [el('li', {}, 'Tie the block onto the flat nest with a cord, its front edge level with the back of the window. Sliding it a millimetre changes the voice.')] : []),
      ...(s.head === 'fipple' || s.head === 'whistle' ? [el('li', {}, 'Clean the windway with a strip of paper and make sure the edge in the window is crisp; that is where the sound is made.' + (ductParams(s).windowBack ? ' Put the head on with the window opposite the finger holes, facing you.' : ''))] : []),
    ),
  );
}

// ------------------------------------------------------------------ tuner
// Listens through the microphone, shows the pitch against the design and the harmonics,
// and can hand a steady reading to the Tune tab.
const tuner = new Tuner(onTunerFrame);
window.__tuner = tuner; // tuner.start({ freq }) plays a test tone instead of the microphone
const tn = { history: [], match: null, matchKey: '' };

async function toggleTuner(test) {
  if (tuner.running) tuner.stop();
  else {
    try {
      await tuner.start(test);
    } catch (err) {
      renderTuner(`The microphone could not be opened (${err.message}). Allow microphone access for this page and try again.`);
      return;
    }
  }
  tn.history = [];
  hold = null;
  renderTuner();
  renderTune();
}

function renderTuner(error) {
  const root = $('#tab-tuner');
  const running = tuner.running;
  root.replaceChildren(
    el(
      'div',
      { class: 'playrow' },
      el('button', { class: running ? '' : 'primary', onclick: () => toggleTuner() }, running ? '■ Stop listening' : '● Start the microphone'),
      el('div', { class: 'meter', title: 'Input level' }, el('i', { id: 'tnLevel' })),
      el('span', { class: 'legend', id: 'tnStatus' }, error || (running ? 'Listening. Play one note at a time and hold it.' : 'Nothing is recorded or sent anywhere; the sound is analysed in this page only.')),
    ),
    el(
      'div',
      { class: 'tuner' },
      el(
        'div',
        { class: 'tnread' },
        el('div', { class: 'tnnote', id: 'tnNote' }, '–'),
        el('div', { class: 'tnhz', id: 'tnHz' }, running ? 'no clear note' : ''),
        el('div', { class: 'tnneedle' }, el('span', { class: 'tick', style: 'left:0' }, '−50'), el('span', { class: 'tick', style: 'left:50%' }, '0'), el('span', { class: 'tick', style: 'left:100%' }, '+50'), el('i', { id: 'tnNeedle' })),
        el('div', { class: 'tndesign', id: 'tnDesign' }),
      ),
      el('div', { class: 'tngraphs' }, el('canvas', { id: 'tnSpectrum' }), el('canvas', { id: 'tnHistory' })),
    ),
    el('h3', { style: 'margin-top:14px' }, 'Harmonics'),
    el('div', { id: 'tnHarm', class: 'tnharm' }, el('p', { class: 'hint' }, 'Play a note to see how strong each harmonic is.')),
    el('div', { id: 'tnSent' }),
    el(
      'p',
      { class: 'hint' },
      'The needle shows how far the note is from the nearest note name (A4 = ' +
        design.spec.a4 +
        ' Hz). Below it you see which note of this design it is and how far it is from the design. ' +
        'A flute shows all harmonics (1, 2, 3 …); a clarinet mouthpiece mostly the odd ones (1, 3, 5 …). Strong upper harmonics sound bright, weak ones soft and round. A harmonic that is far sharp or flat of its place makes the note blown harder (overblown) out of tune.',
    ),
  );
  tn.matchKey = '';
  renderSent();
  sizeTunerCanvases();
}

function sizeTunerCanvases() {
  for (const [id, h] of [
    ['tnSpectrum', 170],
    ['tnHistory', 64],
  ]) {
    const c = $(`#${id}`);
    if (!c) continue;
    const w = c.clientWidth || 500;
    const r = window.devicePixelRatio || 1;
    c.width = w * r;
    c.height = h * r;
    c.style.height = h + 'px';
  }
}

// Which note of the design is this? Low register first, then the overblown registers.
// Cents are against the design note, or for a register blown harder against its pure
// harmonic (octave, twelfth ...) of the design note: that is what a player tunes to.
// With a fingering chosen in the Tune tab ("Testing"), every steady note is read as that
// fingering, however far off it is (up to half an octave), in the register nearest to it or
// in the register chosen. That also tells an overblown root from a thumb-hole note an octave up.
const idealMultiple = (r) => (design.spec.head === 'clarinet' ? 2 * r + 1 : r + 1);
function matchDesign(f) {
  const T = state.tab === 'tune' ? state.tune : null;
  const lock = T?.lock ?? null;
  const lockReg = lock != null ? T.lockReg ?? null : null;
  const win = lock != null ? LOCK_WINDOW : 60;
  let best = null;
  const consider = (i, r, predicted) => {
    if (lock != null && i !== lock) return;
    if (lockReg != null && r !== lockReg) return;
    const c = 1200 * Math.log2(f / predicted);
    if (Math.abs(c) >= win || (best && Math.abs(c) >= Math.abs(best.off))) return;
    const ref = design.notes[i].freq * idealMultiple(r);
    best = { i, r, off: c, cents: 1200 * Math.log2(f / ref), ref };
  };
  const regs = (n) => n.registers.map((rf, r) => [r, r === 0 ? n.freq : rf]).filter(([, rf]) => rf);
  if (lock != null) {
    for (const [r, rf] of regs(design.notes[lock])) consider(lock, r, rf);
    return best;
  }
  design.notes.forEach((n, i) => consider(i, 0, n.freq));
  if (best) return best;
  design.notes.forEach((n, i) => regs(n).forEach(([r, rf]) => r > 0 && consider(i, r, rf)));
  return best;
}

const fingeringText = (i) => (i === 0 ? 'all holes closed' : i === 1 ? 'hole 1 open' : `holes 1–${i} open`);
const signed = (c) => (c >= 0 ? '+' : '−') + Math.abs(Math.round(c));
const regName = (r) => (r === 0 ? '' : r === 1 ? ', blown harder' : ', blown harder still');

// A steady note held for a second becomes a reading of the Tune tab.
const HOLD_MS = 1000;
let hold = null; // { key, i, r, t0, vals: [{t, c}], stored }
function autoCapture(m, now) {
  const T = state.tune;
  const live = state.tab === 'tune' && T && m && m.r <= 1;
  const bar = $('#tuHold');
  if (!live) {
    if (hold && now - (hold.lastSeen || 0) > 350) hold = null;
    if (bar && !hold) bar.style.width = '0';
    return;
  }
  const key = `${m.i}/${m.r}`;
  if (!hold || hold.key !== key) hold = { key, i: m.i, r: m.r, t0: now, vals: [], stored: 0 };
  hold.lastSeen = now;
  hold.vals.push({ t: now, c: m.cents });
  hold.vals = hold.vals.filter((v) => now - v.t <= HOLD_MS);
  const pct = Math.min(1, (now - hold.t0) / HOLD_MS);
  if (bar) {
    bar.style.width = pct * 100 + '%';
    bar.className = hold.stored ? 'done' : '';
  }
  // Store after a second, then refresh every half second while the note is held.
  if (pct >= 1 && now - hold.stored >= 500) {
    const sorted = hold.vals.map((v) => v.c).sort((a, b) => a - b);
    const med = sorted[sorted.length >> 1];
    const reg = m.r === 0 ? 'low' : 'high';
    const before = T[reg][m.i];
    hold.stored = now;
    if (before !== Math.round(med) || T.est[reg][m.i]) setReading(m.i, reg, med, true);
  }
}

function onTunerFrame(fr) {
  const now = fr.time;
  tn.history = tn.history.filter((h) => now - h.t < 6000);
  if (fr.pitch) tn.history.push({ t: now, f: fr.pitch.freq });
  // Median of the last few readings steadies the display.
  const recent = tn.history.filter((h) => now - h.t < 300).map((h) => h.f);
  const f = fr.pitch && recent.length ? [...recent].sort((a, b) => a - b)[recent.length >> 1] : null;
  tn.last = f;
  const steady = f && recent.length >= 4 && Math.abs(1200 * Math.log2(recent[recent.length - 1] / recent[0])) < 8;
  const m = f ? matchDesign(f) : null;
  tn.match = m && steady ? m : null;
  const level = Math.max(0, Math.min(100, ((fr.level + 70) / 60) * 100)) + '%';

  // Tune tab: the strip, the note being played, and the correction it belongs to.
  if ($('#tuLevel')) {
    $('#tuLevel').style.width = level;
    const name = f ? freqToName(f, design.spec.a4) : null;
    $('#tuNote').textContent = !f ? '–' : m ? design.notes[m.i].name.replace(/ .*/, '') + (m.r ? ` (${name.name}${name.octave})` : '') : `${name.name}${name.octave}`;
    const cents = $('#tuCents');
    if (!f) cents.textContent = state.tune?.lock != null ? `testing ${design.notes[state.tune.lock].name.replace(/ .*/, '')} · ${fingeringText(state.tune.lock)}` : 'play a note from the table';
    else if (!m) cents.textContent = `${f.toFixed(1)} Hz · ` + (state.tune?.lock != null ? `too far from ${design.notes[state.tune.lock].name.replace(/ .*/, '')}${state.tune.lockReg == null ? '' : state.tune.lockReg ? ' blown harder' : ' low'}, the fingering you are testing` : 'not a note of this design');
    else cents.textContent = `${signed(m.cents)} cents · ${fingeringText(m.i)}${regName(m.r)}`;
    cents.className = m ? (Math.abs(m.cents) <= 5 ? 'good' : Math.abs(m.cents) <= 15 ? 'near' : 'off') : '';
    for (const row of document.querySelectorAll('.tunote.live')) row.classList.remove('live');
    if (m) $(`#tu-row-${m.i}`)?.classList.add('live');
    for (const aim of document.querySelectorAll('.tuaim')) aim.textContent = '';
    const aim = m && m.r <= 1 ? $(`#tu-aim-${m.i}`) : null;
    if (aim) {
      aim.textContent = `Now ${m.r ? 'blown harder' : 'low'}: ${signed(m.cents)} cents`;
      aim.className = 'tuaim ' + (Math.abs(m.cents) <= 3 ? 'good' : Math.abs(m.cents) <= 10 ? 'near' : 'off');
    }
  }
  autoCapture(tn.match, now);

  // Tuner tab.
  const lvl = $('#tnLevel');
  if (!lvl) return;
  lvl.style.width = level;
  if (!f) {
    $('#tnNote').textContent = '–';
    $('#tnHz').textContent = 'no clear note';
    $('#tnNeedle').style.opacity = 0.25;
  } else {
    const name = freqToName(f, design.spec.a4);
    const c = 1200 * Math.log2(f / (design.spec.a4 * Math.pow(2, (Math.round(69 + 12 * Math.log2(f / design.spec.a4)) - 69) / 12)));
    $('#tnNote').textContent = `${name.name}${name.octave}`;
    $('#tnHz').textContent = `${f.toFixed(1)} Hz · ${signed(c)} cents`;
    const needle = $('#tnNeedle');
    needle.style.opacity = 1;
    needle.style.left = 50 + Math.max(-50, Math.min(50, c)) + '%';
    needle.className = Math.abs(c) <= 5 ? 'good' : Math.abs(c) <= 15 ? 'near' : '';
  }
  const key = !f ? 'none' : m ? `${m.i}/${m.r}` : 'other';
  if (key !== tn.matchKey) {
    tn.matchKey = key;
    const box = $('#tnDesign');
    if (!f) box.replaceChildren();
    else if (!m) box.replaceChildren(el('span', { class: 'hint' }, 'Not one of the notes of this design.'));
    else {
      const n = design.notes[m.i];
      const nm = freqToName(m.ref, design.spec.a4);
      const against = m.r === 0 ? ' from the design' : ` from the pure ${idealMultiple(m.r) === 2 ? 'octave' : idealMultiple(m.r) === 3 ? 'twelfth' : `harmonic ${idealMultiple(m.r)}`} (${nm.name}${nm.octave})`;
      box.replaceChildren(
        el('div', {}, el('b', {}, n.name.replace(/ .*/, '')), ` · ${fingeringText(m.i)}${regName(m.r)}`),
        el('div', {}, el('span', { id: 'tnDesCents', class: 'tndc' }), against),
        ...(m.r <= 1
          ? [
              el(
                'button',
                {
                  id: 'tnUse',
                  class: 'ghost',
                  title: 'Put this reading in the Tune tab',
                  onclick: () => {
                    if (!tn.match || tn.match.r > 1) return;
                    tuneSession();
                    setReading(tn.match.i, tn.match.r === 0 ? 'low' : 'high', tn.match.cents);
                    renderTune();
                  },
                },
                'Use as reading for the Tune tab',
              ),
            ]
          : []),
      );
    }
  }
  const dc = $('#tnDesCents');
  if (dc && m) {
    dc.textContent = `${signed(m.cents)} cents`;
    dc.className = 'tndc ' + (Math.abs(m.cents) <= 5 ? 'good' : Math.abs(m.cents) <= 15 ? 'near' : 'off');
  }
  const use = $('#tnUse');
  if (use) use.disabled = !tn.match;
  drawSpectrum(fr, f);
  drawHistory(now);
  renderHarmonics(fr.harmonics, f);
}

function drawSpectrum(fr, f0) {
  const c = $('#tnSpectrum');
  if (!c) return;
  const g = c.getContext('2d');
  const W = c.width;
  const H = c.height;
  const r = window.devicePixelRatio || 1;
  g.clearRect(0, 0, W, H);
  const fMin = 50;
  const fMax = Math.min(12000, fr.sampleRate / 2);
  const xOf = (f) => (Math.log(f / fMin) / Math.log(fMax / fMin)) * W;
  const dbMin = -110;
  const dbMax = -20;
  const yOf = (db) => H - ((Math.max(dbMin, Math.min(dbMax, db)) - dbMin) / (dbMax - dbMin)) * (H - 14 * r);
  g.font = `${10 * r}px system-ui, sans-serif`;
  g.fillStyle = '#a39784';
  g.strokeStyle = '#eee6d8';
  for (const f of [100, 200, 500, 1000, 2000, 5000, 10000]) {
    if (f > fMax) continue;
    const x = xOf(f);
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
    g.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x + 2 * r, H - 3 * r);
  }
  const binHz = fr.sampleRate / fr.fftSize;
  g.beginPath();
  g.strokeStyle = '#4a6fa5';
  g.lineWidth = 1.2 * r;
  let started = false;
  // one point per pixel column: the loudest bin in it
  let col = -1;
  let peak = -Infinity;
  for (let k = Math.ceil(fMin / binHz); k < fr.spectrum.length && k * binHz < fMax; k++) {
    const x = Math.floor(xOf(k * binHz));
    if (x !== col) {
      if (col >= 0) {
        if (!started) g.moveTo(col, yOf(peak));
        else g.lineTo(col, yOf(peak));
        started = true;
      }
      col = x;
      peak = -Infinity;
    }
    peak = Math.max(peak, fr.spectrum[k]);
  }
  g.stroke();
  if (f0) {
    g.fillStyle = '#a5532b';
    g.strokeStyle = 'rgba(165,83,43,.45)';
    g.lineWidth = 1 * r;
    for (const h of fr.harmonics.filter((x) => x.present)) {
      const x = xOf(h.freq);
      g.beginPath();
      g.moveTo(x, yOf(h.db) - 4 * r);
      g.lineTo(x, 12 * r);
      g.stroke();
      g.fillText(String(h.n), x - 3 * r, 10 * r);
    }
  }
}

function drawHistory(now) {
  const c = $('#tnHistory');
  if (!c) return;
  const g = c.getContext('2d');
  const W = c.width;
  const H = c.height;
  const r = window.devicePixelRatio || 1;
  g.clearRect(0, 0, W, H);
  g.strokeStyle = '#e0d9cc';
  g.beginPath();
  g.moveTo(0, H / 2);
  g.lineTo(W, H / 2);
  g.stroke();
  g.fillStyle = '#a39784';
  g.font = `${10 * r}px system-ui, sans-serif`;
  g.fillText('pitch over the last 6 s, ±50 cents', 4 * r, 11 * r);
  // Cents against the design note being played (or the nearest note name).
  g.strokeStyle = '#a5532b';
  g.lineWidth = 1.5 * r;
  g.beginPath();
  let prev = null;
  for (const h of tn.history) {
    const m = matchDesign(h.f);
    const c0 = m ? m.cents : 100 * (12 * Math.log2(h.f / design.spec.a4) - Math.round(12 * Math.log2(h.f / design.spec.a4)));
    const x = W - ((now - h.t) / 6000) * W;
    const y = H / 2 - (Math.max(-50, Math.min(50, c0)) / 50) * (H / 2 - 2 * r);
    if (prev && h.t - prev < 150) g.lineTo(x, y);
    else g.moveTo(x, y);
    prev = h.t;
  }
  g.stroke();
}

function renderHarmonics(all, f0) {
  const box = $('#tnHarm');
  if (!box || !f0 || !all.length) return;
  const list = all.filter((h) => h.present); // harmonics lost in the noise are left out
  const rows = list.map((h) =>
    el(
      'div',
      { class: 'hrow' },
      el('span', { class: 'hn' }, String(h.n)),
      el('span', { class: 'hname' }, freqToName(h.freq, design.spec.a4).label.replace('¢', '')),
      el('span', { class: 'hbar' }, el('i', { style: `width:${Math.max(0, Math.min(100, ((h.rel + 50) / 60) * 100))}%` })),
      el('span', { class: 'hdb' }, `${h.rel >= 0 ? '+' : ''}${h.rel.toFixed(0)} dB`),
      el('span', { class: 'hoff' + (Math.abs(h.cents) > 15 ? ' off' : '') }, h.n === 1 ? '' : `${signed(h.cents)} c`),
    ),
  );
  const odd = list.filter((h) => h.n > 1 && h.n % 2 === 1);
  const even = list.filter((h) => h.n % 2 === 0);
  const avg = (a) => a.reduce((s, h) => s + h.rel, 0) / (a.length || 1);
  const upper = list.filter((h) => h.n >= 2 && h.n <= 5);
  const lines = [];
  if (odd.length && even.length) {
    const d = avg(odd) - avg(even);
    lines.push(Math.abs(d) < 4 ? 'Odd and even harmonics about equally strong: a flute-like tone.' : d > 0 ? `Odd harmonics ${d.toFixed(0)} dB stronger than even ones: the hollow, clarinet-like colour.` : `Even harmonics ${(-d).toFixed(0)} dB stronger than odd ones.`);
  }
  if (upper.length) {
    const b = avg(upper);
    lines.push(`Harmonics 2–5 average ${b.toFixed(0)} dB against the fundamental: ${b > -10 ? 'bright, reedy' : b > -22 ? 'clear, balanced' : 'soft and round, close to a pure tone'}.`);
  }
  box.replaceChildren(el('div', { class: 'hrow h' }, el('span', {}, 'n'), el('span', {}, 'note'), el('span', {}, 'level'), el('span', {}, ''), el('span', {}, 'off n × f')), ...rows, ...lines.map((t) => el('p', { class: 'hint' }, t)));
}

function renderSent() {
  const box = $('#tnSent');
  if (!box) return;
  const T = tuneSession();
  const got = design.notes.map((n, i) => [n, T.low[i], T.high[i]]).filter(([, a, b]) => a != null || b != null);
  box.replaceChildren(
    ...(got.length
      ? [
          el(
            'p',
            {},
            'Readings in the Tune tab: ',
            got.map(([n, a, b]) => `${n.name.replace(/ .*/, '')} ${a != null ? signed(a) : '–'}${b != null ? ' / ' + signed(b) : ''}`).join(' · '),
            ' ',
            el('button', { class: 'ghost inline', onclick: () => openPanelTab('tune') }, 'Open the Tune tab'),
          ),
        ]
      : []),
  );
}

function openPanelTab(tab) {
  // The microphone stays on between the Tuner and the Tune tab, and stops anywhere else.
  const listening = (t) => t === 'tuner' || t === 'tune';
  if (tuner.running && !listening(tab)) {
    tuner.stop();
    renderTune();
  }
  state.tab = tab;
  for (const x of $('#tabs').children) x.classList.toggle('on', x.dataset.tab === tab);
  for (const t of document.querySelectorAll('.tab')) t.hidden = t.id !== `tab-${tab}`;
  if (tab === 'tuner') renderTuner();
  if (tab === 'tune') renderTune();
}

function renderTabs() {
  renderPlay();
  renderDims();
  renderTune();
  renderPrint();
  renderTuner();
}

// ------------------------------------------------------------------- boot
function wire() {
  const preset = $('#preset');
  preset.append(el('option', { value: '' }, 'Custom design'));
  for (const [id, p] of Object.entries(PRESETS)) preset.append(el('option', { value: id }, p.name));
  preset.value = state.presetId;
  preset.addEventListener('change', () => {
    if (!preset.value) return;
    state.presetId = preset.value;
    state.spec = completeSpec(PRESETS[preset.value]);
    state.tuneResult = null;
    persist();
    renderControls();
    scheduleUpdate();
  });
  $('#viewMode').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    setViewMode(b.dataset.mode);
  });
  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    openPanelTab(b.dataset.tab);
  });
  $('#downloadAll').addEventListener('click', () => {
    const single = built.filter((b) => !b.part.ghost);
    const files1 = (b, folder = '') => partFiles(`${folder}${slug()}-${b.part.id}`, b, design.spec.decor, b.part.id);
    const files = tied
      ? [
          ...partFiles(`${slug()}-tied`, tied, design.spec.decor, 'tied'),
          ...single.filter((b) => !tied.members.includes(b.part.id)).flatMap((b) => files1(b)),
          ...single.filter((b) => tied.members.includes(b.part.id)).flatMap((b) => files1(b, 'single-pieces/')),
        ]
      : single.flatMap((b) => files1(b));
    files.push({ name: `${slug()}-build-sheet.md`, data: report(design) });
    files.push({ name: `${slug()}-design.json`, data: JSON.stringify(design.spec, null, 2) });
    download(`${slug()}.zip`, toZip(files), 'application/zip');
  });
  $('#saveSpec').addEventListener('click', () => download(`${slug()}-design.json`, JSON.stringify(design.spec, null, 2), 'application/json'));
  $('#loadSpec').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      state.spec = completeSpec(JSON.parse(await file.text()));
      state.presetId = '';
      preset.value = '';
      persist();
      renderControls();
      scheduleUpdate();
    } catch {
      $('#warnings').replaceChildren(el('ul', {}, el('li', {}, 'That file is not a saved flute design.')));
    }
    e.target.value = '';
  });
}

// A gallery entry opens here as ?design=gallery/<name>/<name>-design.json.
// Only files of this site's own gallery are loaded.
async function designFromLink() {
  const want = new URLSearchParams(location.search).get('design');
  if (!want) return;
  history.replaceState(null, '', location.pathname);
  if (!/^gallery\/[\w.-]+\/[\w.-]+\.json$/.test(want)) return;
  try {
    const res = await fetch(want);
    if (!res.ok) throw new Error(res.status);
    state.spec = completeSpec(await res.json());
    state.presetId = '';
    state.tuneResult = null;
    persist();
  } catch {
    queueMicrotask(() => $('#warnings').replaceChildren(el('ul', {}, el('li', {}, 'That gallery design could not be loaded.'))));
  }
}

async function boot() {
  await designFromLink();
  wire();
  wireDrawingLinks();
  if (state.stab === 'mouth') setViewMode('mouth');
  renderControls();
  initView();
  $('#busy').hidden = false;
  const wasm = await Module({ locateFile: () => './vendor/manifold-3d/manifold.wasm' });
  wasm.setup();
  geo = createGeometry(wasm);
  update();
}
boot();
