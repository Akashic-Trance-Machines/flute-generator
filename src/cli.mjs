#!/usr/bin/env node
// Command line generator:
//   node src/cli.mjs                       -> list presets
//   node src/cli.mjs egyptian-clarinet     -> STL files + report in out/egyptian-clarinet/
//   node src/cli.mjs my-spec.json [outdir] -> same from a spec exported by the web app
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Module from 'manifold-3d';
import { designInstrument } from './design.js';
import { createGeometry, partFiles } from './geometry.js';
import { PRESETS } from './presets.js';
import { report } from './report.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = process.argv[2];
if (!arg) {
  console.log('Presets:');
  for (const [id, p] of Object.entries(PRESETS)) console.log(`  ${id.padEnd(26)} ${p.name}`);
  console.log('\nUsage: node src/cli.mjs <preset | spec.json> [output folder]');
  process.exit(0);
}
let spec;
let id;
if (PRESETS[arg]) {
  spec = PRESETS[arg];
  id = arg;
} else {
  spec = JSON.parse(fs.readFileSync(arg, 'utf8'));
  id = path.basename(arg).replace(/\.json$/i, '');
}
const outDir = path.resolve(process.argv[3] || path.join(root, 'out', id));
fs.mkdirSync(outDir, { recursive: true });

const wasm = await Module();
wasm.setup();
const geo = createGeometry(wasm);
const design = designInstrument(spec);
let failed = false;
const save = (stem, item, name) => {
  for (const f of partFiles(stem, item, design.spec.decor, name)) fs.writeFileSync(path.join(outDir, f.name), f.data);
};
for (const part of design.parts) {
  const item = geo.buildPart(design, part);
  const { stats } = item;
  const file = path.join(outDir, `${id}-${part.id}.stl`);
  save(`${id}-${part.id}`, item, part.id);
  const ok = stats.status.includes('NoError') || stats.status === '0';
  if (!ok || stats.pieces !== 1) failed = true;
  console.log(`${path.basename(file).padEnd(40)} ${stats.size.map((v) => v.toFixed(1)).join(' x ')} mm  ${(stats.volume / 1000).toFixed(1)} cm3  ${stats.triangles} tri  ${stats.pieces === 1 ? 'one solid' : stats.pieces + ' PIECES'}`);
}
if (design.spec.ties?.enabled) {
  const tied = geo.buildTiedGroup(design, design.parts);
  if (tied) {
    const file = path.join(outDir, `${id}-tied.stl`);
    save(`${id}-tied`, tied, 'tied');
    if (tied.stats.pieces !== 1) failed = true;
    console.log(`${path.basename(file).padEnd(40)} ${tied.stats.size.map((v) => v.toFixed(1)).join(' x ')} mm  ${tied.ties} ties  ${tied.stats.pieces === 1 ? 'one solid' : tied.stats.pieces + ' PIECES'}`);
  }
}
fs.writeFileSync(path.join(outDir, `${id}.md`), report(design));
fs.writeFileSync(path.join(outDir, `${id}.json`), JSON.stringify(design.spec, null, 2));
console.log(`\n${report(design)}`);
console.log(`Written to ${outDir}`);
if (failed) process.exitCode = 1;
