// Movement reachability from the walkable-floor data: how many wind dashes each stop needs, at minimum,
// to reach on foot / by jumping / dropping from a start point. Doors, lifts, ladders and switches are NOT
// modelled (the floor data treats closed doors as open and has no lifts), so treat results as a lower bound
// for dashes, plus "no path" hints where something other than dashing is needed.
//
// Usage: node tools/reach.mjs [area=gr] [startX startY startZ]   (reads data/atlas, data/route.json)
// Export: computeReach(nav, stops, start, opts) for build-route.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const MOVE = {
  STEP: 130,        // cm: neighbouring floor heights within this are walkable (same rule as build-route)
  JUMP_UP: 150,     // cm: highest ledge you can jump up onto
  JUMP_GAP: 600,    // cm: running jump on flat ground (measured 2026-11-26: walk 4.0 m, run 6.0 m)
  DASH_GAP: 750,    // cm: per Wind Dash in a crossing (measured: 5.2 m ground, 6.2 m air + 1.5-2.5 m momentum carry)
  MAX_DASH: 5,
  DROP_MAX: 4000,   // cm: highest drop we assume is survivable / intended
  TOUCH: 15,        // cm: cell bounds closer than this count as touching
  // Drop-then-jump/dash: starting higher than the landing gives extra air time, so extra horizontal reach.
  // extra = AIR_SPEED * (fallTime(JUMP_H + drop) - fallTime(JUMP_H)). Wind dashes hold height between
  // dashes (pause briefly after each), so the fall bonus applies once per crossing. OPTIMISTIC values
  // on purpose (better to over-consider a check than miss one) - calibrate in game.
  AIR_SPEED: 600,   // cm/s horizontal speed while airborne (measured run speed 6.0 m/s)
  GRAVITY: 980,     // cm/s^2 (engine: GravityScale 1.0, JumpZVelocity 480)
  JUMP_H: 120,      // cm: apex of a plain jump (engine 118 cm; measured 1.1-1.2 m)
};
// Movement kits: extra items that change what you can reach (merged over MOVE).
// Cestus (Umbada's shop, 20 Ancient Coins, after the Shrine Guardian): its special attack is an uppercut that
// works as a second jump of about normal jump height, and can be used before/after dashes.
// Glitch tier (player-judged unintended, tight timing): not used for routing or logic. Kept for a future option.
// Pandora lunge-jump: lunge, jump ~0.28 s in; measured ~9.5-10 m vs a 6 m running jump.
export const GLITCH_KITS = {
  Pandora: { JUMP_GAP: 1000 },
  'Cestus & Pandora': { JUMP_UP: 300, JUMP_GAP: 1150, JUMP_H: 300 },
};
export const KITS = {
  // Cestus uppercut: once per jump (measured apex 3.0 m above take-off); the extra air time adds carry
  Cestus: { JUMP_UP: 300, JUMP_GAP: 780, JUMP_H: 300 },
};

