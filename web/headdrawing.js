// Technical drawing of the mouthpiece: a lengthwise section through the middle, plus a top
// view of the window for flutes. Every dimension carries a data-key that matches a setting
// in the Mouthpiece tab, so the two can highlight each other.
import { layoutHead, ductParams, beakLayout, windwayBend, windwayShape, dWindwayHeight, windwayArchRadius, windowBowShift } from './src/design.js';

const fmt = (v) => (Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v).toString() : v.toFixed(1));

/**
 * @param spec complete design spec
 * @param badges map key -> badge number shown next to the matching setting
 * @returns SVG markup
 */
export function headDrawing(spec, badges = {}, { wide = false } = {}) {
  const head = layoutHead(spec);
  if (spec.head === 'clarinet') return clarinetDrawing(spec, head, badges);
  return fluteDrawing(spec, head, badges, wide);
}

// Rough width of a label in units of the font size (bold sans-serif).
const textWidth = (t) => [...t].reduce((w, ch) => w + (/[0-9]/.test(ch) ? 0.56 : /[.,: ]/.test(ch) ? 0.28 : /[()°]/.test(ch) ? 0.34 : /[a-z]/.test(ch) ? 0.52 : 0.64), 0);

// ------------------------------------------------------------ drawing kit
function kit(width, height, badges, basis = width) {
  const out = [];
  const fs = basis / 34; // text size: about 11 px when the drawing is 370 px wide
  const ah = fs * 0.55; // arrow head
  const badge = (key, x, y) => {
    const n = badges[key];
    if (n == null) return '';
    return `<g class="badge"><circle cx="${x}" cy="${y}" r="${fs * 0.62}"/><text x="${x}" y="${y + fs * 0.34}" font-size="${fs * 0.85}" text-anchor="middle">${n}</text></g>`;
  };
  const arrow = (x, y, dx, dy) => {
    const L = Math.hypot(dx, dy) || 1;
    const ux = dx / L;
    const uy = dy / L;
    return `<path class="ah" d="M${x},${y} L${x - ux * ah - uy * ah * 0.38},${y - uy * ah + ux * ah * 0.38} L${x - ux * ah + uy * ah * 0.38},${y - uy * ah - ux * ah * 0.38}Z"/>`;
  };
  const label = (key, x, y, text, anchor = 'middle', ref = false) => {
    const t = `<text x="${x}" y="${y}" font-size="${fs}" text-anchor="${anchor}">${ref ? `(${text})` : text}</text>`;
    const w = textWidth(ref ? `(${text})` : text) * fs * 1.1;
    const bx = anchor === 'middle' ? x + w / 2 + fs * 0.85 : anchor === 'start' ? x + w + fs * 0.85 : x - w - fs * 0.85;
    return t + badge(key, bx, y - fs * 0.33);
  };
  return {
    fs,
    out,
    /** Horizontal dimension from x1 to x2 at height y; ext lines start at y0 (or per end). */
    hdim(key, x1, x2, y, text, { y0, y1, ref = false, inside = true } = {}) {
      const g = [];
      if (y0 != null) g.push(`<line class="ext" x1="${x1}" y1="${y0}" x2="${x1}" y2="${y + Math.sign(y - y0) * fs * 0.4}"/>`);
      const yb = y1 ?? y0;
      if (yb != null) g.push(`<line class="ext" x1="${x2}" y1="${yb}" x2="${x2}" y2="${y + Math.sign(y - yb) * fs * 0.4}"/>`);
      const small = Math.abs(x2 - x1) < ah * 3 || !inside;
      if (small) {
        g.push(`<line class="dl" x1="${x1 - ah * 2.4}" y1="${y}" x2="${x2 + ah * 2.4}" y2="${y}"/>`, arrow(x1, y, 1, 0), arrow(x2, y, -1, 0));
        g.push(label(key, x2 + ah * 2.8, y + fs * 0.35, text, 'start', ref));
      } else {
        g.push(`<line class="dl" x1="${x1}" y1="${y}" x2="${x2}" y2="${y}"/>`, arrow(x1, y, -1, 0), arrow(x2, y, 1, 0));
        g.push(label(key, (x1 + x2) / 2, y - fs * 0.35, text, 'middle', ref));
      }
      out.push(`<g class="dim${ref ? ' ref' : ''}" data-key="${key}">${g.join('')}</g>`);
    },
    /** Vertical dimension from y1 to y2 at x; ext lines start at x0. Text left or right. */
    vdim(key, y1, y2, x, text, { x0, ref = false, side = 'right' } = {}) {
      const g = [];
      if (x0 != null) {
        const s = Math.sign(x - x0) * fs * 0.4;
        g.push(`<line class="ext" x1="${x0}" y1="${y1}" x2="${x + s}" y2="${y1}"/>`, `<line class="ext" x1="${x0}" y1="${y2}" x2="${x + s}" y2="${y2}"/>`);
      }
      const lo = Math.min(y1, y2);
      const hi = Math.max(y1, y2);
      if (hi - lo < ah * 3) {
        g.push(`<line class="dl" x1="${x}" y1="${lo - ah * 2.4}" x2="${x}" y2="${hi + ah * 2.4}"/>`, arrow(x, lo, 0, 1), arrow(x, hi, 0, -1));
      } else {
        g.push(`<line class="dl" x1="${x}" y1="${lo}" x2="${x}" y2="${hi}"/>`, arrow(x, lo, 0, -1), arrow(x, hi, 0, 1));
      }
      const tx = side === 'right' ? x + fs * 0.45 : x - fs * 0.45;
      g.push(label(key, tx, (lo + hi) / 2 + fs * 0.35, text, side === 'right' ? 'start' : 'end', ref));
      out.push(`<g class="dim${ref ? ' ref' : ''}" data-key="${key}">${g.join('')}</g>`);
    },
    /** Angle mark: arc of radius r round (cx,cy) from a0 to a1 (radians, SVG y down). */
    angle(key, cx, cy, r, a0, a1, text) {
      const p = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      const [xa, ya] = p(a0);
      const [xb, yb] = p(a1);
      const [xt, yt] = p((a0 + a1) / 2);
      const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
      const sweep = a1 > a0 ? 1 : 0;
      out.push(
        `<g class="dim" data-key="${key}"><path class="dl" d="M${xa},${ya} A${r},${r} 0 ${large} ${sweep} ${xb},${yb}" fill="none"/>${label(key, xt + fs * 0.5, yt - fs * 0.2, text, 'start')}</g>`,
      );
    },
    /** Callout: leader from a point to a text. */
    callout(key, px, py, tx, ty, text, anchor = 'start') {
      out.push(`<g class="dim" data-key="${key}"><line class="dl" x1="${px}" y1="${py}" x2="${tx}" y2="${ty}"/><circle class="dot" cx="${px}" cy="${py}" r="${fs * 0.18}"/>${label(key, tx + (anchor === 'start' ? fs * 0.3 : -fs * 0.3), ty + fs * 0.35, text, anchor)}</g>`);
    },
    note(x, y, text, anchor = 'start', cls = 'note') {
      out.push(`<text class="${cls}" x="${x}" y="${y}" font-size="${fs * 0.9}" text-anchor="${anchor}">${text}</text>`);
    },
    poly(pts, cls) {
      out.push(`<path class="${cls}" d="M${pts.map((p) => p.join(',')).join(' L')}Z"/>`);
    },
    line(x1, y1, x2, y2, cls = 'axis') {
      out.push(`<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`);
    },
    svg() {
      return (
        `<svg class="headdrawing" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">` +
        out.join('') +
        '</svg>'
      );
    },
  };
}

