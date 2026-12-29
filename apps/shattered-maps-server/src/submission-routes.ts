import path from 'node:path';

import type { Express, Request } from 'express';

import { applySubmission, editSubmission, type SubmissionEdits } from '@shatteredarchive/shattered-maps-core';

import type { AuditLog } from './audit-log.js';
import { entryKey } from './authors.js';
import { readJsonBody, refuseDeclaredOversize } from './body.js';
import { diffMaps } from './change-classifier.js';
import type { MapsServerConfig } from './config.js';
import { badRequest, conflict, forbidden, notFound, unavailable, unprocessable } from './errors.js';
import { can, requiredTier } from './permissions.js';
import type { RoleStore } from './role-store.js';
import { requireAccount, type Account, type AccountResolver } from './session-account.js';
import { readDecisions, readInbox, recordDecision, writeOutcome, type Decided } from './submissions.js';
import { readMap } from './validators.js';
import { worldDir } from './worlds.js';
import { requireWorld, type World, type WorldRegistry } from './world-registry.js';

export interface SubmissionRouteDeps {
  config: MapsServerConfig;
  roles: RoleStore;
  accounts: AccountResolver;
  registry: WorldRegistry;
  audit: AuditLog;
  now: () => Date;
}

export const MAX_DECIDE_BODY_BYTES = 512 * 1024;
export const MAX_REASON = 500;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

interface Decide {
  baseRevision: number;
  accept: string[];
  edits: SubmissionEdits;
  reason: string;
}

function readDecide(raw: unknown): Decide {
  if (!isObject(raw) || !Number.isInteger(raw.baseRevision)) throw badRequest('bad-decision', 'The request needs the revision you are looking at.');
  const { accept = [], edits = {}, reason = '' } = raw;
  if (!Array.isArray(accept) || accept.length > 400 || !accept.every((k) => typeof k === 'string')) throw badRequest('bad-decision', 'accept is a list of item keys.');
  if (!isObject(edits) || !Object.values(edits).every((e) => isObject(e) && Object.values(e).every((v) => typeof v === 'string'))) {
    throw badRequest('bad-decision', 'edits maps an item key to the text fields changed.');
  }
  if (typeof reason !== 'string' || reason.trim().length > MAX_REASON) throw unprocessable('reason-too-long', `A reason is at most ${MAX_REASON} characters.`);
  if (accept.length === 0 && reason.trim() === '') throw unprocessable('reason-needed', 'Say why nothing is accepted: the sender sees it.');
  return { baseRevision: raw.baseRevision as number, accept: [...new Set(accept as string[])], edits: edits as SubmissionEdits, reason: reason.trim() };
}

/**
 * The review queue of player submissions, one per world. Builder or higher only. Accepting puts the chosen items into the working copy, all or
 * none, with the reviewer recorded as their author; publishing stays a separate step. Without `MAPS_SUBMISSIONS_DIR` there is no queue (404).
 */
export function registerSubmissionRoutes(app: Express, deps: SubmissionRouteDeps): void {
  const dataDirOf = (world: World): string => path.resolve(worldDir(deps.config.dataDir, world.def.id));

  async function reviewer(req: Request): Promise<Account> {
    const account = await requireAccount(deps.accounts, req);
    if (deps.roles.isLocked()) throw unavailable('roles-locked', 'The roles file on the server cannot be read, so submissions cannot be reviewed until the host fixes it.');
    if (!can(deps.roles.tierFor(account.accountId), 'accept')) throw forbidden('needs-builder', 'Reviewing submissions needs a builder account.', { needs: requiredTier('accept') });
    return account;
  }

  function box(): string {
    if (!deps.config.submissionsDir) throw notFound('no-submissions', 'This server takes no submissions.');
    return deps.config.submissionsDir;
  }

  app.get('/api/worlds/:world/submissions', async (req, res) => {
    const world = requireWorld(deps.registry, req.params.world);
    const dir = box();
    await reviewer(req);
    const answer = await world.store.withLock(() => {
      const decisions = readDecisions(dataDirOf(world));
      const inbox = readInbox(dir);
      // decided and still here: the job has not sent the answer yet, or the answer was never written
      for (const entry of inbox.entries) if (decisions[entry.id]) writeOutcome(dir, entry.id, decisions[entry.id] as Decided);
      const copy = world.store.read();
      return {
        revision: copy.revision,
        routes: copy.routes,
        submissions: inbox.entries.filter((e) => e.submission.world === world.def.id && !decisions[e.id]),
        unreadable: inbox.unreadable,
      };
    });
    res.json(answer);
  });

  app.post('/api/worlds/:world/submissions/:id/decide', async (req, res) => {
    const world = requireWorld(deps.registry, req.params.world);
    const dir = box();
    refuseDeclaredOversize(req, MAX_DECIDE_BODY_BYTES);
    const account = await reviewer(req);
    const body = readDecide(await readJsonBody(req, MAX_DECIDE_BODY_BYTES));
    const id = String(req.params.id);

    const outcome = await world.store.withLock(() => {
      const dataDir = dataDirOf(world);
      if (readDecisions(dataDir)[id]) throw conflict('already-decided', 'That submission was already decided.');
      const entry = readInbox(dir).entries.find((e) => e.id === id && e.submission.world === world.def.id);
      if (!entry) throw notFound('no-such-submission', 'There is no submission with that id.');
      const current = world.store.read();
      if (body.baseRevision !== current.revision) {
        throw conflict('stale-revision', 'Somebody saved the map since you loaded it. Load the new version, then decide again.', { revision: current.revision });
      }

      const at = deps.now();
      let revision = current.revision;
      let added = 0;
      if (body.accept.length > 0) {
        const edited = editSubmission(entry.submission, body.edits);
        if (!edited.ok) throw unprocessable('invalid-edit', edited.reason);
        const applied = applySubmission(current.map, current.routes, edited.value, body.accept, { at: at.toISOString().slice(0, 10) });
        if (!applied.ok) throw unprocessable('cannot-apply', applied.reason);
        const map = readMap(applied.map);
        const refs = diffMaps(current.map, map).added;
        added = refs.length;
        const authors = { ...current.authors, ...Object.fromEntries(refs.map((ref) => [entryKey(ref), account.accountId])) };
        revision = world.store.commit({ map, log: current.log, arranged: current.arranged, authors, routes: applied.routes }, account.accountId, at).revision;
      }

      const decided: Decided = { status: body.accept.length > 0 ? 'accepted' : 'rejected', reason: body.reason, by: account.accountId, at: at.toISOString() };
      recordDecision(dataDir, id, decided);
      writeOutcome(dir, id, decided);
      deps.audit.append({ at: decided.at, action: 'decide', world: world.def.id, accountId: account.accountId, username: account.username, submission: id, outcome: decided.status, revision, added });
      return { status: decided.status, revision, added };
    });

    res.json(outcome);
  });
}
