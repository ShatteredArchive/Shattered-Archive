// Lines that contain a damage word but are not combat. The parser finds damage by keyword, so each of these
// used to be tallied (the wimpy line as a 10.5 "hit"). Real lines from the owner's Kessa/Ilvane duel logs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDmgLine, parseDefenceEvent } from '../../../services/combat-text/src/damageParser.ts';

test('wimpy and other "hit points" lines are not damage', () => {
  for (const l of ['Wimpy set to 50 hit points.', 'Wimpy set to 100 hit points.', 'You have 1200 hit points.', 'wimpy 50'])
    assert.equal(parseDmgLine(l), null, l);
});

test('speech and typed speech commands are not damage', () => {
  for (const l of [
    "Kessa says 'hit me'",
    "Kessa says in a deep voice 'upper cut? you will miss'",
    "You say 'I can't hit anything'",
    "You say (to Kessa) 'hit it'",
    "Nash clans 'In a duel, Squire? that wound'",
    "(Imm) Apotheosis tells you 'You got this, hit hard.'",
    "Brann yells 'Help! I am being attacked by a hit squad!'",
    'say I can\'t use any to truly stun you a bit, a miss is a miss.',
    'clan Indeed, that hit.',
    'tell Bob hit me',
  ]) assert.equal(parseDmgLine(l), null, l);
});

test('dark-heal wording ("wounds knit") is healing, not damage', () => {
  // From the 2026-12-09 Eryn vs Jorren arena fight: tallied as 18.5 per cast by a fake attacker.
  for (const l of [
    'Shadow coils around Eryn, seeping inward as their wounds knit beneath its embrace.',
    '[ The Center of the Coliseum ] Shadow coils around Eryn, seeping inward as their wounds knit beneath its embrace.',
  ]) assert.equal(parseDmgLine(l), null, l);
  // a real "wounds" hit must still count
  assert.equal(parseDmgLine("Jorren's divine power wounds you.")?.key, 'wounds');
});

test('real combat lines are still damage', () => {
  const k = (l) => parseDmgLine(l)?.key;
  assert.equal(k("Kessa's slice mauls you."), 'mauls');
  assert.equal(k('Your jab hits Kessa.'), 'hits');
  assert.equal(k('Your kicked dirt misses Kessa.'), 'misses');
  assert.equal(k("You get hit by Ilvane's concealed dagger!"), 'hit');
  assert.equal(k('A flash of holy power erupts from a pair of bull elephant leather pit wraps and hits Kessa!'), 'hits');
  assert.equal(k('Your pierce hits Ilvane.  V'), 'hits');
  assert.equal(k("Brann's shocking bite mauls you."), 'mauls');
  assert.equal(k('Your body blow lowers Kessa\'s guard for your next punch.'), undefined);
});

test('none of those lines is a defence either', () => {
  for (const l of ['Wimpy set to 50 hit points.', "Kessa says 'parries your attack.'"]) assert.equal(parseDefenceEvent(l), null, l);
});
