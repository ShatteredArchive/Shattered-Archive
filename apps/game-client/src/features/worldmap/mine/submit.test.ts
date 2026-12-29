import { SUBMISSION_LIMITS, type MapFile, type NamedRoute } from '@shatteredarchive/shattered-maps-core';
import { buildSubmission, missingRooms, ownSubmittedRooms, type MineContent, type Picked } from './submit';

const room = (id: string, extra: object = {}) => ({ id, title: `Room ${id}`, exits: {}, ...extra });
const layer = {
  links: [{ id: 'l1', from: 'own-a', to: 'own-b' }],
  continents: [
    {
      id: 'c',
      name: 'Cont',
      areas: [
        {
          id: 'town',
          name: 'Town',
          subzones: [{ id: 's', name: 'Sub', rooms: [room('own-a', { exits: { n: 'l1', s: 'l9' } }), room('own-b'), room('copy', { aliasOf: 'own-a' })] }],
        },
      ],
    },
  ],
} as unknown as MapFile;
const mine: MineContent = {
  layer,
  portals: [{ id: 'p1', from: 'own-a', command: 'enter pool', to: 'far' } as MineContent['portals'][number]],
  routes: [{ id: 'rt', name: 'Walk', rooms: ['own-b', 'far'], waypoints: [], areaIds: ['town'] } as NamedRoute],
};
const picked = (rooms: string[] = [], portals: string[] = [], routes: string[] = []): Picked => ({
  rooms: new Set(rooms),
  portals: new Set(portals),
  routes: new Set(routes),
});

describe('what "Send for review" sends', () => {
  it('files each own room where it is, with where its exits lead, and leaves out a second copy', () => {
    const rooms = ownSubmittedRooms(layer);
    expect(rooms.map((r) => r.id)).toEqual(['own-a', 'own-b']);
    expect(rooms[0].exits).toEqual({ n: 'own-b', s: null });
    expect(rooms[0].place).toEqual({ continentId: 'c', continent: 'Cont', areaId: 'town', area: 'Town', subzoneId: 's', subzone: 'Sub' });
  });

  it('names the own rooms a ticked portal or route uses that are not ticked', () => {
    expect(missingRooms(mine, picked([], ['p1'], ['rt'])).sort()).toEqual(['own-a', 'own-b']);
    expect(missingRooms(mine, picked(['own-a', 'own-b'], ['p1'], ['rt']))).toEqual([]);
    expect(missingRooms(mine, picked())).toEqual([]);
  });

  it('holds only what was ticked', () => {
    const built = buildSubmission('dsl', mine, picked([], ['p1']));
    expect(built).toMatchObject({
      ok: true,
      submission: { world: 'dsl', rooms: [], routes: [], portals: [{ from: 'own-a', command: 'enter pool', to: 'far' }] },
    });
  });

  it('refuses nothing ticked, and a document larger than one submission', () => {
    expect(buildSubmission('dsl', mine, picked())).toMatchObject({ ok: false });
    const rooms = Array.from({ length: SUBMISSION_LIMITS.rooms }, (_, i) => room(`r${i}`, { description: 'x'.repeat(3000) }));
    const big = { links: [], continents: [{ id: 'c', name: 'C', areas: [{ id: 'a', name: 'A', subzones: [{ id: 's', name: 'S', rooms }] }] }] } as unknown as MapFile;
    const built = buildSubmission('dsl', { layer: big, portals: [], routes: [] }, picked(rooms.map((r) => r.id)));
    expect(built).toMatchObject({ ok: false });
  });
});
