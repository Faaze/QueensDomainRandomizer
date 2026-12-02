// Prototype randomizer: shuffles location contents with the route logic and writes a spoiler log + playthrough.
// usage: node tools/randomize.mjs [seed] [goal-level]   (default goal: entering Deimpo Mausoleum, 400_MAUS_entrance)
// Reads data/route.json (locations, logic, vanilla grants) and logic/progression.json (macros, level entry).
// Nothing here touches game files: it only decides "what would go where" and checks the seed is beatable.
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const route = JSON.parse(fs.readFileSync(path.join(root, 'data/route.json'), 'utf8'));
const P = JSON.parse(fs.readFileSync(path.join(root, 'logic/progression.json'), 'utf8'));
const seedArg = process.argv[2] || 'QD-0001';
const VANILLA = seedArg === 'vanilla';
const goalLevel = process.argv[3] || 'Ending1';
// mode 'full' (default): every location is fair game. 'story': areas the goal never needs (route stop flag 'optional',
// from progression.json goals) hold filler only, so the seed never sends you off the main path for a key item.
const MODE = process.argv[4] || 'full';
const GOALS = { Ending1: 'QueenSiraatsu' }; // Ending 1: beat Queen Siraatsu
const names = { ...(route.names || {}), ...(P.names || {}),
  RustySword_Item: 'Rusted Short Sword', WoodClub_Item: 'Wooden Club', JarHammer_Item: 'Jar Club', BasicSpear_Item: 'Rusted Spear', TridentKeyTrident_Item: 'Trident (weapon)',
  SecretSword: 'Secret Sword', Rusted_GreatAxe_Item: 'Rusted Greataxe', RustedGreatSword_Item: 'Rusted Greatsword', Rusted_LongHammer_Item: 'Rusted Longhammer',
  Rusted_LeafBlade_Item: 'Rusted Leaf Blade', Rusted_Great_MorningStar_Item: 'Rusted Great Morning Star',
  DAquaDoorKey_1_Data: 'Dark Triangular Slate', DAquaDoorKey_2_Data: 'Dark Triangular Slate', DAquaDoorKey_3_Data: 'Dark Triangular Slate', DAquaDoorKey_4_Data: 'Dark Triangular Slate' };

// ---------- RNG ----------
function xmur(str) { let h = 1779033703 ^ str.length; for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; } return () => { h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return (h ^= h >>> 16) >>> 0; }; }
function rngFrom(seed) { let a = xmur(seed)(); return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const shuffle = (arr, rnd) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };

// ---------- logic ----------
function dnf(expr, depth = 0) {
  if (!expr || !expr.trim()) return [[]];
  const out = [];
  for (const alt of expr.split('|')) {
    let acc = [[]];
    for (const raw of alt.split('&')) {
      const t = raw.trim(); if (!t) continue;
      const sub = t.startsWith('@') && depth < 6 ? dnf(P.macros[t.slice(1)] || '', depth + 1) : [[t]];
      const next = []; for (const a of acc) for (const b of sub) next.push([...a, ...b]); acc = next;
    }
    out.push(...acc);
  }
  return out;
}
// skull donations are named SkullsN in progression.json; here they are counted like eggs
const alias = t => { const m = /^Skulls(\d+)$/.exec(t); return m ? `Skull>=${m[1]}` : t; };
function met(expr, inv) {
  return dnf(expr).some(c => c.every(raw => {
    const t = alias(raw);
    const d = /^Dash>=(\d+)$/.exec(t); if (d) return (inv.items.has('FlyingSword') ? (inv.count.Dash || 0) : 0) >= +d[1]; // wind gems only work once you hold Endu
    const k = /^(\w+)>=(\d+)$/.exec(t); if (k) return (inv.count[k[1]] || 0) >= +k[2];
    return inv.items.has(t);
  }));
}
const newInv = () => ({ items: new Set(), count: {} });
function addItem(inv, it) {
  for (const g of it.grants) { inv.items.add(g); if (g === 'FlyingSwordChargeRelic') inv.count.Dash = (inv.count.Dash || 0) + 1; }
  for (const [k, v] of Object.entries(it.counts)) inv.count[k] = (inv.count[k] || 0) + v;
}