export function computeReach(nav, start, opts = {}) {
  const M = { ...MOVE, ...opts };
  const n = nav.n, B = nav.bounds, H = nav.heights, P = nav.points, ST = nav.starts, C = nav.counts;
  const box = opts.box || null; // [x0,y0,z0,x1,y1,z1] limit (cm)
  const use = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const cx = (B[i * 4] + B[i * 4 + 2]) / 2, cy = (B[i * 4 + 1] + B[i * 4 + 3]) / 2;
    use[i] = !box || (cx >= box[0] && cy >= box[1] && H[i] >= box[2] && cx <= box[3] && cy <= box[4] && H[i] <= box[5]) ? 1 : 0;
  }
  // spatial grid
  const G = 1000, grid = new Map();
  for (let i = 0; i < n; i++) if (use[i]) {
    for (let x = Math.floor(B[i * 4] / G); x <= Math.floor(B[i * 4 + 2] / G); x++)
      for (let y = Math.floor(B[i * 4 + 1] / G); y <= Math.floor(B[i * 4 + 3] / G); y++) {
        const k = x + ',' + y; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(i);
      }
  }
  // secret walls: a wall segment (half-width DOOR_W) through the door, facing its opening side (n). Floor links that
  // cross it are cut; a one-way link from the opening side to the back side stands for "open it, walk through".
  const DOOR_W = 260, DOOR_H = 450;
  const doors = (opts.doors || []).filter(d => !box || (d.x >= box[0] - 2000 && d.y >= box[1] - 2000 && d.x <= box[3] + 2000 && d.y <= box[4] + 2000));
  const dgrid = new Map(); const dk = (x, y) => (x + 50000) * 100000 + (y + 50000); for (const d of doors) { const k = dk(Math.floor(d.x / 1000), Math.floor(d.y / 1000)); let a = dgrid.get(k); if (!a) dgrid.set(k, a = []); a.push(d); }
  const ctrX = i => (B[i * 4] + B[i * 4 + 2]) / 2, ctrY = i => (B[i * 4 + 1] + B[i * 4 + 3]) / 2;
  const blocked = (i, j) => {
    if (!doors.length) return false;
    const ax = ctrX(i), ay = ctrY(i), bx = ctrX(j), by = ctrY(j);
    const gx0 = Math.floor(Math.min(ax, bx) / 1000) - 1, gx1 = Math.floor(Math.max(ax, bx) / 1000) + 1, gy0 = Math.floor(Math.min(ay, by) / 1000) - 1, gy1 = Math.floor(Math.max(ay, by) / 1000) + 1;
    for (let x = gx0; x <= gx1; x++) for (let y = gy0; y <= gy1; y++) { const da = dgrid.get(dk(x, y)); if (da) for (const d of da) {
      const sa = (ax - d.x) * d.nx + (ay - d.y) * d.ny, sb = (bx - d.x) * d.nx + (by - d.y) * d.ny;
      if (sa * sb >= 0) continue;
      const t = sa / (sa - sb), qx = ax + t * (bx - ax), qy = ay + t * (by - ay), qz = H[i] + t * (H[j] - H[i]);
      const lat = Math.abs((qx - d.x) * -d.ny + (qy - d.y) * d.nx);
      if (lat <= DOOR_W && Math.abs(qz - d.z) <= DOOR_H) return true;
    } }
    return false;
  };
  // walls from the game's level geometry (tools/geo.mjs): a jump/dash between two floors is cut when every
  // straight line between them at chest height (1 m over each floor, ends pulled 60 cm into their floors) hits a mesh.
  const walls = opts.walls || null;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const wallMemo = new Map(); const Q = 400; // blocked-line memo: nearby cell pairs (4 m grid, 1 m heights) share the answer
  const wallBlocked = (i, j) => {
    if (!walls) return false;
    const Z = 130, IN = 60, cix = ctrX(i), ciy = ctrY(i), cjx = ctrX(j), cjy = ctrY(j);
    const mk = [Math.round(cix / Q), Math.round(ciy / Q), Math.round(H[i] / 100), Math.round(cjx / Q), Math.round(cjy / Q), Math.round(H[j] / 100)].join(',');
    const mv = wallMemo.get(mk); if (mv !== undefined) return mv;
    const res = wallBlockedRaw(i, j, Z, IN); wallMemo.set(mk, res); return res;
  };
  const wallBlockedRaw = (i, j, Z, IN) => {
    const [ci0, ci1] = cen(i), [cj0, cj1] = cen(j);
    const [, q] = polyClosest(i, j);
    const pull = (px, py, cx, cy) => { const d = Math.hypot(cx - px, cy - py); const k = d > 1 ? Math.min(1, IN / d) : 0; return [px + (cx - px) * k, py + (cy - py) * k]; };
    const tries = [[q[0], q[1], q[2], q[3]], [ci0, ci1, q[2], q[3]], [q[0], q[1], cj0, cj1]];
    for (const t of tries) {
      const [ax, ay] = pull(t[0], t[1], ci0, ci1), [bx, by] = pull(t[2], t[3], cj0, cj1);
      // the body's path: rise over the take-off floor, cross at the higher floor's height, fall onto the landing
      const top = Math.max(H[i], H[j]) + Z;
      if (H[i] < H[j] && walls.blocked(ax, ay, H[i] + Z, ax, ay, top)) continue;
      if (walls.blocked(ax, ay, top, bx, by, top)) continue;
      if (H[j] < H[i] && walls.blocked(bx, by, top, bx, by, H[j] + Z)) continue;
      return false;
    }
    return true;
  };
  let wallCuts = 0;
  const gapXY = (i, j) => Math.hypot(Math.max(B[j * 4] - B[i * 4 + 2], B[i * 4] - B[j * 4 + 2], 0), Math.max(B[j * 4 + 1] - B[i * 4 + 3], B[i * 4 + 1] - B[j * 4 + 3], 0));

  // exact floor polygons (not their bounding boxes): closest points between two cells, and the cell centroid
  const cen = i => { let x = 0, y = 0; for (let k = 0; k < C[i]; k++) { x += P[(ST[i] + k) * 2]; y += P[(ST[i] + k) * 2 + 1]; } return [x / C[i], y / C[i]]; };
  const segClosest = (ax, ay, bx, by, cx, cy, dx, dy) => { // closest points between segments AB and CD (2D)
    const ux = bx - ax, uy = by - ay, vx = dx - cx, vy = dy - cy, wx = ax - cx, wy = ay - cy;
    const a = ux * ux + uy * uy, b = ux * vx + uy * vy, c = vx * vx + vy * vy, d = ux * wx + uy * wy, e = vx * wx + vy * wy, D = a * c - b * b;
    let sN, sD = D, tN, tD = D;
    if (D < 1e-9) { sN = 0; sD = 1; tN = e; tD = c; } else { sN = b * e - c * d; tN = a * e - b * d; if (sN < 0) { sN = 0; tN = e; tD = c; } else if (sN > sD) { sN = sD; tN = e + b; tD = c; } }
    if (tN < 0) { tN = 0; if (-d < 0) sN = 0; else if (-d > a) sN = sD; else { sN = -d; sD = a; } } else if (tN > tD) { tN = tD; if (-d + b < 0) sN = 0; else if (-d + b > a) sN = sD; else { sN = -d + b; sD = a; } }
    const sc = Math.abs(sN) < 1e-9 ? 0 : sN / sD, tc = Math.abs(tN) < 1e-9 ? 0 : tN / tD;
    return [ax + sc * ux, ay + sc * uy, cx + tc * vx, cy + tc * vy];
  };
  const polyClosest = (i, j) => { let best = null, bd = Infinity;
    for (let a = 0; a < C[i]; a++) { const a0 = (ST[i] + a) * 2, a1 = (ST[i] + (a + 1) % C[i]) * 2;
      for (let b = 0; b < C[j]; b++) { const b0 = (ST[j] + b) * 2, b1 = (ST[j] + (b + 1) % C[j]) * 2;
        const q = segClosest(P[a0], P[a0 + 1], P[a1], P[a1 + 1], P[b0], P[b0 + 1], P[b1], P[b1 + 1]); const d = Math.hypot(q[2] - q[0], q[3] - q[1]);
        if (d < bd) { bd = d; best = q; } } }
    return [bd, best]; };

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
  // 1. walkable components
  const par = new Int32Array(n).map((_, i) => i);
  const f = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (const arr of grid.values()) for (let u = 0; u < arr.length; u++) for (let v = u + 1; v < arr.length; v++) {
    const i = arr[u], j = arr[v];
    if (Math.abs(H[i] - H[j]) > M.STEP) continue;
    if (gapXY(i, j) <= M.TOUCH && !blocked(i, j)) { const a = f(i), b = f(j); if (a !== b) par[a] = b; }
  }
  // 2. component edges, built once for every movement variant (base + kits): cost = dashes needed
  //    (directed: you can always drop, only jump up a little)
  const VARS = (opts.variants || [{}]).map(v => ({ ...M, ...v }));
  // Jump physics: launch speed from the apex height; air time to land dz higher (negative = drop):
  // t = (vz + sqrt(vz^2 - 2 g dz)) / g. A target above the apex but within JUMP_UP (ledge catch) gets apex time only.
  // Flat ground: 0.98 s x 6 m/s = 5.9 m (measured running jump 6.0 m); a ledge 0.6 m higher: ~5 m.
  const airTime = (dz, V) => { const vz = Math.sqrt(2 * V.GRAVITY * V.JUMP_H); const d = vz * vz - 2 * V.GRAVITY * dz; return (vz + Math.sqrt(Math.max(0, d))) / V.GRAVITY; };
  const jumpReach = (dz, V) => V.AIR_SPEED * airTime(dz, V);
  const R = Math.max(...VARS.map(V => jumpReach(-V.DROP_MAX, V) + V.MAX_DASH * V.DASH_GAP)), rb = Math.ceil(R / G);
  const maxUp = Math.max(...VARS.map(V => V.JUMP_UP));
  const edgesV = VARS.map(() => new Map()); // per variant: compA -> Map(compB -> cost)
  const witV = VARS.map(() => new Map()); // per variant: 'a,b' -> [cell i, cell j, kind] of the best link (for explanations)
  const addEdgeV = (vi, a, b, c, w) => { const E = edgesV[vi]; let m = E.get(a); if (!m) E.set(a, m = new Map()); const o = m.get(b); if (o === undefined || c < o) { m.set(b, c); if (w) witV[vi].set(a + ',' + b, w); } };
  const seen = new Set();
  for (let i = 0; i < n; i++) if (use[i]) {
    const ci = f(i);
    const gx0 = Math.floor(B[i * 4] / G) - rb, gx1 = Math.floor(B[i * 4 + 2] / G) + rb;
    const gy0 = Math.floor(B[i * 4 + 1] / G) - rb, gy1 = Math.floor(B[i * 4 + 3] / G) + rb;
    seen.clear();
    for (let x = gx0; x <= gx1; x++) for (let y = gy0; y <= gy1; y++) for (const j of grid.get(x + ',' + y) || []) {
      if (seen.has(j)) continue; seen.add(j);
      const cj = f(j); if (cj === ci) continue;
      const dz = H[j] - H[i];
      if (dz > maxUp || dz < -M.DROP_MAX) continue;
      const g = gapXY(i, j);
      if (g > R) continue;
      if (blocked(i, j) || roofed(i, j)) continue;
      // costs first (cheap); the wall test only runs when this pair would improve some variant's link
      let useful = false; const costs = [];
      for (let vi = 0; vi < VARS.length; vi++) {
        const V = VARS[vi]; if (dz > V.JUMP_UP) { costs.push(-1); continue; }
        const reach0 = jumpReach(dz, V);
        const cost = g <= reach0 ? 0 : Math.ceil((g - reach0) / V.DASH_GAP);
        if (cost > V.MAX_DASH) { costs.push(-1); continue; }
        costs.push(cost);
        const o = edgesV[vi].get(ci)?.get(cj); if (o === undefined || cost < o) useful = true;
      }
      if (!useful) continue;
      if (walls) { // exact polygon gap (bounding boxes understate it), then the wall test
        const g2 = polyClosest(i, j)[0]; useful = false;
        for (let vi = 0; vi < VARS.length; vi++) { if (costs[vi] < 0) continue; const V = VARS[vi], reach0 = jumpReach(dz, V);
          const c2 = g2 <= reach0 ? 0 : Math.ceil((g2 - reach0) / V.DASH_GAP); costs[vi] = c2 > V.MAX_DASH ? -1 : c2;
          if (costs[vi] >= 0) { const o = edgesV[vi].get(ci)?.get(cj); if (o === undefined || costs[vi] < o) useful = true; } }
        if (!useful) continue;
        if (wallBlocked(i, j)) { wallCuts++; continue; }
      }
      for (let vi = 0; vi < VARS.length; vi++) if (costs[vi] >= 0) addEdgeV(vi, ci, cj, costs[vi], [i, j, 'jump/drop']);
    }
  }
  // 2b. known connectors (lifts, elevators, lever doors…): links between two points, free to use
  let linked = 0;
  const doorLinks = doors.filter(d => !d.locked).map(d => ({ a: [d.x + d.nx * 200, d.y + d.ny * 200, d.z], b: [d.x - d.nx * 200, d.y - d.ny * 200, d.z], cost: 0, door: true, twoWay: !!d.twoWay }));
  for (const L of [...(opts.links || []), ...doorLinks]) {
    const ca = nearestCell(L.a), cb = nearestCell(L.b);
    if (ca < 0 || cb < 0) continue;
    const A = f(ca), Bc = f(cb); if (A === Bc) continue;
    for (let vi = 0; vi < VARS.length; vi++) { addEdgeV(vi, A, Bc, L.cost || 0, [ca, cb, L.door ? 'door' : 'connector ' + (L.kind || L.note || '')]); if (L.twoWay) addEdgeV(vi, Bc, A, L.cost || 0, [cb, ca, L.door ? 'door' : 'connector ' + (L.kind || L.note || '')]); }
    linked++;
  }
  // 3. minimax path from the start component(s): fewest dashes needed at the hardest step
  const starts = Array.isArray(start[0]) ? start : [start]; // one point or several (save points of the area)
  const results = VARS.map((V, vi) => {
    const edges = edgesV[vi], best = new Map(), parent = new Map();
    const buckets = Array.from({ length: V.MAX_DASH + 1 }, () => []);
    for (const p0 of starts) { const c0 = nearestCell(p0); if (c0 >= 0) { const s0 = f(c0); if (!best.has(s0)) { best.set(s0, 0); buckets[0].push(s0); } } }
    for (let d = 0; d <= V.MAX_DASH; d++) while (buckets[d].length) {
      const c = buckets[d].pop(); if (best.get(c) !== d) continue;
      for (const [nb, cost] of edges.get(c) || []) {
        const nd = Math.max(d, cost);
        if (!best.has(nb) || nd < best.get(nb)) { best.set(nb, nd); parent.set(nb, c); buckets[nd].push(nb); }
      }
    }
    return {
      dashesTo(p) { const c = nearestCell(p); if (c < 0) return { dashes: null, why: 'no floor near this point' }; const d = best.get(f(c)); return d === undefined ? { dashes: null, why: 'no walk/jump/dash path (lift, ladder, door or climb?)' } : { dashes: d }; },
      linked, reachable: best.size, wallCuts,
      edgesInto(p) { const c = nearestCell(p); if (c < 0) return []; const k = f(c), out = [];
        for (const [a, m] of edges) if (m.has(k)) { const w = witV[vi].get(a + ',' + k) || []; out.push({ cost: m.get(k), kind: w[2], from: w[0] !== undefined ? [Math.round(ctrX(w[0])), Math.round(ctrY(w[0])), Math.round(H[w[0]])] : null, reachable: best.has(a) }); }
        return out; },
      pathTo(p) { const c = nearestCell(p); if (c < 0) return null; let k = f(c); if (!best.has(k)) return null; const hops = [];
        while (parent.has(k)) { const pk = parent.get(k); const w = witV[vi].get(pk + ',' + k) || []; const [i, j, kind] = w;
          hops.unshift({ kind, cost: edges.get(pk)?.get(k), from: i !== undefined ? [Math.round(ctrX(i)), Math.round(ctrY(i)), Math.round(H[i])] : null, to: j !== undefined ? [Math.round(ctrX(j)), Math.round(ctrY(j)), Math.round(H[j])] : null }); k = pk; }
        return hops; },
      components: new Set(Array.from({ length: n }, (_, i) => use[i] ? f(i) : -1)).size - 1,
    };
  });
  return opts.variants ? results : results[0];
  function nearestCell(p) {
    let bi = -1, bd = Infinity; const gx = Math.floor(p[0] / G), gy = Math.floor(p[1] / G);
    for (let x = gx - 2; x <= gx + 2; x++) for (let y = gy - 2; y <= gy + 2; y++) for (const i of grid.get(x + ',' + y) || []) {
      const dxy = Math.hypot(Math.max(B[i * 4] - p[0], 0, p[0] - B[i * 4 + 2]), Math.max(B[i * 4 + 1] - p[1], 0, p[1] - B[i * 4 + 3]));
      const dz = p[2] - H[i]; if (dz < -200 || dz > 600) continue;
      const d = dxy + Math.abs(dz) * 0.5; if (d < bd) { bd = d; bi = i; }
    }
    return bi;
  }

}

