// One arena fight (Eryn vs Jorren and a felbeast, invented) seen from two sides: the fighter's own pov log
// (test/fixtures/arena-fight-pov.txt) and the log of a spectator (test/fixtures/arena-fight-arena-view.txt). The game
// hides defences from the spectator, and names anything the fighter could not see (the fighter is blinded by kicked
// dirt halfway through) "Someone", so the per-actor rows differ. The fight itself is the same, so the totals, and
// every figure that does not depend on a name, must agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseDmgLine, parseDefenceEvent, dmgSource, dmgTarget, stripAnsi, eventsToActorMap } from '../../../services/combat-text/src/damageParser.ts';

function tally(file) {
  const lines = fs.readFileSync(new URL(`./fixtures/${file}`, import.meta.url), 'utf8').split(/\r?\n/);
  const events = [];
  for (const text of lines) {
    const dmg = parseDmgLine(text);
    const def = dmg ? null : parseDefenceEvent(text);
    if (def) { events.push(def); continue; }
    if (!dmg) continue;
    const plain = stripAnsi(text);
    events.push({
      source: dmgSource(plain, dmg.plainIndex),
      target: dmgTarget(plain.slice(dmg.plainIndex + dmg.key.length)),
      key: dmg.key,
      value: dmg.value,
    });
  }
  const map = eventsToActorMap(events);
  const sum = (f) => [...map.values()].reduce((s, a) => s + f(a), 0);
  return { map, damage: sum((a) => a.damage), hits: sum((a) => a.hits), misses: sum((a) => a.misses) };
}

const pov = tally('arena-fight-pov.txt');
const arena = tally('arena-fight-arena-view.txt');

test('both views total the same fight', () => {
  // 61 damage lines that land and 3 misses, worth 1134.5 by the tier table (hits 10.5, wounds 18.5, mauls 22.5,
  // injures 14.5, decimates 26.5, DEVASTATES 68), counted line by line when the fixture was written. The dark-heal
  // line ("wounds knit") is in both files and must add nothing.
  assert.deepEqual([pov.damage, pov.hits, pov.misses], [1134.5, 61, 3]);
  assert.deepEqual([arena.damage, arena.hits, arena.misses], [1134.5, 61, 3]);
});

test('the dark heal is not an actor in either view', () => {
  for (const v of [pov, arena]) assert.deepEqual([...v.map.keys()].filter((k) => /^Shadow coils/.test(k)), []);
});

test('the fighter\'s own damage is identical in both views', () => {
  const you = pov.map.get('You');
  const eryn = arena.map.get('Eryn');
  assert.deepEqual([you.damage, you.hits, you.misses], [362, 28, 2]);
  assert.deepEqual([eryn.damage, eryn.hits, eryn.misses], [362, 28, 2]);
});

test('"Someone" in the pov view is exactly what the arena view attributes to Jorren and the felbeast', () => {
  // In the pov view the blinded fighter sees "Someone". Folding the unseen rows back into the named ones must
  // reproduce the arena view.
  const jorrenOnFighter = pov.map.get('Someone').targets.get('you').damage + pov.map.get('Jorren').targets.get('you').damage;
  assert.equal(jorrenOnFighter, arena.map.get('Jorren').targets.get('Eryn').damage);
  assert.equal(jorrenOnFighter, 561);

  // Jorren <-> felbeast damage: the unseen Jorren is "Someone" as attacker and "someone" as the felbeast's target.
  const povPair = pov.map.get('Someone').targets.get('menacing felbeast').damage
    + pov.map.get('a menacing felbeast').targets.get('someone').damage;
  const arenaPair = arena.map.get('Jorren').targets.get('menacing felbeast').damage
    + arena.map.get('a menacing felbeast').targets.get('Jorren').damage;
  assert.equal(povPair, arenaPair);
  assert.equal(povPair, 100.5);
});
