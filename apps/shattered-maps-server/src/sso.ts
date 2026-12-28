import fs from 'node:fs';

import type { Express, Request, Response } from 'express';
import { exchangeAuthorizationCode, type ExchangeResult } from '@shatteredarchive/services-server';

import type { MapsServerConfig } from './config.js';
import { SERVICE_NAME } from './config.js';
import { clearTokenCookie, setTokenCookie } from './cookies.js';
import { ApiError, badRequest, unavailable } from './errors.js';

/**
 * Sign-in through the hub, the way the Simulacrum does it: /api/sso/start sends the browser to the hub's consent screen, the hub sends
 * it back to /api/sso/callback with a one-time code, and this server redeems the code with its own key and keeps the token in an
 * HttpOnly cookie. Everything is under /api so the edge routes one prefix to this server.
 */

export type ExchangeFn = (hubUrl: string, service: string, privateKeyPem: string, code: string, redirectUri: string) => Promise<ExchangeResult>;

export interface SsoSeams {
  exchange?: ExchangeFn;
  readKey?: (path: string) => string;
  now?: () => number;
}

function callbackUrl(config: MapsServerConfig): string {
  return `${config.publicUrl}/api/sso/callback`;
}

/** What is missing for sign-in to work, named, or null when it is all there. */
export function signInMissing(config: MapsServerConfig): string | null {
  const missing: string[] = [];
  if (!config.publicUrl) missing.push('PUBLIC_URL');
  if (!config.authServerPublicUrl) missing.push('AUTH_SERVER_PUBLIC_URL');
  if (!config.authServerUrl) missing.push('AUTH_SERVER_URL');
  if (!config.servicePrivateKeyPath) missing.push('SERVICE_PRIVATE_KEY_PATH');
  return missing.length === 0 ? null : missing.join(', ');
}

function requireSignIn(config: MapsServerConfig): void {
  const missing = signInMissing(config);
  if (missing) throw unavailable('sign-in-off', `Sign-in is not set up on this server (missing ${missing}).`);
}

export function registerSsoRoutes(app: Express, config: MapsServerConfig, seams: SsoSeams = {}): void {
  const exchange = seams.exchange ?? exchangeAuthorizationCode;
  const readKey = seams.readKey ?? ((p: string) => fs.readFileSync(p, 'utf8'));
  const now = seams.now ?? Date.now;

  app.get('/api/sso/start', (_req: Request, res: Response) => {
    requireSignIn(config);
    const redirectUri = encodeURIComponent(callbackUrl(config));
    res.redirect(`${config.authServerPublicUrl}/sso/authorize?service=${SERVICE_NAME}&redirect_uri=${redirectUri}`);
  });

  app.get('/api/sso/callback', async (req: Request, res: Response) => {
    requireSignIn(config);
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!code) throw badRequest('missing-code', 'The sign-in answer carried no code.');
    let result: ExchangeResult;
    try {
      result = await exchange(config.authServerUrl as string, SERVICE_NAME, readKey(config.servicePrivateKeyPath as string), code, callbackUrl(config));
    } catch {
      throw new ApiError(502, 'sign-in-failed', 'The sign-in service refused the code. Start again from the editor.');
    }
    setTokenCookie(res, result.token, result.expiresAt, config.cookieSecure, now());
    res.redirect('/');
  });

  // a POST, so the same-origin guard applies: a page on another site cannot sign a visitor out
  app.post('/api/sso/logout', (_req: Request, res: Response) => {
    clearTokenCookie(res, config.cookieSecure);
    res.status(204).end();
  });
}
