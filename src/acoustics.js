// One-dimensional acoustic model of a woodwind (transmission-line method).
//
// The instrument is described from its "acoustic top" (x = 0) down to the foot:
//   - flute family (fipple / Native American): x = 0 is the face of the plug; the
//     window (sound hole) sits just below it and is the place where the air jet
//     drives the pipe. The pipe sounds where the impedance seen from the window
//     is minimal  ->  Im(Z_window + Z_bore) = 0.
//   - reed family (clarinet mouthpiece): x = 0 is a closed end standing in for the
//     reed tip; the mouthpiece is replaced by an equivalent cylinder. The pipe
//     sounds at impedance maxima  ->  Im(Y_in) = 0.
//
// Tone holes use the fits of Lefebvre & Scavone (JASA 2012), the open end uses
// the finite-flange correction of Dalmont et al. (2001), wall losses follow
// Fletcher & Rossing. All public lengths are in millimetres, frequencies in Hz.

// ---------- tiny complex helpers (objects {re, im}) ----------
const C = (re, im = 0) => ({ re, im });
const add = (a, b) => C(a.re + b.re, a.im + b.im);
const mul = (a, b) => C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const div = (a, b) => {
  const d = b.re * b.re + b.im * b.im;
  return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
};
const inv = (a) => {
  const d = a.re * a.re + a.im * a.im;
  return C(a.re / d, -a.im / d);
};
const scale = (a, s) => C(a.re * s, a.im * s);
const par = (a, b) => inv(add(inv(a), inv(b)));

/** Properties of the air inside a played instrument. */
export function air(tempC = 26) {
  const T = tempC + 273.15;
  return {
    c: 331.3 * Math.sqrt(T / 273.15), // speed of sound, m/s
    rho: 1.2929 * (273.15 / T), // density, kg/m^3
  };
}

// Lossy cylinder: transform a load impedance through `len` metres of radius `a`.
function throughCylinder(ZL, len, a, f, gas) {
  if (len <= 0) return ZL;
  const Zc = (gas.rho * gas.c) / (Math.PI * a * a);
  const alpha = (3e-5 * Math.sqrt(f)) / a; // wall losses, 1/m
  const v = gas.c * (1 - 1.65e-3 / (a * Math.sqrt(f))); // phase velocity
  const gr = alpha * len;
  const gi = ((2 * Math.PI * f) / v) * len;
  // cosh / sinh of (gr + j gi)
  const ch = C(Math.cosh(gr) * Math.cos(gi), Math.sinh(gr) * Math.sin(gi));
  const sh = C(Math.sinh(gr) * Math.cos(gi), Math.cosh(gr) * Math.sin(gi));
  const num = add(mul(ZL, ch), scale(sh, Zc));
  const den = add(mul(ZL, scale(sh, 1 / Zc)), ch);
  return div(num, den);
}

// Radiation impedance of the open foot (finite flange, Dalmont 2001).
function footRadiation(a, aOut, f, gas) {
  const k = (2 * Math.PI * f) / gas.c;
  const Zc = (gas.rho * gas.c) / (Math.PI * a * a);
  const r = Math.min(1, a / aOut);
  const dInf = 0.8216 * a;
  const d0 = 0.6133 * a;
  const delta = dInf + r * (d0 - dInf) + 0.057 * r * (1 - Math.pow(r, 5)) * a;
  return C(Zc * 0.25 * (k * a) * (k * a), Zc * k * delta);
}

/**
 * Shunt and series impedance of a tone hole (Lefebvre & Scavone 2012).
 * a: bore radius, b: hole radius, t: chimney height, extra: calibration length (m)
 */
function toneHole(a, b, t, open, f, gas, extra = 0) {
  const k = (2 * Math.PI * f) / gas.c;
  const d = b / a;
  const d2 = d * d;
  const Z0h = (gas.rho * gas.c) / (Math.PI * b * b);
  const tm = 0.125 * b * d * (1 + 0.207 * d * d2); // matching volume
  const te = t + tm;
  const ti = b * (0.822 + d * (-0.095 + d * (-1.566 + d * (2.138 + d * (-1.64 + d * 0.502)))));
  let Zs;
  let ta;
  if (open) {
    const tr = b * (0.822 - 0.47 * Math.pow(b / (a + t), 0.8)); // radiation, hole on a cylinder
    const kb = k * b;
    ta = (-0.35 + 0.06 * Math.tanh((2.7 * t) / b)) * b * d2;
    Zs = C(Z0h * 0.25 * kb * kb, Z0h * (k * ti + Math.tan(k * (te + tr + extra))));
  } else {
    ta = (-0.12 - 0.17 * Math.tanh((2.4 * t) / b)) * b * d2;
    Zs = C(Z0h * 1e-3, Z0h * (k * ti - 1 / Math.tan(k * te)));
  }
  const Za = C(0, Z0h * d2 * k * ta);
  return { Zs, Za };
}

/**
 * Acoustic model (all mm):
 * {
 *   type: 'flute' | 'reed',
 *   tempC,
 *   length,                         // x of the open foot
 *   bore: [{x0, x1, d}],            // cylinders covering 0..length (sorted, contiguous)
 *   outerD,                         // outer diameter at the foot
 *   holes: [{x, d, height, extra}], // tone holes; `extra` = calibration length added when open
 *   window: {x, width, length, height, factor}   // flute only
 * }
 * `open` is an array of booleans, one per hole.
 *
 * Returns g(f): negative below the played resonance, positive above it.
 */
