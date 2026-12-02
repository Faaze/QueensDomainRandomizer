// Progression statistics over many generated seeds: how fast locations open, when wind dashes arrive, and which
// story items the goal actually needs.   node tools/seed-stats.mjs <first> <count> [goal] > out.json
import fs from 'node:fs';
import path from 'node:path';
import { resolveOptions } from '../randomizer/lib/options.mjs';
import { generate } from '../randomizer/lib/fill.mjs';
import { makeRules, newInventory, addToInventory } from '../randomizer/lib/rules.mjs';
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const world = JSON.parse(fs.readFileSync(path.join(root, 'randomizer/data/world.json'), 'utf8'));
const rules = makeRules(world.macros);
const [first = 0, count = 10, goal = 'ending1', extra = '{}'] = process.argv.slice(2);
const EXTRA = JSON.parse(extra);
const STORY = ['Throwing Dagger + Dagger Belt', 'Azure Torch', 'Acid Vial + Gold Duck Figurine', 'Forbidden Archives Key', 'Mask of Second Sight',
  "Puwema's Lens", "Wodaso's Lens", "Sipeha's Lens", "Jigeki's Lens", 'Cobalt Seal Breaker', 'Teal Green Seal Breaker', 'Orange Ocre Seal Breaker',
  'Seal Breaker of Cups', 'Seal Breaker of Wands', 'Seal Breaker of Swords', 'Seal Breaker of Pentacles', 'Shock Rifle', 'Stone Duck Figurine', 'Strange Mushroom'];
const curve = (itemAt, reachable) => {     // fraction of the seed's reachable checks open after each sphere
  const inv = newInventory(); if (EXTRA.logic !== 'casual') inv.has.add('AltRoutes'); const got = new Set(); const out = []; const dash = {}; let deepEarly = [];
  const total = reachable;
  for (let s = 1; s < 60; s++) {
    const open = world.locations.filter(l => !got.has(l) && rules.met(l.requires, inv));
    if (!open.length) break;
    for (const l of open) got.add(l);
    for (const l of open) { for (const f of l.flags) inv.has.add(f); if (!l.event) { const it = itemAt(l); if (it) addToInventory(inv, it); } }
    const n = [...got].filter(l => !l.event).length;
    out.push(+(n / total).toFixed(3));
    // checks open by now that sit in the second half of the vanilla game (depth >= 0.5)
    deepEarly.push([...got].filter(l => !l.event && l.depth >= 0.5).length);
    const d = inv.has.has('AkunraDashes') ? 10 : inv.has.has('FlyingSword') ? inv.count.Dash || 0 : 0;
    for (let k = 1; k <= Math.min(d, 5); k++) dash[k] ??= s;
  }
  return { out, dash, deepEarly };
};
const checks = world.locations.filter(l => !l.event);
const vanilla = curve(l => l.vanilla, checks.filter(l => !l.tags.includes('unreachable_vanilla')).length);
const seeds = [];
for (let i = +first; i < +first + +count; i++) {
  const res = generate(world, resolveOptions({ goal, swap_scope: 'all', ...EXTRA }), `stats${i}`);
  const at = new Map(res.locations.map(l => [l.id, l.rule === 'vanilla' ? l.vanilla : l.item]));
  const c = curve(l => at.get(l.id), res.locations.filter(l => !l.unreachable).length);
  const req = res.playthrough.flat().filter(l => !l.event).map(l => (l.rule === 'vanilla' ? l.vanilla : l.item).name);
  seeds.push({ seed: `stats${i}`, spheres: res.playthrough.length, required: req.length, curve: c.out, dash: c.dash, deepEarly: c.deepEarly,
    story: Object.fromEntries(STORY.map(n => [n, req.includes(n)])), gemsRequired: req.filter(n => n === 'Wind Gem').length });
}
console.log(JSON.stringify({ goal, total: checks.length, vanilla, seeds }));
