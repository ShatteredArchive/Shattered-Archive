import { useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { downloadText } from '../fileio';
import { WHO, goldenShared, reply, scriptedClient } from '../../testing/serviceFakes';
import { NeutralProvider, useNeutral } from '../state';
import { initialState } from '../store';
import ServiceGate from './ServiceGate';
import { draftKey, readDraft, writeDraft } from './draft';
import { diffMap } from './mapPatch';
import { ServiceBridge, useService, type ServiceCtx } from './serviceState';
import type { ScriptedClient } from '../../testing/serviceFakes';
import type { Failure, PublishOutcome, WhoAmI, WorldId } from './serviceClient';
import { LEGACY_DRAFT_KEY, LEGACY_HIDDEN_KEY } from './draft';

jest.mock('../fileio', () => ({ ...jest.requireActual('../fileio'), downloadText: jest.fn() }));
jest.mock('./mapPatch', () => {
  const actual = jest.requireActual('./mapPatch');
  return { ...actual, diffMap: jest.fn(actual.diffMap) };
});

const DRAFT_KEY = draftKey('dsl');

/** The bridge and the provider's guard, driven directly through their hooks (the UI paths are in ServiceGate.test.tsx). */

const META = { at: '2026-12-25' };
let ctx: ServiceCtx | null = null;
let neutral: ReturnType<typeof useNeutral> | null = null;

function Probe() {
  const service = useService();
  const current = useNeutral();
  useEffect(() => {
    ctx = service;
    neutral = current;
  });
  return <p role="note">{current.state.notice?.text ?? 'no notice'}</p>;
}

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}

const onSwitchWorld = jest.fn();
const onOpenHome = jest.fn();

function mount(who: WhoAmI, client: ScriptedClient = scriptedClient({ who }), storage: Storage = memoryStorage(), onWho: (w: WhoAmI) => void = () => undefined, world: WorldId = 'dsl') {
  const shared = client.shared;
  const initial = { ...initialState(shared.map, shared.log, shared.arranged), serviceRevision: shared.revision };
  render(
    <NeutralProvider initial={initial} who={who}>
      <ServiceBridge service={{ world, worlds: client.listed, onSwitchWorld, onOpenHome, who, onWho, client, storage }}>
        <Probe />
      </ServiceBridge>
    </NeutralProvider>,
  );
  return { client, storage };
}

beforeEach(() => {
  ctx = null;
  neutral = null;
  localStorage.clear();
  (downloadText as jest.Mock).mockClear();
});

describe('the provider turns an action the account may not do into a notice, and leaves the map alone', () => {
  it('a trusted account cannot accept a candidate', () => {
    mount(WHO.trusted());
    const before = neutral!.state.audited;
    act(() => neutral!.dispatch({ type: 'accept-room', id: 'r-gate', meta: META }));
    expect(screen.getByRole('note').textContent).toBe('Your account is not allowed to accept or reject candidates.');
    expect(neutral!.state.audited).toBe(before);
  });

  it('a viewer cannot arrange, and nobody can replace the shared map from a file', () => {
    mount(WHO.anonymous());
    const before = neutral!.state.arranged;
    act(() => neutral!.dispatch({ type: 'arrange-move', target: { level: 'area', id: 'a-fields' }, x: 5, y: 5, meta: META }));
    expect(screen.getByRole('note').textContent).toBe('Sign in to arrange the map.');
    expect(neutral!.state.arranged).toBe(before);
    act(() => neutral!.dispatch({ type: 'open-audited', map: goldenShared().map }));
    expect(screen.getByRole('note').textContent).toMatch(/not replaced or emptied/);
  });

  it('lets a trusted account arrange, and lets anyone look around', () => {
    mount(WHO.trusted());
    const before = neutral!.state.arranged;
    act(() => neutral!.dispatch({ type: 'focus', focus: { level: 'world' } }));
    act(() => neutral!.dispatch({ type: 'arrange-move', target: { level: 'area', id: 'a-fields' }, x: 5, y: 5, meta: META }));
    expect(neutral!.state.arranged).not.toBe(before);
    expect(neutral!.state.notice?.text).toBe('Moved 1 area.');
  });
});

