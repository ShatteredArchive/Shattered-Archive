import type { MapFile, Room } from '../schema.js';
import { LIMITS } from '../schema.js';
import { area, link, room, subzone } from '../testing/fixtures.js';
import { validateMapFile } from '../validate.js';
import { retitleRooms } from './retitleRooms.js';

function base(): MapFile {
  return {
    version: 1,
    continents: [
      {
        id: 'c',
        name: 'C',
        areas: [
          area('keep', [
            subzone('ks', [
              room('gate', 'Tower Gateway', { description: 'An old gate.', exits: { U: 'l1' } }),
              room('common', 'Common Room', { description: 'An old room.', exits: { D: 'l2' } }),
              room('gone', 'Gone Room', { aliasOf: 'common' }),
            ]),
          ]),
        ],
      },
    ],
    links: [link('l1', 'gate', 'U', 'common'), link('l2', 'common', 'D', 'gate')],
  };
}

const rooms = (map: MapFile): Room[] => map.continents[0].areas[0].subzones[0].rooms;
const get = (map: MapFile, id: string): Room => rooms(map).find((r) => r.id === id) as Room;

describe('retitleRooms', () => {
  it('gives each room the new title, keeps the old one as an older title, and leaves the exits and the input alone', () => {
    const before = base();
    const result = retitleRooms(before, [
      { id: 'gate', title: ' Eclipse Tower Gateway ' },
      { id: 'common', title: 'Eclipse Tower', description: 'A new room.' },
    ]);
    if (!result.ok) throw new Error(result.reason);
    expect(get(result.map, 'gate')).toMatchObject({
      title: 'Eclipse Tower Gateway',
      altTitles: ['Tower Gateway'],
      description: 'An old gate.',
      exits: { U: 'l1' },
    });
    expect(get(result.map, 'common')).toMatchObject({
      title: 'Eclipse Tower',
      altTitles: ['Common Room'],
      description: 'A new room.',
    });
    expect(result.report.renamed).toEqual([
      { id: 'gate', from: 'Tower Gateway', to: 'Eclipse Tower Gateway', older: ['Tower Gateway'], description: false },
      { id: 'common', from: 'Common Room', to: 'Eclipse Tower', older: ['Common Room'], description: true },
    ]);
    expect(result.map.links).toEqual(before.links);
    expect(validateMapFile(result.map)).toMatchObject({ ok: true });
    expect(before).toEqual(base());
  });

  it('lets the game go back: an older title becomes the title again and the one it leaves is kept', () => {
    const first = retitleRooms(base(), [{ id: 'gate', title: 'Eclipse Tower Gateway' }]);
    if (!first.ok) throw new Error(first.reason);
    const back = retitleRooms(first.map, [{ id: 'gate', title: 'tower gateway' }]);
    if (!back.ok) throw new Error(back.reason);
    expect(get(back.map, 'gate')).toMatchObject({ title: 'tower gateway', altTitles: ['Eclipse Tower Gateway'] });
  });

  it('keeps no more older titles than a room may hold, the newest first', () => {
    const map = base();
    get(map, 'gate').altTitles = Array.from({ length: LIMITS.maxAltTitles }, (_v, i) => `Old ${i}`);
    const result = retitleRooms(map, [{ id: 'gate', title: 'Newest' }]);
    if (!result.ok) throw new Error(result.reason);
    expect(get(result.map, 'gate').altTitles).toHaveLength(LIMITS.maxAltTitles);
    expect(get(result.map, 'gate').altTitles?.[0]).toBe('Tower Gateway');
    expect(get(result.map, 'gate').altTitles).not.toContain(`Old ${LIMITS.maxAltTitles - 1}`);
  });

  it('writes a text only when it is a new one', () => {
    const result = retitleRooms(base(), [{ id: 'gate', title: 'Eclipse Tower Gateway', description: 'An old gate.' }]);
    if (!result.ok) throw new Error(result.reason);
    expect(result.report.renamed[0].description).toBe(false);
  });

  it('changes nothing and says why when an entry is wrong', () => {
    const cases: [Parameters<typeof retitleRooms>[1], RegExp][] = [
      [[{ id: 'nope', title: 'X' }], /entry 1: the room "nope" is not on the map/],
      [[{ id: 'gone', title: 'X' }], /the room "gone" is not on the map/],
      [
        [
          { id: 'gate', title: 'A' },
          { id: 'gate', title: 'B' },
        ],
        /entry 2: the room "gate" is in the list twice/,
      ],
      [[{ id: 'gate', title: '   ' }], /a title is 1 to 200 characters/],
      [[{ id: 'gate', title: 'x'.repeat(LIMITS.shortText + 1) }], /a title is 1 to 200 characters/],
      [[{ id: 'gate', title: ' tower  GATEWAY ' }], /already has that title/],
      [[{ id: 'gate', title: 'New', description: '' }], /a description is 1 to 8000 characters/],
      [
        [{ id: 'gate', title: 'New', description: 'x'.repeat(LIMITS.description + 1) }],
        /a description is 1 to 8000 characters/,
      ],
    ];
    for (const [entries, reason] of cases) {
      const result = retitleRooms(base(), entries);
      expect(result.ok).toBe(false);
      expect(result.ok ? '' : result.reason).toMatch(reason);
    }
  });
});
