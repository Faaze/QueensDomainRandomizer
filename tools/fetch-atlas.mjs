// Downloads the atlas data used by the route/world builders into data/atlas/ so they can run offline.
// Usage (from the QDRoute folder):  node tools/fetch-atlas.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ORIGIN = 'https://queensdomainatlas.com';
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'data', 'atlas');
fs.mkdirSync(OUT, { recursive: true });

async function get(p) {
  const r = await fetch(ORIGIN + p);
  if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

const files = [
  ['/maps/data/atlas.json', 'atlas.json'],
  ['/maps/navigation-raster.js', 'navigation-raster.js'],
];
for (const [src, name] of files) {
  const buf = await get(src);
  fs.writeFileSync(path.join(OUT, name), buf);
  console.log(`saved ${name} (${buf.length} bytes)`);
}
const gz = await get('/maps/data/navigation.bin.gz');
let raw;
try { raw = zlib.gunzipSync(gz); } catch { raw = gz; } // server may already have decoded it
fs.writeFileSync(path.join(OUT, 'navigation.bin'), raw);
console.log(`saved navigation.bin (${raw.length} bytes)`);
console.log('done ->', OUT);