describe('the bridge', () => {
  it('keeps its draft in the storage it was given, not in the browser’s', async () => {
    jest.useFakeTimers();
    try {
      const { storage } = mount(WHO.trusted());
      act(() => neutral!.dispatch({ type: 'arrange-move', target: { level: 'area', id: 'a-fields' }, x: 5, y: 5, meta: META }));
      await act(async () => {
        await jest.advanceTimersByTimeAsync(700);
      });
      expect(readDraft('dsl', storage)?.baseRevision).toBe(3);
      expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not write a draft for a viewer, who cannot have unsaved work', () => {
    const { storage } = mount(WHO.anonymous());
    expect(ctx?.dirty).toBe(false);
    expect(storage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('saving as a viewer does nothing and says why Save is closed', async () => {
    const { client } = mount(WHO.anonymous());
    expect(ctx?.saveBlocked).toBe('Sign in to edit rooms and links.');
    await act(async () => ctx!.save());
    expect(client.saves).toHaveLength(0);
  });

  it('counts from revision 0 when the state was never given one, in the draft and in the save', async () => {
    const who = WHO.trusted();
    const client = scriptedClient({ who });
    const s = client.shared;
    const storage = memoryStorage();
    render(
      <NeutralProvider initial={initialState(s.map, s.log, s.arranged)} who={who}>
        <ServiceBridge service={{ world: 'dsl', worlds: client.listed, onSwitchWorld, onOpenHome, who, onWho: () => undefined, client, storage }}>
          <Probe />
        </ServiceBridge>
      </NeutralProvider>,
    );
    expect(ctx?.revision).toBe(0);
    act(() => neutral!.dispatch({ type: 'arrange-move', target: { level: 'area', id: 'a-fields' }, x: 5, y: 5, meta: META }));
    fireEvent(window, new Event('pagehide'));
    expect(readDraft('dsl', storage)?.baseRevision).toBe(0);
    await act(async () => ctx!.save());
    expect(client.saves[0].baseRevision).toBe(0);
  });

  it('reports "Saving…" and "Loading…" as the reason while it is busy, and refuses a second reload meanwhile', async () => {
    const client = scriptedClient({ who: WHO.trusted() });
    let release: () => void = () => undefined;
    const real = client.load;
    client.load = () => new Promise((r) => (release = () => r(real())));
    mount(WHO.trusted(), client);
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = ctx!.reload();
    });
    await waitFor(() => expect(ctx?.busy).toBe('loading'));
    expect(ctx?.saveBlocked).toBe('Loading…');
    await act(async () => ctx!.reload()); // ignored: one is already running
    await act(async () => {
      release();
      await first;
    });
    expect(ctx?.busy).toBe('idle');
  });

  it('restoring a draft that is not there, or is stale, changes nothing; downloading without a draft downloads nothing', async () => {
    const s = goldenShared();
    writeDraft({ version: 1, world: 'dsl', baseRevision: 1, at: '2026-12-25T09:00:00.000Z', map: s.map, log: s.log, arranged: s.arranged }, localStorage);
    const storage = localStorage;
    mount(WHO.trusted(), scriptedClient({ who: WHO.trusted() }), storage);
    expect(ctx?.draftOffer?.stale).toBe(true);
    act(() => ctx!.restoreDraft());
    expect(ctx?.dirty).toBe(false);
    act(() => ctx!.discardDraft());
    expect(ctx?.draftOffer).toBeNull();
    act(() => ctx!.restoreDraft());
    act(() => ctx!.downloadDraft());
    expect(downloadText).not.toHaveBeenCalled();
  });

  describe('the draft keeps what changed, not the whole map (the browser holds a few megabytes, the DSL map is tens)', () => {
    const moveArea = (): void => act(() => neutral!.dispatch({ type: 'arrange-move', target: { level: 'area', id: 'a-fields' }, x: 5, y: 5, meta: META }));

    it('writes only the changes, far smaller than the map, and puts them back on the map it was made from', () => {
      const { storage } = mount(WHO.trusted());
      moveArea();
      const movedTo = neutral!.state.audited;
      fireEvent(window, new Event('pagehide'));
      const stored = storage.getItem(DRAFT_KEY) as string;
      expect(JSON.parse(stored).version).toBe(3);
      expect(stored.length).toBeLessThan(JSON.stringify(goldenShared().map).length);
      cleanup();
      mount(WHO.trusted(), undefined, storage);
      expect(ctx?.draftOffer).toMatchObject({ stale: false, draft: { version: 3 } });
      act(() => ctx!.restoreDraft());
      expect(neutral!.state.audited).toEqual(movedTo);
      expect(ctx?.dirty).toBe(true);
      expect(ctx?.draftOffer).toBeNull();
    });

    it('keeps the whole map when the change is one a patch cannot say', () => {
      (diffMap as jest.Mock).mockReturnValueOnce({ ok: false });
      const { storage } = mount(WHO.trusted());
      moveArea();
      fireEvent(window, new Event('pagehide'));
      const stored = JSON.parse(storage.getItem(DRAFT_KEY) as string);
      expect(stored.version).toBe(1);
      expect(stored.map.continents.length).toBeGreaterThan(0);
    });

    it('says so, and changes nothing, when the saved changes no longer fit the shared map', () => {
      const s = goldenShared();
      const room = s.map.continents[0].areas[0].subzones[0].rooms[0];
      const storage = memoryStorage();
      writeDraft({ version: 2, world: 'dsl', baseRevision: 3, at: '2026-12-26T09:00:00.000Z', patch: { continents: [], areas: [], subzones: [], rooms: [{ subzoneId: 's-missing', room: { ...room, id: 'r-nowhere' } }], links: [], typedLinks: [], removed: [] }, log: s.log, arranged: s.arranged }, storage);
      mount(WHO.trusted(), undefined, storage);
      expect(ctx?.draftOffer?.stale).toBe(false);
      act(() => ctx!.restoreDraft());
      expect(screen.getByRole('note').textContent).toMatch(/no longer fit the shared map/);
      expect(ctx?.dirty).toBe(false);
      expect(ctx?.draftOffer).not.toBeNull();
    });

    it('is downloaded as a whole map file on its own revision, and as the changes themselves on an older one', () => {
      const s = goldenShared();
      const storage = memoryStorage();
      const patch = { continents: [], areas: [], subzones: [], rooms: [], links: [], typedLinks: [], generatedAt: '2026-12-26' };
      writeDraft({ version: 2, world: 'dsl', baseRevision: 3, at: '2026-12-26T09:00:00.000Z', patch, log: s.log, arranged: s.arranged }, storage);
      mount(WHO.trusted(), undefined, storage);
      act(() => ctx!.downloadDraft());
      expect(JSON.parse((downloadText as jest.Mock).mock.calls[0][1])).toMatchObject({ generatedAt: '2026-12-26', version: expect.anything() });
      cleanup();
      (downloadText as jest.Mock).mockClear();
      writeDraft({ version: 2, world: 'dsl', baseRevision: 1, at: '2026-12-26T09:00:00.000Z', patch, log: s.log, arranged: s.arranged }, storage);
      mount(WHO.trusted(), undefined, storage);
      expect(ctx?.draftOffer?.stale).toBe(true);
      act(() => ctx!.downloadDraft());
      expect(JSON.parse((downloadText as jest.Mock).mock.calls[0][1])).toMatchObject({ world: 'dsl', baseRevision: 1, patch: { generatedAt: '2026-12-26' } });
    });
  });

  it('signing out keeps the unsaved work as a draft first, ends the session and reports the viewer', async () => {
    const onWho = jest.fn();
    const { client, storage } = mount(WHO.trusted(), undefined, undefined, onWho);
    act(() => neutral!.dispatch({ type: 'arrange-move', target: { level: 'area', id: 'a-fields' }, x: 5, y: 5, meta: META }));
    await act(async () => ctx!.signOut());
    expect(readDraft('dsl', storage)?.baseRevision).toBe(3);
    expect(client.logouts).toBe(1);
    expect(onWho).toHaveBeenCalledWith(expect.objectContaining({ signedIn: false, signInAvailable: true }));
  });

  it('a draft that cannot be kept at sign-out is not an error message (the page is being left)', async () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('full');
    };
    mount(WHO.trusted(), undefined, storage);
    act(() => neutral!.dispatch({ type: 'arrange-move', target: { level: 'area', id: 'a-fields' }, x: 5, y: 5, meta: META }));
    await act(async () => ctx!.signOut());
    expect(screen.getByRole('note').textContent).not.toMatch(/would not keep/);
  });
});

