import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { createApp, type AppDeps } from '../app.js';
import { AuditLog } from '../audit-log.js';
import type { FlagStore } from '../flag-store.js';
import type { MapStore } from '../map-store.js';
import { loadConfig, type MapsServerConfig } from '../config.js';
import { COOKIE_NAME } from '../cookies.js';
import { RoleStore } from '../role-store.js';
import { REQUESTED_WITH_HEADER, REQUESTED_WITH_VALUE } from '../same-origin.js';
import type { Account, AccountResolver, AccountResult } from '../session-account.js';
import { createSources, type WorldSources } from '../sources/index.js';
import type { SsoSeams } from '../sso.js';
import { WorldRegistry } from '../world-registry.js';
import type { WorldId } from '../worlds.js';

/** Test support: a running app on an ephemeral port with a temp data folder and a fake hub. Not shipped (excluded from the build). */

export const PUBLIC_URL = 'https://editor.example.test';

export class FakeAccounts implements AccountResolver {
  private readonly answers = new Map<string, AccountResult>();
  readonly asked: (string | null)[] = [];
  /** `token` resolves to this account. */
  signIn(token: string, account: Account): void {
    this.answers.set(token, { kind: 'account', account });
  }
  /** `token` cannot be checked (the hub is down). */
  hubDown(token: string): void {
    this.answers.set(token, { kind: 'unavailable' });
  }
  async resolve(token: string | null): Promise<AccountResult> {
    this.asked.push(token);
    return (token && this.answers.get(token)) || { kind: 'anonymous' };
  }
}

export interface Fixture {
  url: string;
  dir: string;
  config: MapsServerConfig;
  roles: RoleStore;
  accounts: FakeAccounts;
  registry: WorldRegistry;
  /** The Simulacrum's stores are `sandbox`; `store` and `flags` are the DSL world's, which most tests use. */
  store: MapStore;
  flags: FlagStore;
  worldStores: (id: WorldId) => { store: MapStore; flags: FlagStore };
  audit: AuditLog;
  warnings: string[];
  stop(): Promise<void>;
}

export interface FixtureOptions {
  env?: NodeJS.ProcessEnv;
  roles?: Pick<RoleStore, 'isLocked' | 'tierFor'>;
  sso?: SsoSeams;
  /** Replaces the hub's username lookup used by role grants. */
  roleLookup?: AppDeps['roleLookup'];
  /** Skip the default hub settings, to test a deployment where sign-in is off. */
  noHub?: boolean;
  /** Replaces the sources the config would build (a counting fake, a folder). */
  sources?: WorldSources;
  /** Use the real clock instead of the fixed 2026-12-25 one. */
  realClock?: boolean;
}

export async function startFixture(options: FixtureOptions = {}): Promise<Fixture> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-server-'));
  const hub = options.noHub
    ? {}
    : { AUTH_SERVER_URL: 'http://hub.internal:62000', AUTH_SERVER_PUBLIC_URL: 'https://hub.example.test', SERVICE_PRIVATE_KEY_PATH: '/keys/service.key' };
  const config = loadConfig({ DATA_DIR: dir, PUBLIC_URL, ...hub, ...options.env });
  const warnings: string[] = [];
  const roles = new RoleStore(dir, (m) => warnings.push(m));
  const accounts = new FakeAccounts();
  const registry = new WorldRegistry(dir, (m) => warnings.push(m));
  const dsl = registry.get('dsl')!;
  const audit = new AuditLog(dir);
  const app = createApp({ config, roles: (options.roles as RoleStore | undefined) ?? roles, accounts, sso: options.sso, roleLookup: options.roleLookup, registry, sources: options.sources ?? createSources(config), audit, now: options.realClock ? undefined : () => new Date('2026-12-25T12:00:00Z') });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    dir,
    config,
    roles,
    accounts,
    registry,
    store: dsl.store,
    flags: dsl.flags,
    worldStores: (id) => registry.get(id)!,
    audit,
    warnings,
    stop: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

export interface CallOptions {
  token?: string;
  body?: unknown;
  headers?: Record<string, string>;
  /** Leave the same-origin header off (a cross-site or script write). */
  noRequestedWith?: boolean;
}

export interface Answer {
  status: number;
  headers: Headers;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a test helper: each test asserts the fields it needs
  json: any;
}

/** One request the way the editor makes it: the cookie, and the custom header on a write. */
export async function call(fx: Pick<Fixture, 'url'>, method: string, route: string, options: CallOptions = {}): Promise<Answer> {
  const headers: Record<string, string> = { ...options.headers };
  if (options.token) headers.Cookie = `${COOKIE_NAME}=${encodeURIComponent(options.token)}`;
  if (method !== 'GET' && method !== 'HEAD' && !options.noRequestedWith) headers[REQUESTED_WITH_HEADER] = REQUESTED_WITH_VALUE;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${fx.url}${route}`, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body), redirect: 'manual' });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, json };
}

/** A signed-in account at `tier` (no role row for `user`): returns the token to send as the cookie. */
export function signInAs(fx: Fixture, tier: 'user' | 'trusted' | 'builder' | 'manager' | 'admin' | 'owner', name: string = tier): string {
  const accountId = `acct-${name}`;
  const token = `token-${name}`;
  if (tier !== 'user') fx.roles.setTier(accountId, `${name}-person`, tier, 'test');
  fx.accounts.signIn(token, { accountId, username: `${name}-person` });
  return token;
}

/** A signed-in account the hub calls `globalRole`, with NO role row here (the case the bootstrap and the hub-admin grants are about). */
export function signInHubAs(fx: Fixture, globalRole: 'user' | 'admin' | 'owner', name: string = `hub-${globalRole}`): string {
  const token = `token-${name}`;
  fx.accounts.signIn(token, { accountId: `acct-${name}`, username: `${name}-person`, globalRole });
  return token;
}
