// What hand work on a printed finger hole does to it, as far as the acoustic model is
// concerned. A filed hole is no longer round; the model only knows round holes, so every
// shape is turned into a round hole of the same open area, at the centre of that area,
// with the acoustic height (chimney) shortened where the inside edge was undercut.
//
// The techniques follow what kaval makers do:
//   top     file the upper edge (towards the mouthpiece) through the whole wall
//   bottom  file the lower edge (towards the foot) through the whole wall
//   around  ream or drill the hole round and bigger
//   utop    undercut the upper edge inside: file at a slant into the bore, outer edge untouched
//   ubottom undercut the lower edge inside
//   fill    build the upper edge up with wax or UV resin (makes the note lower)
//
// Amounts are millimetres: how far the edge moves (for an undercut: how far the opening on
// the inside reaches beyond the hole).

export const TECHNIQUES = {
  top: { label: 'File the top', short: 'top edge', how: 'File the upper edge of the hole (the side towards the mouthpiece) straight through the wall.' },
  bottom: { label: 'File the bottom', short: 'bottom edge', how: 'File the lower edge of the hole (the side towards the foot) straight through the wall.' },
  around: { label: 'Ream round', short: 'round', how: 'Open the hole evenly all round with a reamer, drill or round file.' },
  utop: { label: 'Undercut the top', short: 'top inside', how: 'File the upper edge at a slant, only on the inside: the opening into the bore reaches further up while the edge under your finger stays where it is.' },
  ubottom: { label: 'Undercut the bottom', short: 'bottom inside', how: 'File the lower edge at a slant, only on the inside: the opening into the bore reaches further down while the edge under your finger stays where it is.' },
  fill: { label: 'Fill the top', short: 'filled', how: 'Build the upper edge up with a little wax, or a drop of UV resin sanded to shape. This is the only way to lower a note.' },
};

/**
 * The equivalent round hole after hand work.
 * @param h { z, d } printed hole (z in mm from the top of the instrument)
 * @param ops [{ op, mm }] in the order they were done
 * @param wall wall thickness = depth of the hole
 * @returns { z, d, dh, length, width } with dh the shortening of the acoustic height
 */
export function holeAfter(h, ops = [], wall = 3) {
  let d = h.d; // width across the tube
  let up = 0; // how far the upper edge moved up (negative: filled)
  let down = 0; // how far the lower edge moved down
  let uTop = 0;
  let uBot = 0;
  for (const { op, mm } of ops) {
    const v = Math.max(0, mm || 0);
    if (op === 'around') d += v;
    else if (op === 'top') up += v;
    else if (op === 'bottom') down += v;
    else if (op === 'utop') uTop += v;
    else if (op === 'ubottom') uBot += v;
    else if (op === 'fill') up -= v;
  }
  const r = d / 2;
  const A0 = Math.PI * r * r;
  // Elongating a round hole turns it into a slot: d wide, d + up + down long.
  let A = A0 + d * (Math.max(0, up) + down);
  let moment = d * Math.max(0, up) * -(r + Math.max(0, up) / 2) + d * down * (r + down / 2); // about the old centre, + = towards the foot
  if (up < 0) {
    // Filled: a segment of the circle is closed.
    const f = Math.min(-up, d * 0.8);
    const seg = r * r * Math.acos((r - f) / r) - (r - f) * Math.sqrt(Math.max(0, 2 * r * f - f * f));
    const cy = seg > 0 ? (2 * Math.pow(2 * r * f - f * f, 1.5)) / (3 * seg) : 0; // centroid of the segment from the centre
    A -= seg;
    moment += seg * cy; // the removed area was on the upper side (negative), removing it shifts towards the foot
  }
  let shift = moment / A;
  // Undercut: over the inner part of the wall the opening widens towards one side.
  let dh = 0;
  const tu = 0.6 * wall;
  for (const [s, sign] of [
    [uTop, -1],
    [uBot, 1],
  ]) {
    if (s <= 0) continue;
    const k = d * s;
    dh += tu - ((A * tu) / k) * Math.log(1 + k / A);
    shift += sign * ((s * k) / (A + k)) * 0.5 * 0.6;
  }
  return {
    z: h.z + shift,
    d: Math.sqrt((4 * A) / Math.PI),
    dh,
    width: d,
    length: d + up + down,
  };
}

/** Add ops for one hole to what was already done (same technique: the amounts add up). */
export function addOps(done = [], more = []) {
  const out = done.map((o) => ({ ...o }));
  for (const m of more) {
    const same = out.find((o) => o.op === m.op);
    if (same) same.mm = Math.round((same.mm + m.mm) * 10) / 10;
    else out.push({ ...m });
  }
  return out.filter((o) => o.mm > 0);
}

/** "9.5 mm wide, 10.6 mm long (top +0.8)" */
export function shapeText(h, ops = []) {
  if (!ops.length) return `${h.d.toFixed(1)} mm round`;
  const a = holeAfter(h, ops);
  const parts = ops.map((o) => `${TECHNIQUES[o.op].short} ${o.op === 'fill' ? '−' : '+'}${o.mm.toFixed(1)}`);
  return (Math.abs(a.length - a.width) < 0.05 ? `${a.width.toFixed(1)} mm round` : `${a.width.toFixed(1)} mm wide, ${a.length.toFixed(1)} mm long`) + ` (${parts.join(', ')} mm)`;
}
