import type { NextFunction, Request, Response } from 'express';

import type { MapsServerConfig } from './config.js';
import { forbidden } from './errors.js';

/** The header every state-changing request from the editor carries. A page on another site cannot add a custom header without a CORS preflight, and this service answers none. */
export const REQUESTED_WITH_HEADER = 'x-requested-with';
export const REQUESTED_WITH_VALUE = 'shattered-maps';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function ownOrigin(req: Request, config: Pick<MapsServerConfig, 'publicUrl'>): string {
  return config.publicUrl ? new URL(config.publicUrl).origin : `${req.protocol}://${req.get('host') ?? ''}`;
}

/**
 * Cookie-authenticated writes must come from this service's own page: the custom header is required, and an `Origin` that is present
 * must be this service's own origin (the literal `null` of a sandboxed or redirected page is refused). A request with no `Origin`
 * (a script, curl) still needs the header.
 */
export function requireSameOrigin(config: Pick<MapsServerConfig, 'publicUrl'>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }
    if (req.get(REQUESTED_WITH_HEADER) !== REQUESTED_WITH_VALUE) {
      next(forbidden('cross-site', 'This request did not come from the map editor page.'));
      return;
    }
    const origin = req.get('origin');
    if (origin !== undefined && origin !== ownOrigin(req, config)) {
      next(forbidden('cross-site', 'This request came from another site.'));
      return;
    }
    next();
  };
}
