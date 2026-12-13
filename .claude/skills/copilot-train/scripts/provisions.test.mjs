/* global structuredClone */
// Phase 72: the Fire Field provisions patch, on a small made-up area in the Builder's section shape.
import assert from 'node:assert/strict';
import test from 'node:test';
import { addProvisions, BLACKSMITH, BREAD, COINS, MERCHANT, SILVER, SKIN, TRAILHEAD } from './lib/provisions.mjs';

const area = () => [
  { kind: 'mobiles', mobiles: [{ vnum: MERCHANT, name: 'merchant', act: 1 }, { vnum: BLACKSMITH, name: 'smith', act: 3 }] },
  { kind: 'objects', objects: [] },
  { kind: 'rooms', rooms: [{ vnum: TRAILHEAD, name: 'Trailhead' }] },
  { kind: 'resets', resets: [{ command: 'M', arg1: MERCHANT, arg3: 20012 }, { command: 'G', arg1: 20063 }, { command: 'M', arg1: 20057, arg3: 20013 }] },
  { kind: 'shops', shops: [{ keeper: MERCHANT }] },
];
const of = (sections, kind) => sections.find((s) => s.kind === kind)[kind];

test('adds bread and a water skin to the merchant and silver to the trailhead, once', () => {
  const before = area();
  const first = addProvisions(before);
  assert.equal(first.changed, true);
  // both stay at their posts; one that already does is left as it is
  assert.deepEqual(of(first.sections, 'mobiles').map((m) => m.act), [3, 3]);
  assert.deepEqual(of(first.sections, 'objects').map((o) => [o.vnum, o.itemType]), [[BREAD, 'food'], [SKIN, 'drink'], [COINS, 'money']]);
  assert.equal(of(first.sections, 'objects')[2].values[0], SILVER);
  const resets = of(first.sections, 'resets');
  assert.deepEqual(resets.map((r) => `${r.command} ${r.arg1}`), [`M ${MERCHANT}`, `G ${BREAD}`, `G ${SKIN}`, 'G 20063', 'M 20057', `O ${COINS}`]);
  assert.equal(resets.at(-1).arg3, TRAILHEAD);
  assert.deepEqual(before, area(), 'the sections passed in are not changed');
  const second = addProvisions(first.sections);
  assert.equal(second.changed, false);
  assert.deepEqual(second.sections, first.sections);
});

test('refuses an area that is not the one it was written for', () => {
  const without = (kind) => area().filter((s) => s.kind !== kind);
  const edit = (change) => { const sections = structuredClone(area()); change(sections); return sections; };
  assert.throws(() => addProvisions(without('shops')), /lacks a shops section/);
  assert.throws(() => addProvisions(edit((s) => { of(s, 'rooms').length = 0; })), /room 20000 is missing/);
  assert.throws(() => addProvisions(edit((s) => { of(s, 'shops').length = 0; })), /keeps no shop/);
  assert.throws(() => addProvisions(edit((s) => { of(s, 'rooms').push({ vnum: BREAD }); })), /20066 is taken/);
  assert.throws(() => addProvisions(edit((s) => { of(s, 'objects').push({ vnum: SKIN, name: 'lamp' }); })), /another object \(lamp\)/);
  assert.throws(() => addProvisions(edit((s) => { of(s, 'resets').shift(); })), /has no reset/);
  assert.throws(() => addProvisions(edit((s) => { of(s, 'mobiles').pop(); })), /20055 is missing/);
});
