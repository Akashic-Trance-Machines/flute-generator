// Decoration: root note marking and pattern rings, as flat shapes that geometry.js wraps
// round the tube. Everything here is plain data, so the app can draw thumbnails from it too.
//
// Pattern cells use [a, z]: a = mm round the tube (0 = middle of the cell), z = mm along it
// (0 = middle of the ring). Cells are drawn for a 12 mm high ring and scaled with its height.
// A cell is a list of layers, painted in order: { cut: false, polys } adds, { cut: true, polys }
// takes away again. Lines and gaps are at least about 0.8 mm wide, for a 0.4 mm nozzle.

import { SCALES } from './music.js';

const PI = Math.PI;
export const RING_BASE = 12; // height the cells are drawn for
const EDGE_IN = 6.9; // border lines of a ring, for the base height
const EDGE_OUT = 8.1;

// ------------------------------------------------------------ small shapes
const rect = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const circle = (x, y, r, n = 28) => Array.from({ length: n }, (_, i) => [x + r * Math.cos((2 * PI * i) / n), y + r * Math.sin((2 * PI * i) / n)]);
const diamond = (x, y, rx, ry) => [[x + rx, y], [x, y + ry], [x - rx, y], [x, y - ry]];
/** Line of width w with round ends and corners: one capsule per segment, to be united. */
export function stroke(pts, w) {
  const r = w / 2;
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const t = Math.atan2(y1 - y0, x1 - x0);
    const cap = [];
    const N = 8;
    for (let k = 0; k <= N; k++) cap.push([x1 + r * Math.cos(t - PI / 2 + (PI * k) / N), y1 + r * Math.sin(t - PI / 2 + (PI * k) / N)]);
    for (let k = 0; k <= N; k++) cap.push([x0 + r * Math.cos(t + PI / 2 + (PI * k) / N), y0 + r * Math.sin(t + PI / 2 + (PI * k) / N)]);
    out.push(cap);
  }
  return out;
}
const add = (...polys) => ({ cut: false, polys });
const cut = (...polys) => ({ cut: true, polys });
const range = (n) => Array.from({ length: n }, (_, i) => i);
/** Points of a function z(a) across the cell. */
const curve = (W, f, n = 20) => range(n + 1).map((i) => [(-0.5 + i / n) * W, f((-0.5 + i / n) * W)]);
const between = (W, lo, hi, n = 20) => [...curve(W, lo, n), ...curve(W, hi, n).reverse()];

// --------------------------------------------------------------- patterns
const KEY = ['#######.', '#.....#.', '#.###.#.', '#.#...#.', '#.#####.', '#.......', '########'];

