import type { NeutralAction } from '../store';
import type { Capabilities, WhoAmI } from './serviceClient';

/**
 * What the editor says when something is not allowed, and which of the server's answers (`whoami.can`) each action waits for.
 *
 * The SERVER decides. Nothing here says which tier may do what (there is no copy of the permission table in the editor): a control is
 * enabled from `whoami.can`, and a refused write is shown with the server's own words. This only keeps a person from making a change the
 * server is already known to refuse, and says why in plain terms (edge case GATE-01 is about the server; this is its courtesy).
 */

export type Capability = keyof Capabilities;

const VERB: Record<Capability, string> = {
  arrange: 'arrange the map',
  edit: 'edit rooms and links',
  flag: 'flag something for review',
  reviewFlags: 'review flags',
  accept: 'accept or reject candidates',
  create: 'create new entries',
  load: 'fill a world from its source',
  replace: 'replace a world from its source',
  publish: 'publish the map',
  delete: 'delete what you added',
};

/** Why `capability` is not available to `who`, or `null` when it is. */
export function reasonFor(who: WhoAmI, capability: Capability): string | null {
  if (who.can[capability]) return null;
  if (who.hubUnavailable) return 'The sign-in service did not answer, so nothing can be changed right now. Try again in a moment.';
  if (who.rolesLocked) return 'The server cannot read its list of who may do what, so nothing can be changed right now.';
  if (!who.signedIn) return who.signInAvailable ? `Sign in to ${VERB[capability]}.` : 'Signing in is not set up on this server, so the map can only be looked at.';
  const any = Object.values(who.can).some(Boolean);
  return any ? `Your account is not allowed to ${VERB[capability]}.` : 'Your account can look at the map but not change it.';
}

/** The capability an action needs, or `null` for one that changes nothing the server keeps. */
export function neededFor(action: NeutralAction): Capability | 'never' | null {
  switch (action.type) {
    case 'arrange-move':
    case 'arrange-reset':
    case 'arrange-undo':
      return 'arrange';
    case 'edit-room':
    case 'edit-link':
    case 'portal-state':
    case 'apply-layout':
    case 'apply-map-layout':
      return 'edit';
    case 'create-entry':
      return 'create';
    case 'remove-entry':
      return 'delete';
    case 'accept-room':
    case 'accept-link':
    case 'accept-many':
    case 'reject':
    case 'reopen':
      return 'accept';
    // the shared map is never replaced or emptied from a file: only single entries this account added are removed
    case 'open-audited':
    case 'reset-audited':
      return 'never';
    default:
      return null;
  }
}

/** The reason an action must not run for `who` (shown instead of running it), or `null` to let it run. */
export function guardReason(who: WhoAmI, action: NeutralAction): string | null {
  const needed = neededFor(action);
  if (needed === null) return null;
  if (needed === 'never') return 'The shared map is not replaced or emptied from a file. Open the file as candidates and review it in.';
  return reasonFor(who, needed);
}
