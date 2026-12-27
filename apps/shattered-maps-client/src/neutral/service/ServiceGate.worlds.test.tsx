import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { downloadText } from '../fileio';
import { installPointerEvent } from '../../testing/pointerEvent';
import { PUBLISH_ON, WHO, WORLDS_LISTED, scriptedClient, type ScriptedClient } from '../../testing/serviceFakes';
import ServiceGate from './ServiceGate';
import { draftKey } from './draft';
import type { Failure, LoadSourceOutcome, WhoAmI, WorldInfo } from './serviceClient';
import { LAST_WORLD_KEY } from './worldChoice';

jest.mock('../fileio', () => ({ ...jest.requireActual('../fileio'), downloadText: jest.fn() }));

/**
 * Opening a world on the editor host (W1) and filling one from its source (W2), end to end with a scripted server: which world opens,
 * the "Open a map" screen and every state of it (E13), switching worlds with unsaved work (E10). Found by roles and text (E26).
 */

beforeAll(installPointerEvent);
beforeEach(() => {
  localStorage.clear();
  (downloadText as jest.Mock).mockClear();
});

const [DSL, SANDBOX] = WORLDS_LISTED();
const FILLED_SANDBOX: WorldInfo = { ...SANDBOX, empty: false, revision: 2, counts: { areas: 1, rooms: 2 }, savedAt: '2026-12-25T09:00:00.000Z' };
const EMPTY_DSL: WorldInfo = { ...DSL, empty: true, revision: 0, counts: { areas: 0, rooms: 0 }, savedAt: null };

const button = (name: RegExp | string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const editor = async () => screen.findByRole('group', { name: 'Arrange' });
const home = async () => screen.findByRole('heading', { name: 'Open a map' });
const select = () => screen.getByRole('combobox', { name: 'World' }) as HTMLSelectElement;
const card = (name: string) => within(screen.getByRole('listitem', { name }));
const dragFields = (dx: number, dy: number): void => {
  const box = document.querySelector('[data-area="a-fields"]') as Element;
  const picture = document.querySelector('[aria-label^="Map picture"]') as HTMLElement;
  fireEvent.pointerDown(box, { clientX: 100, clientY: 100, pointerId: 1, button: 0, isPrimary: true });
  fireEvent.pointerMove(picture, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1 });
  fireEvent.pointerUp(picture, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1 });
};

function open(who: WhoAmI, listed: WorldInfo[] = [DSL, SANDBOX], extra: Parameters<typeof scriptedClient>[0] = {}): ScriptedClient {
  const client = scriptedClient({ who, ...extra });
  client.listed = listed;
  render(<ServiceGate client={client} />);
  return client;
}

