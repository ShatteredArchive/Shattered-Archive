import type { Direction, LinkState } from '../schema.js';
import {
  DEFAULT_RULES,
  EMPTY_LOCATOR_STATE,
  exitFit,
  locate,
  type LocatorLookups,
  type LocatorMatch,
  type LocatorState,
  type LocatorView,
} from './locator.js';
import { hashText, normalizeDescription } from './fingerprint.js';

type Links = Record<string, Partial<Record<Direction, [string, LinkState?]>>>;

function lookups(links: Links = {}, learned: Record<string, string> = {}): LocatorLookups {
  return {
    link(from, dir) {
      const found = links[from]?.[dir];
      return found ? { to: found[0], state: found[1] ?? 'confirmed' } : undefined;
    },
    learned: (from, dir) => learned[`${from}|${dir}`],
  };
}

const room = (id: string, exits: Direction[] = ['E', 'W'], description?: string): LocatorMatch =>
  description === undefined ? { id, exits } : { id, exits, description };
const corridor = [room('a'), room('b'), room('c')];
/** Same title, but only `b` has the exits the view shows. */
const apart = [room('a', ['E']), room('b'), room('c', ['W'])];

const view = (over: Partial<LocatorView> = {}): LocatorView => ({
  exits: ['E', 'W'],
  move: null,
  changed: true,
  ...over,
});
const state = (candidates: Record<string, number>, trust = 1): LocatorState => ({
  candidates: Object.entries(candidates).map(([id, weight]) => ({ id, weight })),
  trust,
});
const ids = (rooms: { id: string }[]): string[] => rooms.map((r) => r.id);

describe('exitFit', () => {
  it('is full for the same set, partial when one contains the other, low otherwise', () => {
    expect(exitFit(['E', 'W'], ['W', 'E'])).toBe(1);
    expect(exitFit(['E'], ['E', 'W'])).toBe(0.35);
    expect(exitFit(['E', 'W'], ['E'])).toBe(0.35);
    expect(exitFit(['N'], ['E', 'W'])).toBe(0.1);
  });
});

describe('locate: one view alone', () => {
  it('loses the position when no room matches', () => {
    const out = locate(state({ a: 1 }), view({ move: 'E' }), [], lookups());
    expect(out.result).toEqual({ kind: 'none', rooms: [], sure: false, contradicted: false });
    expect(out.state).toEqual(EMPTY_LOCATOR_STATE);
  });

  it('is sure of the only match with the same exits', () => {
    const out = locate(EMPTY_LOCATOR_STATE, view(), [room('a')], lookups());
    expect(out.result).toMatchObject({ kind: 'unique', sure: true, rooms: [{ id: 'a', confidence: 1 }] });
  });

  it('is not sure of the only match whose exits differ', () => {
    const out = locate(EMPTY_LOCATOR_STATE, view({ exits: ['E'] }), [room('a')], lookups());
    expect(out.result.kind).toBe('unique');
    expect(out.result.sure).toBe(false);
    expect(out.result.rooms[0].confidence).toBeCloseTo(0.36);
    expect(out.state.trust).toBe(0.6);
  });

  it('keeps every look-alike apart, with the chance shared equally', () => {
    const out = locate(EMPTY_LOCATOR_STATE, view(), corridor, lookups());
    expect(out.result.kind).toBe('matched');
    expect(ids(out.result.rooms)).toEqual(['a', 'b', 'c']);
    for (const r of out.result.rooms) expect(r.confidence).toBeCloseTo(1 / 3);
    expect(out.result.sure).toBe(false);
  });

  it('keeps only the best exit fit', () => {
    const out = locate(EMPTY_LOCATOR_STATE, view(), [room('a', ['E']), room('b'), room('c')], lookups());
    expect(ids(out.result.rooms)).toEqual(['b', 'c']);
  });

  it('narrows by the whole printed description, ignoring spacing and case', () => {
    const matches = [room('a', ['E', 'W'], 'A wet  wall.\nMoss.'), room('b', ['E', 'W'], 'A dry wall.')];
    const out = locate(EMPTY_LOCATOR_STATE, view({ description: 'a wet wall. moss.' }), matches, lookups());
    expect(ids(out.result.rooms)).toEqual(['a']);
  });

  it('falls back to the first 100 characters of the description', () => {
    const start = 'x'.repeat(100);
    const matches = [room('a', ['E', 'W'], `${start} old ending`), room('b', ['E', 'W'], 'something else')];
    const out = locate(EMPTY_LOCATOR_STATE, view({ description: `${start} new ending` }), matches, lookups());
    expect(ids(out.result.rooms)).toEqual(['a']);
  });

  describe('a description the room has printed before', () => {
    const snow = 'Snow covers the floor.';
    const hash = hashText(normalizeDescription(snow));
    const two = (weight: number) => [
      { ...room('a', ['E', 'W'], 'A wet wall.'), texts: [{ hash, weight }] },
      room('b', ['E', 'W'], 'A dry wall.'),
    ];

    it('counts as a whole match once seen on enough days', () => {
      const out = locate(EMPTY_LOCATOR_STATE, view({ description: snow }), two(DEFAULT_RULES.variantTrust), lookups());
      expect(ids(out.result.rooms)).toEqual(['a']);
    });

    it('counts for nothing when seen on too few days, and every room stays', () => {
      const out = locate(
        EMPTY_LOCATOR_STATE,
        view({ description: snow }),
        two(DEFAULT_RULES.variantTrust - 0.5),
        lookups(),
      );
      expect(ids(out.result.rooms)).toEqual(['a', 'b']);
    });

    it('never counts for a room whose remembered text is another one', () => {
      const other = [{ ...room('a', ['E', 'W'], 'A wet wall.'), texts: [{ hash: hash + 1, weight: 5 }] }, room('b')];
      const out = locate(EMPTY_LOCATOR_STATE, view({ description: snow }), other, lookups());
      expect(ids(out.result.rooms)).toEqual(['a', 'b']);
    });
  });

  it('ignores a description no room carries', () => {
    const out = locate(EMPTY_LOCATOR_STATE, view({ description: 'nobody has this' }), corridor, lookups());
    expect(out.result.rooms).toHaveLength(3);
  });
});