describe('publishing in the bridge (E10, E12)', () => {
  const ON = { enabled: true, publishedRevision: null, versionId: null, publishedAt: null };
  const builderMount = async (publish: typeof ON | undefined, extra: { who?: WhoAmI; revision?: number; onWho?: (w: WhoAmI) => void; opts?: Parameters<typeof scriptedClient>[0] } = {}) => {
    const who = extra.who ?? WHO.builder();
    const client = scriptedClient({ who, ...extra.opts });
    client.listed = client.listed.map((w) => (w.id === 'dsl' ? { ...w, ...(publish ? { publish } : {}) } : w));
    if (extra.revision !== undefined) client.shared = { ...client.shared, revision: extra.revision };
    mount(who, client, memoryStorage(), extra.onWho);
    await waitFor(() => expect(ctx?.flags.loaded).toBe(who.can.flag)); // the first flag read has settled
    return client;
  };
  const failure = (over: Partial<Failure>): Failure => ({ ok: false, kind: 'error', status: 500, message: 'Something went wrong.', ...over });

  it('says why Publish is closed, in the order that matters, and nothing when it is open', async () => {
    await builderMount(undefined);
    expect(ctx?.publishInfo).toBeNull();
    expect(ctx?.publishBlocked).toBe('This map cannot be published from here.');
    cleanup();
    await builderMount({ ...ON, enabled: false });
    expect(ctx?.publishBlocked).toBe('Publishing is not switched on for this server.');
    cleanup();
    await builderMount(ON, { who: WHO.trusted() });
    expect(ctx?.publishBlocked).toBe('Your account is not allowed to publish the map.');
    cleanup();
    await builderMount(ON, { who: WHO.anonymous() });
    expect(ctx?.publishBlocked).toBe('Sign in to publish the map.');
    cleanup();
    await builderMount(ON, { revision: 0 });
    expect(ctx?.publishBlocked).toBe('There is no saved map to publish.');
    cleanup();
    await builderMount({ ...ON, publishedRevision: 3 });
    expect(ctx?.publishBlocked).toBe('Revision 3 is already published.');
    cleanup();
    await builderMount({ ...ON, publishedRevision: 2 });
    expect(ctx?.publishBlocked).toBeNull();
  });

  it('is closed while there are unsaved changes, with the reason, and opens again once they are saved (E12)', async () => {
    const client = await builderMount(ON);
    expect(ctx?.publishBlocked).toBeNull();
    act(() => neutral!.dispatch({ type: 'edit-room', id: 'r-gate', edits: { title: 'The Big Gate' }, meta: META }));
    await waitFor(() => expect(ctx?.dirty).toBe(true));
    expect(ctx?.publishBlocked).toMatch(/^Save to server first/);
    const out = await act(async () => ctx!.publishNow());
    expect(out).toMatchObject({ ok: false, message: expect.stringMatching(/^Save to server first/) });
    expect(client.sourceCalls).toEqual([]);
    await act(async () => ctx!.save());
    await waitFor(() => expect(ctx?.dirty).toBe(false));
    expect(ctx?.publishBlocked).toBeNull();
  });

  it('is closed while a save or a load is running', async () => {
    const client = await builderMount(ON);
    let release: () => void = () => undefined;
    const real = client.load;
    client.load = () => new Promise((r) => (release = () => r(real())));
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = ctx!.reload();
    });
    await waitFor(() => expect(ctx?.busy).toBe('loading'));
    expect(ctx?.publishBlocked).toBe('Loading…');
    await act(async () => {
      release();
      await first;
    });
  });

  it('publishes the saved revision this page shows, keeps the marker and says what production waits for', async () => {
    const client = await builderMount(ON);
    const out = await act(async () => ctx!.publishNow());
    expect(out.ok).toBe(true);
    expect(client.sourceCalls).toEqual(['publish:dsl:3']);
    expect(ctx?.publishInfo).toEqual({ enabled: true, publishedRevision: 3, versionId: '0123456789abcdef', publishedAt: '2026-12-26T09:00:00.000Z' });
    expect(ctx?.publishBlocked).toBe('Revision 3 is already published.');
    expect(screen.getByRole('note').textContent).toBe("Published revision 3: 2 areas, 3 rooms. Production shows it after the owner's next deploy.");
    expect(ctx?.busy).toBe('idle');
  });

  it('says "1 area, 1 room" in the singular', async () => {
    await builderMount(ON, { opts: { publish: { ok: true, result: { revision: 3, versionId: 'abcdef0123456789', publishedAt: '2026-12-26T09:00:00.000Z', files: 1, counts: { areas: 1, rooms: 1 } } } } });
    await act(async () => ctx!.publishNow());
    expect(screen.getByRole('note').textContent).toMatch(/: 1 area, 1 room\./);
  });

  it('shows Saving… while the publish runs', async () => {
    let release: (o: PublishOutcome) => void = () => undefined;
    await builderMount(ON, { opts: { publish: () => new Promise<PublishOutcome>((r) => (release = r)) } });
    let pending: Promise<PublishOutcome> = Promise.resolve({ ok: false, kind: 'error', status: 0, message: '' });
    act(() => {
      pending = ctx!.publishNow();
    });
    await waitFor(() => expect(ctx?.busy).toBe('saving'));
    await act(async () => {
      release({ ok: true, result: { revision: 3, versionId: '0123456789abcdef', publishedAt: '2026-12-26T09:00:00.000Z', files: 2, counts: { areas: 2, rooms: 3 } } });
      await pending;
    });
    expect(ctx?.busy).toBe('idle');
  });

  it('gives a refusal back as it is and leaves the marker alone', async () => {
    await builderMount(ON, { opts: { publish: failure({ kind: 'stale', status: 409, code: 'stale-revision', revision: 4, message: 'The map changed since you saw it. Reload it, then publish.' }) } });
    const out = await act(async () => ctx!.publishNow());
    expect(out).toMatchObject({ ok: false, code: 'stale-revision', revision: 4 });
    expect(ctx?.publishInfo?.publishedRevision).toBeNull();
    expect(screen.getByRole('note').textContent).toBe('no notice');
  });

  it('learns from "already published" that this revision is out, and keeps the id it had', async () => {
    await builderMount({ ...ON, publishedRevision: 2, versionId: 'aaaaaaaaaaaaaaaa' }, { opts: { publish: failure({ kind: 'stale', status: 409, code: 'already-published', revision: 3 }) } });
    await act(async () => ctx!.publishNow());
    expect(ctx?.publishInfo).toMatchObject({ publishedRevision: 3, versionId: 'aaaaaaaaaaaaaaaa' });
    expect(ctx?.publishBlocked).toBe('Revision 3 is already published.');
  });

  it('does not change the marker for an "already published" answer that names no revision', async () => {
    await builderMount(ON, { opts: { publish: failure({ kind: 'stale', status: 409, code: 'already-published' }) } });
    await act(async () => ctx!.publishNow());
    expect(ctx?.publishInfo?.publishedRevision).toBeNull();
  });

  it('turns the page into the viewer\'s when the sign-in has ended', async () => {
    const onWho = jest.fn();
    await builderMount(ON, { onWho, opts: { publish: failure({ kind: 'unauthorized', status: 401, message: 'Sign in to do that.' }) } });
    await act(async () => ctx!.publishNow());
    expect(onWho).toHaveBeenCalledWith(expect.objectContaining({ signedIn: false }));
    expect(screen.getByRole('note').textContent).toBe('Your sign-in ended. Sign in again to carry on.');
  });
});

