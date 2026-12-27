// Tiny static server for the flute generator web app.
//   node server.mjs   ->  http://localhost:5173
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 5173);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.stl': 'model/stl',
  '.3mf': 'model/3mf',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.zip': 'application/zip',
};
// URL prefix -> folder on disk
const mounts = [
  ['/vendor/three/', path.join(root, 'node_modules/three/')],
  ['/vendor/manifold-3d/', path.join(root, 'node_modules/manifold-3d/')],
  ['/src/', path.join(root, 'src/')],
  ['/', path.join(root, 'web/')],
];

http
  .createServer((req, res) => {
    let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/') url = '/index.html';
    for (const [prefix, dir] of mounts) {
      if (!url.startsWith(prefix)) continue;
      const file = path.normalize(path.join(dir, url.slice(prefix.length)));
      if (!file.startsWith(dir)) break; // no escaping the mounted folder
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        fs.createReadStream(file).pipe(res);
        return;
      }
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  })
  .on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(`Port ${port} is already in use: the flute generator is probably running already.`);
      console.log(`Open http://localhost:${port}, or start a second copy with: PORT=${port + 1} npm start`);
      process.exit(0);
    }
    throw err;
  })
  .listen(port, () => console.log(`Flute generator running at http://localhost:${port}`));
