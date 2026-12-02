// Writes the BestiaryFull event into logic/progression.json from the game data:
//   every EnemyData that counts for the bestiary (data/probe/bestiary_flags.json) must be killable, so each counted
//   enemy type needs one level it lives in (logic/enemies.json) to be open. For a type found in several levels the
//   level that opens earliest in the unrandomized game is used (randomizer/data/world.json, vanillaSphere).
//   Enemies that no spawner places (boss phases, summons) are tied to the event that starts their fight.
//   node tools/bestiary-rule.mjs [--dry]
import fs from 'node:fs';
import path from 'node:path';
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const P = read('logic/progression.json');
const E = read('logic/enemies.json').enemies;
const B = read('data/probe/bestiary_flags.json');
const W = read('randomizer/data/world.json');
const SCRIPTED = { // EnemyData with no spawner of its own: the fight that brings it in
  Queen_Nude_Data: 'QueenSiraatsu & SecretSword', RoyalDuo_Data: 'CastleDukes', FishWifeEvil_Group_Data: 'FishWifeQuestDone',
  Necronomicon_Eater_Data: 'NecronomiconDefeated', Necronomicon_Eye_Data: 'NecronomiconDefeated', Necronomicon_Goat_Data: 'NecronomiconDefeated',
  NecroZombie_Data: 'NecronomiconDefeated', BlackFlamingSkull_Data: '', FlamingSkull_Data: '',
};
// per-enemy access found in play, beyond its level's entry (the spot inside the level)
const ENEMY_EXTRA = {
  MechaKnight_DualAxe_ShopIsland: '@UmbadaIsland', // Forgotten Sentinel: Umbada's island = 10 dashes or duck + hut key from inside (player 2026-12-01)
  DrillRobot_Brass_Data: 'SkullFlight',        // Brass Drilling Unit: Tower roof, flight only (player 2026-12-01)
  Golem_WhiteTree_Data: 'TridentKey_00_Data & TridentKey_01_Data & TridentKey_02_Data & TridentKey_03_Data & TridentKey_04_Data', // White Tree Guardian: golden room behind the 5 Trident Keys (player 2026-12-01)
  Orbiter_Data: 'StrangeExplorer',             // Strange Explorer: needs all 10 data modules (its own event)
};
const levelSphere = new Map();
for (const l of W.locations) if (l.level && l.vanillaSphere != null) levelSphere.set(l.level, Math.min(levelSphere.get(l.level) ?? 1e9, l.vanillaSphere));
const entryOf = lv => { const k = Object.keys(P.level_entry).sort((a, b) => b.length - a.length).find(k => lv.startsWith(k)); return k ? P.level_entry[k].requires : ''; };
const terms = new Set(), used = {}, unknown = [];
for (const [name, info] of Object.entries(B.data)) {
  if (info.noCount) continue;
  const e = E[name]; if (!e || !e.levels.length) { unknown.push(name); continue; }
  const lv = [...e.levels].sort((a, b) => (levelSphere.get(a) ?? 1e9) - (levelSphere.get(b) ?? 1e9))[0];
  used[lv] = (used[lv] || 0) + 1;
  const req = entryOf(lv); if (req) terms.add(req.includes('|') ? `(${req})` : req);
  if (ENEMY_EXTRA[name]) terms.add(ENEMY_EXTRA[name]);
}
const extra = [];
for (const [name, info] of Object.entries(B.not_spawner_placed || {})) { if (info.noCount) continue; const r = SCRIPTED[name]; if (r) terms.add(r); else extra.push(name); }
// OR-containing level entries: keep them as macros so the requirement stays one product
const orTerms = [...terms].filter(t => t.startsWith('('));
P.macros = P.macros || {};
let mi = 0; const plain = [...terms].filter(t => !t.startsWith('('));
for (const t of orTerms) { const m = `Bestiary_${++mi}`; P.macros[m] = t.slice(1, -1); plain.push('@' + m); }
const requires = [...new Set(plain.flatMap(t => t.split('&').map(s => s.trim())))].join(' & ');
const ev = { id: 'BestiaryFull', area: 'lib', level: '300_LIB', label: 'STEP: complete the bestiary (every enemy type that counts)', at: [30357, -928, 8449],
  requires, grants: ['BestiaryFull'],
  why: `Bestiary % = kills of every EnemyData without DoNotCountForBestiaryTotal (BestiaryStatusGetter; pak read 2026-12-01). Built by tools/bestiary-rule.mjs from ${Object.values(used).reduce((a, b) => a + b, 0)} counted enemy types in ${Object.keys(used).length} levels. Not modelled: spawn conditions inside a level (needs_flag in logic/enemies.json)${extra.length ? '; no known trigger for ' + extra.join(', ') : ''}.`,
  confidence: 'game data (levels) + estimate (spawn conditions)' };
const i = P.events.findIndex(e => e.id === 'BestiaryFull');
if (i >= 0) P.events[i] = ev; else P.events.push(ev);
console.log(ev.requires); console.log(ev.why); if (unknown.length) console.log('no level data:', unknown.join(', '));
if (!process.argv.includes('--dry')) fs.writeFileSync(path.join(root, 'logic/progression.json'), JSON.stringify(P, null, 1) + '\n');