// Outline of a printed head from the mouth end to the slide end, one side (sign +1 or -1):
// mouth chamfer c, then the collar round the tuning slide blended in with an S-curve.
function headProfile(h, c, sign) {
  const Ro = h.headOD / 2;
  const Rc = h.collarOD / 2;
  const pts = [[c, Ro]];
  if (Math.abs(Rc - Ro) > 0.01) {
    const z0 = h.zSocketFloor - h.collarBlend;
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      pts.push([z0 + t * h.collarBlend, Ro + (Rc - Ro) * (1 - Math.cos(Math.PI * t)) / 2]);
    }
  }
  pts.push([h.headLength, Rc]);
  return pts.map(([z, r]) => [z, sign * r]);
}

// ------------------------------------------------------- fipple, whistle and NAF
// wide: the window view sits beside the section instead of below it.
function fluteDrawing(spec, h, badges, wide) {
  const naf = spec.head === 'naf';
  const p = ductParams(spec);
  const R = spec.bore / 2;
  const Ro = h.headOD / 2;
  const Rc = Math.max(Ro, h.collarOD / 2); // widest part of the head (sizes the drawing)
  const Rj = h.collarOD / 2; // outside at the joint
  const L = h.headLength;
  const Rs = h.jointSocketD / 2;
  const glued = !!h.glued;
  const Rb = h.bodyOD / 2;
  const stub = Math.max(12, 0.18 * L);
  const fsGuess = (L + stub + 46) / 34;
  const left = fsGuess * (!naf && ductParams(spec).beak ? 10 : 7); // room for the beak tip label
  const Wsec = left + L + stub + fsGuess * 9;
  const planShift = !naf && ductParams(spec).beak ? fsGuess * 5 : 0; // room for the tip width left of the plan view
  const planTitle = naf ? 'From above: window' : p.windowBack ? 'Window side (faces you)' : 'From the window side';
  const planSpan = Math.max(L, fsGuess * 0.6 * planTitle.length); // a short head: the title is wider than the view
  const W = wide ? Wsec + planShift + planSpan + fsGuess * 9 + (naf ? 0 : 2 * Rc + fsGuess * 2) : Wsec; // room for the end view
  const topBand = (naf ? Math.max(0, h.nestY + 11 - Ro) : 0) + fsGuess * 6.8;
  const secH = 2 * Rc;
  const planGap = fsGuess * 4;
  const planH = 2 * Rc;
  const H = topBand + secH + fsGuess * 10.5 + (wide ? 0 : planGap + planH + fsGuess * 1.5);
  const k = kit(W, H, badges, Wsec);
  const { fs } = k;
  const X = (z) => left + z;
  const cy = topBand + Rc; // section axis
  const Y = (y) => cy - y;

  const zP = h.zPlug;
  const zE = h.zEdge;
  const top = Ro + 1;
  const bk = naf ? null : beakLayout(spec, h);
  const rampEndZ = zE + (top - R - p.edgeThickness) / Math.tan((p.rampAngle * Math.PI) / 180);
  const zF = h.zSocketFloor;
  const gap = glued ? 0 : spec.slide.nominal;

  // body piece pushed into the tuning slide, drawn first so the head covers it
  const zb = zF + gap;
  const bodyEnd = L + stub;
  k.poly([[X(zb), Y(Rb)], [X(bodyEnd), Y(Rb)], [X(bodyEnd), Y(-Rb)], [X(zb), Y(-Rb)]], 'body');
  k.poly([[X(zb), Y(R)], [X(bodyEnd), Y(R)], [X(bodyEnd), Y(-R)], [X(zb), Y(-R)]], 'air');

  // head material
  const c = naf ? 5 : 0.8;
  const outline = (YY) => [...headProfile(h, c, 1).map(([z, r]) => [X(z), YY(r)]), ...headProfile(h, c, -1).reverse().map(([z, r]) => [X(z), YY(r)]), [X(0), YY(-Ro + c)], [X(0), YY(Ro - c)]];
  k.poly(outline(Y), 'mat');
  // cuts (air)
  k.poly([[X(zP), Y(R)], [X(zF), Y(R)], [X(zF), Y(-R)], [X(zP), Y(-R)]], 'air'); // sounding bore
  k.poly([[X(zF), Y(Rs)], [X(L + 0.3), Y(Rs)], [X(L + 0.3), Y(-Rs)], [X(zF), Y(-Rs)]], 'air'); // slide socket
  const Rin = glued ? h.joint.tenonR : Rb; // glued: the body's tenon fills the socket
  k.poly([[X(zb), Y(Rin)], [X(L + 0.3), Y(Rin)], [X(L + 0.3), Y(-Rin)], [X(zb), Y(-Rin)]], 'body'); // body inside the socket
  k.poly([[X(zb), Y(R)], [X(L + 0.3), Y(R)], [X(L + 0.3), Y(-R)], [X(zb), Y(-R)]], 'air');
  // window + ramp, cut off at the outside
  const zRo = zE + (Ro - R - p.edgeThickness) / Math.tan((p.rampAngle * Math.PI) / 180);
  k.poly([[X(zP), Y(R - 0.01)], [X(zE), Y(R - 0.01)], [X(zE), Y(R + p.edgeThickness)], [X(zRo), Y(Ro + 0.3)], [X(zP), Y(Ro + 0.3)]], 'air');

  if (naf) {
    const Rsac = h.sacD / 2;
    const zS = h.zSacEnd;
    const zA = zS - h.exitLength - 8;
    const bh = p.breathHole / 2;
    k.poly([[X(-0.3), Y(bh)], [X(h.cap), Y(bh)], [X(h.cap), Y(-bh)], [X(-0.3), Y(-bh)]], 'air');
    k.poly([[X(h.cap), Y(Rsac)], [X(zS), Y(Rsac)], [X(zS - 2 * Rsac), Y(-Rsac)], [X(h.cap), Y(-Rsac)]], 'air');
    k.poly([[X(zS - h.exitLength), Y(Ro + 0.3)], [X(zS), Y(Ro + 0.3)], [X(zS), Y(Rsac - 3)], [X(zS - h.exitLength), Y(Rsac - 3)]], 'air');
    k.poly([[X(zS - h.exitLength), Y(Ro + 0.3)], [X(zP), Y(Ro + 0.3)], [X(zP), Y(R)], [X(zS - h.exitLength), Y(R)]], 'air');
    k.poly([[X(zA), Y(h.nestY)], [X(zE), Y(h.nestY)], [X(zE + (Ro - h.nestY)), Y(Ro + 0.3)], [X(zA), Y(Ro + 0.3)]], 'air');
    // the block, tied on the nest
    const b0 = zA + 0.3;
    const y0 = h.nestY;
    k.poly([[X(b0), Y(y0)], [X(zP), Y(y0)], [X(zP), Y(y0 + 5)], [X(zP - 1), Y(y0 + 11)], [X(b0 + 2), Y(y0 + 11)], [X(b0), Y(y0 + 5)]], 'block');
    k.note(X((b0 + zP) / 2), Y(y0 + 11) - fs * 0.5, 'block', 'middle');
    // dimensions above
    const yA = Y(y0 + 11) - fs * 2.2;
    k.hdim('flueLength', X(zS), X(zP), yA, fmt(p.flueLength), { y0: Y(Rsac - 3), y1: Y(R) });
    k.hdim('windowLength', X(zP), X(zE), yA - fs * 2.2, fmt(h.windowLength), { y0: Y(Ro), y1: Y(R + p.edgeThickness) });
    k.hdim('sacLength', X(h.cap), X(zS), Y(Ro) - fs * 2, fmt(p.sacLength), { y0: Y(Rsac), y1: Y(Rsac) });
    k.vdim('breathHole', Y(bh), Y(-bh), X(0) - fs * 1.2, fmt(p.breathHole), { x0: X(0), side: 'left' });
    k.callout('flueDepth', X(zP - 2), Y((R + h.nestY) / 2), X(zP - 2) - fs * 4, Y(-Ro) + fs * 2.2, `${fmt(p.flueDepth)} flue`, 'end');
    k.note(X((h.cap + zS) / 2), Y(0) + fs * 0.3, 'slow air chamber', 'middle', 'note light');
  } else {
    // windway: flat roof, floor rising towards the exit; the beak cut under it
    const roof = R + p.windwayHeightOut;
    const floor0 = roof - p.windwayHeightIn;
    k.poly([[X(-0.3), Y(roof)], [X(zP + 0.01), Y(roof)], [X(zP + 0.01), Y(R)], [X(-0.3), Y(floor0)]], 'air');
    if (bk) {
      const zs = Array.from({ length: 33 }, (_, i) => (bk.L * i) / 32);
      k.poly([[X(-0.3), Y(bk.under(0))], ...zs.map((z) => [X(z), Y(bk.under(z))]), [X(bk.L + 0.3), Y(-Ro - 0.3)], [X(-0.3), Y(-Ro - 0.3)]], 'bg');
      k.callout('beakTip', X(0.6), Y((floor0 + bk.yTip) / 2), X(0) - fs * 1.2, Y(bk.yTip) + fs * 1.8, `${fmt(p.beakTip)} tip`, 'end');
    }
    k.note(X(zP / 2), Y(-R / 2) + fs * 0.3, 'block', 'middle', 'note light');
    const yA = Y(Ro) - fs * 1.6;
    k.hdim('windwayLength', X(0), X(zP), yA, fmt(p.windwayLength), { y0: Y(roof), y1: Y(roof) });
    k.hdim('windowLength', X(zP), X(zE), yA - fs * 2.2, fmt(h.windowLength), { y0: Y(roof), y1: Y(R + p.edgeThickness) });
    k.vdim('windwayHeightIn', Y(roof), Y(floor0), X(0) - fs * 1.2, fmt(p.windwayHeightIn), { x0: X(0), side: 'left' });
    k.callout('windwayHeightOut', X(zP - 0.8), Y(roof - p.windwayHeightOut / 2), X(zP - 3) - fs * 3, Y(-Ro) + fs * 2.4, `${fmt(p.windwayHeightOut)} exit`, 'end');
  }
  // edge and ramp
  k.callout('edgeThickness', X(zE + 0.3), Y(R + p.edgeThickness / 2), X(zE) + fs * 3.5, Y(-Ro) + fs * 2.4, `${fmt(p.edgeThickness)} edge`);
  const a = (p.rampAngle * Math.PI) / 180;
  const rr = Math.min(fs * 3.4, (zRo - zE) * 0.9 + fs);
  k.line(X(zE), Y(R + p.edgeThickness), X(zE) + rr * 1.25, Y(R + p.edgeThickness), 'ext');
  k.angle('rampAngle', X(zE), Y(R + p.edgeThickness), rr, -a, 0, `${fmt(p.rampAngle)}°`);

  // slide and length below the section
  const yB = Y(-Rc) + fs * 4.8;
  if (glued) k.hdim('jointLength', X(zF), X(L), yB, `${fmt(spec.joint.length)} glued`, { y0: Y(-Rs), y1: Y(-Rj) });
  else k.hdim('slideLength', X(zF), X(L), yB, fmt(spec.slide.length), { y0: Y(-Rs), y1: Y(-Rc) });
  if (bk) k.hdim('beakLength', X(0), X(bk.L), yB, fmt(bk.L), { y0: Y(bk.under(0)), y1: Y(-Ro) });
  if (!glued) k.hdim('slideGap', X(zF), X(zb), yB + fs * 2.3, `${fmt(gap)} gap`, { y0: Y(-Rs), y1: Y(-Rb), inside: false });
  k.hdim('headLength', X(0), X(L), yB + fs * 4.6, fmt(L), { y0: Y(-Ro), y1: Y(-Rj), ref: true });
  k.vdim('collarOD', Y(Rj), Y(-Rj), X(L + stub) + fs * 1.4, fmt(h.collarOD), { x0: X(L), ref: true });
  k.vdim('bore', Y(R), Y(-R), X(L + stub) - fs * 0.8, fmt(spec.bore), { x0: X(L + stub - fs), ref: true, side: 'left' });
  k.line(X(-2), Y(0), X(L + stub + 2), Y(0), 'axis');
  k.note(X(L + stub / 2), Y(Rb) - fs * 0.5, 'body', 'middle', 'note light');

  // plan view of the window
  const pTop = wide ? topBand : yB + fs * 4.8 + planGap;
  const dx = wide ? Wsec - left + fs * 2 + planShift : 0;
  const PX = (z) => X(z) + dx;
  const pc = pTop + Rc;
  const PY = (x) => pc - x;
  const ww = h.windowWidth;
  k.note(PX(0), pTop - fs * 1.2, planTitle, 'start', 'note title');
  k.poly(outline(PY).map(([x, y]) => [x + dx, y]), 'plan');
  if (naf) {
    const zS = h.zSacEnd;
    const zA = zS - h.exitLength - 8;
    k.poly([[PX(zA), PY(Ro * 0.92)], [PX(zE), PY(Ro * 0.92)], [PX(zE), PY(-Ro * 0.92)], [PX(zA), PY(-Ro * 0.92)]], 'planflat');
  } else {
    const bw = p.windowBow || 0;
    const xsW = Array.from({ length: 25 }, (_, i) => ww / 2 - (ww * i) / 24);
    k.poly([[PX(0), PY(ww / 2)], ...xsW.map((x) => [PX(zP - windowBowShift(bw, ww, x)), PY(x)]), [PX(0), PY(-ww / 2)]], 'hidden');
  }
  if (bk?.taper) {
    // the sides of the beak, narrowing towards the tip
    const zs = Array.from({ length: 33 }, (_, i) => (bk.L * i) / 32);
    for (const sg of [1, -1]) k.poly([[PX(-0.3), PY(sg * bk.side(0))], ...zs.map((z) => [PX(z), PY(sg * bk.side(z))]), [PX(bk.L + 0.3), PY(sg * (Rc + 0.3))], [PX(-0.3), PY(sg * (Rc + 0.3))]], 'bg');
    k.vdim('beakWidth', PY(bk.wTip / 2), PY(-bk.wTip / 2), PX(0) - fs * 1.2, fmt(bk.wTip), { x0: PX(0), side: 'left' });
  }
  // Window and ramp; with a window bow the exit, edge and ramp end follow the same arc.
  const exitBow = naf ? 0 : p.windowBow || 0;
  const edgeBow = naf ? 0 : p.edgeBow || 0;
  const xsB = Array.from({ length: 25 }, (_, i) => -ww / 2 + (ww * i) / 24);
  const arc = (z, bow, sign) => xsB.map((x) => [PX(z - sign * windowBowShift(bow, ww, x)), PY(x)]);
  k.poly([...arc(zP, exitBow, 1), ...arc(zE, edgeBow, -1).reverse()], 'air');
  k.poly([...arc(zE, edgeBow, -1), ...arc(zRo, edgeBow, -1).reverse()], 'ramp');
  if (exitBow || edgeBow) k.note(PX(zRo) + fs * 0.4, PY(-ww / 2) + fs * 1.4, `bow ${fmt(exitBow)} exit · ${fmt(edgeBow)} edge`, 'start', 'note light');
  k.vdim('windowWidth', PY(ww / 2), PY(-ww / 2), PX(zRo) + fs * 1.6, fmt(ww), { x0: PX(zRo) });
  if (!naf) k.note(PX(zP / 2), PY(0) + fs * 0.3, 'windway', 'middle', 'note light');

  // End view from the mouth: the tip and the windway, flat or curved round the bore.
  if (!naf) {
    const ex = PX(planSpan) + fs * 2.5 + Rc;
    const EX = (x) => ex + x;
    const EY = (y) => pc - y;
    const circ = (r, n = 72) => Array.from({ length: n }, (_, i) => [r * Math.sin((2 * Math.PI * i) / n), r * Math.cos((2 * Math.PI * i) / n)]);
    const tip = circ(Ro).map(([x, y]) => [bk?.taper ? Math.max(-bk.wTip / 2, Math.min(bk.wTip / 2, x)) : x, bk ? Math.max(bk.yTip, y) : y]);
    k.note(EX(0), pTop - fs * 1.2, 'Mouth end', 'middle', 'note title');
    k.poly(circ(Ro).map(([x, y]) => [EX(x), EY(y)]), 'hidden');
    k.poly(tip.map(([x, y]) => [EX(x), EY(y)]), 'plan');
    const roof = R + p.windwayHeightOut;
    const floor0 = roof - p.windwayHeightIn;
    const n = 24;
    const xs = Array.from({ length: n + 1 }, (_, i) => -ww / 2 + (ww * i) / n);
    const shape = windwayShape(p);
    const Rw = windwayArchRadius(spec, h);
    const bend = (x) => (shape === 'curved' ? windwayBend(Rw, x) : 0);
    const top = (x) => (shape === 'd' ? floor0 + dWindwayHeight(roof - floor0, ww, x) : roof + bend(x));
    k.poly([...xs.map((x) => [EX(x), EY(top(x))]), ...xs.reverse().map((x) => [EX(x), EY(floor0 + bend(x))])], 'air');
    k.note(EX(0), EY(-Ro * 0.35), shape === 'd' ? 'D-shaped' : shape, 'middle', 'note light');
    k.note(EX(0), EY(-Ro * 0.35) + fs * 1.1, 'windway', 'middle', 'note light');
  }
  return k.svg();
}

