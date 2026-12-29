import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { downloadText } from '../fileio';
import { useNeutral } from '../state';
import type { NoticeState } from '../store';
import { clearDraft, draftFileName, draftFileText, draftMap, hideLegacyDraft, offerDraft, readDraft, readLegacyDraft, writeDraft, type Draft, type DraftOffer } from './draft';
import type { MapFile } from '@shatteredarchive/shattered-maps-core';
import { diffMap } from './mapPatch';
import { reasonFor, type Capability } from './permissions';
import { anonymous, type DecideBody, type Flag, type FlagListOutcome, type FlagTarget, type PreviewOutcome, type SubmissionsOutcome, type PublishOutcome, type ReplaceOutcome, type ServiceClient, type WhoAmI, type WorldId, type WorldInfo, type WorldPublish } from './serviceClient';

/**
 * Service mode: the Mapper on the editor host, loaded from and saved to shattered-maps-server. The gate (ServiceGate.tsx) probes the
 * origin and loads the shared map; this bridge sits inside the neutral provider and owns what is specific to the service: who is
 * signed in, the revision the state was loaded as, whether there are unsaved changes, saving, reloading, and the draft that keeps
 * unsaved work across a reload or a sign-in (D8, E22). It works on ONE world, named by its props: the page remounts it for another
 * world, so the state, the draft and the flags it holds always belong to the world it was given.
 *
 * "Unsaved" means the audited file, the log or the seed record is no longer the very object that came from the server (or was last
 * saved): the reducer keeps those objects when nothing changed, so comparing them is enough and costs nothing on a large map.
 */

export interface ServiceProps {
  /** The world this editor holds (its map, its flags, its draft). */
  world: WorldId;
  /** Every world, as the server listed them when the page opened this one. */
  worlds: WorldInfo[];
  /** Another world was chosen: the page loads it and mounts a new editor (the bridge has already kept the unsaved work). */
  onSwitchWorld: (world: WorldId) => void;
  /** The "Open a map" screen was asked for. */
  onOpenHome: () => void;
  who: WhoAmI;
  /** Called when what the server says about the account changes (a sign-in that ran out, a sign-out). */
  onWho: (who: WhoAmI) => void;
  client: ServiceClient;
  storage?: Storage;
}

type Busy = 'idle' | 'saving' | 'loading';

/** The flags for review this account may see: its own for a trusted account, the open queue for a builder or higher. */
export interface FlagsState {
  items: Flag[];
  canReview: boolean;
  /** The first answer has come (so "none" can be told from "not asked yet"). */
  loaded: boolean;
  /** Why the list could not be read, or `null`. */
  error: string | null;
}

/** Unsaved work the one-world editor left in this browser. It belongs to no world, so it is only offered for download or to be hidden. */
export interface LegacyDraftOffer {
  at: string;
}

