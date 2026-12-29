import { checkRemoval, entryKey, survivingAuthors } from './authors.js';
import { ApiError } from './errors.js';
import { edited, sampleMap } from './testing/map-fixture.js';

const refusal = (fn: () => void): ApiError => {
  try {
    fn();
  } catch (e) {
    return e as ApiError;
  }
  throw new Error('not refused');
};

describe('authors of shared map entries', () => {
  it('keeps only the authors of entries the map has', () => {
    expect(survivingAuthors({ 'room:r-gate': 'a', 'room:gone': 'b', 'area:a-harbor': 'c' }, sampleMap())).toEqual({ 'room:r-gate': 'a', 'area:a-harbor': 'c' });
  });

  it('allows a removal only of the account’s own entries', () => {
    const after = edited((m) => void m.continents[0].areas.pop());
    const removed = [{ kind: 'area' as const, id: 'a-harbor' }, { kind: 'room' as const, id: 'r-quay' }];
    const authors = Object.fromEntries(removed.map((ref) => [entryKey(ref), 'me']));
    expect(() => checkRemoval(removed, after, authors, 'me')).not.toThrow();
    expect(refusal(() => checkRemoval(removed, after, { [entryKey(removed[0])]: 'me' }, 'me')).status).toBe(403);
    expect(refusal(() => checkRemoval(removed, after, authors, 'someone')).status).toBe(403);
  });

  it('refuses a removed room that a staying exit or portal leads from or to', () => {
    const removed = [{ kind: 'room' as const, id: 'r-barn' }];
    const after = edited((m) => {
      m.typedLinks = [
        { id: 't1', from: 'r-gate', command: 'enter pool', to: 'r-barn', state: 'confirmed', confidence: 1, offPage: false, traversals: 0 },
        { id: 't2', from: 'r-gate', command: 'enter fog', to: null, state: 'unknown-target', confidence: 0, offPage: false, traversals: 0 },
      ];
    });
    const error = refusal(() => checkRemoval(removed, after, { 'room:r-barn': 'me' }, 'me'));
    expect(error.status).toBe(422);
    expect(JSON.stringify(error)).toContain('t1');
    expect(JSON.stringify(error)).not.toContain('t2');
  });
});
