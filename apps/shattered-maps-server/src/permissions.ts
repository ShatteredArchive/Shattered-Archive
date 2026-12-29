import { SERVICE_TIERS, tierRank, type ServiceTier } from '@shatteredarchive/services-server';

/**
 * What each kind of write needs. The ladder is the hub's service ladder (highest first); "builder or higher" is a rank comparison, so
 * manager, admin and owner pass every builder check. Reading needs nothing and is not listed.
 *
 * The scope is where per-world rules will go later (the item says permissions apply over the whole service today). It is accepted and
 * ignored, so adding a world rule is a change to this table only.
 */
export type Action = 'arrange' | 'edit' | 'flag' | 'review-flags' | 'accept' | 'create' | 'delete' | 'load' | 'replace' | 'publish';

export interface PermissionScope {
  world?: string;
}

const REQUIRED: Record<Action, ServiceTier> = {
  arrange: 'trusted',
  edit: 'trusted',
  flag: 'trusted',
  'review-flags': 'builder',
  accept: 'builder',
  create: 'builder',
  /** Fill a world's empty copy from its source. */
  load: 'builder',
  /** Replace a filled copy from its source (after the preview of what would be lost). */
  replace: 'manager',
  /** Write the saved map into the site's published folder (only where the host turned publishing on). */
  publish: 'builder',
  /** Remove an entry, and only one the account added itself (authors.ts). */
  delete: 'builder',
};

export function requiredTier(action: Action, _scope?: PermissionScope): ServiceTier {
  return REQUIRED[action];
}

/** An anonymous caller (`null` or `undefined`) and a tier the ladder does not know both fail closed. */
export function can(tier: string | null | undefined, action: Action, scope?: PermissionScope): boolean {
  const needed = requiredTier(action, scope);
  if (typeof tier !== 'string') return false;
  const have = tierRank(SERVICE_TIERS, tier);
  return have !== -1 && have <= tierRank(SERVICE_TIERS, needed);
}

/** What `GET /api/whoami` tells the editor, so the editor never carries its own copy of the table. */
export interface Capabilities {
  arrange: boolean;
  edit: boolean;
  flag: boolean;
  reviewFlags: boolean;
  accept: boolean;
  create: boolean;
  load: boolean;
  replace: boolean;
  publish: boolean;
  delete: boolean;
}

export function capabilities(tier: string | null | undefined, scope?: PermissionScope): Capabilities {
  return {
    arrange: can(tier, 'arrange', scope),
    edit: can(tier, 'edit', scope),
    flag: can(tier, 'flag', scope),
    reviewFlags: can(tier, 'review-flags', scope),
    accept: can(tier, 'accept', scope),
    create: can(tier, 'create', scope),
    load: can(tier, 'load', scope),
    replace: can(tier, 'replace', scope),
    publish: can(tier, 'publish', scope),
    delete: can(tier, 'delete', scope),
  };
}
