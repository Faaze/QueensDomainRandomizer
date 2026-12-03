// Builds the randomizer's world model from the project data:
//   data/route.json          every collectable stop, its requirement (logicRequires) and what it grants
//   logic/progression.json   macros, events, goals, item names
//   data/probe/shop_stock.json + strings_en.json   the game's own shop table
// The result (randomizer/data/world.json) is the single input of the generator, the tracker pack and the
// Archipelago world, so all three always agree on locations, items and rules.
import fs from 'node:fs';
import path from 'node:path';
import { applyNames, regionsFromTrackerMaps } from './names.mjs';
import { makeRules, newInventory, addToInventory, normalize } from './rules.mjs';

export const LOCATION_ID_BASE = 7_410_000;
export const ITEM_ID_BASE = 7_400_000;

const EXTRA_NAMES = {
  RustySword_Item: 'Rusted Short Sword', WoodClub_Item: 'Wooden Club', JarHammer_Item: 'Jar Club', BasicSpear_Item: 'Rusted Spear',
  TridentKeyTrident_Item: 'Trident (weapon)', SecretSword: 'True Holy Sword Akunra', Rusted_GreatAxe_Item: 'Rusted Greataxe',
  RustedGreatSword_Item: 'Rusted Greatsword', Rusted_LongHammer_Item: 'Rusted Longhammer', Rusted_LeafBlade_Item: 'Rusted Leaf Blade',
  Rusted_Great_MorningStar_Item: 'Rusted Great Morning Star', FlyingSwordChargeRelic: 'Wind Gem', FlyingSword: 'Holy Sword Endu',
  DAquaDoorKey_1_Data: 'Dark Triangular Slate', DAquaDoorKey_2_Data: 'Dark Triangular Slate', DAquaDoorKey_3_Data: 'Dark Triangular Slate', DAquaDoorKey_4_Data: 'Dark Triangular Slate',
};
const COUNT_NAMES = { Meat: 'Broiled Meat', Chicken: 'Roasted Poultry', Fish: 'Grilled Fish', TreasureCoins: 'Treasure', RosOrb: "Okbujo's Orb", Egg: 'Orbewa Egg', Skull: 'Silver Etched Skull', RaiderNecklace: 'Raider Necklace', MealTicket: 'Meal Ticket' };
const THROWABLES = new Set(['DefaultDagger', 'Chakram', 'Needle', 'HomingDagger', 'ParalyzeDagger', 'DiseaseDagger', 'ThrowingAxe', 'PoisonDagger', 'VampireDagger', 'KingsDagger', 'ExplodeDagger', 'TechDagger', 'EnergyDagger', 'MagicFireDagger', 'WeakenDagger', 'FreezeDagger', 'WindCutter', 'StrangeStoneBlock', 'ShopStoneBlock', 'Fireball', 'Vineshroom', 'SpikeBall', 'ThrowingDuckDagger']);
// Flags that stay with the location that sets them (a beaten boss stays beaten, a lit beacon stays lit).
const STORY_FLAGS = ['FishWifeQuestDone', 'MausoleumBosses', 'CastleDukes', 'TempleDragons', 'PowerTowers'];
const COUNT_GATED = /\b(Egg|Skull|RaiderNecklace|MealTicket)>=\d+|\bFishWifeQuestDone\b|\bBestiaryFull\b/;

// Endings (Queen_BP, Sipeha_NPC, Sipeha_Dialogue): the sword that lands the Queen's last hit decides between Ending 1/2 and
// the move to Sipeha's arena; Sipeha's Banish ends in 3, Eat (needs SkullRitualCompleted) in 4.
export const GOALS = {
  ending1: { name: 'Ending 1: defeat Queen Siraatsu', requires: 'QueenSiraatsu' },
  ending2: { name: 'Ending 2: strike the Queen with True Holy Sword Akunra', requires: 'QueenSiraatsu & SecretSword' },
  ending3: { name: 'Ending 3: strike the Queen with the Spectral Sword, then banish Sipeha', requires: 'QueenSiraatsu & SpectralSword_Item' },
  ending4: { name: 'Ending 4: as Ending 3, with the skull ritual done, then devour Sipeha', requires: 'QueenSiraatsu & SpectralSword_Item & SkullRitualCompleted' },
};