export interface ServiceCtx {
  world: WorldId;
  worlds: WorldInfo[];
  /** Moves to another world after the unsaved work here is kept as a draft; if the browser cannot keep it, asks first. */
  switchWorld: (world: WorldId) => void;
  /** Goes to the "Open a map" screen, the same way. */
  openHome: () => void;
  who: WhoAmI;
  revision: number;
  dirty: boolean;
  busy: Busy;
  /** Why Save to server is not possible now, or `null`. */
  saveBlocked: string | null;
  reasonFor: (capability: Capability) => string | null;
  save: () => Promise<void>;
  reload: () => Promise<void>;
  signOut: () => Promise<void>;
  signInUrl: string;
  draftOffer: DraftOffer | null;
  restoreDraft: () => void;
  discardDraft: () => void;
  downloadDraft: () => void;
  legacyDraft: LegacyDraftOffer | null;
  downloadLegacyDraft: () => void;
  /** Stops offering the old draft. It stays in the browser: nothing here deletes it. */
  hideLegacyDraft: () => void;
  flags: FlagsState;
  refreshFlags: () => Promise<void>;
  /** Flags `target` with a note; the server's refusal in its own words, or `null` when it worked. */
  raiseFlag: (target: FlagTarget, note: string) => Promise<string | null>;
  /** Closes an open flag (builder or higher); the server's refusal, or `null`. */
  closeFlag: (id: string, status: 'resolved' | 'dismissed', note: string) => Promise<string | null>;
  /** Player submissions waiting for review. */
  listSubmissions: () => Promise<SubmissionsOutcome>;
  /** Accepts or rejects one; after an accept the page holds the new saved map. The server's refusal, or `null`. */
  decideSubmission: (id: string, body: DecideBody) => Promise<string | null>;
  /** Reads this world's source again and says what replacing the shared copy with it would change. Writes nothing. */
  previewReplace: () => Promise<PreviewOutcome>;
  /** Replaces the shared copy with the source, as the preview at `baseRevision` described it, then loads the new copy into the page. The unsaved work here is kept as a draft first. */
  replaceFromSource: (baseRevision: number) => Promise<ReplaceOutcome>;
  /** What the world list said about publishing this world and what was last published from here, kept current by a publish. `null`: this world cannot be published. */
  publishInfo: WorldPublish | null;
  /** Why Publish is not possible now (the host has it off, unsaved changes, already published, ...), or `null`. */
  publishBlocked: string | null;
  /** Publishes the SAVED copy at the revision this page shows. The server's refusal comes back as it is. */
  publishNow: () => Promise<PublishOutcome>;
  /** Why the published map and this copy do not agree (a script published since, or nobody recorded what this copy was loaded from), or `null`. Shown beside Publish, because publishing would replace newer data. */
  publishFolderWarning: string | null;
  /** What Save to server would send, counted from the changes since the shared map was loaded. Computed when called, because it compares whole maps. */
  saveSummary: () => SaveSummary;
  /** Whether this account may remove an entry (`kind:id`): one the server says it added, or one not saved yet. */
  mine: Pick<ReadonlySet<string>, 'has'>;
}

/** The changes a save would store, for the confirm that comes before it. A count of `null` means the changes could not be itemised (they are still all saved). */
export interface SaveSummary {
  /** The revision the save would make. */
  nextRevision: number;
  changed: { continents: number; areas: number; subzones: number; rooms: number; links: number } | null;
  /** Entries that would be deleted. */
  removed: number;
  /** The review decisions or the arranged layout changed too. */
  log: boolean;
  layout: boolean;
}

const ServiceContext = createContext<ServiceCtx | null>(null);

/** `null` on every host without a server: components then behave as they always have. */
// eslint-disable-next-line react-refresh/only-export-components -- the hook lives beside its provider, like useNeutral
export function useService(): ServiceCtx | null {
  return useContext(ServiceContext);
}

const ok = (text: string): NoticeState => ({ tone: 'ok', text });
const bad = (text: string): NoticeState => ({ tone: 'error', text });
const today = (): string => new Date().toISOString().slice(0, 10);

/** Every entry of the saved map by the server's key, so that what is not saved yet can be told apart. */
function savedKeys(map: MapFile): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const c of map.continents) {
    keys.add(`continent:${c.id}`);
    for (const a of c.areas) {
      keys.add(`area:${a.id}`);
      for (const s of a.subzones) {
        keys.add(`subzone:${s.id}`);
        for (const r of s.rooms) keys.add(`room:${r.id}`);
      }
    }
  }
  for (const l of map.links) keys.add(`link:${l.id}`);
  for (const l of map.typedLinks ?? []) keys.add(`typed-link:${l.id}`);
  return keys;
}

