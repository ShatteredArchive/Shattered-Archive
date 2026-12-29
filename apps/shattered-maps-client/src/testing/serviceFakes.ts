import fs from 'node:fs';
import path from 'node:path';
import type { DecideBody, SubmissionQueueData, Capabilities, Failure, Flag, FlagOutcome, LoadSourceOutcome, PreviewOutcome, PublishOutcome, ReplaceOutcome, ServiceClient, SaveBody, SaveOutcome, SharedMap, WhoAmI, WorldId, WorldInfo, WorldsOutcome } from '../neutral/service/serviceClient';
import { anonymous, readSharedMap } from '../neutral/service/serviceClient';

/** Fakes for the service layer: a response (jsdom has no fetch or Response), accounts of each tier, and a scripted client. */

export function reply(status: number, body: unknown, type: string | null = 'application/json'): Response {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? type : null) },
    json: async () => JSON.parse(text) as unknown,
  } as unknown as Response;
}

const none: Capabilities = { arrange: false, edit: false, flag: false, reviewFlags: false, accept: false, create: false, load: false, replace: false, publish: false, delete: false };

/** What the server says for each kind of visitor; the editor never works these out itself (it is only handed them). */
export const WHO = {
  anonymous: (): WhoAmI => anonymous(true),
  anonymousNoSignIn: (): WhoAmI => anonymous(false),
  noRole: (): WhoAmI => ({ ...anonymous(true), signedIn: true, username: 'test-viewer', tier: 'user' }),
  trusted: (): WhoAmI => ({ ...WHO.noRole(), username: 'test-trusted', tier: 'trusted', can: { ...none, arrange: true, edit: true, flag: true } }),
  builder: (): WhoAmI => ({ ...WHO.noRole(), username: 'test-builder', tier: 'builder', can: { arrange: true, edit: true, flag: true, reviewFlags: true, accept: true, create: true, load: true, replace: false, publish: true, delete: true } }),
  manager: (): WhoAmI => ({ ...WHO.noRole(), username: 'test-manager', tier: 'manager', can: { arrange: true, edit: true, flag: true, reviewFlags: true, accept: true, create: true, load: true, replace: true, publish: true, delete: true } }),
};

/** Both worlds as `GET /api/worlds` lists them: the DSL filled, the Simulacrum empty. A test passes its own for another arrangement. */
/** The DSL's `publish` block as the list carries it where the host switched publishing on and nothing was published yet. */
export const PUBLISH_ON = { enabled: true, publishedRevision: null, versionId: null, publishedAt: null } as const;

export const WORLDS_LISTED = (): WorldInfo[] => [
  { id: 'dsl', name: 'The DSL', sourceKind: 'published-folder', configured: true, revision: 3, empty: false, unreadable: false, savedAt: '2026-12-25T10:00:00.000Z', counts: { areas: 2, rooms: 3 } },
  { id: 'sandbox', name: 'The Simulacrum', sourceKind: 'builder-areas', configured: true, revision: 0, empty: true, unreadable: false, savedAt: null, counts: { areas: 0, rooms: 0 } },
];

/** The server's own golden working copy (`GET /api/map` as the server sends it): the contract the client reads. */
export function goldenWire(): unknown {
  const file = path.resolve(__dirname, '../../../shattered-maps-server/src/fixtures/working-copy.golden.json');
  return JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
}

export function goldenShared(): SharedMap {
  const out = readSharedMap(goldenWire());
  if (!out.ok) throw new Error(out.message);
  return out.data;
}

/** What a replace would do, in numbers: one room added, one edited back, one of the editors' own lost, two flags kept and one closed. */
export const STOCK_PLAN = {
  added: { total: 1, byKind: { room: 1 }, examples: [{ kind: 'room', id: 'r-new' }] },
  modified: { total: 1, byKind: { room: 1 }, examples: [{ kind: 'room', id: 'r-gate' }] },
  removed: { total: 1, byKind: { room: 1 }, examples: [{ kind: 'room', id: 'r-mine' }] },
  arrangedLost: 2,
  logKept: 4,
  flags: { open: 3, kept: 2, closing: 1, closingList: [{ id: 'f9', target: { kind: 'room' as const, id: 'r-mine' } }] },
};
export const STOCK_PREVIEW = (baseRevision: number) => ({ baseRevision, source: { areas: 2, rooms: 4 }, current: { areas: 2, rooms: 4 }, withheld: [] as string[], ...STOCK_PLAN });

export interface ScriptedClient extends ServiceClient {
  /** What `load` answers; a test changes it to say "somebody else saved". */
  shared: SharedMap;
  saves: Array<{ world: WorldId } & SaveBody>;
  /** The worlds each `load` was for, in order. */
  loadedWorlds: WorldId[];
  loads: number;
  /** What `worlds` answers. */
  listed: WorldInfo[];
  /** Every call to the source routes, as `load:dsl`, `preview:dsl`, `replace:dsl:3`, `publish:dsl:3`. */
  sourceCalls: string[];
  logouts: number;
  /** The flags the server holds (as it would present them to a builder); a test fills it. */
  stored: Flag[];
  flagCalls: string[];
  /** What `mine` answers: the keys the server says this account added. */
  mineKeys: string[];
  /** The submissions the server holds; `null`: it takes none (404 `no-submissions`). */
  queue: SubmissionQueueData | null;
  queueCalls: string[];
  decisions: Array<{ id: string } & DecideBody>;
  listFails?: Failure;
  decideFails?: Failure;
}

