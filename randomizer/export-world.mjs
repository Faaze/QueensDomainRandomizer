// Writes randomizer/data/world.json from the project data. Run after build-route.
//   node randomizer/export-world.mjs
import fs from 'node:fs';
import path from 'node:path';
import { buildWorld, assignIds } from './lib/world.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.join(here, '..');
const world = assignIds(buildWorld(root), path.join(here, 'data/ids.json'));
// duplicate keys would break id assignment: fail loudly
const seen = new Map();
for (const l of world.locations) { if (seen.has(l.key)) throw new Error(`duplicate location key ${l.key}: ${seen.get(l.key)} / ${l.name}`); seen.set(l.key, l.name); }
fs.writeFileSync(path.join(here, 'data/world.json'), JSON.stringify(world, null, 1));
const checks = world.locations.filter(l => !l.event);
const by = k => checks.reduce((m, l) => (m[l[k]] = (m[l[k]] || 0) + 1, m), {});
console.log(`locations ${checks.length} (+${world.locations.length - checks.length} events), items ${world.items.length} kinds / ${world.items.reduce((s, i) => s + i.copies, 0)} copies`);
console.log('by kind', by('kind'));
console.log('classification', world.items.reduce((m, i) => (m[i.classification] = (m[i.classification] || 0) + i.copies, m), {}));
console.log('unreachable in vanilla', world.locations.filter(l => l.vanillaSphere === null).length, 'max sphere', world.maxSphere);
