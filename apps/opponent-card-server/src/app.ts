// The opponent card HTTP API. Local-only: browsers are admitted only from the configured origins, a body is at most 1 KB and holds
// one name, and nothing from a request is logged but its method, route pattern and status. Names travel in bodies, never in paths.

import express, { type ErrorRequestHandler, type Express } from 'express';
import type { Assessment } from './assess/assess.js';
import type { PlayerInfo } from './assess/load.js';
import type { Kit } from './kit/kit.js';
import type { ScanJob } from './scan-job.js';
import type { StoredCard } from './store.js';
import { parseLookup, parsePrefix } from './validate.js';

export interface RequestLogEntry {
  method: string;
  route: string;
  status: number;
}

export interface AppDeps {
  allowedOrigins: readonly string[];
  lookup: (name: string) => StoredCard | null;
  scan: Pick<ScanJob, 'start' | 'status'>;
  log: (entry: RequestLogEntry) => void;
  /** Left out, or null for a name, when there is no player export. */
  assess?: (name: string) => Promise<Assessment | null>;
  names: (prefix: string) => Promise<string[]>;
  player?: (name: string) => Promise<PlayerInfo | null>;
  kit?: (name: string) => Promise<{ name: string; kit: Kit } | null>;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  const allowed = new Set(deps.allowedOrigins);

  app.use((req, res, next) => {
    res.on('finish', () => deps.log({ method: req.method, route: req.route?.path ?? 'unmatched', status: res.statusCode }));
    const origin = req.headers.origin;
    if (origin === undefined) return next(); // not a browser cross-origin call (curl, the health check)
    if (!allowed.has(origin)) return void res.status(403).json({ error: 'origin not allowed' });
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    if (req.method !== 'OPTIONS') return next();
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
    res.status(204).end();
  });
  app.use(express.json({ limit: '1kb', strict: true }));

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/cards/lookup', async (req, res) => {
    const name = parseLookup(req.body);
    if (name === null) return void res.status(400).json({ error: 'body must be {"name": "<one name>"}' });
    const card = deps.lookup(name);
    const found = await deps.kit?.(card?.name ?? name);
    const kit = found?.kit ?? null;
    const player = (await deps.player?.(card?.name ?? name)) ?? null;
    if (card) return void res.json({ ...card, assessment: (await deps.assess?.(card.name)) ?? null, kit, player });
    if (!found && !player) return void res.status(404).json({ error: 'no record' });
    // no fight says anything about their HP, but we know who they are or saw their gear: an empty card carries it
    res.json({
      name: found?.name ?? player!.name, low: null, high: null, fights: 0, used: 0, flagged: [], fewFights: false,
      base: null, absorbed: { typical: null, most: 0 }, updatedAt: '', assessment: null, kit, player,
    });
  });

  app.post('/cards/names', async (req, res) => {
    const prefix = parsePrefix(req.body);
    if (prefix === null) return void res.status(400).json({ error: 'body must be {"prefix": "<start of a name>"}' });
    res.json({ names: await deps.names(prefix) });
  });

  app.post('/scan', (_req, res) => {
    res.status(202).json(deps.scan.start());
  });

  app.get('/scan', (_req, res) => {
    res.json(deps.scan.status());
  });

  app.use((_req, res) => {
    res.status(404).json({ error: 'not found' });
  });

  // the parser's own message can quote the body, so it is never passed on or logged
  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    const status = (error as { status?: number }).status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? 'body too large' : 'invalid request' });
  };
  app.use(onError);
  return app;
}
