import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { IntrospectResult } from '@shatteredarchive/services-server';

import { ApiError } from './errors.js';
import { createAccountResolver, requireAccount, type AccountResolver, type AccountResult } from './session-account.js';

const config = { authServerUrl: 'http://hub.internal:62000', servicePrivateKeyPath: '/keys/service.key' };
const ok = (over: Partial<IntrospectResult> = {}): IntrospectResult => ({ valid: true, service: 'shattered-maps-server', accountId: 'acct-1', username: 'someone', ...over });
const resolverWith = (answer: () => Promise<IntrospectResult>, extra: { timeoutMs?: number } = {}) =>
  createAccountResolver(config, { introspect: answer, readKey: () => 'KEY', ...extra });

describe('createAccountResolver', () => {
  it('is not-configured without a hub URL or a key, whatever the token', async () => {
    expect(await createAccountResolver({ servicePrivateKeyPath: '/k' }).resolve('t')).toEqual({ kind: 'not-configured' });
    expect(await createAccountResolver({ authServerUrl: 'http://h' }).resolve(null)).toEqual({ kind: 'not-configured' });
  });

  it('is anonymous with no token, without asking the hub', async () => {
    const asked = jest.fn();
    const r = resolverWith(async () => {
      asked();
      return ok();
    });
    expect(await r.resolve(null)).toEqual({ kind: 'anonymous' });
    expect(await r.resolve('')).toEqual({ kind: 'anonymous' });
    expect(asked).not.toHaveBeenCalled();
  });

  it('resolves an account, asking the hub with this service name and the key text', async () => {
    const call = jest.fn(async () => ok());
    const r = createAccountResolver(config, { introspect: call, readKey: (p) => `KEY-AT-${p}` });
    expect(await r.resolve('tok')).toEqual({ kind: 'account', account: { accountId: 'acct-1', username: 'someone' } });
    expect(call).toHaveBeenCalledWith('http://hub.internal:62000', 'shattered-maps-server', 'KEY-AT-/keys/service.key', 'tok');
  });

  it('carries the hub-wide role through, for the bootstrap and the role routes', async () => {
    const r = createAccountResolver(config, { introspect: async () => ok({ globalRole: 'admin' }), readKey: () => 'k' });
    expect(await r.resolve('tok')).toEqual({ kind: 'account', account: { accountId: 'acct-1', username: 'someone', globalRole: 'admin' } });
  });

  it('reads the key file at the configured path when no reader is injected', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-key-'));
    const keyPath = path.join(dir, 'service.key');
    fs.writeFileSync(keyPath, 'PEM-TEXT');
    const call = jest.fn(async () => ok());
    try {
      await createAccountResolver({ authServerUrl: 'http://h', servicePrivateKeyPath: keyPath }, { introspect: call }).resolve('tok');
      expect(call).toHaveBeenCalledWith('http://h', 'shattered-maps-server', 'PEM-TEXT', 'tok');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('falls back to the account id when the hub gives no username', async () => {
    const r = resolverWith(async () => ok({ username: undefined }));
    expect(await r.resolve('tok')).toEqual({ kind: 'account', account: { accountId: 'acct-1', username: 'acct-1' } });
  });

  it.each([
    ['an invalid token', { valid: false }],
    ['a token minted for another service', { service: 'simulacrum-server' }],
    ['a valid token with no account', { accountId: undefined }],
  ])('is anonymous for %s', async (_name, over) => {
    expect(await resolverWith(async () => ok(over as Partial<IntrospectResult>)).resolve('tok')).toEqual({ kind: 'anonymous' });
  });

  it('is unavailable when the hub errors, when the key cannot be read, and when it does not answer in time (E8)', async () => {
    expect(await resolverWith(async () => Promise.reject(new Error('introspect failed: 401'))).resolve('tok')).toEqual({ kind: 'unavailable' });
    const unreadable = createAccountResolver(config, {
      introspect: async () => ok(),
      readKey: () => {
        throw new Error('ENOENT');
      },
    });
    expect(await unreadable.resolve('tok')).toEqual({ kind: 'unavailable' });
    expect(await resolverWith(() => new Promise<IntrospectResult>(() => undefined), { timeoutMs: 20 }).resolve('tok')).toEqual({ kind: 'unavailable' });
  });
});

describe('requireAccount', () => {
  const fixed = (result: AccountResult): AccountResolver => ({ resolve: async () => result });
  const failure = async (result: AccountResult): Promise<ApiError> => {
    try {
      await requireAccount(fixed(result), { headers: {} });
    } catch (e) {
      return e as ApiError;
    }
    throw new Error('did not refuse');
  };

  it('returns the account', async () => {
    const account = { accountId: 'a', username: 'u' };
    expect(await requireAccount(fixed({ kind: 'account', account }), { headers: {} })).toEqual(account);
  });

  it('answers 401 for anonymous, and 503 with a reason when sign-in is off or the hub could not be asked', async () => {
    expect(await failure({ kind: 'anonymous' })).toMatchObject({ status: 401, code: 'unauthorized' });
    expect(await failure({ kind: 'not-configured' })).toMatchObject({ status: 503, code: 'sign-in-off' });
    expect(await failure({ kind: 'unavailable' })).toMatchObject({ status: 503, code: 'hub-unavailable' });
  });

  it('reads the token from the cookie or the bearer header', async () => {
    const seen: (string | null)[] = [];
    const resolver: AccountResolver = {
      resolve: async (t) => {
        seen.push(t);
        return { kind: 'anonymous' };
      },
    };
    await expect(requireAccount(resolver, { headers: { cookie: 'shattered_maps_token=abc' } })).rejects.toBeInstanceOf(ApiError);
    await expect(requireAccount(resolver, { headers: { authorization: 'Bearer xyz' } })).rejects.toBeInstanceOf(ApiError);
    expect(seen).toEqual(['abc', 'xyz']);
  });
});
