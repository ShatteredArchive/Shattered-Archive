// Exploration recorded for fog of war: a visit only when the position is SURE; nothing for guesses, lookalikes or unmapped rooms.
// siteApi.ts reads import.meta.env, which the jest transform does not support; nothing here touches the network.
jest.mock('../../auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

import { memoryKvStore } from '../../autoleveling/autoleveling-idb';
import type { PositionService } from '../position/positionService';
import type { Location } from '../session';
import type { Scope } from './identity';
import { startVisitRecorder } from './visitRecorder';
import { createVisitStore } from './visits';

const scope: Scope = { world: 'dsl', account: 'acct-1', character: 'Aldric-M' };
const area = { id: 'town', name: 'Town', continentId: 'c1', versionId: 'v1', credits: [], map: { version: 1, continents: [], links: [] } } as never;
const located = (roomIds: string[], sure = true): Location => ({
  status: 'located',
  area,
  roomIds,
  rooms: roomIds.map((id) => ({ id, confidence: sure ? 1 : 0.5 })),
  z: 0,
  exact: true,
  sure,
});

/** The part of the position service the recorder uses. */
function fakeService() {
  let listener: ((location: Location, scope: Scope | undefined) => void) | undefined;
  const release = jest.fn();
  const service = {
    onPlaced: (next: typeof listener) => {
      listener = next;
      return () => (listener = undefined);
    },
    bind: jest.fn(() => release),
  } as unknown as PositionService & { bind: jest.Mock };
  return {
    service,
    release,
    /** `null` is an arrival that came with no scope. */
    place: (location: Location, at: Scope | null = scope) => listener?.(location, at ?? undefined),
  };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 40; i += 1) await Promise.resolve();
};

describe('startVisitRecorder', () => {
  let stop: () => void;
  let store: ReturnType<typeof createVisitStore>;
  let recorded: string[];
  let fake: ReturnType<typeof fakeService>;

  beforeEach(() => {
    store = createVisitStore(memoryKvStore());
    recorded = [];
    fake = fakeService();
    stop = startVisitRecorder({ store, service: fake.service, onRecorded: (id) => recorded.push(id) });
  });
  afterEach(() => stop());

  it('keeps the service running and records the room it is sure of', async () => {
    expect(fake.service.bind).toHaveBeenCalledTimes(1);
    fake.place(located(['r1']));
    await flush();
    expect(recorded).toEqual(['r1']);
    expect([...store.visited(scope, 'character').keys()]).toEqual(['r1']);
  });

  it('records a room once however often it is entered', async () => {
    fake.place(located(['r1']));
    await flush();
    fake.place(located(['r1']));
    await flush();
    expect(recorded).toEqual(['r1']);
  });

  it('records every room it could be, with how sure, when it is not sure', async () => {
    fake.place({
      status: 'located',
      area,
      roomIds: ['r1', 'r2', 'r3'],
      rooms: [
        { id: 'r1', confidence: 0.6 },
        { id: 'r2', confidence: 0.99999 },
        { id: 'r3', confidence: 0.01 },
      ],
      z: 0,
      exact: true,
      sure: false,
    });
    await flush();
    expect(recorded).toEqual(['r1', 'r2']);
    expect([...store.visited(scope, 'user')]).toEqual([
      ['r1', 0.6],
      ['r2', 0.99],
    ]);
  });

  it('records at most the rooms that get a dot', async () => {
    const rooms = Array.from({ length: 250 }, (_, i) => ({ id: `x${i}`, confidence: 0.05 }));
    fake.place({ status: 'located', area, roomIds: rooms.map((r) => r.id), rooms, z: 0, exact: true, sure: false });
    for (let i = 0; i < 40; i += 1) await Promise.resolve();
    expect(recorded).toHaveLength(200);
  });

  it.each([
    ['a room that is not on the map', { status: 'unmapped' } as Location],
    ['several areas with that title', { status: 'ambiguous', areas: [] } as Location],
    ['a map that is not available', { status: 'unavailable', reason: 'offline', message: 'x' } as Location],
  ])('records nothing for %s', async (_name, answer) => {
    fake.place(answer);
    await flush();
    expect(recorded).toEqual([]);
    expect(store.visited(scope, 'user').size).toBe(0);
  });

  it('files the visit under the scope of the arrival, and under the page’s own when none came with it', async () => {
    fake.place(located(['r1']), { ...scope, character: 'Mira-F' });
    await flush();
    expect([...store.visited({ ...scope, character: 'Mira-F' }, 'character').keys()]).toEqual(['r1']);
    fake.place(located(['r2']), null);
    await flush();
    expect([...store.visited({ world: 'dsl', account: 'local', character: '' }, 'user').keys()]).toEqual(['r2']);
  });

  it('goes on when the visit cannot be written', async () => {
    jest.spyOn(store, 'recordMany').mockRejectedValueOnce(new Error('full'));
    fake.place(located(['r1']));
    await flush();
    expect(recorded).toEqual([]);
    fake.place(located(['r2']));
    await flush();
    expect(recorded).toEqual(['r2']);
  });

  it('stops recording and releases the service when stopped', async () => {
    stop();
    fake.place(located(['r1']));
    await flush();
    expect(recorded).toEqual([]);
    expect(fake.release).toHaveBeenCalled();
    stop = startVisitRecorder({ store, service: fake.service });
  });
});

describe('startVisitRecorder with its defaults', () => {
  it('takes the shared store and the page’s position service', async () => {
    jest.resetModules();
    const shared = await import('../mine/shared');
    shared.__resetSharedMineForTests();
    const pages = await import('../useWorldMap');
    const service = pages.sharedPositionService();
    const onPlaced = jest.spyOn(service, 'onPlaced');
    const { startVisitRecorder: start } = await import('./visitRecorder');
    const stopDefault = start();
    onPlaced.mock.calls[0][0](located(['r7']), undefined);
    await flush();
    expect([...shared.sharedVisitStore().visited({ world: 'dsl', account: 'local', character: '' }, 'user').keys()]).toEqual(['r7']);
    stopDefault();
    shared.__resetSharedMineForTests();
  });
});
