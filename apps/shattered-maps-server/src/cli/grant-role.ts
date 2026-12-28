import { SERVICE_TIERS } from '@shatteredarchive/services-server';

import { loadConfig } from '../config.js';
import { RoleStore, isServiceTier } from '../role-store.js';

/**
 * The host command that decides who holds which tier here (there is no role screen in the editor):
 *   grant-role grant <accountId> <username> <tier>
 *   grant-role revoke <accountId>
 *   grant-role list
 * Run it where the data folder is (`docker exec <container> node dist/cli/grant-role-bin.js ...`). It prints to the operator's terminal only.
 */
export interface Io {
  out: (line: string) => void;
  err: (line: string) => void;
}

const USAGE = `usage: grant-role grant <accountId> <username> <tier> | revoke <accountId> | list   (tiers: ${SERVICE_TIERS.join(', ')})`;

export function runGrantRole(argv: string[], env: NodeJS.ProcessEnv, io: Io, now: Date = new Date()): number {
  const [command, ...rest] = argv;
  let roles: RoleStore;
  try {
    roles = new RoleStore(loadConfig(env).dataDir, (m) => io.err(m));
  } catch (e) {
    io.err((e as Error).message);
    return 2;
  }
  try {
    if (command === 'list' && rest.length === 0) {
      for (const g of roles.list()) io.out(`${g.tier}\t${g.accountId}\t${g.username}\t${g.grantedAt}`);
      return 0;
    }
    if (command === 'grant' && rest.length === 3) {
      const [accountId, username, tier] = rest;
      if (!isServiceTier(tier)) {
        io.err(`unknown tier "${tier}". ${USAGE}`);
        return 2;
      }
      roles.setTier(accountId, username, tier, 'host-cli', now);
      io.out(`granted ${tier} to ${accountId}`);
      return 0;
    }
    if (command === 'revoke' && rest.length === 1) {
      io.out(roles.remove(rest[0]) ? `revoked ${rest[0]}` : `${rest[0]} had no role here`);
      return 0;
    }
  } catch (e) {
    io.err((e as Error).message);
    return 1;
  }
  io.err(USAGE);
  return 2;
}
