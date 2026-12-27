import path from 'node:path';

import { isWorldId, WORLDS, WORLD_IDS, worldDir } from './worlds.js';

describe('worlds', () => {
  it('lists exactly the two worlds, each with a name and a source kind', () => {
    expect(WORLD_IDS).toEqual(['dsl', 'sandbox']);
    expect(WORLDS).toEqual([
      { id: 'dsl', name: 'The DSL', sourceKind: 'published-folder' },
      { id: 'sandbox', name: 'The Simulacrum', sourceKind: 'builder-areas' },
    ]);
  });

  it('accepts the two ids and nothing else (GATE-04: a closed list, exact equality)', () => {
    expect(isWorldId('dsl')).toBe(true);
    expect(isWorldId('sandbox')).toBe(true);
    const hostile = ['', 'DSL', 'Sandbox', ' dsl', 'dsl ', 'dsl\n', '..', '../dsl', 'dsl/..', 'dsl/', '/dsl', 'dsl%2f..', '%2e%2e', 'dsl\\..', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'x'.repeat(5000), 'dsl\u0000'];
    for (const id of hostile) expect(isWorldId(id)).toBe(false);
    for (const value of [undefined, null, 1, {}, [], ['dsl'], true]) expect(isWorldId(value)).toBe(false);
  });

  it('puts each world in its own folder under worlds/', () => {
    expect(worldDir('/data', 'dsl')).toBe(path.join('/data', 'worlds', 'dsl'));
    expect(worldDir('/data', 'sandbox')).toBe(path.join('/data', 'worlds', 'sandbox'));
  });
});
