// Learn traversal links (lifts, elevators, ladders) from the position trace (data/trace.csv).
// A "ride" = at least RIDE_DZ cm of steady vertical travel while staying within DRIFT cm horizontally.
// Writes logic/connectors.learned.json; reach.mjs/build-route merge these with logic/connectors.json.
// Usage: node tools/learn-links.mjs [traceCsv] [out]
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const traceP = process.argv[2] || path.join(ROOT, 'data', 'trace.csv');
const outP = process.argv[3] || path.join(ROOT, 'logic', 'connectors.learned.json');
const RIDE_DZ = 400, DRIFT = 200, MAX_GAP_S = 3;

export function learnRides(rows) {
  const rides = [];
  let i = 0;
  while (i < rows.length - 1) {
    let j = i;
    const s = rows[i];
    while (j + 1 < rows.length) {
      const a = rows[j], b = rows[j + 1];
      if (b.session !== a.session || b.t - a.t > MAX_GAP_S) break;
      if (Math.hypot(b.x - s.x, b.y - s.y) > DRIFT) break;
      j++;
    }
    const seg = rows.slice(i, j + 1);
    if (seg.length > 2) {
      const zs = seg.map(r => r.z), lo = Math.min(...zs), hi = Math.max(...zs);
      if (hi - lo >= RIDE_DZ) {
        const loR = seg[zs.indexOf(lo)], hiR = seg[zs.indexOf(hi)];
        const up = loR.t < hiR.t, dt = Math.abs(hiR.t - loR.t);
        // going up a long way can't be a fall; going down only counts if slow and steady (a fall of this
        // height takes ~1-2 s, a lift several seconds)
        if (up || dt >= (hi - lo) / 250) rides.push({ kind: 'lift', from: [loR.x, loR.y, lo], to: [hiR.x, hiR.y, hi], up, utc: seg[0].utc });
      }
    }
    i = Math.max(j, i + 1);
  }
  // merge repeats of the same shaft
  const out = [];
  for (const r of rides) {
    const m = out.find(o => Math.hypot(o.from[0] - r.from[0], o.from[1] - r.from[1]) < 400 && Math.abs(o.from[2] - r.from[2]) < 300 && Math.abs(o.to[2] - r.to[2]) < 300);
    if (m) { m.seen++; m.up = m.up || r.up; m.down = m.down || !r.up; } else out.push({ ...r, seen: 1, down: !r.up });
  }
  // Most lifts in this game only work from their starting end until you've ridden them once, so the logic
  // link is one-way in the direction you first rode it (that end is where it was waiting for you).
  return out.map((r, k) => ({ id: 'learned-lift-' + (k + 1), kind: r.kind,
    a: r.up ? r.from : r.to, b: r.up ? r.to : r.from, twoWay: false,
    note: `first ridden ${r.up ? 'up' : 'down'} ${r.utc}; seen ×${r.seen}. One-way for logic: usable from the other end only after this ride` }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const lines = fs.readFileSync(traceP, 'utf8').split(/\r?\n/).slice(1).filter(Boolean);
  const rows = lines.map(l => { const c = l.split(','); return { utc: c[0], session: c[1], t: +c[2], x: +c[3], y: +c[4], z: +c[5] }; });
  const links = learnRides(rows);
  fs.writeFileSync(outP, JSON.stringify({ generated: new Date().toISOString(), links }, null, 2));
  console.log(`[learn-links] ${links.length} lift/elevator rides found -> ${outP}`);
  for (const l of links) console.log(`  ${l.id}: (${l.a.join(', ')}) <-> (${l.b.join(', ')})  ${l.note}`);
}
