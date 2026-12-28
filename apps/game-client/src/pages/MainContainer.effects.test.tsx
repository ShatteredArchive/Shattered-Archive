// MainContainer's effects: the connection event other services listen to, the plugin-config persist route, the terminal hand-off between shells,
// and the page's own subscriptions going away on unmount.
import {
  mockConn,
  mockPluginConnectionIds,
  mockPlugins,
  resetMainContainerHarness,
} from '../testing/mainContainerHarness';
import { act, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { DispatchEvent } from '../features/event-emitter/event-dispatcher';
import { HUD_THEME_CHANGED_EVENT, setHudThemeId } from '../features/hudLayout/hudThemeStore';
import { PLUGIN_CONFIG_PERSIST_EVENT } from '../features/plugins/pluginConfigPersist';
import { __resetSharedCommandLogForTests } from '../features/autoleveling/autoleveling-queue';
import { movementTracker } from '../features/movement/movementTracker';
import { MainContainer } from './MainContainer';

const CONNECTION_CHANGED = 'shatteredarchive:connection-changed';

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
}

beforeEach(() => {
  resetMainContainerHarness();
  window.localStorage.clear();
  setViewportWidth(1440);
});

async function renderPage() {
  const view = render(<MainContainer />);
  await screen.findByText('classic-shell');
  return view;
}

/** Watches one window event with a plain listener, outside the dispatcher's one-listener-per-key registry (EVENTBUS-01), and removes it afterwards. */
function observe(name: string) {
  const seen: Array<Record<string, unknown>> = [];
  const listener = (ev: Event) => seen.push((ev as CustomEvent).detail);
  window.addEventListener(name, listener);
  return { seen, stop: () => window.removeEventListener(name, listener) };
}

describe('MainContainer — the connection-changed event', () => {
  let observer: ReturnType<typeof observe>;
  beforeEach(() => {
    observer = observe(CONNECTION_CHANGED);
  });
  afterEach(() => observer.stop());

  const lastStoreId = () => mockPluginConnectionIds[mockPluginConnectionIds.length - 1];

  it('is emitted once on mount for the shared dsl-mud id while not connected, with the host and port the connection reports', async () => {
    await renderPage();

    expect(observer.seen).toEqual([{ connectionId: 'dsl-mud', host: '', port: 0 }]);
    // the stores keyed per connection were handed the same id in the same render (CONNLIFE-03)
    expect(observer.seen[0].connectionId).toBe(lastStoreId());
  });

  it('carries host:port for a custom server, the same id the per-connection stores use', async () => {
    mockConn.host = 'mud.example.com';
    mockConn.port = 4000;

    await renderPage();

    expect(observer.seen).toEqual([{ connectionId: 'mud.example.com:4000', host: 'mud.example.com', port: 4000 }]);
    expect(observer.seen[0].connectionId).toBe(lastStoreId());
  });

  it('keeps the dsl-mud id when connected to the DSL game, and still reports the real host and port', async () => {
    mockConn.host = 'dsl-mud.org';
    mockConn.port = 4000;

    await renderPage();

    expect(observer.seen).toEqual([{ connectionId: 'dsl-mud', host: 'dsl-mud.org', port: 4000 }]);
  });

  it('is emitted again when the host or port changes, and not when the page only re-renders', async () => {
    const view = await renderPage();
    expect(observer.seen).toHaveLength(1);

    view.rerender(<MainContainer />);
    expect(observer.seen).toHaveLength(1);

    mockConn.host = 'mud.example.com';
    mockConn.port = 4000;
    view.rerender(<MainContainer />);
    expect(observer.seen).toHaveLength(2);
    expect(observer.seen[1]).toEqual({ connectionId: 'mud.example.com:4000', host: 'mud.example.com', port: 4000 });
    expect(observer.seen[1].connectionId).toBe(lastStoreId());

    mockConn.port = 4001;
    view.rerender(<MainContainer />);
    expect(observer.seen).toHaveLength(3);
    expect(observer.seen[2].connectionId).toBe('mud.example.com:4001');
  });
});

describe('MainContainer — a plugin saving its own settings (the plugin-config-persist route)', () => {
  const persist = (payload: Record<string, unknown>) =>
    act(() => void DispatchEvent(PLUGIN_CONFIG_PERSIST_EVENT, payload));

  it('merges the patch onto the saved config: patch keys win, the other saved keys stay', async () => {
    mockPlugins.getInstallRecord.mockReturnValue({ userConfig: { a: 1, b: 2 } });
    await renderPage();

    persist({ pluginId: 'plugin-one', patch: { b: 3, c: 4 } });

    expect(mockPlugins.getInstallRecord).toHaveBeenCalledWith('plugin-one');
    expect(mockPlugins.updatePluginConfig).toHaveBeenCalledTimes(1);
    expect(mockPlugins.updatePluginConfig).toHaveBeenCalledWith('plugin-one', { a: 1, b: 3, c: 4 });
  });

  it('saves just the patch for a record that has no saved config yet', async () => {
    mockPlugins.getInstallRecord.mockReturnValue({});
    await renderPage();

    persist({ pluginId: 'plugin-one', patch: { b: 3 } });

    expect(mockPlugins.updatePluginConfig).toHaveBeenCalledWith('plugin-one', { b: 3 });
  });

  it('writes nothing for a plugin that is not installed', async () => {
    mockPlugins.getInstallRecord.mockReturnValue(undefined);
    await renderPage();

    persist({ pluginId: 'plugin-one', patch: { b: 3 } });

    expect(mockPlugins.getInstallRecord).toHaveBeenCalledWith('plugin-one');
    expect(mockPlugins.updatePluginConfig).not.toHaveBeenCalled();
  });

  it.each([
    ['no plugin id', { patch: { b: 3 } }],
    ['an empty plugin id', { pluginId: '', patch: { b: 3 } }],
    ['no patch', { pluginId: 'plugin-one' }],
  ])('ignores an event with %s without even looking the plugin up', async (_name, payload) => {
    mockPlugins.getInstallRecord.mockReturnValue({ userConfig: { a: 1 } });
    await renderPage();

    persist(payload);

    expect(mockPlugins.getInstallRecord).not.toHaveBeenCalled();
    expect(mockPlugins.updatePluginConfig).not.toHaveBeenCalled();
  });
});

