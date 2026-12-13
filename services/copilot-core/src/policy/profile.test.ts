import { ACTION_KINDS, FLOOR_KINDS, isFloorKind } from '../contracts';
import {
  CONNECTION_WORLDS,
  NO_PROFILE,
  PROFILE_BANNER,
  WORLD_LABELS,
  agreedWorld,
  connectionAgreement,
  isConnectionWorld,
  profileLiftsFloor,
  profilePermits,
  toConnectionWorld,
  worldLabel,
  type PermissionProfile,
} from './profile';

const SIMULACRUM_TRAINING: PermissionProfile = { world: 'sandbox', training: true };

describe('the permission profile (A77)', () => {
  it('has no profile by default, and that profile lifts nothing', () => {
    expect(NO_PROFILE).toEqual({ world: 'unknown', training: false });
    expect(profileLiftsFloor(NO_PROFILE)).toBe(false);
    expect(profileLiftsFloor(undefined)).toBe(false);
  });

  it('lifts the floor only for the Simulacrum with Claude training on', () => {
    expect(profileLiftsFloor(SIMULACRUM_TRAINING)).toBe(true);
    expect(profileLiftsFloor({ world: 'sandbox', training: false })).toBe(false);
    expect(profileLiftsFloor({ world: 'dsl', training: true })).toBe(false);
    expect(profileLiftsFloor({ world: 'unknown', training: true })).toBe(false);
  });

  it('a hand-built profile with a non-boolean training value does not lift it', () => {
    expect(profileLiftsFloor({ world: 'sandbox', training: 'true' } as unknown as PermissionProfile)).toBe(false);
    expect(profileLiftsFloor({ world: 'Sandbox', training: true } as unknown as PermissionProfile)).toBe(false);
  });

  it.each(FLOOR_KINDS.map((kind) => [kind]))('permits the floor kind %s under the lifting profile only', (kind) => {
    expect(profilePermits(SIMULACRUM_TRAINING, kind)).toBe(true);
    expect(profilePermits({ world: 'dsl', training: true }, kind)).toBe(false);
    expect(profilePermits({ world: 'sandbox', training: false }, kind)).toBe(false);
    expect(profilePermits(NO_PROFILE, kind)).toBe(false);
    expect(profilePermits(undefined, kind)).toBe(false);
  });

  it('is about the floor kinds alone: no other kind is "permitted" by it, so it never widens anything else', () => {
    for (const kind of ACTION_KINDS.filter((k) => !isFloorKind(k))) expect(profilePermits(SIMULACRUM_TRAINING, kind)).toBe(false);
  });

  it('reads a world from a source that may be wrong: anything but a known name is unknown', () => {
    for (const world of CONNECTION_WORLDS) expect(toConnectionWorld(world)).toBe(world);
    for (const bad of [undefined, null, '', 'SANDBOX', 'simulacrum', 5, {}, ['sandbox']]) expect(toConnectionWorld(bad)).toBe('unknown');
    expect(isConnectionWorld('sandbox')).toBe(true);
    expect(isConnectionWorld('moon')).toBe(false);
  });

  it('agrees on a world only when both readings say the same thing (a spoofed or missing one is unknown)', () => {
    expect(agreedWorld('sandbox', 'sandbox')).toBe('sandbox');
    expect(agreedWorld('dsl', 'dsl')).toBe('dsl');
    expect(agreedWorld('sandbox', 'dsl')).toBe('unknown');
    expect(agreedWorld('dsl', 'sandbox')).toBe('unknown');
    expect(agreedWorld('sandbox', undefined)).toBe('unknown');
    expect(agreedWorld(undefined, 'sandbox')).toBe('unknown');
    expect(agreedWorld('sandbox', 'sandbox ')).toBe('unknown');
  });

  it('has one banner text', () => {
    expect(PROFILE_BANNER).toBe('Simulacrum: Copilot may speak, destroy, spend and kill');
  });
});

describe('the connection labels (A78)', () => {
  it('names each world in one fixed set of words', () => {
    expect(WORLD_LABELS).toEqual({ dsl: 'DSL', sandbox: 'Simulacrum', unknown: 'unknown' });
    expect(worldLabel('dsl')).toBe('DSL');
    expect(worldLabel('sandbox')).toBe('Simulacrum');
  });

  it.each([undefined, null, '', 'production', 'Sandbox', 7, {}])('labels %p as unknown, never as a game', (value) => {
    expect(worldLabel(value)).toBe('unknown');
  });

  it.each([
    ['dsl', 'dsl', 'agree'],
    ['sandbox', 'sandbox', 'agree'],
    ['dsl', 'sandbox', 'mismatch'],
    ['sandbox', 'dsl', 'mismatch'],
    ['unknown', 'dsl', 'unknown'],
    ['sandbox', 'unknown', 'unknown'],
    ['unknown', 'unknown', 'unknown'],
    [undefined, 'dsl', 'unknown'],
    ['dsl', 'nonsense', 'unknown'],
  ])('receiving %p and sending %p is %s', (receiving, sending, expected) => {
    expect(connectionAgreement(receiving, sending)).toBe(expected);
  });
});
