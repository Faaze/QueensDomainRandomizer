// Generates many seeds and reports how they turn out.
//   node randomizer/batch.mjs [count] [--set key=value ...]
import fs from 'node:fs';
import path from 'node:path';
import { resolveOptions } from './lib/options.mjs';
import { generate } from './lib/fill.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2);
const count = +(args.find(a => /^\d+$/.test(a)) || 20);
const user = {};
args.forEach((a, i) => { if (a === '--set') { const [k, ...v] = args[i + 1].split('='); const s = v.join('='); user[k] = /^-?\d+(\.\d+)?$/.test(s) ? +s : /^[[{]/.test(s) ? JSON.parse(s) : s; } });
const options = resolveOptions(user);
const world = JSON.parse(fs.readFileSync(path.join(here, 'data/world.json'), 'utf8'));
const KEY = ['Holy Sword Endu', 'Wind Gem', 'Dagger Belt', 'Acid Vial', 'Azure Torch', 'Stone Duck Figurine', 'Shock Rifle', 'Orange Ocre Seal Breaker', 'Seal Breaker of Pentacles'];
const stats = { ok: 0, failed: [], attempts: [], spheres: [], steps: [], ms: [], keyDepth: {}, keySphere: {}, progInShop: [], progByKind: {}, areaFirst: {} };
for (let i = 0; i < count; i++) {
  const seed = `batch-${i}`; const t0 = Date.now();
  let r;
  try { r = generate(world, options, seed); } catch (e) { stats.failed.push(`${seed}: ${e.message}`); continue; }
  stats.ok++; stats.ms.push(Date.now() - t0); stats.attempts.push(r.attempt + 1); stats.spheres.push(r.playthrough.length); stats.steps.push(r.playthrough.flat().length);
  let shop = 0;
  for (const l of r.locations) {
    const it = l.rule === 'vanilla' ? l.vanilla : l.item;
    if (!it.classification.startsWith('progression')) continue;
    if (l.kind === 'shop') shop++;
    stats.progByKind[l.kind] = (stats.progByKind[l.kind] || 0) + 1 / count;
    if (KEY.includes(it.name)) {
      (stats.keyDepth[it.name] ||= []).push(l.depth);
      (stats.keySphere[it.name] ||= []).push(r.sphereOf.get(l) ?? -1);
    }
  }
  stats.progInShop.push(shop);
}
const avg = a => a.length ? +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(2) : null;
const out = {
  options: user, seeds: count, generated: stats.ok, failed: stats.failed,
  avgAttempts: avg(stats.attempts), maxAttempts: Math.max(...stats.attempts), avgSeconds: avg(stats.ms.map(x => x / 1000)),
  requiredSpheres: { avg: avg(stats.spheres), min: Math.min(...stats.spheres), max: Math.max(...stats.spheres) },
  requiredSteps: { avg: avg(stats.steps), min: Math.min(...stats.steps), max: Math.max(...stats.steps) },
  progressionInShop: avg(stats.progInShop),
  progressionByLocationKind: Object.fromEntries(Object.entries(stats.progByKind).map(([k, v]) => [k, +v.toFixed(1)])),
  keyItems: Object.fromEntries(KEY.filter(k => stats.keyDepth[k]).map(k => [k, { avgDepth: avg(stats.keyDepth[k]), avgSphere: avg(stats.keySphere[k]) }])),
};
console.log(JSON.stringify(out, null, 1));
