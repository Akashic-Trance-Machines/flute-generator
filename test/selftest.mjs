// Self-test: physics sanity, every preset, solid validity and the tuning round trip.
//   npm test
import Module from 'manifold-3d';
import { resonances, air, playedFrequency } from '../src/acoustics.js';
import { designInstrument, analyseTuning, calibrateFromPlainTube, buildModel, layoutHead, completeSpec, fingering, upperMultiple, holeAdvice, windwayDip } from '../src/design.js';
import { holeAfter } from '../src/filing.js';
import { createGeometry, partFiles } from '../src/geometry.js';
import { PATTERNS, MARKS, decorDepth } from '../src/decor.js';
import { centsBetween } from '../src/music.js';
import { PRESETS } from '../src/presets.js';
import { detectPitch, harmonics } from '../web/tuner.js';

let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  — ' + detail : ''}`);
  if (!ok) failed++;
};

// 1. Plain pipes against textbook formulas (within 2.5 %: wall losses lower the pitch a little).
{
  const c = air(26).c;
  const reed = { type: 'reed', tempC: 26, length: 600, bore: [{ x0: 0, x1: 600, d: 15 }], outerD: 23, holes: [] };
  const r = resonances(reed, [], 60, 1000);
  const ideal = c / (4 * (0.6 + 0.6133 * 0.0075));
  check('closed pipe fundamental', Math.abs(r[0] / ideal - 1) < 0.025, `${r[0].toFixed(1)} Hz vs ${ideal.toFixed(1)} Hz`);
  check('closed pipe overblows a twelfth', Math.abs(centsBetween(r[1], r[0]) - 1902) < 25, `${centsBetween(r[1], r[0]).toFixed(0)} cents`);
  const flute = { type: 'flute', tempC: 26, length: 500, bore: [{ x0: 0, x1: 500, d: 18 }], outerD: 25, holes: [], window: { x: 4, width: 8, length: 8, height: 2.75, factor: 1 } };
  const f = resonances(flute, [], 100, 1000);
  check('open pipe overblows an octave', Math.abs(centsBetween(f[1], f[0]) - 1200) < 40, `${centsBetween(f[1], f[0]).toFixed(0)} cents`);
  check('window lowers the pitch below the ideal open pipe', f[0] < c / (2 * 0.5) && f[0] > (c / (2 * 0.5)) * 0.85, `${f[0].toFixed(1)} Hz vs ${(c / 1).toFixed(1)} Hz`);
}

// 2. Every preset: in tune, holes in order, parts are single watertight solids.
const wasm = await Module();
wasm.setup();
const geo = createGeometry(wasm);
for (const [id, preset] of Object.entries(PRESETS)) {
  const d = designInstrument(preset);
  const worst = Math.max(...d.notes.map((n) => Math.abs(n.error ?? 999)));
  check(`${id}: every note within 0.5 cent`, worst < 0.5, `worst ${worst.toFixed(3)} cents`);
  const z = d.holes.map((h) => h.z);
  check(`${id}: holes ordered and below the head`, z.every((v, i) => (i === 0 || v < z[i - 1]) && v > d.head.minHoleZ - 1e-6 && v < d.zFoot));
  let solids = true;
  let detail = '';
  for (const part of d.parts) {
    const { stats } = geo.buildPart(d, part);
    if (stats.status !== 'NoError' || stats.pieces !== 1 || !(stats.volume > 500)) {
      solids = false;
      detail += ` ${part.id}:${stats.status}/${stats.pieces}`;
    }
  }
  check(`${id}: ${d.parts.length} printable solid part(s)`, solids, detail);
  const tied = geo.buildTiedGroup(d, d.parts);
  if (tied) check(`${id}: tied print group is one solid`, tied.stats.status === 'NoError' && tied.stats.pieces === 1 && tied.ties > 0, `${tied.stats.status}/${tied.stats.pieces}/${tied.ties} ties`);
  const covered = d.parts.filter((p) => p.kind === 'body').flatMap((p) => p.holes.map((h) => h.index)).sort((a, b) => a - b);
  check(`${id}: every hole lands on exactly one body piece`, covered.length === d.holes.length && covered.every((v, i) => v === i + 1));
}

