// From a musical specification to a complete instrument design:
// head layout, tone-hole positions and sizes, body segments and tuning help.
//
// Coordinates: z is measured in mm along the instrument from its very top
// (mouth end of a printed head, or the rim of the mouthpiece socket for a
// clarinet body) towards the foot.

import { buildTargets, centsBetween } from './music.js';
import { residual, playedFrequency, resonances, bisect, air } from './acoustics.js';
import { decorLayout } from './decor.js';
import { holeAfter, addOps, shapeText, TECHNIQUES } from './filing.js';

// ---------------------------------------------------------------- defaults

const HEAD_DEFAULTS = {
  fipple: { bore: 18, wall: 3.5, key: { note: 'C#', octave: 4 } },
  naf: { bore: 18, wall: 3.5, key: { note: 'C#', octave: 4 } },
  // Irish (tin) whistle in D: six holes, no thumb hole, major scale, slim bore.
  whistle: { bore: 13, wall: 3.2, key: { note: 'D', octave: 5 }, scale: 'major', notes: [0, 200, 400, 500, 700, 900, 1100], thumbHole: false, lowerHand: 3 },
  clarinet: { bore: 15, wall: 4, key: { note: 'C#', octave: 3 } },
};

export function defaultSpec(head = 'clarinet') {
  const h = HEAD_DEFAULTS[head];
  return {
    name: 'Egyptian Clarinet',
    head, // 'fipple' | 'whistle' | 'naf' | 'clarinet'
    key: { ...h.key },
    a4: 440,
    temperament: 'equal', // 'equal' | 'just'
    tempC: 26, // air temperature inside the played instrument
    scale: h.scale ?? 'egyptian',
    notes: [...(h.notes ?? [0, 400, 500, 700, 800, 1200])], // cents of each fingering step, root first
    thumbHole: h.thumbHole ?? true, // the highest hole sits on the back, for the thumb
    lowerHand: h.lowerHand ?? 2, // number of front holes played by the lower hand
    handSize: 1.0, // 0.9 small, 1.0 medium, 1.1 large
    holeMin: 5,
    holeMax: 10.5,
    holeDiameters: null, // fixed diameters (bottom hole first) or null = automatic
    holeAngles: null, // extra rotation per hole in degrees (bottom hole first)
    bore: h.bore,
    wall: h.wall,
    maxSegment: 200, // longest printable piece
    holeUndersize: 0.5, // holes are printed this much smaller, then opened up to pitch
    holeChamfer: 0.8, // 45 degree chamfer round every finger hole, for comfort (0 = none)
    includeHead: true, // false = reuse an already printed head (body only)
    // Body joints are glued: the wall is split into a tenon (inside) and a socket (outside),
    // each at least minWall thick. A thick enough wall keeps the outside straight; a thinner
    // one swells smoothly round the joint.
    joint: { length: 18, clearance: 0.2, minWall: 1.6 },
    // Break-off ties link the printed pieces so tall ones cannot be knocked over.
    ties: { enabled: true, spacing: 35, gap: 8 },
    slide: { length: 26, nominal: 5 }, // tuning slide: socket depth and designed gap
    headJoint: 'slide', // printed heads: 'slide' (tuning slide) or 'glued' (flush, like the body joints)
    rootFlat: 25, // glued heads: the foot is printed long enough that the root starts this many cents flat
    fipple: {
      windwayLength: 20,
      windwayHeightIn: 2.1,
      windwayHeightOut: 1.0,
      windowWidth: 8, // for an 18 mm bore, scaled with the bore
      windowLength: 8,
      edgeThickness: 0.5,
      rampAngle: 20,
      beak: false, // shaped underside at the mouth end; kaval heads have a flat end instead
      beakLength: 18, // how far back the underside is shaped
      beakTip: 2.5, // material left under the windway floor at the tip
      beakCurve: 0.8, // 0 = straight slant, 1 = scooped curve meeting the tube smoothly
      beakWidth: 0, // width of the tip; 0 = automatic (windway + 2.5 mm each side)
      windwayCurved: false, // arched windway and edge following the bore (Burke, Susato style)
      windwayShape: null, // 'flat', 'curved' or 'd' (Clarke); null = from windwayCurved
      windwayArch: 0, // curved: mm the sides sit below the middle; 0 = follow the bore
      windowBow: 0, // seen from the window side: mm the middle of the windway exit lies nearer the mouth end than its sides
      edgeBow: 0, // seen from the window side: mm the middle of the edge lies further from the mouth end than its sides
      headSlim: false, // glued head only: as wide as the body, like a one-piece wooden kaval
      windowBack: true, // kaval style: the window faces the player, opposite the finger holes
    },
    // Irish whistle head: same duct construction as the fipple head, with a long windway
    // under a scooped beak and the window at the front. Window sizes are for an 18 mm bore.
    // Tin whistles have windways of about 20-30 mm, low whistles longer; the beak underside
    // curves up to a thin tip (Generation, Feadog, Overton style).
    whistle: {
      windwayLength: 26,
      windwayHeightIn: 1.4,
      windwayHeightOut: 1.1,
      windowWidth: 10.5,
      windowLength: 6.5,
      edgeThickness: 0.5,
      rampAngle: 14,
      beak: true,
      beakLength: 24,
      beakTip: 2,
      beakCurve: 0.85,
      beakWidth: 0,
      windwayCurved: false,
      windwayShape: null,
      windwayArch: 0,
      windowBow: 0,
      edgeBow: 0,
      headSlim: false,
      windowBack: false,
    },
    naf: {
      sacLength: 70,
      breathHole: 6,
      flueLength: 10,
      flueDepth: 1.1,
      windowWidth: 8,
      windowLength: 5.5,
      edgeThickness: 0.5,
      rampAngle: 22,
      headSlim: false, // glued head only: as wide as the body, as on most Native American flutes
    },
    clarinet: {
      socketDiameter: 22.4, // fits the corked tenon of a B-flat clarinet mouthpiece
      socketDepth: 18,
      mouthpieceBore: 15,
      pullOut: 1.5, // designed with the mouthpiece pulled out this far
    },
    // Decoration on the outside of the body (src/decor.js); it never touches the bore.
    // Finishes: 'two' (flush, second colour), 'raised' or 'engraved'.
    decor: {
      mark: 'none', // root note: 'letters' | 'medallion' | 'rings' | 'scale'
      markFinish: 'raised',
      markSize: 10, // letter height in mm
      markText: '', // second line of 'scale'; empty = name of the scale
      ringHead: 'none', // pattern of the ring below the head
      ringHoles: 'none', // pattern of the ring above the holes
      ringFinish: 'two',
      ringHeight: 12, // mm of pattern; the border lines add about a third
      ringSwap: false, // swap the two colours inside the ring
      seed: 7, // random beadwork
      baseColor: null, // preview colours; null = wood
      color: '#3a2418',
    },
    cal: {
      windowFactor: 1.0, // scales the acoustic length of the window (flutes)
      mouthpieceLength: 80, // equivalent length of mouthpiece + reed (clarinet)
      holeExtra: 0, // mm added to the acoustic height of every open hole
      holeExtras: null, // optional per-hole values (bottom hole first)
    },
  };
}

/** Deep-merge user values over the defaults for the chosen head. */
export function completeSpec(partial = {}) {
  const base = defaultSpec(partial.head || 'clarinet');
  const merge = (a, b) => {
    const out = Array.isArray(a) ? [...a] : { ...a };
    for (const k of Object.keys(b || {})) {
      const v = b[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && a && typeof a[k] === 'object' && a[k] !== null && !Array.isArray(a[k])) out[k] = merge(a[k], v);
      else if (v !== undefined) out[k] = v;
    }
    return out;
  };
  return merge(base, partial);
}

// ------------------------------------------------------------- body joints

/**
 * Glued body joint. The tenon is the inner part of the wall, the socket the outer part,
 * both at least joint.minWall thick. When the wall is too thin for both, the socket end
 * and the shoulder above the tenon swell to `outerD` with a smooth curve of length `blend`.
 * Radii in mm.
 */
export function jointLayout(spec) {
  const m = spec.joint.minWall ?? 1.6;
  const cr = (spec.joint.clearance || 0) / 2;
  const R = spec.bore / 2;
  const Rb = R + spec.wall;
  // The socket keeps the full minimum; the tenon may give up the glue gap, so a wall of
  // exactly twice the minimum still stays straight.
  const sw = Math.max(m, (spec.wall - cr) / 2);
  const t = Math.max(m - cr, spec.wall - cr - sw);
  const Rt = R + t;
  const Rsi = Rt + cr;
  const Rs = Math.max(Rb, Rsi + m);
  const rise = Rs - Rb;
  return {
    tenonR: Rt,
    socketR: Rsi,
    outerR: Rs,
    rise,
    blend: rise > 0.01 ? Math.max(8, 7 * rise) : 0,
    tenonWall: t,
    socketWall: Rs - Rsi,
    flush: rise <= 0.01,
  };
}

// ------------------------------------------------------------- head layout

/** Settings of the printed duct head: fipple, whistle or Native American style. */
export const ductParams = (spec) => (spec.head === 'naf' ? spec.naf : spec.head === 'whistle' ? spec.whistle : spec.fipple);

/** A printed duct head glued on flush, without a tuning slide. */
export const headGlued = (spec) => spec.head !== 'clarinet' && spec.headJoint === 'glued';

/** Wall round the tuning slide of a printed head: at least 3 mm, or the body wall if thicker. */
export const slideWall = (spec) => Math.max(3, spec.wall);

/**
 * Shape of the beak of a duct head (null without a beak). In the section the underside
 * rises from the tube to a thin tip under the windway: a straight slant (curve 0) or a
 * scooped curve that leaves the tube smoothly and steepens towards the tip (curve 1), as on
 * most tin and low whistles. Seen from the window side, the sides narrow towards the tip.
 *   under(z): y of the underside at z, side(z): half the width at z (both mm)
 */
/**
 * Cross-section of the windway: 'flat' (rectangle; Generation, Overton), 'curved' (floor and
 * roof arched round the bore; Burke, Susato) or 'd' (flat floor under an arched roof, as in a
 * Clarke, where a flattened wooden block sits in the round tube). Old designs only had
 * windwayCurved.
 */
