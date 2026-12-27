// Plain-text build sheet for a design (used by the CLI and the web app download).

import { SCALES } from './music.js';
import { PATTERNS, MARKS, FINISHES, decorDepth } from './decor.js';

const HEAD_WORD = { clarinet: 'clarinet', fipple: 'fipple', whistle: 'whistle', naf: 'native' };

/** File name stem from what is selected: mouthpiece, lowest note, scale, bore and wall, e.g. "fipple-D4-kaval-bore18-wall3.5". */
export function fileBase(spec) {
  const scale = SCALES[spec.scale] ? spec.scale.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase() : 'custom';
  return `${HEAD_WORD[spec.head] || spec.head}-${spec.key.note}${spec.key.octave}-${scale}-bore${spec.bore}-wall${spec.wall}`;
}

/** Readable title for the same three choices, e.g. "Fipple flute in D4 – Kaval scale". */
export function title(spec) {
  const head = { clarinet: 'Clarinet-mouthpiece flute', fipple: 'Fipple flute', whistle: 'Irish whistle', naf: 'Native American style flute' }[spec.head];
  const scale = SCALES[spec.scale] ? SCALES[spec.scale].name.replace(/\s*\(.*\)$/, '') : 'Custom scale';
  return `${head} in ${spec.key.note}${spec.key.octave} – ${scale}${/scale/i.test(scale) ? '' : ' scale'}`;
}

export function report(design) {
  const { spec, head, holes, notes, parts, warnings } = design;
  const L = [];
  const f1 = (v) => v.toFixed(1);
  L.push(`# ${title(spec)}`);
  L.push('');
  const headName = { fipple: 'fipple head (kaval style)', whistle: 'Irish whistle head', naf: 'Native American style head', clarinet: 'clarinet mouthpiece' }[spec.head];
  L.push(`- Mouthpiece: ${headName}`);
  const duct = spec.head === 'whistle' ? spec.whistle : spec.fipple;
  if (spec.head === 'fipple' || spec.head === 'whistle') L.push(`- Window ${duct.windowBack ? 'at the back, facing the player (kaval style): turn the head so the window is opposite the finger holes' : 'at the front, in line with the finger holes'}; mouth end ${duct.beak ? 'with a beak' : 'flat'}`);
  L.push(`- Key: ${spec.key.note}${spec.key.octave}, A4 = ${spec.a4} Hz, ${spec.temperament} temperament, air at ${spec.tempC} °C`);
  L.push(`- Bore ${spec.bore} mm, wall ${spec.wall} mm, outer diameter ${f1(head.bodyOD)} mm`);
  if (head.glued) L.push(`- Head glued on flush, without a tuning slide: it has the same socket as the body joints (Ø ${f1(2 * head.joint.socketR)} mm, ${spec.joint.length} mm deep)`);
  if (parts.filter((p) => p.kind === 'body').length > 1 || head.glued) {
    const j = head.joint;
    L.push(`- Body joints are glued: ${spec.joint.length} mm overlap, tenon Ø ${f1(2 * j.tenonR)} mm, socket Ø ${f1(2 * j.socketR)} mm, ` + (j.flush ? 'outside straight' : `outside swells smoothly to Ø ${f1(2 * j.outerR)} mm`) + '. Body pieces print standing on their socket end, with support for the small ledge inside the socket.');
  }
  if (spec.holeChamfer > 0) L.push(`- Finger holes have a ${spec.holeChamfer} mm chamfer for comfort`);
  for (const i of design.decor || []) {
    const what = i.type === 'mark' ? `Root note marking on the back (${MARKS[spec.decor.mark].toLowerCase()})` : `Ring "${PATTERNS[i.pattern].name}"${PATTERNS[i.pattern].seeded ? ` no. ${spec.decor.seed}` : ''}`;
    L.push(`- ${what}: ${FINISHES[i.finish].toLowerCase()}, ${decorDepth(i.finish)} mm ${i.finish === 'raised' ? 'high' : 'deep'}, middle ${f1(i.z)} mm from the top`);
  }
  L.push(`- Length ${f1(design.totalLength)} mm` + (spec.head === 'clarinet' ? ' (body, without the mouthpiece)' : ''));
  L.push('');
  L.push('## Notes and fingering');
  L.push('');
  L.push('Holes are numbered from the foot upwards. ● closed, ○ open, listed top hole first.');
  L.push('');
  L.push('| Degree | Note | Hz | Fingering | As printed |');
  L.push('|---|---|---|---|---|');
  for (const n of notes) {
    const chart = [...n.fingering].reverse().map((o) => (o ? '○' : '●')).join(' ');
    L.push(`| ${n.degree} | ${n.name} | ${n.freq.toFixed(1)} | ${chart} | ${n.asPrinted == null ? '' : (n.asPrinted > 0 ? '+' : '') + n.asPrinted.toFixed(0) + ' cents'} |`);
  }
  L.push('');
  L.push('## Finger holes');
  L.push('');
  L.push('| Hole | Opens | Side | Hand | From top (mm) | From foot (mm) | Final Ø | Printed Ø |');
  L.push('|---|---|---|---|---|---|---|---|');
  for (const h of [...holes].reverse()) {
    L.push(`| ${h.index} | ${h.opens} | ${h.side === 'back' ? 'back (thumb)' : 'front'} | ${h.hand} | ${f1(h.z)} | ${f1(h.fromFoot)} | ${h.d} | ${h.dPrint} |`);
  }
  L.push('');
  L.push('## Parts');
  L.push('');
  for (const p of parts) L.push(`- ${p.label}: ${f1(p.length)} mm` + (p.holes?.length ? `, holes ${p.holes.map((h) => h.index).join(', ')}` : ''));
  L.push('');
  if (warnings.length) {
    L.push('## Check');
    L.push('');
    for (const w of warnings) L.push(`- ${w}`);
    L.push('');
  }
  if ((design.decor || []).some((i) => i.finish === 'two')) {
    L.push('## Printing in two colours');
    L.push('');
    L.push('Open the 3MF file: the flute and its decoration are two parts of one object. Give the decoration its own filament. Or load the STL file and its "-colour2" STL together, as parts of one object, without moving them.');
    L.push('Do not print the main STL on its own: it has recesses where the second colour goes.');
    L.push('');
  }
  L.push('## Tuning after printing');
  L.push('');
  L.push(`The finger holes are printed ${spec.holeUndersize} mm under size, so every note except the root starts a little flat.`);
  L.push('1. Warm the instrument up by playing for a minute, then tune with a chromatic tuner.');
  if (spec.head === 'clarinet') L.push(`2. Root note first: the design assumes the mouthpiece pulled out ${spec.clarinet.pullOut} mm. Push in to raise the pitch, pull out to lower it.`);
  else if (head.glued) L.push(`2. Root note first, before gluing the head on: dry-fit it. The foot is printed ${f1(design.footAllowance)} mm long, so the root starts about ${spec.rootFlat} cents flat: sand the foot a little at a time to raise it.`);
  else L.push(`2. Root note first: the design assumes a ${spec.slide.nominal} mm gap in the tuning slide. Push the head in to raise the pitch, pull it out to lower it.`);
  L.push('3. Then the holes, from the foot upwards: enlarge a hole a little at a time (round file or drill bit) until its note is in tune. Never go past the tuner; removing material only raises the pitch.');
  L.push('4. If a note ends up sharp, or the root is out of reach of the slide, enter your tuner readings in the Tune tab of the generator: it tells you what to change and makes a corrected design.');
  L.push('');
  return L.join('\n');
}
