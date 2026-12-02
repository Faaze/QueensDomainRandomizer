// Smoke test for build-route.mjs with synthetic data (the real atlas is only reachable from a browser/Node on your PC).
globalThis.QD_ROUTE_NO_MAIN = true;
await import('./build-route.mjs');
const build = globalThis.QD_buildRoute;

const PXsrc = (await import('node:fs')).readFileSync(new URL('./build-route.mjs', import.meta.url), 'utf8');
const PX = Object.fromEntries([...PXsrc.matchAll(/^\s+'?([a-z-]+)'?: '([\d.,;]+)',$/gm)].map(m => [m[1], m[2]]));
const anchors = { gr: { 0: 'collect:meal:D0109200-481D3B93-CDDBA9BB-FE3DF295', 3: 'collect:meal:50DE902A-4BED1BCD-03654DA7-7B3451DB', 5: 'collect:meal:005BBB98-4D0028F6-FB21ACA9-464FBA27' }, sg: { 0: 'collect:egg:3ED3B76F-4A2345FC-468719B1-BB0EC8A3', 1: 'collect:treasures:TimeSpellPocketWatch_Data:1', 3: 'collect:chest:92E18415-4D45CF18-83B7EBBD-87089344' } };
const markers = []; let off = 0;
for (const [rid, s] of Object.entries(PX)) {
  const pts = s.split(';').map(p => p.split(',').map(Number));
  pts.forEach(([px, py], i) => {
    const id = anchors[rid]?.[i] || `collect:${i % 3 ? 'chest' : 'meal'}:${rid}-${i}`;
    markers.push({ id, region: rid, label: `Item ${i}`, pos: [off + px * 40, py * 40, (i % 5) * 300], actor: i % 2 ? 'Meal_Chicken_BP' : 'Meal_Fish_BP', note: 'Collect this treasure.' });
  });
  markers.push({ id: `collect:chest:${rid}-extra`, region: rid, label: 'Chest 999', pos: [off + pts[0][0] * 40 + 100, pts[0][1] * 40, 0], actor: 'Chest', note: '' });
  off += 100000;
}
// Nav: 20 m floor cells at z=0 across the whole span.
const cells = []; for (let x = -2000; x < off + 40000; x += 2000) for (let y = 0; y < 44000; y += 2000) cells.push([x, y]);
const n = cells.length, bounds = new Float32Array(n * 4), points = new Float32Array(n * 8), starts = new Uint32Array(n), counts = new Uint32Array(n).fill(4), heights = new Float32Array(n);
cells.forEach(([x, y], i) => { bounds.set([x, y, x + 2000, y + 2000], i * 4); points.set([x, y, x + 2000, y, x + 2000, y + 2000, x, y + 2000], i * 8); starts[i] = i * 4; });
const route = build({ markers }, { n, bounds, points, starts, counts, heights });
let bad = 0;
for (const a of route.areas) { if (a.fitErrorMetres > 1.5) bad++; console.log(a.key.padEnd(14), a.stops.length, 'stops, fit', a.fitErrorMetres, 'm |', a.stops[1]?.how); }
console.log(bad ? `FAIL: ${bad} areas misfit` : 'OK: all areas fit');
console.log(JSON.stringify(route.areas[0].stops[0]));