// ---------- CLI ----------
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const D = (...p) => path.join(ROOT, 'data', ...p);
  const areaKey = process.argv[2] || 'gr';
  const start = process.argv.length >= 6 ? process.argv.slice(3, 6).map(Number) : [4719, 2645, 373]; // knight camp
  const mod = await import(pathToFileURL(D('atlas', 'navigation-raster.js')).href);
  const raw = fs.readFileSync(D('atlas', 'navigation.bin'));
  const nav = mod.parseNavigation(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const route = JSON.parse(fs.readFileSync(D('route.json'), 'utf8'));
  const area = route.areas.find(a => a.key === areaKey);
  const xs = area.stops.map(s => s.x), ys = area.stops.map(s => s.y), zs = area.stops.map(s => s.z);
  const box = [Math.min(...xs, start[0]) - 8000, Math.min(...ys, start[1]) - 8000, Math.min(...zs, start[2]) - 6000, Math.max(...xs, start[0]) + 8000, Math.max(...ys, start[1]) + 8000, Math.max(...zs, start[2]) + 6000];
  const t0 = Date.now();
  const r = computeReach(nav, start, { box });
  console.log(`[reach] ${area.name}: ${r.components} floor groups, ${r.reachable} reachable from start, ${Date.now() - t0} ms`);
  const tally = {};
  for (const s of area.stops) {
    const q = r.dashesTo([s.x, s.y, s.z]);
    const k = q.dashes === null ? 'no path' : q.dashes + ' dash';
    tally[k] = (tally[k] || 0) + 1;
    console.log(`${String(s.n).padStart(3)}  ${(q.dashes === null ? '—' : q.dashes).toString().padStart(2)}  ${s.label.slice(0, 60)}${q.why ? '  [' + q.why + ']' : ''}`);
  }
  console.log('[reach] ' + Object.entries(tally).map(([k, v]) => `${k}: ${v}`).join(', '));
}