// --------------------------------------------------------------- clarinet
function clarinetDrawing(spec, h, badges) {
  const c = spec.clarinet;
  const R = spec.bore / 2;
  const Rb = h.bodyOD / 2;
  const Rbar = h.barrelOD / 2;
  const Rk = c.socketDiameter / 2;
  const zFl = c.socketDepth; // socket floor
  const zF = zFl - c.pullOut; // end of the mouthpiece tenon
  const mpTop = zF - 89;
  const zEnd = h.barrelStraight + h.barrelTaper + 30;
  const fsGuess = (zEnd - mpTop + 40) / 34;
  const left = fsGuess * 2 - mpTop;
  const W = left + zEnd + fsGuess * 8;
  const topBand = fsGuess * 5;
  const H = topBand + 2 * Math.max(Rbar, 14.5) + fsGuess * 9;
  const k = kit(W, H, badges);
  const { fs } = k;
  const X = (z) => left + z;
  const cy = topBand + Math.max(Rbar, 14.5);
  const Y = (y) => cy - y;

  // first body piece: barrel with the socket, tapering into the body
  const zT = h.barrelStraight;
  const zT1 = zT + h.barrelTaper;
  // the taper: a smooth S-curve, as printed
  const curve = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    return [zT + t * (zT1 - zT), Rbar + ((Rb - Rbar) * (1 - Math.cos(Math.PI * t))) / 2];
  });
  k.poly([[X(0), Y(Rbar)], ...curve.map(([z, r]) => [X(z), Y(r)]), [X(zEnd), Y(Rb)], [X(zEnd), Y(-Rb)], ...curve.reverse().map(([z, r]) => [X(z), Y(-r)]), [X(0), Y(-Rbar)]], 'mat');
  k.poly([[X(-0.3), Y(Rk)], [X(zFl), Y(Rk)], [X(zFl), Y(-Rk)], [X(-0.3), Y(-Rk)]], 'air');
  k.poly([[X(zFl - 0.1), Y(R)], [X(zEnd + 0.3), Y(R)], [X(zEnd + 0.3), Y(-R)], [X(zFl - 0.1), Y(-R)]], 'air');

  // your mouthpiece (outline only, it is not printed)
  const mb = c.mouthpieceBore / 2;
  const prof = [
    [zF, Rk - 0.1],
    [zF - 17, Rk - 0.1],
    [zF - 17, 14],
    [zF - 22, 14],
    [zF - 40, 13],
    [mpTop, 9.5],
  ];
  const up = prof.map(([z, r]) => [X(z), Y(r)]);
  const down = prof.map(([z, r]) => [X(z), Y(-r)]).reverse();
  k.poly([...up, ...down], 'ghost');
  k.poly([[X(zF), Y(mb)], [X(zF - 35), Y(mb)], [X(mpTop + 3), Y(3)], [X(mpTop + 3), Y(-3)], [X(zF - 35), Y(-mb)], [X(zF), Y(-mb)]], 'ghostbore');
  k.note(X(zF - 58), Y(0) - fs * 0.5, 'your mouthpiece', 'middle', 'note light');
  k.line(X(mpTop - 2), Y(0), X(zEnd + 2), Y(0), 'axis');

  // dimensions
  k.callout('socketDiameter', X(zFl * 0.75), Y(-Rk), X(zFl) + fs * 3, Y(-Rbar) + fs * 4.8, `Ø ${fmt(c.socketDiameter)} socket`);
  k.vdim('bore', Y(R), Y(-R), X(zEnd) - fs * 0.8, fmt(spec.bore), { x0: X(zEnd - fs), ref: true, side: 'left' });
  k.vdim('barrelOD', Y(Rbar), Y(-Rbar), X(zEnd) + fs * 1.4, fmt(h.barrelOD), { x0: X(zT), ref: true });
  k.hdim('socketDepth', X(0), X(zFl), Y(Rbar) - fs * 1.6, fmt(c.socketDepth), { y0: Y(Rbar), y1: Y(Rk) });
  k.hdim('pullOut', X(zF), X(zFl), Y(-Rbar) + fs * 2.2, `${fmt(c.pullOut)} pulled out`, { y0: Y(-mb), y1: Y(-Rk), inside: false });
  k.vdim('mouthpieceBore', Y(mb), Y(-mb), X(zF - 8), fmt(c.mouthpieceBore), { side: 'left' });
  k.note(X(mpTop), Y(-Rbar) + fs * 7.6, `Acoustic length of mouthpiece + reed: ${fmt(spec.cal.mouthpieceLength)} mm (set by the Tune tab)`, 'start', 'note');
  return k.svg();
}