describe('the published folder, the release folder and the save summary (E19, E20, E21, E22, E24, E25)', () => {
  const ON = { enabled: true, publishedRevision: null, versionId: null, publishedAt: null };
  const folder = (state: 'current' | 'newer' | 'unknown' | 'empty' | 'unreadable') => ({ state, versionId: state === 'empty' ? null : 'aaaaaaaaaaaaaaaa', publishedAt: '2026-12-26' });
  const mountWith = async (publish: Record<string, unknown>, who: WhoAmI = WHO.builder(), opts: Parameters<typeof scriptedClient>[0] = {}) => {
    const client = scriptedClient({ who, ...opts });
    client.listed = client.listed.map((w) => (w.id === 'dsl' ? { ...w, publish: publish as never } : w));
    mount(who, client);
    await waitFor(() => expect(ctx?.flags.loaded).toBe(who.can.flag));
    return client;
  };
  const failure = (over: Partial<Failure>): Failure => ({ ok: false, kind: 'error', status: 500, message: 'Something went wrong.', ...over });
  const RELEASED = { ok: true as const, result: { revision: 3, versionId: 'bbbbbbbbbbbbbbbb', publishedAt: '2026-12-27T09:00:00.000Z', files: 2, counts: { areas: 2, rooms: 3 }, released: true } };

  it.each([
    ['a builder, newer', 'newer', WHO.builder(), 'The published map is newer than this copy, so publishing would replace newer data. A manager has to use Replace from source… first.'],
    ['a manager, newer', 'newer', WHO.manager(), 'The published map is newer than this copy, so publishing would replace newer data. Use Replace from source… first.'],
    ['a builder, unknown', 'unknown', WHO.builder(), 'This copy has not been checked against the published map, so publishing could replace newer data. A manager has to use Replace from source… first, once.'],
    ['a manager, unknown', 'unknown', WHO.manager(), 'This copy has not been checked against the published map, so publishing could replace newer data. Use Replace from source… first, once.'],
    ['a builder, unreadable', 'unreadable', WHO.builder(), 'The published map cannot be read, so nothing can be published. The host has to look at it.'],
  ] as const)('warns %s, and closes Publish with that reason', async (_name, state, who, text) => {
    await mountWith({ ...ON, folder: folder(state) }, who);
    expect(ctx?.publishFolderWarning).toBe(text);
    expect(ctx?.publishBlocked).toBe(text);
  });

  it.each(['current', 'empty'] as const)('says nothing about a %s folder, and an older server that sends no folder block says nothing either', async (state) => {
    await mountWith({ ...ON, folder: folder(state) });
    expect(ctx?.publishFolderWarning).toBeNull();
    expect(ctx?.publishBlocked).toBeNull();
    cleanup();
    await mountWith(ON);
    expect(ctx?.publishFolderWarning).toBeNull();
  });

  it('puts the folder warning after a running save and before unsaved changes in the reasons for a closed Publish', async () => {
    await mountWith({ ...ON, folder: folder('newer') });
    act(() => neutral!.dispatch({ type: 'edit-room', id: 'r-gate', edits: { title: 'The Big Gate' }, meta: META }));
    await waitFor(() => expect(ctx?.dirty).toBe(true));
    expect(ctx?.publishBlocked).toMatch(/^The published map is newer/);
  });

  it('after a publish that wrote the release folder too, says so and where to go next, and the folder is current', async () => {
    const client = await mountWith({ ...ON, folder: folder('empty'), release: true }, WHO.builder(), { publish: RELEASED });
    const out = await act(async () => ctx!.publishNow());
    expect(out.ok).toBe(true);
    expect(client.sourceCalls).toEqual(['publish:dsl:3']);
    expect(screen.getByRole('note').textContent).toBe('Published revision 3: 2 areas, 3 rooms, to the local site and the release folder. Commit the DSL repository and deploy it for production to show it.');
    expect(ctx?.publishInfo?.folder).toEqual({ state: 'current', versionId: 'bbbbbbbbbbbbbbbb', publishedAt: '2026-12-27' });
    expect(ctx?.publishInfo?.release).toBe(true);
  });

  it('a publish that finds the folder changed marks it newer and closes Publish (E19)', async () => {
    await mountWith({ ...ON, folder: folder('current') }, WHO.builder(), { publish: failure({ kind: 'stale', status: 409, code: 'folder-changed' }) });
    await act(async () => ctx!.publishNow());
    expect(ctx?.publishInfo?.folder).toMatchObject({ state: 'newer', versionId: 'aaaaaaaaaaaaaaaa' });
    expect(ctx?.publishFolderWarning).toMatch(/^The published map is newer/);
  });

  it('a world with no folder block stays without one when a publish finds the folder changed', async () => {
    await mountWith(ON, WHO.builder(), { publish: failure({ kind: 'stale', status: 409, code: 'folder-changed' }) });
    await act(async () => ctx!.publishNow());
    expect(ctx?.publishInfo?.folder).toEqual({ state: 'newer', versionId: null, publishedAt: null });
  });

  it('Replace from source makes the folder current again, and a copy with no folder block stays as it was (E25)', async () => {
    await mountWith({ ...ON, folder: folder('newer') }, WHO.manager());
    expect(ctx?.publishFolderWarning).not.toBeNull();
    await act(async () => ctx!.replaceFromSource(3));
    await waitFor(() => expect(ctx?.publishFolderWarning).toBeNull());
    expect(ctx?.publishInfo?.folder?.state).toBe('current');
    cleanup();
    await mountWith(ON, WHO.manager());
    await act(async () => ctx!.replaceFromSource(3));
    expect(ctx?.publishInfo?.folder).toBeUndefined();
  });

  it('counts what a save would send: the next revision, the changed entries, and whether the review decisions or the layout changed', async () => {
    mount(WHO.builder());
    expect(ctx!.saveSummary()).toEqual({ nextRevision: 4, changed: { continents: 0, areas: 0, subzones: 0, rooms: 0, links: 0 }, removed: 0, log: false, layout: false });
    act(() => neutral!.dispatch({ type: 'edit-room', id: 'r-gate', edits: { title: 'The Big Gate' }, meta: META }));
    await waitFor(() => expect(ctx?.dirty).toBe(true));
    expect(ctx!.saveSummary()).toMatchObject({ nextRevision: 4, changed: { rooms: 1, links: 0 }, log: true }); // an edit is logged as a decision
  });

  it('counts the first save of a map that has no revision yet as revision 1', () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const client = scriptedClient({ who: WHO.builder() });
    render(
      <NeutralProvider initial={initialState(client.shared.map)} who={WHO.builder()}>
        <ServiceBridge service={{ world: 'dsl', worlds: client.listed, onSwitchWorld, onOpenHome, who: WHO.builder(), onWho: () => undefined, client, storage: memoryStorage() }}>
          <Probe />
        </ServiceBridge>
      </NeutralProvider>,
    );
    expect(ctx!.saveSummary().nextRevision).toBe(1);
    errors.mockRestore();
  });

  it('says the changes cannot be itemised when the comparison cannot say', () => {
    mount(WHO.builder());
    (diffMap as jest.Mock).mockReturnValueOnce({ ok: false });
    expect(ctx!.saveSummary().changed).toBeNull();
  });
});

