// Adding reviewed exits by a typed command (`enter tempest`) to a map: what is written, and every reason nothing is.
import { validateMapFile } from '../validate.js';
import { LIMITS, type MapFile, type Room } from '../schema.js';
import { SINGLE_TRAVERSAL_CONFIDENCE } from '../identity.js';
import { area, room, subzone } from '../testing/fixtures.js';
import { addTypedLinks, TYPED_LINK_MIN_DAYS, TYPED_LINK_MIN_SIGHTINGS, type TypedLinkEntry } from './addTypedLinks.js';

/** Two areas: the foot of a mountain with a path room, and the mountain's inside with an entry and a merged-away copy. */
function map(extra: Partial<MapFile> = {}): MapFile {
  const merged: Room = { ...room('copy', 'Within'), aliasOf: 'in' };
  return {
    version: 1,
    continents: [
      {
        id: 'c',
        name: 'C',
        areas: [
          area('foot', [subzone('fs', [room('path', 'The Path'), room('base', 'The Base')])], {
            x: 0,
            y: 0,
            w: 4,
            h: 4,
          }),
          area('inside', [subzone('is', [room('in', 'Within'), room('deep', 'Deeper'), merged])], {
            x: 6,
            y: 0,
            w: 4,
            h: 4,
          }),
        ],
      },
    ],
    links: [],
    ...extra,
  };
}

const entry = (extra: Partial<TypedLinkEntry> = {}): TypedLinkEntry => ({
  from: 'path',
  command: 'enter crack',
  to: 'in',
  count: 7,
  days: 5,
  firstDay: '2026-08-04',
  ...extra,
});

const added = (entries: TypedLinkEntry[], base: MapFile = map(), prefix = 'tp') => {
  const result = addTypedLinks(base, entries, prefix);
  if (!result.ok) throw new Error(result.reason);
  return result;
};

const reason = (entries: TypedLinkEntry[], base: MapFile = map()): string => {
  const result = addTypedLinks(base, entries, 'tp');
  if (result.ok) throw new Error('expected a refusal');
  return result.reason;
};

describe('adding a typed exit', () => {
  it('writes one candidate link carrying the counts as traversals and the first day as its source', () => {
    const { map: out, report } = added([entry()]);
    expect(out.typedLinks).toEqual([
      {
        id: 'tp-t1',
        from: 'path',
        command: 'enter crack',
        to: 'in',
        state: 'candidate',
        confidence: SINGLE_TRAVERSAL_CONFIDENCE,
        offPage: true,
        traversals: 7,
        sources: [{ kind: 'walked', date: '2026-08-04' }],
      },
    ]);
    expect(report.added).toEqual([
      { id: 'tp-t1', from: 'path', command: 'enter crack', to: 'in', offPage: true, traversals: 7 },
    ]);
  });

  it('marks a link between rooms of one area as on the page', () => {
    const { map: out } = added([entry({ from: 'in', to: 'deep', command: 'climb down' })]);
    expect(out.typedLinks?.[0].offPage).toBe(false);
  });

  it('numbers the links in order, skips an id already taken, and keeps the ones the map had', () => {
    const base = map({
      links: [
        {
          id: 'tp-t2',
          from: 'path',
          dir: 'N',
          to: 'base',
          state: 'confirmed',
          confidence: 1,
          offPage: false,
          traversals: 1,
        } as MapFile['links'][number],
      ],
      typedLinks: [
        {
          id: 'tp-t1',
          from: 'base',
          command: 'knock',
          to: 'path',
          state: 'candidate',
          confidence: SINGLE_TRAVERSAL_CONFIDENCE,
          offPage: false,
          traversals: 4,
        },
      ],
    });
    const { map: out } = added([entry(), entry({ from: 'in', to: 'path', command: 'leave crack' })], base);
    expect(out.typedLinks?.map((t) => t.id)).toEqual(['tp-t1', 'tp-t3', 'tp-t4']);
  });

  it('does not change the map it was given, and gives a map that validates', () => {
    const base = map();
    const before = JSON.stringify(base);
    const { map: out } = added([entry()], base);
    expect(JSON.stringify(base)).toBe(before);
    expect(validateMapFile(out).ok).toBe(true);
  });

  it('accepts the counts exactly at the thresholds', () => {
    const { map: out } = added([entry({ count: TYPED_LINK_MIN_SIGHTINGS, days: TYPED_LINK_MIN_DAYS })]);
    expect(out.typedLinks).toHaveLength(1);
  });
});

describe('what is refused, with nothing added', () => {
  it('a room that is not on the map, either end', () => {
    expect(reason([entry({ from: 'nowhere' })])).toBe('entry 1: the room "nowhere" is not on the map');
    expect(reason([entry(), entry({ command: 'enter hole', to: 'ghost' })])).toBe(
      'entry 2: the room "ghost" is not on the map',
    );
  });

  it('a room that was merged into another', () => {
    expect(reason([entry({ to: 'copy' })])).toBe('entry 1: the room "copy" is not on the map');
  });

  it('a command that is not one a player types, or is too long', () => {
    expect(reason([entry({ command: 'Enter Crack' })])).toContain('is not a command a player types');
    expect(reason([entry({ command: 'enter ' + 'x'.repeat(LIMITS.command) })])).toContain(
      'is not a command a player types',
    );
  });

  it('counts under the threshold, or counts that are not whole numbers', () => {
    expect(reason([entry({ count: TYPED_LINK_MIN_SIGHTINGS - 1 })])).toBe(
      `entry 1: "enter crack" was seen 2 time(s) on 5 day(s); at least ${TYPED_LINK_MIN_SIGHTINGS} on ${TYPED_LINK_MIN_DAYS} are needed`,
    );
    expect(reason([entry({ days: 1 })])).toContain('are needed');
    expect(reason([entry({ count: 3.5 })])).toContain('are needed');
    expect(reason([entry({ days: Number.NaN })])).toContain('are needed');
  });

  it('a first day that is not a date', () => {
    expect(reason([entry({ firstDay: 'August 4' })])).toBe('entry 1: "August 4" is not a day');
  });

  it('the same room and command twice, in the list or already on the map', () => {
    expect(reason([entry(), entry({ to: 'deep' })])).toBe(
      'entry 2: the room "path" already has the command "enter crack"',
    );
    const base = map({
      typedLinks: [
        {
          id: 'x-t1',
          from: 'path',
          command: 'enter crack',
          to: 'in',
          state: 'candidate',
          confidence: SINGLE_TRAVERSAL_CONFIDENCE,
          offPage: true,
          traversals: 4,
        },
      ],
    });
    expect(reason([entry()], base)).toContain('already has the command');
  });

  it('a map that would hold more typed links than the limit', () => {
    const many = Array.from({ length: LIMITS.maxTypedLinks }, (_, i) => ({
      id: `x-t${i + 1}`,
      from: 'base',
      command: `knock ${i}`,
      to: 'path',
      state: 'candidate' as const,
      confidence: SINGLE_TRAVERSAL_CONFIDENCE,
      offPage: false,
      traversals: 4,
    }));
    expect(reason([entry()], map({ typedLinks: many }))).toBe(
      `the map would have more than ${LIMITS.maxTypedLinks} typed links`,
    );
  });
});