export function residual(model, open, f) {
  const gas = air(model.tempC);
  const mm = 1e-3;
  const L = model.length;
  // Events from the foot upwards.
  const holes = model.holes
    .map((h, i) => ({ ...h, open: !!open[i] }))
    .filter((h) => h.x < L - 0.01 && h.x > 0.01)
    .sort((p, q) => q.x - p.x);

  const boreAt = (x) => {
    for (const s of model.bore) if (x >= s.x0 - 1e-9 && x <= s.x1 + 1e-9) return s.d;
    return model.bore[model.bore.length - 1].d;
  };
  // Walk a load impedance up from x = from to x = to (to < from), honouring bore steps.
  const walk = (Z, from, to) => {
    let x = from;
    for (let i = model.bore.length - 1; i >= 0 && x > to + 1e-9; i--) {
      const s = model.bore[i];
      if (s.x0 >= x - 1e-9) continue;
      const lo = Math.max(s.x0, to);
      const hi = Math.min(s.x1, x);
      if (hi > lo) {
        Z = throughCylinder(Z, (hi - lo) * mm, (s.d / 2) * mm, f, gas);
        x = lo;
      }
    }
    return Z;
  };

  const aFoot = (boreAt(L) / 2) * mm;
  let Z = footRadiation(aFoot, ((model.outerD || boreAt(L) + 7) / 2) * mm, f, gas);
  let x = L;
  for (const h of holes) {
    Z = walk(Z, x, h.x);
    x = h.x;
    const a = (boreAt(h.x) / 2) * mm;
    const { Zs, Za } = toneHole(a, (h.d / 2) * mm, h.height * mm, h.open, f, gas, (h.extra || 0) * mm);
    const half = scale(Za, 0.5);
    Z = add(par(add(Z, half), Zs), half);
  }

  if (model.type === 'reed') {
    Z = walk(Z, x, 0);
    const Zc = (gas.rho * gas.c) / (Math.PI * Math.pow((boreAt(0) / 2) * mm, 2));
    return inv(Z).im * Zc; // Im(Y) : - below an impedance peak, + above
  }

  // Flute: window near the top, closed stub above it.
  const w = model.window;
  Z = walk(Z, x, w.x);
  const a = (boreAt(w.x) / 2) * mm;
  const Zc = (gas.rho * gas.c) / (Math.PI * a * a);
  const k = (2 * Math.PI * f) / gas.c;
  const stub = Math.max(0.05, w.x) * mm;
  const Zstub = C(Zc * 1e-4, -Zc / Math.tan(k * stub));
  const Zbore = par(Z, Zstub);
  const Sw = w.width * w.length * mm * mm;
  const rw = Math.sqrt(Sw / Math.PI);
  const tw = windowLength(w, a / mm) * mm;
  const Zw = C(((gas.rho * gas.c) / Sw) * 0.25 * (k * rw) * (k * rw), ((gas.rho * gas.c) / Sw) * k * tw);
  return add(Zw, Zbore).im / Zc;
}

/** Effective acoustic length (mm) of a flute window: chimney + inner + outer end corrections. */
export function windowLength(w, boreRadius) {
  const rw = Math.sqrt((w.width * w.length) / Math.PI);
  const d = Math.min(0.95, rw / boreRadius);
  const ti = rw * (0.822 + d * (-0.095 + d * (-1.566 + d * (2.138 + d * (-1.64 + d * 0.502)))));
  const tr = 0.82 * rw;
  return (w.height + ti + tr) * (w.factor ?? 1);
}

/** Bisection on a function that is negative at lo and positive at hi. */
export function bisect(fn, lo, hi, tol = 1e-6, maxIter = 80) {
  let flo = fn(lo);
  let fhi = fn(hi);
  if (!(flo < 0 && fhi > 0)) return null;
  for (let i = 0; i < maxIter && hi - lo > tol; i++) {
    const mid = 0.5 * (lo + hi);
    const fm = fn(mid);
    if (fm < 0) {
      lo = mid;
      flo = fm;
    } else {
      hi = mid;
      fhi = fm;
    }
  }
  return 0.5 * (lo + hi);
}

/**
 * All playable resonances between fMin and fMax for a fingering.
 */
export function resonances(model, open, fMin, fMax) {
  const out = [];
  const steps = Math.ceil(96 * Math.log2(fMax / fMin)); // 8 points per semitone
  let fPrev = fMin;
  let gPrev = residual(model, open, fPrev);
  for (let i = 1; i <= steps; i++) {
    const f = fMin * Math.pow(fMax / fMin, i / steps);
    const g = residual(model, open, f);
    // A real resonance is a smooth - to + crossing; poles also flip sign but jump.
    if (gPrev < 0 && g > 0 && Math.abs(g - gPrev) < 4) {
      const r = bisect((x) => residual(model, open, x), fPrev, f, 1e-4);
      if (r) out.push(r);
    }
    fPrev = f;
    gPrev = g;
  }
  return out;
}

/** The note a fingering plays in the low register, searched around `near` (Hz). */
export function playedFrequency(model, open, near) {
  const list = resonances(model, open, near * 0.6, near * 1.7);
  if (!list.length) return null;
  return list.reduce((best, f) => (Math.abs(Math.log(f / near)) < Math.abs(Math.log(best / near)) ? f : best));
}
