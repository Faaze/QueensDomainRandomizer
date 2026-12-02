// Explain the floor model's route to given points: prints each hop (walk group -> walk group) with the jump/dash gap.
// usage: node tools/reach-explain.mjs <area> x,y,z [x,y,z ...]
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { MOVE } from './reach.mjs';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const D = (...p) => path.join(ROOT, 'data', ...p);
const mod = await import(pathToFileURL(D('atlas', 'navigation-raster.js')).href);
const raw = fs.readFileSync(D('atlas', 'navigation.bin'));
const nav = mod.parseNavigation(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const areaKey = process.argv[2];
const targets = process.argv.slice(3).map(s => s.split(',').map(Number));
const A = JSON.parse(fs.readFileSync(D('atlas', 'atlas.json'), 'utf8'));
const saves = (A.markers || []).filter(m => (m.category === 'monument' || m.category === 'altar') && m.region === areaKey && m.pos).map(m => [m.pos, m.label]);
const starts = process.env.FROM ? [[process.env.FROM.split(',').map(Number), 'your position']] : [[[4719, 2645, 373], 'Knight camp (route start)'], ...saves];
const links = [];
for (const f of ['connectors.json', 'connectors.learned.json', 'connectors.census.json', 'connectors.pak.json']) { const fp = path.join(ROOT, 'logic', f); if (fs.existsSync(fp)) for (const L of JSON.parse(fs.readFileSync(fp, 'utf8')).links || []) if (L.a && L.b) links.push(L); }
const M = MOVE, n = nav.n, B = nav.bounds, H = nav.heights;
const pts = [...targets, ...starts.map(s => s[0])];
const box = [Math.min(...pts.map(p => p[0])) - 8000, Math.min(...pts.map(p => p[1])) - 8000, Math.min(...pts.map(p => p[2])) - 6000, Math.max(...pts.map(p => p[0])) + 8000, Math.max(...pts.map(p => p[1])) + 8000, Math.max(...pts.map(p => p[2])) + 6000];
const use = new Uint8Array(n);
for (let i = 0; i < n; i++) { const cx = (B[i*4]+B[i*4+2])/2, cy = (B[i*4+1]+B[i*4+3])/2; use[i] = cx>=box[0]&&cy>=box[1]&&H[i]>=box[2]&&cx<=box[3]&&cy<=box[4]&&H[i]<=box[5] ? 1 : 0; }
const G = 1000, grid = new Map();
for (let i = 0; i < n; i++) if (use[i]) for (let x = Math.floor(B[i*4]/G); x <= Math.floor(B[i*4+2]/G); x++) for (let y = Math.floor(B[i*4+1]/G); y <= Math.floor(B[i*4+3]/G); y++) { const k = x+','+y; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(i); }
const doors = [];
if (!process.env.NODOORS) { const mp = D('probe', 'mechanisms.json');
  if (fs.existsSync(mp)) { for (const [lv, recs] of Object.entries(JSON.parse(fs.readFileSync(mp, 'utf8')).levels || {})) for (const r of recs)
      if (r.cat === 'door' && (r.chain || []).includes('SecretWall_C') && !(r.props || {}).ActivatableMode) { const y = (r.yaw || 0) * Math.PI / 180; doors.push({ x: r.x, y: r.y, z: r.z, nx: Math.cos(y), ny: Math.sin(y), name: lv + '/' + r.actor, twoWay: !(r.props || {}).OneSided, locked: (r.keys || []).length > 0 }); } }
  else for (const l of fs.readFileSync(D('probe', 'gates_census.tsv'), 'utf8').split(/\r?\n/).slice(1)) { const c = l.split('\t'); if (c[0] === 'door' && c[8] !== 'true') doors.push({ x: +c[3], y: +c[4], z: +c[5], nx: +c[6], ny: +c[7], name: c[1] + '/' + c[2], twoWay: c[9] === 'false' }); } }
const dgrid = new Map(); for (const d of doors) { const k = Math.floor(d.x / 1000) + ',' + Math.floor(d.y / 1000); let a = dgrid.get(k); if (!a) dgrid.set(k, a = []); a.push(d); }
const cX = i => (B[i*4]+B[i*4+2])/2, cY = i => (B[i*4+1]+B[i*4+3])/2;
const blocked = (i, j) => { const ax = cX(i), ay = cY(i), bx = cX(j), by = cY(j);
  for (let x = Math.floor(Math.min(ax,bx)/1000)-1; x <= Math.floor(Math.max(ax,bx)/1000)+1; x++) for (let y = Math.floor(Math.min(ay,by)/1000)-1; y <= Math.floor(Math.max(ay,by)/1000)+1; y++) for (const d of dgrid.get(x+','+y) || []) {
    const sa = (ax-d.x)*d.nx + (ay-d.y)*d.ny, sb = (bx-d.x)*d.nx + (by-d.y)*d.ny; if (sa*sb >= 0) continue;
    const t = sa/(sa-sb), qx = ax+t*(bx-ax), qy = ay+t*(by-ay), qz = H[i]+t*(H[j]-H[i]);
    if (Math.abs((qx-d.x)*-d.ny + (qy-d.y)*d.nx) <= 260 && Math.abs(qz-d.z) <= 450) return true; }
  return false; };
const gapXY = (i, j) => Math.hypot(Math.max(B[j*4]-B[i*4+2], B[i*4]-B[j*4+2], 0), Math.max(B[j*4+1]-B[i*4+3], B[i*4+1]-B[j*4+3], 0));

  // roofs: the lowest floor directly above each cell (its centre under that floor's footprint, >2 m higher).
  // Dropping or jumping onto a cell is impossible if a roof sits between the landing and the take-off height
  // (e.g. a cave under a plateau: you can't fall through the plateau into it).
  const roofAbove = new Float64Array(n).fill(Infinity);
  for (const arr of grid.values()) for (const a of arr) { const cx = (B[a*4]+B[a*4+2])/2, cy = (B[a*4+1]+B[a*4+3])/2;
    for (const k of arr) if (k !== a && H[k] > H[a] + 200 && H[k] < roofAbove[a] && cx >= B[k*4] && cx <= B[k*4+2] && cy >= B[k*4+1] && cy <= B[k*4+3]) roofAbove[a] = H[k]; }
  const covered = c => roofAbove[c] - H[c] < 3000; // a floor within 30 m overhead: inside a cave / building / overhang
  // a real drop (> 3 m) from open ground into a covered spot means passing a wall or roof edge: not trusted
  // (a 'dropped into a covered spot' rule was tried and rejected: it cut the real Verdant Hollow drop entrances)
  // Roof rules were tried and rejected (2026-11-27): they cut real drops in multi-level caves (Forgotten Dungeon ->
  // Verdant Hollow). Ceilings need real collision data (in-game traces), not floor-overlap guesses.
  const roofed = () => false;
const par = new Int32Array(n).map((_, i) => i); const f = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
for (const arr of grid.values()) for (let u = 0; u < arr.length; u++) for (let v = u+1; v < arr.length; v++) { const i = arr[u], j = arr[v]; if (Math.abs(H[i]-H[j]) > M.STEP) continue; if (gapXY(i, j) <= M.TOUCH && !blocked(i, j)) { const a = f(i), b = f(j); if (a !== b) par[a] = b; } }
const airTime = dz => { const vz = Math.sqrt(2*M.GRAVITY*M.JUMP_H); const d = vz*vz - 2*M.GRAVITY*dz; return (vz + Math.sqrt(Math.max(0, d)))/M.GRAVITY; };
const jumpReach = dz => M.AIR_SPEED * airTime(dz);
const R = jumpReach(-M.DROP_MAX) + M.MAX_DASH*M.DASH_GAP, rb = Math.ceil(R/G);
const edges = new Map(); // comp -> Map(comp -> {cost, i, j, g, dz})
const add = (a, b, e) => { let m = edges.get(a); if (!m) edges.set(a, m = new Map()); const o = m.get(b); if (!o || e.cost < o.cost || (e.cost === o.cost && e.g < o.g)) m.set(b, e); };
const seen = new Set();
for (let i = 0; i < n; i++) if (use[i]) {
  const ci = f(i); seen.clear();
  for (let x = Math.floor(B[i*4]/G)-rb; x <= Math.floor(B[i*4+2]/G)+rb; x++) for (let y = Math.floor(B[i*4+1]/G)-rb; y <= Math.floor(B[i*4+3]/G)+rb; y++) for (const j of grid.get(x+','+y) || []) {
    if (seen.has(j)) continue; seen.add(j); const cj = f(j); if (cj === ci) continue;
    const dz = H[j]-H[i]; if (dz > M.JUMP_UP || dz < -M.DROP_MAX) continue;
    const g = gapXY(i, j); if (g > R) continue; if (blocked(i, j) || roofed(i, j)) continue;
    const r0 = jumpReach(dz); const cost = g <= r0 ? 0 : Math.ceil((g - r0)/M.DASH_GAP);
    if (cost <= M.MAX_DASH) add(ci, cj, { cost, i, j, g, dz, kind: 'jump' });
  }
}
function nearestCell(p) { let bi = -1, bd = Infinity; const gx = Math.floor(p[0]/G), gy = Math.floor(p[1]/G);
  for (let x = gx-2; x <= gx+2; x++) for (let y = gy-2; y <= gy+2; y++) for (const i of grid.get(x+','+y) || []) {
    const dxy = Math.hypot(Math.max(B[i*4]-p[0], 0, p[0]-B[i*4+2]), Math.max(B[i*4+1]-p[1], 0, p[1]-B[i*4+3])); const dz = p[2]-H[i]; if (dz < -200 || dz > 600) continue;
    const d = dxy + Math.abs(dz)*0.5; if (d < bd) { bd = d; bi = i; } } return bi; }
for (const d of doors) if (!d.locked) links.push({ a: [d.x + d.nx*200, d.y + d.ny*200, d.z], b: [d.x - d.nx*200, d.y - d.ny*200, d.z], kind: (d.twoWay ? 'open two-way door ' : 'open one-way door ') + d.name, twoWay: d.twoWay });
for (const L of links) { const ca = nearestCell(L.a), cb = nearestCell(L.b); if (ca < 0 || cb < 0) continue; const a = f(ca), b = f(cb); if (a === b) continue;
  add(a, b, { cost: L.cost || 0, i: ca, j: cb, g: 0, dz: H[cb]-H[ca], kind: 'connector: ' + (L.kind || L.note || 'link') }); if (L.twoWay) add(b, a, { cost: L.cost || 0, i: cb, j: ca, g: 0, dz: H[ca]-H[cb], kind: 'connector: ' + (L.kind || 'link') }); }
// minimax Dijkstra with parents; tie-break on fewer hops
const best = new Map(), hops = new Map(), from = new Map(), startName = new Map();
const buckets = Array.from({ length: M.MAX_DASH+1 }, () => []);
for (const [p, name] of starts) { const c = nearestCell(p); if (c < 0) continue; const s = f(c); if (!best.has(s)) { best.set(s, 0); hops.set(s, 0); startName.set(s, name); buckets[0].push(s); } }
for (let d = 0; d <= M.MAX_DASH; d++) { let q = buckets[d]; while (q.length) { q.sort((a, b) => hops.get(b) - hops.get(a)); const c = q.pop(); if (best.get(c) !== d) continue;
  for (const [nb, e] of edges.get(c) || []) { const nd = Math.max(d, e.cost); const nh = hops.get(c)+1;
    if (!best.has(nb) || nd < best.get(nb) || (nd === best.get(nb) && nh < hops.get(nb))) { best.set(nb, nd); hops.set(nb, nh); from.set(nb, [c, e]); buckets[nd].push(nb); } } } }
const ctr = i => [Math.round((B[i*4]+B[i*4+2])/2), Math.round((B[i*4+1]+B[i*4+3])/2), Math.round(H[i])];
for (const t of targets) {
  const c = nearestCell(t); if (c < 0) { console.log('target', t, ': no floor near it'); continue; }
  let comp = f(c); console.log(`\n=== target ${t.join(',')}: ${best.has(comp) ? best.get(comp) + ' dash(es) needed' : 'NOT reachable'}`);
  const chain = []; while (from.has(comp)) { const [p, e] = from.get(comp); chain.push(e); comp = p; }
  console.log('start: ' + (startName.get(comp) || '?'));
  for (const e of chain.reverse()) {
    if (e.kind === 'jump' && e.cost === 0 && e.dz < -300) console.log(`  drop ${Math.round(-e.dz/100)} m: ${ctr(e.i)} -> ${ctr(e.j)} (gap ${Math.round(e.g/100*10)/10} m)`);
    else if (e.kind === 'jump') console.log(`  ${e.cost ? e.cost + ' DASH' : 'jump'}: ${ctr(e.i)} -> ${ctr(e.j)}  gap ${Math.round(e.g/10)/10} m, ${e.dz >= 0 ? 'up' : 'down'} ${Math.abs(Math.round(e.dz/10)/10)} m`);
    else console.log(`  ${e.kind}: ${ctr(e.i)} -> ${ctr(e.j)}`);
  }
}
