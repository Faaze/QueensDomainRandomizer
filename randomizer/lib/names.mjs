// Short, readable location names shared by the Archipelago world, the spoiler and the PopTracker pack:
//   "<Area> - <Region> - <what is there>"            e.g. "Isle of Neasied - Dungeon - Chest"
// "What" is the physical spot (a chest, a meal pedestal, an egg, a boss), not the vanilla item, so the name stays
// true once items are shuffled. Regions are the tracker's region maps (tracker/maps.json, from render-maps.py).
// Names that would repeat get " 2", " 3"... in route order; the parts of one stop (a chest and the weapon beside
// it) get "(1)", "(2)".
import fs from 'node:fs';
import path from 'node:path';

export function what(l) {
  const t = String(l.label || '').replace(/ · pickup \(not on the atlas map\)$/, '');
  if ((l.game?.actors || []).includes('100_GR/Knight_RustySwordPickup_2')) return "Knight Ekonta's Gift";
  if (/^BOSS: /.test(t)) return 'Boss: ' + t.slice(6).replace(/ \(.*$/, '');
  if (/^MINIBOSS: /.test(t)) return 'Miniboss: ' + t.slice(10).replace(/ \(.*$/, '');
  if (/^ENEMY: /.test(t)) return t.slice(7).replace(/ \(.*$/, '');
  if (/^MEMENTO: /.test(t)) return t.slice(9).replace(/ \(.*$/, '');
  if (/^SHOP: /.test(t)) return 'Shop: ' + t.slice(6).replace(/ \(.*?\)$/, '').replace(/^Buy (the )?/, '');
  if (/^(STEP|NPC|MASTER|SKULL REWARD): /.test(t))
    return t.replace(/^(\w+( \w+)?): /, (m, a) => a[0] + a.slice(1).toLowerCase() + ': ').replace(/ \(.*$/, '').replace(/ with the .*$/, '').replace(/ — .*$/, '').replace(/ → .*$/, '');
  if (/^KEY: /.test(t)) return t.slice(5).replace(/ \(.*$/, '').replace(/ \d+$/, '') + ' Spot';
  if (/^Chest \d+/.test(t) || l.kind === 'chest') return /Brass/.test(t) ? 'Brass Chest' : 'Chest';
  if (/^Spend \d+ coins at Umbada/.test(t)) return "Umbada's Gift (1000 coins spent)";
  if (/yellow chest|Mr Quackers/.test(t)) return 'Yellow Chest';
  if (/^Silver Etched Skull/.test(t)) return 'Silver Etched Skull';
  if (/^Orbewa Egg/.test(t)) return 'Orbewa Egg';
  if (/\(meal \d+\)/.test(t)) return 'Meal Pedestal';
  if (/^Food: /.test(t)) return 'Loose Food';
  if (/^Secret Door/.test(t) || l.kind === 'secret_door') return 'Secret Door';
  if (/· Treasure pickup$/.test(t)) return 'Treasure';
  if (/· Weapon pickup/.test(t)) return 'Weapon';
  if (/· Book pickup$|^Book: /.test(t)) return 'Book';
  return t.replace(/ · .*$/, '').replace(/ \(.*$/, '').replace(/ ×\d+$/, '').replace(/ \d+$/, '').replace(/ \+ .*$/, '') || 'Item';
}

export function regionsFromTrackerMaps(root) {
  const p = path.join(root, 'tracker', 'maps.json');
  const out = new Map();
  if (!fs.existsSync(p)) return out;
  for (const m of Object.values(JSON.parse(fs.readFileSync(p, 'utf8')))) if (!m.overview) for (const k of m.keys || []) out.set(k, m.name);
  return out;
}

// sets l.name on every location (keeps the old one as l.longName)
export function applyNames(locations, regionOf) {
  const stopKey = l => `${l.area}/${String(l.n).replace(/[a-h]$/, '')}`;
  const partsOf = new Map();
  for (const l of locations) { const k = stopKey(l); partsOf.set(k, (partsOf.get(k) || 0) + 1); }
  const partIdx = new Map(); const used = new Map();
  // locations the tracker maps were rendered without take the region of the nearest location of their area
  const withRegion = locations.filter(x => x.x != null && regionOf.get(x.key));
  const nearestRegionOf = l => { if (l.x == null) return null; let best = null, bd = Infinity;
    for (const x of withRegion) if (x.area === l.area) { const d = Math.hypot(x.x - l.x, x.y - l.y, x.z - l.z); if (d < bd) { bd = d; best = regionOf.get(x.key); } }
    return best; };
  for (const l of locations) {
    l.longName = l.name;
    if (l.kind === 'shop') { const base = `Umbada's Shop - ${what(l).replace(/^Shop: /, '')}`; l.name = base + (/\((\d+)\/(\d+)\)$/.test(l.longName) ? ' ' + l.longName.match(/\((\d+\/\d+)\)$/)[1] : ''); }
    else {
      const region = regionOf.get(l.key) || nearestRegionOf(l);
      let base = [l.areaName, region && region !== l.areaName ? region : null, what(l)].filter(Boolean).join(' - ');
      const k = stopKey(l);
      if (partsOf.get(k) > 1 && !l.event) { const i = (partIdx.get(k) || 0) + 1; partIdx.set(k, i); base += ` (${i})`; }
      l.name = base;
    }
    const n = (used.get(l.name) || 0) + 1; used.set(l.name, n);
  }
  // repeated names: number them all in route order ("... - Meal Pedestal 1", "... 2")
  const seen = new Map();
  for (const l of locations) if (used.get(l.name) > 1) { const i = (seen.get(l.name) || 0) + 1; seen.set(l.name, i); l.name = l.name.replace(/( \(\d+\))?$/, m => ` ${i}${m}`); }
  return locations;
}
