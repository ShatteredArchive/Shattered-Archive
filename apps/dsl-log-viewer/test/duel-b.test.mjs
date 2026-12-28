// A plain-text duel, You vs Ilvane, with invented names (test/fixtures/duel-b-plain.txt: 159 lines with prompts and
// typed commands). Pinned here because it has
//  - a trailing "  V" marker on 43 damage lines ("Your pierce hits Ilvane.  V") that used to split the target into
//    "Ilvane" and "Ilvane.  V" (so Ilvane's hits vanished from the row and it read as 100% defended),
//  - "You get hit by Ilvane's concealed dagger!", which was credited to You as damage dealt,
//  - shield blocks, the second pit-guard forearm, and slip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  parseDmgLine, parseDefenceEvent, dmgSource, dmgTarget, stripAnsi,
  computeDefenceStats, buildFightSummaryLines,
} from '../../../services/combat-text/src/damageParser.ts';

const lines = fs.readFileSync(new URL('./fixtures/duel-b-plain.txt', import.meta.url), 'utf8').split(/\r?\n/);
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

test('the "  V" marker is not part of any name: only You and Ilvane exist', () => {
  assert.equal(count(/[.!] {2}V$/), 43);
  const names = new Set(events.flatMap(e => [e.source, e.target]).map(n => n.toLowerCase()));
  assert.deepEqual([...names].sort(), ['ilvane', 'you']);
});

test('every individual defence matches an independent count of the lines in the file', () => {
  const ilvane = pair('Ilvane', 'You');
  assert.equal(ilvane.byKind.dodge, count(/^Ilvane dodges your [a-z ]+\.$/));                            // 7
  assert.equal(ilvane.byKind.parry, count(/^Ilvane parries your [a-z ]+\.$/));                           // 9
  assert.equal(ilvane.byKind['shield block'], count(/^Ilvane blocks your [a-z ]+ with a shield\.$/));    // 11
  assert.equal(ilvane.defended, 7 + 9 + 11);

  const you = pair('You', 'Ilvane');
  assert.equal(you.byKind.dodge, count(/^You dodge Ilvane's [a-z ]+\.$/));                               // 12
  assert.equal(you.byKind.slip, count(/^You step clear of Ilvane's swing\.$/));                          // 3
  const first = count(/^You catch Ilvane's blow on your forearms\.$/);                                    // 5
  const second = count(/^You turn aside another blow from Ilvane with your other forearm\.$/);           // 2
  assert.equal(you.byKind['pit guard'], first + second);
  assert.equal(you.secondArm, second);
  assert.equal(you.defended, 12 + 3 + first + second);
});

test('hits and misses on each side match the file, with the "  V" lines and the concealed dagger counted', () => {
  const HIT = '(?:grazes|hits|injures|wounds|mauls|decimates|devastates)';
  const youHit = count(new RegExp(`^Your [a-z -]+ ${HIT} Ilvane[.!](?:  V)?$`));                          // 31
  assert.equal(pair('Ilvane', 'You').hitsTaken, youHit);
  assert.equal(pair('Ilvane', 'You').missesAgainst, count(/^Your [a-z -]+ misses Ilvane\.$/));          // 3

  const ilvaneHit = count(/^Ilvane's [a-z ]+ (?:wounds|mauls|decimates|MANGLES) you[.!](?: {2}V)?$/);     // 21
  const dagger = count(/^You get hit by Ilvane's concealed dagger!$/);
  assert.equal(dagger, 1);
  assert.equal(pair('You', 'Ilvane').hitsTaken, ilvaneHit + dagger);
  assert.equal(pair('You', 'Ilvane').missesAgainst, count(/^Ilvane's [a-z ]+ misses you\.$/));          // 3
});

test('the concealed dagger is damage Ilvane dealt to you, not damage you dealt', () => {
  const l = "You get hit by Ilvane's concealed dagger!";
  const dmg = parseDmgLine(l);
  assert.ok(dmg);
  assert.equal(dmgSource(l, dmg.plainIndex), 'Ilvane');
  assert.equal(dmgTarget(l.slice(dmg.plainIndex + dmg.key.length)), 'you');
});

test('the marker is stripped from defence lines too', () => {
  const d = parseDefenceEvent('Ilvane parries your attack.  V');
  assert.deepEqual([d?.target, d?.source, d?.defence?.kind], ['Ilvane', 'You', 'parry']);
});

test('the fight summary has exactly two rows and the right rates', () => {
  const text = buildFightSummaryLines(events).map(stripAnsi).join('\n');
  assert.deepEqual([...text.matchAll(/^\s+(\S+ vs [^:]+): \d+\/\d+ defended/gm)].map(m => m[1]).sort(), ['Ilvane vs You', 'You vs Ilvane']);
  assert.match(text, /Ilvane vs You: 27\/58 defended \(46\.6%\)\s+31 hit · 3 missed\s+dodge 7 [^\n]*parry 9 [^\n]*shield block 11 /);
  assert.match(text, /You vs Ilvane: 22\/44 defended \(50\.0%\)\s+22 hit · 3 missed\s+dodge 12 [^\n]*slip 3 [^\n]*pit guard 7 [^\n]*\(2 2nd arm\)/);
});
