import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { resolveOptions } from '../lib/options.mjs';
import { generate } from '../lib/fill.mjs';
import { makeRules, newInventory, addToInventory } from '../lib/rules.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const world = JSON.parse(fs.readFileSync(path.join(here, '../data/world.json'), 'utf8'));
const rules = makeRules(world.macros);

// independent re-check: sweep the finished placement from scratch
function beatable(res) {
  const inv = newInventory();
  if (res.options.logic !== 'casual') inv.has.add('AltRoutes'); // standard logic: movement-only shortcuts count
  for (const it of res.startItems) addToInventory(inv, it);
  const all = [...res.locations, ...res.events];
  const got = new Set(); let grew = true;
  while (grew) {
    grew = false;
    for (const l of all) {
      if (got.has(l) || !rules.met(l.requires, inv)) continue;
      got.add(l); grew = true;
      for (const f of l.flags) inv.has.add(f);
      if (!l.event) addToInventory(inv, l.rule === 'vanilla' ? l.vanilla : l.item);
    }
  }
  return { goal: rules.met(res.goal.requires, inv), missed: res.locations.filter(l => !l.unreachable && !got.has(l)) };
}

for (const goal of ['ending1', 'ending2', 'ending3', 'ending4']) {
  test(`${goal}: seeds are beatable and every location is reachable`, () => {
    for (const seed of ['a', 'b']) {
      const res = generate(world, resolveOptions({ swap_scope: 'all', goal }), `${goal}-${seed}`);
      const b = beatable(res);
      assert.equal(b.goal, true);
      assert.equal(b.missed.length, 0, b.missed.map(l => l.name).join(', '));
    }
  });
}

test('same seed and options give the same placement', () => {
  const a = generate(world, resolveOptions({ swap_scope: 'all', swap_scope: 'all' }), 'repeat');
  const b = generate(world, resolveOptions({ swap_scope: 'all', swap_scope: 'all' }), 'repeat');
  assert.deepEqual(a.locations.map(l => l.item?.name), b.locations.map(l => l.item?.name));
});

test('flight stays at the skull donation by default and lands late with flight: late', () => {
  const v = generate(world, resolveOptions({ swap_scope: 'all', swap_scope: 'all' }), 'flight-v');
  assert.ok(v.locations.find(l => l.vanilla.grants.includes('SkullFlight')).rule === 'vanilla');
  const late = generate(world, resolveOptions({ swap_scope: 'all', flight: 'late' }), 'flight-l');
  const at = late.locations.find(l => l.item?.grants?.includes('SkullFlight'));
  assert.ok(at.depth >= 0.6, `${at.name} depth ${at.depth}`);
});

test('start inventory and plando are honoured', () => {
  const res = generate(world, resolveOptions({ swap_scope: 'all', start_inventory: { 'Holy Sword Endu': 1 }, start_travel: 'none', plando: { "Isle of Neasied - Knight's Encampment - Jar Club": 'Wind Gem' } }), 'opts');
  assert.deepEqual(res.startItems.map(i => i.name), ['Holy Sword Endu']);
  assert.equal(res.locations.find(l => l.name === "Isle of Neasied - Knight's Encampment - Jar Club").plandoItem.name, 'Wind Gem');
  assert.ok(!res.locations.some(l => l.item?.name === 'Holy Sword Endu'));
});

test('junk-only locations never hold progression', () => {
  const res = generate(world, resolveOptions({ swap_scope: 'all', shop: 'junk', optional_areas: 'junk', excluded_locations: ['area:sg'] }), 'junk');
  for (const l of res.locations.filter(x => x.rule === 'junk')) assert.ok(!l.item.classification.startsWith('progression'), l.name);
});

test('akunra stays on its altar by default and is shuffled without the dash boost with no_boost', () => {
  const v = generate(world, resolveOptions({ swap_scope: 'all', swap_scope: 'all' }), 'akunra-v');
  assert.ok(v.locations.find(l => l.vanilla.grants.includes('SecretSword')).rule === 'vanilla');
  const nb = generate(world, resolveOptions({ swap_scope: 'all', akunra: 'no_boost' }), 'akunra-nb');
  const at = nb.locations.find(l => l.item?.grants?.includes('SecretSword'));
  assert.ok(at, 'Akunra placed');
  assert.ok(!at.item.grants.includes('AkunraDashes'), 'no_boost strips the 10-dash grant');
});

test("swap_scope 'placed' keeps rewards, shops and masteries vanilla", () => {
  const res = generate(world, resolveOptions({ swap_scope: 'placed' }), 'scope');
  const kept = res.locations.filter(l => ['shop', 'boss', 'npc', 'mastery'].includes(l.kind) && !l.event);
  assert.ok(kept.length > 0 && kept.every(l => l.rule === 'vanilla'));
});

test('start_travel hands out the travel items and keeps them out of the world', () => {
  const res = generate(world, resolveOptions({ swap_scope: 'all' }), 'travel');
  assert.deepEqual(res.startItems.map(i => i.name).sort(), ['Pigeon Fossil', 'Travel Crystal']);
  assert.ok(!res.locations.some(l => ['Pigeon Fossil', 'Travel Crystal'].includes(l.item?.name)));
});

test('casual logic never relies on the movement-only shortcuts', () => {
  const res = generate(world, resolveOptions({ swap_scope: 'all', logic: 'casual' }), 'casual');
  // re-check without AltRoutes: the goal must still be reached
  assert.equal(beatable(res).goal, true);
});

test('dash pacing keeps later Wind Gems deeper', () => {
  const res = generate(world, resolveOptions({ swap_scope: 'all', dash_pacing: 'late' }), 'pacing');
  const gems = res.locations.filter(l => l.item?.name === 'Wind Gem').map(l => l.depth).sort((a, b) => a - b);
  [0.1, 0.25, 0.4, 0.55].forEach((t, k) => { if (gems[k] !== undefined) assert.ok(gems[k] >= t, `gem ${k + 1} at depth ${gems[k]}`); });
});