const random = (seed) => (i, j) => {
  const v = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

// w = natural width of a cell; stretch: the cell is stretched to fit a whole number round the
// tube (patterns that must join up), otherwise only the spacing changes (circles stay round).
export const PATTERNS = {
  steps: {
    name: 'Stepped peaks', w: 14, stretch: true,
    cell: (W) => {
      const h = W / 2;
      return [
        add(...range(5).map((k) => rect(-h * (1 - k / 5), h * (1 - k / 5), -1.2 * (k + 1), 1.2 * (k + 1)))),
        cut(...range(3).map((k) => rect(-h * (0.6 - k / 5), h * (0.6 - k / 5), -1.2 * (k + 1), 1.2 * (k + 1)))),
        add(rect(-0.2 * h, 0.2 * h, -1.2, 1.2)),
      ];
    },
  },
  zigzag: {
    name: 'Double zigzag', w: 10, stretch: true,
    cell: (W) => [add(...[-2, 2].flatMap((o) => stroke([[-W / 2, 2.6 + o], [0, -2.6 + o], [W / 2, 2.6 + o]], 1.3)))],
  },
  teeth: {
    name: 'Teeth', w: 8, stretch: true,
    cell: (W) => {
      const g = 0.13;
      const y = (v) => -6 + 12 * v;
      return [add([[-W / 2 * (1 - g), y(0)], [W / 2 * (1 - g), y(0)], [0, y(1 - g)]], [[W / 2, y(g)], [W * (1 - g / 2), y(1)], [W * (g / 2), y(1)]])];
    },
  },
  diamonds: {
    name: 'Nested diamonds', w: 12, stretch: true,
    cell: (W) => [add(diamond(0, 0, W * 0.46, 5.5)), cut(diamond(0, 0, W * 0.3, 3.6)), add(diamond(0, 0, W * 0.17, 2.05))],
  },
  water: {
    name: 'Water', w: 16, stretch: true,
    cell: (W) => [add(...[-3.6, 0, 3.6].flatMap((o) => stroke(curve(W, (a) => o + 1.7 * Math.sin((2 * PI * a) / W)), 1.3)))],
  },
  spirals: {
    name: 'Spirals', w: 12,
    cell: () => [add(...stroke(range(61).map((i) => {
      const t = i / 60;
      const r = 0.3 + 5 * t;
      const f = 2 * PI * 2.1 * t;
      return [r * Math.cos(f), r * Math.sin(f)];
    }), 1.2))],
  },
  chevrons: {
    name: 'Chevrons', w: 7, stretch: true,
    cell: (W) => {
      const h = 0.25 * W;
      return [add([[h, 0], [h - 4.5, 6], [-h - 4.5, 6], [-h, 0], [-h - 4.5, -6], [h - 4.5, -6]])];
    },
  },
  feathers: {
    name: 'Feathers', w: 8.4,
    cell: () => {
      const barbs = [];
      for (let z = -4.7; z < 4.2; z += 2.15) {
        const l = Math.min(3.1 * Math.sin(PI * Math.min(1, ((z + 6) / 12) * 0.8 + 0.2)), 5.55 - z);
        if (l > 0.7) for (const s of [1, -1]) barbs.push(...stroke([[0, z], [s * l, z + l]], 0.85));
      }
      return [add(...stroke([[0, -5.5], [0, 5.5]], 1), ...barbs)];
    },
  },
  key: {
    name: 'Key', w: 13.5, stretch: true,
    cell: (W) => {
      const u = W / 8;
      const v = 12 / 7;
      const polys = [];
      KEY.forEach((row, j) => {
        for (const m of row.matchAll(/#+/g)) polys.push(rect(-W / 2 + m.index * u, -W / 2 + (m.index + m[0].length) * u, -6 + j * v, -6 + (j + 1) * v));
      });
      return [add(...polys)];
    },
  },
  snake: {
    name: 'Snake', w: 18.8, stretch: true,
    cell: (W) => {
      const mid = (a) => 3.4 * Math.sin((2 * PI * a) / W);
      return [
        add(between(W, (a) => mid(a) - 2.4, (a) => mid(a) + 2.4, 30)),
        cut(...range(5).map((i) => ((i - 2) * W) / 5).map((a) => diamond(a, mid(a), 1.2, 1.25))),
      ];
    },
  },
  dots: {
    name: 'Dots', w: 9.5,
    cell: (W) => [add(circle(0, 0, 4.2, 40)), cut(circle(0, 0, 3.3, 36)), add(circle(0, 0, 2.3), circle(W / 2, 3.9, 1), circle(W / 2, -3.9, 1))],
  },
  suns: {
    name: 'Suns', w: 13.5,
    cell: () => [
      add(circle(0, 0, 3.5, 36)),
      cut(circle(0, 0, 2.5, 32)),
      add(circle(0, 0, 1.6, 24), ...range(8).map((k) => {
        const p = (r, d) => [r * Math.cos((k * PI) / 4 + d), r * Math.sin((k * PI) / 4 + d)];
        return [p(4.3, -0.17), p(6, -0.17), p(6, 0.17), p(4.3, 0.17)];
      })),
    ],
  },
  tracks: {
    name: 'Bird tracks', w: 9.4,
    cell: () => [add(...stroke([[0, -5.4], [0, 5.4]], 1.2), ...stroke([[-3.4, -3.6], [0, 1], [3.4, -3.6]], 1.2))],
  },
  beads: {
    name: 'Random beadwork', w: 15.7, stretch: true, seeded: true,
    cell: (W, seed = 7) => {
      const on = random(seed);
      const u = W / 10;
      const v = 1.5;
      const e = 0.06; // beads touching at a corner overlap a little, so they hold together
      const polys = [];
      for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) if (on(i, j) < 0.5) for (const s of [0, -i - i - 1]) for (const t of [0, -j - j - 1]) polys.push(rect((i + s) * u - e, (i + s + 1) * u + e, (j + t) * v - e, (j + t + 1) * v + e));
      return [add(...polys)];
    },
  },
  eyes: {
    name: 'Eyes', w: 13.5, stretch: true,
    cell: (W) => {
      const lid = (a) => 4.7 * Math.cos((PI * a) / W);
      const in0 = (W / PI) * Math.acos(1.35 / 4.7); // where the inside of the eye ends
      const inner = [];
      for (let i = 0; i <= 20; i++) inner.push([-in0 + (2 * in0 * i) / 20, 0]);
      const hole = [...inner.map(([a]) => [a, -(lid(a) - 1.35)]), ...inner.slice(1, -1).reverse().map(([a]) => [a, lid(a) - 1.35])];
      const outer = [...curve(W, (a) => -lid(a), 24), ...curve(W, lid, 24).slice(1, -1).reverse()];
      return [add(outer), cut(hole), add(circle(0, 0, 1.7), rect(-W / 2, -W / 2 + 1.6, -1.3, 1.3), rect(W / 2 - 1.6, W / 2, -1.3, 1.3))];
    },
  },
};

/**
 * Ring for a tube of circumference C: layers of polygons as [a, z], covering a full turn and a
 * little more on both sides (geometry.js cuts it to exactly one turn).
 */
export function ringLayers(id, C, height, seed) {
  const p = PATTERNS[id];
  const k = height / RING_BASE;
  const n = Math.max(3, Math.round(C / (p.w * k)));
  const pitch = C / n;
  const W = p.stretch ? pitch / k : p.w;
  const cell = p.cell(p.stretch ? W : pitch / k, seed);
  const reach = Math.ceil(n / 4) + 2;
  return cell.map((l) => ({
    cut: l.cut,
    polys: range(n + 2 * reach).flatMap((i) => l.polys.map((poly) => poly.map(([a, z]) => [a * k + (i - reach) * pitch, z * k]))),
  }));
}
export const ringBorders = (height) => {
  const k = height / RING_BASE;
  return [[-EDGE_OUT * k, -EDGE_IN * k], [EDGE_IN * k, EDGE_OUT * k]];
};
export const ringHalf = (height) => (EDGE_OUT * height) / RING_BASE;

/** Thumbnail of a pattern as SVG markup, unrolled. */
export function patternSvg(id, { ink = '#3a2418', ground = '#d9a56c', seed = 7, swap = false, width = 40 } = {}) {
  const p = PATTERNS[id];
  const a = swap ? ground : ink;
  const b = swap ? ink : ground;
  const n = Math.ceil(width / 2 / p.w) + 1;
  const path = (polys, dx) => polys.map((q) => 'M' + q.map(([x, y]) => `${(x + dx).toFixed(2)} ${y.toFixed(2)}`).join('L') + 'Z').join('');
  let s = `<rect x="${-width / 2}" y="-8.8" width="${width}" height="17.6" fill="${b}"/>`;
  for (const l of p.cell(p.w, seed)) for (let i = -n; i <= n; i++) s += `<path fill="${l.cut ? b : a}" d="${path(l.polys, i * p.w)}"/>`;
  for (const [y0, y1] of ringBorders(RING_BASE)) s += `<rect x="${-width / 2}" y="${y0}" width="${width}" height="${y1 - y0}" fill="${a}"/>`;
  return `<svg viewBox="${-width / 2} -8.8 ${width} 17.6" aria-hidden="true">${s}</svg>`;
}

// ---------------------------------------------------------------- letters
// Single-line letters, height 1, drawn with round strokes. arc: degrees, counter-clockwise.
const arc = (cx, cy, rx, ry, a0, a1) => {
  const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / 15));
  return range(n + 1).map((i) => {
    const t = ((a0 + ((a1 - a0) * i) / n) * PI) / 180;
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
  });
};
const bowl = (x, y0, y1, r) => [[0, y1], ...arc(x, (y0 + y1) / 2, r, (y1 - y0) / 2, 90, -90), [0, y0]];
const GLYPHS = {
  A: [0.74, [[0, 0], [0.37, 1], [0.74, 0]], [[0.13, 0.33], [0.61, 0.33]]],
  B: [0.62, [[0, 0], [0, 1]], bowl(0.32, 0.53, 1, 0.25), bowl(0.32, 0, 0.53, 0.3)],
  C: [0.7, arc(0.4, 0.5, 0.4, 0.5, 48, 312)],
  D: [0.68, [[0, 0], [0, 1]], bowl(0.26, 0, 1, 0.42)],
  E: [0.54, [[0.54, 0], [0, 0], [0, 1], [0.54, 1]], [[0, 0.52], [0.46, 0.52]]],
  F: [0.52, [[0, 0], [0, 1], [0.52, 1]], [[0, 0.5], [0.44, 0.5]]],
  G: [0.76, [...arc(0.4, 0.5, 0.4, 0.5, 48, 325), [0.73, 0.46], [0.45, 0.46]]],
  H: [0.66, [[0, 0], [0, 1]], [[0.66, 0], [0.66, 1]], [[0, 0.5], [0.66, 0.5]]],
  I: [0.04, [[0.02, 0], [0.02, 1]]],
  J: [0.46, [[0.46, 1], ...arc(0.23, 0.24, 0.23, 0.24, 0, -160)]],
  K: [0.62, [[0, 0], [0, 1]], [[0.6, 1], [0, 0.4]], [[0.2, 0.6], [0.62, 0]]],
  L: [0.5, [[0, 1], [0, 0], [0.5, 0]]],
  M: [0.82, [[0, 0], [0, 1], [0.41, 0.35], [0.82, 1], [0.82, 0]]],
  N: [0.68, [[0, 0], [0, 1], [0.68, 0], [0.68, 1]]],
  O: [0.8, arc(0.4, 0.5, 0.4, 0.5, 0, 360)],
  P: [0.6, [[0, 0], [0, 1]], bowl(0.32, 0.44, 1, 0.28)],
  Q: [0.8, arc(0.4, 0.5, 0.4, 0.5, 0, 360), [[0.5, 0.24], [0.78, -0.02]]],
  R: [0.62, [[0, 0], [0, 1]], bowl(0.32, 0.46, 1, 0.27), [[0.3, 0.46], [0.62, 0]]],
  S: [0.62, [...arc(0.31, 0.755, 0.3, 0.245, 35, 270), ...arc(0.31, 0.255, 0.31, 0.255, 90, -145).slice(1)]],
  T: [0.64, [[0, 1], [0.64, 1]], [[0.32, 1], [0.32, 0]]],
  U: [0.66, [[0, 1], ...arc(0.33, 0.33, 0.33, 0.33, 180, 360), [0.66, 1]]],
  V: [0.7, [[0, 1], [0.35, 0], [0.7, 1]]],
  W: [1, [[0, 1], [0.25, 0], [0.5, 0.75], [0.75, 0], [1, 1]]],
  X: [0.66, [[0, 0], [0.66, 1]], [[0, 1], [0.66, 0]]],
  Y: [0.68, [[0, 1], [0.34, 0.48], [0.68, 1]], [[0.34, 0.48], [0.34, 0]]],
  Z: [0.62, [[0, 1], [0.62, 1], [0, 0], [0.62, 0]]],
  0: [0.62, arc(0.31, 0.5, 0.31, 0.5, 0, 360)],
  1: [0.28, [[0, 0.78], [0.28, 1], [0.28, 0]]],
  2: [0.6, [...arc(0.3, 0.7, 0.3, 0.3, 165, -35), [0, 0], [0.6, 0]]],
  3: [0.6, [...arc(0.28, 0.76, 0.27, 0.24, 150, -90), ...arc(0.28, 0.265, 0.3, 0.265, 90, -150)]],
  4: [0.68, [[0.5, 0], [0.5, 1], [0, 0.28], [0.68, 0.28]]],
  5: [0.6, [[0.54, 1], [0.08, 1], [0.03, 0.55], ...arc(0.28, 0.32, 0.31, 0.32, 112, -145)]],
  6: [0.6, arc(0.3, 0.3, 0.3, 0.3, 0, 360), [[0.44, 1], [0.12, 0.6], [0, 0.3]]],
  7: [0.58, [[0, 1], [0.58, 1], [0.18, 0]]],
  8: [0.6, arc(0.3, 0.76, 0.25, 0.24, 0, 360), arc(0.3, 0.26, 0.3, 0.26, 0, 360)],
  9: [0.6, arc(0.3, 0.7, 0.3, 0.3, 0, 360), [[0.16, 0], [0.48, 0.4], [0.6, 0.7]]],
  '#': [0.66, [[0.17, 0.02], [0.27, 0.98]], [[0.41, 0.02], [0.51, 0.98]], [[0.02, 0.32], [0.62, 0.32]], [[0.06, 0.68], [0.66, 0.68]]],
  '♭': [0.4, [[0, 1], [0, 0]], bowl(0.14, 0, 0.5, 0.26)],
  '-': [0.36, [[0, 0.45], [0.36, 0.45]]],
  '.': [0.04, [[0.01, 0], [0.03, 0]]],
  ' ': [0.3],
};
const cleanText = (t) => [...String(t ?? '').toUpperCase().replace(/♯/g, '#')].filter((c) => GLYPHS[c]).join('');

