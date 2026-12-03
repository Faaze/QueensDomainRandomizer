// Writes data/cache/navigation-floor.json from the walkable-floor data (data/atlas/navigation.bin): one polygon per entry,
// flat at its height. tracker/render-maps.py draws it under the level meshes, so terrain that the mesh export does
// not cover (landscape ground such as Umbada's Islet) still shows on the maps.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const D = (...p) => path.join(ROOT, 'data', ...p);
const mod = await import(pathToFileURL(D('atlas', 'navigation-raster.js')).href);
const raw = fs.readFileSync(D('atlas', 'navigation.bin'));
const nav = mod.parseNavigation(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const r = v => Math.round(v);
fs.writeFileSync(D('cache', 'navigation-floor.json'), JSON.stringify({
  counts: Array.from(nav.counts), starts: Array.from(nav.starts), heights: Array.from(nav.heights, r), points: Array.from(nav.points, r) }));
console.log(`navigation: ${nav.n} polygons -> data/cache/navigation-floor.json`);
