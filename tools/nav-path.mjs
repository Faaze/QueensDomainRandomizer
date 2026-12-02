// Walkable cell path (floor model, no jumps) between two points: prints waypoints every ~10 m.
// usage: node tools/nav-path.mjs x,y,z x,y,z [--block=x,y,z,r ...]
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { MOVE } from './reach.mjs';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const D = (...p) => path.join(ROOT, 'data', ...p);
const mod = await import(pathToFileURL(D('atlas', 'navigation-raster.js')).href);
const raw = fs.readFileSync(D('atlas', 'navigation.bin'));
const nav = mod.parseNavigation(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const [A, Bp] = process.argv.slice(2, 4).map(s => s.split(',').map(Number));
const blocks = process.argv.slice(4).filter(a => a.startsWith('--block=')).map(a => a.slice(8).split(',').map(Number)); // x,y,z,r: no cell centre within r (closed door)
const n = nav.n, B = nav.bounds, H = nav.heights, G = 1000, grid = new Map();
const box = [Math.min(A[0], Bp[0]) - 15000, Math.min(A[1], Bp[1]) - 15000, Math.max(A[0], Bp[0]) + 15000, Math.max(A[1], Bp[1]) + 15000];
for (let i = 0; i < n; i++) { const cx = (B[i*4]+B[i*4+2])/2, cy = (B[i*4+1]+B[i*4+3])/2; if (cx < box[0] || cy < box[1] || cx > box[2] || cy > box[3]) continue;
  for (let x = Math.floor(B[i*4]/G); x <= Math.floor(B[i*4+2]/G); x++) for (let y = Math.floor(B[i*4+1]/G); y <= Math.floor(B[i*4+3]/G); y++) { const k = x+','+y; (grid.get(k) || grid.set(k, []).get(k)).push(i); } }
const gap = (i, j) => Math.hypot(Math.max(B[j*4]-B[i*4+2], B[i*4]-B[j*4+2], 0), Math.max(B[j*4+1]-B[i*4+3], B[i*4+1]-B[j*4+3], 0));
const near = p => { let bi = -1, bd = Infinity; const gx = Math.floor(p[0]/G), gy = Math.floor(p[1]/G);
  for (let x = gx-2; x <= gx+2; x++) for (let y = gy-2; y <= gy+2; y++) for (const i of grid.get(x+','+y) || []) {
    const dxy = Math.hypot(Math.max(B[i*4]-p[0], 0, p[0]-B[i*4+2]), Math.max(B[i*4+1]-p[1], 0, p[1]-B[i*4+3])); const dz = p[2]-H[i]; if (dz < -200 || dz > 600) continue;
    const d = dxy + Math.abs(dz)*0.5; if (d < bd) { bd = d; bi = i; } } return bi; };
const s = near(A), t = near(Bp); const prev = new Map([[s, -1]]); const q = [s];
while (q.length) { const i = q.shift(); if (i === t) break;
  for (let x = Math.floor(B[i*4]/G)-1; x <= Math.floor(B[i*4+2]/G)+1; x++) for (let y = Math.floor(B[i*4+1]/G)-1; y <= Math.floor(B[i*4+3]/G)+1; y++) for (const j of grid.get(x+','+y) || []) {
    if (prev.has(j)) continue; { const cx = (B[j*4]+B[j*4+2])/2, cy = (B[j*4+1]+B[j*4+3])/2; if (blocks.some(b => Math.hypot(cx-b[0], cy-b[1]) < b[3] && Math.abs(H[j]-b[2]) < 400)) continue; } if (Math.abs(H[i]-H[j]) > MOVE.STEP || gap(i, j) > MOVE.TOUCH) continue; prev.set(j, i); q.push(j); } }
if (!prev.has(t)) { console.log('no walk path'); process.exit(); }
const pts = []; for (let c = t; c !== -1; c = prev.get(c)) pts.push([Math.round((B[c*4]+B[c*4+2])/2), Math.round((B[c*4+1]+B[c*4+3])/2), Math.round(H[c])]);
pts.reverse(); let last = null;
for (const p of pts) if (!last || Math.hypot(p[0]-last[0], p[1]-last[1], p[2]-last[2]) > 1000) { console.log(p.join(',')); last = p; }
console.log(pts[pts.length-1].join(','), '(end)');