// 2b. Glued joints: tenon and socket fit, both keep the minimum wall, and a thin wall
//     still gives single solids (with the smooth swelling round the joint).
for (const [head, wall, minWall, flush] of [['fipple', 3.5, 1.6, true], ['fipple', 4, 2, true], ['fipple', 2.5, 1.6, false], ['clarinet', 3, 1.6, false]]) {
  const spec = completeSpec({ head, wall, joint: { minWall } });
  const d = designInstrument(spec);
  const j = d.head.joint;
  const cr = spec.joint.clearance / 2;
  check(`joint ${head} wall ${wall} min ${minWall}: fit and walls`, Math.abs(j.socketR - j.tenonR - cr) < 1e-9 && j.socketWall >= minWall - 1e-9 && j.tenonWall >= minWall - cr - 1e-9 && j.flush === flush, JSON.stringify(j));
  const bad = d.parts.map((p) => [p.id, geo.buildPart(d, p).stats]).filter(([, st]) => st.status !== 'NoError' || st.pieces !== 1);
  check(`joint ${head} wall ${wall} min ${minWall}: parts build`, !bad.length, JSON.stringify(bad));
}

// 2b. Curved windway: the head still builds as one closed solid.
for (const [id, key] of [['irish-whistle-d', 'whistle'], ['low-whistle-d', 'whistle'], ['kaval-d', 'fipple']]) {
  const p = PRESETS[id];
  const d = designInstrument({ ...p, [key]: { ...(p[key] || {}), windwayCurved: true } });
  const st = geo.buildPart(d, d.parts.find((x) => x.id === 'head')).stats;
  check(`${id}: head with a curved windway builds`, st.status === 'NoError' && st.pieces === 1, `${st.status}, ${st.pieces} piece(s)`);
}

// 2b'. Curved windway with a small bow of its own (as on many kavals): builds, and the sides
//      sit exactly that much below the middle.
for (const [id, key] of [['kaval-d', 'fipple'], ['irish-whistle-d', 'whistle']]) {
  const p = PRESETS[id];
  const d = designInstrument({ ...p, [key]: { ...(p[key] || {}), windwayShape: 'curved', windwayArch: 0.4 } });
  const st = geo.buildPart(d, d.parts.find((x) => x.id === 'head')).stats;
  const dip = windwayDip(d.spec, d.head);
  check(`${id}: curved windway with a 0.4 mm arch builds`, st.status === 'NoError' && st.pieces === 1 && Math.abs(dip - 0.4) < 1e-9, `${st.status}, ${st.pieces} piece(s), dip ${dip.toFixed(3)} mm`);
}

// 2b''. Window bow (seen from the window side) and a slim glued head, as on a wooden kaval:
//       everything builds, and the slim head is exactly as wide as the body.
for (const [id, key] of [['kaval-d', 'fipple'], ['irish-whistle-d', 'whistle']]) {
  const p = PRESETS[id];
  for (const [label, extra] of [
    ['exit bow 1 mm', { windowBow: 1 }],
    ['exit bow 1 mm, edge bow 1 mm the other way', { windowBow: 1, edgeBow: 1 }],
    ['window bow -1 mm, curved', { windowBow: -1, windwayShape: 'curved', windwayArch: 0.4 }],
    ['slim glued head with 1 mm exit and edge bows', { windowBow: 1, edgeBow: 1, headSlim: true }],
  ]) {
    const d = designInstrument({ ...p, headJoint: extra.headSlim ? 'glued' : p.headJoint, [key]: { ...(p[key] || {}), ...extra } });
    const bad = d.parts.filter((x) => !x.ghost && x.kind !== 'mouthpiece-ghost').map((x) => [x.id, geo.buildPart(d, x).stats]).filter(([, st]) => st.status !== 'NoError' || st.pieces !== 1);
    const slimOk = !extra.headSlim || (Math.abs(d.head.headOD - d.head.collarOD) < 1e-9 && Math.abs(d.head.headOD - 2 * d.head.joint.outerR) < 1e-9);
    check(`${id}: ${label} builds`, !bad.length && slimOk, JSON.stringify({ bad, headOD: d.head.headOD, body: d.head.bodyOD }));
  }
}

