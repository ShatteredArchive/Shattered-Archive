import type { Express, Request } from 'express';

import type { AuditLog } from './audit-log.js';
import { readJsonBody, refuseDeclaredOversize } from './body.js';
import { conflict, forbidden, notFound, badRequest, unavailable, unprocessable } from './errors.js';
import { MAX_OPEN, MAX_OPEN_PER_ACCOUNT, NOTE_MAX, type Flag, type FlagStatus } from './flag-store.js';
import { can, requiredTier } from './permissions.js';
import type { RoleStore } from './role-store.js';
import { requireAccount, type Account, type AccountResolver } from './session-account.js';
import { READ_LIMITS } from './validators.js';
import { targetExists } from './replace.js';
import { requireWorld, type World, type WorldRegistry } from './world-registry.js';

export interface FlagRouteDeps {
  roles: RoleStore;
  accounts: AccountResolver;
  registry: WorldRegistry;
  audit: AuditLog;
  now: () => Date;
}

/** A flag body is a target and a short note; anything bigger is not one. */
export const MAX_FLAG_BODY_BYTES = 4096;

/** What a flag looks like to a caller: usernames, never account ids, and `mine` so the editor can tell its own. */
export interface PublicFlag {
  id: string;
  target: Flag['target'];
  note: string;
  by: string;
  at: string;
  status: FlagStatus;
  mine: boolean;
  resolution?: { by: string; at: string; note: string };
}

function present(flag: Flag, accountId: string): PublicFlag {
  const out: PublicFlag = { id: flag.id, target: flag.target, note: flag.note, by: flag.by.username, at: flag.at, status: flag.status, mine: flag.by.accountId === accountId };
  if (flag.resolution) out.resolution = { by: flag.resolution.by.username, at: flag.resolution.at, note: flag.resolution.note };
  return out;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function readNote(value: unknown, required: boolean): string {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string') throw unprocessable('invalid-flag', 'The note must be text.');
  const note = value.trim();
  if (required && note.length === 0) throw unprocessable('invalid-flag', 'Say what looks wrong in a few words.');
  if (note.length > NOTE_MAX) throw unprocessable('note-too-long', `A note is at most ${NOTE_MAX} characters (this one has ${note.length}).`);
  return note;
}

function readFlagBody(raw: unknown): { target: Flag['target']; note: string } {
  if (!isObject(raw) || !isObject(raw.target)) throw badRequest('bad-flag', 'The request needs a target and a note.');
  const { kind, id } = raw.target;
  if ((kind !== 'room' && kind !== 'link') || typeof id !== 'string' || id.length === 0 || id.length > READ_LIMITS.id) {
    throw unprocessable('invalid-flag', 'The target must be a room or a link, with its id.');
  }
  return { target: { kind, id }, note: readNote(raw.note, true) };
}

/**
 * Flags for review (decision D7), one queue per world (`/api/worlds/:world/flags`). Anonymous callers get 401. A trusted account raises flags and sees its own; builder or higher
 * sees the whole queue and closes flags. The tier is decided here from the roles file, as everywhere else (GATE-01).
 */
export function registerFlagRoutes(app: Express, deps: FlagRouteDeps): void {
  const { now } = deps;

  async function whoIs(req: Request): Promise<{ account: Account; tier: string | null }> {
    const account = await requireAccount(deps.accounts, req);
    if (deps.roles.isLocked()) throw unavailable('roles-locked', 'The roles file on the server cannot be read, so flags cannot be used until the host fixes it.');
    return { account, tier: deps.roles.tierFor(account.accountId) };
  }

  app.get('/api/worlds/:world/flags', async (req, res) => {
    const world = requireWorld(deps.registry, req.params.world);
    const { account, tier } = await whoIs(req);
    const all = can(tier, 'review-flags');
    if (!all && !can(tier, 'flag')) throw forbidden('needs-trusted', 'Flags need a trusted account.', { needs: requiredTier('flag') });
    const wanted = typeof req.query.status === 'string' ? req.query.status : 'open';
    if (wanted !== 'all' && wanted !== 'open' && wanted !== 'resolved' && wanted !== 'dismissed') {
      throw badRequest('bad-status', 'status is open, resolved, dismissed or all.');
    }
    const flags = world.flags
      .read()
      .filter((f) => (all || f.by.accountId === account.accountId) && (wanted === 'all' || f.status === wanted))
      .map((f) => present(f, account.accountId));
    res.json({ flags, canReview: all });
  });

  app.post('/api/worlds/:world/flags', async (req, res) => {
    const world: World = requireWorld(deps.registry, req.params.world);
    refuseDeclaredOversize(req, MAX_FLAG_BODY_BYTES);
    const { account, tier } = await whoIs(req);
    if (!can(tier, 'flag')) throw forbidden('needs-trusted', 'Flagging needs a trusted account.', { needs: requiredTier('flag') });
    const body = readFlagBody(await readJsonBody(req, MAX_FLAG_BODY_BYTES));

    const flag = await world.flags.withLock(() => {
      const copy = world.store.read();
      if (!targetExists(copy.map, body.target)) throw unprocessable('unknown-target', `There is no ${body.target.kind} with that id in the map.`);
      if (world.flags.openCount(account.accountId) >= MAX_OPEN_PER_ACCOUNT) {
        throw unprocessable('too-many-flags', `You already have ${MAX_OPEN_PER_ACCOUNT} open flags. Wait for some to be reviewed.`);
      }
      if (world.flags.openCount() >= MAX_OPEN) throw unprocessable('queue-full', 'The review queue is full. Try again after it has been worked through.');
      const at = now().toISOString();
      const created = world.flags.add({ target: body.target, note: body.note, by: { accountId: account.accountId, username: account.username }, at });
      deps.audit.append({ at, action: 'flag', world: world.def.id, accountId: account.accountId, username: account.username, flag: created.id, target: body.target.kind });
      return created;
    });

    res.status(201).json({ flag: present(flag, account.accountId) });
  });

  app.post('/api/worlds/:world/flags/:id/resolve', async (req, res) => {
    const world = requireWorld(deps.registry, req.params.world);
    refuseDeclaredOversize(req, MAX_FLAG_BODY_BYTES);
    const { account, tier } = await whoIs(req);
    if (!can(tier, 'review-flags')) throw forbidden('needs-builder', 'Closing a flag needs a builder account.', { needs: requiredTier('review-flags') });
    const raw = await readJsonBody(req, MAX_FLAG_BODY_BYTES);
    if (!isObject(raw) || (raw.status !== 'resolved' && raw.status !== 'dismissed')) {
      throw unprocessable('invalid-resolution', 'status must be "resolved" or "dismissed".');
    }
    const status: 'resolved' | 'dismissed' = raw.status;
    const note = readNote(raw.note, false);
    const id = String(req.params.id);

    const closed = await world.flags.withLock(() => {
      const current = world.flags.read().find((f) => f.id === id);
      if (!current) throw notFound('no-such-flag', 'There is no flag with that id.');
      if (current.status !== 'open') throw conflict('already-closed', 'That flag was already closed.');
      const at = now().toISOString();
      const done = world.flags.close(id, status, { accountId: account.accountId, username: account.username }, at, note) as Flag;
      deps.audit.append({ at, action: 'flag-resolve', world: world.def.id, accountId: account.accountId, username: account.username, flag: id, outcome: status });
      return done;
    });

    res.json({ flag: present(closed, account.accountId) });
  });
}
