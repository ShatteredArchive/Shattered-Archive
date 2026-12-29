import { readNamedRoute, readSubmission, type MapSubmission, type NamedRoute, type SubmissionEdits } from '@shatteredarchive/shattered-maps-core';
import { validateMapFile, type MapFile } from '@shatteredarchive/shattered-maps-core';
import type { PositionSnapshot } from '../arrange';
import { parseArranged, parseLog } from '../persist';
import type { ReviewLog } from '../review';

/**
 * The editor's side of shattered-maps-server (docs/shattered-maps/map-editor-server.md). Same-origin calls only: on the editor host the
 * server answers under /api, and on any other host (maps., a static copy, a developer's vite) the probe finds no server and the Mapper
 * stays what it always was: a browser-only tool (edge case E21).
 *
 * Two worlds (the DSL and the Simulacrum) each have their own shared copy, flag queue and source; every call about a map or a flag names its
 * world, and the world list says which are empty and which can be loaded from their source (docs/shattered-maps/map-editor-server.md).
 *
 * The server decides what the account may do and answers it in `whoami`; this file carries no copy of the permission table, and a refused
 * write is reported with the server's own words, never retried or worked around.
 */

/** The worlds the server holds, by the ids it uses. The list is closed: an id from anywhere else (storage, a URL) is checked against it. */
export const WORLD_IDS = ['dsl', 'sandbox'] as const;
export type WorldId = (typeof WORLD_IDS)[number];
export const isWorldId = (value: unknown): value is WorldId => typeof value === 'string' && (WORLD_IDS as readonly string[]).includes(value);

export interface Capabilities {
  arrange: boolean;
  edit: boolean;
  flag: boolean;
  reviewFlags: boolean;
  accept: boolean;
  create: boolean;
  /** Fill an empty world from its source (builder or higher). */
  load: boolean;
  /** Replace a filled world with a fresh read of its source (manager or higher). */
  replace: boolean;
  /** Publish the saved copy into the site's published folder (builder or higher); only where the host switched it on, which the world list says. */
  publish: boolean;
  /** Remove what this account added (builder or higher). */
  delete: boolean;
}

/** Where a world's first copy comes from. */
export type SourceKind = 'published-folder' | 'builder-areas';
export interface MapCounts {
  areas: number;
  rooms: number;
}
/** One world as `GET /api/worlds` lists it. Anonymous: no path, URL or withhold list ever appears here. */
export interface WorldInfo {
  id: WorldId;
  name: string;
  sourceKind: SourceKind;
  /** The server has a source set up for this world. */
  configured: boolean;
  /** `null` when the stored copy cannot be read. */
  revision: number | null;
  empty: boolean;
  unreadable: boolean;
  savedAt: string | null;
  counts: MapCounts;
  /** The DSL only: whether the host lets the editor publish it, and what was last published from here. */
  publish?: WorldPublish;
}
/** `publishedRevision`, `versionId` and `publishedAt` are all null for a world never published from here. */
export interface WorldPublish {
  enabled: boolean;
  publishedRevision: number | null;
  versionId: string | null;
  publishedAt: string | null;
  /** How the published folder compares with the set this copy was last aligned with. Only while publishing is on, and only from a server that says it. */
  folder?: PublishedFolder;
  /** A publish also writes the repository's release folder. Only while publishing is on. */
  release?: boolean;
}
/** `current`: publish is safe. `newer`: a script published since, so a publish would replace newer data. `unknown`: no record of what this copy was loaded from. `empty` and `unreadable`: nothing, or something unreadable, in the folder. */
export type FolderState = 'current' | 'newer' | 'unknown' | 'empty' | 'unreadable';
export interface PublishedFolder {
  state: FolderState;
  versionId: string | null;
  publishedAt: string | null;
}
export type WorldsOutcome = { ok: true; worlds: WorldInfo[] } | Failure;

