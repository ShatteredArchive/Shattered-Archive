import { SERVICE_TIERS } from '@shatteredarchive/services-server';

import { can, capabilities, requiredTier, type Action } from './permissions.js';

const ACTIONS: Action[] = ['arrange', 'edit', 'flag', 'review-flags', 'accept', 'create', 'delete', 'load', 'replace', 'publish'];

describe('requiredTier', () => {
  it('names the tier each action needs, and nobody for delete', () => {
    expect(ACTIONS.map((a) => [a, requiredTier(a)])).toEqual([
      ['arrange', 'trusted'],
      ['edit', 'trusted'],
      ['flag', 'trusted'],
      ['review-flags', 'builder'],
      ['accept', 'builder'],
      ['create', 'builder'],
      ['delete', null],
      ['load', 'builder'],
      ['replace', 'manager'],
      ['publish', 'builder'],
    ]);
  });

  it('accepts a scope and gives the same answer (per-world rules are a later table change)', () => {
    for (const action of ACTIONS) expect(requiredTier(action, { world: 'sandbox' })).toBe(requiredTier(action));
    expect(can('trusted', 'edit', { world: 'dsl' })).toBe(true);
    expect(can('user', 'edit', { world: 'dsl' })).toBe(false);
  });
});

describe('can', () => {
  const expected: Record<string, Action[]> = {
    owner: ['arrange', 'edit', 'flag', 'review-flags', 'accept', 'create', 'load', 'replace', 'publish'],
    admin: ['arrange', 'edit', 'flag', 'review-flags', 'accept', 'create', 'load', 'replace', 'publish'],
    manager: ['arrange', 'edit', 'flag', 'review-flags', 'accept', 'create', 'load', 'replace', 'publish'],
    builder: ['arrange', 'edit', 'flag', 'review-flags', 'accept', 'create', 'load', 'publish'],
    trusted: ['arrange', 'edit', 'flag'],
    user: [],
  };

  it.each(SERVICE_TIERS.map((t) => [t]))('%s may do exactly its actions', (tier) => {
    const allowed = ACTIONS.filter((a) => can(tier, a));
    expect(allowed).toEqual(expected[tier]);
  });

  it('refuses delete for every tier', () => {
    for (const tier of SERVICE_TIERS) expect(can(tier, 'delete')).toBe(false);
  });

  it('fails closed for an anonymous caller and for a tier the ladder does not know', () => {
    for (const tier of [null, undefined, '', 'superuser', 'BUILDER']) {
      for (const action of ACTIONS) expect(can(tier, action)).toBe(false);
    }
  });
});

describe('capabilities', () => {
  it('is the whoami map: all false for anonymous, trusted may arrange but not create, builder may create', () => {
    expect(capabilities(null)).toEqual({ arrange: false, edit: false, flag: false, reviewFlags: false, accept: false, create: false, load: false, replace: false, publish: false });
    expect(capabilities('trusted')).toEqual({ arrange: true, edit: true, flag: true, reviewFlags: false, accept: false, create: false, load: false, replace: false, publish: false });
    expect(capabilities('builder')).toEqual({ arrange: true, edit: true, flag: true, reviewFlags: true, accept: true, create: true, load: true, replace: false, publish: true });
    expect(capabilities('manager')).toEqual({ ...capabilities('builder'), replace: true });
    expect(capabilities('owner')).toEqual(capabilities('manager'));
  });
});
