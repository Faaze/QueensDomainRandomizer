// Rebuilds everything that derives from the logic: world.json, the Archipelago data and the tracker pack.
//   node randomizer/build.mjs        (run tracker/render-maps.py first if the geometry or the areas changed)
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
for (const script of ['randomizer/export-world.mjs', 'randomizer/export-ap.mjs', 'tracker/build-pack.mjs']) {
  console.log(`> node ${script}`);
  execFileSync(process.execPath, [path.join(root, script)], { stdio: 'inherit' });
}