/** What a replace changes, counted by kind with the first few named (the same numbers on the preview and on the result). */
export interface RefCounts {
  total: number;
  byKind: Record<string, number>;
  examples: { kind: string; id: string }[];
}
export interface PlanNumbers {
  added: RefCounts;
  modified: RefCounts;
  removed: RefCounts;
  arrangedLost: number;
  logKept: number;
  flags: { open: number; kept: number; closing: number; closingList: { id: string; target: FlagTarget }[] };
}
export interface ReplacePreview extends PlanNumbers {
  baseRevision: number;
  source: MapCounts;
  current: MapCounts;
  withheld: string[];
}
export interface ReplaceResult extends PlanNumbers {
  revision: number;
  savedAt: string | null;
  counts: MapCounts;
  withheld: string[];
}
/** What a Load from source stored. */
export interface LoadedFromSource {
  revision: number;
  savedAt: string | null;
  counts: MapCounts;
  withheld: string[];
}
export type LoadSourceOutcome = { ok: true; result: LoadedFromSource } | Failure;
export type PreviewOutcome = { ok: true; preview: ReplacePreview } | Failure;
export type ReplaceOutcome = { ok: true; result: ReplaceResult } | Failure;

/** What a publish wrote, as the server answers it (the folder is never in it). */
export interface PublishResult {
  revision: number;
  versionId: string;
  publishedAt: string;
  files: number;
  counts: MapCounts;
  /** The release folder was written too. */
  released: boolean;
}
export type PublishOutcome = { ok: true; result: PublishResult } | Failure;

export interface WhoAmI {
  signedIn: boolean;
  username: string | null;
  tier: string | null;
  can: Capabilities;
  signInAvailable: boolean;
  /** A sign-in was sent but the hub did not answer, so nothing can be saved right now. */
  hubUnavailable: boolean;
  /** The server's roles file cannot be read: every write waits. */
  rolesLocked: boolean;
  /** The host allows positions between cells (`FREE_PLACEMENT`). Only the host says so: the editor never turns it on itself. */
  freePlacement: boolean;
}

export interface SharedMap {
  revision: number;
  savedAt: string | null;
  map: MapFile;
  log: ReviewLog;
  arranged: PositionSnapshot;
}

export type LoadResult = { ok: true; data: SharedMap } | { ok: false; message: string };

export interface SaveBody {
  baseRevision: number;
  map: MapFile;
  log: ReviewLog;
  arranged: PositionSnapshot;
}

export type FailureKind = 'unauthorized' | 'forbidden' | 'stale' | 'too-large' | 'invalid' | 'unavailable' | 'network' | 'error';

export interface Failure {
  ok: false;
  kind: FailureKind;
  status: number;
  message: string;
  /** The server's current revision, for a stale save. */
  revision?: number;
  /** The tier the change needs, for a refused one. */
  needs?: string;
  /** The server's short reason (`not-empty`, `source-not-configured`, `stale-revision`...), for a caller that must tell two refusals of one kind apart. */
  code?: string;
}

export type FlagStatus = 'open' | 'resolved' | 'dismissed';
export interface FlagTarget {
  kind: 'room' | 'link';
  id: string;
}
/** A flag as the server presents it: usernames, never account ids, and `mine` to tell your own. */
export interface Flag {
  id: string;
  target: FlagTarget;
  note: string;
  by: string;
  at: string;
  status: FlagStatus;
  mine: boolean;
  resolution?: { by: string; at: string; note: string };
}
export type FlagListOutcome = { ok: true; flags: Flag[]; canReview: boolean } | Failure;
export type FlagOutcome = { ok: true; flag: Flag } | Failure;
/** The longest note the server takes (it says so too; this only stops a person typing past it). */
export const FLAG_NOTE_MAX = 500;

export type SaveOutcome = { ok: true; revision: number; saved: boolean; change: { added: number; modified: number; removed: number } } | Failure;

