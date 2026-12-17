import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TRAIL_LENGTHS, measure, parseArgs, table } from './measure-sameness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist', 'index.js');
const built = fs.existsSync(dist);

test('parseArgs needs the map, and whole numbers for the walks and the seed', () => {
  assert.deepEqual(parseArgs(['--', '--map', 'm']), { map: 'm', walks: 200, seed: 1 });
  assert.deepEqual(parseArgs(['--map', 'm', '--walks', '5', '--seed', '7', '--areas', 'a,b,']), {
    map: 'm',
    walks: 5,
    seed: 7,
    areas: ['a', 'b'],
  });
  assert.throws(() => parseArgs([]), /--map .* is required/);
  assert.throws(() => parseArgs(['--map']), /--map needs a value/);
  assert.throws(() => parseArgs(['--map', 'm', '--walks', '0']), /--walks needs a whole number/);
  assert.throws(() => parseArgs(['--map', 'm', '--seed', 'x']), /--seed needs a whole number/);
  assert.throws(() => parseArgs(['--out', 'x']), /unknown argument/);
});

/** Two identical rooms, one unique one, a ring of three alike, and a corridor of two alike before a unique end. */
function fixture() {
  const links = [];
  const room = (id, title, exits = {}, description) => {
    const own = {};
    for (const [direction, to] of Object.entries(exits)) {
      own[direction] = `${id}-${direction}`;
      links.push({ id: own[direction], from: id, direction, to, kind: 'walk', state: 'confirmed', sources: [] });
    }
    return { id, title, exits: own, sources: [], ...(description ? { description } : {}) };
  };
  const rooms = [
    room('t1', 'Twin'),
    room('t2', 'Twin'),
    room('u', 'Alone', {}, 'A bench.'),
    room('r1', 'Ring', { N: 'r2' }),
    room('r2', 'Ring', { N: 'r3' }),
    room('r3', 'Ring', { N: 'r1' }),
    room('c1', 'Hall', { E: 'c2' }),
    room('c2', 'Hall', { E: 'c3' }),
    room('c3', 'End'),
  ];
  const subzone = { id: 's1', name: 'Main', kind: 'consistent', rooms };
  const area = { id: 'a1', name: 'A', placement: null, subzones: [subzone] };
  return { version: 1, continents: [{ id: 'world', name: 'World', areas: [area] }], links };
}

test(
  'measure counts the look-alikes of an area and how far back a walk has to be remembered',
  { skip: !built && 'build the package first' },
  async () => {
    const core = await import(pathToFileURL(dist).href);
    const result = measure(fixture(), core, { walks: 9 });
    assert.equal(result.rows.length, 1);
    const [row] = result.rows;
    assert.deepEqual(
      { ...row, pins: undefined },
      { id: 'a1', rooms: 9, noDescription: 8, sameTitleExits: 7, sameLook: 7, sameSurroundings: 5, pins: undefined },
    );
    // only the unique rooms at first; one remembered move pins the second room of the corridor; the ring never
    assert.deepEqual(row.pins, [2, 3, 3, 3, 3, 3, 3, 3]);
    assert.equal(row.pins.length, TRAIL_LENGTHS.length);
    assert.deepEqual(measure(fixture(), core, { walks: 9, areas: ['other'] }).rows, []);

    const text = table(result, new Map([['a1', 'Fixture']]));
    assert.match(text, /^Seed 1, 9 walks per area/);
    assert.match(
      text,
      /\| Fixture \(a1\) \| 9 \| 8 \(88\.9%\) \| 7 \(77\.8%\) \| 7 \(77\.8%\) \| 5 \(55\.6%\) \| 22\.2% \| 33\.3% \|/,
    );
    assert.equal(text.includes('Twin'), false);

    const two = table({ ...result, rows: [row, { ...row, id: 'a2' }] }, new Map());
    assert.match(two, /\| all measured \| 18 \|/);
  },
);
