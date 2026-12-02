// Builds the Level 1 3D world for the viewer from cached atlas data + our census.
// Inputs (relative to the QDRoute folder):
//   data/atlas/atlas.json, data/atlas/navigation-raster.js, data/atlas/navigation.bin   (node tools/fetch-atlas.mjs)
//   data/route.json                     (node tools/build-route.mjs)          - optional
//   data/probe/locations_census.tsv     (in-game census)                      - optional
// Outputs: data/world/index.json, data/world/<area>.floor.bin, data/world/pins.json
// Usage: node tools/build-world.mjs [QDRouteFolder]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.argv[2] || path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const D = (...p) => path.join(ROOT, 'data', ...p);
const log = (...a) => console.log('[build-world]', ...a);

const AREAS = [
  ['gr', 'Isle of Neasied'], ['aqr', 'Obmuer Temple'], ['lib', 'Tower of Knowledge'], ['maus', 'Deimpo Mausoleum'],
  ['au-droptunnel', 'Ventilation Shaft'], ['au', 'Ancient World'], ['cs', 'Siraatsu Castle'], ['ros', 'Record of Sin'],
  ['sg', 'Petrified Garden'], ['frs', 'Verdant Hollow'], ['swamp', 'Rotting Cavern'], ['prison', 'Forgotten Dungeon'],
  ['sz', 'Underworld'], ['umbada', "Umbada's Islet"],
];
const XY_MARGIN = 2500, Z_BELOW = 1500, Z_ABOVE = 2500; // cm around the area's collectibles
const SKIRT = 150;                                      // cm: vertical face under every floor edge (ledges read as walls)

// ---------- load ----------
const atlas = JSON.parse(fs.readFileSync(D('atlas', 'atlas.json'), 'utf8'));
const mod = await import(pathToFileURL(D('atlas', 'navigation-raster.js')).href);
const raw = fs.readFileSync(D('atlas', 'navigation.bin'));
const nav = mod.parseNavigation(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const n = nav.n, B = nav.bounds, H = nav.heights, P = nav.points, ST = nav.starts, C = nav.counts;
log(`nav cells: ${n}`);

const markers = atlas.markers || [];
const collect = markers.filter(m => /^collect/.test(m.id) && Array.isArray(m.pos));

// ---------- area boxes from their collectibles ----------
const routeForBoxes = (() => { try { return JSON.parse(fs.readFileSync(D('route.json'), 'utf8')); } catch { return null; } })();
const routeStopsOf = key => { const a = routeForBoxes && (routeForBoxes.areas || []).find(x => x.key === key); return a ? a.stops.filter(s => !s.mastery && Number.isFinite(s.x)).map(s => ({ pos: [s.x, s.y, s.z] })) : []; };
const areas = [];
for (const [key, name] of AREAS) {
  // the area's box covers its atlas collectibles AND the route's stops for that area (the route moves some stops
  // between areas, e.g. all of 740_SZ_Prison into the Forgotten Dungeon, so the atlas region alone is too small)
  const its = [...collect.filter(m => m.region === key), ...routeStopsOf(key)];
  if (!its.length) { log(`area ${key}: no markers, skipped`); continue; }
  let x0 = 1e12, y0 = 1e12, z0 = 1e12, x1 = -1e12, y1 = -1e12, z1 = -1e12;
  for (const m of its) {
    const [x, y, z = 0] = m.pos;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z);
    x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
  }
  areas.push({ key, name, box: [x0 - XY_MARGIN, y0 - XY_MARGIN, z0 - Z_BELOW, x1 + XY_MARGIN, y1 + XY_MARGIN, z1 + Z_ABOVE], markers: its.length });
}
const inBox = (b, x, y, z) => x >= b[0] && y >= b[1] && z >= b[2] && x <= b[3] && y <= b[4] && z <= b[5];

