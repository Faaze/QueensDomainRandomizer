// Level geometry from the game files (data/geo, written by tools/extract-geometry.py): world-space collision
// triangles of every placed mesh, used to tell whether a jump/dash line between two floors goes through a wall.
//
// loadWalls(root, box) -> { tris, blocked(ax, ay, az, bx, by, bz) } or null when data/geo is missing.
// box = [minX, minY, minZ, maxX, maxY, maxZ]; only meshes overlapping it are loaded.
import fs from 'node:fs';
import path from 'node:path';

// Levels that are separate worlds placed on top of the main map's coordinates (dream/other-world zones).
export const OTHER_WORLDS = /^(900_SipehaWorld|990_B33sment|760_Dekanima|730_HOD)$/;

let lib = null;
function library(root) {
  if (lib) return lib;
  const G = path.join(root, 'data', 'geo');
  if (!fs.existsSync(path.join(G, 'meshes.json'))) return null;
  const J = JSON.parse(fs.readFileSync(path.join(G, 'meshes.json'), 'utf8'));
  const raw = fs.readFileSync(path.join(G, 'meshes.bin'));
  const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const V = new Float32Array(ab, 0, J.vbytes / 4), I = new Uint32Array(ab, J.vbytes);
  const levels = fs.readdirSync(G).filter(f => /^\d.*\.json$/.test(f)).map(f => JSON.parse(fs.readFileSync(path.join(G, f), 'utf8')));
  // local bounds per mesh (for cheap instance culling)
  const bounds = {};
  for (const [k, r] of Object.entries(J.meshes)) {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let v = r.v0; v < r.v0 + r.nv; v++) for (let a = 0; a < 3; a++) { const x = V[v * 3 + a]; if (x < b[a]) b[a] = x; if (x > b[a + 3]) b[a + 3] = x; }
    bounds[k] = b;
  }
  return (lib = { J, V, I, levels, bounds });
}

const xf = (m, x, y, z) => [x * m[0] + y * m[3] + z * m[6] + m[9], x * m[1] + y * m[4] + z * m[7] + m[10], x * m[2] + y * m[5] + z * m[8] + m[11]];

function collect(L, box, opts) {
  const { J, V, I, levels, bounds } = L;
  const skip = opts.skipLevels || OTHER_WORLDS;
  const T = []; // flat triangle coordinates
  for (const lv of levels) {
    if (skip.test(lv.level)) continue;
    for (const ins of lv.instances) {
      const r = J.meshes[ins.mesh], lb = bounds[ins.mesh], m = ins.m; if (!r) continue;
      // world AABB from the 8 transformed corners
      const wb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let c = 0; c < 8; c++) { const p = xf(m, lb[c & 1 ? 3 : 0], lb[c & 2 ? 4 : 1], lb[c & 4 ? 5 : 2]); for (let a = 0; a < 3; a++) { if (p[a] < wb[a]) wb[a] = p[a]; if (p[a] > wb[a + 3]) wb[a + 3] = p[a]; } }
      if (wb[3] < box[0] || wb[0] > box[3] || wb[4] < box[1] || wb[1] > box[4] || wb[5] < box[2] || wb[2] > box[5]) continue;
      const big = r.nv > 20000; // huge merged level meshes: transform lazily per triangle and cull to the box
      const W = big ? null : new Float32Array(r.nv * 3);
      if (!big) for (let v = 0; v < r.nv; v++) { const p = xf(m, V[(r.v0 + v) * 3], V[(r.v0 + v) * 3 + 1], V[(r.v0 + v) * 3 + 2]); W[v * 3] = p[0]; W[v * 3 + 1] = p[1]; W[v * 3 + 2] = p[2]; }
      const P = v => big ? xf(m, V[(r.v0 + v) * 3], V[(r.v0 + v) * 3 + 1], V[(r.v0 + v) * 3 + 2]) : [W[v * 3], W[v * 3 + 1], W[v * 3 + 2]];
      for (let t = 0; t < r.ni; t += 3) {
        const a = P(I[r.i0 + t]), b = P(I[r.i0 + t + 1]), c = P(I[r.i0 + t + 2]);
        if (Math.max(a[0], b[0], c[0]) < box[0] || Math.min(a[0], b[0], c[0]) > box[3] || Math.max(a[1], b[1], c[1]) < box[1] || Math.min(a[1], b[1], c[1]) > box[4] || Math.max(a[2], b[2], c[2]) < box[2] || Math.min(a[2], b[2], c[2]) > box[5]) continue;
        T.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      }
    }
  }
  return new Float32Array(T);
}