export function buildWorld(root) {
  const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
  const route = process.env.QD_ROUTE ? JSON.parse(fs.readFileSync(process.env.QD_ROUTE, 'utf8')) : read('data/route.json'); // QD_ROUTE: build from another route file
  const P = read('logic/progression.json');
  const rules = makeRules(P.macros || {});
  const names = { ...(route.names || {}), ...(P.names || {}), ...EXTRA_NAMES };
  const eventIds = new Set((P.events || []).map(e => e.id));
  // kill/read/placed tokens ("Gigantic Serf defeated", "... beaten", "... read") are flags too
  const declaredFlags = new Set(P.flags || []); // game save-data flags listed in progression.json
  const isFlag = g => eventIds.has(g) || declaredFlags.has(g) || /^(Mastered_|TowerBeacon|SkullReward|TiaraPlaced|Note:)/.test(g) || /Defeated$/.test(g)
    || STORY_FLAGS.includes(g) || / (beaten|defeated|read|placed)$/i.test(names[g] || '');
  const human = k => names[k] || k.replace(/_(Item|ItemData|Data\d*|Data|Pickup\w*)$/, '').replace(/_\d+$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
  const cleanLabel = label => label.replace(/^(KEY|BOSS|NPC|ENEMY|MINIBOSS|STEP|MASTER|SKULL REWARD|MEMENTO): /, '')
    .replace(/ · (pickup|Book pickup|Weapon pickup|Treasure pickup|Dark slate pickup).*$/, '').replace(/ \(not on the atlas map\)/, '').trim();

  // ---- every rule token anything refers to (decides which item grants are progression) ----
  const referenced = new Set();
  const noteRefs = expr => { for (const t of rules.tokensOf(expr)) referenced.add(t); };
  for (const a of route.areas) for (const st of a.stops) noteRefs(st.logicRequires ?? st.requires ?? '');
  for (const e of P.events || []) noteRefs(e.requires || '');
  for (const g of Object.values(GOALS)) noteRefs(g.requires);
  referenced.add('FlyingSwordChargeRelic'); referenced.add('Dash'); referenced.add('AkunraDashes');

  const locations = [];
  const dropped = []; // stops that are not checks (secret doors, stops with nothing to hand out)
  // ---- item sources from the game files (tools/item-sources.py) and the placed-pickup census ----
  const SRC = read('data/probe/item_sources.json');
  const STR = read('data/probe/strings_en.json');
  const ITEM = SRC.items;
  const assetName = p => String(p).split('.').pop();
  const itemLabel = n => names[n] || (ITEM[n]?.key && STR[ITEM[n].key + '_name']) || human(n);
  const census = new Map();
  for (const row of fs.readFileSync(path.join(root, 'data/probe/locations_census.tsv'), 'utf8').split('\n').slice(1)) {
    const c = row.split('\t'); if (c.length < 7 || !c[6]) continue;
    census.set(`${c[0]}/${c[2]}`, c[6].split(/[;, ]+/).filter(Boolean).map(x => { const m = /^(.*)x(\d+)$/.exec(x); return m ? [m[1], +m[2]] : [x, 1]; }));
  }
  // consumables that matter, and assets that stand for a logic token of their own
  const KEEP_CONSUMABLE = new Set(['MementoMirror', 'Grimoire_Item', 'mealticket_Item', 'UltimateTeleporterCrystal', 'UltimateWingCrystal']);
  const ASSET_TOKENS = { OfficeDoor_Key_Data: ['OrangeCypher'], StrangeMushroom: ['SkullFlight'], SecretSword: ['AkunraDashes'] }; // holding Akunra sets the dash count to 10 (PlayerMathFunctions.GetFSChargeCount)
  const isFillerAsset = n => {
    if (referenced.has(n) || KEEP_CONSUMABLE.has(n)) return false;
    const p = ITEM[n]?.path || '';
    return /\/Treasure\/Coins\//.test(p) || /\/Consumables\//.test(p) || /^\d?Coins?(_Display)?$|^CoinBag/.test(n);
  };
  const countOf = n => n === 'FishWifeEgg' ? 'Egg' : n === 'SkullKeyRelic_Data' ? 'Skull' : n === 'RaiderNecklace' ? 'RaiderNecklace'
    : n === 'mealticket_Item' ? 'MealTicket' : n === 'Ros_Orb_Item' ? 'RosOrb' : THROWABLES.has(n) ? 'Throwable' : /^BookKey_00_/.test(n) ? 'Book' : null;
  const dropNames = new Map(Object.keys(SRC.drops).map(k => [k.toLowerCase().replace(/_data$/, ''), k]));
  const dropKey = t => { const k = String(t).replace(/ /g, '_').toLowerCase(); return dropNames.get(k) || dropNames.get(k.replace(/_data$/, '')); };
  // chests: the pickups a chest switches on when opened (level data), unless another stop owns them
  const chestRefs = new Map();
  for (const [lvl, L] of Object.entries(read('data/probe/mechanisms.json').levels || {}))
    for (const m of (Array.isArray(L) ? L : Object.values(L).flat())) if (m && m.refs?.ActorsToActivateOnOpen && /Chest/.test(m.cls || '')) chestRefs.set(`${lvl}/${m.actor}`, m.refs.ActorsToActivateOnOpen.map(x => `${lvl}/${x}`));
  const ownedActors = new Set(route.areas.flatMap(a => a.stops.flatMap(st => st.actors || [])));
  const STOP_CONTENTS = P.stop_contents || {};
  const isCoin = n => /\/Treasure\/Coins\//.test(ITEM[n]?.path || '') || /^\d?Coins?(_Display)?$|^CoinBag/.test(n);
  function contentsOf(st, gameActors) {
    const out = [];
    gameActors = [...new Set(gameActors)]; // route stops can list an actor twice; count its contents once
    const acts = [...gameActors];
    for (const act of gameActors) for (const inner of chestRefs.get(act) || []) if (!ownedActors.has(inner) && !acts.includes(inner) && !chestOutside.has(inner)) acts.push(inner);
    for (const act of gameActors) for (const x of STOP_CONTENTS[act] || []) {
      if (x.startsWith('item:')) out.push({ asset: x.slice(5), count: 1, actor: act }); else acts.push(x);
    }
    for (const act of acts) {
      if (act.startsWith('spawn/')) { for (const [p, c] of Object.entries(SRC.pickups[act.slice(6)] || {})) out.push({ asset: assetName(p), count: c, actor: act }); continue; }
      if (act.startsWith('evolve/')) continue;
      for (const [n, c] of census.get(act) || []) out.push({ asset: n, count: c, actor: act });
    }
    if (!out.length && st.combat?.target && !st.event) {
      const k = dropKey(st.combat.target);
      for (const [p] of SRC.drops[k] || []) out.push({ asset: assetName(p), count: 1, actor: gameActors[0], drop: true });
    }
    return out;
  }
  const chestOutside = new Set(route.areas.flatMap(a => a.stops).flatMap(st => (st.chestParts || []).filter(p => p.outside).flatMap(p => p.actors)));
  const chestInside = new Set(route.areas.flatMap(a => a.stops).flatMap(st => (st.chestParts || []).filter(p => !p.outside).flatMap(p => p.actors)));
  const isSkullStop = st => /^Silver Etched Skull \d+$/.test(st.label) || /SkullKeyRelic/.test((st.actors || []).join(','));
  for (const a of route.areas) for (const st of a.stops) {
    if (st.purchase && a.key === 'umbada') continue; // the shop is rebuilt from the game's stock table below
    const counts = { ...(st.counts || {}) };
    if (isSkullStop(st)) counts.Skull = (counts.Skull || 0) + 1;
    const grants = st.grants || [];
    const outsideItems = new Set((st.chestParts || []).filter(p => p.outside).flatMap(p => p.items.map(i => i.replace(/x\d+$/, ''))));
    const flags = grants.filter(isFlag), itemGrants = grants.filter(g => !isFlag(g) && !outsideItems.has(g));
    const evId = ((st.actors || []).find(x => x.startsWith('event:')) || '').slice(6);
    const kind = st.mastery ? 'mastery' : /^BOSS:/.test(st.label) ? 'boss' : /^MINIBOSS:/.test(st.label) ? 'miniboss'
      : /^ENEMY:/.test(st.label) ? 'enemy' : /^SKULL REWARD/.test(st.label) ? 'skull_reward' : /^NPC:/.test(st.label) ? 'npc'
      : /^MEMENTO:/.test(st.label) ? 'memento' : /^STEP:/.test(st.label) ? 'step' : /^Secret Door/.test(st.label) ? 'secret_door'
      : st.chestParts ? 'chest' : st.event ? 'event' : 'pickup';
    // A stop that only sets flags (a puzzle step, a boss with no drop, a mastery with no break item) is an event, not a check.
    const spawnsReward = (st.actors || []).some(x => x.startsWith('spawn/') && SRC.pickups[x.slice(6)]); // a boss or event that hands out a pickup
    const eventOnly = kind === 'step' || ((st.event || st.mastery) && !itemGrants.length && !Object.keys(counts).length && !spawnsReward && kind !== 'npc' && kind !== 'memento');
    const req = normalizeExpr(st.logicRequires ?? st.requires ?? '');
    // A pickup belongs to one stop only. Chest stops list a hand-over lying next to the chest ("outside" part: the
    // knight's Rusted Short Sword by the royal-crest chest); other stops pick up chest contents nearby (Gius's
    // Judgement on the knight's stop). Drop both, or two locations would claim one pickup.
    const outside = new Set((st.chestParts || []).filter(p => p.outside).flatMap(p => p.actors));
    const gameActors = (st.actors || []).filter(x => !x.startsWith('event:'))
      .filter(x => st.chestParts ? !outside.has(x) : !chestInside.has(x));
    const level = [...gameActors.map(x => x.split('/')[0]), st.eventLevel].find(x => /^\d{3}_/.test(x || '')) || null;
    const baseKey = evId ? `event:${evId}` : gameActors[0] || `${a.key}:${st.n}`;
    const tags = new Set([kind, `area:${a.key}`]);
    if (COUNT_GATED.test(req)) tags.add('count_gated');
    if (st.optional) tags.add('optional_area');
    if (isSkullStop(st)) tags.add('skull');
    if (counts.Egg) tags.add('egg');
    if (/meal|Meal|Poultry|Lobster|Fish \(meal|Broiled|Clams|Food:/.test(st.label)) tags.add('food');
    if (/Treasure pickup|Statuette|Figurine/.test(st.label)) tags.add('treasure');
    // optional fights that hit hard (tier 4 or 1500+ HP, or known to be brutal); story bosses are events and never tagged
    if (st.combat?.kill && (st.combat.tier >= 4 || st.combat.hp >= 1500) || /Scarlet Mimic/.test(st.label) || (st.actors || []).some(x => (P.hard_fights || []).includes(x))) tags.add('hard_fight');

    if (eventOnly) {
      locations.push({ key: baseKey, area: a.key, areaName: a.name, n: st.n, name: `${a.name}: ${cleanLabel(st.label)}`, label: st.label, kind, level, tags: [...tags, 'event'],
        requires: req, event: true, flags: [...new Set([...grants, ...(evId ? [evId] : [])])], vanilla: null, x: st.x, y: st.y, z: st.z,
        game: { actors: gameActors, ids: st.ids || [], event: evId || null } });
      continue;
    }
    // what the stop hands out in the game files (placed pickups, spawned rewards, unique enemy drops)
    const contents = contentsOf(st, gameActors);
    // secret doors are never checks: what sits behind one is its own stop
    if (kind === 'secret_door' && !contents.some(c => !isFillerAsset(c.asset))) {
      if (flags.length || evId) locations.push({ key: baseKey, area: a.key, areaName: a.name, n: st.n, name: `${a.name}: ${cleanLabel(st.label)}`, label: st.label, kind, level,
        tags: [...tags, 'event'], requires: req, event: true, flags: [...new Set([...flags, ...(evId ? [evId] : [])])], vanilla: null, x: st.x, y: st.y, z: st.z,
        game: { actors: gameActors, ids: st.ids || [], event: evId || null } });
      dropped.push(`${a.name}: ${cleanLabel(st.label)} (secret door)`);
      continue;
    }
    // One check per pickup that holds something worth having; every pickup that holds only coins and consumables is
    // merged into one loot sack per stop. A single pickup is never split (the game mod swaps whole pickups).
    const byActor = new Map();
    for (const c of contents) { const arr = byActor.get(c.actor) || []; arr.push(c); byActor.set(c.actor, arr); }
    let parts = [];
    const fillerActors = [];
    for (const [act, cs] of byActor) {
      if (cs.every(c => isCoin(c.asset))) continue; // loose coins stay where they are and are not checks
      if (!cs.some(c => !isFillerAsset(c.asset))) { fillerActors.push([act, cs]); continue; }
      // several pickups of the same thing in one stop (a chest of needles in four piles) are one check
      const sig = [...new Set(cs.map(c => c.asset))].sort().join('+');
      const same = parts.find(q => q.sig === sig);
      if (same) { same.actors.push(act); same.contents.push(...cs); } else parts.push({ actors: [act], contents: cs, sig });
    }
    if (fillerActors.length) parts.push({ actors: fillerActors.map(x => x[0]), contents: fillerActors.flatMap(x => x[1]), bundle: true });
    // logic tokens of the stop that no content provides (a story token, a fix-up) ride on the first part
    const provided = new Set(contents.flatMap(c => [c.asset, ...(ASSET_TOKENS[c.asset] || [])]));
    const loose = itemGrants.filter(g => !provided.has(g));
    if (/^Solid Stone Block \+ Wodaso's Power Cube$/.test(st.label)) loose.push('SuperCube'); // the altar turns the block into the Power Cube
    if (!parts.length && (loose.length || Object.keys(counts).length)) parts.push({ actors: gameActors, contents: [] });
    if (!parts.length) {
      if (flags.length || evId) locations.push({ key: baseKey, area: a.key, areaName: a.name, n: st.n, name: `${a.name}: ${cleanLabel(st.label)}`, label: st.label, kind, level,
        tags: [...tags, 'event'], requires: req, event: true, flags: [...new Set([...flags, ...(evId ? [evId] : [])])], vanilla: null, x: st.x, y: st.y, z: st.z,
        game: { actors: gameActors, ids: st.ids || [], event: evId || null } });
      else dropped.push(`${a.name}: ${cleanLabel(st.label)} (nothing to hand out)`);
      continue;
    }
    parts.sort((p, q) => (p.bundle ? 1 : 0) - (q.bundle ? 1 : 0));
    parts.forEach((part, i) => {
      const merged = new Map();
      for (const c of part.contents) merged.set(c.asset, (merged.get(c.asset) || 0) + c.count);
      const notable = [...merged].filter(([n]) => !isFillerAsset(n));
      const grants = [...new Set([...notable.map(([n]) => n), ...notable.flatMap(([n]) => ASSET_TOKENS[n] || []), ...(i ? [] : loose)])];
      const pc = {};
      for (const [n, c] of notable) { const k = countOf(n); if (k) pc[k] = (pc[k] || 0) + (k === 'Throwable' || k === 'Book' ? 1 : c); }
      if (!i) for (const [k, v] of Object.entries(counts)) if (!(k in pc)) pc[k] = v; // counts the route knows that no content explains (meal stops)
      const label = ([n, c]) => `${itemLabel(n)}${c > 1 ? ' ×' + c : ''}`;
      const sackName = 'Supply Sack: ' + [...merged].sort((x, y) => x[0].localeCompare(y[0])).map(label).join(', ');
      const vname = part.bundle && !grants.length ? sackName : (itemName(st, grants, pc, notable) || sackName);
      const partKey = parts.length > 1 ? '#' + (part.bundle ? 'loot' : (part.actors[0].split('/').pop())) : '';
      const partLabel = parts.length > 1 ? ` (${part.bundle ? 'supplies' : notable.map(label).join(', ') || 'item'})` : '';
      const ptags = new Set(tags);
      if (notable.some(([n]) => /\/Treasure\//.test(ITEM[n]?.path || ''))) ptags.add('treasure');
      if (part.bundle) ptags.add('loot');
      locations.push({ key: baseKey + partKey, area: a.key, areaName: a.name, n: parts.length > 1 ? `${st.n}${'abcdefgh'[i]}` : st.n,
        name: `${a.name}: ${cleanLabel(st.label)}${partLabel}`, label: st.label, kind, level, tags: [...ptags], requires: req, event: false,
        flags: i ? [] : [...new Set([...flags, ...(evId ? [evId] : [])])], siblings: parts.length,
        vanilla: { name: vname, grants, counts: pc, assets: [...merged].map(([n, c]) => [n, c]).concat(pc.MealTicket && !merged.has('mealticket_Item') ? [['mealticket_Item', pc.MealTicket]] : []), bundle: !!part.bundle && !grants.length },
        x: st.x, y: st.y, z: st.z, combat: st.combat ? { hp: st.combat.hp, tier: st.combat.tier, target: st.combat.target } : undefined,
        game: { actors: part.actors.length ? part.actors : gameActors, ids: st.ids || [], event: evId || null, guids: st.contentGuids || [], drop: part.contents.some(c => c.drop) || undefined } });
    });
  }

  function itemName(st, grants, counts, notable = []) {
    const nk = Object.keys(counts).filter(k => k !== 'Throwable' && k !== 'Book');
    const onlyCountItems = notable.every(([n]) => countOf(n));
    if (nk.length && onlyCountItems) return nk.map(k => COUNT_NAMES[k] || k).join(' + ');
    if (notable.length) { const ns = notable.filter(([n]) => n !== 'FlyingSwordChargeRelic' || notable.length === 1); return [...new Set(ns.map(([n]) => itemLabel(n)))].join(' + ') + (nk.length ? ' + ' + nk.map(k => COUNT_NAMES[k] || k).join(' + ') : ''); }
    if (grants.length) return [...new Set(grants.filter(g => g !== 'FlyingSwordChargeRelic' || grants.length === 1).map(human))].join(' + ');
    return null;
  }


  // ---- corrections the route data does not carry ----
  for (const l of locations) {
    // the altar turns the Strange Stone Block into Wodaso's Power Cube, which unlocks Solid Stone Blocks in the shop
    if (!l.event && /^Solid Stone Block \+ Wodaso's Power Cube$/.test(l.label)) l.vanilla = { name: "Wodaso's Power Cube", grants: ['SuperCube'], counts: {} };
  }
  // A full bestiary means every counted enemy type. progression.json carries the rule (tools/bestiary-rule.mjs); this
  // fallback only applies to logic files from before that event existed.
  if (!locations.some(l => (l.flags || []).includes('BestiaryFull'))) locations.push({ key: 'event:BestiaryFull', area: 'lib', areaName: 'Tower of Knowledge', n: 'bestiary', name: 'Tower of Knowledge: complete the bestiary',
    label: 'STEP: complete the bestiary', kind: 'step', level: '300_LIB', tags: ['step', 'area:lib', 'event'], event: true, flags: ['BestiaryFull'],
    requires: 'QueenSiraatsu & SecretSword & TempleDragons & MementoMirror & Ojjama & BloodAngelLords', vanilla: null, game: { event: 'BestiaryFull' } });
  referenced.add('SuperCube');

  // ---- shop: one location per one-time listing, read from the game's stock table ----
  {
    const S = read('data/probe/shop_stock.json').Stock;
    const str = read('data/probe/strings_en.json');
    const shopArea = route.areas.find(a => a.key === 'umbada');
    // pins at Umbada herself (her listings' stops), not the area's first stop (a Star Lizard up on a cliff)
    const shopAt = shopArea.stops.find(s => /^SHOP: /.test(s.label)) || shopArea.stops[0];
    const base = normalizeExpr((shopArea.stops.find(s => /Cestus/.test(s.label)) || {}).logicRequires || 'StoneDuckShopUnlock');
    const UNLOCK = { PuwemaRapier_Item: 'Mastered_Rusted_LeafBlade', RuneVisionCharm: 'RuneVisionCharm', SecretSword: 'SecretSword', JarHammerTreasure_Data: 'JarHammerTreasure_Data',
      BasicSpearEvolved_Item: 'Mastered_BasicSpear', RustedSwordEvolved_Item: 'Mastered_RustySword', TridentKey_02_Data: 'TridentKey_02_Data', WoodClubEvolved_Item: 'Mastered_WoodClub',
      ForestFlameAxe_Item: 'Mastered_Rusted_GreatAxe', JigekiGMS_Item: 'Mastered_Rusted_Great_MorningStar', WodasoGreatSword_Item: 'Mastered_RustedGreatSword', Sipeha_LongHammer_Item: 'Mastered_Rusted_LongHammer' };
    const NSD = { ReadNote_AQR_SZ_GreenRoomNote_1: 'Note:GreenRoom', ErmaInitialGreetDone: 'Dagoom', FirstTimeScientistSpeak: 'ScientistTalk', LizerTreasuresAcquired: 'Note:LizerTreasures', ChefInitialGreet: '' };
    for (const l of locations) {
      if (/Treasure Hunter's Note III/.test(l.label)) l.flags.push('Note:GreenRoom');
      if (/^Lizer Treasures/.test(l.label)) l.flags.push('Note:LizerTreasures');
    }
    const ASSET = { Cestus: 'Cestus', TridentKey_03_Data: 'TridentKey_03_Data', EnergyCell_Half: 'EnergyCell_Half' };
    for (const [k, e] of S) {
      if (e.bInfiniteStock || (e.ItemsToGrant || []).some(x => /\/Items\/Consumables\//.test(x[0]))) continue;
      const asset = (e.ItemsToGrant?.[0]?.[0] || '').split('.').pop();
      const N = Math.max(1, e.BaseStock || 1), cap = /^trw_/.test(k) && N > 1;
      const token = cap ? null : ASSET[asset] || (referenced.has(asset) ? asset : null);
      const ul = e.UnlockItem !== 'None' ? e.UnlockItem.split('.').pop() : '';
      const unlock = ul ? (UNLOCK[ul] || ul) : '';
      const nsd = e.RequiredNSD !== 'None' ? NSD[e.RequiredNSD] ?? ('NSD:' + e.RequiredNSD) : '';
      const reqBase = [base, e.RequiredProgression ? '@ShopL' + e.RequiredProgression : '', unlock, nsd].filter(Boolean).join(' & ');
      // Coins: loose coins don't count (they are a bonus); only treasures you can sell do. Unit j of a listing costs
      // the price of units 1..j, so a key item deep in a purchase chain needs that much treasure value in logic.
      const coinReq = j => e.Price > 0 ? `TreasureCoins>=${e.Price * j}` : '';
      const nm = str[k + '_name'] || { wep_MorningStar: 'Morning Star', wep_NeedleRapier: 'Needle Rapier', wep_SimpleAxe: 'Simple Axe' }[k] || k;
      for (let j = 1; j <= N; j++) {
        const vname = cap ? `${nm} capacity +1` : nm;
        locations.push({ key: `shop:${k}${N > 1 ? '#' + j : ''}`, area: 'umbada', areaName: shopArea.name, n: `shop-${k}${N > 1 ? '-' + j : ''}`,
          name: `Umbada's Shop: ${nm}${cap ? ` capacity (${j}/${N})` : N > 1 ? ` (${j}/${N})` : ''}`, label: `SHOP: ${nm}`, kind: 'shop', level: '140_GR_ShopIsleOnly', tags: ['shop', 'area:umbada', `shop_level:${e.RequiredProgression}`],
          requires: normalizeExpr([reqBase, coinReq(j)].filter(Boolean).join(' & ')), event: false, flags: [], price: e.Price, chainCost: e.Price * j, shopLevel: e.RequiredProgression,
          vanilla: { name: vname, grants: token ? [token] : [], counts: {}, assets: (e.ItemsToGrant || []).map(([ip, c]) => [ip.split('.').pop(), c]) }, x: shopAt?.x, y: shopAt?.y, z: shopAt?.z,
          game: { shopKey: k, index: j, level: e.RequiredProgression || 0, actors: [`shop/${k}#${j}`] } }); // QDRando logs a purchase as level 'shop', actor '<key>#<unit>'
      }
    }
  }
  for (const l of locations) noteRefs(l.requires);

  // ---- events that are not route stops (macros/goals can still refer to them) ----
  const events = (P.events || []).map(e => ({ id: e.id, requires: normalizeExpr(e.requires || ''), grants: e.grants || [e.id] }));

  // ---- the item pool: one entry per vanilla item, identical items merged into copies ----
  const items = new Map();
  const FILLER_NAME = /^Supplies:|Coin|Herb|Potion|Cure|Panacea|Fruit|capacity|Statuette|Figurine|Bottle|Crab|Watch|Roasted|Grilled|Broiled|Baked|Steamed|Food:|Bug|Pouch|^(Meal|Egg|Skull|Treasure|Star|Data) Charm$/; // the Mask of Second Sight's finder charms: filler
  const classify = v => {
    // a treasure whose only use is its sell value: counted in bulk for the shop's coin logic
    const ck = Object.keys(v.counts || {});
    if (ck.length === 1 && ck[0] === 'TreasureCoins' && !v.grants.some(g => referenced.has(g))) return 'progression_skip_balancing';
    if (v.bundle) return 'filler';
    if (v.grants.length && v.grants.every(g => /\/Treasure\//.test(ITEM[g]?.path || '')) && !v.grants.some(g => referenced.has(g))) return 'filler'; // sell-only treasures
    if (!v.name) return 'filler';
    const prog = v.grants.some(g => referenced.has(g)) || Object.keys(v.counts).some(k => referenced.has(k) && k !== 'Throwable' && k !== 'Book');
    if (prog || v.grants.includes('FlyingSwordChargeRelic')) {
      // many-copy counted items (eggs, skulls, meal tickets) matter only in bulk: AP skips balancing them
      const counted = Object.keys(v.counts).filter(k => k !== 'Throwable' && k !== 'Book');
      const onlyCounted = v.grants.every(g => ['FishWifeEgg', 'SkullKeyRelic_Data', 'RaiderNecklace', 'mealticket_Item'].includes(g) || /^(Chicken|Clam|Fish|Lobster|Meat|Pizza)_Upgrade(_Data)?$/.test(g));
      return counted.length && onlyCounted ? 'progression_skip_balancing' : 'progression';
    }
    if (Object.keys(v.counts).length) return 'progression'; // throwables / books feed Throwable>=N and Book>=N
    if (FILLER_NAME.test(v.name)) return 'filler';
    return 'useful';
  };
  // location names must be unique (Archipelago addresses locations by name)
  const seenNames = new Map();
  for (const l of locations) { const n = seenNames.get(l.name) || 0; seenNames.set(l.name, n + 1); if (n) l.name = `${l.name} [${n + 1}]`; }

  // items with no placed pickup to copy from (NPC rewards, spawned keys): an item grant that is itself an item asset
  const assetNames = new Set(fs.existsSync(path.join(root, 'data/item_data_assets.txt'))
    ? fs.readFileSync(path.join(root, 'data/item_data_assets.txt'), 'utf8').split('\n').map(x => x.trim().split('.').pop()).filter(Boolean) : []);
  for (const l of locations) if (!l.event && l.vanilla?.name && !(l.vanilla.assets || []).length) {
    const MANUAL = { OrangeCypher: 'OfficeDoor_Key_Data', SkullFlight: 'StrangeMushroom' }; // office doors take the orange breaker
    const a = l.vanilla.grants.map(g => assetNames.has(g) ? g : MANUAL[g]).filter(Boolean);
    if (a.length) l.vanilla.assets = a.map(x => [x, 1]);
  }

  // the same name with different contents (the four slates of each set are four different keys) gets a number
  const sigOf = v => JSON.stringify([[...v.grants].sort(), v.counts]);
  const sigByName = new Map();
  for (const l of locations) {
    if (l.event || !l.vanilla.name) continue;
    const sigs = sigByName.get(l.vanilla.name) || sigByName.set(l.vanilla.name, []).get(l.vanilla.name);
    const sig = sigOf(l.vanilla);
    if (!sigs.includes(sig)) sigs.push(sig);
  }
  for (const l of locations) {
    if (l.event || !l.vanilla.name) continue;
    const sigs = sigByName.get(l.vanilla.name);
    if (sigs.length > 1) { const d = l.vanilla.grants.map(g => /_(\d+)_Data$/.exec(g)?.[1]).find(Boolean); l.vanilla.name = `${l.vanilla.name} ${d || sigs.indexOf(sigOf(l.vanilla)) + 1}`; }
  }
  // sell value of the treasures an item holds (coins excluded): the shop's coin logic counts only these
  const CDI = fs.existsSync(path.join(root, 'data/probe/combat_data.json')) ? JSON.parse(fs.readFileSync(path.join(root, 'data/probe/combat_data.json'), 'utf8')).items : {};
  const sellValue = assets => (assets || []).reduce((t, [a, n]) => {
    const d = CDI[a]; return d && /\/Items\/Treasure\//.test(d.path) && !/\/Coins\//.test(d.path) && d.SellValue > 0 ? t + d.SellValue * (n || 1) : t; }, 0);
  // The game shows a pickup's (and a shop listing's) FIRST item as its name and icon. Put the item the check is about
  // first: key items, then weapons and equipment, then the rest ("Throwing Dagger + Dagger Belt" showed as Throwing Dagger).
  const rank = a => { if (a === 'mealticket_Item') return 3; const p = CDI[a]?.path || ''; return /\/KeyItems\//.test(p) ? 0 : /\/(Weapons|Accessories|Upgrades)\//.test(p) && !/\/Daggers\//.test(p) ? 1 : 2; };
  for (const l of locations) if (!l.event && l.vanilla?.assets?.length > 1) l.vanilla.assets = [...l.vanilla.assets].sort((x, y) => rank(x[0]) - rank(y[0]));
  for (const l of locations) {
    if (l.event || !l.vanilla?.name) continue;
    const v = sellValue(l.vanilla.assets);
    if (v) l.vanilla.counts = { ...l.vanilla.counts, TreasureCoins: v };
  }
  // ---- combat strength (rules.mjs COMBAT): meals eaten and the class of the best melee weapon ----
  // Meals count as Meat / Chicken / Fish; a hand-held melee weapon that needs no battery grants WeaponT2 or WeaponT3
  // by its damage output at full level (combat_model.json dpsMax): T2 from 1.4 (Morning Star and up), T3 from 1.6.
  // The rusted starters never count, whatever their numbers.
  const CM = fs.existsSync(path.join(root, 'data/probe/combat_model.json')) ? JSON.parse(fs.readFileSync(path.join(root, 'data/probe/combat_model.json'), 'utf8')) : { weapons: [] };
  const DPS = new Map(CM.weapons.filter(w => !w.gun).map(w => [w.w, w.dpsMax]));
  const MEAL = { Meat_Upgrade: 'Meat', Chicken_Upgrade: 'Chicken', Fish_Upgrade_Data: 'Fish' };
  const STARTER_WEAPONS = new Set(['RustySword_Item', 'JarHammer_Item', 'BasicSpear_Item', 'WoodClub_Item', 'Rusted_LongHammer_Item', 'RustedGreatSword_Item',
    'Rusted_LeafBlade_Item', 'Rusted_GreatAxe_Item', 'Rusted_Great_MorningStar_Item']);
  const weaponClass = a => {
    const d = CDI[a];
    if (!d || !d.Weapon || d.EquipSlot !== 'ItemEquipSlotType::NewEnumerator3' || STARTER_WEAPONS.has(a)) return null;
    if (d['Consumes Battery'] || (d.ItemTags || []).includes('ItemTags.EnergyWeapon')) return null;
    const dps = DPS.get(String(d.StatData || '').replace(/_WeaponStats$/, ''));
    return dps >= 1.6 ? 'WeaponT3' : dps >= 1.4 ? 'WeaponT2' : null;
  };
  for (const t of ['Meat', 'Chicken', 'Fish', 'WeaponT2', 'WeaponT3']) referenced.add(t);
  for (const l of locations) {
    if (l.event || !l.vanilla?.assets) continue;
    for (const [a, n] of l.vanilla.assets) {
      if (MEAL[a]) l.vanilla.counts = { ...l.vanilla.counts, [MEAL[a]]: (l.vanilla.counts?.[MEAL[a]] || 0) + (n || 1) };
      const wc = weaponClass(a);
      if (wc) l.vanilla.grants = [...new Set([...l.vanilla.grants, ...(wc === 'WeaponT3' ? ['WeaponT2', 'WeaponT3'] : ['WeaponT2'])])];
    }
  }
  for (const l of locations) {
    if (l.event) continue;
    if (!l.vanilla.name) { l.vanilla = { name: 'Coin Pouch', grants: [], counts: {}, generated: true }; }
    l.vanilla.classification = classify(l.vanilla);
    const it = items.get(l.vanilla.name) || { name: l.vanilla.name, grants: l.vanilla.grants, counts: l.vanilla.counts, classification: l.vanilla.classification, copies: 0 };
    it.copies++;
    if (!it.assets && l.vanilla.assets) it.assets = l.vanilla.assets;
    if (l.vanilla.classification.startsWith('progression')) it.classification = l.vanilla.classification;
    items.set(it.name, it);
  }
  // weapon type, for rules on what a location may hold (Knight Ekonta's gift must break the wooden barricade):
  // 'melee' = a hand-held melee weapon that needs no battery; starter = one of the nine rusted/basic weapons
  const CD = fs.existsSync(path.join(root, 'data/probe/combat_data.json')) ? JSON.parse(fs.readFileSync(path.join(root, 'data/probe/combat_data.json'), 'utf8')).items : {};
  const STARTERS = new Set(['RustySword_Item', 'JarHammer_Item', 'BasicSpear_Item', 'WoodClub_Item', 'Rusted_LongHammer_Item', 'RustedGreatSword_Item',
    'Rusted_LeafBlade_Item', 'Rusted_GreatAxe_Item', 'Rusted_Great_MorningStar_Item']);
  const BREAKS = new Set(['JarHammer_Item', 'TridentKeyTrident_Item']);
  for (const it of items.values()) {
    const a = (it.assets || [])[0]?.[0]; const d = a && CD[a];
    if (!d || !d.Weapon || d.EquipSlot !== 'ItemEquipSlotType::NewEnumerator3') continue;
    const tags = d.ItemTags || [];
    if (d['Consumes Battery'] || tags.includes('ItemTags.EnergyWeapon') || tags.includes('ItemTags.FlyingSword') || a === 'ParryShield_Item') continue;
    // the Jar Club and the Trident break when mastered (into the Jigeki symbol / the Ruby Trident Head): never a
    // starting weapon, or a player who masters their only weapon is left with none
    it.weapon = BREAKS.has(a) ? 'breaks' : STARTERS.has(a) ? 'starter' : 'melee';
  }
  // every copy of a progression item counts as progression
  for (const l of locations) if (!l.event) l.vanilla.classification = items.get(l.vanilla.name).classification;

  // ---- vanilla spheres: how deep each location sits in the unrandomized game (used by the placement bias) ----
  const inv = newInventory(); const got = new Set(); let sphere = 0;
  for (;;) {
    const open = locations.filter(l => !got.has(l) && rules.met(l.requires, inv));
    if (!open.length) break;
    // combat strength the vanilla route has given you by the time these open (caps their fight requirement below)
    const cap = [inv.count.Meat || 0, inv.count.Chicken || 0, inv.count.Fish || 0, inv.has.has('WeaponT3') ? 3 : inv.has.has('WeaponT2') ? 2 : 0];
    for (const l of open) { got.add(l); l.vanillaSphere = sphere; l.vanillaStrength = cap; }
    for (const l of open) { for (const f of l.flags) inv.has.add(f); if (!l.event) addToInventory(inv, l.vanilla); }
    sphere++;
  }
  const maxSphere = Math.max(1, sphere - 1);
  for (const l of locations) { if (l.vanillaSphere === undefined) { l.vanillaSphere = null; l.tags.push('unreachable_vanilla'); } l.depth = l.vanillaSphere === null ? 1 : +(l.vanillaSphere / maxSphere).toFixed(3); }

  // ---- combat logic: fights rated 2+ need combat strength (rules.mjs COMBAT); hard fights count as 4 ----
  // The token is Fight<n>_<meat>_<chicken>_<fish>_<weapon class>: the second part caps the requirement at what the
  // unrandomized game has given you when you first reach the fight. A story boss the vanilla route sends you to with
  // 10 meals never asks for 15; an optional fight that sits late (or off the vanilla route) gets the full bar.
  for (const l of locations) {
    if (l.event) continue;
    const n = l.tags.includes('hard_fight') ? 4 : l.combat?.tier >= 2 ? l.combat.tier : 0;
    if (!n) continue;
    const cap = l.vanillaStrength || [99, 99, 99, 3];
    const tok = `Fight${n}_${cap.join('_')}`;
    l.fight = n;
    l.requires = (l.requires || '').split(' | ').map(c => c ? `${c} & ${tok}` : tok).join(' | ');
  }
  for (const l of locations) delete l.vanillaStrength;

  // The wooden barricade in front of the Knight's Encampment breaks only to a melee weapon: before it, only Knight
  // Ekonta's gift and the Grimoire alcove are open. The gift always holds a melee weapon (fill.mjs / AP pre_fill), so
  // taking it sets BarricadeBroken, and every other location needs that flag.
  const BEFORE_FENCE = new Set(['100_GR/Knight_RustySwordPickup_2', '100_GR/Grimoire_Pickup_BP_2']);
  const gift = locations.find(l => (l.game?.actors || []).includes('100_GR/Knight_RustySwordPickup_2'));
  if (gift) {
    for (const l of locations) {
      if ((l.game?.actors || []).some(a => BEFORE_FENCE.has(a))) continue;
      l.requires = l.requires ? l.requires.split(' | ').map(c => `${c} & BarricadeBroken`).join(' | ') : 'BarricadeBroken';
    }
    gift.flags = [...new Set([...(gift.flags || []), 'BarricadeBroken'])];
  }
  applyNames(locations, regionsFromTrackerMaps(root)); // short names: 'Area - Region - Chest' (tracker regions)
  const goalLevels = {};
  for (const [k, g] of Object.entries(P.goals || {})) goalLevels[k.toLowerCase()] = g.required_levels === 'all' ? null : g.required_levels;
  return { version: 1, dropped, goalLevels, built: new Date().toISOString().slice(0, 10), goals: GOALS, macros: P.macros || {}, names,
    areas: route.areas.map(a => ({ key: a.key, name: a.name })), locations, items: [...items.values()], events, maxSphere };

  function normalizeExpr(e) { return String(e || '').split('|').map(alt => alt.split('&').map(t => normalize(t.trim())).filter(Boolean).join(' & ')).filter(Boolean).join(' | '); }
}

// Stable numeric ids. Keys never change meaning; new keys get the next free number, so ids survive data updates.
export function assignIds(world, registryPath) {
  const reg = fs.existsSync(registryPath) ? JSON.parse(fs.readFileSync(registryPath, 'utf8')) : { locations: {}, items: {} };
  const next = (map, base) => Math.max(base - 1, ...Object.values(map)) + 1;
  for (const l of world.locations) if (!l.event) { if (!(l.key in reg.locations)) reg.locations[l.key] = next(reg.locations, LOCATION_ID_BASE); l.id = reg.locations[l.key]; }
  for (const it of world.items) { if (!(it.name in reg.items)) reg.items[it.name] = next(reg.items, ITEM_ID_BASE); it.id = reg.items[it.name]; }
  fs.writeFileSync(registryPath, JSON.stringify(reg, null, 1));
  return world;
}
