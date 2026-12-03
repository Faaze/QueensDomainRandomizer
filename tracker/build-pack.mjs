// Builds the PopTracker pack (tracker/pack) from randomizer/data/world.json and the rendered maps.
//   python tracker/render-maps.py && node tracker/build-pack.mjs
// The pack's logic is the generator's own: every location carries its requirement in the same OR-of-ANDs form,
// evaluated in Lua (scripts/logic.lua) against the items you hold, with events counted as done once reachable.
import fs from 'node:fs';
import path from 'node:path';
import { makeRules, COMBAT } from '../randomizer/lib/rules.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.join(here, '..');
const pack = path.join(here, 'pack');
const world = JSON.parse(fs.readFileSync(path.join(root, 'randomizer/data/world.json'), 'utf8'));
const maps = JSON.parse(fs.readFileSync(path.join(here, 'maps.json'), 'utf8'));
const version = JSON.parse(fs.readFileSync(path.join(here, 'version.json'), 'utf8')).version;
const rules = makeRules(world.macros);
const write = (p, s) => { fs.mkdirSync(path.dirname(path.join(pack, p)), { recursive: true }); fs.writeFileSync(path.join(pack, p), s); };
const slug = s => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const lua = v => typeof v === 'string' ? JSON.stringify(v) : Array.isArray(v) ? `{${v.map(lua).join(',')}}` : typeof v === 'object' && v ? `{${Object.entries(v).map(([k, x]) => `[${JSON.stringify(k)}]=${lua(x)}`).join(',')}}` : String(v);

// ------------------------------------------------------------------ items: the ones logic cares about
// Items whose only use in logic is one counted amount feed a single counter instead of one icon each:
//   treasures -> "Treasure Value" (their sell value, the shop's coin logic); meals and loose tickets -> "Meal Tickets".
// An item stays separate when a rule names one of its own tokens.
const ruleText = [...world.locations.map(l => l.requires || ''), ...Object.values(world.macros || {})].join(' ');
const named = new Set(ruleText.match(/[A-Za-z_]\w*/g) || []);
const POOLS = { TreasureCoins: { code: 'treasure_coins', name: 'Treasure Value (coins from selling treasures)', label: 'Treasure Value' },
  MealTicket: { code: 'meal_tickets', name: 'Meal Tickets', label: 'Meal Tickets' } };
const poolOf = i => { const k = Object.keys(i.counts || {}); return k.length === 1 && POOLS[k[0]] && !i.grants.some(g => named.has(g)) ? k[0] : null; };
const pooled = world.items.filter(i => i.classification.startsWith('progression') && poolOf(i));
const tracked = world.items.filter(i => i.classification.startsWith('progression') && !poolOf(i));
const itemCode = new Map(tracked.map(i => [i.name, slug(i.name)]));
const COUNTED_MAX = { 'Wind Gem': 5 };
const items = tracked.map(i => {
  const code = itemCode.get(i.name);
  const n = COUNTED_MAX[i.name] ?? i.copies;
  return n > 1
    ? { name: i.name, type: 'consumable', img: `images/items/${code}.png`, codes: code, max_quantity: n, min_quantity: 0, increment: 1, decrement: 1 }
    : { name: i.name, type: 'toggle', img: `images/items/${code}.png`, codes: code };
});
for (const [k, P] of Object.entries(POOLS)) {
  const max = pooled.filter(i => poolOf(i) === k).reduce((t, i) => t + i.counts[k] * i.copies, 0);
  if (max) items.push({ name: P.name, type: 'consumable', img: `images/items/${P.code}.png`, codes: P.code, max_quantity: max, min_quantity: 0, increment: 1, decrement: 1 });
}
items.push({ name: 'Standard logic (movement-only shortcuts in logic; off = casual, shortcuts shown yellow)', type: 'toggle', img: 'images/items/logic_standard.png', codes: 'logic_standard' });
items.push({ name: 'Goal', type: 'progressive', allow_disabled: false, codes: 'goal', stages: [1, 2, 3, 4].map(n => ({ name: `Ending ${n}`, codes: `goal_ending${n}`, img: `images/items/goal_${n}.png` })) });
write('items/items.json', JSON.stringify(items, null, 1));