describe('locate: following the player', () => {
  const line: Links = { gate: { E: ['a'] }, a: { E: ['b'] }, b: { E: ['c'] } };

  it('follows the exit taken from the previous room and stays sure', () => {
    const out = locate(state({ a: 1 }), view({ move: 'E' }), apart, lookups(line));
    expect(out.result).toMatchObject({ kind: 'followed', sure: true, rooms: [{ id: 'b', confidence: 1 }] });
  });

  it('is not sure from a link alone once six rooms look the same, and is with five', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => room(id));
    const crowded = locate(state({ a: 1 }), view({ move: 'E' }), six, lookups(line));
    expect(crowded.result).toMatchObject({ kind: 'followed', sure: false });
    expect(crowded.result.rooms).toEqual([{ id: 'b', confidence: 0.8 }]);
    // still not sure one step later, inside the same run of look-alikes
    const next = locate(crowded.state, view({ move: 'E' }), six, lookups(line));
    expect(next.result.rooms).toEqual([{ id: 'c', confidence: 0.8 }]);
    expect(next.result.sure).toBe(false);

    const five = locate(state({ a: 1 }), view({ move: 'E' }), six.slice(0, 5), lookups(line));
    expect(five.result).toMatchObject({ sure: true, rooms: [{ id: 'b', confidence: 1 }] });
  });

  it('is not sure when the move showed the same view as before', () => {
    const out = locate(state({ x: 1 }), view({ move: 'E', changed: false }), apart, lookups({ x: { E: ['b'] } }));
    expect(out.result).toMatchObject({ kind: 'followed', sure: false, rooms: [{ id: 'b', confidence: 0.8 }] });
    const changed = locate(state({ x: 1 }), view({ move: 'E' }), apart, lookups({ x: { E: ['b'] } }));
    expect(changed.result.sure).toBe(true);
  });

  it('is sure again among rooms of one title when the printed description leaves only look-alike-free ones', () => {
    const matches = [room('b', ['E', 'W'], 'Wet.'), room('c', ['E', 'W'], 'Dry.')];
    const out = locate(state({ a: 1 }), view({ move: 'E', description: 'Wet.' }), matches, lookups(line));
    expect(out.result).toMatchObject({ sure: true, rooms: [{ id: 'b', confidence: 1 }] });
  });

  it('wins trust back one step at a time', () => {
    const first = locate(state({ a: 1 }, 0.6), view({ move: 'E' }), apart, lookups(line));
    expect(first.result.sure).toBe(false);
    expect(first.state.trust).toBeCloseTo(0.8);
    const second = locate(first.state, view({ move: 'E' }), [room('c'), room('a', ['E'])], lookups(line));
    expect(second.state.trust).toBe(1);
    expect(second.result.sure).toBe(true);
  });

  it('weighs a once-walked link below a confirmed one', () => {
    const links: Links = { a: { N: ['b', 'confirmed'] }, c: { N: ['a', 'candidate'] } };
    const out = locate(state({ a: 0.5, c: 0.5 }), view({ move: 'N' }), corridor, lookups(links));
    expect(out.result.rooms[0]).toMatchObject({ id: 'b' });
    expect(out.result.rooms[0].confidence).toBeCloseTo(1 / 1.9);
    expect(out.result.rooms[1].confidence).toBeCloseTo(0.9 / 1.9);
  });

  it('takes the player’s own walked link over the map’s', () => {
    const out = locate(state({ a: 1 }), view({ move: 'E' }), corridor, lookups(line, { 'a|E': 'c' }));
    expect(ids(out.result.rooms)).toEqual(['c']);
  });

  it('trusts a link in conflict less', () => {
    const out = locate(state({ a: 1 }), view({ move: 'E' }), apart, lookups({ a: { E: ['b', 'conflict'] } }));
    expect(out.state.trust).toBeCloseTo(0.7);
    expect(out.result.sure).toBe(false);
  });

  it('ignores a link that says nothing about where it goes', () => {
    const out = locate(state({ a: 1 }), view({ move: 'E' }), corridor, lookups({ a: { E: ['b', 'unknown-target'] } }));
    expect(out.result.kind).toBe('matched');
    expect(out.result.contradicted).toBe(true);
  });

  it('weighs a destination whose exits only partly fit below one that fits', () => {
    const matches = [room('b'), room('c', ['E'])];
    const links: Links = { a: { E: ['b'] }, d: { E: ['c'] } };
    const out = locate(state({ a: 0.5, d: 0.5 }), view({ move: 'E' }), matches, lookups(links));
    expect(ids(out.result.rooms)).toEqual(['b', 'c']);
    expect(out.result.rooms[0].confidence).toBeCloseTo(1 / 1.35);
    expect(out.result.rooms[1].confidence).toBeCloseTo((0.35 / 1.35) * 0.6);
  });

  it('keeps the previous room as a lesser chance when a move changed nothing', () => {
    const out = locate(state({ a: 1 }), view({ move: 'E', changed: false }), corridor, lookups(line));
    expect(ids(out.result.rooms)).toEqual(['b', 'a']);
    expect(out.result.rooms[0].confidence).toBeCloseTo(0.8 / 1.2);
    expect(out.result.sure).toBe(false);
  });

  it('recovers when a refresh ate the queued move and the real arrival has none', () => {
    const links: Links = { gate: { E: ['hall'] } };
    const gate = [room('gate')];
    const hall = [room('hall'), room('other')];
    const refreshed = locate(state({ gate: 1 }), view({ move: 'E', changed: false }), gate, lookups(links));
    expect(ids(refreshed.result.rooms)).toEqual(['gate']);
    const arrived = locate(refreshed.state, view({ move: null, changed: true }), hall, lookups(links));
    expect(ids(arrived.result.rooms)).toEqual(['hall']);
    expect(arrived.state.trust).toBeCloseTo(0.8);
  });

  it('spreads over every linked room when the player moved without a direction, and is no surer than 0.8', () => {
    const links: Links = { gate: { N: ['a'], E: ['b'], W: ['elsewhere'] } };
    const out = locate(state({ gate: 1 }), view(), corridor, lookups(links));
    expect(out.result.kind).toBe('followed');
    expect(ids(out.result.rooms)).toEqual(['a', 'b']);
    for (const r of out.result.rooms) expect(r.confidence).toBeCloseTo(0.5 * 0.8);
  });

  it('starts over from the view after a teleport', () => {
    const out = locate(state({ gate: 1 }), view(), corridor, lookups());
    expect(out.result).toMatchObject({ kind: 'matched', contradicted: false });
    expect(out.state.trust).toBe(1);
  });

  it('changes nothing when nothing moved and nothing changed', () => {
    const previous = state({ a: 0.75, b: 0.25 }, 0.8);
    const out = locate(previous, view({ changed: false }), corridor, lookups(line));
    expect(out.result.kind).toBe('unchanged');
    expect(out.state).toEqual(previous);
    expect(out.result.rooms[0].confidence).toBeCloseTo(0.6);
  });

  it('matches afresh on an unchanged view when it knows no room that still fits', () => {
    const out = locate(state({ gone: 1 }), view({ changed: false }), corridor, lookups());
    expect(out.result).toMatchObject({ kind: 'matched', contradicted: false });
  });

  it('lowers trust and widens when a wrong link left one candidate and the next move contradicts it', () => {
    const wrong: Links = { a: { E: ['b'] } };
    const first = locate(state({ a: 1 }), view({ move: 'E' }), corridor, lookups(wrong));
    expect(first.result.rooms).toHaveLength(1);
    const second = locate(first.state, view({ move: 'E' }), corridor, lookups(wrong));
    expect(second.result).toMatchObject({ kind: 'matched', contradicted: true, sure: false });
    expect(second.result.rooms).toHaveLength(3);
    expect(second.state.trust).toBe(0.6);
  });

  it('judges a destination reached two ways by its largest contribution', () => {
    // b is reached mostly over a sound link and a little over one in conflict: trust is not cut
    const links: Links = { a: { E: ['b', 'confirmed'] }, c: { E: ['b', 'conflict'] } };
    const out = locate(state({ a: 0.8, c: 0.2 }, 0.8), view({ move: 'E' }), apart, lookups(links));
    expect(ids(out.result.rooms)).toEqual(['b']);
    expect(out.state.trust).toBe(1);
    expect(out.result.sure).toBe(true);
  });

  it('does not change the state it was given', () => {
    const previous = state({ a: 0.5, b: 0.5 }, 0.8);
    const copy = JSON.parse(JSON.stringify(previous)) as LocatorState;
    locate(previous, view({ move: 'E' }), corridor, lookups(line));
    locate(previous, view({ changed: false }), corridor, lookups(line));
    expect(previous).toEqual(copy);
  });
});