// ---------- triangulation (ear clipping; nav polygons may be concave) ----------
function triangulate(xs, ys) {
  const m = xs.length; if (m < 3) return [];
  let area = 0; for (let i = 0, j = m - 1; i < m; j = i++) area += xs[j] * ys[i] - xs[i] * ys[j];
  const idx = []; for (let i = 0; i < m; i++) idx.push(area > 0 ? i : m - 1 - i);
  const out = []; let guard = 0;
  const cross = (a, b, c) => (xs[b] - xs[a]) * (ys[c] - ys[a]) - (ys[b] - ys[a]) * (xs[c] - xs[a]);
  const inside = (a, b, c, p) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  while (idx.length > 3 && guard++ < 10000) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cross(a, b, c) <= 0) continue;
      let ok = true;
      for (const p of idx) if (p !== a && p !== b && p !== c && inside(a, b, c, p)) { ok = false; break; }
      if (!ok) continue;
      out.push(a, b, c); idx.splice(i, 1); clipped = true; break;
    }
    if (!clipped) break; // degenerate: fall back to a fan for the rest
  }
  if (idx.length >= 3) for (let i = 1; i + 1 < idx.length; i++) out.push(idx[0], idx[i], idx[i + 1]);
  return out;
}

// ---------- build per-area meshes ----------
// Coordinates: Unreal cm (X, Y, Z) -> three.js metres (X, Z, Y). Vertex layout: x, y, z (Float32).
fs.mkdirSync(D('world'), { recursive: true });
const perArea = new Map(areas.map(a => [a.key, []]));
let assigned = 0;
// Smoothing: nav cells are flat steps; a corner shared by neighbouring cells within a walkable step (SMOOTH_STEP) takes the
// average of their heights, so ramps and slopes render as continuous surfaces. Edges shared that way get no skirt.
// Real ledges (bigger height jumps) keep their vertical skirt. RAW_FLOOR=1 turns this off.
const SMOOTH = !process.env.RAW_FLOOR, SMOOTH_STEP = 120, Q = 5; // cm
const vkey = (x, y) => Math.round(x / Q) + ',' + Math.round(y / Q);
const inAnyBox = i => { const cx = (B[i * 4] + B[i * 4 + 2]) / 2, cy = (B[i * 4 + 1] + B[i * 4 + 3]) / 2; return areas.some(a => inBox(a.box, cx, cy, H[i])); };
const vmap = new Map(), emap = new Map();
if (SMOOTH) for (let i = 0; i < n; i++) {
  if (!inAnyBox(i)) continue;
  const s0 = ST[i] * 2, c = C[i];
  for (let k = 0; k < c; k++) {
    const ka = vkey(P[s0 + k * 2], P[s0 + k * 2 + 1]), kb = vkey(P[s0 + ((k + 1) % c) * 2], P[s0 + ((k + 1) % c) * 2 + 1]);
    let a = vmap.get(ka); if (!a) vmap.set(ka, a = []); a.push(H[i]);
    const ek = ka < kb ? ka + '|' + kb : kb + '|' + ka; let e = emap.get(ek); if (!e) emap.set(ek, e = []); e.push(H[i]);
  }
}
const smoothZ = (x, y, h) => { if (!SMOOTH) return h; const a = vmap.get(vkey(x, y)); if (!a) return h; let s = 0, m = 0; for (const v of a) if (Math.abs(v - h) <= SMOOTH_STEP) { s += v; m++; } return m ? s / m : h; };
const sharedEdge = (xa, ya, xb, yb, h) => { if (!SMOOTH) return false; const ka = vkey(xa, ya), kb = vkey(xb, yb); const e = emap.get(ka < kb ? ka + '|' + kb : kb + '|' + ka); if (!e) return false; let m = 0; for (const v of e) if (Math.abs(v - h) <= SMOOTH_STEP) m++; return m >= 2; };
for (let i = 0; i < n; i++) {
  const cx = (B[i * 4] + B[i * 4 + 2]) / 2, cy = (B[i * 4 + 1] + B[i * 4 + 3]) / 2, h = H[i];
  const hits = areas.filter(a => inBox(a.box, cx, cy, h));
  if (!hits.length) continue;
  assigned++;
  const s = ST[i] * 2, c = C[i], xs = [], ys = [];
  for (let k = 0; k < c; k++) { xs.push(P[s + k * 2]); ys.push(P[s + k * 2 + 1]); }
  const tri = triangulate(xs, ys);
  const verts = [];
  const v = (x, y, z) => verts.push(x / 100, z / 100, y / 100);
  const zs = xs.map((x, k) => smoothZ(x, ys[k], h));
  for (let t = 0; t < tri.length; t += 3) for (const q of [tri[t], tri[t + 2], tri[t + 1]]) v(xs[q], ys[q], zs[q]);
  for (let k = 0; k < c; k++) { // skirts (only on real edges / ledges)
    const a = k, b = (k + 1) % c;
    if (sharedEdge(xs[a], ys[a], xs[b], ys[b], h)) continue;
    v(xs[a], ys[a], zs[a]); v(xs[b], ys[b], zs[b]); v(xs[b], ys[b], zs[b] - SKIRT);
    v(xs[a], ys[a], zs[a]); v(xs[b], ys[b], zs[b] - SKIRT); v(xs[a], ys[a], zs[a] - SKIRT);
  }
  for (const a of hits) perArea.get(a.key).push(verts);
}
log(`cells assigned to areas: ${assigned}/${n}`);

