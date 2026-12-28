import { WORLDS_LISTED } from '../../testing/serviceFakes';
import type { WorldInfo } from './serviceClient';
import { LAST_WORLD_KEY, hasMap, pickWorld, readLastWorld, writeLastWorld } from './worldChoice';

/** Which world the page opens first, and the one thing this browser remembers about worlds. */

const [dsl, sandbox] = WORLDS_LISTED();
const filled = (world: WorldInfo): WorldInfo => ({ ...world, empty: false, revision: 2, counts: { areas: 1, rooms: 1 } });
const empty = (world: WorldInfo): WorldInfo => ({ ...world, empty: true, revision: 0, counts: { areas: 0, rooms: 0 } });
const unreadable = (world: WorldInfo): WorldInfo => ({ ...world, empty: false, unreadable: true, revision: null });

beforeEach(() => localStorage.clear());

describe('the last world used', () => {
  it('is remembered under one key and read back', () => {
    expect(readLastWorld(localStorage)).toBeNull();
    writeLastWorld('sandbox', localStorage);
    expect(localStorage.getItem(LAST_WORLD_KEY)).toBe('sandbox');
    expect(readLastWorld(localStorage)).toBe('sandbox');
  });

  it.each(['', 'DSL', '../dsl', 'dsl ', 'constructor', '{"id":"dsl"}'])('is none when the stored value is not one of the worlds (%j)', (value) => {
    localStorage.setItem(LAST_WORLD_KEY, value);
    expect(readLastWorld(localStorage)).toBeNull();
  });

  it('is none when the browser will not answer, and writing never throws when it will not store', () => {
    expect(readLastWorld({ getItem: () => { throw new Error('blocked'); } })).toBeNull();
    expect(() => writeLastWorld('dsl', { setItem: () => { throw new DOMException('full', 'QuotaExceededError'); } })).not.toThrow();
  });

  it('uses the browser’s own storage when none is given', () => {
    writeLastWorld('dsl');
    expect(readLastWorld()).toBe('dsl');
  });
});

describe('which world has a map to open', () => {
  it('is one with a stored copy that can be read', () => {
    expect(hasMap(filled(dsl))).toBe(true);
    expect(hasMap(empty(dsl))).toBe(false);
    expect(hasMap(unreadable(dsl))).toBe(false);
  });
});

describe('the world to open without being asked', () => {
  it('is the last one used when it still has a map', () => {
    expect(pickWorld([filled(dsl), filled(sandbox)], 'sandbox')).toBe('sandbox');
    expect(pickWorld([filled(dsl), filled(sandbox)], 'dsl')).toBe('dsl');
  });

  it('is the first one with a map when there is no last one, or the last one is empty or cannot be read', () => {
    expect(pickWorld([filled(dsl), filled(sandbox)], null)).toBe('dsl');
    expect(pickWorld([filled(dsl), empty(sandbox)], 'sandbox')).toBe('dsl');
    expect(pickWorld([filled(dsl), unreadable(sandbox)], 'sandbox')).toBe('dsl');
    expect(pickWorld([empty(dsl), filled(sandbox)], null)).toBe('sandbox');
    expect(pickWorld([unreadable(dsl), filled(sandbox)], 'dsl')).toBe('sandbox');
  });

  it('ignores a last world the server no longer lists', () => {
    expect(pickWorld([filled(sandbox)], 'dsl')).toBe('sandbox');
  });

  it('is none when every world is empty or cannot be read, or there are no worlds', () => {
    expect(pickWorld([empty(dsl), empty(sandbox)], 'dsl')).toBeNull();
    expect(pickWorld([unreadable(dsl), empty(sandbox)], null)).toBeNull();
    expect(pickWorld([], 'dsl')).toBeNull();
  });
});
