// Build traversal connectors from the in-game scans:
//   data/probe/traversal_census.tsv  (lifts + their levers, ElevatorRef)
//   data/probe/lever_targets.tsv     (levers -> the gates/doors/lifts they open)
// -> logic/connectors.census.json  (one-way links; see docs/LOGIC.md "Lifts, elevators and lever doors")
// Rules (player-confirmed): a lift only works from its starting end (where the car sits at load) until ridden;
// a lever door only opens from the lever side. Both are one-way for logic.
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const P = (...p) => path.join(ROOT, ...p);
const tsv = f => { if (!fs.existsSync(f)) return []; const [h, ...r] = fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean); const k = h.split('\t'); return r.map(l => Object.fromEntries(l.split('\t').map((v, i) => [k[i], v]))); };
const num = r => [+r.x, +r.y, +r.z];
const attached = p => Math.hypot(p[0], p[1]) < 600 && Math.abs(p[2]) < 200; // relative to a parent (e.g. lever inside the car)

const links = [];
// --- lifts
const trav = tsv(P('data', 'probe', 'traversal_census.tsv'));
const cars = new Map();
for (const r of trav) if (r.class === 'Elevator_Base_C') cars.set(r.level + '/' + r.actor, { ...r, p: num(r) });
const leversByCar = new Map();
for (const r of trav) {
  const m = /ElevatorRef=([^;]+)/.exec(r.refs || ''); if (!m) continue;
  const p = num(r); if (attached(p)) continue;
  const k = m[1]; if (!leversByCar.has(k)) leversByCar.set(k, new Map());
  leversByCar.get(k).set(r.actor, p);
}
let lifts = 0, liftsNoEnd = [];
for (const [k, car] of cars) {
  if (attached(car.p)) continue;
  const lv = [...(leversByCar.get(k)?.values() || [])];
  let far = null, fd = 0;
  for (const p of lv) { const d = Math.abs(p[2] - car.p[2]) + Math.hypot(p[0] - car.p[0], p[1] - car.p[1]) * 0.25; if (d > fd) { fd = d; far = p; } }
  if (!far || fd < 300) { liftsNoEnd.push(k); continue; }
  links.push({ id: 'lift:' + k, kind: 'lift', a: car.p, b: far, twoWay: false,
    note: `${car.class === 'Elevator_Base_C' ? 'lift' : car.class} starts at its car (z ${car.p[2]}); far end from its lever (z ${far[2]}). One-way until ridden once.` });
  lifts++;
}
// --- lever -> gate/door/lift
const lev = tsv(P('data', 'probe', 'lever_targets.tsv'));
const OPENS = /Gate|Door|SecretWall|Shutter|Bridge|Stairs|Lift/i;
let doors = 0;
for (const r of lev) {
  if (!r.target || !OPENS.test(r.target_class)) continue;
  const a = num(r), g = [+r.tx, +r.ty, +r.tz];
  if (attached(a) || r.tx === '') continue;
  // far side of the gate: continue from lever through the gate by 3 m
  const dx = g[0] - a[0], dy = g[1] - a[1], L = Math.hypot(dx, dy) || 1;
  const b = [Math.round(g[0] + dx / L * 300), Math.round(g[1] + dy / L * 300), g[2]];
  links.push({ id: `lever:${r.level}/${r.lever}->${r.target}`, kind: /Lift/i.test(r.target_class) ? 'lift-switch' : 'lever-door', a, b, twoWay: false,
    target: `${r.level}/${r.target}`, targetClass: r.target_class,
    note: `Lever ${r.lever} opens ${r.target} (${r.target_class}) from the lever side only; two-way after.` });
  doors++;
}
const out = { generated: new Date().toISOString(), source: 'traversal_census.tsv + lever_targets.tsv', liftsWithoutFarEnd: liftsNoEnd, links };
fs.writeFileSync(P('logic', 'connectors.census.json'), JSON.stringify(out, null, 2));
console.log(`[build-connectors] ${lifts} lifts, ${doors} lever-opened doors/gates/lifts, ${liftsNoEnd.length} lifts with no far-end lever -> logic/connectors.census.json`);