/** A client that answers from a script: no network, every call recorded. */
export function scriptedClient(opts: {
  who?: WhoAmI | null;
  shared?: SharedMap;
  loadFails?: string;
  save?: (body: SaveBody) => SaveOutcome | Promise<SaveOutcome>;
  logout?: boolean;
  worlds?: WorldsOutcome;
  /** Answers `loadFromSource`, `previewReplace` and `replaceFromSource` instead of the stock success. */
  loadSource?: LoadSourceOutcome | (() => Promise<LoadSourceOutcome>);
  preview?: PreviewOutcome | (() => Promise<PreviewOutcome>);
  replace?: ReplaceOutcome | (() => Promise<ReplaceOutcome>);
  /** Answers `publishWorld` instead of the stock success. */
  publish?: PublishOutcome | (() => Promise<PublishOutcome>);
  /** Answers `createFlag` / `resolveFlag` instead of the in-memory store. */
  flagFails?: Failure;
} = {}): ScriptedClient {
  const first = opts.shared ?? goldenShared();
  const client: ScriptedClient = {
    shared: first,
    saves: [],
    loadedWorlds: [],
    loads: 0,
    listed: WORLDS_LISTED(),
    sourceCalls: [],
    logouts: 0,
    stored: [],
    flagCalls: [],
    mineKeys: [],
    queue: null,
    queueCalls: [],
    decisions: [],
    async submissions(world) {
      client.queueCalls.push(`list:${world}`);
      if (client.listFails) return client.listFails;
      return client.queue ? { ok: true, ...client.queue } : { ok: false, kind: 'error', status: 404, message: 'This server takes no submissions.', code: 'no-submissions' };
    },
    async decideSubmission(world, id, body) {
      client.queueCalls.push(`decide:${world}:${id}`);
      if (client.decideFails) return client.decideFails;
      client.decisions.push({ id, ...body });
      return { ok: true, status: body.accept.length > 0 ? 'accepted' : 'rejected', revision: body.baseRevision + (body.accept.length > 0 ? 1 : 0), added: body.accept.length };
    },
    async mine() {
      return client.mineKeys;
    },
    signInUrl: '/api/sso/start',
    whoami: async () => (opts.who === undefined ? WHO.anonymous() : opts.who),
    worlds: async () => opts.worlds ?? { ok: true, worlds: client.listed },
    loadFromSource: async (world) => {
      client.sourceCalls.push(`load:${world}`);
      const answer = opts.loadSource;
      if (typeof answer === 'function') return answer();
      return answer ?? { ok: true, result: { revision: 1, savedAt: '2026-12-25T12:00:00.000Z', counts: { areas: 2, rooms: 3 }, withheld: [] } };
    },
    previewReplace: async (world) => {
      client.sourceCalls.push(`preview:${world}`);
      const answer = opts.preview;
      if (typeof answer === 'function') return answer();
      return answer ?? { ok: true, preview: STOCK_PREVIEW(client.shared.revision) };
    },
    replaceFromSource: async (world, baseRevision) => {
      client.sourceCalls.push(`replace:${world}:${baseRevision}`);
      const answer = opts.replace;
      if (typeof answer === 'function') return answer();
      return answer ?? { ok: true, result: { revision: baseRevision + 1, savedAt: '2026-12-25T12:30:00.000Z', counts: { areas: 2, rooms: 4 }, withheld: [], ...STOCK_PLAN } };
    },
    publishWorld: async (world, baseRevision) => {
      client.sourceCalls.push(`publish:${world}:${baseRevision}`);
      const answer = opts.publish;
      if (typeof answer === 'function') return answer();
      return answer ?? { ok: true, result: { revision: baseRevision, versionId: '0123456789abcdef', publishedAt: '2026-12-26T09:00:00.000Z', files: 2, counts: { areas: 2, rooms: 3 } } };
    },
    load: async (world) => {
      client.loadedWorlds.push(world);
      client.loads += 1;
      return opts.loadFails ? { ok: false, message: opts.loadFails } : { ok: true, data: client.shared };
    },
    save: async (world, body) => {
      client.saves.push({ world, ...body });
      return opts.save ? opts.save(body) : { ok: true, revision: client.shared.revision + 1, saved: true, change: { added: 0, modified: 1, removed: 0 } };
    },
    logout: async () => {
      client.logouts += 1;
      return opts.logout ?? true;
    },
    flags: async (world, status) => {
      client.flagCalls.push(`list:${world}:${status}`);
      if (opts.flagFails) return opts.flagFails;
      const who = opts.who ?? WHO.anonymous();
      const mine = client.stored.filter((f) => who.can.reviewFlags || f.mine);
      return { ok: true, flags: mine.filter((f) => status === 'all' || f.status === status), canReview: who.can.reviewFlags };
    },
    createFlag: async (world, target, note): Promise<FlagOutcome> => {
      client.flagCalls.push(`create:${world}:${target.kind}:${target.id}`);
      if (opts.flagFails) return opts.flagFails;
      const flag: Flag = { id: `f${client.stored.length + 1}`, target, note, by: opts.who?.username ?? 'test-user', at: '2026-12-25T10:00:00.000Z', status: 'open', mine: true };
      client.stored.push(flag);
      return { ok: true, flag };
    },
    resolveFlag: async (world, id, status, note): Promise<FlagOutcome> => {
      client.flagCalls.push(`resolve:${world}:${id}:${status}`);
      if (opts.flagFails) return opts.flagFails;
      const at = client.stored.findIndex((f) => f.id === id);
      if (at < 0) return { ok: false, kind: 'error', status: 404, message: 'There is no flag with that id.' };
      const closed: Flag = { ...client.stored[at], status, resolution: { by: opts.who?.username ?? 'test-user', at: '2026-12-25T11:00:00.000Z', note } };
      client.stored[at] = closed;
      return { ok: true, flag: closed };
    },
  };
  return client;
}
