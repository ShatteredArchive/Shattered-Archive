import { areaFact, areasOf, creatureFact, creaturesInRoom, replyList } from './archiveFacts';
import { fitFact } from './simulacrumLookup';

describe('archive facts', () => {
  it('reads only the named list, and only its records', () => {
    expect(replyList({ flagLegend: [{ bit: 1 }], areas: [{ name: 'A' }, 'junk', null, [1]] }, 'areas')).toEqual([{ name: 'A' }]);
    expect(replyList({ areas: 'none' }, 'areas')).toEqual([]);
    expect(replyList([{ name: 'A' }], 'areas')).toEqual([]);
    expect(replyList(undefined, 'creatures')).toEqual([]);
  });

  it('keeps the creatures of exactly this room title, whatever its case and spacing', () => {
    const reply = { creatures: [{ name: 'a', room: ' Temple  square ' }, { name: 'b', room: 'Temple Square North' }, { name: 'c' }] };
    expect(creaturesInRoom(reply, 'Temple Square').map((c) => c.name)).toEqual(['a']);
  });

  it('lists each area once and skips a creature without one', () => {
    expect(areasOf([{ area: 'A' }, { area: 'B' }, { area: 'A' }, {}])).toEqual(['A', 'B']);
  });

  it('says only what a record holds', () => {
    expect(creatureFact({ name: 'an imp', level: 3, alignment: 'Evil', health: 30, area: 'Fire Field' })).toBe('an imp: level 3, Evil, 30 health, recorded in Fire Field');
    expect(creatureFact({ level: 'high' })).toBe('an unnamed creature: level unknown');
    expect(creatureFact({ name: 'n'.repeat(100), level: 0 })).toBe(`${'n'.repeat(60)}: level 0`);
  });

  it('gives the levels of the exact area only, and the name alone without its record', () => {
    const reply = { areas: [{ name: 'Fire Field East', minLevel: 1, maxLevel: 2 }, { name: 'fire field', continent: 'Arkania', minLevel: 5 }] };
    expect(areaFact('Fire Field', reply)).toBe('A room of this name is recorded in the area Fire Field (Arkania)');
    expect(areaFact('Unknown', reply)).toBe('A room of this name is recorded in the area Unknown');
  });

  it('shortens a Builder fact by whole list entries, never in the middle of one', () => {
    const where = Array.from({ length: 8 }, (_, i) => ({ room: `A long room name number ${i}`, area: 'arkane_verminasia' }));
    const line = fitFact({ kind: 'mob', name: 'an imp', level: 3, where });
    expect(line.length).toBeLessThanOrEqual(240);
    const parsed = JSON.parse(line) as { level: number; where: unknown[] };
    expect(parsed.level).toBe(3);
    expect(parsed.where).toEqual(where.slice(0, parsed.where.length));
    expect(parsed.where.length).toBeGreaterThan(0);
    // with no list left to shorten, the whole fact stands
    const long = fitFact({ name: 'x'.repeat(400), where: [] });
    expect(JSON.parse(long)).toEqual({ name: 'x'.repeat(400), where: [] });
  });
});
