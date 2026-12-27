import fs from 'node:fs';
import path from 'node:path';

import { SERVICE_TIERS, type ServiceTier } from '@shatteredarchive/services-server';

/**
 * This service's own roles: who holds which tier of the hub's service ladder here. The same shape as the Builder's and the Simulacrum's
 * `roles.json`, but a separate file in this server's data folder, so the shared one is never touched.
 *
 * A missing file is "nobody has a role yet". A file that cannot be read locks the store (every account reads as `user`, and `isLocked()`
 * tells the routes to answer 503 instead of 403), and it unlocks by itself when the file changes or is removed, with no restart.
 * A row whose tier this build does not know (a newer ladder) is skipped, never promoted.
 */
export interface RoleGrant {
  accountId: string;
  username: string;
  tier: ServiceTier;
  grantedBy: string;
  grantedAt: string;
}

const ROLES_FILE = 'roles.json';

export function isServiceTier(value: unknown): value is ServiceTier {
  return typeof value === 'string' && (SERVICE_TIERS as readonly string[]).includes(value);
}

function isRoleShape(value: unknown): value is Record<string, unknown> & { accountId: string; username: string; grantedBy: string; grantedAt: string } {
  if (typeof value !== 'object' || value === null) return false;
  const g = value as Record<string, unknown>;
  return typeof g.accountId === 'string' && typeof g.username === 'string' && typeof g.tier === 'string' && typeof g.grantedBy === 'string' && typeof g.grantedAt === 'string';
}

export class RoleStore {
  private readonly filePath: string;
  private grants: RoleGrant[] = [];
  private seenMtimeMs: number | null = null;
  private locked = false;

  /** `warn` receives row positions, never account names (those are Personal and stay out of logs). */
  constructor(
    private readonly dataDir: string,
    private readonly warn: (message: string) => void = (m) => console.warn(m),
  ) {
    this.filePath = path.join(dataDir, ROLES_FILE);
  }

  private load(): RoleGrant[] {
    let mtimeMs: number | null;
    try {
      mtimeMs = fs.statSync(this.filePath).mtimeMs;
    } catch {
      this.grants = [];
      this.seenMtimeMs = null;
      this.locked = false;
      return this.grants;
    }
    if (mtimeMs === this.seenMtimeMs) return this.grants;
    this.seenMtimeMs = mtimeMs;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as unknown;
      if (!Array.isArray(parsed) || !parsed.every(isRoleShape)) throw new Error('not a list of role rows');
      const kept: RoleGrant[] = [];
      parsed.forEach((row, index) => {
        if (isServiceTier(row.tier)) kept.push({ accountId: row.accountId, username: row.username, tier: row.tier, grantedBy: row.grantedBy, grantedAt: row.grantedAt });
        else this.warn(`[roles] row ${index} names a tier this build does not know; it is ignored`);
      });
      this.grants = kept;
      this.locked = false;
    } catch (e) {
      this.grants = [];
      this.locked = true;
      this.warn(`[roles] cannot read ${this.filePath} (${(e as Error).message}); every account reads as user and writes are refused until the file is fixed or removed`);
    }
    return this.grants;
  }

  /** The roles file could not be read. Writes must answer 503 while this is true. */
  isLocked(): boolean {
    this.load();
    return this.locked;
  }

  /** No row is a normal state and means `user`, the floor of the ladder. */
  tierFor(accountId: string): ServiceTier {
    return this.load().find((g) => g.accountId === accountId)?.tier ?? 'user';
  }

  list(): RoleGrant[] {
    return this.load().slice();
  }

  /** Adds or replaces a grant. Refuses while the file is unreadable, so a fix on the host is never overwritten. */
  setTier(accountId: string, username: string, tier: ServiceTier, grantedBy: string, now: Date = new Date()): RoleGrant {
    const grants = this.load();
    if (this.locked) throw new Error('the roles file cannot be read; fix or remove it on the host first');
    const record: RoleGrant = { accountId, username, tier, grantedBy, grantedAt: now.toISOString() };
    const next = grants.filter((g) => g.accountId !== accountId);
    next.push(record);
    this.persist(next);
    return record;
  }

  /** True when nobody has a row yet: the window in which the first hub owner or admin becomes this service's owner. A locked file is never empty. */
  isEmpty(): boolean {
    return this.load().length === 0 && !this.locked;
  }

  /** Returns whether a row was removed. */
  remove(accountId: string): boolean {
    const grants = this.load();
    if (this.locked) throw new Error('the roles file cannot be read; fix or remove it on the host first');
    const next = grants.filter((g) => g.accountId !== accountId);
    if (next.length === grants.length) return false;
    this.persist(next);
    return true;
  }

  private persist(grants: RoleGrant[]): void {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(grants, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
    this.grants = grants;
    this.seenMtimeMs = fs.statSync(this.filePath).mtimeMs;
    this.locked = false;
  }
}
