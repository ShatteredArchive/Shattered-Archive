import express, { type Application, type Request, type Response } from 'express';
import type { AreaFile } from '@shatteredarchive/merc-area';

import { AreaStoreError, type AreaStore } from '../area-store.js';
import type { AuthStore, BuilderActor } from '../auth-store.js';
import type { MudBuilderConfig } from '../config.js';
import { LayoutConflictError, normalizePositions, type MapLayoutStore } from '../map-layout-store.js';
import { requireAnyActor } from './auth.js';

/**
 * AI-ANNOTATION
 * @ai-summary Map layout routes: GET /api/map/:file/layout (the shared layout, open like every GET),
 *   PUT /api/map/:file/layout/shared (replace it, `baseRev` makes it conditional), and GET / PUT /
 *   DELETE /api/map/:file/layout/personal (the caller's own layout over it; account actors only).
 * @ai-public registerMapLayoutRoutes
 * @ai-notes The global write guard (routes/auth.ts authGuard) already requires a builder token and tier
 *   for PUT and DELETE and the audit log records them; the personal routes also resolve the actor
 *   themselves because a GET is open to the guard. A key or master actor has no account id to keep a
 *   file under, so the personal routes answer 403 with the reason (the client then shows the shared
 *   layout only). Without an auth store the personal routes are not registered (404). No response
 *   carries the account id. Positions for room numbers the area does not have are dropped.
 */

type Handler = (req: Request, res: Response) => void | Promise<void>;

function safe(handler: Handler): Handler {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (e) {
      if (e instanceof LayoutConflictError) {
        res.status(409).json({ error: e.message, currentRev: e.currentRev });
      } else if (e instanceof AreaStoreError) {
        res.status(e.status).json({ error: e.message });
      } else {
        res.status(500).json({ error: `internal error: ${(e as Error).message}` });
      }
    }
  };
}

function fileParam(req: Request): string {
  return String(req.params.file);
}

function roomNumbers(area: AreaFile): Set<number> {
  const out = new Set<number>();
  for (const s of area.sections) if (s.kind === 'rooms') for (const r of s.rooms) out.add(r.vnum);
  return out;
}

/** `{ baseRev, positions }` and nothing else; baseRev is the loaded revision or null when no layout existed. */
function readSaveBody(req: Request): { baseRev: number | null; positions: unknown } {
  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AreaStoreError('request body must be JSON: { "baseRev", "positions" }', 400);
  }
  if (Object.keys(body).some((k) => k !== 'baseRev' && k !== 'positions')) {
    throw new AreaStoreError('only "baseRev" and "positions" are allowed', 400);
  }
  const { baseRev } = body;
  if (baseRev !== null && !(typeof baseRev === 'number' && Number.isInteger(baseRev) && baseRev >= 1)) {
    throw new AreaStoreError('"baseRev" must be the loaded revision, or null when no layout was loaded', 400);
  }
  return { baseRev, positions: body.positions };
}

export function registerMapLayoutRoutes(
  app: Application,
  areaStore: AreaStore,
  layouts: MapLayoutStore,
  auth: { store: AuthStore; config: Pick<MudBuilderConfig, 'authServerUrl' | 'servicePrivateKeyPath'> } | null,
): void {
  app.use('/api/map', express.json({ limit: '1mb' }));

  app.get(
    '/api/map/:file/layout',
    safe((req, res) => {
      const file = fileParam(req);
      areaStore.readArea(file); // 400 for a bad name, 404 for an area that is not registered
      res.json({ file, shared: layouts.readShared(file) });
    }),
  );

  app.put(
    '/api/map/:file/layout/shared',
    safe((req, res) => {
      const file = fileParam(req);
      const { baseRev, positions } = readSaveBody(req);
      const valid = roomNumbers(areaStore.readArea(file));
      const doc = layouts.writeShared(file, baseRev, normalizePositions(positions, { whole: true, validVnums: valid }));
      res.json({ file, shared: doc });
    }),
  );

  if (!auth) return;

  const personalActor = (res: Response): Extract<BuilderActor, { kind: 'account' }> => {
    const actor = res.locals.builderActor as BuilderActor;
    if (actor.kind !== 'account') {
      throw new AreaStoreError(
        'a personal layout needs a centrally-authenticated account: a local key or the master key has none',
        403,
      );
    }
    return actor;
  };
  const actorGuard = requireAnyActor(auth.store, auth.config);

  app.get(
    '/api/map/:file/layout/personal',
    actorGuard,
    safe((req, res) => {
      const actor = personalActor(res);
      const file = fileParam(req);
      areaStore.readArea(file);
      res.json({ file, personal: layouts.readPersonal(actor.accountId, file) });
    }),
  );

  app.put(
    '/api/map/:file/layout/personal',
    actorGuard,
    safe((req, res) => {
      const actor = personalActor(res);
      const file = fileParam(req);
      const { baseRev, positions } = readSaveBody(req);
      const valid = roomNumbers(areaStore.readArea(file));
      const doc = layouts.writePersonal(
        actor.accountId,
        file,
        baseRev,
        normalizePositions(positions, { whole: false, validVnums: valid }),
      );
      res.json({ file, personal: doc });
    }),
  );

  app.delete(
    '/api/map/:file/layout/personal',
    actorGuard,
    safe((req, res) => {
      const actor = personalActor(res);
      const file = fileParam(req);
      areaStore.readArea(file);
      res.json({ file, deleted: layouts.deletePersonal(actor.accountId, file) });
    }),
  );
}