// World-space triangles (unreal cm, flat x,y,z * 3 per triangle) of every collidable mesh overlapping box.
export function trianglesInBox(root, box, opts = {}) {
  const L = library(root); if (!L) return null;
  return collect(L, box, opts);
}

export function loadWalls(root, box, opts = {}) {
  const L = library(root); if (!L) return null;
  const tris = collect(L, box, opts); const n = tris.length / 9;
  // voxelize into a bit grid over the box (VOX cm): every triangle sampled at <= VOX/2.5 spacing marks its voxels
  let VOX = opts.vox || 35;
  let nx, ny, nz;
  for (;;) { nx = Math.ceil((box[3] - box[0]) / VOX) + 1; ny = Math.ceil((box[4] - box[1]) / VOX) + 1; nz = Math.ceil((box[5] - box[2]) / VOX) + 1; if (nx * ny * nz <= 1.2e9) break; VOX *= 1.25; }
  const bits = new Uint8Array(Math.ceil(nx * ny * nz / 8));
  const set = (x, y, z) => { const gx = Math.floor((x - box[0]) / VOX), gy = Math.floor((y - box[1]) / VOX), gz = Math.floor((z - box[2]) / VOX);
    if (gx < 0 || gy < 0 || gz < 0 || gx >= nx || gy >= ny || gz >= nz) return; const k = (gz * ny + gy) * nx + gx; bits[k >> 3] |= 1 << (k & 7); };
  const step = VOX / 2.5;
  for (let t = 0; t < n; t++) {
    const o = t * 9, ax = tris[o], ay = tris[o + 1], az = tris[o + 2];
    const ux = tris[o + 3] - ax, uy = tris[o + 4] - ay, uz = tris[o + 5] - az, vx = tris[o + 6] - ax, vy = tris[o + 7] - ay, vz = tris[o + 8] - az;
    const nu = Math.max(1, Math.ceil(Math.hypot(ux, uy, uz) / step)), nv = Math.max(1, Math.ceil(Math.hypot(vx, vy, vz) / step));
    for (let a = 0; a <= nu; a++) { const s1 = a / nu; for (let b = 0; b <= nv - Math.floor(s1 * nv); b++) { const s2 = b / nv; if (s1 + s2 > 1) break; set(ax + ux * s1 + vx * s2, ay + uy * s1 + vy * s2, az + uz * s1 + vz * s2); } }
  }
  const solid = (gx, gy, gz) => { if (gx < 0 || gy < 0 || gz < 0 || gx >= nx || gy >= ny || gz >= nz) return false; const k = (gz * ny + gy) * nx + gx; return (bits[k >> 3] >> (k & 7)) & 1; };
  // segment test: walk the voxels the segment passes through (Amanatides-Woo), face-connected
  function blocked(ax, ay, az, bx, by, bz) {
    let x = (ax - box[0]) / VOX, y = (ay - box[1]) / VOX, z = (az - box[2]) / VOX;
    const ex = (bx - box[0]) / VOX, ey = (by - box[1]) / VOX, ez = (bz - box[2]) / VOX;
    let gx = Math.floor(x), gy = Math.floor(y), gz = Math.floor(z); const tx = Math.floor(ex), ty = Math.floor(ey), tz = Math.floor(ez);
    const dx = ex - x, dy = ey - y, dz = ez - z;
    const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
    const tdx = sx ? Math.abs(1 / dx) : Infinity, tdy = sy ? Math.abs(1 / dy) : Infinity, tdz = sz ? Math.abs(1 / dz) : Infinity;
    let tmx = sx > 0 ? (gx + 1 - x) * tdx : sx < 0 ? (x - gx) * tdx : Infinity;
    let tmy = sy > 0 ? (gy + 1 - y) * tdy : sy < 0 ? (y - gy) * tdy : Infinity;
    let tmz = sz > 0 ? (gz + 1 - z) * tdz : sz < 0 ? (z - gz) * tdz : Infinity;
    for (let guard = 0; guard < 100000; guard++) {
      if (solid(gx, gy, gz)) return true;
      if (gx === tx && gy === ty && gz === tz) return false;
      if (tmx < tmy && tmx < tmz) { if (tmx > 1) return false; gx += sx; tmx += tdx; }
      else if (tmy < tmz) { if (tmy > 1) return false; gy += sy; tmy += tdy; }
      else { if (tmz > 1) return false; gz += sz; tmz += tdz; }
    }
    return false;
  }
  return { tris: n, vox: VOX, blocked };
}