/** Text centred on [0, 0], reading along x: polygons and size. weight = stroke / letter height. */
export function textPolys(text, height, weight = 0.17) {
  const s = height * (1 - weight); // the strokes stick out half their width at both ends
  const w = height * weight;
  const gap = 0.16 + weight / (1 - weight);
  let x = 0;
  const lines = [];
  for (const c of cleanText(text)) {
    const [adv, ...strokes] = GLYPHS[c];
    for (const l of strokes) lines.push(l.map(([u, v]) => [(x + u) * s, (v - 0.5) * s]));
    x += adv + gap;
  }
  const len = Math.max(0, x - gap) * s;
  return { polys: lines.flatMap((l) => stroke(l.map(([u, v]) => [u - len / 2, v]), w)), length: len + w, height, stroke: w };
}

export const MARKS = { letters: 'Plain letters', medallion: 'Medallion', rings: 'Between two rings', scale: 'Note and scale' };

/** Text of the second line of the "Note and scale" marking. */
export function markScaleText(spec) {
  const own = cleanText(spec.decor.markText).trim();
  if (own) return own;
  const sc = SCALES[spec.scale];
  return sc ? cleanText(sc.name.replace(/\s*\(.*\)$/, '').replace(/\s*scale$/i, '')).trim() : '';
}

