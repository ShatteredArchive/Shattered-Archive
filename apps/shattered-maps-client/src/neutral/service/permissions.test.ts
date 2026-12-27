import type { NeutralAction } from '../store';
import { WHO } from '../../testing/serviceFakes';
import { guardReason, neededFor, reasonFor } from './permissions';
import { candidatesMap } from '../../testing/neutralFixtures';

/** The editor keeps no permission table: controls follow `whoami.can`, and these only word the reason (GATE-01 courtesy, E18). */

const META = { at: '2026-12-25' };

describe('reasonFor: the plain words for "not allowed"', () => {
  it('is null for what the account may do', () => {
    expect(reasonFor(WHO.trusted(), 'arrange')).toBeNull();
    expect(reasonFor(WHO.builder(), 'create')).toBeNull();
  });

  it('asks a viewer to sign in, or says signing in is not set up', () => {
    expect(reasonFor(WHO.anonymous(), 'arrange')).toBe('Sign in to arrange the map.');
    expect(reasonFor(WHO.anonymousNoSignIn(), 'arrange')).toMatch(/not set up/);
  });

  it('tells an account with no role it can only look, and a trusted one what is beyond it, without naming a tier', () => {
    expect(reasonFor(WHO.noRole(), 'edit')).toBe('Your account can look at the map but not change it.');
    const trusted = reasonFor(WHO.trusted(), 'accept');
    expect(trusted).toBe('Your account is not allowed to accept or reject candidates.');
    for (const text of [trusted, reasonFor(WHO.trusted(), 'create'), reasonFor(WHO.noRole(), 'edit'), reasonFor(WHO.anonymous(), 'create')]) {
      expect(text).not.toMatch(/builder|trusted|admin|owner|manager/i);
    }
  });

  it('puts an unavailable hub or a locked role file before everything else', () => {
    expect(reasonFor({ ...WHO.anonymous(), hubUnavailable: true }, 'arrange')).toMatch(/sign-in service did not answer/);
    expect(reasonFor({ ...WHO.noRole(), rolesLocked: true }, 'edit')).toMatch(/cannot read its list/);
  });
});

describe('neededFor: which answer of the server an action waits for', () => {
  const table: [NeutralAction, string | null][] = [
    [{ type: 'arrange-move', target: { level: 'room', id: 'r' }, x: 0, y: 0, meta: META }, 'arrange'],
    [{ type: 'arrange-reset', target: [], meta: META }, 'arrange'],
    [{ type: 'arrange-undo' }, 'arrange'],
    [{ type: 'edit-room', id: 'r', edits: {}, meta: META }, 'edit'],
    [{ type: 'edit-link', id: 'l', edits: {}, meta: META }, 'edit'],
    [{ type: 'accept-room', id: 'r', meta: META }, 'accept'],
    [{ type: 'reject', kind: 'room', id: 'r', meta: META }, 'accept'],
    [{ type: 'open-audited', map: candidatesMap() }, 'never'],
    [{ type: 'reset-audited' }, 'never'],
    [{ type: 'focus', focus: { level: 'world' } }, null],
    [{ type: 'notice', notice: null }, null],
  ];
  it.each(table)('%j', (action, needed) => {
    expect(neededFor(action)).toBe(needed);
  });
});

describe('guardReason', () => {
  it('lets an allowed action and a read-only one through', () => {
    expect(guardReason(WHO.trusted(), { type: 'arrange-undo' })).toBeNull();
    expect(guardReason(WHO.anonymous(), { type: 'focus', focus: { level: 'world' } })).toBeNull();
  });

  it('refuses a disallowed action with the reason, and replacing the shared map from a file for everyone', () => {
    expect(guardReason(WHO.anonymous(), { type: 'arrange-undo' })).toBe('Sign in to arrange the map.');
    expect(guardReason(WHO.trusted(), { type: 'accept-room', id: 'r', meta: META })).toMatch(/not allowed to accept/);
    expect(guardReason(WHO.builder(), { type: 'reset-audited' })).toMatch(/not replaced or emptied/);
  });
});
