// The published folder as one map: the manifest's status, the areas it names, the day the first slice carries.
import type { MapFile } from '../schema.js';
import { area, link, room, subzone } from '../testing/fixtures.js';
import { publishedMap } from './readPublished.js';

const slice = (
  areaId: string,
  generatedAt: string | undefined,
  links = [link(`${areaId}-l`, `${areaId}-a`, 'N', `${areaId}-b`)],
): MapFile => ({
  version: 1,
  ...(generatedAt === undefined ? {} : { generatedAt }),
  continents: [
    {
      id: 'c',
      name: 'C',
      areas: [area(areaId, [subzone(`${areaId}-s`, [room(`${areaId}-a`, 'A'), room(`${areaId}-b`, 'B')])])],
    },
  ],
  links,
});

describe('publishedMap', () => {
  it('reads every area the manifest names, merges them into one continent and keeps the first slice’s day', () => {
    const slices: Record<string, MapFile> = {
      'one.json.gz': slice('one', '2026-01-02'),
      'two.json.gz': slice('two', '2026-03-04'),
    };
    const asked: string[] = [];
    const map = publishedMap(
      {
        status: 'audited',
        areas: [
          { id: 'one', file: 'one.json.gz' },
          { id: 'two', file: 'two.json.gz' },
        ],
      },
      (file) => {
        asked.push(file);
        return slices[file];
      },
    );
    expect(asked).toEqual(['one.json.gz', 'two.json.gz']);
    expect(map.generatedAt).toBe('2026-01-02');
    expect(map.continents.map((c) => c.areas.map((a) => a.id))).toEqual([['one', 'two']]);
    expect(map.links.map((l) => l.id)).toEqual(['one-l', 'two-l']);
  });

  it('gives a map with no day when the first slice has none, and an empty map for a manifest with no areas', () => {
    expect(
      publishedMap({ status: 'audited', areas: [{ id: 'one', file: 'o' }] }, () => slice('one', undefined)).generatedAt,
    ).toBeUndefined();
    expect(publishedMap({ status: 'audited', areas: [] }, () => slice('x', undefined))).toEqual({
      version: 1,
      continents: [],
      links: [],
    });
  });

  it('refuses a layer that is not the audited one, and says what status it had', () => {
    expect(() => publishedMap({ status: 'candidate', areas: [] }, () => slice('x', undefined))).toThrow(
      'not an audited layer (status "candidate")',
    );
    expect(() => publishedMap({ areas: [] }, () => slice('x', undefined))).toThrow(
      'not an audited layer (status null)',
    );
  });

  it('passes a failing read on to the caller', () => {
    expect(() =>
      publishedMap({ status: 'audited', areas: [{ id: 'one', file: 'gone' }] }, () => {
        throw new Error('no such file');
      }),
    ).toThrow('no such file');
  });
});
