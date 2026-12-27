// A plain-text duel, You vs Brann, with invented names (test/fixtures/duel-a-plain.txt: 206 lines of one fighter's
// hammer phase, the "stops using" line, then a fist phase), run through the same per-line steps the viewers use, then
// compared with counts taken straight from the file by independent regexes. The numbers in the comments are those counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  parseDmgLine, parseDefenceEvent, dmgSource, dmgTarget, stripAnsi,
  computeDefenceStats, buildFightSummaryLines,
} from '../../../services/combat-text/src/damageParser.ts';

const lines = fs.readFileSync(new URL('./fixtures/duel-a-plain.txt', import.meta.url), 'utf8').split(/\r?\n/);
const count = (re) => lines.filter(l => re.test(l)).length;

function eventsOf(ls) {
  const events = [];
  for (const l of ls) {
    const dmg = parseDmgLine(l);
    if (dmg) {
      const plain = stripAnsi(l);
      events.push({ source: dmgSource(plain, dmg.plainIndex), target: dmgTarget(plain.slice(dmg.plainIndex + dmg.key.length)), key: dmg.key, value: dmg.value });
    } else {
      const d = parseDefenceEvent(l);
      if (d) events.push(d);
    }
  }
  return events;
}

const events = eventsOf(lines);
const rows = computeDefenceStats(events);
const pair = (defender, attacker) => rows.find(r => r.defender === defender && r.attacker === attacker);

test('every individual defence matches an independent count of the lines in the file', () => {
  const brann = pair('Brann', 'You');
  assert.equal(brann.byKind.parry, count(/^Brann parries your attack\.$/));                       // 17
  assert.equal(brann.byKind.dodge, count(/^Brann dodges your attack\.$/));                        // 7
  // "senses your attack coming" (11) plus the one bystander "senses they're about to be hit" line,
  // which names no attacker and goes to Brann's only attacker, You.
  assert.equal(brann.byKind['danger sense'],
    count(/^Brann senses your attack coming and avoids its blow\.$/) + count(/^Brann senses they're about to be hit and deflects the blow\.$/));
  assert.equal(brann.inferred, 1);
  assert.equal(brann.defended, 17 + 7 + 12);

  const you = pair('You', 'Brann');
  assert.equal(you.byKind.dodge, count(/^You dodge Brann's attack\.$/));                          // 7
  assert.equal(you.byKind.slip, count(/^You step clear of Brann's swing\.$/));                    // 4
  assert.equal(you.defended, 11);
});

test('hits and misses on each side match the file, and the bystander line is not a hit', () => {
  const youHit = count(/^Brann's (punch|divine power|shocking bite|roundhouse) (wounds|mauls|decimates|hits) you[.!]$/);
  const youMissed = count(/^Brann's .* misses you\.$/);
  const you = pair('You', 'Brann');
  assert.equal(you.hitsTaken, youHit);        // 40
  assert.equal(you.missesAgainst, youMissed); // 3
  const brannHit = count(/^Your (pierce|jab|uppercut) (grazes|injures|wounds)/);
  const brannMissed = count(/^Your .* misses Brann\.$/);
  const brann = pair('Brann', 'You');
  assert.equal(brann.hitsTaken, brannHit);        // 39
  assert.equal(brann.missesAgainst, brannMissed); // 3
});

test('lines that carry a damage word without being damage are not tallied', () => {
  // condition wording, a death line, "hits the ground", and a word that merely contains "hit"
  const notDamage = [
    'Brann has a few scratches.', 'Brann has quite a few wounds.', 'Brann is DEAD!!',
    'Brann hits the ground.', 'Brann is wearing a white cloak.',
  ];
  for (const l of notDamage) {
    assert.ok(lines.includes(l), `fixture holds: ${l}`);
    assert.equal(parseDmgLine(l), null, l);
  }
  // none of them shows up as an actor or a target either ("?" is the bystander line that names no attacker)
  const names = new Set(events.flatMap(e => [e.source, e.target]));
  assert.deepEqual([...names].sort(), ['?', 'Brann', 'You', 'you']);
});

test('only the two real combatant pairs are reported, nothing for the "Brann\'s divine power" style sources', () => {
  assert.deepEqual(rows.map(r => `${r.defender} vs ${r.attacker}`).sort(), ['Brann vs You', 'You vs Brann']);
});

test('the fight summary prints both rows with rates', () => {
  const text = buildFightSummaryLines(events).map(stripAnsi).join('\n');
  assert.match(text, /You vs Brann: 11\/51 defended \(21\.6%\)\s+40 hit · 3 missed\s+dodge 7 \(13\.7%\) · slip 4 \(7\.8%\)/);
  assert.match(text, /Brann vs You: 36\/75 defended \(48\.0%\)\s+39 hit · 3 missed\s+dodge 7 \(9\.3%\) · parry 17 \(22\.7%\) · danger sense 12 \(16\.0%\)/);
  assert.match(text, /All defenders: 47\/126 defended \(37\.3%\)/);
});

test('fist phase only (after the weapon comes off): the like-for-like punch exchange', () => {
  const start = lines.findIndex(l => l === 'Brann stops using hammer of justice.');
  assert.ok(start > 0);
  const phase = computeDefenceStats(eventsOf(lines.slice(start + 1)));
  const you = phase.find(r => r.defender === 'You' && r.attacker === 'Brann');
  const brann = phase.find(r => r.defender === 'Brann' && r.attacker === 'You');
  assert.deepEqual([you.defended, you.hitsTaken], [5, 26]);      // 3 dodges + 2 slips vs 26 punches
  assert.deepEqual([brann.defended, brann.hitsTaken], [18, 24]);
});
