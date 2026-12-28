// What the site has seen of gates, worded only as strongly as the counts allow.
import { GATE_PLAIN_AT, gateHint } from './gateHints';

const rules = (successes: number, attempts: number, castSectors: Record<string, number> = {}) => ({ attempts, successes, castSectors });

describe('gateHint', () => {
  it('says nothing when the site says nothing, or when no cast worked', () => {
    expect(gateHint(undefined)).toBeNull();
    expect(gateHint(rules(0, 4, { ocean: 4 }))).toBeNull();
  });

  it('tells one or two casts that worked as things that happened, not as a rule', () => {
    expect(gateHint(rules(1, 1, { ocean: 1 }))).toBe('a gate has worked here once, cast from the ocean');
    expect(gateHint(rules(2, 3, { ocean: 2 }))).toBe('a gate has worked here 2 times, cast from the ocean');
  });

  it('tells it as how it goes only from the named count of successes on, with the counts', () => {
    expect(GATE_PLAIN_AT).toBe(3);
    expect(gateHint(rules(GATE_PLAIN_AT - 1, 9, { ocean: 2 }))).toContain('has worked');
    expect(gateHint(rules(GATE_PLAIN_AT, 4, { ocean: 3 }))).toBe('a gate works here from the ocean (3 of 4 casts worked)');
  });

  it('names the rooms casts were made from, most used first, at most three, as a player says them', () => {
    expect(gateHint(rules(1, 1, { swim: 1 }))).toBe('a gate has worked here once, cast from water');
    expect(gateHint(rules(1, 1, { air: 1 }))).toBe('a gate has worked here once, cast from the air');
    expect(gateHint(rules(1, 1, { inside: 1 }))).toBe('a gate has worked here once, cast from an inside room');
    expect(gateHint(rules(4, 4, { city: 1, ocean: 2, forest: 1, field: 1 }))).toBe(
      'a gate works here from the ocean, a city room and a field room (4 of 4 casts worked)',
    );
  });

  it('leaves out the room when the site did not count one', () => {
    expect(gateHint(rules(1, 2))).toBe('a gate has worked here once');
    expect(gateHint(rules(3, 3))).toBe('a gate works here (3 of 3 casts worked)');
  });
});