/**
 * The marking as flat shapes [z, a] (z along the tube towards the foot, a round it). The letters
 * stand upright when the flute is held with the mouth end up: their feet point to the foot.
 * Returns the layers, half the length along the tube, half the width of the note round the
 * tube, full rings [z0, z1] and the thinnest line.
 */
export function markShape(spec, scale = 1) {
  const d = spec.decor;
  const h = d.markSize * scale;
  const R = spec.bore / 2 + spec.wall;
  const turn = (layers) => layers.map((l) => ({ ...l, polys: l.polys.map((p) => p.map(([x, y]) => [-y, x])) }));
  const line = Math.max(0.9, 0.12 * h);
  if (d.mark === 'medallion') {
    const ro = 0.92 * h;
    const room = ro - line - Math.max(0.7, 0.08 * h);
    let t = textPolys(spec.key.note, h);
    t = textPolys(spec.key.note, h * Math.min(1, room / Math.hypot(t.length / 2 - h * 0.1, h / 2 - h * 0.05)));
    return { layers: turn([add(circle(0, 0, ro, 64)), cut(circle(0, 0, ro - line, 64)), add(...t.polys)]), half: ro, wide: ro, rings: [], stroke: t.stroke };
  }
  const t = textPolys(`${spec.key.note}${spec.key.octave}`, h);
  const plain = { layers: turn([add(...t.polys)]), half: h / 2, wide: t.length / 2, rings: [], stroke: t.stroke };
  if (d.mark === 'rings') {
    const z = 0.8 * h;
    return { ...plain, half: z + line, rings: [[-z - line, -z], [z, z + line]] };
  }
  const second = d.mark === 'scale' ? markScaleText(spec) : '';
  if (!second) return plain;
  // Second text, broken into lines that can still be read without turning the flute.
  const max = 2.1 * R;
  const lines = [];
  for (const word of second.split(/\s+/)) {
    const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && textPolys(joined, h * 0.52, 0.2).length <= max) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  const h2 = h * 0.52 * Math.min(1, max / Math.max(...lines.map((l) => textPolys(l, h * 0.52, 0.2).length)));
  const step = h2 * 1.45;
  const total = h + h * 0.28 + h2 + step * (lines.length - 1);
  const move = (polys, dy) => polys.map((q) => q.map(([x, y]) => [x, y + dy]));
  const first = total / 2 - h - h * 0.28 - h2 / 2; // middle of the first small line
  const small = lines.map((l) => textPolys(l, h2, 0.2));
  return { ...plain, layers: turn([add(...move(t.polys, (total - h) / 2), ...small.flatMap((s, i) => move(s.polys, first - i * step)))]), half: total / 2, stroke: small[0].stroke };
}