// Native head as wide as the body (glued): builds, flush, and the block still covers the flue.
for (const id of ['naf-minor-pentatonic', 'egyptian-naf']) {
  const p = PRESETS[id];
  const d = designInstrument({ ...p, headJoint: 'glued', naf: { ...(p.naf || {}), headSlim: true } });
  const bad = d.parts.filter((x) => !x.ghost && x.kind !== 'mouthpiece-ghost').map((x) => [x.id, geo.buildPart(d, x).stats]).filter(([, st]) => st.status !== 'NoError' || st.pieces !== 1);
  const Ro = d.head.headOD / 2;
  const flat = 2 * Math.sqrt(Ro * Ro - d.head.nestY * d.head.nestY);
  check(`${id}: Native head as wide as the body builds`, !bad.length && Math.abs(d.head.headOD - d.head.bodyOD) < 1e-9 && flat - 1 > d.head.windowWidth + 2, JSON.stringify({ bad, headOD: d.head.headOD, body: d.head.bodyOD, flat: flat.toFixed(1), window: d.head.windowWidth }));
}

// 2c. D-shaped windway (Clarke): builds, and removes less than a flat windway of the same height.
for (const [id, key] of [['irish-whistle-d', 'whistle'], ['low-whistle-d', 'whistle'], ['kaval-d', 'fipple']]) {
  const p = PRESETS[id];
  const head = (shape) => {
    const d = designInstrument({ ...p, [key]: { ...(p[key] || {}), windwayShape: shape } });
    return geo.buildPart(d, d.parts.find((x) => x.id === 'head')).stats;
  };
  const dd = head('d');
  const fl = head('flat');
  check(`${id}: head with a D-shaped windway builds`, dd.status === 'NoError' && dd.pieces === 1 && dd.volume > fl.volume, `${dd.status}, ${dd.pieces} piece(s), ${dd.volume?.toFixed(0)} vs flat ${fl.volume?.toFixed(0)} mm³`);
}

// 2d. Glued head (no tuning slide): same socket as the body joints, the first body piece has
//     a tenon, the outside is flush at the joint, everything builds, and the tuning advice
//     sets the root with the foot instead of a slide.
for (const [id, key] of [['irish-whistle-d', 'whistle'], ['kaval-d', 'fipple'], ['naf-minor-pentatonic', 'naf'], ['egyptian-fipple', 'fipple']]) {
  const d = designInstrument({ ...PRESETS[id], headJoint: 'glued' });
  const h = d.head;
  const b1 = d.parts.find((x) => x.kind === 'body');
  check(
    `${id}: glued head joint matches the body joints`,
    h.glued && Math.abs(h.jointSocketD / 2 - h.joint.socketR) < 1e-9 && Math.abs(h.collarOD / 2 - h.joint.outerR) < 1e-9 && b1.topEnd === 'tenon' && Math.abs(b1.z0 - h.zSocketFloor) < 1e-9 && Math.abs(h.headLength - h.zSocketFloor - d.spec.joint.length) < 1e-9,
    JSON.stringify({ socket: h.jointSocketD, collar: h.collarOD, top: b1.topEnd, z0: b1.z0, floor: h.zSocketFloor }),
  );
  const bad = d.parts.filter((x) => !x.ghost && x.kind !== 'mouthpiece-ghost').map((x) => [x.id, geo.buildPart(d, x).stats]).filter(([, st]) => st.status !== 'NoError' || st.pieces !== 1);
  check(`${id}: glued head and body build`, !bad.length, JSON.stringify(bad));
  const flat = analyseTuning(d, [-40, ...d.holes.map(() => 0)]);
  const sharp = analyseTuning(d, [40, ...d.holes.map(() => 0)]);
  const r0 = (r) => r.actions.find((a) => a.note === 0);
  check(`${id}: glued head prints with a long foot`, d.footAllowance > 1 && d.zFoot > d.zTuned && Math.abs(d.notes[0].asPrinted + d.spec.rootFlat) < 3, `${d.footAllowance.toFixed(1)} mm, root as printed ${d.notes[0].asPrinted.toFixed(1)} cents`);
  check(`${id}: glued head is tuned at the foot`, r0(flat).kind === 'trim' && r0(flat).slide == null && /shorten the foot/.test(r0(flat).text) && r0(sharp).kind === 'reprint', `${r0(flat).text} | ${r0(sharp).text}`);
}