export const windwayShape = (p) => (p.windwayShape ? p.windwayShape : p.windwayCurved ? 'curved' : 'flat');

/**
 * Height of a D-shaped windway at x across it: a circular segment of chord w and height h
 * at the centre. Never below `min`, so the sides stay a thin slit instead of a knife edge.
 */
export function dWindwayHeight(h, w, x, min = 0.15) {
  if (h <= 0) return min;
  const r = (w * w) / (8 * h) + h / 2;
  return Math.max(min, Math.sqrt(Math.max(0, r * r - x * x)) - (r - h));
}

/**
 * Radius of the arc a curved windway and edge follow. With windwayArch 0 they follow the bore;
 * otherwise the arc drops windwayArch mm from the middle to the sides of the window (a smaller
 * bow, as on many kavals, is a larger radius).
 */
export function windwayArchRadius(spec, head) {
  const p = ductParams(spec);
  const R = spec.bore / 2;
  const s = p.windwayArch || 0;
  if (s <= 0) return R;
  const h = head.windowWidth / 2;
  return Math.max(h, (h * h + s * s) / (2 * s));
}

/**
 * Window bow seen from the window side: the windway exit, the edge and the ramp follow an arc
 * whose middle lies `bow` mm nearer the mouth end than its sides (negative: further away), as
 * on wooden kavals whose window is cut with a round tool. The window keeps its length
 * everywhere. Returns the shift towards the mouth end at x across the window (mm).
 */
export function windowBowShift(bow, w, x) {
  if (!bow) return 0;
  const a = Math.abs(bow);
  const h = w / 2;
  const r = (h * h + a * a) / (2 * a);
  const xx = Math.min(Math.abs(x), h);
  return Math.sign(bow) * (a - (r - Math.sqrt(Math.max(0, r * r - xx * xx))));
}

/** How far a curved windway's floor and roof drop at its sides (0 for a flat windway). */
export function windwayDip(spec, head) {
  const p = ductParams(spec);
  if (spec.head === 'naf' || windwayShape(p) !== 'curved') return 0;
  const Rw = windwayArchRadius(spec, head);
  const x = Math.min(head.windowWidth / 2, Rw);
  return Rw - Math.sqrt(Rw * Rw - x * x);
}

/** Bend a point of a flat windway or edge so it follows the bore: y drops by R - sqrt(R² - x²). */
export const windwayBend = (R, x) => Math.sqrt(Math.max(0, R * R - x * x)) - R;

export function beakLayout(spec, head) {
  const p = ductParams(spec);
  if (spec.head === 'naf' || spec.head === 'clarinet' || !p.beak) return null;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const R = spec.bore / 2;
  const Ro = head.headOD / 2;
  const roof = R + p.windwayHeightOut;
  const floor0 = roof - p.windwayHeightIn;
  const L = clamp(p.beakLength ?? head.zPlug - 2, 4, head.zPlug - 1);
  // A curved windway dips at its sides: keep the tip thickness under its lowest point.
  const yTip = floor0 - windwayDip(spec, head) - Math.max(1.2, p.beakTip ?? 2.5);
  const c = clamp(p.beakCurve ?? 0, 0, 1);
  const wMin = head.windowWidth + 3.2; // at least 1.6 mm of wall beside the windway
  const wTip = clamp(p.beakWidth > 0 ? p.beakWidth : head.windowWidth + 5, wMin, 2 * Ro);
  const u = (z) => clamp(z / L, 0, 1);
  return {
    L,
    yTip,
    floor0,
    curve: c,
    wTip,
    taper: wTip < 2 * Ro - 0.2,
    under: (z) => {
      const v = 1 - u(z);
      return -Ro + (yTip + Ro) * ((1 - c) * v + c * v * v);
    },
    side: (z) => {
      const v = 1 - u(z);
      return Ro - (Ro - wTip / 2) * v * v;
    },
  };
}

const round = (v, step = 0.5) => Math.round(v / step) * step;

/**
 * Geometry of the head that matters for both acoustics and the 3D model.
 */
export function layoutHead(spec) {
  const R = spec.bore / 2;
  const bodyOD = spec.bore + 2 * spec.wall;
  const jointSocketD = bodyOD + spec.joint.clearance; // tuning slide of a printed head
  const joint = jointLayout(spec);

  if (spec.head === 'clarinet') {
    const c = spec.clarinet;
    const barrelOD = Math.max(c.socketDiameter + 6.8, bodyOD);
    const zFloor = c.socketDepth;
    const mp = spec.cal.mouthpieceLength;
    const x0 = zFloor - c.pullOut - mp; // z of the acoustic top (above the body)
    const bore = [{ x0: 0, x1: mp, d: c.mouthpieceBore }];
    if (c.pullOut > 0.01) bore.push({ x0: mp, x1: mp + c.pullOut, d: c.socketDiameter });
    // The barrel narrows to the body in a long S-curve: at least 20 mm, six times the step,
    // so the steepest point stays near 15 degrees.
    const rise = (barrelOD - bodyOD) / 2;
    const barrelTaper = rise > 0.01 ? Math.max(20, 6 * rise) : 0;
    const barrelEnd = zFloor + 5 + barrelTaper; // straight part plus taper
    return {
      type: 'reed',
      zAcoustic0: x0,
      boreTop: bore,
      xBody: mp + c.pullOut,
      zBodyTop: 0,
      zBoreBody: zFloor,
      bodyOD,
      barrelOD,
      barrelStraight: zFloor + 5,
      barrelTaper,
      minHoleZ: barrelEnd + 12,
      minCutZ: barrelEnd + spec.joint.length + 2,
      jointStyle: 'socketUp',
      jointSocketD,
      joint,
    };
  }

  const isNaf = spec.head === 'naf';
  const p = ductParams(spec);
  const k = spec.bore / 18; // window scales with the bore
  const ww = round(p.windowWidth * k);
  const wl = round(p.windowLength * k);
  // A glued head takes the body pieces' own joint: a socket of the same size and an outside
  // that narrows to the joint after the window, so head and body meet flush. No slide gap.
  const glued = headGlued(spec);
  // A slim glued head is exactly as wide as the joint, so head and body form one straight tube.
  const slim = glued && !!p.headSlim;
  const headOD = slim ? 2 * joint.outerR : glued ? Math.max(spec.bore + 11, 2 * joint.outerR) : Math.max(spec.bore + 11, jointSocketD + 4.4);
  const Ro = headOD / 2;
  const rampLen = (Ro - (R + p.edgeThickness)) / Math.tan((p.rampAngle * Math.PI) / 180);

  let zPlug; // face of the plug = top of the sounding bore
  const extra = {};
  if (isNaf) {
    const cap = 8;
    const z1 = cap + p.sacLength; // downstream end of the slow air chamber
    zPlug = z1 + p.flueLength;
    Object.assign(extra, {
      cap,
      zSacEnd: z1,
      sacD: Math.max(8, spec.bore - 4),
      nestY: R + p.flueDepth,
      exitLength: 6,
    });
  } else {
    zPlug = p.windwayLength;
  }
  const zEdge = zPlug + wl;
  const zRampEnd = zEdge + rampLen;
  // The head slides over the body: round the socket it thickens to a collar with a solid
  // wall, blended in after the window so the window and edge keep their shape.
  const collarOD = glued ? 2 * joint.outerR : Math.max(headOD, jointSocketD + 2 * slideWall(spec));
  const collarRise = Math.abs(collarOD - headOD) / 2;
  const collarBlend = collarRise > 0.01 ? Math.max(6, 5 * collarRise) : 0;
  const zSocketFloor = zRampEnd + 3 + collarBlend;
  const socketDepth = glued ? spec.joint.length : spec.slide.length;
  const gap = glued ? 0 : spec.slide.nominal;
  const chimney = isNaf ? p.flueDepth + 0.3 * (Ro - R) : 0.5 * (Ro - R);
  const xFloor = zSocketFloor - zPlug;
  return {
    type: 'flute',
    zAcoustic0: zPlug,
    boreTop: [
      { x0: 0, x1: xFloor, d: spec.bore },
      ...(gap > 0.01 ? [{ x0: xFloor, x1: xFloor + gap, d: jointSocketD }] : []),
    ],
    xBody: xFloor + gap,
    window: { x: wl / 2, width: ww, length: wl, height: chimney, factor: spec.cal.windowFactor },
    zPlug,
    zEdge,
    zRampEnd,
    zSocketFloor,
    socketDepth,
    headLength: zSocketFloor + socketDepth,
    headOD,
    collarOD,
    collarBlend,
    windowWidth: ww,
    windowLength: wl,
    rampLen,
    zBodyTop: zSocketFloor + gap,
    zBoreBody: zSocketFloor + gap,
    bodyOD,
    minHoleZ: zSocketFloor + socketDepth + 12,
    minCutZ: zSocketFloor + socketDepth + joint.blend + 8,
    jointStyle: 'socketDown',
    jointSocketD: glued ? 2 * joint.socketR : jointSocketD, // inside of the head's socket
    glued,
    joint,
    ...extra,
  };
}

// --------------------------------------------------------- acoustic model

function holeExtraFor(spec, i) {
  const per = spec.cal.holeExtras;
  return (spec.cal.holeExtra || 0) + (per && per[i] != null ? per[i] : 0);
}

/**
 * Acoustic height of a finger hole. The chamfer flares the outer end of the hole, which
 * makes it act slightly shorter: a 45 degree cone of depth c on a hole of radius b has the
 * inertance of a straight hole of length b*c/(b+c).
 */
export function chimneyHeight(spec, head, d) {
  const c = spec.holeChamfer || 0;
  if (c <= 0) return spec.wall;
  const b = d / 2;
  const Rb = head.bodyOD / 2;
  // On a round tube the chamfer runs deeper along the tube than across it.
  const sag = Rb - Math.sqrt(Math.max(0, Rb * Rb - (b + c) * (b + c)));
  const depth = Math.min(spec.wall * 0.8, c + sag / 2);
  return spec.wall - (depth * depth) / (b + depth);
}