export interface ServiceClient {
  /** `null` when there is no server behind this origin (any answer that is not the server's JSON). */
  whoami(): Promise<WhoAmI | null>;
  /** The worlds, with which are empty and which have a source. Anyone may ask. */
  worlds(): Promise<WorldsOutcome>;
  load(world: WorldId): Promise<LoadResult>;
  save(world: WorldId, body: SaveBody): Promise<SaveOutcome>;
  /** Fills an EMPTY world from its source (builder or higher); a world that already has a copy answers `not-empty`. */
  loadFromSource(world: WorldId): Promise<LoadSourceOutcome>;
  /** What replacing the world's copy with a fresh read of its source would do. Stores nothing (manager or higher). */
  previewReplace(world: WorldId): Promise<PreviewOutcome>;
  /** Replaces the copy, if it is still at `baseRevision` (the one the preview was made from). */
  replaceFromSource(world: WorldId, baseRevision: number): Promise<ReplaceOutcome>;
  /** Publishes the world's SAVED copy (builder or higher, where the host allows it) if it is still at `baseRevision`. */
  publishWorld(world: WorldId, baseRevision: number): Promise<PublishOutcome>;
  /** The keys (`kind:id`) of the entries this account added; empty when the server does not say. */
  mine(world: WorldId): Promise<string[]>;
  logout(): Promise<boolean>;
  /** Flags for review: a trusted account sees its own, a builder or higher the queue. */
  flags(world: WorldId, status: FlagStatus | 'all'): Promise<FlagListOutcome>;
  createFlag(world: WorldId, target: FlagTarget, note: string): Promise<FlagOutcome>;
  resolveFlag(world: WorldId, id: string, status: 'resolved' | 'dismissed', note: string): Promise<FlagOutcome>;
  /** Player submissions waiting for review (builder or higher). A server that takes none answers 404 `no-submissions`. */
  submissions(world: WorldId): Promise<SubmissionsOutcome>;
  /** Accepts the named items (all or none) or, with none, rejects the submission. */
  decideSubmission(world: WorldId, id: string, body: DecideBody): Promise<DecideOutcome>;
  /** Where the browser goes to sign in; the hub sends it back to the page. */
  readonly signInUrl: string;
}

/** One player submission waiting for review. */
export interface PendingSubmission {
  id: string;
  /** A code for the sender; never an account. */
  submitter: string;
  createdAt: string;
  submission: MapSubmission;
}
export interface SubmissionQueueData {
  revision: number;
  /** The published named routes, for comparing a correction with what it corrects. */
  routes: NamedRoute[];
  submissions: PendingSubmission[];
  unreadable: string[];
}
export type SubmissionsOutcome = ({ ok: true } & SubmissionQueueData) | Failure;
export interface DecideBody {
  baseRevision: number;
  accept: string[];
  edits: SubmissionEdits;
  reason: string;
}
export type DecideOutcome = { ok: true; status: 'accepted' | 'rejected'; revision: number; added: number } | Failure;

/** The review queue as the server answers it, or `null` when it is not one: a submission that does not read is not half shown. */
export function readSubmissionQueue(raw: unknown): SubmissionQueueData | null {
  if (!isObject(raw) || !Number.isInteger(raw.revision) || !Array.isArray(raw.routes) || !Array.isArray(raw.submissions) || !Array.isArray(raw.unreadable)) return null;
  const routes: NamedRoute[] = [];
  for (const entry of raw.routes) {
    const read = readNamedRoute(entry);
    if (!read.ok) return null;
    routes.push(read.value);
  }
  const submissions: PendingSubmission[] = [];
  for (const entry of raw.submissions) {
    if (!isObject(entry) || typeof entry.id !== 'string' || typeof entry.submitter !== 'string' || typeof entry.createdAt !== 'string') return null;
    const read = readSubmission(entry.submission);
    if (!read.ok) return null;
    submissions.push({ id: entry.id, submitter: entry.submitter, createdAt: entry.createdAt, submission: read.value });
  }
  return { revision: raw.revision as number, routes, submissions, unreadable: raw.unreadable.filter((n): n is string => typeof n === 'string') };
}

export const REQUESTED_WITH = { 'X-Requested-With': 'shattered-maps' } as const;
export const DEFAULT_TIMEOUT_MS = 4000;
/** A save carries the whole map, so it gets longer than a probe. */
export const SAVE_TIMEOUT_MS = 120000;
/** A load or replace from a source waits for the server to read it (the server's own deadline is shorter than this). */
export const SOURCE_TIMEOUT_MS = 120000;

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function readCapabilities(raw: unknown): Capabilities | null {
  if (!isObject(raw)) return null;
  const keys = ['arrange', 'edit', 'flag', 'reviewFlags', 'accept', 'create', 'load', 'replace'] as const;
  // a server that does not know Publish or Delete yet is still this server: it just cannot do them
  const out = { publish: raw.publish === true, delete: raw.delete === true } as Capabilities;
  for (const k of keys) {
    if (typeof raw[k] !== 'boolean') return null;
    out[k] = raw[k];
  }
  return out;
}