// -------------------------------------------------------------- placement
/**
 * Where the decoration goes: on the straight outside of a body piece, clear of finger holes,
 * joints and the part of the foot that is sanded off for tuning.
 * @returns { items, warnings }; items: { type, part, z, half, finish, scale?, pattern? }
 */
export function decorLayout(design) {
  const { spec, head, holes, parts } = design;
  const d = spec.decor;
  const items = [];
  const warnings = [];
  if (!d) return { items, warnings };
  const R = head.bodyOD / 2;
  const jl = spec.joint.length;
  const bl = head.joint.blend || 0;
  const zones = parts
    .filter((p) => p.kind === 'body')
    .map((p) => {
      const a = { plain: head.headLength, tenon: p.z0 + jl + bl, socket: p.boreTop + bl, barrel: (head.barrelStraight || 0) + (head.barrelTaper || 0) }[p.topEnd];
      const b = { socket: p.boreBot - bl, tenon: p.z1 - jl - bl, foot: p.z1 - (design.footAllowance || 0) - 1, plain: p.z1 }[p.botEnd];
      return { part: p.id, a: Math.max(a, p.z0) + 1, b: b - 1 };
    });
  const without = (list, lo, hi) => list.flatMap((s) => (hi <= s.a || lo >= s.b ? [s] : [{ ...s, b: lo }, { ...s, a: hi }].filter((x) => x.b - x.a > 1)));
  const clear = (list, hs) => hs.reduce((l, h) => without(l, h.z - h.d / 2 - (spec.holeChamfer || 0) - 1.5, h.z + h.d / 2 + (spec.holeChamfer || 0) + 1.5), list);
  let free = clear(zones, holes); // for anything that goes all the way round
  let back = clear(zones, holes.filter((h) => h.side === 'back')); // for the marking, clear of a thumb hole
  const place = (item) => {
    items.push(item);
    free = without(free, item.z - item.half - 3, item.z + item.half + 3);
    back = without(back, item.z - item.half - 3, item.z + item.half + 3);
  };
  const topHole = Math.min(...holes.map((h) => h.z));
  const lowHole = Math.max(...holes.map((h) => h.z));

  const half = ringHalf(d.ringHeight) + (d.ringSwap ? 0.8 : 0); // swapped colours have a plain rim
  const fits = (s) => s.b - s.a >= 2 * half;
  if (PATTERNS[d.ringHead]) {
    const s = free.find((x) => fits(x) && x.b <= topHole);
    if (s) place({ type: 'ring', pattern: d.ringHead, finish: d.ringFinish, part: s.part, half, z: s.a + half + Math.min(6, (s.b - s.a) / 2 - half) });
    else warnings.push('No room for the ring below the head: make the ring narrower.');
  }
  if (PATTERNS[d.ringHoles]) {
    const s = free.filter((x) => fits(x) && x.b <= topHole).pop();
    if (s) place({ type: 'ring', pattern: d.ringHoles, finish: d.ringFinish, part: s.part, half, z: s.b - half - Math.min(4, (s.b - s.a) / 2 - half) });
    else warnings.push('No room for the ring above the holes: make the ring narrower, or keep only one ring.');
  }
  if (MARKS[d.mark]) {
    // Never wider than reads well from the back of the tube.
    const base = Math.min(1, (0.95 * R) / markShape(spec).wide);
    const list = d.mark === 'rings' ? free : back;
    const foot = free.filter((s) => s.a >= lowHole);
    const rest = list.filter((s) => s.a < lowHole).sort((p, q) => q.b - q.a - (p.b - p.a));
    let done = false;
    for (const min of [0.8, 0.5]) {
      for (const s of [...foot.reverse(), ...rest]) {
        const scale = Math.min(base, (base * (s.b - s.a)) / (2 * markShape(spec, base).half));
        if (done || scale < base * min) continue;
        const m = markShape(spec, scale);
        place({ type: 'mark', finish: d.markFinish, part: s.part, z: (s.a + s.b) / 2, half: m.half, scale });
        if (m.stroke < 0.6) warnings.push(`The smallest letters of the marking have lines of only ${m.stroke.toFixed(1)} mm: make it larger or shorten the text.`);
        done = true;
      }
    }
    if (!done) warnings.push('No room for the root note marking: make it smaller.');
  }
  // A cut may not make the wall leak.
  const deep = Math.max(...items.map((i) => (i.finish === 'raised' ? 0 : decorDepth(i.finish))), 0);
  if (deep && spec.wall - deep < 1.6) warnings.push(`The decoration leaves only ${(spec.wall - deep).toFixed(1)} mm of wall: use a thicker wall, or the raised finish.`);
  return { items, warnings };
}

export const FINISHES = { two: 'Two colours, flush', raised: 'Raised, one colour', engraved: 'Engraved, one colour' };
/** mm the decoration goes into the wall (two colours, engraved) or stands out (raised). */
export const decorDepth = (finish) => ({ two: 0.8, raised: 0.6, engraved: 0.6 })[finish] ?? 0.8;
