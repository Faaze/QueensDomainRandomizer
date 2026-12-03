// Generator options. Every option has a default; a settings file only needs the ones it changes.
export const OPTIONS = {
  goal: { default: 'ending1', choices: ['ending1', 'ending2', 'ending3', 'ending4'],
    doc: 'Which ending completes the seed. Endings 2-4 pull in the Shadow Zone areas, the mementos and (Ending 4) every Silver Etched Skull.' },
  accessibility: { default: 'full', choices: ['full', 'goal'],
    doc: "full: every location is reachable by the end. goal: only the goal is guaranteed; unreachable locations may hold anything that isn't needed." },
  key_item_bias: { default: 30, range: [0, 100],
    doc: '0 places progression items anywhere reachable. Higher values push them toward locations that come late in the unrandomized game (long chains, deep areas).' },
  useful_item_bias: { default: 10, range: [0, 100], doc: 'Same idea for useful (non-required) weapons and accessories.' },
  flight: { default: 'vanilla', choices: ['vanilla', 'late', 'anywhere'],
    doc: 'Flight (the 30-skull reward) opens almost every location. vanilla: stays at the 30-skull donation. late: shuffled, but only into late locations. anywhere: shuffled like any item.' },
  flight_late_depth: { default: 0.6, range: [0, 1], doc: "With flight 'late': the minimum depth (0 = start of the game, 1 = the deepest location) flight may land at." },
  akunra: { default: 'altar', choices: ['altar', 'no_boost'],
    doc: "True Holy Sword Akunra sets your wind dashes to 10 while held. altar: it stays on its altar (late: all 8 seals and both temple dragons), and logic counts the 10 dashes after it. no_boost: shuffled like any item, and the mod pins your dashes to your Wind Gem count so it is only a sword." },
  logic: { default: 'standard', choices: ['standard', 'casual'],
    doc: "standard: every route that works counts, including movement-only shortcuts (4 dashes into Deimpo, a dash into the secret underground zones from the start). casual: those shortcuts are left out of logic (the tracker shows what they open as sequence breaks), so the seed expects the intended routes: the flesh wall into Deimpo, the Tower beacons, the slates into Obmuer, and the underground zones only once the Tower of Knowledge is open." },
  dash_pacing: { default: 'off', choices: ['off', 'spread', 'late'],
    doc: "Spreads the Wind Gems through the seed: each gem placed must sit deeper than the one before (spread: 0 / 0.12 / 0.24 / 0.36 / 0.48 of the game's depth; late: 0.1 / 0.25 / 0.4 / 0.55 / 0.7), so dashes 2-5 do not all arrive at the start. Holy Sword Endu (the first dash) is not affected." },
  start_travel: { default: 'both', choices: ['none', 'travel_crystal', 'pigeon_fossil', 'both'],
    doc: "Travel items you start with, taken out of the pool. travel_crystal: the Travel Crystal (infinite return to the last Crystal Monument you used). pigeon_fossil: the Pigeon Fossil (teleport to any save point you have used). Neither opens anything new, so logic is unchanged." },
  death_save: { default: 'on', choices: ['on', 'off'],
    doc: "on: the game mod saves the moment you die, so items and checks collected since your last rest are kept (important for Archipelago, where a death would otherwise lose items the server already counts as received). You still respawn at your last save point." },
  knight_gift: { default: 'any_melee', choices: ['any_melee', 'starter'],
    doc: "Knight Ekonta's gift, the only check before the wooden barricade, always holds a melee weapon (no battery weapons). any_melee: any of them, an early damage boost is fair game. starter: one of the nine rusted/basic weapons, like the vanilla Rusted Short Sword." },
  swap_scope: { default: 'all', choices: ['placed', 'all'],
    doc: "all: every location is shuffled. placed: only pickups lying in the world and chest contents; boss, NPC and enemy rewards, shop listings and masteries keep their vanilla item (a fallback if one of those mechanisms misbehaves)." },
  shop: { default: 'shuffle', choices: ['shuffle', 'junk', 'vanilla'],
    doc: "Umbada's one-time shop listings. shuffle: any item. junk: listings only sell filler. vanilla: unchanged." },
  masteries: { default: 'junk', choices: ['shuffle', 'junk'], doc: 'Weapon mastery rewards (raise a weapon to level 10) and the shop listings a mastery unlocks. junk by default: none of them hold progression, so no seed needs a weapon grind. The Trident and Flying Sword masteries, which the vanilla route itself needs, stay in logic.' },
  combat_logic: { default: 'normal', choices: ['normal', 'relaxed', 'off'],
    doc: "Fights that hit hard need combat strength in logic: a strong melee weapon and meals eaten (Broiled Meat for attack, Roasted Poultry for max HP, Grilled Fish for ailment resistance). normal: the toughest fights expect a top-class weapon and about 15 Meat and 15 Poultry, which also puts them late in the seed. relaxed: about two thirds of that. off: no combat requirements." },
  player_xp: { default: '1', choices: ['1', '1.5', '2', '3'],
    doc: 'Multiplies the experience you gain (player level). Higher values make the late fights the logic expects easier to reach.' },
  weapon_xp: { default: '1', choices: ['1', '1.5', '2', '3', '5'],
    doc: 'Multiplies the experience your weapons gain (weapon level and masteries, Spirit Oil included).' },
  hard_fights: { default: 'late', choices: ['include', 'late', 'junk'],
    doc: "Optional fights that hit hard (tier 4 or 1500+ HP). late: they only hold progression when they sit late in the game anyway (depth >= 0.5). junk: never." },
  long_quests: { default: 'junk', choices: ['shuffle', 'junk'],
    doc: 'Locations behind collect-N hand-ins (50 eggs, skull donations, 60 meal tickets, full bestiary). junk: never hold progression.' },
  optional_areas: { default: 'include', choices: ['include', 'junk'],
    doc: "Areas the chosen goal never needs (for Ending 1: the Shadow Zone). junk: their checks only hold filler, so no seed sends you there." },
  excluded_locations: { default: [], doc: 'Location names, keys or groups (kind:shop, area:sg, tag:skull) that must not hold progression.' },
  excluded_behavior: { default: 'forbid_useful', choices: ['allow_useful', 'forbid_useful'], doc: 'What excluded locations may hold besides filler.' },
  priority_locations: { default: [], doc: 'Locations (or groups) that must hold a progression item.' },
  start_inventory: { default: {}, doc: 'Items given at the start, by name: {"Holy Sword Endu": 1, "Wind Gem": 2}. They are removed from the pool.' },
  early_items: { default: {}, doc: 'Items that must be reachable within the first N spheres: {"Holy Sword Endu": 2}.' },
  plando: { default: {}, doc: 'Fixed placements: {"<location name or key>": "<item name>"}.' },
  hints: { default: 8, range: [0, 40], doc: 'Number of hints written to the spoiler and seed file.' },
};

export function resolveOptions(user = {}) {
  const o = {};
  for (const [k, spec] of Object.entries(OPTIONS)) {
    const v = user[k] ?? spec.default;
    if (spec.choices && !spec.choices.includes(v)) throw new Error(`option ${k}: '${v}' is not one of ${spec.choices.join(', ')}`);
    if (spec.range && (typeof v !== 'number' || v < spec.range[0] || v > spec.range[1])) throw new Error(`option ${k}: ${v} is outside ${spec.range.join('..')}`);
    o[k] = structuredClone(v);
  }
  for (const k of Object.keys(user)) if (!(k in OPTIONS)) throw new Error(`unknown option '${k}'`);
  return o;
}

// "kind:shop", "area:sg", "tag:skull" or an exact location name / key
export function matchLocations(world, specs) {
  const out = new Set();
  for (const s of specs) {
    const m = /^(kind|area|tag):(.+)$/.exec(s);
    for (const l of world.locations) {
      if (l.event) continue;
      if (m ? (m[1] === 'kind' ? l.kind === m[2] : m[1] === 'area' ? l.area === m[2] : l.tags.includes(m[2])) : (l.name === s || l.key === s)) out.add(l);
    }
  }
  return out;
}