const index = { version: 1, built: new Date().toISOString(), units: 'metres, three.js axes (x, up, z)', areas: [] };
for (const a of areas) {
  const chunks = perArea.get(a.key);
  let total = 0; for (const c of chunks) total += c.length;
  const f = new Float32Array(total); let o = 0; for (const c of chunks) { f.set(c, o); o += c.length; }
  const file = `${a.key}.floor.bin`;
  fs.writeFileSync(D('world', file), Buffer.from(f.buffer));
  const [x0, y0, z0, x1, y1, z1] = a.box;
  index.areas.push({ key: a.key, name: a.name, floor: file, triangles: total / 9, cells: chunks.length,
    bounds: { min: [x0 / 100, z0 / 100, y0 / 100], max: [x1 / 100, z1 / 100, y1 / 100] }, unrealBox: a.box });
  log(`${a.key}: ${chunks.length} cells, ${(total / 9) | 0} triangles, ${(f.byteLength / 1024) | 0} KB`);
}
// ---------- real level geometry (data/geo, tools/extract-geometry.py): every collidable mesh in the area box,
// simplified by vertex clustering (Q cm grid, coarser for big areas, <= ~400k triangles), for the viewer's 'walls' layer
try {
  const { trianglesInBox } = await import(pathToFileURL(path.join(ROOT, 'tools', 'geo.mjs')).href);
  for (const meta of index.areas) {
    const t = trianglesInBox(ROOT, meta.unrealBox); if (!t) break;
    let out = null, Qused = 0;
    for (const Q of [40, 60, 90, 130, 200]) {
      const seen = new Set(), keep = [];
      const q = v => Math.round(v / Q);
      for (let k = 0; k < t.length; k += 9) {
        const A = q(t[k]) + ',' + q(t[k + 1]) + ',' + q(t[k + 2]), B = q(t[k + 3]) + ',' + q(t[k + 4]) + ',' + q(t[k + 5]), C = q(t[k + 6]) + ',' + q(t[k + 7]) + ',' + q(t[k + 8]);
        if (A === B || B === C || A === C) continue;
        const key = [A, B, C].sort().join('|'); if (seen.has(key)) continue; seen.add(key); keep.push(k);
      }
      Qused = Q; out = keep; if (keep.length <= 400000) break;
    }
    const f = new Float32Array(out.length * 9); let o = 0;
    for (const k of out) for (let v = 0; v < 3; v++) { f[o++] = t[k + v * 3] / 100; f[o++] = t[k + v * 3 + 2] / 100; f[o++] = t[k + v * 3 + 1] / 100; }
    const file = `${meta.key}.walls.bin`; fs.writeFileSync(D('world', file), Buffer.from(f.buffer));
    meta.walls = file; meta.wallTriangles = out.length; meta.wallGrid = Qused;
    log(`${meta.key}: level geometry ${t.length / 9} -> ${out.length} triangles (${Qused} cm grid), ${(f.byteLength / 1048576).toFixed(1)} MB`);
  }
} catch (e) { log('level geometry skipped: ' + e.message); }
fs.writeFileSync(D('world', 'index.json'), JSON.stringify(index, null, 1));

