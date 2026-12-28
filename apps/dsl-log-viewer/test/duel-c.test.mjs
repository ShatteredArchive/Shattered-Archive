// A plain-text duel, You vs Kessa, with invented names (test/fixtures/duel-c-plain.txt: 145 lines).
// What it adds over duel A: defences that name the skill ("parries your jab.", "dodges your uppercut.",
// "blocks your jab with a shield."), shield blocks, pit guard, and item-proc damage ("A flash of holy power erupts
// from ... and hits Kessa!") that must not become an actor or count against the defender's rate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  parseDmgLine, parseDefenceEvent, parseDefenceLine, dmgSource, dmgTarget, stripAnsi,
  computeDefenceStats, buildFightSummaryLines, WEAPON_EFFECT, WEAPON_EFFECT_DAMAGE,
} from '../../../services/combat-text/src/damageParser.ts';

const lines = fs.readFileSync(new URL('./fixtures/duel-c-plain.txt', import.meta.url), 'utf8').split(/\r?\n/);
const count = (re) => lines.filter(l => re.test(l)).length;

const events = [];
for (const l of lines) {
  const dmg = parseDmgLine(l);
  if (dmg) {
    const plain = stripAnsi(l);
    events.push({ source: dmgSource(plain, dmg.plainIndex), target: dmgTarget(plain.slice(dmg.plainIndex + dmg.key.length)), key: dmg.key, value: dmg.value });
  } else {
    const d = parseDefenceEvent(l);
    if (d) events.push(d);
  }
}
const rows = computeDefenceStats(events);
const pair = (defender, attacker) => rows.find(r => r.defender === defender && r.attacker === attacker);

test('skill-named defences parse as the same kinds as the "attack" forms', () => {
  const k = (l) => { const d = parseDefenceLine(l); return d && [d.kind, d.defender, d.attacker]; };
  assert.deepEqual(k('Kessa parries your jab.'), ['parry', 'Kessa', 'You']);
  assert.deepEqual(k('Kessa parries your uppercut.'), ['parry', 'Kessa', 'You']);
  assert.deepEqual(k('Kessa parries your tiger strike.'), ['parry', 'Kessa', 'You']);
  assert.deepEqual(k('Kessa dodges your uppercut.'), ['dodge', 'Kessa', 'You']);
  assert.deepEqual(k('Kessa blocks your jab with a shield.'), ['shield block', 'Kessa', 'You']);
  assert.deepEqual(k("You parry Dorin's jab."), ['parry', 'You', 'Dorin']);
  assert.deepEqual(k("You dodge Dorin's uppercut."), ['dodge', 'You', 'Dorin']);
  assert.deepEqual(k("You block Dorin's jab with your shield."), ['shield block', 'You', 'Dorin']);
});

test('look-alikes with a skill word are still not defences', () => {
  for (const l of [
    'Kessa parries your attack and laughs at you in front of everyone.',
    'You dodge the falling rock.',
    'Kessa dodges.',
    'Kessa blocks your path.',
    'Kessa parries your attack',                       // no full stop
  ]) assert.equal(parseDefenceLine(l), null, l);
});

test('every individual defence matches an independent count of the lines in the file', () => {
  const kes = pair('Kessa', 'You');
  assert.equal(kes.byKind.parry, count(/^Kessa parries your [a-z ]+\.$/));            // 15, six of them named skills
  assert.equal(kes.byKind.dodge, count(/^Kessa dodges your [a-z ]+\.$/));              // 3
  assert.equal(kes.byKind['shield block'], count(/^Kessa blocks your [a-z ]+ with a shield\.$/)); // 3
  assert.equal(kes.defended, 15 + 3 + 3);

  const you = pair('You', 'Kessa');
  assert.equal(you.byKind.dodge, count(/^You dodge Kessa's attack\.$/));               // 9
  assert.equal(you.byKind.slip, count(/^You step clear of Kessa's swing\.$/));         // 2
  assert.equal(you.byKind['pit guard'], count(/^You catch Kessa's blow on your forearms\.$/)); // 5
  assert.equal(you.defended, 9 + 2 + 5);
  assert.equal(you.secondArm, 0);
});

test('hits and misses match the file, and weapon procs are not counted against the defender', () => {
  const youHit = count(/^Kessa's (slice|pierce) (wounds|mauls) you[.!]$/);             // 12
  const youMissed = count(/^Kessa's (slice|pierce) misses you\.$/);                   // 3
  assert.equal(pair('You', 'Kessa').hitsTaken, youHit);
  assert.equal(pair('You', 'Kessa').missesAgainst, youMissed);

  // your own strikes only: "Your pierce/jab/uppercut/crosscut/body blow <verb> Kessa."; the proc line is separate
  const kessaHit = count(/^Your [a-z ]+ (grazes|hits|injures|wounds) Kessa\.$/);       // 20
  const kessaMissed = count(/^Your [a-z ]+ misses Kessa\.$/);                         // 2
  assert.equal(pair('Kessa', 'You').hitsTaken, kessaHit);
  assert.equal(pair('Kessa', 'You').missesAgainst, kessaMissed);
});

test('item procs are one clean "Weapon effect" actor, never a sentence fragment, and get no defence row', () => {
  const procs = count(/^A flash of holy power erupts from .* and hits Kessa!$/);
  assert.ok(procs > 20);
  const procEvents = events.filter(e => e.source === WEAPON_EFFECT);
  assert.equal(procEvents.length, procs);
  assert.ok(procEvents.every(e => e.target === 'Kessa'));
  // a proc is a weapon flag worth about 5, not the 10.5 of the "hits" tier
  assert.ok(procEvents.every(e => e.value === WEAPON_EFFECT_DAMAGE));
  assert.equal(parseDmgLine("Your jab hits Kessa.").value, 10.5);
  assert.ok(!events.some(e => /erupts|flash/i.test(e.source)));
  const text = buildFightSummaryLines(events).map(stripAnsi).join('\n');
  assert.deepEqual([...text.matchAll(/^\s+(\S+ vs [^:]+): \d+\/\d+ defended/gm)].map(m => m[1]).sort(), ['Kessa vs You', 'You vs Kessa']);
  assert.match(text, new RegExp(`${WEAPON_EFFECT}: \\d+ dmg  ·  ${procs} hits`));
  assert.doesNotMatch(text, /erupts/);
});

test('the fight summary prints both rows', () => {
  const text = buildFightSummaryLines(events).map(stripAnsi).join('\n');
  assert.match(text, /Kessa vs You: 21\/\d+ defended[^\n]*dodge 3 [^\n]*parry 15 [^\n]*shield block 3 /);
  assert.match(text, /You vs Kessa: 16\/\d+ defended[^\n]*dodge 9 [^\n]*slip 2 [^\n]*pit guard 5 /);
});