describe('locate with other rules', () => {
  const links: Links = { x: { E: ['a'] } };
  const before = state({ x: 1 });
  const stood = view({ move: 'E', changed: false });

  it('gives the same answer with the default rules as with none', () => {
    expect(locate(before, stood, corridor, lookups(links), DEFAULT_RULES)).toEqual(
      locate(before, stood, corridor, lookups(links)),
    );
  });

  it('reads the numbers it is given', () => {
    expect(locate(before, stood, corridor, lookups(links)).result.sure).toBe(false);
    const rules = { ...DEFAULT_RULES, unsettledTrustCap: 1 };
    expect(locate(before, stood, corridor, lookups(links), rules).result).toMatchObject({
      sure: true,
      rooms: [{ id: 'a', confidence: 1 }],
    });
    expect(exitFit(['E'], ['E', 'W'], { ...DEFAULT_RULES, fitSubset: 0.5 })).toBe(0.5);
  });
});

describe('locate with exit lists a room has shown before', () => {
  const hut = (weight: number, mask = 4): LocatorMatch => ({ ...room('hut'), variants: [{ mask, weight }] });
  const shut = view({ exits: ['E'] });

  it('is sure of the only room when the list is heavy enough', () => {
    expect(locate(EMPTY_LOCATOR_STATE, shut, [hut(2)], lookups()).result).toMatchObject({
      kind: 'unique',
      sure: true,
      rooms: [{ id: 'hut', confidence: 1 }],
    });
  });

  it('is not sure when the list is light, is another list, or the room has none', () => {
    for (const match of [hut(1.9), hut(9, 64), room('hut')]) {
      const { result } = locate(EMPTY_LOCATOR_STATE, shut, [match], lookups());
      expect(result.sure).toBe(false);
      expect(result.rooms[0].confidence).toBeCloseTo(0.36);
    }
  });

  it('does not lift a room that is one of several', () => {
    const { result } = locate(EMPTY_LOCATOR_STATE, shut, [hut(5), room('other')], lookups());
    expect(result.sure).toBe(false);
    expect(result.rooms.map((r) => r.id)).toEqual(['hut', 'other']);
  });
});

