// Reads the save points and Wing Altars the player has used from the World save named in data/save_slot.txt
// (World1 by default; never World0) and writes data/visited_saves.json with their atlas labels.
// build-route uses it so movement reach is measured only from saves the player can actually warp to.
// Usage: node tools/visited-saves.mjs [path/to/WorldN.sav]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const root = path.join(here, '..');
const slot = (() => { try { return fs.readFileSync(path.join(root, 'data', 'save_slot.txt'), 'utf8').trim() || 'World1'; } catch { return 'World1'; } })();
if (/^World0$/i.test(slot)) { console.error('[visited-saves] refusing to read World0 (personal save)'); process.exit(1); }

function findSave() {
  if (process.argv[2]) return process.argv[2];
  const base = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'QueensDomain', 'Saved', 'SaveGames');
  for (const d of fs.readdirSync(base)) { const f = path.join(base, d, slot + '.sav'); if (fs.existsSync(f)) return f; }
  throw new Error('no ' + slot + '.sav under ' + base);
}

// Save-point data assets -> [route area, label] the atlas uses for that monument (labels such as Foyer / Lift Room repeat across areas, so the area is kept too). Mapping is from the game's string table keys.
const SAVE_LABELS = {
  GR_Camp_Save: ['gr', "Knight's Encampment"], GR_Graveyard_Save: ['gr', 'Cemetery Precipice'], GRSZ_save: ['sz', 'Halls Shrouded in Darkness'],
  Prison_1_Save: ['prison', 'Pit of Despair'], Prison_2_Save: ['sz', 'Crimson Grotto'],
  Forest_1_Save: ['frs', 'Cliff Edge'], Forest_2_Save: ['frs', 'Lakeside'], StoneGarden_1_Save: ['sg', 'Stone Hut'],
  Swamp_1_save: ['swamp', 'Decaying Great Tree'], Swamp_2_save: ['swamp', 'Crumbling Fortress'], Swamp_3_save: ['swamp', 'Temple Entrance'],
  AQ_RaiderCamp_Save: ['aqr', "Aganmi's Camp"], AQ_Cave_Save: ['aqr', 'Cave Entrance'], AQ_Cistern_Save: ['aqr', 'Sacred Cistern'],
  AQ_Prison_Save: ['aqr', 'Prison Corridor'], AQ_Lift_Save: ['aqr', 'Lift Room'],
};
const ALTAR_LABELS = {
  Ruins_Teleporter: ['gr', 'Isle of Neasied'], Aquatic_Teleporter: ['aqr', 'Obmuer Temple'], Forest_Teleporter: ['frs', 'Verdant Hollow'],
  StoneGarden_Teleporter: ['sg', 'Petrified Garden'], Swamp_Teleporter: ['swamp', 'Rotting Cavern'], Library_Teleporter: ['lib', 'Tower of Knowledge'],
  Mausoleum_Teleporter: ['maus', 'Deimpo Mausoleum'], Ancient_Teleporter: ['au', 'Ancient World'], Castle_Teleporter: ['cs', 'Siraatsu Castle'], ROS_Teleporter: ['ros', 'Record of Sin'],
};

const file = findSave();
const d = fs.readFileSync(file);
const latin = d.toString('latin1');
const section = (name, len) => { const i = latin.indexOf(name); return i < 0 ? '' : latin.slice(i, i + len); };
const saveSec = section('SavePointsVisited', 4000);
const saves = [...new Set([...saveSec.matchAll(/\/Game\/Blueprints\/Areas\/[\w/]+\/(\w+)\.\1/g)].map(m => m[1]))];
const tpSec = section('UnlockedTeleporters', 1500);
const altars = [...new Set([...tpSec.matchAll(/(\w+_Teleporter)/g)].map(m => m[1]))];

const out = {
  source: path.basename(file), read: new Date().toISOString(),
  saves: saves.map(s => ({ asset: s, region: SAVE_LABELS[s]?.[0] || null, label: SAVE_LABELS[s]?.[1] || null })),
  altars: altars.map(s => ({ asset: s, region: ALTAR_LABELS[s]?.[0] || null, label: ALTAR_LABELS[s]?.[1] || null })),
};
const unknown = [...out.saves, ...out.altars].filter(x => !x.label).map(x => x.asset);
fs.writeFileSync(path.join(root, 'data', 'visited_saves.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`[visited-saves] ${out.source}: ${out.saves.length} save points, ${out.altars.length} Wing Altars` + (unknown.length ? `; unmapped: ${unknown.join(', ')}` : ''));