// ---------- pins ----------
const areaOf = (x, y, z) => (areas.find(a => inBox(a.box, x, y, z)) || {}).key || null;
const pins = { atlas: [], route: [], census: [], doors: [], switches: [] };
for (const m of collect) {
  pins.atlas.push({ id: m.id, kind: m.collectionKind || m.id.split(':')[1], label: m.label || m.name || m.title || '', area: m.region,
    x: m.pos[0], y: m.pos[1], z: m.pos[2] || 0 });
}
for (const m of markers) {
  if (m.collectionKind !== 'secrets') continue;
  const d = m.doorPosition || m.pos; if (!d) continue;
  pins.doors.push({ id: m.id, label: m.label || 'Secret door', area: m.region, actor: m.actor || '', note: m.note || '',
    x: d[0], y: d[1], z: d[2] || 0, nx: (m.doorNormal || [0, 0])[0], ny: (m.doorNormal || [0, 0])[1], stand: m.travelPosition || null });
}
// Secret walls and switches from the in-game gates census (adds the activatable doors the atlas doesn't list).
if (fs.existsSync(D('probe', 'gates_census.tsv'))) {
  const lines = fs.readFileSync(D('probe', 'gates_census.tsv'), 'utf8').split(/\r?\n/).filter(Boolean);
  const head = lines.shift().split('\t');
  const byKey = new Map(pins.doors.map(d => [(d.scene || '') + '/' + d.actor, d]));
  for (const m of markers) if (m.collectionKind === 'secrets' && m.scene) {
    const d = pins.doors.find(x => x.id === m.id); if (d) byKey.set(m.scene.split('/').pop() + '/' + m.actor, d);
  }
  for (const l of lines) {
    const r = Object.fromEntries(l.split('\t').map((v, i) => [head[i], v]));
    const x = +r.x, y = +r.y, z = +r.z, key = r.level + '/' + r.actor;
    if (r.type === 'door') {
      const known = byKey.get(key);
      if (known) { known.activatable = r.activatable === 'true'; known.oneSided = r.one_sided === 'true'; known.key = key; continue; }
      pins.doors.push({ id: 'game:' + key, key, label: r.activatable === 'true' ? 'Switch-operated secret wall' : /BoringDoor/.test(r.actor) ? 'Underworld door' : /ScienceRoomDoor|SG_Gate|Gate/.test(r.actor) ? 'Door / gate' : 'Secret wall (not in atlas)', area: areaOf(x, y, z),
        actor: r.actor, note: r.activatable === 'true' ? 'Opens when its switch is triggered (see Switches layer).' : '', x, y, z, nx: +r.fx, ny: +r.fy,
        activatable: r.activatable === 'true', oneSided: r.one_sided === 'true', stand: null });
    } else if (r.type === 'switch') {
      pins.switches.push({ key, label: /Dagger/i.test(r.actor) ? 'Diamond button (throw a dagger at it)' : 'Switch / target', area: areaOf(x, y, z), actor: r.actor, level: r.level,
        x, y, z, targets: (r.targets || '').split(';').filter(Boolean), throwOnly: r.throw === 'true', primary: r.primary === 'true' });
    }
  }
}
if (fs.existsSync(D('route.json'))) {
  const route = JSON.parse(fs.readFileSync(D('route.json'), 'utf8'));
  for (const a of route.areas || []) for (const s of a.stops || [])
    pins.route.push({ area: a.key, level: ((s.actors || []).find(x => !/^event:/.test(x)) || '').split('/')[0], n: s.n, label: s.label, meal: s.meal || '', how: s.how || '', path: s.path || '', requires: s.requires || '', sphere: s.sphere, later: !!s.later, x: s.x, y: s.y, z: s.z, ids: s.ids || [] });
}
if (fs.existsSync(D('probe', 'locations_census.tsv'))) {
  const lines = fs.readFileSync(D('probe', 'locations_census.tsv'), 'utf8').split(/\r?\n/).filter(Boolean);
  const head = lines.shift().split('\t');
  for (const l of lines) {
    const r = Object.fromEntries(l.split('\t').map((v, i) => [head[i], v]));
    const x = +r.x, y = +r.y, z = +r.z;
    if (!Number.isFinite(x) || (x === 0 && y === 0 && z === 0)) continue;
    let kind = 'pickup';
    if (/Food_Pedestal/.test(r.chain)) kind = 'food';
    else if (/Chest/.test(r.class)) kind = 'chest';
    else if (/Coin/.test(r.class)) kind = 'coins';
    else if (/ShopTreasure/.test(r.class)) kind = 'shop';
    else if (/NPC|Ghost/.test(r.class)) kind = 'npc';
    else if (/StaticMeshActor/.test(r.chain)) kind = 'scenery';
    pins.census.push({ level: r.level, cls: r.class, actor: r.actor, items: r.items, guid: r.guid, kind, area: areaOf(x, y, z), x, y, z });
  }
}
// ---------- mechanisms (data/probe/mechanisms.json: offline read of every level file) ----------
// Gates/doors with what opens them (key items, levers/switches/plates/rune puzzles), lifts with their travel, teleporters,
// and the designers' AI jump links. Used for the map's gate layers.
pins.gates = []; pins.levers = []; pins.lifts = []; pins.teleports = []; pins.jumps = []; pins.gateLinks = [];
if (fs.existsSync(D('probe', 'mechanisms.json'))) {
  const M = JSON.parse(fs.readFileSync(D('probe', 'mechanisms.json'), 'utf8')).levels || {};
  let names = {}; try { names = JSON.parse(fs.readFileSync(path.join(path.dirname(D('x')), '..', 'logic', 'progression.json'), 'utf8')).names || {}; } catch { }
  const nice = k => names[k] || k.replace(/_(Data|Item|KeyItem)$/, '').replace(/_/g, ' ');
  const boxes = (x, y, z) => areas.filter(a => inBox(a.box, x, y, z)).map(a => a.key);
  const haveDoor = new Set(pins.doors.map(d => d.key).filter(Boolean));
  for (const [lv, recs] of Object.entries(M)) {
    const byName = new Map(recs.map(r => [r.actor, r]));
    // who targets whom (expanding groups / managers / puzzle scripts down to doors)
    const targetsOf = r => Object.values(r.refs || {}).flat().filter(n => typeof n === 'string' && byName.has(n));
    const toDoors = (n, seen = new Set()) => { if (seen.has(n)) return []; seen.add(n); const r = byName.get(n); if (!r) return [];
      if (r.cat === 'door') return [r]; if (r.cat === 'lever' || r.cat === 'linker') return targetsOf(r).flatMap(t => toDoors(t, seen)); return []; };
    const openers = new Map(); // door actor -> [opener recs]
    for (const r of recs) if ((r.cat === 'lever' || (r.cat === 'linker' && !/Chest|Crate|Thumbnail|Rat_|Checkpoint|Volume/.test(r.cls)))) {
      for (const d of targetsOf(r).flatMap(t => toDoors(t))) { if (!openers.has(d.actor)) openers.set(d.actor, []); openers.get(d.actor).push(r); }
    }
    for (const r of recs) {
      const at = { level: lv, actor: r.actor, cls: r.cls, x: r.x, y: r.y, z: r.z, areas: boxes(r.x, r.y, r.z) };
      if (r.cat === 'door') {
        const pr = r.props || {}, op = openers.get(r.actor) || [];
        const yaw = (r.yaw || 0) * Math.PI / 180, nx = Math.cos(yaw), ny = Math.sin(yaw);
        // Seal-breaker doors take their key from the class (VisualKeyComponent KeyItems), not from the level: map it here.
        const CLASS_KEYS = { TowerDoor_00_BP_C: 'TowerDoor_Key_Data', OfficeDoor_00_BP_C: 'OfficeDoor_Key_Data', Forbidden_Door_00_BP_C: 'ForbiddenDoorKey_Data' };
        const keys = (r.keys || []).length ? r.keys : CLASS_KEYS[r.cls] ? [CLASS_KEYS[r.cls]] : [];
        const kind = keys.length ? 'key' : (pr.ScriptOpenable || pr.ActivatableMode || op.length) ? 'lever' : pr.OneSided ? 'oneway' : 'twoway';
        const isWall = (r.chain || []).includes('SecretWall_C');
        if (kind === 'key' || kind === 'lever' || !isWall) {
          pins.gates.push({ ...at, kind, keys: keys.map(nice), oneSided: !!pr.OneSided, needs: pr.ActivationsNeededForOpen || pr.ActivationCountRequirement || 1,
            openers: op.map(o => ({ actor: o.actor, cls: o.cls, x: o.x, y: o.y, z: o.z })), nx, ny });
          for (const o of op) pins.gateLinks.push({ a: [o.x, o.y, o.z], b: [r.x, r.y, r.z], areas: [...new Set([...boxes(o.x, o.y, o.z), ...at.areas])] });
        }
        if (isWall && !haveDoor.has(lv + '/' + r.actor) && kind !== 'key' && kind !== 'lever')
          pins.doors.push({ id: 'pak:' + lv + '/' + r.actor, key: lv + '/' + r.actor, label: /BoringDoor/.test(r.cls) ? 'Underworld door' : 'Secret wall (not in atlas)', area: areaOf(r.x, r.y, r.z),
            actor: r.actor, note: 'From the level files (not yet seen in game).', x: r.x, y: r.y, z: r.z, nx, ny, activatable: false, oneSided: !!pr.OneSided, stand: null });
      } else if (r.cat === 'lever') {
        if (/^ActivatableGroup|^ActivationTrigger/.test(r.cls) && !openers.size) continue;
        const opens = targetsOf(r).flatMap(t => toDoors(t)).map(d => d.actor);
        if (!opens.length && !(r.refs || {}).ElevatorRef) continue;
        if (/^ActivationTrigger/.test(r.cls)) at.trigger = true;
        pins.levers.push({ ...at, opens, lift: (r.refs || {}).ElevatorRef || null });
      } else if (r.cat === 'lift' && (r.path || []).length) {
        const e = r.path[r.path.length - 1];
        pins.lifts.push({ ...at, to: e, areas: [...new Set([...at.areas, ...boxes(e[0], e[1], e[2])])] });
      } else if (r.cat === 'teleport') pins.teleports.push(at);
      else if (r.cat === 'jump' && r.a && r.b) pins.jumps.push({ level: lv, a: r.a, b: r.b, areas: [...new Set([...boxes(...r.a), ...boxes(...r.b)])] });
    }
  }
}
// ---------- save monuments & wing altars (atlas markers carry their in-game names) ----------
pins.saves = (atlas.markers || []).filter(m => (m.category === 'monument' || m.category === 'altar') && Array.isArray(m.pos))
  .map(m => ({ label: m.label || m.name || '', kind: m.category, region: m.region, x: Math.round(m.pos[0]), y: Math.round(m.pos[1]), z: Math.round(m.pos[2] || 0),
    areas: areas.filter(a => inBox(a.box, m.pos[0], m.pos[1], m.pos[2] || 0)).map(a => a.key) }));