// 3. Tuning round trip. Pretend the real world differs from the model, "measure" the print,
//    and check that the advice and the corrected design fix it.
for (const [id, truth] of [
  ['egyptian-clarinet', { mouthpieceLength: 87, holeExtra: 1.2 }],
  ['egyptian-fipple', { windowFactor: 1.22, holeExtra: 1.0 }],
  ['egyptian-naf', { windowFactor: 0.85, holeExtra: -0.6 }],
]) {
  const d = designInstrument(PRESETS[id]);
  const n = d.holes.length;
  // What the printed instrument really does (holes at their printed, undersized diameter).
  const world = (spec) => completeSpec({ ...spec, cal: { ...spec.cal, ...truth, holeExtras: null } });
  const played = (spec, zFoot, holes, i, near) => {
    const w = world(spec);
    return playedFrequency(buildModel(w, layoutHead(w), zFoot, holes), fingering(n, i), near);
  };
  const printed = d.holes.map((h) => ({ z: h.z, d: h.dPrint }));
  const measured = d.targets.map((t, i) => centsBetween(played(d.spec, d.zFoot, printed, i, t.freq), t.freq));
  const res = analyseTuning(d, measured);
  const got = d.spec.head === 'clarinet' ? res.calibration.mouthpieceLength : res.calibration.windowFactor;
  const want = d.spec.head === 'clarinet' ? truth.mouthpieceLength : truth.windowFactor;
  check(`${id}: head calibration recovered`, Math.abs(got - want) / want < 0.01, `${got} vs ${want}; first print was off by ${measured.map((c) => c.toFixed(0)).join(', ')} cents`);
  // A reprint of the corrected design, played in the same pretend world.
  const d2 = designInstrument(res.correctedSpec);
  const final = d2.holes.map((h) => ({ z: h.z, d: h.d }));
  const errs = d2.targets.map((t, i) => centsBetween(played(d2.spec, d2.zFoot, final, i, t.freq), t.freq));
  const worst = Math.max(...errs.map(Math.abs));
  check(`${id}: corrected design plays in tune`, worst < 3, `worst ${worst.toFixed(2)} cents`);
  check(`${id}: advice produced for every measured note`, res.actions.length >= d.notes.length, res.actions.map((a) => a.kind).join(' '));
}

// 3b. Filing by hand. A pretend print whose head and holes differ from the model, "measured"
//     in both registers; then the slide is moved and the holes filed as advised.
for (const id of ['kaval-d', 'low-whistle-d', 'egyptian-clarinet']) {
  const d = designInstrument(PRESETS[id]);
  const spec = d.spec;
  const n = d.holes.length;
  const reed = spec.head === 'clarinet';
  const mult = upperMultiple(spec);
  const extras = d.holes.map((_, i) => [0.8, -0.5, 1.2, 0.3, -0.8, 0.6, 1][i % 7]);
  const world = { ...spec, cal: { ...spec.cal, windowFactor: spec.cal.windowFactor * 1.04, mouthpieceLength: spec.cal.mouthpieceLength * 1.03, holeExtras: extras } };
  const nominal = reed ? spec.clarinet.pullOut : spec.slide.nominal;
  const read = (g, ops) => {
    const w = reed ? { ...world, clarinet: { ...world.clarinet, pullOut: g } } : { ...world, slide: { ...world.slide, nominal: g } };
    const dz = reed ? 0 : g - nominal;
    const holes = d.holes.map((h, i) => {
      const a = holeAfter({ z: h.z, d: h.dPrint }, ops[i] || [], spec.wall);
      return { ...a, z: a.z + dz };
    });
    const m = buildModel(w, layoutHead(w), d.zFoot + dz, holes);
    return d.targets.map((t, i) => {
      const f1 = playedFrequency(m, fingering(n, i), t.freq);
      const r = resonances(m, fingering(n, i), (f1 * mult) / 1.12, f1 * mult * 1.12);
      const f2 = r.reduce((b, f) => (Math.abs(Math.log(f / (f1 * mult))) < Math.abs(Math.log(b / (f1 * mult))) ? f : b), r[0]);
      return { low: centsBetween(f1, t.freq), high: centsBetween(f2, mult * t.freq) };
    });
  };
  const before = read(nominal, []);
  for (const [label, upper] of [['low register only', null], ['both registers', before.map((r) => r.high)]]) {
    const res = analyseTuning(d, before.map((r) => r.low), { upper });
    const ops = d.holes.map((_, i) => res.actions.find((a) => a.note === i + 1)?.ops || []);
    const after = read(res.slideTarget, ops);
    const fixed = res.actions.filter((a) => a.kind === 'file' || a.kind === 'fill' || a.kind === 'slide' || a.kind === 'ok').map((a) => a.note);
    const worstLow = Math.max(...fixed.map((i) => Math.abs(after[i].low)));
    const mean = (xs) => xs.reduce((s, v) => s + Math.abs(v), 0) / xs.length;
    const hiBefore = mean(before.slice(1).map((r) => r.high));
    const hiAfter = mean(after.slice(1).map((r) => r.high));
    check(`${id}: filing advice (${label}) puts the low notes in tune`, worstLow < 3, `worst ${worstLow.toFixed(1)} cents; ${res.actions.map((a) => a.kind).join(' ')}`);
    if (upper) check(`${id}: filing advice (${label}) brings the high notes closer`, hiAfter < hiBefore, `mean ${hiBefore.toFixed(1)} → ${hiAfter.toFixed(1)} cents`);
  }
}

