import type { Location } from '../session';
import type { ObservedRoom } from '../position/positionService';
import { __resetSharedRouteSettingsForTests, sharedRouteSettings } from '../route/routeSettings';
import { bindUnknownRoomFindings, exitFindingSink } from './index';

jest.mock('../../auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

const flag = globalThis as unknown as { __COPILOT_LOCAL__?: boolean };
const original = flag.__COPILOT_LOCAL__;
const realFetch = global.fetch;

type Listener = (location: Location, scope: undefined, observed?: ObservedRoom) => void;

afterEach(() => {
  flag.__COPILOT_LOCAL__ = original;
  global.fetch = realFetch;
  __resetSharedRouteSettingsForTests();
  localStorage.clear();
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('a build that is not local', () => {
  beforeEach(() => {
    flag.__COPILOT_LOCAL__ = false;
  });

  it('has no sink, and listens to nothing', () => {
    const onPlaced = jest.fn();
    expect(exitFindingSink()).toBeNull();
    bindUnknownRoomFindings({ onPlaced });
    expect(onPlaced).not.toHaveBeenCalled();
  });
});

describe('a local build', () => {
  beforeEach(() => {
    flag.__COPILOT_LOCAL__ = true;
    global.fetch = jest.fn(async () => ({ status: 200 }) as Response) as unknown as typeof fetch;
  });

  it('posts a refused exit to the site only once the player switched the setting on', async () => {
    const sink = exitFindingSink();
    expect(sink).not.toBeNull();
    sink?.exit('missing', 'az1', 'n', 'Hall');
    await flush();
    expect(global.fetch).not.toHaveBeenCalled();

    sharedRouteSettings('dsl').set({ shareMapExits: true });
    sink?.exit('missing', 'az1', 'n', 'Hall');
    await flush();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('https://site.test/contribute/mapexit');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toMatchObject({ world: 'dsl', kind: 'missing', roomId: 'az1', dir: 'N', source: 'player' });
  });

  it('posts a room the map does not know, when the player allows it', async () => {
    let listener: Listener = () => undefined;
    bindUnknownRoomFindings({ onPlaced: (l) => ((listener = l as Listener), () => undefined) });
    await flush();
    sharedRouteSettings('dsl').set({ shareUnknownRooms: true });
    listener(
      { status: 'located', roomIds: ['az7'], rooms: [{ id: 'az7', confidence: 1 }], z: 0, exact: true, sure: true, area: {} } as unknown as Location,
      undefined,
      { title: 'Low Mountain Paths', exits: ['east'], move: null },
    );
    listener({ status: 'unmapped' }, undefined, { title: 'Beneath the Tempest', exits: ['west'], move: 'E' });
    await flush();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('https://site.test/contribute/mapdiscovery');
    expect(JSON.parse(init.body)).toMatchObject({ source: 'player', anchor: { roomId: 'az7' } });
  });

  it('leaves the map alone when the reporter itself fails to load or to run', async () => {
    jest.resetModules();
    jest.doMock('./shared', () => ({
      sharedMapFindings: () => {
        throw new Error('broken');
      },
      watchUnknownRooms: () => {
        throw new Error('broken');
      },
    }));
    const isolated = await import('./index');
    const onPlaced = jest.fn();
    isolated.exitFindingSink()?.exit('missing', 'az1', 'n', 'Hall');
    isolated.bindUnknownRoomFindings({ onPlaced });
    await flush();
    expect(global.fetch).not.toHaveBeenCalled();
    jest.dontMock('./shared');
  });

  it('leaves the map alone when the site cannot be reached', async () => {
    global.fetch = jest.fn(async () => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    sharedRouteSettings('dsl').set({ shareMapExits: true });
    exitFindingSink()?.exit('shut', 'az2', 'e', 'Gatehouse');
    await flush();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