/** The server's `whoami` answer, or `null` if it is not one (so a page that merely answers 200 is not taken for the server). */
export function readWhoAmI(raw: unknown): WhoAmI | null {
  if (!isObject(raw) || typeof raw.signedIn !== 'boolean' || typeof raw.signInAvailable !== 'boolean') return null;
  const can = readCapabilities(raw.can);
  if (!can) return null;
  return {
    signedIn: raw.signedIn,
    username: typeof raw.username === 'string' ? raw.username : null,
    tier: typeof raw.tier === 'string' ? raw.tier : null,
    can,
    signInAvailable: raw.signInAvailable,
    hubUnavailable: raw.hubUnavailable === true,
    rolesLocked: raw.rolesLocked === true,
    freePlacement: raw.freePlacement === true,
  };
}

/** What a signed-out visitor is: the same shape the server gives, with nothing allowed. */
export const anonymous = (signInAvailable: boolean): WhoAmI => ({
  signedIn: false,
  username: null,
  tier: null,
  can: { arrange: false, edit: false, flag: false, reviewFlags: false, accept: false, create: false, load: false, replace: false, publish: false, delete: false },
  signInAvailable,
  hubUnavailable: false,
  rolesLocked: false,
  freePlacement: false,
});

/** The shared document as `GET /api/map` sends it, or the reason it cannot be used. */
export function readSharedMap(raw: unknown): LoadResult {
  if (!isObject(raw) || !Number.isInteger(raw.revision) || (raw.revision as number) < 0) return { ok: false, message: 'The server sent something that is not the shared map.' };
  const verdict = validateMapFile(raw.map);
  if (!verdict.ok) return { ok: false, message: `The shared map is not valid: ${verdict.errors.slice(0, 2).join(' ')}` };
  return {
    ok: true,
    data: {
      revision: raw.revision as number,
      savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : null,
      map: verdict.map,
      log: parseLog(raw.log),
      arranged: parseArranged(raw.arranged),
    },
  };
}

/** One flag from the server's JSON, or `null` when it is not one. */
export function readFlag(raw: unknown): Flag | null {
  if (!isObject(raw) || !isObject(raw.target)) return null;
  const { target } = raw;
  if ((target.kind !== 'room' && target.kind !== 'link') || typeof target.id !== 'string') return null;
  if (typeof raw.id !== 'string' || typeof raw.note !== 'string' || typeof raw.by !== 'string' || typeof raw.at !== 'string' || typeof raw.mine !== 'boolean') return null;
  if (raw.status !== 'open' && raw.status !== 'resolved' && raw.status !== 'dismissed') return null;
  const flag: Flag = { id: raw.id, target: { kind: target.kind, id: target.id }, note: raw.note, by: raw.by, at: raw.at, status: raw.status, mine: raw.mine };
  const r = raw.resolution;
  if (isObject(r) && typeof r.by === 'string' && typeof r.at === 'string' && typeof r.note === 'string') flag.resolution = { by: r.by, at: r.at, note: r.note };
  return flag;
}

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const readCounts = (raw: unknown): MapCounts | null => (isObject(raw) && isCount(raw.areas) && isCount(raw.rooms) ? { areas: raw.areas, rooms: raw.rooms } : null);
const readNames = (raw: unknown): string[] | null => (Array.isArray(raw) && raw.every((v) => typeof v === 'string') ? (raw as string[]) : null);

/** The `publish` block of a world of the list, or `null` when there is none or it is not one (the page then offers no Publish). */
function readWorldPublish(raw: unknown): WorldPublish | null {
  if (!isObject(raw) || typeof raw.enabled !== 'boolean') return null;
  const revision = raw.publishedRevision === null ? null : isCount(raw.publishedRevision) && raw.publishedRevision >= 1 ? raw.publishedRevision : undefined;
  if (revision === undefined || (raw.versionId !== null && typeof raw.versionId !== 'string') || (raw.publishedAt !== null && typeof raw.publishedAt !== 'string')) return null;
  const folder = readPublishedFolder(raw.folder);
  return { enabled: raw.enabled, publishedRevision: revision, versionId: raw.versionId, publishedAt: raw.publishedAt, ...(folder ? { folder } : {}), ...(typeof raw.release === 'boolean' ? { release: raw.release } : {}) };
}

const FOLDER_STATES: readonly string[] = ['current', 'newer', 'unknown', 'empty', 'unreadable'];
/** The `folder` block of a world's `publish`, or `null` when there is none or it is not one: an older server says nothing, and the page then does not claim to know. */
function readPublishedFolder(raw: unknown): PublishedFolder | null {
  if (!isObject(raw) || typeof raw.state !== 'string' || !FOLDER_STATES.includes(raw.state)) return null;
  if ((raw.versionId !== null && typeof raw.versionId !== 'string') || (raw.publishedAt !== null && typeof raw.publishedAt !== 'string')) return null;
  return { state: raw.state as FolderState, versionId: raw.versionId, publishedAt: raw.publishedAt };
}