describe('flags in the bridge', () => {
  it('does not ask for flags for a viewer, and a refresh for a viewer asks for nothing', async () => {
    const { client } = mount(WHO.anonymous());
    await act(async () => ctx!.refreshFlags());
    expect(client.flagCalls).toEqual([]);
  });

  it('asks a trusted account for its own flags and a builder for the open queue, and refreshes on request', async () => {
    const trusted = mount(WHO.trusted());
    await waitFor(() => expect(trusted.client.flagCalls).toEqual(['list:dsl:all']));
    await act(async () => ctx!.refreshFlags());
    expect(trusted.client.flagCalls).toEqual(['list:dsl:all', 'list:dsl:all']);
  });

  it('drops a read that finishes after the page has gone', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const client = scriptedClient({ who: WHO.builder() });
    let answer: () => void = () => undefined;
    const real = client.flags;
    client.flags = (status) => new Promise((resolve) => (answer = () => resolve(real(status))));
    const { unmount } = render(
      <NeutralProvider initial={{ ...initialState(client.shared.map), serviceRevision: 3 }} who={WHO.builder()}>
        <ServiceBridge service={{ world: 'dsl', worlds: client.listed, onSwitchWorld, onOpenHome, who: WHO.builder(), onWho: () => undefined, client, storage: memoryStorage() }}>
          <Probe />
        </ServiceBridge>
      </NeutralProvider>,
    );
    unmount();
    await act(async () => answer());
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe('the gate leaves quietly and uses the page’s own fetch', () => {
  it('does not update anything when it is closed before the server answers', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const client = scriptedClient({ who: WHO.trusted() });
    let answer: (w: WhoAmI) => void = () => undefined;
    client.whoami = () => new Promise((r) => (answer = r));
    const { unmount } = render(<ServiceGate client={client} />);
    unmount();
    await act(async () => answer(WHO.trusted()));
    expect(client.loads).toBe(0);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('does not show the map when it is closed while the map is loading', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const client = scriptedClient({ who: WHO.trusted() });
    let finish: () => void = () => undefined;
    const real = client.load;
    client.load = () => new Promise((r) => (finish = () => r(real())));
    const { unmount } = render(<ServiceGate client={client} />);
    await waitFor(() => expect(typeof finish).toBe('function'));
    await act(async () => undefined);
    unmount();
    await act(async () => finish());
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('with no client given, asks the origin itself, and a page that is not the server is the browser-only Mapper', async () => {
    const original = (globalThis as { fetch?: unknown }).fetch;
    const fetchSpy = jest.fn(async () => reply(200, '<!doctype html>', 'text/html'));
    (globalThis as { fetch?: unknown }).fetch = fetchSpy;
    try {
      render(<ServiceGate />);
      expect(await screen.findByRole('heading', { name: 'The audited file is empty' })).toBeTruthy();
      expect(fetchSpy).toHaveBeenCalledWith('/api/whoami', expect.objectContaining({ credentials: 'same-origin' }));
    } finally {
      (globalThis as { fetch?: unknown }).fetch = original;
    }
  });

  it('with no client given and no fetch at all, is the browser-only Mapper without asking', () => {
    const original = (globalThis as { fetch?: unknown }).fetch;
    delete (globalThis as { fetch?: unknown }).fetch;
    try {
      render(<ServiceGate />);
      expect(screen.getByRole('heading', { name: 'The audited file is empty' })).toBeTruthy();
    } finally {
      (globalThis as { fetch?: unknown }).fetch = original;
    }
  });

  it('a signed-in account whose tier is unknown is shown as a plain user', async () => {
    render(<ServiceGate client={scriptedClient({ who: { ...WHO.noRole(), tier: null } })} />);
    await screen.findByRole('group', { name: 'Arrange' });
    expect(screen.getByText('(user)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  });
});

describe('one editor holds one world (E10, SETTINGS-11)', () => {
  const move = () => act(() => neutral!.dispatch({ type: 'arrange-move', target: { level: 'area', id: 'a-fields' }, x: 5, y: 5, meta: META }));

  it('says which world it holds', () => {
    mount(WHO.trusted(), undefined, undefined, undefined, 'sandbox');
    expect(ctx?.world).toBe('sandbox');
  });

  it('saves, reloads and reads flags for its own world only', async () => {
    const who = WHO.builder();
    const client = scriptedClient({ who });
    mount(who, client, memoryStorage(), undefined, 'sandbox');
    await waitFor(() => expect(client.flagCalls).toEqual(['list:sandbox:open']));
    move();
    await act(async () => ctx!.save());
    expect(client.saves.map((s) => s.world)).toEqual(['sandbox']);
    await act(async () => ctx!.reload());
    expect(client.loadedWorlds).toEqual(['sandbox']);
    expect(await ctx!.raiseFlag({ kind: 'room', id: 'r-gate' }, 'x')).toBeNull();
    expect(await ctx!.closeFlag('f1', 'dismissed', 'ok')).toBeNull();
    expect(client.flagCalls.filter((c) => !c.startsWith('list:')).sort()).toEqual(['create:sandbox:room:r-gate', 'resolve:sandbox:f1:dismissed']);
    expect(client.flagCalls.every((c) => c.includes(':sandbox:'))).toBe(true);
  });

  it('keeps its unsaved work under its own world’s key, and a draft of the other world is not offered', () => {
    const who = WHO.trusted();
    const storage = memoryStorage();
    mount(who, undefined, storage, undefined, 'dsl');
    move();
    fireEvent(window, new Event('pagehide'));
    expect(readDraft('dsl', storage)?.world).toBe('dsl');
    expect(readDraft('sandbox', storage)).toBeNull();

    cleanup();
    mount(who, scriptedClient({ who, shared: { ...goldenShared(), revision: 3 } }), storage, undefined, 'sandbox');
    expect(ctx?.draftOffer).toBeNull();
    expect(readDraft('dsl', storage)?.baseRevision).toBe(3);
  });

  it('offers the draft of its own world back', () => {
    const who = WHO.trusted();
    const storage = memoryStorage();
    mount(who, undefined, storage, undefined, 'dsl');
    move();
    fireEvent(window, new Event('pagehide'));
    cleanup();
    mount(who, undefined, storage, undefined, 'dsl');
    expect(ctx?.draftOffer).toMatchObject({ stale: false, draft: { world: 'dsl' } });
  });

  describe('the draft of the one-world editor', () => {
    const oldDraft = () => {
      const s = goldenShared();
      return JSON.stringify({ version: 1, baseRevision: 3, at: '2026-12-20T09:00:00.000Z', map: s.map, log: s.log, arranged: s.arranged });
    };

    it('is offered to be downloaded or hidden, never as either world’s draft', () => {
      const storage = memoryStorage();
      storage.setItem(LEGACY_DRAFT_KEY, oldDraft());
      mount(WHO.trusted(), undefined, storage);
      expect(ctx?.legacyDraft).toEqual({ at: '2026-12-20T09:00:00.000Z' });
      expect(ctx?.draftOffer).toBeNull();
    });

    it('downloads as an ordinary map file and stays in the browser', () => {
      const storage = memoryStorage();
      storage.setItem(LEGACY_DRAFT_KEY, oldDraft());
      mount(WHO.trusted(), undefined, storage);
      act(() => ctx!.downloadLegacyDraft());
      expect(downloadText).toHaveBeenCalledTimes(1);
      const [name, text] = (downloadText as jest.Mock).mock.calls[0] as [string, string];
      expect(name).toMatch(/^map-editor-draft-\d{4}-\d{2}-\d{2}\.json$/);
      expect(JSON.parse(text).continents).toBeDefined();
      expect(storage.getItem(LEGACY_DRAFT_KEY)).toBe(oldDraft());
    });

    it('stops being offered once hidden, and is not removed', () => {
      const storage = memoryStorage();
      storage.setItem(LEGACY_DRAFT_KEY, oldDraft());
      mount(WHO.trusted(), undefined, storage);
      act(() => ctx!.hideLegacyDraft());
      expect(ctx?.legacyDraft).toBeNull();
      expect(storage.getItem(LEGACY_DRAFT_KEY)).toBe(oldDraft());
      expect(storage.getItem(LEGACY_HIDDEN_KEY)).not.toBeNull();
      cleanup();
      mount(WHO.trusted(), undefined, storage);
      expect(ctx?.legacyDraft).toBeNull();
    });

    it('does nothing when there is none to download', () => {
      mount(WHO.trusted());
      expect(ctx?.legacyDraft).toBeNull();
      act(() => ctx!.downloadLegacyDraft());
      expect(downloadText).not.toHaveBeenCalled();
    });
  });
});
