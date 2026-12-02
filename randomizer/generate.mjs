// Generates a seed.
//   node randomizer/generate.mjs [--seed NAME] [--settings file.json] [--set key=value ...] [--trace] [--out dir]
import fs from 'node:fs';
import path from 'node:path';
import { resolveOptions } from './lib/options.mjs';
import { generate } from './lib/fill.mjs';
import { writeSeed } from './lib/output.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2);
const flag = n => args.includes(n);
const val = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const user = val('--settings') ? JSON.parse(fs.readFileSync(val('--settings'), 'utf8')) : {};
args.forEach((a, i) => { if (a === '--set') { const [k, ...v] = args[i + 1].split('='); const s = v.join('='); user[k] = /^-?\d+(\.\d+)?$/.test(s) ? +s : /^[[{]/.test(s) ? JSON.parse(s) : s; } });
const options = resolveOptions(user);
const seed = val('--seed') || String(Math.floor(Math.random() * 1e9));
const world = JSON.parse(fs.readFileSync(path.join(here, 'data/world.json'), 'utf8'));
const t0 = Date.now();
const res = generate(world, options, seed, { trace: flag('--trace') });
const base = writeSeed(world, res, val('--out') || path.join(here, 'out'));
const prog = res.locations.filter(l => (l.item || l.vanilla).classification?.startsWith('progression'));
console.log(`seed ${seed}: goal ${options.goal}, attempt ${res.attempt + 1}, ${res.playthrough.length} spheres / ${res.playthrough.flat().length} required steps, ${prog.length} progression items placed, ${((Date.now() - t0) / 1000).toFixed(1)} s -> ${base}.*`);