/** One world of the list, or `null` when it is not one the editor knows (an unknown id is left out, not guessed at). */
export function readWorld(raw: unknown): WorldInfo | null {
  if (!isObject(raw) || !isWorldId(raw.id) || typeof raw.name !== 'string') return null;
  if (raw.sourceKind !== 'published-folder' && raw.sourceKind !== 'builder-areas') return null;
  const counts = readCounts(raw.counts);
  const publish = readWorldPublish(raw.publish);
  const revision = raw.revision === null ? null : isCount(raw.revision) ? raw.revision : undefined;
  if (!counts || revision === undefined || typeof raw.configured !== 'boolean' || typeof raw.empty !== 'boolean' || typeof raw.unreadable !== 'boolean') return null;
  return {
    id: raw.id,
    name: raw.name,
    sourceKind: raw.sourceKind,
    configured: raw.configured,
    revision,
    empty: raw.empty,
    unreadable: raw.unreadable,
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : null,
    counts,
    ...(publish ? { publish } : {}),
  };
}

/** The world list: every world the editor knows, once, in the server's order; `null` when the answer is not a world list. */
export function readWorlds(raw: unknown): WorldInfo[] | null {
  if (!isObject(raw) || !Array.isArray(raw.worlds)) return null;
  const seen = new Set<WorldId>();
  const out: WorldInfo[] = [];
  for (const entry of raw.worlds) {
    const world = readWorld(entry);
    if (world && !seen.has(world.id)) {
      seen.add(world.id);
      out.push(world);
    }
  }
  return out;
}

function readRefs(raw: unknown): RefCounts | null {
  if (!isObject(raw) || !isCount(raw.total) || !isObject(raw.byKind) || !Array.isArray(raw.examples)) return null;
  const byKind: Record<string, number> = {};
  for (const [kind, n] of Object.entries(raw.byKind)) {
    if (!isCount(n)) return null;
    byKind[kind] = n;
  }
  const examples: RefCounts['examples'] = [];
  for (const e of raw.examples) {
    if (!isObject(e) || typeof e.kind !== 'string' || typeof e.id !== 'string') return null;
    examples.push({ kind: e.kind, id: e.id });
  }
  return { total: raw.total, byKind, examples };
}

function readPlan(raw: Record<string, unknown>): PlanNumbers | null {
  const added = readRefs(raw.added);
  const modified = readRefs(raw.modified);
  const removed = readRefs(raw.removed);
  const f = raw.flags;
  if (!added || !modified || !removed || !isCount(raw.arrangedLost) || !isCount(raw.logKept) || !isObject(f)) return null;
  if (!isCount(f.open) || !isCount(f.kept) || !isCount(f.closing) || !Array.isArray(f.closingList)) return null;
  const closingList: PlanNumbers['flags']['closingList'] = [];
  for (const c of f.closingList) {
    if (!isObject(c) || typeof c.id !== 'string' || !isObject(c.target) || (c.target.kind !== 'room' && c.target.kind !== 'link') || typeof c.target.id !== 'string') return null;
    closingList.push({ id: c.id, target: { kind: c.target.kind, id: c.target.id } });
  }
  return { added, modified, removed, arrangedLost: raw.arrangedLost, logKept: raw.logKept, flags: { open: f.open, kept: f.kept, closing: f.closing, closingList } };
}

/** The answer of `POST .../load`, or `null` when it is not one. */
export function readLoadedFromSource(raw: unknown): LoadedFromSource | null {
  if (!isObject(raw) || !isCount(raw.revision)) return null;
  const counts = readCounts(raw.counts);
  const withheld = readNames(raw.withheld);
  return counts && withheld ? { revision: raw.revision, savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : null, counts, withheld } : null;
}

/** The answer of `POST .../publish`, or `null` when it is not one. */
export function readPublishResult(raw: unknown): PublishResult | null {
  if (!isObject(raw) || !isCount(raw.revision) || typeof raw.versionId !== 'string' || typeof raw.publishedAt !== 'string' || !isCount(raw.files) || !isObject(raw.counts)) return null;
  const c = raw.counts;
  if (!isCount(c.areas) || !isCount(c.rooms)) return null;
  return { revision: raw.revision, versionId: raw.versionId, publishedAt: raw.publishedAt, files: raw.files, counts: { areas: c.areas, rooms: c.rooms }, released: raw.released === true };
}

