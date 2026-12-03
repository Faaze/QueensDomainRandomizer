// Item placement.
//
// The generator works on the world model (lib/world.mjs) and returns a placement: which item sits at each
// location. It is an "assumed fill": an item is placed only where it is reachable while every item that is
// still waiting to be placed is assumed to be in the player's hands. Each placement keeps that assumption
// true for the items placed later, so the finished seed is always beatable.
import { makeRules, newInventory, addToInventory, cloneInventory, setCombatLevel, COMBAT } from './rules.mjs';
import { makeRng } from './rng.mjs';
import { matchLocations } from './options.mjs';

const FILLER = { name: 'Coin Pouch', grants: [], counts: {}, classification: 'filler' };

export function generate(world, options, seed, { trace = false, maxAttempts = 40 } = {}) {
  if (options.akunra === 'no_boost') world = withoutGrant(world, 'AkunraDashes');
  setCombatLevel(options.combat_logic);
  const rules = makeRules(world.macros);
  const goal = world.goals[options.goal];
  const log = [];
  const note = (entry) => { if (trace) log.push(entry); };
  const itemByName = new Map(world.items.map(i => [i.name, i]));
  const getItem = name => { const i = itemByName.get(name); if (!i) throw new Error(`unknown item '${name}'`); return i; };

  // ---------------------------------------------------------------- 1. classify the locations
  const locs = world.locations.map(l => ({ ...l, item: null, rule: 'any', why: [] }));
  const checks = locs.filter(l => !l.event);
  const goalLevels = world.goalLevels[options.goal] ? new Set(world.goalLevels[options.goal]) : null;
  const excluded = matchLocations({ locations: checks }, options.excluded_locations);
  const priority = matchLocations({ locations: checks }, options.priority_locations);
  const KEEP_MASTERY = /TridentKeyTrident|Master: Trident|FlyingSword/;
  const masteryGated = req => (String(req || '').match(/Mastered_\w+/g) || []).some(m => !/Mastered_(TridentKeyTrident|FlyingSword)$/.test(m));
  const junk = (l, why) => { if (l.rule !== 'vanilla') { l.rule = 'junk'; l.why.push(why); } };
  for (const l of checks) {
    if (options.shop === 'vanilla' && l.kind === 'shop') { l.rule = 'vanilla'; l.why.push('shop: vanilla'); }
    if (options.flight === 'vanilla' && l.vanilla.grants.includes('SkullFlight')) { l.rule = 'vanilla'; l.why.push('flight: vanilla'); }
    if (options.akunra === 'altar' && l.vanilla.grants.includes('SecretSword')) { l.rule = 'vanilla'; l.why.push('akunra: on its altar'); }
    if (options.swap_scope === 'placed' && !modSwaps(l)) { l.rule = 'vanilla'; l.why.push('swap_scope: the mod cannot swap this yet'); }
    if (options.shop === 'junk' && l.kind === 'shop') junk(l, 'shop: junk');

    // masteries out of logic: their rewards, and shop listings a mastery unlocks, hold no progression. The Trident's
    // (it breaks into a Ruby Trident Head the vanilla route needs) and the Flying Sword's (Akunra) stay in.
    if (options.masteries === 'junk' && (l.kind === 'mastery' || masteryGated(l.requires)) && !KEEP_MASTERY.test(l.key + ' ' + l.name)) junk(l, 'masteries: junk');
    if (options.long_quests === 'junk' && l.tags.includes('count_gated')) junk(l, 'long quest');
    if (options.hard_fights === 'junk' && l.tags.includes('hard_fight')) junk(l, 'hard fight: junk');
    if (options.hard_fights === 'late' && l.tags.includes('hard_fight') && l.depth < 0.5) junk(l, 'hard fight early in the game');
    if (options.optional_areas === 'junk' && goalLevels && l.level && !goalLevels.has(l.level)) junk(l, 'area not needed for the goal');
    if (excluded.has(l)) { if (l.rule !== 'vanilla') { l.rule = options.excluded_behavior === 'allow_useful' ? 'no_progression' : 'junk'; l.why.push('excluded'); } }
  }

  // ---------------------------------------------------------------- 2. the pool and the start inventory
  const start = newInventory();
  if (options.logic !== 'casual') start.has.add('AltRoutes'); // movement-only shortcuts count in standard logic
  const startItems = [];
  const pool = [];
  for (const l of checks) if (l.rule !== 'vanilla') pool.push(itemByName.get(l.vanilla.name) ? { ...getItem(l.vanilla.name), ...l.vanilla, classification: getItem(l.vanilla.name).classification } : { ...l.vanilla });
  const TRAVEL = { none: [], travel_crystal: ['Travel Crystal'], pigeon_fossil: ['Pigeon Fossil'], both: ['Travel Crystal', 'Pigeon Fossil'] };
  const startWanted = { ...options.start_inventory };
  for (const n of TRAVEL[options.start_travel || 'none'] || []) if (itemByName.has(n)) startWanted[n] = Math.max(startWanted[n] || 0, 1);
  for (const [name, n] of Object.entries(startWanted)) {
    for (let i = 0; i < n; i++) {
      const at = pool.findIndex(x => x.name === name);
      const it = at >= 0 ? pool.splice(at, 1)[0] : getItem(name);
      if (at >= 0) pool.push({ ...FILLER });
      startItems.push(it); addToInventory(start, it);
    }
  }

  // events (bosses, seals, puzzle steps) hand out their flags wherever the player reaches them
  // Shop coins: logic counts only the sell value of treasures (TreasureCoins). Purchases spend it: a unit that holds
  // progression is bought as soon as it is affordable, together with the unbought units before it in its listing
  // (the shop sells them in order), and the price comes out of the budget. So a key item behind another purchase
  // (the Needle Rapier listing giving the Throwing Dagger that opens the dagger listing) costs both purchases.
  // Units holding nothing that matters count as reachable when affordable, without spending.
  const COIN_TERM = /(^| & )TreasureCoins>=\d+/;
  for (const l of locs) if (l.kind === 'shop') l.reqNoCoins = (l.requires || '').split(' | ').map(t => t.replace(COIN_TERM, '').replace(/^ & /, '')).join(' | ');
  const chains = new Map();
  for (const l of locs) if (l.kind === 'shop') { const k = l.game.shopKey; (chains.get(k) || chains.set(k, []).get(k)).push(l); }
  for (const c of chains.values()) c.sort((a, b) => (a.game.index || 1) - (b.game.index || 1));
  const sweep = (placedOnly, extraItems = [], base = start) => {
    const inv = cloneInventory(base); for (const it of extraItems) addToInventory(inv, it);
    const reached = new Set(); const bought = new Set(); let spent = 0; let grew = true;
    const itemAt = l => l.event ? null : l.rule === 'vanilla' ? l.vanilla : l.rule === 'plando' ? l.plandoItem : placedOnly ? l.item : null;
    const take = l => { reached.add(l); for (const f of l.flags) inv.has.add(f); const it = itemAt(l); if (it) addToInventory(inv, it); };
    while (grew) {
      grew = false;
      for (const l of locs) {
        if (reached.has(l) || l.kind === 'shop' || !rules.met(l.requires, inv)) continue;
        take(l); grew = true;
      }
      if (grew) continue;
      // shop: cheapest progression purchase (with its chain) first
      const budget = (inv.count.TreasureCoins || 0) - spent;
      let best = null;
      for (const c of chains.values()) {
        let cost = 0;
        for (const l of c) {
          if (!bought.has(l)) cost += l.price || 0;
          if (reached.has(l) && bought.has(l)) continue;
          if (!rules.met(l.reqNoCoins, inv)) break;           // the listing (or this unit) is not open yet
          const it = itemAt(l);
          if (it && it.classification?.startsWith('progression') && cost <= budget && (!best || cost < best.cost)) best = { c, l, cost };
        }
      }
      if (best) {
        for (const u of best.c) { if (!bought.has(u)) { bought.add(u); if (!reached.has(u)) take(u); } if (u === best.l) break; }
        spent += best.cost; grew = true; continue;
      }
      // units holding nothing that matters: reachable once the listing is open and the chain is within the whole
      // treasure value (not what is left after the key purchases: the shop costs more in total than all treasures are
      // worth, and loose coins, which logic ignores, make up the rest)
      const total = inv.count.TreasureCoins || 0;
      for (const c of chains.values()) {
        let cost = 0;
        for (const l of c) {
          cost += l.price || 0;
          if (reached.has(l)) continue;
          if (!rules.met(l.reqNoCoins, inv) || cost > total) break;
          take(l); grew = true;
        }
      }
    }
    return { inv, reached };
  };

  // locations nothing can reach even with every item hold filler and are not required by 'full'
  const everything = sweep(false, pool);
  if (!rules.met(goal.requires, everything.inv)) throw new Error(`goal '${options.goal}' cannot be reached even with every item: ${goal.requires}`);
  for (const l of checks) if (!everything.reached.has(l)) { if (l.rule !== 'vanilla') { l.rule = 'junk'; l.why.push('unreachable with every item'); } l.unreachable = true; }
  note({ phase: 'setup', options, locations: checks.length, events: locs.length - checks.length, pool: pool.length,
    rules: Object.entries(checks.reduce((m, l) => (m[l.rule] = (m[l.rule] || 0) + 1, m), {})),
    junkReasons: Object.entries(checks.flatMap(l => l.why).reduce((m, w) => (m[w] = (m[w] || 0) + 1, m), {})),
    start: startItems.map(i => i.name) });

  // plando: fixed placements come out of the pool before anything else
  for (const [where, name] of Object.entries(options.plando)) {
    const l = checks.find(x => x.name === where || x.key === where);
    if (!l) throw new Error(`plando location '${where}' not found`);
    const at = pool.findIndex(x => x.name === name);
    const it = at >= 0 ? pool.splice(at, 1)[0] : getItem(name);
    if (at >= 0 && l.rule !== 'vanilla') pool.push({ ...FILLER });
    l.plandoItem = it; l.rule = 'plando';
    note({ phase: 'plando', item: name, location: l.name });
  }
  // Knight Ekonta's gift is the only check before the wooden barricade, which only a melee weapon breaks: it always
  // holds a melee weapon that needs no battery (option knight_gift: any_melee, or starter = the nine rusted/basic ones).
  const gift = checks.find(l => (l.game?.actors || []).includes('100_GR/Knight_RustySwordPickup_2'));
  if (gift && gift.rule !== 'vanilla' && gift.rule !== 'plando') {
    const kind = w => options.knight_gift === 'starter' ? w === 'starter' : w === 'starter' || w === 'melee';
    const melee = pool.filter(i => kind(i.weapon ?? itemByName.get(i.name)?.weapon));
    if (melee.length) {
      const it = makeRng(`${seed}:gift`).pick(melee);
      pool.splice(pool.indexOf(it), 1);
      if (gift.rule !== 'junk') pool.push({ ...FILLER });
      gift.plandoItem = it; gift.rule = 'plando'; gift.why.push('needs a melee weapon (barricade)');
      note({ phase: 'plando', item: it.name, location: gift.name, why: 'starting melee weapon' });
    }
  }
  // treasures count only toward the shop's coin logic: when no shop purchase that matters needs coins (shop vanilla
  // or junk), they are plain filler again
  const coinsMatter = checks.some(l => l.rule !== 'junk' && l.rule !== 'vanilla' && /TreasureCoins/.test(l.requires || ''));
  if (!coinsMatter) for (const it of pool) {
    const k = Object.keys(it.counts || {});
    if (k.length === 1 && k[0] === 'TreasureCoins' && it.classification === 'progression_skip_balancing') it.classification = 'filler';
  }
  // combat strength (rules.mjs COMBAT): logic never needs more than a few strong weapons, so beyond that a weapon is
  // only useful; with combat logic off none of them matter. Meals keep counting (they also feed meal tickets).
  {
    const keep = options.combat_logic === 'off' ? { WeaponT3: 0, WeaponT2: 0 } : { WeaponT3: 3, WeaponT2: 3 };
    const used = new Set();
    for (const x of [...world.locations, ...(world.events || [])]) for (const t of rules.tokensOf(x.requires)) used.add(t);
    for (const g of Object.values(world.goals || {})) for (const t of rules.tokensOf(g.requires || '')) used.add(t);
    const onlyCombat = it => (it.grants || []).every(g => g === 'WeaponT2' || g === 'WeaponT3' || !used.has(g));
    for (const it of makeRng(`${seed}:combat`).shuffle([...pool])) {
      if (!it.classification?.startsWith('progression') || !onlyCombat(it)) continue;
      const cls = it.grants.includes('WeaponT3') ? 'WeaponT3' : it.grants.includes('WeaponT2') ? 'WeaponT2' : null;
      if (!cls) continue;
      if (keep[cls] > 0) keep[cls]--; else it.classification = 'useful';
    }
    // meals: logic counts at most the combat table's highest number of each; a meal that only counts toward that
    // (no meal ticket, nothing else) is useful once the others already cover it
    const need = {};
    for (const terms of Object.values(COMBAT[options.combat_logic] || {})) for (const x of terms) { const m = /^(Meat|Chicken|Fish)>=(\d+)$/.exec(x); if (m) need[m[1]] = Math.max(need[m[1]] || 0, +m[2]); }
    for (const name of ['Meat', 'Chicken', 'Fish']) {
      const only = it => Object.keys(it.counts || {}).every(k => k === name) && (it.grants || []).every(g => !used.has(g));
      let have = pool.filter(it => it.classification?.startsWith('progression') && it.counts?.[name] && !only(it)).reduce((t, it) => t + it.counts[name], 0);
      for (const it of pool) {
        if (!it.counts?.[name] || !only(it) || !it.classification?.startsWith('progression')) continue;
        if (have < (need[name] || 0)) have += it.counts[name]; else it.classification = 'useful';
      }
    }
  }
  const progPool = pool.filter(i => i.classification.startsWith('progression'));
  const usefulPool = pool.filter(i => i.classification === 'useful');
  const fillerPool = pool.filter(i => !i.classification.startsWith('progression') && i.classification !== 'useful');
  const beta = options.key_item_bias / 100 * 5, betaUseful = options.useful_item_bias / 100 * 5;
  // dash pacing: the Nth Wind Gem placed must sit at least this deep (depth 0 = start of the game, 1 = deepest)
  const PACING = { spread: [0, 0.12, 0.24, 0.36, 0.48], late: [0.1, 0.25, 0.4, 0.55, 0.7] };
  const isGem = it => it.grants?.includes('FlyingSwordChargeRelic') && !it.grants.includes('FlyingSword');
  let gemsPlaced = 0;
  const allows = (l, it) => {
    if (l.item || l.rule === 'vanilla' || l.rule === 'plando') return false;
    const prog = it.classification.startsWith('progression');
    if (prog && (l.rule === 'junk' || l.rule === 'no_progression')) return false;
    if (it.classification === 'useful' && l.rule === 'junk') return false;
    if (l.kind === 'shop' && it.grants.some(g => /Duck/.test(g))) return false; // a duck figurine opens the shop itself
    if (it.grants.includes('SkullFlight') && options.flight === 'late' && l.depth < options.flight_late_depth) return false;
    if (isGem(it) && options.dash_pacing !== 'off' && l.depth < (PACING[options.dash_pacing][gemsPlaced] ?? 0)) return false;
    return true;
  };

  // ---------------------------------------------------------------- 3. place
  let attempt = 0, rnd, lastReason = '';
  for (;; attempt++) {
    if (attempt >= maxAttempts) throw new Error(`no valid placement after ${maxAttempts} attempts (last: ${lastReason})`);
    rnd = makeRng(`${seed}:${attempt}`);
    for (const l of checks) l.item = l.plandoItem || null;
    const res = tryPlace();
    if (res.ok) break;
    lastReason = res.reason;
    note({ phase: 'restart', attempt, reason: res.reason });
  }

  function tryPlace() {
    const remaining = rnd.shuffle([...progPool]);
    gemsPlaced = checks.filter(l => l.plandoItem && isGem(l.plandoItem)).length;
    // most constrained first: restricted flight, then early items, then the bulk counted items, then the rest
    const rank = it => (it.grants.includes('SkullFlight') && options.flight === 'late') ? 0 : (isGem(it) && options.dash_pacing !== 'off') ? 0.5
      : options.early_items[it.name] ? 1 : it.classification === 'progression_skip_balancing' ? 3 : 2;
    remaining.sort((a, b) => rank(a) - rank(b));
    const earlyLeft = { ...options.early_items };
    let step = 0;
    while (remaining.length) {
      const it = remaining.shift();
      const { reached } = sweep(true, remaining);
      let spots = checks.filter(l => reached.has(l) && allows(l, it));
      let earlyNote = null;
      if (earlyLeft[it.name] > 0) {
        const sph = spheresFrom(start, true);
        spots = spots.filter(l => sph.get(l) !== undefined && sph.get(l) < earlyLeft[it.name]);
        earlyLeft[it.name] = 0; earlyNote = `early item: sphere < ${options.early_items[it.name]}`;
      }
      // priority locations get progression first
      const pri = spots.filter(l => priority.has(l));
      if (pri.length) spots = pri;
      if (!spots.length) return { ok: false, reason: `no reachable location for ${it.name} (${remaining.length} items left)` };
      // late locations weigh more (bias); a check that shares its stop with others (a chest of several things) weighs less
      const w = l => Math.exp(beta * l.depth) / (l.siblings || 1);
      const chosen = rnd.weighted(spots, w);
      chosen.item = it;
      if (isGem(it)) gemsPlaced++;
      step++;
      if (trace) {
        const total = spots.reduce((s, l) => s + w(l), 0);
        note({ phase: 'progression', step, item: it.name, classification: it.classification, reachable: reached.size, candidates: spots.length,
          early: earlyNote, priority: pri.length > 0, chosen: chosen.name, depth: chosen.depth, chance: +(w(chosen) / total * 100).toFixed(2),
          uniformChance: +(100 / spots.length).toFixed(2), requires: chosen.requires || '(nothing)' });
      }
    }
    // useful items lean deeper with their own bias; filler goes anywhere that is left
    for (const it of rnd.shuffle([...usefulPool])) {
      const spots = checks.filter(l => allows(l, it));
      const chosen = spots.length ? rnd.weighted(spots, l => Math.exp(betaUseful * l.depth)) : checks.find(l => !l.item && l.rule !== 'vanilla');
      if (!chosen) return { ok: false, reason: 'ran out of locations for useful items' };
      chosen.item = it;
      note({ phase: 'useful', item: it.name, candidates: spots.length, chosen: chosen.name, depth: chosen.depth });
    }
    const fill = rnd.shuffle([...fillerPool]);
    for (const l of rnd.shuffle(checks.filter(x => !x.item && x.rule !== 'vanilla'))) l.item = fill.pop() || { ...FILLER };
    note({ phase: 'filler', placed: fillerPool.length });

    // verify
    const fin = sweep(true);
    if (!rules.met(goal.requires, fin.inv)) return { ok: false, reason: 'goal not reachable after placement' };
    if (options.accessibility === 'full') {
      const miss = checks.filter(l => !l.unreachable && !fin.reached.has(l));
      if (miss.length) return { ok: false, reason: `${miss.length} locations unreachable (first: ${miss[0].name})` };
    }
    return { ok: true };
  }

  function spheresFrom(base, placedOnly) {
    const inv = cloneInventory(base); const got = new Map(); let n = 0;
    for (;;) {
      const open = locs.filter(l => !got.has(l) && rules.met(l.requires, inv));
      if (!open.length) break;
      for (const l of open) got.set(l, n);
      for (const l of open) { for (const f of l.flags) inv.has.add(f); const it = l.event ? null : l.rule === 'vanilla' ? l.vanilla : placedOnly ? l.item : null; if (it) addToInventory(inv, it); }
      n++;
    }
    return got;
  }

  // ---------------------------------------------------------------- 4. playthrough: the spheres, then only what the goal needs
  const itemAt = l => l.event ? null : l.rule === 'vanilla' ? l.vanilla : l.item;
  const matters = l => l.event ? l.flags.length > 0 : (itemAt(l)?.classification || '').startsWith('progression');
  function playthrough(skip) {
    const inv = cloneInventory(start); const got = new Set(); const out = [];
    for (;;) {
      if (rules.met(goal.requires, inv)) return { spheres: out, done: true };
      const open = locs.filter(l => !got.has(l) && rules.met(l.requires, inv));
      if (!open.length) return { spheres: out, done: false };
      const sph = [];
      for (const l of open) { got.add(l); if (skip.has(l)) continue; for (const f of l.flags) inv.has.add(f); const it = itemAt(l); if (it) addToInventory(inv, it); if (matters(l)) sph.push(l); }
      out.push(sph);
    }
  }
  const full = playthrough(new Set());
  const needed = new Set(full.spheres.flat());
  // drop every step the goal can do without (one at a time, keeping the rest)
  for (const l of [...needed]) { needed.delete(l); const skip = new Set(locs.filter(x => !needed.has(x) && matters(x))); if (!playthrough(skip).done) needed.add(l); }
  const minimal = playthrough(new Set(locs.filter(x => !needed.has(x) && matters(x)))).spheres.map(s => s.filter(l => needed.has(l))).filter(s => s.length);
  const sphereOf = spheresFrom(start, true);

  // ---------------------------------------------------------------- 5. hints
  const hints = makeHints(world, checks, minimal, options.hints, rnd);

  return { seed, attempt, options, goal: { id: options.goal, ...goal }, startItems, locations: checks, events: locs.filter(l => l.event),
    sphereOf, playthrough: minimal, hints, trace: log };
}