describe('locate: sure from the weights', () => {
  const links: Links = { a: { E: ['x'] }, b: { E: ['y'] } };
  const rooms = [room('x'), room('y')];
  const split = (a: number, b: number) => locate(state({ a, b }), view({ move: 'E' }), rooms, lookups(links)).result;

  it('is sure when nearly all the weight is on one room, and still lists the other', () => {
    expect(split(0.97, 0.03)).toMatchObject({ sure: true, rooms: [{ id: 'x' }, { id: 'y' }] });
  });

  it('is not sure when the other room keeps a tenth, or half', () => {
    expect(split(0.9, 0.1).sure).toBe(false);
    expect(split(0.5, 0.5)).toMatchObject({ sure: false, rooms: [{ confidence: 0.5 }, { confidence: 0.5 }] });
  });

  it('drops a room that carries next to nothing, and keeps the likeliest even when every room is that light', () => {
    expect(ids(split(0.99, 0.01).rooms)).toEqual(['x']);
    const many = Array.from({ length: 60 }, (_, i) => room(`m${i}`));
    const from = state(Object.fromEntries(many.map((_, i) => [`p${i}`, 1 / 60])));
    const wide: Links = Object.fromEntries(many.map((m, i) => [`p${i}`, { E: [m.id] }]));
    const out = locate(from, view({ move: 'E' }), many, lookups(wide)).result;
    expect(out.rooms).toHaveLength(60);
    expect(out.sure).toBe(false);
  });
});
