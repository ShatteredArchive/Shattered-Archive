// Vampiric drains, with invented names and weapons: what one takes, who it heals, and that it is neither a hit nor an attack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CombatReader, VAMPIRIC_DAMAGE, VAMPIRIC_HEAL, WEAPON_FLAG_DAMAGE, annotateRawData, buildDrainLines,
  buildFightSummaryLines, buildRoundSummaryLines, computeDefenceStats, eventsToActorMap, stripAnsi,
} from '../../../services/combat-text/src/damageParser.ts';

const read = (lines) => {
  const reader = new CombatReader();
  return lines.map((line) => reader.read(line).event).filter(Boolean);
};
const plain = (lines) => stripAnsi(lines.join('\n'));

test('a drain takes 4 and gives the wielder 2', () => {
  assert.equal(VAMPIRIC_DAMAGE, 4);
  assert.equal(VAMPIRIC_HEAL, 2);
  assert.equal(WEAPON_FLAG_DAMAGE.vampiric, 4);
});

test('the one who just swung is the wielder, and the drain is damage but not a hit', () => {
  const events = read(["Brann's slash hits you.", 'a red blade draws life from you.']);
  assert.equal(events.length, 2);
  const [hit, drain] = events;
  assert.equal(drain.source, hit.source);
  assert.equal(drain.target, 'you');
  assert.equal(drain.value, 4);
  assert.deepEqual(drain.drain, { heal: 2 });
  const actor = eventsToActorMap(events).get(hit.source);
  assert.equal(actor.damage, hit.value + 4);
  assert.equal(actor.hits, 1);
  assert.equal(actor.misses, 0);
  assert.equal(computeDefenceStats(events).reduce((sum, row) => sum + row.hitsTaken, 0), 1);
});

test('the felt wording names You as the victim', () => {
  const [drain] = read(['You feel a red blade drawing your life away.']);
  assert.equal(drain.target, 'you');
  assert.equal(drain.value, 4);
  assert.equal(drain.key, 'drawing your life away');
});

test('a drain nobody can be tied to still counts, and heals nobody', () => {
  const events = read(['A red blade draws life from a sentry.']);
  assert.deepEqual(events[0], { source: '?', target: 'sentry', key: 'draws life', value: 4, drain: { heal: 0 } });
  const lines = plain(buildDrainLines(events));
  assert.match(lines, /unknown wielder drains sentry: 1× {2}· {2}4(\.0)? dmg {2}· {2}healing not credited/);
});

test('round and fight summaries total the drains and the healing', () => {
  const events = read([
    "Brann's slash hits you.", 'a red blade draws life from you.',
    "Brann's slash hits you.", 'a red blade draws life from you.',
  ]);
  for (const build of [buildRoundSummaryLines, buildFightSummaryLines]) {
    assert.match(plain(build(events)), /drains you: 2× {2}· {2}8(\.0)? dmg {2}· {2}healed 4(\.0)?/);
  }
  assert.deepEqual(buildDrainLines(read(["Brann's slash hits you."])), []);
});

test('a round holding only drains shows the damage, not 0', () => {
  const lines = plain(buildRoundSummaryLines(read(['A red blade draws life from Brann.'])));
  assert.match(lines, /→ Brann: 4(\.0)?/);
});

test('prompts, colour codes and damage notes do not change who is read', () => {
  const events = read(['\x1b[1;31mBrann\'s slash hits you.\x1b[0m (10.5 damage)', '<100hp 50m> a red blade draws life from you. (4 damage)']);
  assert.equal(events[1].source, events[0].source);
  assert.equal(events[1].target, 'you');
});

test('a spoken drain line is not a drain', () => {
  assert.deepEqual(read(["Brann says 'a red blade draws life from you.'"]), []);
});

test('raw server data marks the drain line with its damage', () => {
  assert.match(stripAnsi(annotateRawData('A red blade draws life from Brann.\r\n')), /Brann\. \(4(\.0)?\)\r\n$/);
});