// 3c. Hole size advice: suggested ranges are sane and ordered for every preset.
for (const [id, p] of Object.entries(PRESETS)) {
  const d = designInstrument(p);
  const ok = ['min', 'max'].every((w) => {
    const a = holeAdvice(p, w, d);
    return a.limits.every((v, i) => i === 0 || v >= a.limits[i - 1]) && a.suggested[0] <= a.suggested[1] && a.pick >= a.suggested[0] && a.pick <= a.suggested[1];
  });
  check(`${id}: hole size advice is consistent`, ok);
}

// 4. Plain-tube head test.
{
  const spec = completeSpec(PRESETS['egyptian-clarinet']);
  const truth = completeSpec({ ...spec, cal: { ...spec.cal, mouthpieceLength: 91 } });
  const head = layoutHead(truth);
  const f = playedFrequency(buildModel(truth, head, head.zBodyTop + 400, []), [], 180);
  const v = calibrateFromPlainTube(spec, 400, f);
  check('plain tube test recovers the mouthpiece length', Math.abs(v - 91) < 0.2, `${v} mm`);
}

// 5. Tuner: pitch and harmonics of synthetic notes, with noise and a weak fundamental.
{
  const sr = 48000;
  const tone = (f, parts, n = 4096) => {
    const b = new Float32Array(n);
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
    for (let i = 0; i < n; i++) {
      let v = 0;
      parts.forEach((a, k) => (v += a * Math.sin((2 * Math.PI * f * (k + 1) * i) / sr + k)));
      b[i] = v + 0.05 * rnd();
    }
    return b;
  };
  let worst = 0;
  for (const [f, parts] of [[146.83, [1, 0.5, 0.3]], [293.66, [1, 0.4, 0.15]], [587.33, [0.3, 1, 0.2]], [1174.7, [1, 0.1]], [110, [1, 0, 0.6, 0, 0.4]]]) {
    const p = detectPitch(tone(f, parts), sr);
    worst = Math.max(worst, p ? Math.abs(centsBetween(p.freq, f)) : 999);
  }
  check('tuner finds the pitch within 1 cent', worst < 1, `worst ${worst.toFixed(2)} cents`);
  // harmonics from a dB spectrum of a 300 Hz note with harmonics at -6 and -20 dB
  const fft = 16384;
  const spec = new Float32Array(fft / 2).fill(-120);
  const binHz = sr / fft;
  for (const [n, db] of [[1, -30], [2, -36], [3, -50]]) {
    const k = (300 * n) / binHz;
    for (let j = Math.floor(k) - 3; j <= Math.ceil(k) + 3; j++) spec[j] = Math.max(spec[j], db - 6 * (j - k) ** 2);
  }
  const h = harmonics(spec, sr, fft, 300, 3);
  check('tuner measures harmonic levels', Math.abs(h[1].rel + 6) < 0.6 && Math.abs(h[2].rel + 20) < 0.6 && Math.abs(h[2].cents) < 2, h.map((x) => `${x.n}: ${x.rel.toFixed(1)} dB ${x.cents.toFixed(1)} c`).join(', '));
}

