import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRules, newInventory, addToInventory } from '../lib/rules.mjs';

test('macros expand into OR of ANDs and redundant clauses drop out', () => {
  const r = makeRules({ M: 'A & B | C' });
  assert.deepEqual(r.dnf('@M & D | A & B & D'), [['A', 'B', 'D'], ['C', 'D']]);
});

test('SkullsN is read as Skull>=N', () => {
  const r = makeRules();
  assert.deepEqual(r.dnf('Skulls30'), [['Skull>=30']]);
});

test('Wind Gems only count once Endu is held', () => {
  const r = makeRules();
  const inv = newInventory();
  addToInventory(inv, { grants: ['FlyingSwordChargeRelic'] });
  addToInventory(inv, { grants: ['FlyingSwordChargeRelic'] });
  assert.equal(r.met('Dash>=2', inv), false);
  addToInventory(inv, { grants: ['FlyingSword'] });
  assert.equal(r.met('Dash>=2', inv), true);
  assert.equal(r.met('Dash>=3', inv), false);
});

test('counted items add up', () => {
  const r = makeRules();
  const inv = newInventory();
  for (let i = 0; i < 4; i++) addToInventory(inv, { grants: [], counts: { RaiderNecklace: 1 } });
  assert.equal(r.met('RaiderNecklace>=4 & X | RaiderNecklace>=4', inv), true);
  assert.equal(r.met('RaiderNecklace>=5', inv), false);
});

test('an empty requirement is always met', () => {
  assert.equal(makeRules().met('', newInventory()), true);
});

test('holding Akunra counts as exactly 10 dashes, Endu or not', () => {
  const r = makeRules();
  const inv = newInventory();
  addToInventory(inv, { grants: ['SecretSword', 'AkunraDashes'] });
  assert.equal(r.met('Dash>=10', inv), true);
  assert.equal(r.met('Dash>=11', inv), false);
});