/** Acoustic model for given foot position and hole list (z coordinates, bottom hole first). */
export function buildModel(spec, head, zFoot, holes) {
  const x = (z) => z - head.zAcoustic0;
  const L = x(zFoot);
  return {
    type: head.type,
    tempC: spec.tempC,
    length: L,
    bore: [...head.boreTop, { x0: head.xBody, x1: Math.max(L, head.xBody + 1), d: spec.bore }],
    outerD: head.bodyOD,
    window: head.window,
    // dh: how much filing (undercutting) has shortened the hole's acoustic height
    holes: holes.map((h, i) => ({ x: x(h.z), d: h.d, height: Math.max(0.3, chimneyHeight(spec, head, h.d) - (h.dh || 0)), extra: holeExtraFor(spec, i) })),
  };
}

/** Fingering i: the i lowest holes are open (i = 0 is all closed). */
export const fingering = (n, i) => Array.from({ length: n }, (_, k) => k < i);

// Root of an increasing function with a bracket; Illinois regula falsi.
function findRoot(fn, lo, hi, tol = 2e-3) {
  let flo = fn(lo);
  let fhi = fn(hi);
  if (!(flo < 0 && fhi > 0)) return null;
  let side = 0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo * fhi - hi * flo) / (fhi - flo);
    const fm = fn(mid);
    if (Math.abs(fm) < 1e-9 || hi - lo < tol) return mid;
    if (fm < 0) {
      lo = mid;
      flo = fm;
      if (side === -1) fhi *= 0.5;
      side = -1;
    } else {
      hi = mid;
      fhi = fm;
      if (side === 1) flo *= 0.5;
      side = 1;
    }
  }
  return 0.5 * (lo + hi);
}

/**
 * Place the foot and every hole so that each fingering sounds its target.
 * @param diam hole diameters, bottom hole first
 * @returns {zFoot, z:[...], ok, problems:[]}
 */
export function solvePositions(spec, head, targets, diam, init = null) {
  const n = diam.length;
  const problems = [];
  let zFoot = init ? init.zFoot : head.zBodyTop + 600;
  let z = init ? [...init.z] : Array.from({ length: n }, () => null);
  const holesNow = () => z.map((zi, i) => (zi == null ? null : { z: zi, d: diam[i] })).filter(Boolean);
  const zMinHole = head.minHoleZ;

  for (let sweep = 0; sweep < 14; sweep++) {
    let moved = 0;
    // Foot: root note with every hole closed.
    {
      const placed = holesNow();
      const lowest = placed.length ? Math.max(...placed.map((h) => h.z)) : head.zBoreBody + 20;
      const fn = (zf) => residual(buildModel(spec, head, zf, placed), placed.map(() => false), targets[0].freq);
      // Upper bound: an ideal pipe is c/4f (reed) or c/2f (flute) long; stay below the next mode.
      const ideal = (air(spec.tempC).c * 1000) / ((head.type === 'reed' ? 4 : 2) * targets[0].freq);
      // A flute's residual changes sign at half that length too (a pole), so start beyond it.
      const lo = head.type === 'reed' ? lowest + 3 : Math.max(lowest + 3, head.zAcoustic0 + ideal * 0.5);
      const r = findRoot(fn, lo, head.zAcoustic0 + ideal * 1.2);
      if (r == null) {
        problems.push('The root note cannot be reached with this bore and head.');
        return { zFoot, z, ok: false, problems };
      }
      moved = Math.max(moved, Math.abs(r - zFoot));
      zFoot = r;
    }
    for (let i = 0; i < n; i++) {
      const hi = (i === 0 ? zFoot : z[i - 1] ?? zFoot) - 2;
      const fn = (zi) => {
        const holes = [];
        const open = [];
        for (let k = 0; k < n; k++) {
          const zk = k === i ? zi : z[k];
          if (zk == null) continue;
          holes.push({ z: zk, d: diam[k] });
          open.push(k <= i);
        }
        // keep calibration extras aligned with the real hole index
        const model = buildModel(spec, head, zFoot, holes);
        let j = 0;
        for (let k = 0; k < n; k++) {
          const zk = k === i ? zi : z[k];
          if (zk == null) continue;
          model.holes[j++].extra = holeExtraFor(spec, k);
        }
        return residual(model, open, targets[i + 1].freq);
      };
      const idealI = (air(spec.tempC).c * 1000) / (2 * targets[i + 1].freq);
      const lo = head.type === 'reed' ? head.zBoreBody + 1 : Math.max(head.zBoreBody + 1, head.zAcoustic0 + idealI * 0.5);
      const r = lo < hi ? findRoot(fn, lo, hi) : null;
      if (r == null) {
        if (sweep > 2) problems.push(`Hole ${i + 1} (${targets[i + 1].name}) cannot be placed with a ${diam[i]} mm hole.`);
        if (z[i] == null) z[i] = hi - 10;
        continue;
      }
      moved = Math.max(moved, Math.abs(r - (z[i] ?? 1e9)));
      z[i] = r;
    }
    if (moved < 0.004 && sweep > 0) break;
  }
  for (let i = 0; i < n; i++) {
    if (z[i] < zMinHole) problems.push(`Hole ${i + 1} (${targets[i + 1].name}) would sit inside the head joint; use fewer or lower notes, or a bigger hole.`);
  }
  return { zFoot, z, ok: problems.length === 0, problems: [...new Set(problems)] };
}

// -------------------------------------------------------------- ergonomics

/** Which hand and side each hole belongs to (bottom hole first). */
export function assignFingers(spec, n) {
  const thumb = spec.thumbHole && n >= 2;
  const front = n - (thumb ? 1 : 0);
  const lower = Math.max(0, Math.min(front, spec.lowerHand ?? Math.floor(front / 2)));
  return Array.from({ length: n }, (_, i) => {
    if (thumb && i === n - 1) return { hand: 'upper', side: 'back', finger: 'thumb' };
    return { hand: i < lower ? 'lower' : 'upper', side: 'front' };
  });
}

const ADJ_MAX = { 1: 0, 2: 58, 3: 38, 4: 31 }; // max distance between neighbouring holes of one hand
const HAND_MAX = { 1: 0, 2: 58, 3: 72, 4: 84 }; // max first-to-last distance within one hand

function ergonomics(spec, z, diam) {
  const n = z.length;
  const fingers = assignFingers(spec, n);
  const s = spec.handSize || 1;
  const issues = [];
  let cost = 0;
  const hands = { lower: [], upper: [] };
  fingers.forEach((f, i) => f.side === 'front' && hands[f.hand].push(i));
  for (const hand of ['lower', 'upper']) {
    const idx = hands[hand];
    const cnt = Math.min(4, idx.length);
    if (idx.length > 4) issues.push(`The ${hand} hand has ${idx.length} holes; four is the practical limit.`);
    for (let k = 1; k < idx.length; k++) {
      const gap = z[idx[k - 1]] - z[idx[k]];
      const max = (ADJ_MAX[cnt] || 31) * s;
      const min = 20;
      if (gap > max) cost += (gap - max) ** 2;
      if (gap > max + 2) issues.push(`Holes ${idx[k - 1] + 1} and ${idx[k] + 1} are ${gap.toFixed(0)} mm apart (comfortable up to ${max.toFixed(0)} mm for this hand).`);
      if (gap < min) cost += 4 * (min - gap) ** 2;
      if (gap < min - 3) issues.push(`Holes ${idx[k - 1] + 1} and ${idx[k] + 1} are only ${gap.toFixed(0)} mm apart: tight for two fingers.`);
    }
    if (idx.length > 1) {
      const span = z[idx[0]] - z[idx[idx.length - 1]];
      const max = (HAND_MAX[cnt] || 84) * s;
      if (span > max) cost += (span - max) ** 2;
    }
  }
  if (hands.lower.length && hands.upper.length) {
    const gap = z[hands.lower[hands.lower.length - 1]] - z[hands.upper[0]];
    const min = 22;
    if (gap < min) {
      cost += 4 * (min - gap) ** 2;
      issues.push(`The two hands are only ${gap.toFixed(0)} mm apart.`);
    }
  }
  const t = fingers.findIndex((f) => f.side === 'back');
  if (t >= 0 && hands.upper.length) {
    // With the thumb pointing up the back of the tube it reaches well above the top finger.
    const topFront = z[hands.upper[hands.upper.length - 1]];
    const above = topFront - z[t];
    const max = 70 * s;
    const min = -12 * s;
    if (above > max) cost += (above - max) ** 2;
    if (above > max + 3) {
      issues.push(`The thumb hole is ${above.toFixed(0)} mm above the top finger hole (comfortable up to ${max.toFixed(0)} mm).`);
    }
    if (above < min) cost += (min - above) ** 2;
  }
  return { cost, issues, fingers };
}

/**
 * Choose hole diameters (0.5 mm steps) that keep every note in tune while
 * making the holes comfortable to reach. Larger holes are preferred: they
 * speak more clearly.
 */
