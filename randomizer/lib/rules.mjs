// Requirement expressions.
//
// Every location, event and goal carries a requirement written as an OR of ANDs (disjunctive normal form):
//   "A & B | C & Dash>=3 | @Macro"
// Terms are:
//   Token        - an item or event flag the player must hold
//   Name>=N      - a counted item (Egg>=50, Skull>=30, RaiderNecklace>=4, MealTicket>=60)
//   Dash>=N      - N Wind Gems, which only work once Endu (FlyingSword) is held; holding Akunra (AkunraDashes) = 10
//   SkullsN      - legacy spelling of Skull>=N used by the skull-donation events
//   @Macro       - expands to the macro's own expression (progression.json "macros")
//   FightN       - combat strength for a fight rated N (2-4): see COMBAT, set per seed by setCombatLevel
// There are no parentheses; macros are expanded before evaluation.

export function makeRules(macros = {}) {
  const cache = new Map();

  function dnf(expr, depth = 0) {
    if (!expr || !String(expr).trim()) return [[]];
    const key = depth ? null : expr;
    if (key !== null && cache.has(key)) return cache.get(key);
    const out = [];
    for (const alt of String(expr).split('|')) {
      let acc = [[]];
      for (const raw of alt.split('&')) {
        const t = raw.trim();
        if (!t) continue;
        const sub = t.startsWith('@') && depth < 8 ? dnf(macros[t.slice(1)] || '', depth + 1) : [[normalize(t)]];
        const next = [];
        for (const a of acc) for (const b of sub) next.push([...a, ...b]);
        acc = next;
      }
      out.push(...dedupe(acc));
    }
    const flat = simplify(out);
    if (key !== null) cache.set(key, flat);
    return flat;
  }

  return { dnf, met: (expr, inv) => dnf(expr).some(c => c.every(t => termMet(t, inv))), tokensOf };

  function tokensOf(expr) {
    const s = new Set();
    for (const c of dnf(expr)) for (const t of c) s.add(parseTerm(t).name);
    return s;
  }
}

function dedupe(clauses) { return clauses.map(c => [...new Set(c)]); }

// drop clauses that are supersets of another clause (A&B | A  ->  A)
function simplify(clauses) {
  const sets = clauses.map(c => new Set(c));
  const keep = [];
  for (let i = 0; i < sets.length; i++) {
    let redundant = false;
    for (let j = 0; j < sets.length && !redundant; j++) {
      if (i === j) continue;
      const a = sets[i], b = sets[j];
      if (b.size < a.size || (b.size === a.size && j < i)) redundant = [...b].every(t => a.has(t));
    }
    if (!redundant) keep.push([...sets[i]].sort());
  }
  return keep.length ? keep : [[]];
}

export function normalize(t) {
  const m = /^Skulls(\d+)$/.exec(t);
  return m ? `Skull>=${m[1]}` : t;
}

// Holding True Holy Sword Akunra (any item tagged ItemTags.SecretSword) sets the dash count to exactly 10, Endu or not
// (PlayerMathFunctions.GetFSChargeCount). With the akunra option 'no_boost' the generator strips the AkunraDashes grant.
export const AKUNRA_DASHES = 10;

// Combat logic: what a fight rated N (world.mjs, from the enemy's HP and player ratings) needs. WeaponT2/T3: a melee
// weapon of that strength class (world.mjs, by damage output); Meat/Chicken/Fish: meals eaten (attack, max HP, status
// resistance). Fish counts lower: it guards against ailments, not damage.
export const COMBAT = {
  normal: { 2: ['WeaponT2'], 3: ['WeaponT2', 'Meat>=8', 'Chicken>=8', 'Fish>=5'], 4: ['WeaponT3', 'Meat>=15', 'Chicken>=15', 'Fish>=10'] },
  relaxed: { 2: [], 3: ['Meat>=5', 'Chicken>=5'], 4: ['WeaponT2', 'Meat>=10', 'Chicken>=10', 'Fish>=5'] },
  off: {},
};
let combatLevel = 'normal';
export function setCombatLevel(level) { combatLevel = COMBAT[level] ? level : 'normal'; }
// the terms a Fight token needs at the current level, capped by its vanilla strength (Fight4_10_10_7_2: the vanilla
// route reaches that fight with 10 Meat, 10 Chicken, 7 Fish and a class-2 weapon)
export function fightTerms(m) {
  const cap = m[2] === undefined ? null : { Meat: +m[2], Chicken: +m[3], Fish: +m[4], W: +m[5] };
  const out = [];
  for (const x of COMBAT[combatLevel][m[1]] || []) {
    const w = /^WeaponT(\d)$/.exec(x);
    if (w) { const k = cap ? Math.min(+w[1], cap.W) : +w[1]; if (k >= 2) out.push('WeaponT' + k); continue; }
    const { name, count } = parseTerm(x);
    const c = cap && cap[name] !== undefined ? Math.min(count, cap[name]) : count;
    if (c > 0) out.push(`${name}>=${c}`);
  }
  return out;
}

export function parseTerm(t) {
  const m = /^(\w+)>=(\d+)$/.exec(t);
  return m ? { name: m[1], count: +m[2] } : { name: t, count: 0 };
}

// inventory: { has: Set<string>, count: {name: n} }
export function termMet(t, inv) {
  const fight = /^Fight(\d)(?:_(\d+)_(\d+)_(\d+)_(\d))?$/.exec(t);
  if (fight) return fightTerms(fight).every(x => termMet(x, inv));
  const { name, count } = parseTerm(t);
  if (!count) return inv.has.has(name);
  if (name === 'Dash') return (inv.has.has('AkunraDashes') ? AKUNRA_DASHES : inv.has.has('FlyingSword') ? inv.count.Dash || 0 : 0) >= count;
  return (inv.count[name] || 0) >= count;
}

export const newInventory = () => ({ has: new Set(), count: {} });

export function addToInventory(inv, item) {
  if (!item) return;
  for (const g of item.grants || []) {
    inv.has.add(g);
    if (g === 'FlyingSwordChargeRelic') inv.count.Dash = (inv.count.Dash || 0) + 1;
  }
  for (const [k, v] of Object.entries(item.counts || {})) inv.count[k] = (inv.count[k] || 0) + v;
}

export function cloneInventory(inv) { return { has: new Set(inv.has), count: { ...inv.count } }; }