// ---------- locations and vanilla items ----------
const referenced = new Set();
for (const a of route.areas) for (const st of a.stops) for (const c of dnf(st.logicRequires ?? st.requires)) for (const t of c) referenced.add(alias(t));
const goalReq = P.level_entry[goalLevel]?.requires || GOALS[goalLevel] || goalLevel;
for (const c of dnf(goalReq)) for (const t of c) referenced.add(t);
// Story flags stay with their location (a boss stays "beaten", a beacon stays lit); everything else a location
// hands out is an item and goes into the pool.
const eventIds = new Set((P.events || []).map(e => e.id));
const isFlag = g => eventIds.has(g) || /^(Mastered_|TowerBeacon|SkullReward)/.test(g) ||
  ['FishWifeQuestDone', 'MausoleumBosses', 'CastleDukes', 'TempleDragons', 'PowerTowers'].includes(g);
const isSkull = st => /^Silver Etched Skull \d+$/.test(st.label) || /SkullKeyRelic/.test((st.actors || []).join(','));
const cleanLabel = st => st.label.replace(/^(KEY|BOSS|NPC|ENEMY|MINIBOSS|STEP|MASTER|SKULL REWARD): /, '').replace(/ · (pickup|Book pickup|Weapon pickup|Treasure pickup).*$/, '').replace(/ \(not on the atlas map\)/, '').trim();
const cn = { Egg: 'Orbewa Egg', Skull: 'Silver Etched Skull', RaiderNecklace: 'Raider Necklace' };
const isProg = (grants, counts) => grants.some(g => referenced.has(g) || g === 'FlyingSwordChargeRelic') || Object.keys(counts).length > 0;
function itemName(st, grants, counts, prog) {
  const nk = Object.keys(counts).filter(k => k !== 'Throwable' && k !== 'Book'); // secondary tallies: keep the item's own name
  if (nk.length) return nk.map(k => cn[k] || k).join(' + ') + (/ \+ /.test(st.label) && !st.label.startsWith('Orbewa') ? ' (+ ' + st.label.split(' + ').slice(1).join(' + ') + ')' : '');
  if (grants.length) return [...new Set(grants.filter(g => g !== 'FlyingSwordChargeRelic' || grants.length === 1).map(g => g === 'FlyingSwordChargeRelic' ? 'Wind Gem' : (names[g] || g)))].join(' + ');
  return cleanLabel(st).replace(/^Erma.*→ /, '').replace(/^Captain Aganmi.*→ /, '').replace(/^SHOP: /, '');
}
const THROW_ITEMS = new Set(['DefaultDagger', 'Chakram', 'Needle', 'HomingDagger', 'ParalyzeDagger', 'DiseaseDagger', 'ThrowingAxe', 'PoisonDagger', 'VampireDagger', 'KingsDagger', 'ExplodeDagger', 'TechDagger', 'EnergyDagger', 'MagicFireDagger', 'WeakenDagger', 'FreezeDagger', 'WindCutter', 'StrangeStoneBlock', 'ShopStoneBlock', 'Fireball', 'Vineshroom', 'SpikeBall', 'ThrowingDuckDagger']);
const locs = [];
for (const a of route.areas) for (const st of a.stops) {
  if (st.purchase) continue; // shop: rebuilt below from the game's own stock table, one location per listing
  const counts = { ...(st.counts || {}) }; if (isSkull(st)) counts.Skull = (counts.Skull || 0) + 1;
  const grants = st.grants || [];
  const flags = grants.filter(isFlag), itemGrants = grants.filter(g => !isFlag(g));
  const evId = ((st.actors || []).find(x => x.startsWith('event:')) || '').slice(6);
  if (evId) flags.push('Ev:' + evId);
  // a location that only sets flags (a puzzle step, a boss with no drop, a mastery with no break item) is not a check
  const fixed = /^STEP:/.test(st.label) || ((st.event || st.mastery) && !itemGrants.length && !/^NPC:/.test(st.label));
  const prog = isProg(itemGrants, counts);
  const kind = st.mastery ? 'mastery' : /^BOSS:/.test(st.label) ? 'boss' : /^SKULL REWARD/.test(st.label) ? 'skull reward' : /^NPC:/.test(st.label) ? 'npc' : st.event ? 'event' : 'pickup';
  // a boss or NPC that hands out two separate items (the Necronomicon: Acid Vial + Gold Duck) = two locations
  // ...and a pickup flagged split_items in progression.json (the Dagger Belt: KnifeBelt_KeyItem + 3 Throwing Daggers)
  // a chest: one location per distinct item inside (consumables/coins in it are one bundle), from build-route's chestParts
  const cpk = p => p.items.map(i => i.replace(/x\d+$/, ''));
  const chest = st.chestParts && st.chestParts.length > 1 ? st.chestParts : null;
  const parts = chest ? chest.map((p, i) => [...new Set([...cpk(p).filter(g => itemGrants.includes(g)), ...(i ? [] : itemGrants.filter(g => !chest.some(q => cpk(q).includes(g))))])]) : ((st.event || st.splitItems) && itemGrants.length > 1) ? itemGrants.map(g => [g]) : [itemGrants];
  const partCounts = i => { if (parts.length === 1) return counts; const c = i ? {} : { ...counts };
    if (chest) { delete c.Throwable; delete c.Book; delete c.Skull; const ks = cpk(chest[i]); if (ks.some(k => THROW_ITEMS.has(k))) c.Throwable = 1; if (ks.some(k => /^BookKey_00_/.test(k))) c.Book = 1; return c; }
    if (counts.Throwable) { delete c.Throwable; if (THROW_ITEMS.has(parts[i][0])) c.Throwable = 1; } return c; };
  const human = k => names[k] || k.replace(/_(Item|ItemData|Data\d*|Data|Pickup\w*)$/, '').replace(/_\d+$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
  const partName = i => chest[i].bundle ? 'Supplies: ' + chest[i].items.map(x => { const m = /^(.*?)x(\d+)$/.exec(x); return m ? (+m[2] > 1 ? m[2] + ' ' : '') + human(m[1]) : human(x); }).join(', ') : human(cpk(chest[i])[0]);
  parts.forEach((ig, i) => locs.push({ area: a.name, key: a.key, n: parts.length > 1 ? `${st.n}${'abcdef'.at(i)}` : st.n, label: st.label + (chest ? ` (${chest[i].outside ? 'beside the chest' : 'chest item'} ${i + 1} of ${parts.length}: ${partName(i)})` : parts.length > 1 ? ` (drop ${i + 1} of ${parts.length})` : ''),
    req: st.logicRequires ?? st.requires ?? '', fixed, purchase: false, flags: i ? [] : flags, kind, optional: !!st.optional,
    vanilla: { name: chest ? (ig.length ? itemName(st, ig, {}, true) : partName(i)) : itemName(st, ig, partCounts(i), isProg(ig, partCounts(i))), grants: ig, counts: partCounts(i), progression: isProg(ig, partCounts(i)) }, item: null }));
}
// ---------- shop: one location per one-time listing (data/probe/shop_stock.json, read from the pak) ----------
// A listing keeps its own requirements (shop level, a held item, a note read) and its own price, whatever item lands in it.
{
  const S = JSON.parse(fs.readFileSync(path.join(root, 'data/probe/shop_stock.json'), 'utf8')).Stock;
  const str = JSON.parse(fs.readFileSync(path.join(root, 'data/probe/strings_en.json'), 'utf8'));
  const base = (route.areas.find(a => a.key === 'umbada').stops.find(s => /Cestus/.test(s.label)) || {}).logicRequires || 'StoneDuckShopUnlock';
  const UNLOCK = { PuwemaRapier_Item: 'Mastered_Rusted_LeafBlade', RuneVisionCharm: 'RuneVisionCharm', SecretSword: 'SecretSword', JarHammerTreasure_Data: 'JarHammerTreasure_Data',
    BasicSpearEvolved_Item: 'Mastered_BasicSpear', RustedSwordEvolved_Item: 'Mastered_RustySword', TridentKey_02_Data: 'TridentKey_02_Data', WoodClubEvolved_Item: 'Mastered_WoodClub',
    ForestFlameAxe_Item: 'Mastered_Rusted_GreatAxe', JigekiGMS_Item: 'Mastered_Rusted_Great_MorningStar', WodasoGreatSword_Item: 'Mastered_RustedGreatSword', Sipeha_LongHammer_Item: 'Mastered_Rusted_LongHammer' };
  const NSD = { ReadNote_AQR_SZ_GreenRoomNote_1: 'Note:GreenRoom', ErmaInitialGreetDone: 'Dagoom', FirstTimeScientistSpeak: 'Ev:ScientistTalk', LizerTreasuresAcquired: 'Note:LizerTreasures', ChefInitialGreet: '' };
  for (const l of locs) { if (/Treasure Hunter's Note III/.test(l.label)) l.flags.push('Note:GreenRoom'); if (/^Lizer Treasures/.test(l.label)) l.flags.push('Note:LizerTreasures'); }
  const ASSET = { Cestus: 'Cestus', TridentKey_03_Data: 'TridentKey_03_Data', EnergyCell_Half: 'EnergyCell_Half' };
  let n = 0; const shopArea = route.areas.find(a => a.key === 'umbada');
  for (const [k, e] of S) {
    if (e.bInfiniteStock || (e.ItemsToGrant || []).some(x => /\/Items\/Consumables\//.test(x[0]))) continue; // consumables are not checks
    const asset = (e.ItemsToGrant?.[0]?.[0] || '').split('.').pop();
    // throwing weapons: each of the BaseStock purchases is a one-time +1 carry capacity (player 2026-11-29), unlocked by owning it
    const N = Math.max(1, e.BaseStock || 1), cap = /^trw_/.test(k) && N > 1;
    const token = cap ? null : ASSET[asset] || (referenced.has(asset) ? asset : null);
    const ul = e.UnlockItem !== 'None' ? e.UnlockItem.split('.').pop() : '';
    const unlock = ul ? (UNLOCK[ul] || ul) : '';
    const nsd = e.RequiredNSD !== 'None' ? NSD[e.RequiredNSD] ?? ('NSD:' + e.RequiredNSD) : '';
    const req = [base, e.RequiredProgression ? '@ShopL' + e.RequiredProgression : '', unlock, nsd].filter(Boolean).join(' & ');
    const nm = str[k + '_name'] || { wep_MorningStar: 'Morning Star', wep_NeedleRapier: 'Needle Rapier', wep_SimpleAxe: 'Simple Axe' }[k] || k;
    for (let j = 1; j <= N; j++)
    locs.push({ area: shopArea.name, key: 'umbada', n: 'shop-' + (++n), label: `SHOP L${e.RequiredProgression}: ${nm}${cap ? ` capacity +1 (${j} of ${N})` : N > 1 ? ` (${j} of ${N})` : ''} (${e.Price} coins)`, req, fixed: false, purchase: true, flags: [], kind: 'shop', price: e.Price, level: e.RequiredProgression,
      vanilla: { name: cap ? nm + ' capacity +1' : nm, grants: token ? [token] : [], counts: {}, progression: !!token }, item: null });
  }
}
for (const l of locs) for (const c of dnf(l.req)) for (const t of c) referenced.add(alias(t)); // shop flags, notes
for (const l of locs) if (!l.vanilla.progression && l.vanilla.grants.some(g => referenced.has(g))) l.vanilla.progression = true; // e.g. a mastery treasure that only a shop listing asks for
// option flight (env QD_FLIGHT, default 'vanilla'): flight (SkullFlight, the 30-skull donation reward) opens almost every
// location, so by default it stays at its vanilla spot and never shows up early. 'anywhere' shuffles it like any item.
const FLIGHT = (process.env.QD_FLIGHT || 'vanilla').toLowerCase();
if (FLIGHT === 'vanilla') for (const l of locs) if (l.vanilla.grants.includes('SkullFlight')) l.fixed = true;
const pool = locs.filter(l => !l.fixed).map(l => l.vanilla);
const progItems = pool.filter(i => i.progression), filler = pool.filter(i => !i.progression);

// locations that no known logic reaches even with every item: excluded (they keep junk)
function sweep(placedOnly, extra = []) { // collect everything reachable; returns {inv, reached:Set}
  const inv = newInv(); for (const it of extra) addItem(inv, it);
  const reached = new Set(); let grew = true;
  while (grew) { grew = false;
    for (const l of locs) if (!reached.has(l) && met(l.req, inv)) { reached.add(l); grew = true;
      const it = l.fixed ? l.vanilla : (placedOnly ? l.item : null); if (it) addItem(inv, it); for (const f of l.flags) inv.items.add(f); } }
  return { inv, reached };
}
const all = sweep(false, pool);
const excluded = locs.filter(l => !all.reached.has(l) && !l.fixed);
const usable = locs.filter(l => all.reached.has(l) && !l.fixed);
// option long_quests_hold_junk (on): locations behind collect-N hand-ins (eggs, skulls, raider necklaces) and what
// those hand-ins unlock never hold progression, so no seed asks for 50 eggs before the Dagger Belt
const COUNT_GATED = /\b(Egg|Skull|RaiderNecklace)>=\d+|\bSkulls\d+\b|\bFishWifeQuestDone\b/;
for (const l of usable) l.junkOnly = COUNT_GATED.test(l.req) || (MODE === 'story' && l.optional);

// ---------- assumed fill ----------
function fillOnce(rnd) {
  for (const l of locs) l.item = null;
  const items = shuffle([...progItems], rnd);
  // place the most constrained (counted) items last so thresholds have room; key items first
  items.sort((x, y) => (Object.keys(y.counts).length ? 1 : 0) - (Object.keys(x.counts).length ? 1 : 0)); // counted items first, then key items
  const remaining = [...items];
  while (remaining.length) {
    const it = remaining.shift();
    const { reached } = sweep(true, remaining);
    const spots = usable.filter(l => !l.item && !l.junkOnly && reached.has(l) && !(l.purchase && it.grants.some(g => /Duck/.test(g))));
    if (!spots.length) return false;
    spots[Math.floor(rnd() * spots.length)].item = it;
  }
  const junk = shuffle([...filler], rnd);
  for (const l of shuffle([...usable, ...excluded], rnd)) if (!l.item) l.item = junk.pop() || { name: 'Coin ×1', grants: [], counts: {}, progression: false };
  return true;
}
let tries = 0, rnd;
if (VANILLA) { for (const l of locs) l.item = l.fixed ? null : l.vanilla; } else for (;;) { rnd = rngFrom(seedArg + ':' + tries); if (fillOnce(rnd)) break; if (++tries > 200) { console.error('fill failed'); process.exit(1); } }

// ---------- verify: full accessibility + goal ----------
const final = sweep(true);
const goalOk = met(goalReq, final.inv);
const unreachedUsable = usable.filter(l => !final.reached.has(l));

const referencedEv = f => referenced.has(f);
// ---------- playthrough to the goal (spheres), then trimmed to what is needed ----------
function spheres(skip = new Set()) {
  const inv = newInv(); const got = new Set(); const out = [];
  for (;;) {
    if (met(goalReq, inv)) return { out, done: true };
    const open = locs.filter(l => !got.has(l) && met(l.req, inv));
    if (!open.length) return { out, done: false };
    const sph = [];
    for (const l of open) { got.add(l); if (skip.has(l)) continue; for (const f of l.flags) inv.items.add(f); const it = l.fixed ? l.vanilla : l.item;
      if (it) addItem(inv, it); if ((it && it.progression) || l.flags.some(f => referenced.has(f) || f.startsWith('Ev:') && referencedEv(f))) sph.push(l); }
    out.push(sph);
  }
}
const full = spheres();
const needed = new Set(full.out.flat());
for (const l of [...needed]) { const s = new Set([...locs].filter(x => !needed.has(x) || x === l)); if (spheres(s).done) needed.delete(l); }
const trimmedSph = spheres(new Set(locs.filter(l => !needed.has(l)))).out.map(s => s.filter(l => needed.has(l))).filter(s => s.length);
const trimmed = trimmedSph; const trimmedLocs = trimmed.flat();

// how many randomized locations open in each sphere, by area (the shape of the seed)
const shape = []; { const inv = newInv(); const got = new Set();
  for (;;) { const open = locs.filter(l => !got.has(l) && met(l.req, inv)); if (!open.length) break;
    const by = {}; for (const l of open) { got.add(l); if (!l.fixed) by[l.area] = (by[l.area] || 0) + 1; for (const f of l.flags) inv.items.add(f); const it = l.fixed ? l.vanilla : l.item; if (it) addItem(inv, it); }
    shape.push({ sphere: shape.length + 1, open: open.filter(l => !l.fixed).length, byArea: by, goalMetBefore: false }); } }
// the likely path: a player who clears everything they can reach before moving on, sphere by sphere, until the goal
const walk = []; { const inv = newInv(); const got = new Set();
  for (;;) { if (met(goalReq, inv)) break; const open = locs.filter(l => !got.has(l) && met(l.req, inv)); if (!open.length) break;
    const areas = {}, finds = [], counted = {};
    for (const l of open) { got.add(l); for (const f of l.flags) inv.items.add(f); const it = l.fixed ? l.vanilla : l.item; if (it) addItem(inv, it);
      if (!l.fixed) areas[l.area] = (areas[l.area] || 0) + 1;
      if (it && it.progression && !Object.keys(it.counts).length) finds.push(`${it.name} @ ${l.area} ${l.n} (${cleanLabel({ label: l.label })}${l.price ? ', ' + l.price + ' coins' : ''})`);
      if (l.flags.some(f => !f.startsWith('Ev:') && referenced.has(f) || f.startsWith('Ev:') && referenced.has(f))) finds.push(`[${cleanLabel({ label: l.label })} — ${l.area} ${l.n}]`);
      if (it) for (const [k, v] of Object.entries(it.counts)) counted[k] = (counted[k] || 0) + v; }
    const need = new Set(trimmedLocs.map(l => `${l.area} ${l.n}`));
    walk.push({ sphere: walk.length + 1, required: open.filter(l => need.has(`${l.area} ${l.n}`)).map(l => `${l.area} ${l.n}`), dashes: inv.items.has('FlyingSword') ? (inv.count.Dash || 0) : 0, areas, finds, counted: { ...inv.count } }); } }
// ---------- write ----------
const disp = it => it.name + (Object.keys(it.counts).length ? '' : '');
const res = { mode: MODE, unreachedUsable: unreachedUsable.map(l => `${l.area} ${l.n}: ${l.label} [${l.req.slice(0,80)}]`), seed: seedArg, tries, goal: goalLevel, goalRequires: goalReq, goalReachable: goalOk, fullAccessibility: unreachedUsable.length === 0,
  walk, shop: locs.filter(l => l.purchase).map(l => ({ listing: cleanLabel({ label: l.label }), level: l.level, price: l.price, requires: l.req, vanilla: l.vanilla.name, now: l.item?.name, progression: !!l.item?.progression })), shape, counts: { junkOnly: usable.filter(l => l.junkOnly).length, locations: locs.length, randomized: usable.length, excluded: excluded.length, fixed: locs.filter(l => l.fixed).length, progressionItems: progItems.length, filler: filler.length },
  excluded: excluded.map(l => `${l.area} ${l.n}: ${l.label}`),
  playthrough: trimmed.map((s, i) => ({ sphere: i + 1, steps: s.map(l => ({ at: `${l.area} ${l.n} — ${cleanLabel({ label: l.label })}`, vanillaAt: l.fixed ? 'fixed' : l.vanilla.name, gets: disp(l.fixed ? l.vanilla : l.item), fixed: l.fixed })) })),
  kinds: Object.entries(locs.filter(l => !l.fixed).reduce((m, l) => (m[l.kind] = (m[l.kind] || 0) + 1, m), {})), spoiler: Object.fromEntries(route.areas.map(a => [a.name, locs.filter(l => l.key === a.key && !l.fixed).map(l => ({ n: l.n, kind: l.kind, price: l.price, location: cleanLabel({ label: l.label }), vanilla: l.vanilla.name, now: l.item.name, progression: !!l.item.progression, excluded: excluded.includes(l) }))])) };
fs.writeFileSync(path.join(root, 'data', `spoiler-${seedArg}${MODE === 'story' ? '-story' : ''}.json`), JSON.stringify(res, null, 1));
console.log(JSON.stringify({ seed: res.seed, tries, goalOk, full: res.fullAccessibility, counts: res.counts, playSpheres: trimmed.length, playSteps: trimmed.flat().length }));
