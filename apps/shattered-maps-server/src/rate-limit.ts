import { rateLimit } from 'express-rate-limit';
import type { RequestHandler } from 'express';

import { ApiError } from './errors.js';

/**
 * A backstop behind the edge's own limit (60 writes a minute per address, `maps_write` in edge-subdomains.conf), so it is set far
 * above that: nobody arranging a map reaches it. It holds when the server is reached without the edge.
 */
export const WORLD_ACTIONS_PER_MINUTE = 600;

export function worldActionLimiter(limit: number = WORLD_ACTIONS_PER_MINUTE): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new ApiError(429, 'too-many-requests', 'Too many requests. Wait a minute and try again.')),
  });
}