// ------------------------------------------------------------------ logic tables for Lua
const providers = {}, weights = {};
for (const i of tracked) {
  for (const g of i.grants) { (providers[g] ||= []).push(itemCode.get(i.name)); if (g === 'FlyingSwordChargeRelic') (weights.Dash ||= []).push([itemCode.get(i.name), 1]); }
  for (const [k, v] of Object.entries(i.counts)) (weights[k] ||= []).push([itemCode.get(i.name), v]);
}
// pooled items count through their counter
for (const [k, P] of Object.entries(POOLS)) if (pooled.some(i => poolOf(i) === k)) (weights[k] ||= []).push([P.code, 1]);
const dnfLua = expr => rules.dnf(expr);
const events = world.locations.filter(l => l.flags.length).map(l => ({ r: dnfLua(l.requires), f: l.flags }));
const goals = Object.fromEntries(Object.entries(world.goals).map(([k, g]) => [k, dnfLua(g.requires)]));

// ------------------------------------------------------------------ locations: one pin per spot, one section per check
// A stop with several checks (a chest and the weapon beside it) is one pin; stops on the same spot (Umbada's shop
// listings) share a pin too. Every pin shows on its area's overview map and on its region map (tracker/maps.json,
// written by render-maps.py).
const areaOrder = world.areas.map(a => a.key).filter(k => maps[k]);
const mapOfKey = new Map(); // location key -> region map key
for (const [mk, m] of Object.entries(maps)) if (!m.overview) for (const k of m.keys || []) mapOfKey.set(k, mk);
const overviewKeys = new Map(Object.entries(maps).filter(([, m]) => m.overview).map(([mk, m]) => [mk, new Set(m.keys || [])]));
const stopOf = l => `${l.area}/${String(l.n ?? l.key).replace(/[a-z]+$/, '')}`;
const groups = new Map();
for (const l of world.locations) {
  if (!maps[l.area] || l.x === undefined || l.x === null) continue;
  const g = groups.get(stopOf(l)) || groups.set(stopOf(l), { area: l.area, parts: [] }).get(stopOf(l));
  g.parts.push(l);
}
// shop listings on the same spot (within 2 m, same area and map) share one pin
const SAME_SPOT = 200;
const pins = [];
for (const g of groups.values()) {
  const f = g.parts[0];
  const hit = f.kind === 'shop' && pins.find(p => p.area === g.area && p.stops[0].parts[0].kind === 'shop' && mapOfKey.get(p.stops[0].parts[0].key) === mapOfKey.get(f.key) &&
    Math.hypot(p.x - f.x, p.y - f.y, p.z - f.z) < SAME_SPOT);
  if (hit) hit.stops.push(g); else pins.push({ area: g.area, x: f.x, y: f.y, z: f.z, stops: [g] });
}
const ruleIndex = []; const ruleOf = new Map();
const ruleId = req => { if (!ruleOf.has(req)) { ruleOf.set(req, ruleIndex.length + 1); ruleIndex.push(dnfLua(req)); } return ruleOf.get(req); };
const locMapping = {};
const byArea = Object.fromEntries(areaOrder.map(k => [k, []]));
const usedNames = new Map();
const short = l => l.name.slice(l.name.indexOf(': ') + 2).replace(/ \((chest|beside the chest) \d+\/\d+\)$/, '').replace(/ \(\d+\/\d+\)$/, '');
// ---- readable pin names: "Area › Region › what is there, where" ----
// "What" is the physical spot (a chest, a meal pedestal, an egg, a boss...), not the vanilla item, so it stays true
// in a randomized seed; "where" is the nearest save crystal, wing altar or boss, with a map direction (up = north).
const atlas = JSON.parse(fs.readFileSync(path.join(root, 'data/atlas/atlas.json'), 'utf8'));
const marks = (atlas.markers || []).filter(m => m.pos && ['monument', 'altar', 'boss'].includes(m.category));
const what = l => {
  const t = (l.label || short(l)).replace(/ · pickup \(not on the atlas map\)$/, '');
  if (/^BOSS: /.test(t)) return 'Boss: ' + t.slice(6).replace(/ \(.*$/, '');
  if (/^MINIBOSS: /.test(t)) return 'Miniboss: ' + t.slice(10).replace(/ \(.*$/, '');
  if (/^ENEMY: /.test(t)) return t.slice(7).replace(/ \(.*$/, '') + ' (one-time kill)';
  if (/^MEMENTO: /.test(t)) return t.slice(9).replace(/ \(.*$/, '') + ' (ghost)';
  if (/^SHOP: /.test(t)) return 'Shop: ' + t.slice(6).replace(/ \(.*?\)$/, '');
  if (/^(STEP|NPC|MASTER|SKULL REWARD): /.test(t)) return t.replace(/^(\w+( \w+)?): /, (m, a) => a[0] + a.slice(1).toLowerCase() + ': ').replace(/ \(.*$/, '').replace(/ with the .*$/, '').replace(/ — .*$/, '');
  if (/^KEY: /.test(t)) return t.slice(5).replace(/ \(.*$/, '').replace(/ \d+$/, '') + ' spot';
  if (/^Chest \d+/.test(t) || l.kind === 'chest') return /Brass/.test(t) ? 'Brass chest' : /yellow chest|Mr Quackers/.test(t) ? "Umbada's yellow chest" : 'Chest';
  if (/^Silver Etched Skull/.test(t)) return 'Silver Etched Skull';
  if (/^Orbewa Egg/.test(t)) return 'Orbewa Egg';
  if (/\(meal \d+\)/.test(t)) return 'Meal pedestal';
  if (/^Food: /.test(t)) return 'Loose food';
  if (/^Secret Door/.test(t) || l.kind === 'secret_door') return 'Secret door';
  if (/· Treasure pickup$/.test(t)) return 'Treasure';
  if (/· Weapon pickup/.test(t)) return 'Weapon';
  if (/· Book pickup$|^Book: /.test(t)) return 'Book';
  return t.replace(/ · .*$/, '').replace(/ \(.*$/, '').replace(/ ×\d+$/, '').replace(/ \d+$/, '');
};
const DIRS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east']; // map y points down
const where = l => {
  const ms = marks.filter(m => m.region === l.area);
  if (!ms.length) return '';
  const d3 = m => Math.hypot(m.pos[0] - l.x, m.pos[1] - l.y, m.pos[2] - l.z);
  const m = ms.reduce((a, b) => d3(b) < d3(a) ? b : a);
  const dxy = Math.hypot(m.pos[0] - l.x, m.pos[1] - l.y), dz = l.z - m.pos[2];
  const name = m.category === 'boss' ? `${m.label}'s arena` : m.category === 'altar' ? `the ${m.label} Wing Altar` : `the ${m.label} save crystal`;
  const hz = dz > 1000 ? ', high up' : dz < -1000 ? ', below' : '';
  if (dxy < 1500) return `at ${name}${hz}`;
  const a = Math.round(Math.atan2(l.y - m.pos[1], l.x - m.pos[0]) / (Math.PI / 4));
  return dxy > 10000 ? `far ${DIRS[(a + 8) % 8]} of ${name}${hz}` : `${Math.round(dxy / 100)} m ${DIRS[(a + 8) % 8]} of ${name}${hz}`;
};
const regionName = l => { const mk = mapOfKey.get(l.key); return mk ? maps[mk].name : ''; };
const niceName = (p, l) => [world.areas.find(a => a.key === p.area).name, regionName(l)].filter(Boolean).join(' › ') + ' › ' + what(l) + (where(l) ? ', ' + where(l) : '');
// a location the maps were rendered without (new since render-maps.py ran: Knight Ekonta's gift) goes on the region
// map of the nearest location of its area that has one
const located = world.locations.filter(l => l.x != null && mapOfKey.get(l.key));
const nearestRegion = p => { let best = null, bd = Infinity;
  for (const l of located) if (l.area === p.area) { const d = Math.hypot(l.x - p.x, l.y - p.y, l.z - p.z); if (d < bd) { bd = d; best = mapOfKey.get(l.key); } }
  return best; };
const pinXY = (mk, p) => { const m = maps[mk]; return { map: mk, x: Math.round((p.x - m.x0) * m.scale), y: Math.round((p.y - m.y0) * m.scale) }; };
const spotUse = new Map();
for (const p of pins) {
  const first = p.stops[0].parts[0];
  const labels = p.stops.map(g => g.parts[0].label || short(g.parts[0]));
  const shop = p.stops.length > 1 && p.stops.every(g => g.parts[0].kind === 'shop');
  let name = shop ? `Umbada's Shop (${p.stops.length} listings)` : first.name.replace(/ \(\d+\)$/, ''); // the short location name (randomizer/lib/names.mjs)
  const k = `${p.area}/${name}`; const n = usedNames.get(k) || 0; usedNames.set(k, n + 1); if (n) name = `${name} #${n + 1}`;
  const sections = []; const secNames = new Map();
  for (const g of p.stops) for (const [i, l] of g.parts.entries()) {
    let sname = p.stops.length > 1 ? l.name.replace(/^Umbada's Shop - /, '') : (l.event ? 'Event' : g.parts.length > 1 ? `Item ${i + 1}` : 'Item');
    if (p.stops.length > 1 && g.parts.length > 1) sname += ` (${i + 1})`;
    const c = secNames.get(sname) || 0; secNames.set(sname, c + 1); if (c) sname += ` [${c + 1}]`;
    if (l.id) locMapping[l.id] = `@${world.areas.find(a => a.key === p.area).name}/${name}/${sname}`;
    sections.push({ name: sname, item_count: 1, access_rules: [`$qd_access|${ruleId(l.requires)}`] });
  }
  const mapLocs = [];
  const known = overviewKeys.get(p.area)?.has(first.key) || mapOfKey.has(first.key);
  if (overviewKeys.get(p.area)?.has(first.key) || (!known && maps[p.area])) mapLocs.push(pinXY(p.area, p));
  const rm = mapOfKey.get(first.key) || nearestRegion(p); if (rm) mapLocs.push(pinXY(rm, p));
  if (!mapLocs.length) mapLocs.push(pinXY(p.area, p));
  // two pins on the same spot of a map (Ekonta's gift and his ghost's memento) would hide each other: shift the later one
  for (const ml of mapLocs) { const k = `${ml.map}/${ml.x}/${ml.y}`; const n = spotUse.get(k) || 0; spotUse.set(k, n + 1); if (n) { ml.x += 14 * n; ml.y += 8 * n; } }
  byArea[p.area].push({ name, access_rules: [`$qd_access|${ruleId(first.requires)}`], sections, map_locations: mapLocs });
}
const locations = areaOrder.map(k => ({ name: maps[k].name, chest_unopened_img: 'images/ui/chest.png', chest_opened_img: 'images/ui/chest_open.png', children: byArea[k] }));
write('locations/locations.json', JSON.stringify(locations, null, 1));
const regionMaps = k => Object.keys(maps).filter(mk => !maps[mk].overview && maps[mk].area === k);
write('maps/maps.json', JSON.stringify(Object.keys(maps).filter(mk => maps[mk].overview ? areaOrder.includes(mk) : areaOrder.includes(maps[mk].area))
  .map(mk => ({ name: mk, location_size: maps[mk].overview ? 14 : 20, location_border_thickness: 2, img: `images/maps/${mk}.png` })), null, 1));

// ------------------------------------------------------------------ layouts
const keyItems = tracked.filter(i => i.classification === 'progression').map(i => itemCode.get(i.name));
const counted = tracked.filter(i => i.classification === 'progression_skip_balancing').map(i => itemCode.get(i.name));
const rowsOf = (arr, w) => Array.from({ length: Math.ceil(arr.length / w) }, (_, r) => arr.slice(r * w, r * w + w));
// item panel: similar items side by side, one small group per kind
const byName = new Map(tracked.map(i => [i.name, i]));
const GROUPS = [
  ['Progress', i => /^(Holy Sword Endu|Wind Gem|True Holy Sword Akunra|Storm Gem|Strange Mushroom|Mask of Second Sight|Memento Mirror|Spectral Sword|Unok's Remains|Wodaso's Power Cube|Energy Cell|Small Energy Cell)$|'s Lens$/.test(i.name)],
  ['Counters', i => i.classification === 'progression_skip_balancing' || i.copies > 1 && !i.counts?.Throwable],
  ['Weapons', i => i.weapon || /^(Azure Torch|Shock Rifle|Trident \(weapon\))$/.test(i.name)],
  ['Throwables', i => i.counts?.Throwable],
  ['Seal Breakers & Trident Keys', i => /Seal Breaker|Trident Key/.test(i.name)],
  ['Slates, Tiaras & Jigeki Keys', i => /Slate|Tiara|Jigeki key/.test(i.name)],
  ['Keys & Figurines', i => /Key|Figurine/.test(i.name)],
  ['Data Modules', i => /Data Module/.test(i.name)],
  ['Mementos', i => /Memento$/.test(i.name)],
  ['Books', i => i.counts?.Book],
  ['Other', () => true],
];
const placedCodes = new Set();
const groupBlocks = [];
for (const [title, test] of GROUPS) {
  const codes = [];
  if (title === 'Progress') codes.push('goal', 'logic_standard');
  if (title === 'Counters') for (const P of Object.values(POOLS)) if (items.some(x => x.codes === P.code)) codes.push(P.code);
  for (const i of tracked) { const c = itemCode.get(i.name); if (!placedCodes.has(c) && test(i)) { codes.push(c); placedCodes.add(c); } }
  if (codes.length) groupBlocks.push({ type: 'group', header: title, content: { type: 'itemgrid', item_margin: '1,1', item_size: '28,28', rows: rowsOf(codes, 8) } });
}
// two side-by-side columns, split where the heights balance, so the panel fits a normal window height
const heightOf = b => 24 + b.content.rows.length * 30;
const totalH = groupBlocks.reduce((t, b) => t + heightOf(b), 0);
let acc = 0, split = groupBlocks.length;
for (let i = 0; i < groupBlocks.length; i++) { if (acc + heightOf(groupBlocks[i]) / 2 > totalH / 2) { split = i; break; } acc += heightOf(groupBlocks[i]); }
const column = blocks => ({ type: 'array', orientation: 'vertical', margin: '0,2', content: blocks });
const itemGrid = { type: 'array', orientation: 'horizontal', margin: '2,0', content: [column(groupBlocks.slice(0, split)), column(groupBlocks.slice(split))] };
write('layouts/tracker.json', JSON.stringify({
  tracker_default: { type: 'container', background: '#101218', content: { type: 'dock', dropshadow: true, content: [
    { type: 'dock', dock: 'left', v_alignment: 'stretch', content: [itemGrid] },
    { type: 'tabbed', tabs: areaOrder.map(k => ({ title: maps[k].name, content: regionMaps(k).length
      ? { type: 'tabbed', tabs: [{ title: 'Overview', content: { type: 'map', maps: [k] } }, ...regionMaps(k).map(mk => ({ title: maps[mk].name, content: { type: 'map', maps: [mk] } }))] }
      : { type: 'map', maps: [k] } })) },
  ] } },
  tracker_broadcast: { type: 'container', background: '#00ff00', content: { type: 'itemgrid', item_margin: '2,2', item_size: 40, rows: rowsOf(['goal', 'wind_gem', ...keyItems.slice(0, 31)], 8) } },
}, null, 1));
write('layouts/broadcast.json', JSON.stringify({ tracker_broadcast: { type: 'layout', key: 'tracker_broadcast' } }, null, 1));

// ------------------------------------------------------------------ Lua data + scripts
write('scripts/logic_data.lua', `-- generated by tracker/build-pack.mjs; do not edit
QD_RULES = ${lua(ruleIndex)}
QD_EVENTS = ${lua(events)}
QD_PROVIDERS = ${lua(providers)}
QD_WEIGHTS = ${lua(weights)}
QD_GOALS = ${lua(goals)}
QD_COMBAT = ${lua(Object.fromEntries(Object.entries(COMBAT).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([n, t]) => ['n' + n, t]))])))}
`);
const apItems = Object.fromEntries([...tracked.map(i => [i.id, [itemCode.get(i.name), items.find(x => x.codes === itemCode.get(i.name)).type]]),
  ...pooled.map(i => [i.id, [POOLS[poolOf(i)].code, 'consumable', i.counts[poolOf(i)]]])]); // {code, type, amount}
write('scripts/autotracking/item_mapping.lua', `-- generated: Archipelago item id -> {code, type}\nITEM_MAPPING = ${lua(Object.fromEntries(Object.entries(apItems).map(([k, v]) => [`${k}`, v]))).replace(/\["(\d+)"\]/g, '[$1]')}\n`);
write('scripts/autotracking/location_mapping.lua', `-- generated: Archipelago location id -> tracker section\nLOCATION_MAPPING = ${lua(Object.fromEntries(Object.entries(locMapping).map(([k, v]) => [k, [v]]))).replace(/\["(\d+)"\]/g, '[$1]')}\n`);
write('manifest.json', JSON.stringify({
  name: "Queen's Domain Randomizer", game_name: "Queen's Domain", package_uid: 'queens_domain_randomizer', package_version: version,
  platform: 'pc', author: 'Faaze', min_poptracker_version: '0.25.0',
  variants: { standard: { display_name: 'Map Tracker', flags: ['ap', 'uat'] } }, // uat: the local bridge for generator seeds (tools/QDTrackerBridge.ps1)
}, null, 1));
fs.writeFileSync(path.join(here, 'icons.json'), JSON.stringify(Object.fromEntries([...tracked.map(i => [itemCode.get(i.name), i.name]), ...[1, 2, 3, 4].map(n => [`goal_${n}`, `E${n}`]), ...Object.values(POOLS).map(P => [P.code, P.label]), ['logic_standard', 'Std Logic']]), null, 1));
console.log(`pack: ${items.length} items, ${pins.length} pins (${groups.size} stops), ${Object.keys(maps).length} maps, ${ruleIndex.length} distinct rules, ${Object.keys(locMapping).length} AP locations mapped`);