// ---------- region tags (data/probe/region_tags.tsv, read-only probe 2026-11-28) ----------
// Every loaded actor's streaming level is the game's own region tag. Scenery/props are dense, so thinning them
// to one point per 3 m per level paints each level's footprint; music triggers mark the game's music-zone borders.
pins.regions = []; pins.music = []; pins.levelNames = {};
if (fs.existsSync(D('probe', 'region_tags.tsv'))) {
  const seen = new Set();
  for (const l of fs.readFileSync(D('probe', 'region_tags.tsv'), 'utf8').split(/\r?\n/).slice(1)) {
    const c = l.split('\t'); if (c.length < 9 || c[4] === '') continue;
    const x = +c[4], y = +c[5], z = +c[6], lv = c[1];
    if (!Number.isFinite(x) || lv === '?' || (x === 0 && y === 0 && z === 0)) continue;
    if (/FogAlpha/.test(c[7])) {
      const k = lv + ':' + Math.round(x / 300) + ',' + Math.round(y / 300) + ',' + Math.round(z / 300); if (seen.has(k)) continue; seen.add(k);
      const fog = (c[8].split('/').pop() || '').replace(/\..*/, '');
      pins.regions.push({ lv, fog: /UObject/.test(fog) ? '' : fog, areas: areas.filter(a => inBox(a.box, x, y, z)).map(a => a.key), x, y, z });
    } else if (c[7] === 'MusicAreaDataA' || c[7] === 'MusicAreaDataB') {
      const m = (c[8].split('/').pop() || '').replace(/\..*/, ''); if (/UObject/.test(m)) continue;
      let t = pins.music.find(q => q.actor === c[2] && q.lv === lv); if (!t) pins.music.push(t = { actor: c[2], lv, a: '', b: '', areas: areas.filter(a => inBox(a.box, x, y, z)).map(a => a.key), x, y, z });
      t[c[7].slice(-1).toLowerCase()] = m;
    }
  }
  // name each level by the area most of its route stops are in
  const tally = {}; for (const r of pins.route) if (r.level) { const t = tally[r.level] || (tally[r.level] = {}); t[r.area] = (t[r.area] || 0) + 1; }
  const areaName = Object.fromEntries((index.areas || []).map(a => [a.key, a.name]));
  for (const [lv, t] of Object.entries(tally)) { const best = Object.entries(t).sort((u, w) => w[1] - u[1])[0][0]; pins.levelNames[lv] = areaName[best] || best; }
}
// ---------- flesh walls (Necro walls) and their screaming faces (data/probe/flesh_walls.json, pak read 2026-11-29) ----------
// Each wall dissolves once every face listed on its manager is hit with an acid-coated thrown dagger (Acid Vial + Dagger Belt).
pins.flesh = [];
if (fs.existsSync(D('probe', 'flesh_walls.json'))) {
  const FW = JSON.parse(fs.readFileSync(D('probe', 'flesh_walls.json'), 'utf8'));
  const inAreas = (x, y, z) => areas.filter(a => inBox(a.box, x, y, z)).map(a => a.key);
  const NAMES = { NecroWall00Destroyed: 'Flesh wall 1', NecroWall01Destroyed: 'Flesh wall 2', NecroWall02Destroyed: 'Flesh wall 3', NecroWall03Destroyed: 'Flesh wall 4',
    NecroWall04Destroyed: 'Basement flesh wall', NecronomiconBossDoorDestroyed: "Necronomicon's door (flesh)" };
  const walls = FW.filter(w => /Manager/.test(w.class) && w.pos);
  for (const w of walls) {
    const flags = (w.props || {}).NamedSaveDataToIncrement || []; const heads = (w.props || {}).NecroHeads || [];
    const name = NAMES[flags.find(f => NAMES[f])] || 'Flesh wall';
    const [x, y, z] = w.pos.map(Math.round);
    pins.flesh.push({ kind: 'wall', label: name, actor: w.actor, level: w.level, flag: flags.find(f => f !== 'NecroWallsDestroyed') || '', faces: heads.length, x, y, z, areas: inAreas(x, y, z) });
    for (const h of FW.filter(f => f.level === w.level && heads.includes(f.actor) && f.pos)) {
      const [hx, hy, hz] = h.pos.map(Math.round);
      pins.flesh.push({ kind: 'face', label: 'Screaming face for ' + name, actor: h.actor, level: h.level, wall: w.actor, wallAt: [x, y, z], needsActivation: !!(h.props || {}).NeedsActivation, x: hx, y: hy, z: hz, areas: inAreas(hx, hy, hz) });
    }
  }
}
// ---------- Sipeha seals (8, Ending 2) and the Rotting Cavern curse fountains with their Jigeki runes ----------
pins.seals = [];
{
  const inAreas = (x, y, z) => areas.filter(a => inBox(a.box, x, y, z)).map(a => a.key);
  const P = JSON.parse(fs.readFileSync(path.join(ROOT, 'logic', 'progression.json'), 'utf8'));
  const route = fs.existsSync(D('route.json')) ? JSON.parse(fs.readFileSync(D('route.json'), 'utf8')) : { areas: [] };
  const stopOf = id => { for (const a of route.areas) for (const st of a.stops) if ((st.actors || []).includes('event:' + id)) return { area: a.key, n: st.n, label: st.label }; return null; };
  for (const e of P.events || []) {
    const m = /^SipehaSeal(\d)$/.exec(e.id); if (!m || !e.at) continue;
    const [x, y, z] = e.at; pins.seals.push({ kind: 'seal', label: `Sipeha seal ${m[1]}`, n: +m[1], level: e.level, stop: stopOf(e.id), x, y, z, areas: inAreas(x, y, z) });
  }
  if (fs.existsSync(D('probe', 'curse_fountains.json'))) {
    const CF = JSON.parse(fs.readFileSync(D('probe', 'curse_fountains.json'), 'utf8'));
    for (const f of CF.fountains) {
      const n = +f.flag.slice(-1); const [x, y, z] = f.pos;
      pins.seals.push({ kind: 'fountain', label: `Curse fountain ${n}`, n, flag: f.flag, actor: f.actor, level: CF.level, stop: stopOf('JigekiFountain' + n), x, y, z, areas: inAreas(x, y, z) });
      for (const r of CF.runes.filter(r => r.fountain === f.actor)) {
        const [rx, ry, rz] = r.pos; pins.seals.push({ kind: 'rune', label: `Jigeki rune for curse fountain ${n}`, n, actor: r.actor, level: CF.level, fountainAt: [x, y, z], x: rx, y: ry, z: rz, areas: inAreas(rx, ry, rz) });
      }
    }
  }
}
fs.writeFileSync(D('world', 'pins.json'), JSON.stringify(pins));
fs.writeFileSync(D('world', 'version.json'), JSON.stringify({ built: new Date().toISOString() })); // the map page reloads when this changes
log(`pins: seals ${pins.seals.length}, flesh ${(pins.flesh || []).length}, saves ${pins.saves.length}, gates ${pins.gates.length}, levers ${pins.levers.length}, lifts ${pins.lifts.length}, teleports ${pins.teleports.length}, jump links ${pins.jumps.length}, regions ${pins.regions.length}, music ${pins.music.length}, atlas ${pins.atlas.length}, route ${pins.route.length}, census ${pins.census.length}, secret doors ${pins.doors.length}, switches ${pins.switches.length}`);
log('done ->', D('world'));
