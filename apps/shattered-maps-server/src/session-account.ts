import fs from 'node:fs';

import { introspect, matchesAudience, type IntrospectResult } from '@shatteredarchive/services-server';

import type { MapsServerConfig } from './config.js';
import { SERVICE_NAME } from './config.js';
import { tokenFromRequest } from './cookies.js';
import { unauthorized, unavailable } from './errors.js';
import type { Request } from 'express';

export interface Account {
  accountId: string;
  username: string;
  /** The hub-wide tier from introspect (`user` when the hub did not say). Only the bootstrap and the role routes read it; it never grants a map permission by itself. */
  globalRole?: string;
}

/**
 * Who a request is. `anonymous`: no token, or a token the hub does not accept for this service (expired, revoked, minted for another
 * service). `unavailable`: there is a token but it could not be checked (the hub did not answer, or answered an error), so a write must
 * wait, not be judged as anonymous. `not-configured`: this deployment has no hub settings, so nobody can sign in.
 */
export type AccountResult =
  | { kind: 'anonymous' }
  | { kind: 'account'; account: Account }
  | { kind: 'unavailable' }
  | { kind: 'not-configured' };

export interface AccountResolver {
  resolve(token: string | null): Promise<AccountResult>;
}

export interface ResolverSeams {
  introspect?: (hubUrl: string, service: string, privateKeyPem: string, token: string) => Promise<IntrospectResult>;
  readKey?: (path: string) => string;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 3_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** Introspect-only, like the Simulacrum: this service keeps no account store of its own, only the role rows. */
export function createAccountResolver(config: Pick<MapsServerConfig, 'authServerUrl' | 'servicePrivateKeyPath'>, seams: ResolverSeams = {}): AccountResolver {
  const call = seams.introspect ?? introspect;
  const readKey = seams.readKey ?? ((p: string) => fs.readFileSync(p, 'utf8'));
  const timeoutMs = seams.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return {
    async resolve(token) {
      if (!config.authServerUrl || !config.servicePrivateKeyPath) return { kind: 'not-configured' };
      if (!token) return { kind: 'anonymous' };
      try {
        const result = await withTimeout(call(config.authServerUrl, SERVICE_NAME, readKey(config.servicePrivateKeyPath), token), timeoutMs);
        if (!matchesAudience(result, SERVICE_NAME) || !result.accountId) return { kind: 'anonymous' };
        return { kind: 'account', account: { accountId: result.accountId, username: result.username ?? result.accountId, globalRole: result.globalRole } };
      } catch {
        return { kind: 'unavailable' };
      }
    },
  };
}

/** The account behind a write, or the answer to give instead: 401 for anonymous, 503 when sign-in is off or the hub could not be asked. */
export async function requireAccount(resolver: AccountResolver, req: Pick<Request, 'headers'>): Promise<Account> {
  const result = await resolver.resolve(tokenFromRequest(req));
  switch (result.kind) {
    case 'account':
      return result.account;
    case 'anonymous':
      throw unauthorized();
    case 'not-configured':
      throw unavailable('sign-in-off', 'Sign-in is not set up on this server, so nothing can be saved.');
    case 'unavailable':
      throw unavailable('hub-unavailable', 'The sign-in service did not answer. Try again in a moment; your work is still here.');
  }
}