describe('which world opens (W1)', () => {
  it('opens the first world that has a map, says which world it is in the header, and remembers it', async () => {
    const client = open(WHO.trusted());
    await editor();
    expect(client.loadedWorlds).toEqual(['dsl']);
    expect(select().value).toBe('dsl');
    expect(Array.from(select().options).map((o) => o.textContent)).toEqual(['The DSL (r3)', 'The Simulacrum (empty)']);
    expect(localStorage.getItem(LAST_WORLD_KEY)).toBe('dsl');
  });

  it('opens the world used last when it still has a map', async () => {
    localStorage.setItem(LAST_WORLD_KEY, 'sandbox');
    const client = open(WHO.trusted(), [DSL, FILLED_SANDBOX]);
    await editor();
    expect(client.loadedWorlds).toEqual(['sandbox']);
    expect(select().value).toBe('sandbox');
  });

  it('falls back to the first world with a map when the one used last is empty, and ignores a remembered value that is not a world', async () => {
    localStorage.setItem(LAST_WORLD_KEY, 'sandbox');
    const first = open(WHO.trusted());
    await editor();
    expect(first.loadedWorlds).toEqual(['dsl']);
    cleanup();
    localStorage.setItem(LAST_WORLD_KEY, '../etc');
    const second = open(WHO.trusted(), [DSL, FILLED_SANDBOX]);
    await editor();
    expect(second.loadedWorlds).toEqual(['dsl']);
  });

  it('shows the "Open a map" screen, and loads no map, when every world is empty', async () => {
    const client = open(WHO.builder(), [EMPTY_DSL, SANDBOX]);
    await home();
    expect(client.loads).toBe(0);
    expect(card('The DSL').getByRole('button', { name: 'Load from source' })).toBeTruthy();
    expect(card('The Simulacrum').getByRole('button', { name: 'Load from source' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Arrange' })).toBeNull();
  });

  it('says why the world list could not be had, and asks again for the world it was after', async () => {
    const failure: Failure = { ok: false, kind: 'unavailable', status: 503, message: 'The worlds are being restored.' };
    const client = scriptedClient({ who: WHO.trusted(), worlds: failure });
    render(<ServiceGate client={client} />);
    expect((await screen.findByRole('alert')).textContent).toContain('The worlds are being restored.');
    expect(client.loads).toBe(0);
    client.listed = [DSL, SANDBOX];
    (client as { worlds: ScriptedClient['worlds'] }).worlds = async () => ({ ok: true, worlds: client.listed });
    await act(async () => fireEvent.click(button('Try again')));
    await editor();
    expect(client.loadedWorlds).toEqual(['dsl']);
  });

  it('says why a world could not be loaded, and "Try again" asks for that same world', async () => {
    localStorage.setItem(LAST_WORLD_KEY, 'sandbox');
    const client = scriptedClient({ who: WHO.trusted(), loadFails: 'The stored map could not be read.' });
    client.listed = [DSL, FILLED_SANDBOX];
    render(<ServiceGate client={client} />);
    expect((await screen.findByRole('alert')).textContent).toContain('The stored map could not be read.');
    await act(async () => fireEvent.click(button('Try again')));
    await waitFor(() => expect(client.loadedWorlds).toEqual(['sandbox', 'sandbox']));
  });

  it('is the browser-only Mapper when there is no server, and never asks for worlds', async () => {
    const client = scriptedClient({ who: null });
    render(<ServiceGate client={client} />);
    expect(await screen.findByRole('heading', { name: 'The audited file is empty' })).toBeTruthy();
    expect(client.loads).toBe(0);
    expect(screen.queryByRole('combobox', { name: 'World' })).toBeNull();
  });
});

describe('the "Open a map" screen for a visitor and for an account that may not load (E13)', () => {
  it('shows a visitor why Load is off, lets them open a world that has a map, and keeps them from the editor of an empty one', async () => {
    const client = open(WHO.anonymous(), [EMPTY_DSL, FILLED_SANDBOX]);
    await editor(); // the one with a map opens by itself
    expect(client.loadedWorlds).toEqual(['sandbox']);
    fireEvent.change(select(), { target: { value: 'dsl' } });
    await home();
    const load = card('The DSL').getByRole('button', { name: 'Load from source' }) as HTMLButtonElement;
    expect(load.disabled).toBe(true);
    expect(screen.getByText('Sign in to fill a world from its source.')).toBeTruthy();
    expect(client.sourceCalls).toEqual([]);
    fireEvent.click(card('The Simulacrum').getByRole('button', { name: 'Open' }));
    await editor();
    expect(client.loadedWorlds).toEqual(['sandbox', 'sandbox']);
  });

  it('shows a trusted account the reason, and makes no source call', async () => {
    const client = open(WHO.trusted(), [EMPTY_DSL, SANDBOX]);
    await home();
    expect((card('The DSL').getByRole('button', { name: 'Load from source' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByText('Your account is not allowed to fill a world from its source.')).toHaveLength(2);
    expect(client.sourceCalls).toEqual([]);
  });

  it('says a world has no source on this server, and offers a builder the empty map instead', async () => {
    open(WHO.builder(), [{ ...EMPTY_DSL, configured: false }, { ...SANDBOX, configured: false }]);
    await home();
    expect((card('The DSL').getByRole('button', { name: 'Load from source' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByText('This server has no source set up for this world.')).toHaveLength(2);
    expect((card('The DSL').getByRole('button', { name: 'Start with an empty map instead' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('filling a world from its source (W2)', () => {
  it('shows that it is loading while the server reads, then opens the world with what was stored and what was left out', async () => {
    let finish: (out: LoadSourceOutcome) => void = () => undefined;
    const pending = new Promise<LoadSourceOutcome>((resolve) => {
      finish = resolve;
    });
    const client = open(WHO.builder(), [EMPTY_DSL, SANDBOX], { loadSource: () => pending });
    await home();
    await act(async () => fireEvent.click(card('The Simulacrum').getByRole('button', { name: 'Load from source' })));
    expect((card('The Simulacrum').getByRole('button', { name: 'Loading from source…' }) as HTMLButtonElement).disabled).toBe(true);
    expect((card('The DSL').getByRole('button', { name: 'Load from source' }) as HTMLButtonElement).disabled).toBe(true);
    expect(client.sourceCalls).toEqual(['load:sandbox']);

    client.listed = [EMPTY_DSL, FILLED_SANDBOX];
    client.shared = { ...client.shared, revision: 1 };
    await act(async () => finish({ ok: true, result: { revision: 1, savedAt: '2026-12-25T12:00:00.000Z', counts: { areas: 1, rooms: 2 }, withheld: ['arkane_a.are', 'arkane_b.are'] } }));
    await editor();
    expect(select().value).toBe('sandbox');
    expect(client.loadedWorlds).toEqual(['sandbox']);
    expect(screen.getByRole('status').textContent).toContain('Loaded from source as revision 1: 1 area, 2 rooms. 2 files were left out on purpose.');
    expect(localStorage.getItem(LAST_WORLD_KEY)).toBe('sandbox');
  });

  it('says one file was left out in the singular, and says nothing about files when none were', async () => {
    /** A server whose answer to the load also fills the world, as the real one does. */
    const filling = (withheld: string[], counts: { areas: number; rooms: number }): ScriptedClient => {
      const client: ScriptedClient = scriptedClient({
        who: WHO.builder(),
        loadSource: async () => {
          client.listed = [EMPTY_DSL, FILLED_SANDBOX];
          return { ok: true, result: { revision: 1, savedAt: null, counts, withheld } };
        },
      });
      client.listed = [EMPTY_DSL, SANDBOX];
      render(<ServiceGate client={client} />);
      return client;
    };
    const load = async (): Promise<void> => {
      await home();
      await act(async () => fireEvent.click(card('The Simulacrum').getByRole('button', { name: 'Load from source' })));
      await editor();
    };
    const one = filling(['arkane_a.are'], { areas: 1, rooms: 2 });
    await load();
    expect(screen.getByRole('status').textContent).toContain('One file was left out on purpose.');
    expect(one.sourceCalls).toEqual(['load:sandbox']);
    cleanup();
    filling([], { areas: 2, rooms: 3 });
    await load();
    expect(screen.getByRole('status').textContent).toContain('Loaded from source as revision 1: 2 areas, 3 rooms.');
    expect(screen.getByRole('status').textContent).not.toContain('left out');
  });

  it.each([
    ['the source is not a published map', { ok: false, kind: 'error', status: 502, message: 'The folder is not a published map. Nothing was stored.', code: 'source-invalid' } as Failure],
    ['the source did not answer in time', { ok: false, kind: 'error', status: 504, message: 'The source did not answer in time.', code: 'source-timeout' } as Failure],
    ['the server cannot be reached', { ok: false, kind: 'network', status: 0, message: 'The server could not be reached.' } as Failure],
  ])('keeps the screen and shows the server’s words when %s, and can be tried again', async (_name, failure) => {
    const client = open(WHO.builder(), [EMPTY_DSL, SANDBOX], { loadSource: failure });
    await home();
    await act(async () => fireEvent.click(card('The DSL').getByRole('button', { name: 'Load from source' })));
    expect(card('The DSL').getByRole('alert').textContent).toBe(failure.message);
    expect(screen.queryByRole('group', { name: 'Arrange' })).toBeNull();
    expect((card('The DSL').getByRole('button', { name: 'Load from source' }) as HTMLButtonElement).disabled).toBe(false);
    await act(async () => fireEvent.click(card('The DSL').getByRole('button', { name: 'Load from source' })));
    expect(client.sourceCalls).toEqual(['load:dsl', 'load:dsl']);
  });

  it('opens the copy somebody else loaded first, and says so, when the world was filled in the meantime', async () => {
    const stale: Failure = { ok: false, kind: 'stale', status: 409, message: 'This world already has a map.', code: 'not-empty' };
    const client = open(WHO.builder(), [EMPTY_DSL, SANDBOX], { loadSource: stale });
    await home();
    client.listed = [EMPTY_DSL, FILLED_SANDBOX];
    await act(async () => fireEvent.click(card('The Simulacrum').getByRole('button', { name: 'Load from source' })));
    await editor();
    expect(screen.getByRole('status').textContent).toContain('Somebody loaded this world just before you. This is their copy.');
    expect(client.loadedWorlds).toEqual(['sandbox']);
  });

  it('turns the screen into the visitor’s when the sign-in ended, and says so', async () => {
    const ended: Failure = { ok: false, kind: 'unauthorized', status: 401, message: 'Sign in.' };
    open(WHO.builder(), [EMPTY_DSL, SANDBOX], { loadSource: ended });
    await home();
    await act(async () => fireEvent.click(card('The Simulacrum').getByRole('button', { name: 'Load from source' })));
    expect(card('The Simulacrum').getByRole('alert').textContent).toBe('Your sign-in ended. Sign in again to load this world.');
    expect(screen.getByText('View only')).toBeTruthy();
    expect((card('The Simulacrum').getByRole('button', { name: 'Load from source' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('starts an empty world by hand without asking the source, with revision 0', async () => {
    const client = open(WHO.builder(), [EMPTY_DSL, SANDBOX]);
    await home();
    client.shared = { ...client.shared, revision: 0 };
    await act(async () => fireEvent.click(card('The Simulacrum').getByRole('button', { name: 'Start with an empty map instead' })));
    await editor();
    expect(client.sourceCalls).toEqual([]);
    expect(client.loadedWorlds).toEqual(['sandbox']);
    expect(screen.getByText(/Shared map r0$/)).toBeTruthy();
    expect(select().value).toBe('sandbox');
  });

  it('signs out from the screen and shows the visitor’s view', async () => {
    const client = open(WHO.builder(), [EMPTY_DSL, SANDBOX]);
    await home();
    await act(async () => fireEvent.click(button('Sign out')));
    expect(client.logouts).toBe(1);
    expect(screen.getByText('View only')).toBeTruthy();
  });
});

describe('moving between worlds with unsaved work (E10)', () => {
  const arrange = async (): Promise<void> => {
    fireEvent.click(button(/^Arrange$/));
    dragFields(48, 32);
    await waitFor(() => expect(screen.getByText(/Shared map r\d+ · unsaved changes/)).toBeTruthy());
  };

  it('keeps the unsaved work as the draft of the world it was made in, opens the other world, and offers the draft when coming back', async () => {
    const client = open(WHO.trusted(), [DSL, FILLED_SANDBOX]);
    await editor();
    await arrange();
    fireEvent.change(select(), { target: { value: 'sandbox' } });
    await waitFor(() => expect(client.loadedWorlds).toEqual(['dsl', 'sandbox']));
    await waitFor(() => expect(select().value).toBe('sandbox'));
    expect(JSON.parse(localStorage.getItem(draftKey('dsl')) ?? 'null')).toMatchObject({ world: 'dsl', baseRevision: 3 });
    expect(localStorage.getItem(draftKey('sandbox'))).toBeNull();
    expect(screen.queryByText(/unsaved work from an earlier visit/)).toBeNull();
    expect(screen.getByText(/^Shared map r3$/)).toBeTruthy();

    fireEvent.change(select(), { target: { value: 'dsl' } });
    await waitFor(() => expect(client.loadedWorlds).toEqual(['dsl', 'sandbox', 'dsl']));
    expect(await screen.findByText(/holds unsaved work from an earlier visit\. Restore it/)).toBeTruthy();
    expect(localStorage.getItem(LAST_WORLD_KEY)).toBe('dsl');
  });

  it('does not leave when the browser will not keep the unsaved work and the person says no; leaves when they say yes', async () => {
    const client = open(WHO.trusted(), [DSL, FILLED_SANDBOX]);
    await editor();
    await arrange();
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    try {
      fireEvent.change(select(), { target: { value: 'sandbox' } });
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(client.loadedWorlds).toEqual(['dsl']);
      expect(select().value).toBe('dsl');
      fireEvent.change(select(), { target: { value: 'sandbox' } });
      await waitFor(() => expect(client.loadedWorlds).toEqual(['dsl', 'sandbox']));
    } finally {
      setItem.mockRestore();
      confirm.mockRestore();
    }
  });

  it('goes to the "Open a map" screen when the chosen world has no map, where a builder can fill it', async () => {
    const client = open(WHO.builder());
    await editor();
    fireEvent.change(select(), { target: { value: 'sandbox' } });
    await home();
    expect(card('The Simulacrum').getByRole('button', { name: 'Load from source' })).toBeTruthy();
    expect(card('The DSL').getByRole('button', { name: 'Open' })).toBeTruthy();
    expect(client.loadedWorlds).toEqual(['dsl']);
  });

  it('cannot be switched while a save is running', async () => {
    let release: () => void = () => undefined;
    const client = open(WHO.trusted(), [DSL, FILLED_SANDBOX], {
      save: () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, revision: 4, saved: true, change: { added: 0, modified: 1, removed: 0 } });
        }),
    });
    await editor();
    await arrange();
    await act(async () => fireEvent.click(button(/Save to server/)));
    await act(async () => fireEvent.click(button(/^Save revision \d+$/)));
    expect(select().disabled).toBe(true);
    fireEvent.change(select(), { target: { value: 'sandbox' } });
    expect(client.loadedWorlds).toEqual(['dsl']);
    await act(async () => release());
    await waitFor(() => expect(select().disabled).toBe(false));
  });

  it('saves to the world it holds, whichever world that is', async () => {
    const client = open(WHO.trusted(), [DSL, FILLED_SANDBOX]);
    await editor();
    fireEvent.change(select(), { target: { value: 'sandbox' } });
    await waitFor(() => expect(select().value).toBe('sandbox'));
    await arrange();
    await act(async () => fireEvent.click(button(/Save to server/)));
    await act(async () => fireEvent.click(button(/^Save revision \d+$/)));
    expect(client.saves.map((s) => s.world)).toEqual(['sandbox']);
  });
});

describe('the empty editor points to the "Open a map" screen', () => {
  it('has a way back to the screen from an empty world, and the screen is what the page shows next', async () => {
    const client = open(WHO.builder(), [EMPTY_DSL, SANDBOX]);
    await home();
    client.shared = { ...client.shared, revision: 0, map: { ...client.shared.map, continents: [] } };
    await act(async () => fireEvent.click(card('The DSL').getByRole('button', { name: 'Start with an empty map instead' })));
    expect(await screen.findByRole('heading', { name: 'The audited file is empty' })).toBeTruthy();
    expect(screen.getByText(/This world has no map yet\./)).toBeTruthy();
    await act(async () => fireEvent.click(button('Open a map…')));
    await home();
  });

  it('says nothing about it on a host with no server', () => {
    render(<ServiceGate client={null} />);
    expect(screen.queryByText(/This world has no map yet/)).toBeNull();
  });
});

describe('a page that is left while it is still loading', () => {
  /** Holds one of the client's calls until the test lets it go, and counts the calls that follow it. */
  function held(step: 'whoami' | 'worlds' | 'load') {
    const client = scriptedClient({ who: WHO.trusted() });
    const seen = { whoami: 0, worlds: 0, load: 0 };
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const real = { whoami: client.whoami, worlds: client.worlds, load: client.load };
    client.whoami = async () => {
      seen.whoami += 1;
      if (step === 'whoami') await gate;
      return real.whoami();
    };
    client.worlds = async () => {
      seen.worlds += 1;
      if (step === 'worlds') await gate;
      return real.worlds();
    };
    client.load = async (world) => {
      seen.load += 1;
      if (step === 'load') await gate;
      return real.load(world);
    };
    return { client, seen, release };
  }

  it.each([
    ['whoami', { worlds: 0, load: 0 }],
    ['worlds', { worlds: 1, load: 0 }],
    ['load', { worlds: 1, load: 1 }],
  ] as const)('drops the answer of a slow %s and goes no further', async (step, expected) => {
    const { client, seen, release } = held(step);
    const view = render(<ServiceGate client={client} />);
    await waitFor(() => expect(seen[step]).toBe(1));
    view.unmount();
    await act(async () => release());
    expect({ worlds: seen.worlds, load: seen.load }).toEqual(expected);
    expect(localStorage.getItem(LAST_WORLD_KEY)).toBeNull();
  });
});

describe('publishing through the gate (E9, E10, E13)', () => {
  it('offers Publish on the DSL where the host allows it, publishes the saved revision, and offers it on no other world', async () => {
    const client = open(WHO.builder(), [{ ...DSL, publish: PUBLISH_ON }, FILLED_SANDBOX]);
    await editor();
    fireEvent.click(await screen.findByRole('button', { name: /^Publish…/ }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Publish The DSL' }));
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Publish' })));
    expect(client.sourceCalls).toEqual(['publish:dsl:3']);
    expect(await screen.findByText('Published r3')).toBeTruthy();

    await act(async () => fireEvent.change(select(), { target: { value: 'sandbox' } }));
    await waitFor(() => expect(select().value).toBe('sandbox'));
    await editor();
    expect(screen.queryByRole('button', { name: /^Publish…/ })).toBeNull();
    expect(screen.queryByText('Published r3')).toBeNull();
  });

  it('does not offer it on a host that left publishing off', async () => {
    open(WHO.builder(), [{ ...DSL, publish: { ...PUBLISH_ON, enabled: false } }, SANDBOX]);
    await editor();
    expect(screen.queryByRole('button', { name: /^Publish…/ })).toBeNull();
  });
});
