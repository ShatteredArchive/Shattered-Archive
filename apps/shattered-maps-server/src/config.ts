import path from 'node:path';

import { isWithholdEntry } from './file-names.js';

/** Runtime knobs for shattered-maps-server. Only the data folder is needed to run; sign-in needs the hub settings (a missing one turns sign-in off, not the server). */
export interface MapsServerConfig {
  readonly serviceName: string;
  readonly port: number;
  /** Where `working-copy.json`, `flags.json`, `roles.json` and `audit.jsonl` live (a host-mounted folder in the deployed stack). */
  readonly dataDir: string;
  /** Hub URL for server-to-server calls (introspect, code exchange). Never the browser-facing one. */
  readonly authServerUrl?: string;
  /** Hub URL the browser is sent to for sign-in. */
  readonly authServerPublicUrl?: string;
  /** This service's registered private key (`register-service` output). */
  readonly servicePrivateKeyPath?: string;
  /** The origin the browser uses for this service, no trailing slash (the SSO redirect URI is built from it). */
  readonly publicUrl?: string;
  /** The session cookie carries `Secure`. Follows `PUBLIC_URL` unless `COOKIE_SECURE` says otherwise. */
  readonly cookieSecure: boolean;
  /** The most bytes `PUT /api/map` accepts. nginx's cap for that one route sits above it, so this is the cap a caller sees. */
  readonly maxMapBytes: number;
  /** Express `trust proxy` (the edge and the front proxy sit in front). */
  readonly trustProxy: boolean | number;
  /** The DSL's published slice folder as this process sees it (a read-only mount). Absent: the DSL world has no source. */
  readonly dslWorldMapDir?: string;
  /** `DSL_WORLD_MAP_PUBLISH=true` with a `DSL_WORLD_MAP_DIR`: the editor may write the published slices into that folder (the mount must then be writable). Off by default, and never set in production: the DSL working tree is the owner's to commit. */
  readonly dslPublishEnabled: boolean;
  /** `DSL_WORLD_MAP_RELEASE_DIR`: a second folder a publish also writes, the DSL repository's own `wwwroot/data/world-map` that a commit and a deploy ship. Read only with the publish switch on; never the same folder as `DSL_WORLD_MAP_DIR`. */
  readonly dslReleaseDir?: string;
  /** The MUD Builder's address for server-to-server reads of its area files. Absent: the Simulacrum world has no source. */
  readonly builderUrl?: string;
  /** Area files the Simulacrum load leaves out (the private Arkane mirror): file names, or prefixes ending in `*`. Each entry must match a listed file or the load is refused. */
  readonly sandboxWithhold: readonly string[];
  /** The longest a load or replace may spend reading its source. Kept below the proxies' read timeout. */
  readonly sourceTimeoutMs: number;
  /** `MAPS_SUBMISSIONS_DIR`: the folder shared with the site's sync job (`inbox/` in, `outbox/` out). Absent: there is no review queue. Set in the dev stack only. */
  readonly submissionsDir?: string;
  /** `FREE_PLACEMENT=true`: a save may carry positions with up to two decimals. Off (the default): whole cells only, as before. Rollout: viewers first, this flag last. */
  readonly freePlacement: boolean;
}

export const SERVICE_NAME = 'shattered-maps-server';
export const DEFAULT_PORT = 22000;
export const DEFAULT_MAX_MAP_BYTES = 64 * 1024 * 1024;
const MIN_MAX_MAP_BYTES = 1024;
const MAX_MAX_MAP_BYTES = 256 * 1024 * 1024;
export const DEFAULT_SOURCE_TIMEOUT_MS = 60_000;
const MIN_SOURCE_TIMEOUT_MS = 1_000;
const MAX_SOURCE_TIMEOUT_MS = 100_000;
const WITHHOLD_MAX_ENTRIES = 200;

function readIntInRange(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max} (got "${raw}")`);
  }
  return value;
}

function readUrl(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const raw = env[name]?.trim();
  if (!raw) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`${name} is not a URL`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error(`${name} must be an http or https URL`);
  return raw.replace(/\/+$/, '');
}

/** A comma list of file names, each exact or a prefix ending in `*`. A path, a dot name, a bare `*` or an over-long entry is a startup refusal that names the variable. */
function readFileNameList(env: NodeJS.ProcessEnv, name: string): string[] {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return [];
  const names = [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => s !== ''))];
  if (names.length > WITHHOLD_MAX_ENTRIES) throw new Error(`${name} lists more than ${WITHHOLD_MAX_ENTRIES} names`);
  for (const n of names) {
    if (!isWithholdEntry(n)) throw new Error(`${name} must be file names or prefixes ending in *, separated by commas`);
  }
  return names;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): MapsServerConfig {
  const publicUrl = readUrl(env, 'PUBLIC_URL');
  const secureEnv = env.COOKIE_SECURE;
  const cookieSecure = secureEnv === 'true' ? true : secureEnv === 'false' ? false : (publicUrl?.startsWith('https://') ?? false);
  const trust = env.TRUST_PROXY;
  const dslWorldMapDir = env.DSL_WORLD_MAP_DIR?.trim() ? path.resolve(env.DSL_WORLD_MAP_DIR.trim()) : undefined;
  const dslPublishEnabled = env.DSL_WORLD_MAP_PUBLISH === 'true' && dslWorldMapDir !== undefined;
  const releaseRaw = env.DSL_WORLD_MAP_RELEASE_DIR?.trim();
  const dslReleaseDir = dslPublishEnabled && releaseRaw ? path.resolve(releaseRaw) : undefined;
  if (dslReleaseDir !== undefined && dslReleaseDir === dslWorldMapDir) throw new Error('DSL_WORLD_MAP_RELEASE_DIR must be a different folder from DSL_WORLD_MAP_DIR');
  return {
    serviceName: SERVICE_NAME,
    port: readIntInRange(env, 'PORT', DEFAULT_PORT, 1, 65535),
    dataDir: path.resolve(env.DATA_DIR?.trim() || './data'),
    authServerUrl: readUrl(env, 'AUTH_SERVER_URL'),
    authServerPublicUrl: readUrl(env, 'AUTH_SERVER_PUBLIC_URL'),
    servicePrivateKeyPath: env.SERVICE_PRIVATE_KEY_PATH?.trim() || undefined,
    publicUrl,
    cookieSecure,
    maxMapBytes: readIntInRange(env, 'MAX_MAP_BYTES', DEFAULT_MAX_MAP_BYTES, MIN_MAX_MAP_BYTES, MAX_MAX_MAP_BYTES),
    // one proxy hop by default (the edge); the front proxy's address is made real by the edge's own set_real_ip_from
    trustProxy: trust === 'false' ? false : trust !== undefined && /^\d+$/.test(trust) ? Number(trust) : 1,
    dslWorldMapDir,
    dslPublishEnabled,
    dslReleaseDir,
    builderUrl: readUrl(env, 'BUILDER_URL'),
    sandboxWithhold: readFileNameList(env, 'SANDBOX_WITHHOLD'),
    sourceTimeoutMs: readIntInRange(env, 'SOURCE_TIMEOUT_MS', DEFAULT_SOURCE_TIMEOUT_MS, MIN_SOURCE_TIMEOUT_MS, MAX_SOURCE_TIMEOUT_MS),
    freePlacement: env.FREE_PLACEMENT === 'true',
    submissionsDir: env.MAPS_SUBMISSIONS_DIR?.trim() ? path.resolve(env.MAPS_SUBMISSIONS_DIR.trim()) : undefined,
  };
}
