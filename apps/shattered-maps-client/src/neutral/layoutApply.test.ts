import {
  makeBuilderLayoutText,
  parseBuilderLayout,
  validateMapFile,
  type BuilderLayout,
  type MapFile,
  type Room,
} from '@shatteredarchive/shattered-maps-core';
import { candidatesMap } from '../testing/neutralFixtures';
import { emptyLog } from './review';
import { placeFromLayout, previewLayout, skippedText } from './layoutApply';

const META = { at: '2026-12-24', note: 'from the Builder' };
const roomsOf = (map: MapFile): Room[] =>
  map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));
const byId = (map: MapFile, id: string): Room => roomsOf(map).find((r) => r.id === id) as Room;

/** The fixture map with room numbers 100 (gate, at 0,0), 101 (barn, moved to 5,5) and 205 (well). */
function numbered(): MapFile {
  const map = candidatesMap();
  byId(map, 'r-barn').vnum = 101;
  byId(map, 'r-barn').coords = { x: 5, y: 5 };
  byId(map, 'r-well').vnum = 205;
  return map;
}
const layoutOf = (positions: BuilderLayout['positions']): BuilderLayout => {
  const parsed = parseBuilderLayout(makeBuilderLayoutText('tiny.are', positions));
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.layout;
};

describe('placeFromLayout', () => {
  it('moves the rooms the layout names, logs each room that moved, and leaves every room and link in place', () => {
    const before = numbered();
    const out = placeFromLayout(
      before,
      emptyLog(),
      layoutOf({ 100: { x: 0, y: 0 }, 101: { x: 1, y: 0 }, 205: { x: -2, y: 3 } }),
      'tiny.layout.json',
      META,
    );
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(byId(out.audited, 'r-barn').coords).toEqual({ x: 1, y: 0 });
    expect(byId(out.audited, 'r-well').coords).toEqual({ x: -2, y: 3, z: 0 }); // the floor it had is kept
    expect(byId(out.audited, 'r-gate').coords).toEqual({ x: 0, y: 0, z: 0 }); // already there, untouched
    expect(out.report).toMatchObject({ named: 3, placed: 2, unchanged: 1, unmatched: [], ambiguous: [] });
    expect(out.log.decisions).toEqual([
      {
        kind: 'room',
        id: 'r-barn',
        status: 'edited',
        at: '2026-12-24',
        note: 'from the Builder: placed from tiny.layout.json',
        edits: ['position'],
      },
      {
        kind: 'room',
        id: 'r-well',
        status: 'edited',
        at: '2026-12-24',
        note: 'from the Builder: placed from tiny.layout.json',
        edits: ['position'],
      },
    ]);
    expect(roomsOf(out.audited).map((r) => r.id)).toEqual(roomsOf(before).map((r) => r.id));
    expect(out.audited.links).toEqual(before.links);
    expect(validateMapFile(out.audited).ok).toBe(true);
  });

  it('keeps the earlier log lines and the input untouched, and writes a line without a note when there is none', () => {
    const before = numbered();
    const snapshot = JSON.stringify(before);
    const earlier = {
      version: 1 as const,
      decisions: [{ kind: 'room' as const, id: 'x', status: 'rejected' as const, at: '2026-11-01', note: 'no' }],
    };
    const out = placeFromLayout(before, earlier, layoutOf({ 101: { x: 9, y: 9 } }), 'a.layout.json', {
      at: '2026-12-24',
    });
    expect(JSON.stringify(before)).toBe(snapshot);
    expect(earlier.decisions).toHaveLength(1);
    expect(out.ok && out.log.decisions.map((d) => [d.id, d.note])).toEqual([
      ['x', 'no'],
      ['r-barn', 'placed from a.layout.json'],
    ]);
  });

  it('logs a room that had no position before', () => {
    const before = numbered();
    delete byId(before, 'r-barn').coords;
    delete byId(before, 'r-cellar').coords; // a room the layout does not name and that has no position either
    const out = placeFromLayout(before, emptyLog(), layoutOf({ 101: { x: 2, y: 2 } }), 'a.layout.json', META);
    expect(out.ok && byId(out.audited, 'r-barn').coords).toEqual({ x: 2, y: 2 });
    expect(out.ok && out.log.decisions.map((d) => d.id)).toEqual(['r-barn']);
  });

  it('refuses a layout that changes nothing, saying why', () => {
    const none = placeFromLayout(numbered(), emptyLog(), layoutOf({ 999: { x: 0, y: 0 } }), 'a.layout.json', META);
    expect(none).toMatchObject({
      ok: false,
      reason: 'a.layout.json changes nothing: no room number in it matches a room of the audited map.',
    });
    const same = placeFromLayout(numbered(), emptyLog(), layoutOf({ 100: { x: 0, y: 0 } }), 'a.layout.json', META);
    expect(same).toMatchObject({
      ok: false,
      reason: 'a.layout.json changes nothing: every room it names is already on that cell.',
    });
  });
});

describe('previewLayout and skippedText', () => {
  it('previews without changing the map', () => {
    const map = numbered();
    const snapshot = JSON.stringify(map);
    expect(previewLayout(map, layoutOf({ 101: { x: 1, y: 0 } })).placed).toBe(1);
    expect(JSON.stringify(map)).toBe(snapshot);
  });

  it('says nothing when nothing was skipped, and names the numbers when some were', () => {
    const report = { area: 'a', named: 1, placed: 1, unchanged: 0, unmatched: [], ambiguous: [], areas: [] };
    expect(skippedText(report)).toBe('');
    expect(skippedText({ ...report, unmatched: [205], ambiguous: [100] })).toBe(
      '1 room number matched no room of the audited map (205); 1 room number matched more than one room and was left alone (100)',
    );
  });

  it('shortens a long list', () => {
    const many = Array.from({ length: 12 }, (_, i) => i + 1);
    expect(
      skippedText({
        area: 'a',
        named: 12,
        placed: 0,
        unchanged: 0,
        unmatched: many,
        ambiguous: many.slice(0, 2),
        areas: [],
      }),
    ).toBe(
      '12 room numbers matched no room of the audited map (1, 2, 3, 4, 5, 6, 7, 8 and 4 more); 2 room numbers matched more than one room and were left alone (1, 2)',
    );
  });
});
