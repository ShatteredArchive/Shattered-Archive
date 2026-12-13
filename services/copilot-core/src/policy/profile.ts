import { isFloorKind, type ActionKind } from '../contracts.js';

/**
 * Which game the connection is to, as the code that asks knows it. `unknown` is the default and the answer for anything that is not
 * positively one of the other two: a missing, malformed or disagreeing source never becomes `sandbox`.
 */
export type ConnectionWorld = 'dsl' | 'sandbox' | 'unknown';

export const CONNECTION_WORLDS: readonly ConnectionWorld[] = ['dsl', 'sandbox', 'unknown'];

/**
 * What a connection is allowed to have Copilot do on its own. Two things must both hold before the floor kinds (speak, spend or lose,
 * destroy, kill a player) may run by themselves: the connection is verified as the Simulacrum, and Claude's training mode is on
 * (owner decision 2026-12-11, plan A77). Nothing a player can switch widens it: it is derived, never stored.
 */
export interface PermissionProfile {
  world: ConnectionWorld;
  /** Claude's training mode is on (the server turns it off by itself whenever the connection is not the Simulacrum's). */
  training: boolean;
}

/** No world, no training: the DSL's behaviour, and what every caller that does not pass a profile gets. */
export const NO_PROFILE: PermissionProfile = Object.freeze({ world: 'unknown', training: false }) as PermissionProfile;

/** The text the Copilot window shows while the profile is on. One text, so the window, the docs and the tests agree. */
export const PROFILE_BANNER = 'Simulacrum: Copilot may speak, destroy, spend and kill';

export function isConnectionWorld(value: unknown): value is ConnectionWorld {
  return typeof value === 'string' && (CONNECTION_WORLDS as readonly string[]).includes(value);
}

/** The world as a string from a source that may be wrong (a request, storage): anything but a known name is `unknown`. */
export function toConnectionWorld(value: unknown): ConnectionWorld {
  return isConnectionWorld(value) ? value : 'unknown';
}

/**
 * Two readings of the same connection (the server's and the client's) are combined to the world both agree on. Any disagreement, or
 * a missing reading, is `unknown`: the profile is on only when both sources independently say the Simulacrum.
 */
export function agreedWorld(server: unknown, client: unknown): ConnectionWorld {
  const a = toConnectionWorld(server);
  const b = toConnectionWorld(client);
  return a === b ? a : 'unknown';
}

/** True when the profile is the one that lifts the floor: the Simulacrum, in Claude's training mode. Everything else keeps the floor. */
export function profileLiftsFloor(profile: PermissionProfile | undefined): boolean {
  return profile !== undefined && profile.world === 'sandbox' && profile.training === true;
}

/** True when `kind` may run by itself under `profile`: only a floor kind needs the profile, and only the lifting profile has it. */
export function profilePermits(profile: PermissionProfile | undefined, kind: ActionKind): boolean {
  return isFloorKind(kind) && profileLiftsFloor(profile);
}

/** What the window calls each connection. One table, so the labels, the pilot's assertions and the docs say the same words. */
export const WORLD_LABELS: Readonly<Record<ConnectionWorld, string>> = Object.freeze({ dsl: 'DSL', sandbox: 'Simulacrum', unknown: 'unknown' });

export function worldLabel(world: unknown): string {
  return WORLD_LABELS[toConnectionWorld(world)];
}

/**
 * Whether what Copilot reads from (the server's connection) and what it sends to (this browser's connection) are the same game.
 * `mismatch` only when both are positively known and differ: that blocks sending. `unknown` (one side has not seen a connection) neither
 * blocks nor confirms, so the window shows it plainly and Copilot keeps working as before.
 */
export type ConnectionAgreement = 'agree' | 'mismatch' | 'unknown';

export function connectionAgreement(receiving: unknown, sending: unknown): ConnectionAgreement {
  const a = toConnectionWorld(receiving);
  const b = toConnectionWorld(sending);
  if (a === 'unknown' || b === 'unknown') return 'unknown';
  return a === b ? 'agree' : 'mismatch';
}