export function ServiceBridge({ service, children }: { service: ServiceProps; children: ReactNode }) {
  const { state, dispatch } = useNeutral();
  const { world, worlds, who, client, onWho, onSwitchWorld, onOpenHome } = service;
  const storage = service.storage ?? window.localStorage;
  const revision = state.serviceRevision ?? 0;

  // what the server last had (the baseline for "unsaved"): state for rendering, mirrored in refs for the callbacks that run later
  const [server, setServer] = useState(() => ({ audited: state.audited, log: state.log, arranged: state.arranged }));
  const latest = useRef(state);
  const baseline = useRef(server);
  useEffect(() => {
    latest.current = state;
    baseline.current = server;
  });
  const dirty = state.audited !== server.audited || state.log !== server.log || state.arranged !== server.arranged;

  const [busy, setBusy] = useState<Busy>('idle');
  const [offer, setOffer] = useState<DraftOffer | null>(() => offerDraft(readDraft(world, storage), revision));
  const [legacy, setLegacy] = useState(() => readLegacyDraft(storage));

  /** Writes the draft now (not after the pause), for the moments it must exist: a failed save, a reload, leaving the page. `false` when there was unsaved work the browser would not keep. */
  const flushDraft = useCallback(
    (reportFailure = true): boolean => {
      const s = latest.current;
      const b = baseline.current;
      const unsaved = s.audited !== b.audited || s.log !== b.log || s.arranged !== b.arranged;
      if (!unsaved) return true;
      const common = { world, baseRevision: s.serviceRevision ?? 0, at: new Date().toISOString(), log: s.log, arranged: s.arranged };
      // only what changed is kept (the browser holds a few megabytes, the map can be tens); a change the patch cannot describe keeps the whole map
      const diff = diffMap(b.audited, s.audited);
      const draft: Draft = diff.ok ? { version: 3, ...common, patch: diff.patch } : { version: 1, ...common, map: s.audited };
      const kept = writeDraft(draft, storage);
      if (!kept && reportFailure) dispatch({ type: 'notice', notice: bad('The browser would not keep a copy of your unsaved changes (storage is full or unavailable). Save them to the server, or download the audited file, so they are not lost.') });
      return kept;
    },
    [dispatch, storage, world],
  );

  // while there are unsaved changes (and no older draft is waiting for an answer), keep a draft; the pause stops a drag from rewriting a large map on every step
  useEffect(() => {
    if (!dirty || offer || !who.signedIn) return;
    const timer = setTimeout(() => flushDraft(), 600);
    const hide = (): void => {
      clearTimeout(timer);
      flushDraft(false);
    };
    window.addEventListener('pagehide', hide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', hide);
    };
  }, [dirty, offer, who.signedIn, state.audited, state.log, state.arranged, flushDraft]);

  const blocked = useMemo((): string | null => {
    if (busy !== 'idle') return busy === 'saving' ? 'Saving…' : 'Loading…';
    if (!who.can.arrange && !who.can.edit && !who.can.accept) return reasonFor(who, 'edit');
    return dirty ? null : 'There is nothing to save: you have not changed anything since the shared map was loaded.';
  }, [busy, who, dirty]);

  const save = useCallback(async (): Promise<void> => {
    if (blocked !== null) return;
    const s = latest.current;
    const sent = { audited: s.audited, log: s.log, arranged: s.arranged };
    setBusy('saving');
    const out = await client.save(world, { baseRevision: s.serviceRevision ?? 0, map: sent.audited, log: sent.log, arranged: sent.arranged });
    setBusy('idle');
    if (out.ok) {
      setServer(sent);
      clearDraft(world, storage);
      dispatch({
        type: 'service-revision',
        revision: out.revision,
        notice: ok(out.saved ? `Saved to the server as revision ${out.revision}.` : 'The server already had exactly this, so nothing was stored.'),
      });
      return;
    }
    flushDraft(false); // whatever went wrong, the work is kept in this browser
    if (out.kind === 'unauthorized') {
      onWho(anonymous(who.signInAvailable));
      dispatch({ type: 'notice', notice: bad('Your sign-in ended. Your changes are kept in this browser: sign in again and they will be offered back.') });
    } else if (out.kind === 'stale') {
      dispatch({ type: 'notice', notice: bad('Somebody saved the map since you loaded it. Your changes are kept as a draft in this browser. Load the shared map again, then make them again (the draft can be downloaded).') });
    } else if (out.kind === 'network') {
      dispatch({ type: 'notice', notice: bad(out.message) });
    } else {
      dispatch({ type: 'notice', notice: bad(`${out.message} Nothing was lost: your changes are still here and kept in this browser.`) });
    }
  }, [blocked, client, dispatch, flushDraft, onWho, storage, who.signInAvailable, world]);

  const saveSummary = useCallback((): SaveSummary => {
    const s = latest.current;
    const b = baseline.current;
    const diff = diffMap(b.audited, s.audited);
    const p = diff.ok ? diff.patch : null;
    return {
      nextRevision: (s.serviceRevision ?? 0) + 1,
      changed: p ? { continents: p.continents.length, areas: p.areas.length, subzones: p.subzones.length, rooms: p.rooms.length, links: p.links.length + p.typedLinks.length } : null,
      removed: p ? p.removed.length : 0,
      log: s.log !== b.log,
      layout: s.arranged !== b.arranged,
    };
  }, []);

  // what the server says this account added, asked again whenever the revision or the account changes
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!who.can.delete) return;
    let live = true;
    void client.mine(world).then((keys) => {
      if (live) setAdded(new Set(keys));
    });
    return () => {
      live = false;
    };
  }, [client, world, who, revision]);
  const saved = useMemo(() => savedKeys(server.audited), [server.audited]);
  const mine = useMemo(() => ({ has: (key: string): boolean => added.has(key) || !saved.has(key) }), [added, saved]);

  const reload = useCallback(async (): Promise<void> => {
    if (busy !== 'idle') return;
    const s = latest.current;
    const b = baseline.current;
    const unsaved = s.audited !== b.audited || s.log !== b.log || s.arranged !== b.arranged;
    if (unsaved && !window.confirm('Load the shared map again? Your unsaved changes stay in this browser as a draft that you can download, but they are not applied to the new copy.')) return;
    setBusy('loading');
    const out = await client.load(world);
    setBusy('idle');
    if (!out.ok) {
      dispatch({ type: 'notice', notice: bad(out.message) });
      return;
    }
    flushDraft(false); // before the new copy replaces the state, so what was unsaved is not lost
    setServer({ audited: out.data.map, log: out.data.log, arranged: out.data.arranged });
    dispatch({ type: 'service-sync', map: out.data.map, log: out.data.log, arranged: out.data.arranged, revision: out.data.revision, notice: ok(`Loaded revision ${out.data.revision} of the shared map.`) });
    setOffer(offerDraft(readDraft(world, storage), out.data.revision));
  }, [busy, client, dispatch, flushDraft, storage, world]);

  /** Leaves this world's editor for `go`, once the unsaved work is kept (or the person says to lose it). */
  const leave = useCallback(
    (go: () => void): void => {
      if (busy !== 'idle') return;
      if (!flushDraft() && !window.confirm('The browser would not keep a copy of your unsaved changes. Leave anyway and lose them?')) return;
      go();
    },
    [busy, flushDraft],
  );
  const switchWorld = useCallback((next: WorldId): void => (next === world ? undefined : leave(() => onSwitchWorld(next))), [leave, onSwitchWorld, world]);
  const openHome = useCallback((): void => leave(onOpenHome), [leave, onOpenHome]);

  const signOut = useCallback(async (): Promise<void> => {
    flushDraft(false);
    await client.logout();
    onWho(anonymous(who.signInAvailable));
  }, [client, flushDraft, onWho, who.signInAvailable]);

  const restoreDraft = useCallback((): void => {
    if (!offer || offer.stale) return;
    const { draft } = offer;
    const map = draftMap(draft, baseline.current.audited);
    if (!map) {
      dispatch({ type: 'notice', notice: bad('The saved changes no longer fit the shared map, so they could not be put back. Download them, or discard them.') });
      return;
    }
    dispatch({ type: 'service-sync', map, log: draft.log, arranged: draft.arranged, revision: revision, notice: ok('Your unsaved changes are back. They are not saved to the server until you press Save to server.') });
    setOffer(null);
  }, [dispatch, offer, revision]);

  const discardDraft = useCallback((): void => {
    clearDraft(world, storage);
    setOffer(null);
  }, [storage, world]);

  const downloadDraft = useCallback((): void => {
    // a draft of changes can only be turned into a map on the revision it was made from
    if (offer) downloadText(draftFileName(today(), world), draftFileText(offer.draft, offer.stale ? null : baseline.current.audited));
  }, [offer, world]);

  const downloadLegacyDraft = useCallback((): void => {
    if (legacy) downloadText(draftFileName(today()), draftFileText(legacy, null));
  }, [legacy]);

  const hideLegacy = useCallback((): void => {
    hideLegacyDraft(storage);
    setLegacy(null);
  }, [storage]);

  const mayFlag = who.can.flag || who.can.reviewFlags;
  const reviewer = who.can.reviewFlags;
  const [flags, setFlags] = useState<FlagsState>({ items: [], canReview: false, loaded: false, error: null });
  const [published, setPublished] = useState<WorldPublish | null>(() => worlds.find((w) => w.id === world)?.publish ?? null);

  /** A refusal that means the sign-in is gone turns the page into the viewer's, as a failed save does. */
  const signedOut = useCallback(
    (kind: string): boolean => {
      if (kind !== 'unauthorized') return false;
      onWho(anonymous(who.signInAvailable));
      dispatch({ type: 'notice', notice: bad('Your sign-in ended. Sign in again to carry on.') });
      return true;
    },
    [dispatch, onWho, who.signInAvailable],
  );

  const applyFlags = useCallback(
    (out: FlagListOutcome): void => {
      if (out.ok) setFlags({ items: out.flags, canReview: out.canReview, loaded: true, error: null });
      else if (!signedOut(out.kind)) setFlags((was) => ({ ...was, loaded: true, error: out.message }));
    },
    [signedOut],
  );

  const refreshFlags = useCallback(async (): Promise<void> => {
    if (mayFlag) applyFlags(await client.flags(world, reviewer ? 'open' : 'all'));
  }, [applyFlags, client, mayFlag, reviewer, world]);

  // the first read, and again when the account changes; a read that finishes after the page moved on is dropped
  useEffect(() => {
    if (!mayFlag) return;
    let current = true;
    void client.flags(world, reviewer ? 'open' : 'all').then((out) => {
      if (current) applyFlags(out);
    });
    return () => {
      current = false;
    };
  }, [applyFlags, client, mayFlag, reviewer, world]);

  const raiseFlag = useCallback(
    async (target: FlagTarget, note: string): Promise<string | null> => {
      const out = await client.createFlag(world, target, note);
      if (!out.ok) return signedOut(out.kind) ? 'Your sign-in ended.' : out.message;
      dispatch({ type: 'notice', notice: ok('Flagged for review. A builder will look at it.') });
      await refreshFlags();
      return null;
    },
    [client, dispatch, refreshFlags, signedOut, world],
  );

  const closeFlag = useCallback(
    async (id: string, status: 'resolved' | 'dismissed', note: string): Promise<string | null> => {
      const out = await client.resolveFlag(world, id, status, note);
      if (!out.ok) return signedOut(out.kind) ? 'Your sign-in ended.' : out.message;
      dispatch({ type: 'notice', notice: ok(status === 'resolved' ? 'Flag marked resolved.' : 'Flag dismissed.') });
      await refreshFlags();
      return null;
    },
    [client, dispatch, refreshFlags, signedOut, world],
  );

  const listSubmissions = useCallback(async (): Promise<SubmissionsOutcome> => {
    const out = await client.submissions(world);
    if (!out.ok) signedOut(out.kind);
    return out;
  }, [client, signedOut, world]);

  const decideSubmission = useCallback(
    async (id: string, body: DecideBody): Promise<string | null> => {
      const out = await client.decideSubmission(world, id, body);
      if (!out.ok) return signedOut(out.kind) ? 'Your sign-in ended.' : out.message;
      // the server changed the saved map: the page must hold that copy before anything else is decided or saved
      if (out.added > 0 || out.revision !== body.baseRevision) await reload();
      dispatch({ type: 'notice', notice: ok(out.status === 'accepted' ? 'Accepted into the saved map. Publish to make it public.' : 'Rejected. The sender will see your reason.') });
      return null;
    },
    [client, dispatch, reload, signedOut, world],
  );

  const previewReplace = useCallback(async (): Promise<PreviewOutcome> => {
    const out = await client.previewReplace(world);
    if (!out.ok) signedOut(out.kind);
    return out;
  }, [client, signedOut, world]);

  const replaceFromSource = useCallback(
    async (baseRevision: number): Promise<ReplaceOutcome> => {
      if (busy !== 'idle') return { ok: false, kind: 'error', status: 0, message: 'A save or load is still running here. Wait for it to finish, then try again.' };
      flushDraft(false); // the new copy replaces the state below, so what was unsaved is kept first
      setBusy('loading');
      const out = await client.replaceFromSource(world, baseRevision);
      if (!out.ok) {
        setBusy('idle');
        signedOut(out.kind);
        return out;
      }
      const fresh = await client.load(world);
      setBusy('idle');
      const { result } = out;
      const closed = result.flags.closing === 0 ? '' : ` ${result.flags.closing} flag${result.flags.closing === 1 ? ' was' : 's were'} closed.`;
      if (!fresh.ok) {
        dispatch({ type: 'notice', notice: bad(`The map was replaced from its source as revision ${result.revision}, but the new copy could not be loaded: ${fresh.message} Use Reload from server.`) });
        return out;
      }
      setServer({ audited: fresh.data.map, log: fresh.data.log, arranged: fresh.data.arranged });
      // the copy was just built from the folder as the server read it: it agrees with the published map again (E25)
      setPublished((was) => (was?.folder ? { ...was, folder: { ...was.folder, state: 'current' } } : was));
      dispatch({
        type: 'service-sync',
        map: fresh.data.map,
        log: fresh.data.log,
        arranged: fresh.data.arranged,
        revision: fresh.data.revision,
        notice: ok(`Replaced from source as revision ${fresh.data.revision}: ${result.counts.areas} area${result.counts.areas === 1 ? '' : 's'}, ${result.counts.rooms} room${result.counts.rooms === 1 ? '' : 's'}.${closed}`),
      });
      setOffer(offerDraft(readDraft(world, storage), fresh.data.revision));
      void refreshFlags();
      return out;
    },
    [busy, client, dispatch, flushDraft, refreshFlags, signedOut, storage, world],
  );

  /** The published map must never be replaced by an older copy: a folder that changed since this copy was loaded closes Publish and says how to go on (E19, E20, E25). */
  const publishFolderWarning = useMemo((): string | null => {
    const state = published?.folder?.state;
    if (state === 'newer' || state === 'unknown') {
      const way = who.can.replace ? 'Use Replace from source… first' : 'A manager has to use Replace from source… first';
      return state === 'newer'
        ? `The published map is newer than this copy, so publishing would replace newer data. ${way}.`
        : `This copy has not been checked against the published map, so publishing could replace newer data. ${way}, once.`;
    }
    return state === 'unreadable' ? 'The published map cannot be read, so nothing can be published. The host has to look at it.' : null;
  }, [published, who.can.replace]);

  /** Publishing writes the server's SAVED copy, so what this page holds must be saved first (E12). */
  const publishBlocked = useMemo((): string | null => {
    if (published === null) return 'This map cannot be published from here.';
    if (!published.enabled) return 'Publishing is not switched on for this server.';
    if (!who.can.publish) return reasonFor(who, 'publish');
    if (busy !== 'idle') return busy === 'saving' ? 'Saving…' : 'Loading…';
    if (publishFolderWarning !== null) return publishFolderWarning;
    if (dirty) return 'Save to server first: publishing writes the saved map, not what is on this page.';
    if (revision === 0) return 'There is no saved map to publish.';
    if (published.publishedRevision === revision) return `Revision ${revision} is already published.`;
    return null;
  }, [published, who, busy, dirty, revision, publishFolderWarning]);

  const publishNow = useCallback(async (): Promise<PublishOutcome> => {
    if (publishBlocked !== null) return { ok: false, kind: 'error', status: 0, message: publishBlocked };
    const was = published as WorldPublish; // a world with no publish block is blocked above
    setBusy('saving');
    const out = await client.publishWorld(world, revision);
    setBusy('idle');
    if (out.ok) {
      const { result } = out;
      // what was just written is the folder's newest set, and this copy is the one that wrote it
      const folder = was.folder ? { state: 'current' as const, versionId: result.versionId, publishedAt: result.publishedAt.slice(0, 10) } : undefined;
      setPublished({ ...was, publishedRevision: result.revision, versionId: result.versionId, publishedAt: result.publishedAt, ...(folder ? { folder } : {}) });
      const counts = `${result.counts.areas} area${result.counts.areas === 1 ? '' : 's'}, ${result.counts.rooms} room${result.counts.rooms === 1 ? '' : 's'}`;
      const where = result.released ? `${counts}, to the local site and the release folder. Commit the DSL repository and deploy it for production to show it.` : `${counts}. Production shows it after the owner's next deploy.`;
      dispatch({ type: 'notice', notice: ok(`Published revision ${result.revision}: ${where}`) });
      return out;
    }
    signedOut(out.kind);
    // the server says this revision is out already: the marker was behind
    if (out.code === 'already-published' && out.revision !== undefined) setPublished({ ...was, publishedRevision: out.revision });
    // the server says the folder holds a set this copy does not know: the page's view was behind (Publish was open, so the folder was not unknown)
    if (out.code === 'folder-changed') setPublished({ ...was, folder: { state: 'newer', versionId: was.folder?.versionId ?? null, publishedAt: was.folder?.publishedAt ?? null } });
    return out;
  }, [publishBlocked, published, client, world, revision, dispatch, signedOut]);

  const value = useMemo<ServiceCtx>(
    () => ({
      world,
      worlds,
      switchWorld,
      openHome,
      who,
      revision,
      dirty,
      busy,
      saveBlocked: blocked,
      reasonFor: (capability) => reasonFor(who, capability),
      save,
      reload,
      signOut,
      signInUrl: client.signInUrl,
      draftOffer: offer,
      restoreDraft,
      discardDraft,
      downloadDraft,
      legacyDraft: legacy ? { at: legacy.at } : null,
      downloadLegacyDraft,
      hideLegacyDraft: hideLegacy,
      flags,
      refreshFlags,
      raiseFlag,
      closeFlag,
      listSubmissions,
      decideSubmission,
      previewReplace,
      replaceFromSource,
      publishInfo: published,
      publishBlocked,
      publishNow,
      publishFolderWarning,
      saveSummary,
      mine,
    }),
    [world, worlds, switchWorld, openHome, who, revision, dirty, busy, blocked, save, reload, signOut, client.signInUrl, offer, restoreDraft, discardDraft, downloadDraft, legacy, downloadLegacyDraft, hideLegacy, flags, refreshFlags, raiseFlag, closeFlag, listSubmissions, decideSubmission, previewReplace, replaceFromSource, published, publishBlocked, publishNow, publishFolderWarning, saveSummary, mine],
  );

  return <ServiceContext.Provider value={value}>{children}</ServiceContext.Provider>;
}