function optimiseDiameters(spec, head, targets) {
  const n = targets.length - 1;
  const fingers = assignFingers(spec, n);
  const dMax = (i) => Math.min(fingers[i].side === 'back' ? spec.holeMax + 0.5 : spec.holeMax, round(spec.bore * 0.8));
  const dMin = spec.holeMin;
  const pref = (i) => Math.min(dMax(i), Math.max(dMin, round(spec.bore * 0.5)));
  if (spec.holeDiameters && spec.holeDiameters.length === n) {
    const diam = spec.holeDiameters.map(Number);
    return { diam, sol: solvePositions(spec, head, targets, diam) };
  }
  let diam = Array.from({ length: n }, (_, i) => pref(i));
  let sol = solvePositions(spec, head, targets, diam);
  const score = (d, s) => {
    if (!s || s.z.some((v) => v == null)) return 1e9;
    let c = ergonomics(spec, s.z, d).cost;
    c += s.problems.length * 400;
    for (let i = 0; i < n; i++) {
      c += 2 * (pref(i) - d[i]) ** 2 * (d[i] < pref(i) ? 1 : 0.3);
      if (s.z[i] < head.minHoleZ) c += (head.minHoleZ - s.z[i]) ** 2;
    }
    return c;
  };
  let best = score(diam, sol);
  for (let iter = 0; iter < 30; iter++) {
    let improved = false;
    for (let i = 0; i < n; i++) {
      for (const step of [1, -1, 2, -2, 0.5, -0.5]) {
        const d = diam[i] + step;
        if (d < dMin - 1e-9 || d > dMax(i) + 1e-9) continue;
        const trial = [...diam];
        trial[i] = d;
        const s = solvePositions(spec, head, targets, trial, sol);
        const c = score(trial, s);
        if (c < best - 1e-6) {
          best = c;
          diam = trial;
          sol = s;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  // Final clean solve from scratch for reproducible numbers.
  sol = solvePositions(spec, head, targets, diam, sol);
  return { diam, sol };
}

// -------------------------------------------------------------- body parts

function splitBody(spec, head, zFoot, holes, warnings) {
  const jl = spec.joint.length;
  const bodyTop = head.zBodyTop;
  const bl = head.joint.blend; // swelling round the joint when the wall is thin
  const down = head.jointStyle === 'socketDown';
  const max = spec.maxSegment;

  // Stretch of tube a joint needs for itself (socket, tenon and the swelling on both sides).
  const zoneOf = (c) => (down ? [c - bl - 3, c + jl + bl + 3] : [c - jl - bl - 3, c + bl + 3]);
  const clash = (c) => {
    const [a, b] = zoneOf(c);
    return holes.some((h) => h.z + h.d / 2 + 2 > a && h.z - h.d / 2 - 2 < b);
  };
  // Every position (1 mm grid) where a joint fits between the holes.
  const feasible = [];
  for (let c = Math.ceil(head.minCutZ); c <= zFoot - jl - 12; c += 1) if (!clash(c)) feasible.push(c);

  // Printed length of a piece whose bore runs from a to b.
  const pieceLen = (a, b, first, last) => (down ? b - a + (last ? 0 : jl) : b - a + (first ? 0 : jl));

  // Fewest pieces: always cut as far down as the printer allows.
  const greedy = () => {
    const cuts = [];
    let top = bodyTop;
    for (let guard = 0; guard < 12; guard++) {
      const first = cuts.length === 0;
      if (pieceLen(top, zFoot, first, true) <= max + 1e-6) return cuts;
      const reach = feasible.filter((c) => c > top + 25 && pieceLen(top, c, first, false) <= max + 1e-6);
      const next = reach.length ? reach[reach.length - 1] : feasible.find((c) => c > top + 25);
      if (next == null) return cuts; // nowhere left to cut
      cuts.push(next);
      top = next;
    }
    return cuts;
  };
  let cuts = greedy();

  // Same number of pieces, but as equal in length as the holes allow.
  if (cuts.length) {
    const n = cuts.length + 1;
    const P = (zFoot - bodyTop + (n - 1) * jl) / n;
    const even = [];
    let top = bodyTop;
    let ok = true;
    for (let i = 1; i < n && ok; i++) {
      const ideal = down ? bodyTop + i * (P - jl) : bodyTop + P + (i - 1) * (P - jl);
      const first = i === 1;
      const options = feasible.filter((c) => c > top + 25 && pieceLen(top, c, first, false) <= max + 1e-6);
      if (!options.length) ok = false;
      else {
        const c = options.reduce((best, v) => (Math.abs(v - ideal) < Math.abs(best - ideal) ? v : best));
        even.push(c);
        top = c;
      }
    }
    if (ok && pieceLen(top, zFoot, false, true) <= max + 1e-6) cuts = even;
  }

  const bounds = [bodyTop, ...cuts, zFoot];
  const n = bounds.length - 1;
  const pieces = [];
  for (let i = 0; i < n; i++) {
    const boreTop = bounds[i];
    const boreBot = bounds[i + 1];
    const first = i === 0;
    const last = i === n - 1;
    let z0 = boreTop;
    let z1 = boreBot;
    // 'plain' = full tube into the head socket, 'tenon' = thin end glued into a socket.
    let topEnd = 'plain';
    let botEnd = last ? 'foot' : 'plain';
    if (down) {
      if (!first || head.glued) topEnd = 'tenon';
      if (!last) {
        z1 = boreBot + jl;
        botEnd = 'socket';
      }
    } else {
      if (!last) botEnd = 'tenon';
      if (first) topEnd = 'barrel';
      else {
        z0 = boreTop - jl;
        topEnd = 'socket';
      }
    }
    pieces.push({
      id: `body${i + 1}`,
      kind: 'body',
      label: n === 1 ? 'Body' : `Body ${i + 1} of ${n}`,
      z0,
      z1,
      boreTop,
      boreBot,
      topEnd,
      botEnd,
      length: z1 - z0,
      holes: holes.filter((h) => h.z > boreTop && h.z <= boreBot),
    });
  }
  const longest = Math.max(...pieces.map((p) => p.length));
  if (longest > max + 0.5) warnings.push(`The longest body piece is ${longest.toFixed(0)} mm: the finger holes leave no room for a joint that keeps every piece under ${max} mm.`);
  return pieces;
}

// ------------------------------------------------------------------ design

export function designInstrument(partialSpec) {
  const spec = completeSpec(partialSpec);
  const warnings = [];
  const head = layoutHead(spec);
  const targets = buildTargets(spec);
  const n = targets.length - 1;
  for (let i = 1; i < targets.length; i++) {
    if (targets[i].cents <= targets[i - 1].cents) warnings.push('Notes must rise from the root upwards.');
  }

  const { diam, sol } = optimiseDiameters(spec, head, targets);
  warnings.push(...sol.problems);
  const ergo = ergonomics(spec, sol.z, diam);
  warnings.push(...ergo.issues);

  // A glued head cannot be pulled out to flatten the root, so the foot is printed a little
  // long: the root starts flat and is raised by sanding the foot, never by a reprint.
  const zTuned = sol.zFoot;
  let zFoot = zTuned;
  if (head.glued && spec.rootFlat > 0) {
    const fFlat = targets[0].freq * Math.pow(2, -spec.rootFlat / 1200);
    const fn = (zf) => residual(buildModel(spec, head, zf, sol.z.map((z, i) => ({ z, d: diam[i] }))), fingering(n, 0), fFlat);
    const zf = bisect(fn, zTuned, zTuned + 0.5 * (zTuned - head.zAcoustic0), 1e-3);
    if (zf != null) zFoot = zf;
  }
  const footAllowance = zFoot - zTuned;

  const angles = spec.holeAngles || [];
  const holes = sol.z.map((z, i) => ({
    index: i + 1, // 1 = lowest hole
    z,
    fromFoot: zFoot - z,
    d: diam[i],
    dPrint: Math.max(2, diam[i] - spec.holeUndersize),
    angle: (ergo.fingers[i].side === 'back' ? 180 : 0) + (angles[i] || 0),
    ...ergo.fingers[i],
    opens: targets[i + 1].name,
  }));

  // The design notes are for the tuned instrument (foot sanded to length).
  const model = buildModel(spec, head, zTuned, holes);
  // Predicted pitch of every fingering, plus the overblown register.
  const notes = targets.map((t, i) => {
    const open = fingering(n, i);
    const f = playedFrequency(model, open, t.freq);
    // Every register this fingering can be overblown to (flutes: octave, twelfth, ...).
    const registers = f ? resonances(model, open, f * 0.97, f * 4.25).slice(0, 4) : [];
    const upper = registers[1] || null;
    return {
      ...t,
      fingering: open,
      predicted: f,
      error: f ? centsBetween(f, t.freq) : null,
      registers,
      overblown: upper,
      overblownInterval: upper && f ? centsBetween(upper, f) : null,
    };
  });
  // Same instrument as printed (undersized holes, long foot): how flat it starts.
  const printedModel = buildModel(spec, head, zFoot, holes.map((h) => ({ ...h, d: h.dPrint })));
  notes.forEach((t, i) => {
    const f = playedFrequency(printedModel, fingering(n, i), t.freq);
    t.asPrinted = f ? centsBetween(f, t.freq) : null;
  });

  const parts = [];
  if (head.type === 'flute' && spec.includeHead) {
    parts.push({ id: 'head', kind: spec.head === 'naf' ? 'naf-head' : 'fipple-head', label: { naf: 'Head with slow air chamber', whistle: 'Whistle head' }[spec.head] || 'Fipple head', z0: 0, z1: head.headLength, length: head.headLength });
    if (spec.head === 'naf') parts.push({ id: 'block', kind: 'naf-block', label: 'Block (bird)', length: head.exitLength + spec.naf.flueLength + 8 });
  }
  parts.push(...splitBody(spec, head, zFoot, holes, warnings));

  if (spec.wall < 2.5) warnings.push('Walls under 2.5 mm are fragile and leak easily when printed.');
  if (head.type === 'flute' && spec.head !== 'naf') {
    const over = head.headOD / 2 - (spec.bore / 2 + ductParams(spec).windwayHeightOut);
    if (over < 1.6) warnings.push(`Only ${over.toFixed(1)} mm of material over the windway: use a thicker wall, or a head wider than the body.`);
  }
  const decor = decorLayout({ spec, head, holes, parts, footAllowance });
  warnings.push(...decor.warnings);
  const ratio = (sol.zFoot - head.zAcoustic0) / spec.bore;
  if (ratio > 45) warnings.push('Very long for this bore: the low notes will be weak. Try a wider bore.');
  if (ratio < 12) warnings.push('Very short for this bore: the upper notes may be unstable. Try a narrower bore.');

  return {
    spec,
    head,
    targets,
    holes,
    notes,
    zFoot, // as printed
    zTuned, // once the root is in tune (shorter than printed by footAllowance)
    footAllowance,
    totalLength: zFoot,
    soundingLength: zTuned - head.zAcoustic0,
    parts,
    decor: decor.items,
    warnings: [...new Set(warnings)],
  };
}

// ------------------------------------------------------------- fine tuning

const fmtCents = (c) => (Math.abs(c) < 0.5 ? 'in tune' : `${Math.abs(c).toFixed(0)} cents ${c > 0 ? 'sharp' : 'flat'}`);
const signedCents = (c) => `${c >= 0.5 ? '+' : c <= -0.5 ? '−' : '±'}${Math.abs(Math.round(c))}`;

/** Which harmonic the second register of a fingering sits on: octave for flutes, twelfth for a reed. */
export const upperMultiple = (spec) => (spec.head === 'clarinet' ? 3 : 2);

/** The resonance of a fingering closest to `near`, searched in a narrow window (fast). */
function resonanceNear(model, open, near, w = 1.12) {
  const list = resonances(model, open, near / w, near * w);
  if (!list.length) return playedFrequency(model, open, near);
  return list.reduce((best, f) => (Math.abs(Math.log(f / near)) < Math.abs(Math.log(best / near)) ? f : best));
}

/**
 * Turn tuner readings of a printed instrument into concrete corrections.
 *
 * @param design the design that was printed
 * @param measured cents of each note in the low register (root first), against the design; null = not measured
 * @param options {
 *   upper: cents of each note blown harder (second register), against the pure octave (flutes)
 *          or twelfth (clarinet) of the design note; null = not measured
 *   slide: the slide gap (flutes) or mouthpiece pull-out (clarinet) during the readings
 *   filed: per hole, the filing already done: [[{ op, mm }]] (see filing.js)
 *   holeDiameters: actual hole sizes before filing (bottom first)
 * }
 * @returns { actions, calibration, correctedSpec, slideTarget, slideNow }
 *   every action: { note, kind: ok | slide | trim | reprint | file | fill | info, text,
 *                   ops?, now?: { low, high }, after?: { low, high }, shape? }
 */
export function analyseTuning(design, measured, options = {}) {
  const spec = completeSpec(design.spec);
  const n = design.holes.length;
  const isReed = spec.head === 'clarinet';
  const mult = upperMultiple(spec);
  const upper = options.upper || [];
  const filed = Array.from({ length: n }, (_, i) => options.filed?.[i] || []);
  const printed = design.holes.map((h, i) => ({ z: h.z, d: options.holeDiameters?.[i] ?? h.dPrint }));
  const asBuilt = printed.map((h, i) => holeAfter(h, filed[i], spec.wall));
  const val = (v) => (v == null || Number.isNaN(v) ? null : v);
  const fMeas = design.targets.map((t, i) => (val(measured[i]) == null ? null : t.freq * Math.pow(2, measured[i] / 1200)));
  const fUp = design.targets.map((t, i) => (val(upper[i]) == null ? null : mult * t.freq * Math.pow(2, upper[i] / 1200)));
  const actions = [];
  const cal = { ...spec.cal, holeExtras: Array.from({ length: n }, (_, i) => spec.cal.holeExtras?.[i] ?? 0) };
  const withCal = (c) => ({ ...spec, cal: c });

  // The instrument with the slide (or mouthpiece) at g: moving the slide shifts the whole body.
  const fixed = headGlued(spec); // glued head: nothing slides, the root is set by the foot
  const nominal = isReed ? spec.clarinet.pullOut : fixed ? 0 : spec.slide.nominal;
  const gMeas = fixed ? 0 : options.slide ?? nominal;
  const at = (s0, g, holes) => {
    const s = isReed ? { ...s0, clarinet: { ...s0.clarinet, pullOut: g } } : { ...s0, slide: { ...s0.slide, nominal: g } };
    const dz = isReed ? 0 : g - nominal;
    return buildModel(s, layoutHead(s), design.zFoot + dz, holes.map((x) => ({ ...x, z: x.z + dz })));
  };

  // 1. Head: explain the root note with the window factor / mouthpiece length.
  if (fMeas[0] != null) {
    const fn = (v) => residual(at(withCal(isReed ? { ...cal, mouthpieceLength: v } : { ...cal, windowFactor: v }), gMeas, asBuilt), fingering(n, 0), fMeas[0]);
    const r = isReed ? bisect(fn, 20, 200, 1e-3) : bisect(fn, 0.2, 4, 1e-4);
    if (r != null) {
      if (isReed) cal.mouthpieceLength = Math.round(r * 10) / 10;
      else cal.windowFactor = Math.round(r * 1000) / 1000;
    }
  }

  // 2. Holes, from the bottom up: each note pins down the acoustic height of its own hole.
  for (let i = 1; i <= n; i++) {
    if (fMeas[i] == null) continue;
    const fn = (e) => residual(at(withCal({ ...cal, holeExtras: cal.holeExtras.map((v, k) => (k === i - 1 ? e : v)) }), gMeas, asBuilt), fingering(n, i), fMeas[i]);
    const r = bisect(fn, -spec.wall * 0.9, 40, 1e-3);
    if (r != null) cal.holeExtras[i - 1] = Math.round(r * 100) / 100;
  }
  const sFit = withCal(cal);

  const low = (model, i) => resonanceNear(model, fingering(n, i), design.targets[i].freq * 1.0, 1.25);
  const high = (model, i, f1) => (f1 ? resonanceNear(model, fingering(n, i), f1 * mult) : null);
  // The model's upper register is only as good as the head model; the readings correct it.
  const bias = design.targets.map((t, i) => {
    if (fUp[i] == null) return 0;
    const m = at(sFit, gMeas, asBuilt);
    const f1 = low(m, i);
    const f2 = high(m, i, f1);
    return f2 ? centsBetween(fUp[i], f2) : 0;
  });

  // 3. Root: slide (flutes) / mouthpiece pull (clarinet), else the foot.
  const slideMax = isReed ? 8 : fixed ? 0 : spec.slide.length - 12;
  const what = isReed ? 'mouthpiece' : 'head';
  const rootName = design.targets[0].name;
  let slideTarget = gMeas;
  if (fMeas[0] != null) {
    const fn = (g) => residual(at(sFit, g, asBuilt), fingering(n, 0), design.targets[0].freq);
    const r = bisect(fn, -40, 80, 1e-3);
    const c0 = measured[0];
    if (r == null || Math.abs(c0) < 3) {
      actions.push({ note: 0, kind: 'ok', text: `Root ${rootName}: in tune (${signedCents(c0)} cents).`, now: { low: c0 } });
    } else if (fixed && r > 0) {
      actions.push({ note: 0, kind: 'reprint', text: `Root ${rootName} is ${fmtCents(c0)}: sharp, and a glued head cannot be pulled out. Reprint the foot piece with the corrected design (it makes the tube longer).`, now: { low: c0 } });
    } else if (r >= 0 && r <= slideMax) {
      slideTarget = Math.round(r * 2) / 2;
      const move = slideTarget - gMeas;
      actions.push({
        note: 0,
        kind: 'slide',
        text: `Root ${rootName} is ${fmtCents(c0)}: ${move > 0 ? 'pull the ' + what + ' out' : 'push the ' + what + ' in'} by ${Math.abs(move).toFixed(1)} mm (${isReed ? 'pulled out' : 'gap'} ${slideTarget.toFixed(1)} mm).`,
        now: { low: c0 },
        slide: slideTarget,
      });
    } else if (r > slideMax) {
      slideTarget = slideMax;
      actions.push({ note: 0, kind: 'reprint', text: `Root ${rootName} is ${fmtCents(c0)}: too sharp for the slide alone. Pull it out fully (${slideMax} mm) and reprint the foot piece with the corrected design.`, now: { low: c0 }, slide: slideMax });
    } else {
      slideTarget = 0;
      const fnFoot = (zf) => {
        const s = isReed ? { ...sFit, clarinet: { ...sFit.clarinet, pullOut: 0 } } : { ...sFit, slide: { ...sFit.slide, nominal: 0 } };
        const dz = isReed ? 0 : -nominal;
        return residual(buildModel(s, layoutHead(s), zf + dz, asBuilt.map((x) => ({ ...x, z: x.z + dz }))), fingering(n, 0), design.targets[0].freq);
      };
      const lowest = Math.max(...asBuilt.map((h) => h.z), layoutHead(sFit).zBoreBody + 20);
      const zf = bisect(fnFoot, lowest + 3, design.zFoot + 1, 1e-3);
      const cut = zf != null ? design.zFoot - zf : null;
      if (fixed) actions.push({ note: 0, kind: 'trim', text: `Root ${rootName} is ${fmtCents(c0)}: ` + (cut ? `shorten the foot by ${cut.toFixed(1)} mm (sand a little at a time).` : 'flat, but the foot cannot be shortened enough: reprint with the corrected design.'), now: { low: c0 } });
      else actions.push({ note: 0, kind: 'trim', text: `Root ${rootName} is ${fmtCents(c0)}: push the ${what} fully in` + (cut ? ` and shorten the foot by ${cut.toFixed(1)} mm (sand a little at a time).` : '.'), now: { low: c0 }, slide: 0 });
    }
  }
  if (fUp[0] != null) {
    const m = at(sFit, slideTarget, asBuilt);
    const f1 = low(m, 0);
    const f2 = high(m, 0, f1);
    const e2 = f2 ? centsBetween(f2, mult * design.targets[0].freq) + bias[0] : null;
    if (e2 != null && Math.abs(e2) >= 6) {
      actions.push({
        note: 0,
        kind: 'info',
        text: `Root blown harder: ${fmtCents(e2)} against the ${mult === 2 ? 'octave' : 'twelfth'} once the root is set. No finger hole changes this note; the bore and the ${isReed ? 'mouthpiece' : 'head'} set it, and so does how hard you blow.`,
        now: { high: upper[0] },
        after: { high: e2 },
      });
    }
  }

  // 4. Holes with the slide where it will end up, from the bottom up.
  const work = asBuilt.map((h) => ({ ...h }));
  const workOps = filed.map((o) => o.map((x) => ({ ...x })));
  const errors = (holes, i) => {
    const m = at(sFit, slideTarget, holes);
    const f1 = low(m, i);
    if (!f1) return null;
    const e = { low: centsBetween(f1, design.targets[i].freq) };
    if (fUp[i] != null) {
      const f2 = high(m, i, f1);
      e.high = f2 ? centsBetween(f2, mult * design.targets[i].freq) + bias[i] : null;
    }
    return e;
  };
  const maxLong = spec.holeMax + 2.5; // a slot longer than this is hard to cover
  // Every reading as it will be once the slide is moved, before any filing.
  const afterSlide = { low: design.targets.map(() => null), high: design.targets.map(() => null) };
  design.targets.forEach((t, i) => {
    if (fMeas[i] == null && fUp[i] == null) return;
    const e = errors(asBuilt, i);
    if (!e) return;
    if (fMeas[i] != null) afterSlide.low[i] = e.low;
    if (fUp[i] != null && e.high != null) afterSlide.high[i] = e.high;
  });
  for (let i = 1; i <= n; i++) {
    const t = design.targets[i];
    const name = t.name.replace(/ .*/, '');
    if (fMeas[i] == null && fUp[i] == null) continue;
    const k = i - 1;
    const tryOps = (ops) => {
      const all = addOps(workOps[k], ops);
      const holes = work.map((h, j) => (j === k ? holeAfter(printed[k], all, spec.wall) : h));
      return { all, holes, e: errors(holes, i) };
    };
    const now = errors(work, i);
    if (!now) continue;
    const useLow = fMeas[i] != null;
    const useHigh = fUp[i] != null && now.high != null;
    const lowOk = !useLow || Math.abs(now.low) < 3;
    const highOk = !useHigh || Math.abs(now.high) < 6;
    const nowShown = { low: useLow ? now.low : null, high: useHigh ? now.high : null };
    if (lowOk && highOk) {
      actions.push({ note: i, kind: 'ok', text: `Hole ${i} (${name}): in tune once the root is set.`, now: nowShown, after: nowShown });
      continue;
    }
    // Sensitivity of each technique, per millimetre (filing one side does what reaming does, with more control).
    const step = 0.5;
    const sens = {};
    for (const op of ['top', 'bottom', 'utop', 'ubottom', 'fill']) {
      const r = tryOps([{ op, mm: step }]);
      if (r.e) sens[op] = { low: (r.e.low - now.low) / step, high: useHigh && r.e.high != null && now.high != null ? (r.e.high - now.high) / step : 0 };
    }
    // How far each technique can go on this hole.
    const cur = holeAfter(printed[k], workOps[k], spec.wall);
    const room = Math.max(0, maxLong - cur.length);
    const done = (op) => workOps[k].filter((o) => o.op === op).reduce((s, o) => s + o.mm, 0);
    const limit = { top: room, bottom: room, utop: Math.max(0, 2.5 - done('utop')), ubottom: Math.max(0, 2.5 - done('ubottom')), fill: Math.max(0, Math.min(2, printed[k].d * 0.25) - done('fill')) };
    const fits = (plan) => plan.every((o) => o.mm >= 0 && o.mm <= limit[o.op] + 1e-9) && plan.filter((o) => o.op === 'top' || o.op === 'bottom').reduce((s, o) => s + o.mm, 0) <= room + 1e-9;
    const predict = (plan) => {
      const p = { low: now.low, high: now.high };
      for (const o of plan) {
        p.low += sens[o.op].low * o.mm;
        if (useHigh) p.high += sens[o.op].high * o.mm;
      }
      return p;
    };
    // The low note is put right exactly; the high note as well as the hole allows. Less work wins ties.
    const cost = (plan) => {
      const p = predict(plan);
      return (useLow ? 25 * p.low * p.low : 0) + (useHigh ? p.high * p.high : 0) + plan.reduce((s, o) => s + o.mm * o.mm, 0);
    };
    const ops = Object.keys(sens);
    const key = useLow ? 'low' : 'high';
    const bestOf = { single: null, pair: null };
    const consider = (plan, kind) => {
      plan = plan.filter((o) => o.mm > 0.02);
      if (!plan.length || !fits(plan)) return;
      const c = cost(plan);
      if (!bestOf[kind] || c < bestOf[kind].c - 1e-9) bestOf[kind] = { c, plan };
    };
    for (const a of ops) {
      if (Math.abs(sens[a][key]) > 1e-6) consider([{ op: a, mm: -now[key] / sens[a][key] }], 'single');
      if (!useLow || !useHigh) continue;
      for (const b of ops) {
        if (b <= a || ((a === 'fill' || b === 'fill') && [a, b].some((o) => o === 'top' || o === 'utop'))) continue;
        if (Math.abs(sens[b].low) < 1e-6) continue;
        // Walk along the line where the low note is exactly right.
        for (let s = 0; s <= 40; s++) {
          const xa = (limit[a] * s) / 40;
          const xb = (-now.low - sens[a].low * xa) / sens[b].low;
          consider(
            [
              { op: a, mm: xa },
              { op: b, mm: xb },
            ],
            'pair',
          );
        }
      }
    }
    // Check each plan on the full model, adjusting the technique that moves the note most.
    const realise = (start) => {
      const plan = start.map((o) => ({ ...o }));
      const main = plan.reduce((a, o) => (Math.abs(sens[o.op][key]) > Math.abs(sens[a.op][key]) ? o : a), plan[0]);
      for (let it = 0; it < 4; it++) {
        const r = tryOps(plan);
        if (!r.e || Math.abs(r.e[key]) < 0.5) break;
        main.mm = Math.max(0, Math.min(limit[main.op], main.mm - r.e[key] / sens[main.op][key]));
      }
      const p = plan.map((o) => ({ ...o, mm: Math.round(o.mm * 10) / 10 })).filter((o) => o.mm >= 0.1);
      const r = tryOps(p);
      if (!p.length || !r.e || (useLow && Math.abs(r.e.low) > 2.5) || holeAfter(printed[k], r.all, spec.wall).length > maxLong + 0.3) return null;
      const c = (useLow ? 25 * r.e.low * r.e.low : 0) + (useHigh ? r.e.high * r.e.high : 0) + p.reduce((s, o) => s + o.mm * o.mm, 0);
      return { plan: p, res: r, c };
    };
    const tried = [bestOf.single, bestOf.pair].filter(Boolean).map((b) => realise(b.plan)).filter(Boolean);
    const best = tried.reduce((a, b) => (!a || b.c < a.c ? b : a), null);
    const now2 = [useLow ? `low ${signedCents(now.low)}` : null, useHigh ? `high ${signedCents(now.high)}` : null].filter(Boolean).join(', ');
    if (!best) {
      if (lowOk) {
        actions.push({ note: i, kind: 'ok', text: `Hole ${i} (${name}): low note in tune once the root is set; the high note (${signedCents(now.high)} cents) is as close as filing this hole gets it.`, now: nowShown, after: nowShown });
        continue;
      }
      actions.push({ note: i, kind: 'reprint', text: `Hole ${i} (${name}) will be ${now2} cents once the root is set: more than filing this hole can fix. Reprint this piece with the corrected design.`, now: nowShown });
      continue;
    }
    const { plan, res } = best;
    // Not worth the work when the low note is already right and the high one hardly improves.
    if (lowOk && (!useHigh || Math.abs(now.high) - Math.abs(res.e.high) < 3)) {
      actions.push({ note: i, kind: 'ok', text: `Hole ${i} (${name}): low note in tune once the root is set; the high note (${signedCents(now.high)} cents) is as close as filing this hole gets it.`, now: nowShown, after: nowShown });
      continue;
    }
    const after = { low: useLow ? res.e.low : null, high: useHigh ? res.e.high : null };
    const how = plan.map((o) => `${TECHNIQUES[o.op].label.toLowerCase()} ${o.mm.toFixed(1)} mm`).join(' and ');
    const aft = [useLow ? `low ${signedCents(after.low)}` : null, useHigh ? `high ${signedCents(after.high)}` : null].filter(Boolean).join(', ');
    actions.push({
      note: i,
      hole: i,
      kind: plan.some((o) => o.op === 'fill') ? 'fill' : 'file',
      text: `Hole ${i} (${name}): ${now2} cents. ${how[0].toUpperCase() + how.slice(1)} → ${aft} cents.`,
      ops: plan,
      now: nowShown,
      after,
      shape: shapeText(printed[k], res.all),
    });
    workOps[k] = res.all;
    work[k] = holeAfter(printed[k], res.all, spec.wall);
  }
  if (actions.length === 0) actions.push({ note: -1, kind: 'ok', text: 'Nothing to change.' });

  // 5. Corrected spec for a reprint: keep what was learned about the head and the holes.
  const extras = cal.holeExtras.filter((v, i) => fMeas[i + 1] != null);
  const mean = extras.length ? extras.reduce((a, b) => a + b, 0) / extras.length : 0;
  const correctedSpec = {
    ...spec,
    holeDiameters: null,
    cal: { ...cal, holeExtra: Math.round(((spec.cal.holeExtra || 0) + mean) * 100) / 100, holeExtras: null },
  };
  return { actions, calibration: cal, correctedSpec, slideTarget, slideNow: gMeas, afterSlide };
}

/**
 * What each filing technique does to each note, per half millimetre, on the design as
 * printed: [{ hole, name, d, techniques: { top: { low, high }, ... } }] in cents.
 */
export function filingChart(design, step = 0.5) {
  const spec = completeSpec(design.spec);
  const n = design.holes.length;
  const head = layoutHead(spec);
  const mult = upperMultiple(spec);
  const printed = design.holes.map((h) => ({ z: h.z, d: h.dPrint }));
  return design.holes.map((h, k) => {
    const i = k + 1;
    const regs = (holes) => {
      const m = buildModel(spec, head, design.zFoot, holes);
      const f1 = resonanceNear(m, fingering(n, i), design.targets[i].freq, 1.25);
      return [f1, f1 ? resonanceNear(m, fingering(n, i), f1 * mult) : null];
    };
    const [b1, b2] = regs(printed);
    const techniques = {};
    for (const op of ['top', 'bottom', 'utop', 'ubottom', 'fill']) {
      const [f1, f2] = regs(printed.map((p, j) => (j === k ? holeAfter(p, [{ op, mm: step }], spec.wall) : p)));
      techniques[op] = { low: f1 && b1 ? centsBetween(f1, b1) : null, high: f2 && b2 ? centsBetween(f2, b2) : null };
    }
    return { hole: i, name: design.targets[i].name.replace(/ .*/, ''), d: h.dPrint, techniques };
  });
}

/**
 * Calibrate the head with a plain tube (no holes): the simplest first test print.
 * @param tubeLength length of bore below the head / below the rim of the mouthpiece socket (mm)
 * @param tail optional wider section hanging below the bore, e.g. the empty joint socket
 *             of a first body piece: { length, d }
 * @returns the window factor (flutes) or mouthpiece equivalent length (clarinet)
 */
export function calibrateFromPlainTube(partialSpec, tubeLength, measuredHz, tail = null) {
  const spec = completeSpec(partialSpec);
  const isReed = spec.head === 'clarinet';
  if (!(tubeLength > 20) || !(measuredHz > 20)) return null;
  const fn = (v) => {
    const s = { ...spec, cal: isReed ? { ...spec.cal, mouthpieceLength: v } : { ...spec.cal, windowFactor: v } };
    const head = layoutHead(s);
    const model = buildModel(s, head, head.zBodyTop + tubeLength, []);
    if (tail && tail.length > 0) {
      model.bore.push({ x0: model.length, x1: model.length + tail.length, d: tail.d });
      model.length += tail.length;
      model.outerD = 2 * head.joint.outerR;
    }
    return residual(model, [], measuredHz);
  };
  const r = isReed ? bisect(fn, 20, 200, 1e-3) : bisect(fn, 0.2, 4, 1e-4);
  return r == null ? null : Math.round(r * 1000) / 1000;
}

/**
 * The first body piece doubles as a test tube for the head.
 * @returns { bore, tail, expectedHz } — what to enter in calibrateFromPlainTube and the pitch the model expects
 */
export function headTest(design) {
  const { spec, head } = design;
  const first = design.parts.find((p) => p.kind === 'body');
  const bore = first.boreBot - head.zBodyTop;
  const tail = first.botEnd === 'socket' ? { length: first.z1 - first.boreBot, d: 2 * head.joint.socketR } : null;
  const model = buildModel(spec, head, head.zBodyTop + bore, []);
  if (tail) {
    model.bore.push({ x0: model.length, x1: model.length + tail.length, d: tail.d });
    model.length += tail.length;
    model.outerD = 2 * head.joint.outerR;
  }
  const ideal = air(spec.tempC).c * 1000 / ((head.type === 'reed' ? 4 : 2) * model.length);
  const list = resonances(model, [], ideal * 0.55, ideal * 1.4);
  return { label: first.label, bore, tail, expectedHz: list[0] ?? null };
}

// ------------------------------------------------------------ bore advice

// How slender the instrument is: ideal pipe length for the lowest note divided by the bore.
// Boundaries between "too narrow | narrow | balanced | wide | too wide", from real instruments:
// low D whistle 27, soprano whistle 23, D kaval 33-40, Native American flutes 15-22,
// B-flat clarinet 39, chalumeaux 25-35.
const BORE_ZONES = {
  fipple: [40, 30, 20, 14],
  whistle: [36, 28, 19, 14],
  naf: [32, 24, 15, 11],
  clarinet: [52, 44, 22, 16],
};

const BORE_TEXT = {
  flute: {
    tooNarrow: ['Too narrow', 'The lowest notes will be weak or refuse to sound; the flute jumps straight to its harmonics.'],
    narrow: ['Narrow', 'Bright and focused. The low register is soft, the upper registers speak easily and need little air. This is how a kaval is built: it is played mostly blown up into its harmonics.'],
    balanced: ['Balanced', 'Full low register and an easy octave above it. The safe choice for a flute played with simple fingerings.'],
    wide: ['Wide', 'Dark, loud and breathy with a strong lowest note. Takes more air, and the upper register is stiff and tends to be flat.'],
    tooWide: ['Too wide', 'Only the lowest notes work, the higher ones turn unstable or airy, and it takes a lot of breath.'],
    smaller: 'Smaller: brighter and quieter, less air, upper notes easier, low notes weaker; a slimmer tube with slightly smaller finger holes.',
    larger: 'Larger: darker and louder, stronger low notes, more air, upper notes harder; a fatter tube with larger finger holes.',
  },
  reed: {
    tooNarrow: ['Too narrow', 'Stuffy and resistant; the reed struggles to drive a tube this thin, and the low notes are muffled.'],
    narrow: ['Narrow', 'Soft, covered, slightly nasal tone with more blowing resistance. Fine for a quiet, intimate instrument.'],
    balanced: ['Balanced', 'Warm and stable over the whole scale. Close to how clarinets and chalumeaux are built.'],
    wide: ['Wide', 'Loud and open, a little rough, takes more air; the top notes of the scale are less stable.'],
    tooWide: ['Too wide', 'The reed can hardly control a tube this fat for its length: unstable pitch and squeaks.'],
    smaller: 'Smaller: softer and more covered, more resistance, slimmer tube with smaller finger holes.',
    larger: 'Larger: louder and more open, more air, fatter tube with larger finger holes.',
  },
};

/**
 * Guidance for choosing the bore of the current instrument.
 * @returns {
 *   min, max, step            slider range in mm
 *   limits: [a, b, c, d]      bores where the zones change (narrow side first)
 *   suggested: [lo, hi]       recommended range in mm, pick: one good value
 *   ratio                     slenderness (ideal length / bore)
 *   zone, title, text         verdict for the current bore
 *   smaller, larger, notes[]  what changing it does
 * }
 */
export function boreAdvice(partialSpec) {
  const spec = completeSpec(partialSpec);
  const reed = spec.head === 'clarinet';
  const f0 = buildTargets(spec)[0].freq;
  const ideal = (air(spec.tempC).c * 1000) / ((reed ? 4 : 2) * f0);
  const [r1, r2, r3, r4] = BORE_ZONES[spec.head];
  const limits = [ideal / r1, ideal / r2, ideal / r3, ideal / r4];
  const half = (v) => Math.round(v * 2) / 2;
  // A kaval is deliberately narrow so that it can be played in its upper registers.
  const kaval = spec.head === 'fipple' && (spec.scale === 'kaval' || spec.scale === 'gypsy');
  let suggested = kaval ? [limits[0], limits[1]] : [limits[1], limits[2]];
  const notes = [];
  if (reed) {
    // A step between mouthpiece and body disturbs the tuning: stay near the mouthpiece bore.
    const mp = spec.clarinet.mouthpieceBore;
    const lo = Math.max(suggested[0], mp - 1.5);
    const hi = Math.min(suggested[1], mp + 2);
    if (lo <= hi) suggested = [lo, hi];
    notes.push(`Your mouthpiece has a ${mp} mm bore: staying within a millimetre or two of it keeps the joint smooth.`);
    if (Math.abs(spec.bore - mp) > 2.5) notes.push(`This is ${Math.abs(spec.bore - mp).toFixed(1)} mm ${spec.bore > mp ? 'wider' : 'narrower'} than the mouthpiece, so there is a step inside the barrel.`);
  }
  if (spec.head === 'fipple' && !spec.includeHead) notes.push('Body only: the bore has to match the head you already have (18 mm for the printed Caval head).');
  if (kaval) notes.push('For this scale the narrow zone is the one to aim for: the upper notes of a kaval are harmonics.');
  suggested = [half(suggested[0]), half(suggested[1])];
  if (suggested[1] < suggested[0]) suggested[1] = suggested[0];
  // One concrete value to try: towards the slim side of the range, which keeps the holes within reach.
  let pick = reed ? Math.min(suggested[1], Math.max(suggested[0], spec.clarinet.mouthpieceBore)) : suggested[0] + (kaval ? 0.5 : 0.3) * (suggested[1] - suggested[0]);
  pick = half(pick);
  const ratio = ideal / spec.bore;
  const zone = ratio > r1 ? 'tooNarrow' : ratio > r2 ? 'narrow' : ratio > r3 ? 'balanced' : ratio > r4 ? 'wide' : 'tooWide';
  const t = BORE_TEXT[reed ? 'reed' : 'flute'];
  const min = reed ? 11 : Math.max(8, Math.floor(limits[0] - 2));
  const max = reed ? 22 : Math.min(40, Math.ceil(limits[3] + 3));
  return {
    min: Math.min(min, spec.bore),
    max: Math.max(max, spec.bore),
    step: 0.5,
    limits,
    suggested,
    pick,
    ratio,
    zone,
    title: t[zone][0],
    text: t[zone][1],
    smaller: t.smaller,
    larger: t.larger,
    notes,
    outerDiameter: spec.bore + 2 * spec.wall,
  };
}

// ------------------------------------------------------------ wall advice

const WALL_TEXT = {
  tooThin: ['Too thin to print', 'Under 2.5 mm a printed tube is fragile and rarely airtight, and a leaking wall spoils every note.'],
  thin: ['Thin', 'Bright, open and quick to respond; a light instrument. The finger holes are shallow, so they seal less forgivingly, and the print has to be airtight.'],
  balanced: ['Balanced', 'Clear tone with holes deep enough to seal comfortably under the fingers. There is little reason to leave this zone.'],
  thick: ['Thick', 'Mellow and slightly veiled. Notes bend more easily, the highest notes come out a little flat, and the flute is heavier and sturdier.'],
  tooThick: ['Too thick', 'The finger holes turn into deep tunnels: muffled tone, weak upper notes and a heavy tube.'],
};

/**
 * Guidance for the wall thickness. The wall material itself hardly changes the sound; what
 * matters is that the wall is the depth of every finger hole. Deep holes behave like smaller
 * ones and filter out the high partials, so the zones are set by wall / hole diameter:
 * metal whistles ~0.15 (bright), wooden flutes ~0.5, recorders and Native American flutes
 * 0.7-1 (mellow).
 * @param holeDiameters diameters of the current design, if known
 */
export function wallAdvice(partialSpec, holeDiameters = null) {
  const spec = completeSpec(partialSpec);
  const d = holeDiameters?.length ? holeDiameters.reduce((a, b) => a + b, 0) / holeDiameters.length : Math.min(spec.holeMax, Math.max(spec.holeMin, spec.bore * 0.5));
  const half = (v) => Math.round(v * 2) / 2;
  // Whole half-millimetres, so the zones and the suggestion agree with the slider steps.
  const limits = [2.5, half(Math.max(3, 0.4 * d)), half(Math.max(4, 0.7 * d)), half(Math.max(5.5, 0.95 * d))];
  const suggested = [limits[1], half(Math.max(limits[1], 0.6 * d))];
  const w = spec.wall;
  const zone = w < limits[0] ? 'tooThin' : w < limits[1] ? 'thin' : w <= limits[2] ? 'balanced' : w <= limits[3] ? 'thick' : 'tooThick';
  return {
    min: Math.min(2, w),
    max: Math.max(8, w),
    step: 0.5,
    limits,
    suggested,
    pick: suggested[0] + (suggested[1] > suggested[0] ? 0.5 : 0),
    zone,
    title: WALL_TEXT[zone][0],
    text: WALL_TEXT[zone][1],
    holeDepthRatio: w / d,
    meanHole: d,
    outerDiameter: spec.bore + 2 * w,
    smaller: 'Thinner: brighter and more open, lighter, quicker response; shallower holes and a more delicate print.',
    larger: 'Thicker: mellower and darker, easier to bend notes, top notes slightly flat; deeper holes, heavier and stronger.',
    notes: ['The wall counts for less than the bore: it acts through the depth of the finger holes, not through the material.'],
  };
}

// ------------------------------------------------------- finger hole sizes

/**
 * Open-hole cutoff frequency (Benade): above it, sound leaks out of the row of open holes
 * instead of being reflected, so higher harmonics and notes weaken. Uses the open holes of
 * the design: fc = 0.11 c (b/a) / sqrt(s te), s half the spacing, te the effective hole length.
 */
export function cutoffFrequency(design) {
  const spec = design.spec;
  const head = design.head;
  const c = air(spec.tempC).c;
  const a = spec.bore / 2;
  const list = [];
  for (let i = 0; i + 1 < design.holes.length; i++) {
    const h = design.holes[i];
    const up = design.holes[i + 1];
    if (h.side !== 'front' || up.side !== 'front') continue;
    const b = h.d / 2;
    const s = Math.abs(h.z - up.z) / 2;
    const te = chimneyHeight(spec, head, h.d) + 1.5 * b;
    list.push((0.11 * c * (b / a)) / Math.sqrt(s * 1e-3 * te * 1e-3));
  }
  if (!list.length) return null;
  list.sort((p, q) => p - q);
  return list[list.length >> 1];
}

/**
 * Guidance for the smallest or largest finger hole (which = 'min' | 'max'), in the same
 * shape as boreAdvice. The largest hole is limited by the fingers, the smallest by the
 * bore: a hole much narrower than the bore vents it poorly, so its note is veiled, its
 * upper register unreliable, and a small printing error moves it a lot.
 * @param design the current design, when it belongs to these settings (adds concrete notes)
 */
export function holeAdvice(partialSpec, which, design = null) {
  const spec = completeSpec(partialSpec);
  const half = (v) => Math.round(v * 2) / 2;
  const hand = spec.handSize || 1;
  const B = spec.bore;
  const notes = [];
  const holes = design?.holes || [];
  const list = holes.map((h) => h.d);
  const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  if (which === 'max') {
    const cover = half(11.5 * hand); // fingertips
    const seal = half(13 * hand); // flat of the finger
    let l2 = half(0.48 * B);
    let l1 = half(0.38 * B);
    l2 = Math.min(l2, cover - 0.5);
    l1 = Math.min(l1, l2 - 0.5);
    const limits = [l1, l2, cover, seal];
    const v = spec.holeMax;
    const zone = v < l1 ? 'tooNarrow' : v < l2 ? 'narrow' : v <= cover ? 'balanced' : v <= seal ? 'wide' : 'tooWide';
    const TEXT = {
      tooNarrow: ['Small for this bore', `Even the biggest hole stays under ${Math.round((v / B) * 100)}% of the bore. The holes then have to sit high on the tube: softer, veiled notes and a less reliable upper register.`],
      narrow: ['Modest', 'Works, but the lower notes are a little veiled and the upper register less steady than it could be.'],
      balanced: ['Good', 'Big enough to vent the bore cleanly, still easy to cover with a fingertip.'],
      wide: ['Large', 'Clear, strong notes, but you will need the flat of your fingers (piper’s grip) to seal these holes.'],
      tooWide: ['Too large to seal', 'Most hands cannot cover holes this big reliably; a half-covered hole squeaks.'],
    };
    const suggested = [l2, Math.max(l2, Math.min(cover, half(0.75 * B)))];
    const pick = Math.min(suggested[1], Math.max(suggested[0], half(0.6 * B)));
    if (list.length) {
      const atMax = holes.filter((h) => h.d >= v - 0.01).map((h) => h.index);
      notes.push(`Holes now: ${list.map(fmt).join(' · ')} mm in a ${fmt(B)} mm bore (bottom hole first).`);
      if (atMax.length) notes.push(`Hole${atMax.length > 1 ? 's' : ''} ${atMax.join(', ')} ${atMax.length > 1 ? 'are' : 'is'} at this limit: the designer would make ${atMax.length > 1 ? 'them' : 'it'} bigger if allowed.`);
      const fc = cutoffFrequency(design);
      if (fc) {
        const top = Math.max(...design.notes.map((n) => n.registers[1] || 0));
        notes.push(
          `Open-hole cutoff about ${Math.round(fc / 10) * 10} Hz: notes and harmonics above it leak out through the holes and weaken. ${top ? (top < fc * 0.9 ? `Your second register (up to ${Math.round(top)} Hz) stays below it.` : `Your second register reaches ${Math.round(top)} Hz, close to or above it: larger holes would raise the cutoff.`) : ''}`,
        );
      }
    }
    notes.push(`Hand size ${hand < 1 ? 'small' : hand > 1 ? 'large' : 'medium'}: fingertips seal about ${fmt(cover)} mm, the flat of a finger about ${fmt(seal)} mm.`);
    return {
      min: Math.min(6, v),
      max: Math.max(15, v),
      step: 0.5,
      limits,
      suggested,
      pick,
      zone,
      title: TEXT[zone][0],
      text: TEXT[zone][1],
      smaller: 'Smaller: the holes move up and closer together, an easier stretch, but softer notes and a less steady high register.',
      larger: 'Larger: the holes move down the tube and spread apart; louder, clearer notes and steadier upper registers, but a wider stretch and harder to seal.',
      notes,
    };
  }
  // smallest hole
  const top = Math.min(spec.holeMax, half(0.45 * B));
  const l1 = Math.min(half(Math.max(4, 0.25 * B)), top - 1);
  const l2 = Math.min(half(0.33 * B), top - 0.5);
  const limits = [l1, l2, top, spec.holeMax];
  const v = spec.holeMin;
  const zone = v < l1 ? 'tooNarrow' : v < l2 ? 'narrow' : v <= top ? 'balanced' : v < spec.holeMax ? 'wide' : 'tooWide';
  const TEXT = {
    tooNarrow: ['Too small', 'A hole this much narrower than the bore gives a stuffy, unstable note whose upper register is hard to keep in tune.'],
    narrow: ['Small', 'Lets the designer shrink a hole to bring it within reach; that note sounds softer and darker than its neighbours.'],
    balanced: ['Good', 'Room to bring awkward holes within reach without weak notes.'],
    wide: ['Large', 'Every hole stays big and even-sounding, but the designer has little room to make the stretch comfortable.'],
    tooWide: ['Same as the largest', 'All holes are forced to one size, so their positions follow from the notes alone and the stretch can get awkward.'],
  };
  const suggested = [l2, top];
  const pick = Math.min(top, Math.max(l2, half(0.38 * B)));
  if (list.length) {
    const atMin = holes.filter((h) => h.d <= v + 0.01).map((h) => h.index);
    if (atMin.length) notes.push(`Hole${atMin.length > 1 ? 's' : ''} ${atMin.join(', ')} ${atMin.length > 1 ? 'are' : 'is'} at this limit: shrunk to keep ${atMin.length > 1 ? 'them' : 'it'} within reach of your fingers.`);
    else notes.push(`No hole is that small now (the smallest is ${fmt(Math.min(...list))} mm): this limit only matters when the designer needs it to make a stretch comfortable.`);
    // How much a printing error of 0.2 mm moves the note of the smallest and the largest hole.
    const n = holes.length;
    const model = (k, dd) => buildModel(spec, design.head, design.zFoot, holes.map((h, j) => ({ z: h.z, d: h.d + (j === k ? dd : 0) })));
    const shift = (k) => {
      const f0 = playedFrequency(model(k, 0), fingering(n, k + 1), design.targets[k + 1].freq);
      const f1 = playedFrequency(model(k, 0.2), fingering(n, k + 1), design.targets[k + 1].freq);
      return f0 && f1 ? centsBetween(f1, f0) : null;
    };
    const kMin = list.indexOf(Math.min(...list));
    const kMax = list.indexOf(Math.max(...list));
    const a = shift(kMin);
    const b = kMax !== kMin ? shift(kMax) : null;
    if (a != null) notes.push(`A 0.2 mm printing error moves the note of the ${fmt(list[kMin])} mm hole by about ${a.toFixed(0)} cents${b != null ? `, of the ${fmt(list[kMax])} mm hole by ${b.toFixed(0)}` : ''}. Holes are printed ${fmt(spec.holeUndersize)} mm small so you can file them up to pitch.`);
  }
  notes.push(`A hole narrower than a third of the bore (${fmt(B / 3)} mm here) starts to sound veiled.`);
  return {
    min: Math.min(3, v),
    max: Math.max(12, v),
    step: 0.5,
    limits,
    suggested,
    pick,
    zone,
    title: TEXT[zone][0],
    text: TEXT[zone][1],
    smaller: 'Smaller allowed: the designer can pull holes closer together for comfort, at the cost of softer, less stable notes on those holes.',
    larger: 'Larger: more even tone from hole to hole, less freedom to make the stretch comfortable.',
    notes,
  };
}
