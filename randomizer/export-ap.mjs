// Copies the parts of world.json the Archipelago world needs into archipelago/queens_domain/data/world.json.
import fs from 'node:fs';
import path from 'node:path';
import { makeRules, newInventory, addToInventory } from './lib/rules.mjs';
const here = path.dirname(new URL(import.meta.url).pathname);
const w = JSON.parse(fs.readFileSync(path.join(here, 'data/world.json'), 'utf8'));
// locations no placement can reach (logic still unknown) are left out of the Archipelago world; their items stay in the pool
const rules = makeRules(w.macros);
const inv = newInventory();
for (const l of w.locations) if (!l.event) addToInventory(inv, l.vanilla);
const reached = new Set(); let grew = true;
while (grew) { grew = false; for (const l of w.locations) if (!reached.has(l) && rules.met(l.requires, inv)) { reached.add(l); grew = true; for (const f of l.flags) inv.has.add(f); } }
const out = {
  version: w.version, built: w.built, macros: w.macros, goals: w.goals, goalLevels: w.goalLevels, areas: w.areas,
  items: w.items.map(i => ({ name: i.name, id: i.id, classification: i.classification, grants: i.grants, counts: i.counts, copies: i.copies, assets: i.assets || [], weapon: i.weapon || null })),
  locations: w.locations.map(l => ({ name: l.name, id: l.id ?? null, key: l.key, area: l.area, level: l.level, kind: l.kind, tags: l.tags, requires: l.requires,
    flags: l.flags, event: l.event, depth: l.depth, vanilla: l.event ? null : l.vanilla.name, reachable: reached.has(l),
    game: { actors: (l.game?.actors || []).filter(a => !/^evolve\//.test(a) || true), event: l.game?.event || null, shop: l.game?.shopKey || null } })),
};
const dest = path.join(here, '../archipelago/queens_domain/data/world.json');
fs.writeFileSync(dest, JSON.stringify(out));
console.log('not reachable with every item:', w.locations.filter(l => !reached.has(l)).map(l => l.name).join('; '));
console.log('wrote', dest, (fs.statSync(dest).size / 1024).toFixed(0) + ' KB');