function makeHints(world, checks, minimal, count, rnd) {
  if (!count) return [];
  const required = minimal.flat().filter(l => !l.event);
  const hints = [];
  const areaName = Object.fromEntries(world.areas.map(a => [a.key, a.name]));
  const reqAreas = [...new Set(required.map(l => l.area))];
  const progAreas = new Set(checks.filter(l => (l.item || l.vanilla).classification?.startsWith('progression')).map(l => l.area));
  const barren = world.areas.map(a => a.key).filter(a => !progAreas.has(a) && checks.some(l => l.area === a));
  const item = rnd.shuffle(required.filter(l => l.rule !== 'vanilla' && l.item.classification === 'progression'));
  const n = { area: Math.ceil(count / 3), barren: Math.floor(count / 3) };
  for (const a of rnd.shuffle(reqAreas).slice(0, n.area)) hints.push({ type: 'required_area', text: `${areaName[a]} holds something you need.` });
  for (const a of rnd.shuffle(barren).slice(0, n.barren)) hints.push({ type: 'barren', text: `Nothing in ${areaName[a]} is needed.` });
  for (const l of item) { if (hints.length >= count) break; hints.push({ type: 'item', text: `${l.item.name} is in ${areaName[l.area]}.`, location: l.name }); }
  return hints;
}

// A copy of the world in which no item grants `token` (akunra 'no_boost': Akunra no longer counts as 10 dashes).
function withoutGrant(world, token) {
  const strip = x => x && x.grants && x.grants.includes(token) ? { ...x, grants: x.grants.filter(g => g !== token) } : x;
  return { ...world, items: world.items.map(strip), locations: world.locations.map(l => ({ ...l, vanilla: strip(l.vanilla) })) };
}

// Locations the QDRando mod can swap today: a placed pickup (or chest content) it finds by actor name when it loads.
// swap_scope 'placed': only pickups lying in a level, the part of the game mod tested in game. Spawned rewards (bosses,
// NPCs, enemy drops, mementos), shop listings and weapon masteries are handled by the mod too, but untested (swap_scope 'all').
function modSwaps(l) {
  if (l.kind === 'shop' || ['boss', 'miniboss', 'enemy', 'npc', 'skull_reward', 'memento', 'mastery'].includes(l.kind)) return false;
  if (l.game && l.game.drop) return false; // the check is what an enemy drops (a mimic's figurine), not a placed pickup
  const a = (l.game && l.game.actors) || [];
  return a.some(x => !/^(spawn|event:|evolve)\//.test(x) && !x.startsWith('event:'));
}