/** The answer of `POST .../replace/preview`, or `null` when it is not one. */
export function readPreview(raw: unknown): ReplacePreview | null {
  if (!isObject(raw) || !isCount(raw.baseRevision)) return null;
  const source = readCounts(raw.source);
  const current = readCounts(raw.current);
  const withheld = readNames(raw.withheld);
  const plan = readPlan(raw);
  return source && current && withheld && plan ? { baseRevision: raw.baseRevision, source, current, withheld, ...plan } : null;
}

/** The answer of `POST .../replace`, or `null` when it is not one. */
export function readReplaceResult(raw: unknown): ReplaceResult | null {
  const loaded = readLoadedFromSource(raw);
  const plan = isObject(raw) ? readPlan(raw) : null;
  return loaded && plan ? { ...loaded, ...plan } : null;
}

function failureKind(status: number): FailureKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 409) return 'stale';
  if (status === 413) return 'too-large';
  if (status === 400 || status === 422) return 'invalid';
  if (status === 503) return 'unavailable';
  return 'error';
}

/** Runs `work`, giving up after `ms`; a fetch that ignores its abort signal is still stopped. */
async function within<T>(ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('timeout'));
    }, ms);
  });
  try {
    return await Promise.race([work(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** What went wrong, from the server's refusal (or its absence). */
function failureFrom(res: Response, json: unknown): Failure {
  const o = isObject(json) ? json : {};
  const failure: Failure = {
    ok: false,
    kind: res.ok ? 'error' : failureKind(res.status),
    status: res.status,
    message: typeof o.message === 'string' ? o.message : `The server answered ${res.status}.`,
  };
  if (typeof o.revision === 'number') failure.revision = o.revision;
  if (typeof o.needs === 'string') failure.needs = o.needs;
  if (typeof o.error === 'string') failure.code = o.error;
  return failure;
}

const NETWORK: Failure = { ok: false, kind: 'network', status: 0, message: 'The server could not be reached.' };

async function readJson(res: Response): Promise<unknown> {
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) return undefined;
  try {
    return await res.json();
  } catch {
    return undefined;
  }
}

const worldUrl = (world: WorldId, rest: string): string => `/api/worlds/${encodeURIComponent(world)}/${rest}`;

export function createServiceClient(fetchFn: FetchFn | undefined = typeof fetch === 'function' ? (input, init) => fetch(input, init) : undefined, timeoutMs: number = DEFAULT_TIMEOUT_MS): ServiceClient {
  const request = async (method: string, path: string, body?: unknown, ms: number = timeoutMs): Promise<{ res: Response; json: unknown }> => {
    if (!fetchFn) throw new Error('no fetch');
    return within(ms, async (signal) => {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (method !== 'GET') Object.assign(headers, REQUESTED_WITH);
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const res = await fetchFn(path, { method, headers, credentials: 'same-origin', signal, body: body === undefined ? undefined : JSON.stringify(body) });
      return { res, json: await readJson(res) };
    });
  };

  const flagCall = async (method: string, path: string, body: unknown): Promise<FlagOutcome> => {
    try {
      const { res, json } = await request(method, path, body);
      const flag = isObject(json) ? readFlag(json.flag) : null;
      return res.ok && flag ? { ok: true, flag } : failureFrom(res, json);
    } catch {
      return NETWORK;
    }
  };

  return {
    signInUrl: '/api/sso/start',

    async whoami() {
      try {
        const { res, json } = await request('GET', '/api/whoami');
        return res.ok ? readWhoAmI(json) : null;
      } catch {
        return null;
      }
    },

    async worlds() {
      try {
        const { res, json } = await request('GET', '/api/worlds');
        const worlds = res.ok ? readWorlds(json) : null;
        return worlds ? { ok: true, worlds } : failureFrom(res, json);
      } catch {
        return NETWORK;
      }
    },

    async load(world) {
      try {
        const { res, json } = await request('GET', worldUrl(world, 'map'), undefined, SAVE_TIMEOUT_MS);
        if (!res.ok) return { ok: false, message: isObject(json) && typeof json.message === 'string' ? json.message : `The server answered ${res.status} when the shared map was asked for.` };
        return readSharedMap(json);
      } catch {
        return { ok: false, message: 'The shared map could not be reached.' };
      }
    },

    async save(world, body) {
      try {
        const { res, json } = await request('PUT', worldUrl(world, 'map'), body, SAVE_TIMEOUT_MS);
        const o = isObject(json) ? json : {};
        if (res.ok && Number.isInteger(o.revision) && typeof o.saved === 'boolean' && isObject(o.change)) {
          const c = o.change;
          return { ok: true, revision: o.revision as number, saved: o.saved, change: { added: Number(c.added) || 0, modified: Number(c.modified) || 0, removed: Number(c.removed) || 0 } };
        }
        return failureFrom(res, json);
      } catch {
        return { ...NETWORK, message: 'The server could not be reached. Your changes are kept in this browser.' };
      }
    },

    async mine(world) {
      try {
        const { res, json } = await request('GET', worldUrl(world, 'map/mine'));
        const entries = res.ok && isObject(json) ? json.entries : null;
        return Array.isArray(entries) ? entries.filter((e): e is string => typeof e === 'string') : [];
      } catch {
        return [];
      }
    },

    async loadFromSource(world) {
      try {
        const { res, json } = await request('POST', worldUrl(world, 'load'), undefined, SOURCE_TIMEOUT_MS);
        const result = res.ok ? readLoadedFromSource(json) : null;
        return result ? { ok: true, result } : failureFrom(res, json);
      } catch {
        return NETWORK;
      }
    },

    async previewReplace(world) {
      try {
        const { res, json } = await request('POST', worldUrl(world, 'replace/preview'), undefined, SOURCE_TIMEOUT_MS);
        const preview = res.ok ? readPreview(json) : null;
        return preview ? { ok: true, preview } : failureFrom(res, json);
      } catch {
        return NETWORK;
      }
    },

    async replaceFromSource(world, baseRevision) {
      try {
        const { res, json } = await request('POST', worldUrl(world, 'replace'), { baseRevision }, SOURCE_TIMEOUT_MS);
        const result = res.ok ? readReplaceResult(json) : null;
        return result ? { ok: true, result } : failureFrom(res, json);
      } catch {
        return NETWORK;
      }
    },

    async publishWorld(world, baseRevision) {
      try {
        const { res, json } = await request('POST', worldUrl(world, 'publish'), { baseRevision }, SAVE_TIMEOUT_MS);
        const result = res.ok ? readPublishResult(json) : null;
        return result ? { ok: true, result } : failureFrom(res, json);
      } catch {
        return NETWORK;
      }
    },

    async flags(world, status) {
      try {
        const { res, json } = await request('GET', `${worldUrl(world, 'flags')}?status=${status}`);
        const o = isObject(json) ? json : {};
        if (res.ok && Array.isArray(o.flags) && typeof o.canReview === 'boolean') {
          const flags = o.flags.map(readFlag);
          if (flags.every((f): f is Flag => f !== null)) return { ok: true, flags, canReview: o.canReview };
        }
        return failureFrom(res, json);
      } catch {
        return NETWORK;
      }
    },

    async createFlag(world, target, note) {
      return flagCall('POST', worldUrl(world, 'flags'), { target, note });
    },

    async resolveFlag(world, id, status, note) {
      return flagCall('POST', worldUrl(world, `flags/${encodeURIComponent(id)}/resolve`), { status, note });
    },

    async submissions(world) {
      try {
        const { res, json } = await request('GET', worldUrl(world, 'submissions'), undefined, SAVE_TIMEOUT_MS);
        const queue = res.ok ? readSubmissionQueue(json) : null;
        return queue ? { ok: true, ...queue } : failureFrom(res, json);
      } catch {
        return NETWORK;
      }
    },

    async decideSubmission(world, id, body) {
      try {
        const { res, json } = await request('POST', worldUrl(world, `submissions/${encodeURIComponent(id)}/decide`), body, SAVE_TIMEOUT_MS);
        const o = isObject(json) ? json : {};
        if (res.ok && (o.status === 'accepted' || o.status === 'rejected') && Number.isInteger(o.revision)) {
          return { ok: true, status: o.status, revision: o.revision as number, added: Number(o.added) || 0 };
        }
        return failureFrom(res, json);
      } catch {
        return NETWORK;
      }
    },

    async logout() {
      try {
        const { res } = await request('POST', '/api/sso/logout', {});
        return res.ok;
      } catch {
        return false;
      }
    },
  };
}