describe('MainContainer — the window width while the page is open', () => {
  // MainContainer.test.tsx sets the width and dispatches `resize` BEFORE it renders, so the page's resize listener does not exist yet there;
  // these tests resize after the page is mounted, which is what actually runs the listener.
  const resizeTo = (width: number) =>
    act(() => {
      setViewportWidth(width);
      window.dispatchEvent(new Event('resize'));
    });

  it('switches to the narrow shell when the window is made narrow, and back when it is widened again', async () => {
    setHudThemeId('slate-amber');
    render(<MainContainer />);
    await screen.findByText('compact-shell');

    resizeTo(600);
    expect(await screen.findByText('compact-shell-narrow')).toBeInTheDocument();
    expect(screen.queryByText('compact-shell')).toBeNull();

    resizeTo(1440);
    expect(await screen.findByText('compact-shell')).toBeInTheDocument();
    expect(screen.queryByText('compact-shell-narrow')).toBeNull();
  });
});

describe('MainContainer — the theme-changed event', () => {
  it('switches the shell for an event that names a theme, and ignores one that names none', async () => {
    await renderPage();

    act(() => void DispatchEvent(HUD_THEME_CHANGED_EVENT, {}));
    expect(screen.getByText('classic-shell')).toBeInTheDocument();
    expect(screen.queryByText('compact-shell')).toBeNull();

    act(() => void DispatchEvent(HUD_THEME_CHANGED_EVENT, { id: 'slate-amber' }));
    expect(await screen.findByText('compact-shell')).toBeInTheDocument();
  });
});

describe('MainContainer — the terminal moves into whichever shell is showing', () => {
  it('puts the terminal inside the shell slot, and keeps the very same terminal node when another shell replaces it', async () => {
    await renderPage();
    const classicSlot = screen.getByText('classic-shell');
    const terminal = within(classicSlot).getByText('terminal-stub');

    act(() => setHudThemeId('slate-amber'));
    const compactSlot = await screen.findByText('compact-shell');

    expect(within(compactSlot).getByText('terminal-stub')).toBe(terminal);
    expect(screen.getAllByText('terminal-stub')).toHaveLength(1);
  });
});

describe('MainContainer — the movement tracker lag source', () => {
  afterEach(() => __resetSharedCommandLogForTests());

  it('gives the tracker the cast lag the game still has queued while mounted, and takes it away on unmount', async () => {
    const setAllowance = jest.spyOn(movementTracker, 'setBusyAllowance');
    try {
      const view = await renderPage();
      const source = setAllowance.mock.calls.map(([fn]) => fn).find((fn) => fn !== null) as () => number;
      expect(source).toEqual(expect.any(Function));
      expect(source()).toBe(0); // nothing queued

      // a cast sent by anything (a timer macro) is in the game's queue now
      act(() => void DispatchEvent('shatteredarchive:command-sent', { text: "c 'create food'" }));
      expect(source()).toBeGreaterThan(2000);

      view.unmount();
      expect(setAllowance).toHaveBeenLastCalledWith(null);
    } finally {
      setAllowance.mockRestore();
    }
  });
});

describe('MainContainer — what the page subscribes to goes away with it', () => {
  it('removes its resize and theme listeners and the plugin-config listener when unmounted', async () => {
    const add = jest.spyOn(window, 'addEventListener');
    const remove = jest.spyOn(window, 'removeEventListener');
    try {
      mockPlugins.getInstallRecord.mockReturnValue({ userConfig: { a: 1 } });
      const view = await renderPage();
      view.unmount();

      for (const name of ['resize', HUD_THEME_CHANGED_EVENT, PLUGIN_CONFIG_PERSIST_EVENT]) {
        const added = add.mock.calls.filter(([type]) => type === name).map(([, fn]) => fn);
        const removed = remove.mock.calls.filter(([type]) => type === name).map(([, fn]) => fn);
        expect(added.length).toBeGreaterThan(0);
        // every listener the page added under this name was taken off again
        expect(added.filter((fn) => !removed.includes(fn))).toEqual([]);
      }

      // and a plugin saving after the page is gone changes nothing
      act(() => void DispatchEvent(PLUGIN_CONFIG_PERSIST_EVENT, { pluginId: 'plugin-one', patch: { b: 3 } }));
      expect(mockPlugins.updatePluginConfig).not.toHaveBeenCalled();
    } finally {
      add.mockRestore();
      remove.mockRestore();
    }
  });
});
