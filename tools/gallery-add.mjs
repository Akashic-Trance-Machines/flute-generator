#!/usr/bin/env node
// Add a flute to the gallery, or refresh its files:
//   node tools/gallery-add.mjs <preset | design.json> <gallery-id> ["Title"]
// Writes the STL files, build sheet and design file to web/gallery/<gallery-id>/
// and adds or updates the entry in web/gallery/gallery.json. Photos, the text
// and a YouTube link are edited in gallery.json by hand (see README).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Module from 'manifold-3d';
import { designInstrument } from '../src/design.js';
import { createGeometry, partFiles } from '../src/geometry.js';
import { PRESETS } from '../src/presets.js';
import { report } from '../src/report.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [src, id, title] = process.argv.slice(2);
if (!src || !id || !/^[a-z0-9][a-z0-9-]*$/.test(id)) {
  console.log('Usage: node tools/gallery-add.mjs <preset | design.json> <gallery-id> ["Title"]');
  console.log('gallery-id: lower case letters, digits and dashes, e.g. kaval-g4-gypsy');
  process.exit(1);
}
const spec = PRESETS[src] || JSON.parse(fs.readFileSync(src, 'utf8'));

const galleryDir = path.join(root, 'web/gallery');
const dir = path.join(galleryDir, id);
fs.mkdirSync(dir, { recursive: true });
for (const f of fs.readdirSync(dir)) if (/\.(stl|3mf|md)$/i.test(f) || f.endsWith('-design.json')) fs.rmSync(path.join(dir, f));

const wasm = await Module();
wasm.setup();
const geo = createGeometry(wasm);
const design = designInstrument(spec);
const files = [];
const write = (name, data, label) => {
  fs.writeFileSync(path.join(dir, name), data);
  files.push({ file: name, label, size: Buffer.byteLength(data) });
  console.log(`  ${name}`);
};
// STL, or for a two-colour design also a 3MF and the second colour
const writePart = (stem, item, name, label) => {
  for (const f of partFiles(stem, item, design.spec.decor, name)) write(f.name, f.data, label + (f.name.endsWith('.3mf') ? ', both colours (3MF)' : f.name.endsWith('-colour2.stl') ? ', second colour' : item.inkPrint ? ', main colour' : ''));
};
let tied = null;
if (design.spec.ties?.enabled) tied = geo.buildTiedGroup(design, design.parts);
if (tied) writePart(`${id}-tied`, tied, 'tied', `All tied pieces in one print (${tied.ties} ties)`);
for (const part of design.parts) {
  if (part.ghost) continue;
  const item = geo.buildPart(design, part);
  const { stats } = item;
  if (stats.pieces !== 1) throw new Error(`${part.id} is not one solid`);
  const inTied = tied?.members.includes(part.id);
  writePart(`${id}-${part.id}`, item, part.id, `${part.id.replace(/^(\w)(\D*)(\d*)$/, (m, a, b, n) => a.toUpperCase() + b + (n ? ' ' + n : ''))}${inTied ? ' (single piece, also in the tied print)' : ''}`);
}
write(`${id}-build-sheet.md`, report(design), 'Build sheet');
write(`${id}-design.json`, JSON.stringify(design.spec, null, 2), 'Design (load it in the generator)');

const listFile = path.join(galleryDir, 'gallery.json');
const list = fs.existsSync(listFile) ? JSON.parse(fs.readFileSync(listFile, 'utf8')) : { video: null, flutes: [] };
const old = list.flutes.find((f) => f.id === id);
const s = design.spec;
const entry = {
  id,
  title: title || old?.title || PRESETS[src]?.name || id,
  about: old?.about ?? PRESETS[src]?.about ?? '',
  facts: `${s.key.note}${s.key.octave} · ${s.scale || 'custom'} scale · ${design.notes.length} notes · ${design.totalLength.toFixed(0)} mm${s.head === 'clarinet' ? ' + mouthpiece' : ''}`,
  photos: old?.photos ?? [],
  video: old?.video ?? '',
  printed: old?.printed ?? '',
  design: `${id}-design.json`,
  files,
};
if (old) Object.assign(old, entry);
else list.flutes.push(entry);
fs.writeFileSync(listFile, JSON.stringify(list, null, 2) + '\n');
console.log(`${old ? 'Updated' : 'Added'} "${entry.title}" in web/gallery/gallery.json`);