// Decoration: every pattern and marking builds, stays off the bore and out of the way of
// holes and joints, and two colours together are exactly the undecorated part.
{
  const base = PRESETS['kaval-g-gypsy-template'];
  const bore = (mesh) => {
    let r = Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) r = Math.min(r, Math.hypot(mesh.positions[i], mesh.positions[i + 1]));
    return r;
  };
  const same = (st) => Math.abs(st.volume + st.inkVolume - st.plainVolume) < 0.05;
  for (const id of Object.keys(PATTERNS)) {
    const bad = [];
    for (const ringFinish of ['two', 'raised', 'engraved']) for (const ringSwap of [false, true]) {
      const d = designInstrument({ ...base, decor: { ringHead: id, ringHoles: id, ringFinish, ringSwap } });
      if (d.decor.length !== 2) bad.push(`${ringFinish}: ${d.decor.length} rings`);
      const b = geo.buildPart(d, d.parts.find((p) => p.id === d.decor[0].part));
      const ok = b.stats.status === 'NoError' && b.stats.pieces === 1 && bore(b.assembled) > base.bore / 2 - 0.05;
      const inkOk = ringFinish !== 'two' || (same(b.stats) && b.stats.inkStatus === 'NoError' && bore(b.ink) > d.head.bodyOD / 2 - decorDepth('two') - 0.05);
      if (!ok || !inkOk) bad.push(`${ringFinish}/${ringSwap}: ${JSON.stringify(b.stats)}`);
    }
    check(`pattern ${id}: builds in every finish`, !bad.length, bad.join(' '));
  }
  for (const note of ['G', 'C#']) for (const mark of Object.keys(MARKS)) {
    const bad = [];
    for (const markFinish of ['two', 'raised', 'engraved']) {
      const d = designInstrument({ ...base, key: { note, octave: 4 }, decor: { mark, markFinish } });
      const at = d.decor[0];
      const b = at && geo.buildPart(d, d.parts.find((p) => p.id === at.part));
      if (!b || b.stats.pieces !== 1 || b.stats.status !== 'NoError' || (b.ink && !same(b.stats))) bad.push(`${markFinish}: ${JSON.stringify(b?.stats)}`);
    }
    {
      const d = designInstrument({ ...base, key: { note, octave: 4 }, decor: { mark, markFinish: 'two' } });
      const ink = geo.buildPart(d, d.parts.find((p) => p.id === d.decor[0].part)).ink;
      let front = 0;
      for (let i = 1; i < ink.positions.length; i += 3) if (ink.positions[i] > 0) front++;
      if (mark !== 'rings' && front) bad.push(`${front} points on the front`);
    }
    check(`marking ${mark} ${note}: on the back, builds in every finish`, !bad.length, bad.join(' '));
  }
  for (const [id, preset] of Object.entries(PRESETS)) {
    const plain = designInstrument(preset);
    const d = designInstrument({ ...preset, decor: { mark: 'letters', markFinish: 'two', ringHead: 'steps', ringHoles: 'teeth' } });
    const clash = d.decor.filter((i) => d.holes.some((h) => (i.type === 'ring' || h.side === 'back') && Math.abs(h.z - i.z) < i.half + h.d / 2));
    const refused = d.warnings.filter((w) => /^No room/.test(w));
    const tied = geo.buildTiedGroup(d, d.parts);
    const ok = !clash.length && d.decor.length + refused.length === 3 && d.notes.every((n, i) => n.predicted === plain.notes[i].predicted) && (!tied || (tied.stats.pieces === 1 && (tied.inkPrint || !d.decor.length)));
    check(`${id}: decoration placed clear of the holes, tuning unchanged`, ok, `${d.decor.map((i) => `${i.pattern || 'mark'} at ${i.z.toFixed(0)}`).join(', ')}${refused.length ? '; ' + refused.join(' ') : ''}`);
  }
  const d = designInstrument({ ...base, decor: { ringHead: 'suns' } });
  const files = partFiles('x', geo.buildPart(d, d.parts.find((p) => p.id === d.decor[0].part)), d.spec.decor);
  check('two colours download as 3MF and two STL files', files.map((f) => f.name).join() === 'x-2colours.3mf,x.stl,x-colour2.stl' && files.every((f) => f.data.length > 1000));
}

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
