import { goldenWire, reply, WHO } from '../../testing/serviceFakes';
import { STOCK_PLAN, STOCK_PREVIEW, WORLDS_LISTED } from '../../testing/serviceFakes';
import { anonymous, createServiceClient, isWorldId, readLoadedFromSource, readPublishResult, readReplaceResult, readSharedMap, readWhoAmI, readWorlds, SAVE_TIMEOUT_MS, SOURCE_TIMEOUT_MS, WORLD_IDS } from './serviceClient';

/** The editor's calls to the map server: what counts as "there is a server here", what each answer means, and what is sent. */

type Call = { input: string; init?: RequestInit };
const recorder = (answer: (input: string, init?: RequestInit) => Response | Promise<Response>) => {
  const calls: Call[] = [];
  const fetchFn = async (input: string, init?: RequestInit): Promise<Response> => {
    calls.push({ input, init });
    return answer(input, init);
  };
  return { calls, fetchFn };
};

const whoWire = (over: Record<string, unknown> = {}) => ({ ...WHO.trusted(), ...over });

describe('mine: what this account added', () => {
  const ask = (answer: () => Promise<Response>) => createServiceClient(answer).mine('dsl');

  it('reads the keys, and is empty for a server that does not say or cannot be reached', async () => {
    expect(await ask(async () => reply(200, { entries: ['room:r-1', 5, 'link:l-1'] }))).toEqual(['room:r-1', 'link:l-1']);
    expect(await ask(async () => reply(404, { message: 'no' }))).toEqual([]);
    expect(await ask(async () => reply(200, { other: true }))).toEqual([]);
    expect(await ask(async () => Promise.reject(new Error('offline')))).toEqual([]);
  });
});

describe('whoami: is there a map server behind this origin (E21, E31)', () => {
  it('reads the server’s JSON answer, asking the same origin with the session cookie', async () => {
    const { calls, fetchFn } = recorder(() => reply(200, whoWire()));
    const who = await createServiceClient(fetchFn).whoami();
    expect(who?.tier).toBe('trusted');
    expect(who?.can).toEqual({ arrange: true, edit: true, flag: true, reviewFlags: false, accept: false, create: false, load: false, replace: false, publish: false, delete: false });
    expect(calls).toHaveLength(1);
    expect(calls[0].input).toBe('/api/whoami');
    expect(calls[0].init?.credentials).toBe('same-origin');
    expect((calls[0].init?.headers as Record<string, string>)['X-Requested-With']).toBeUndefined();
  });

  it('keeps the hub-unavailable and roles-locked notes when the server sends them', async () => {
    const { fetchFn } = recorder(() => reply(200, whoWire({ hubUnavailable: true, rolesLocked: true })));
    const who = await createServiceClient(fetchFn).whoami();
    expect(who).toMatchObject({ hubUnavailable: true, rolesLocked: true });
  });

  it('is "no server" for a single page app answering 200 with HTML', async () => {
    const { fetchFn } = recorder(() => reply(200, '<!doctype html><html></html>', 'text/html'));
    expect(await createServiceClient(fetchFn).whoami()).toBeNull();
  });

  it('is "no server" when the answer names no content type at all', async () => {
    expect(await createServiceClient(recorder(() => reply(200, whoWire(), null)).fetchFn).whoami()).toBeNull();
  });

  it('is "no server" for a 404, a 500, a body that is JSON but not the answer, and malformed JSON', async () => {
    expect(await createServiceClient(recorder(() => reply(404, { message: 'nope' })).fetchFn).whoami()).toBeNull();
    expect(await createServiceClient(recorder(() => reply(500, {})).fetchFn).whoami()).toBeNull();
    expect(await createServiceClient(recorder(() => reply(200, { hello: 'world' })).fetchFn).whoami()).toBeNull();
    expect(await createServiceClient(recorder(() => reply(200, [1, 2])).fetchFn).whoami()).toBeNull();
    expect(await createServiceClient(recorder(() => reply(200, '{not json')).fetchFn).whoami()).toBeNull();
  });

  it('is "no server" when the network fails, and when no fetch exists at all', async () => {
    const down = createServiceClient(async () => {
      throw new TypeError('network down');
    });
    expect(await down.whoami()).toBeNull();
    expect(await createServiceClient(undefined).whoami()).toBeNull();
  });

  it('is "no server" when the origin does not answer in time, even if it ignores the abort', async () => {
    jest.useFakeTimers();
    try {
      const hung = createServiceClient(() => new Promise<Response>(() => undefined), 50);
      const pending = hung.whoami();
      await jest.advanceTimersByTimeAsync(60);
      expect(await pending).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('readWhoAmI: free placement', () => {
  it('is on only when the host says exactly true, and off for a missing, false or odd value (an older server)', () => {
    const answer = (extra: Record<string, unknown>) => readWhoAmI({ ...anonymous(true), ...extra });
    expect(answer({ freePlacement: true })?.freePlacement).toBe(true);
    for (const value of [false, undefined, 'true', 1, null]) expect(answer({ freePlacement: value })?.freePlacement).toBe(false);
    expect(anonymous(true).freePlacement).toBe(false);
    expect(anonymous(false).freePlacement).toBe(false);
  });
});

describe('readWhoAmI', () => {
  it('refuses an answer whose capability list is missing or incomplete, so a lookalike is not the server', () => {
    expect(readWhoAmI({ signedIn: false, signInAvailable: true })).toBeNull();
    expect(readWhoAmI({ signedIn: false, signInAvailable: true, can: { arrange: true } })).toBeNull();
    expect(readWhoAmI({ signedIn: 'yes', signInAvailable: true, can: {} })).toBeNull();
  });

  it('refuses a server that does not say whether the account may load or replace a world, so an older server falls back to the standalone Mapper (E19)', () => {
    const { load, replace, ...older } = WHO.builder().can;
    expect(load && replace).toBe(false); // the builder may load, but not replace
    for (const missing of ['load', 'replace'] as const) {
      const can: Record<string, boolean> = { ...WHO.manager().can };
      delete can[missing];
      expect(readWhoAmI({ ...anonymous(true), can })).toBeNull();
    }
    expect(readWhoAmI({ ...anonymous(true), can: older })).toBeNull();
    expect(readWhoAmI({ ...anonymous(true), can: WHO.manager().can })?.can).toMatchObject({ load: true, replace: true });
  });

  it('turns a missing name and tier into null and carries no account id', () => {
    const who = readWhoAmI({ ...anonymous(true), id: 'secret', accountId: 7 });
    expect(who).toEqual(anonymous(true));
    expect(JSON.stringify(who)).not.toMatch(/secret|accountId/);
  });
});

describe('load: the shared map', () => {
  it('reads the server’s golden working copy: its revision, its map, its log and its seed record', async () => {
    const { calls, fetchFn } = recorder(() => reply(200, goldenWire()));
    const out = await createServiceClient(fetchFn).load('dsl');
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.data.revision).toBe(3);
    expect(out.data.map.continents.length).toBeGreaterThan(0);
    expect(Array.isArray(out.data.log.decisions)).toBe(true);
    expect(out.data.arranged).toBeDefined();
    expect(calls[0].input).toBe('/api/worlds/dsl/map');
  });

  it('asks for the world it is given, not another', async () => {
    const { calls, fetchFn } = recorder(() => reply(200, goldenWire()));
    await createServiceClient(fetchFn).load('sandbox');
    expect(calls[0].input).toBe('/api/worlds/sandbox/map');
  });

  it('says what is wrong with a map that does not validate, and what is wrong with a document that is not one', () => {
    const wire = goldenWire() as { map: { version: number } };
    const broken = readSharedMap({ ...wire, map: { ...wire.map, version: 99 } });
    expect(broken.ok).toBe(false);
    expect(!broken.ok && broken.message).toMatch(/not valid/);
    expect(readSharedMap({ revision: -1, map: wire.map })).toEqual({ ok: false, message: 'The server sent something that is not the shared map.' });
    expect(readSharedMap(null).ok).toBe(false);
  });

  it('reads a shared map that was never saved by hand (no save time) as such', () => {
    const wire = goldenWire() as Record<string, unknown>;
    const out = readSharedMap({ ...wire, savedAt: undefined });
    expect(out.ok && out.data.savedAt).toBeNull();
    expect(readSharedMap(wire).ok && (readSharedMap(wire) as { data: { savedAt: string } }).data.savedAt).toBe('2026-12-25T12:00:00.000Z');
  });

  it('uses the server’s own message for a refusal, a generic one otherwise, and reports an unreachable server', async () => {
    const refused = await createServiceClient(recorder(() => reply(503, { message: 'The map is being restored.' })).fetchFn).load('dsl');
    expect(refused).toEqual({ ok: false, message: 'The map is being restored.' });
    const bare = await createServiceClient(recorder(() => reply(502, '<html>bad gateway</html>', 'text/html')).fetchFn).load('dsl');
    expect(bare).toEqual({ ok: false, message: 'The server answered 502 when the shared map was asked for.' });
    const down = await createServiceClient(async () => {
      throw new Error('down');
    }).load('dsl');
    expect(down).toEqual({ ok: false, message: 'The shared map could not be reached.' });
  });
});

describe('save', () => {
  const body = () => {
    const wire = goldenWire() as { map: never; log: never; arranged: never };
    const out = readSharedMap(wire);
    if (!out.ok) throw new Error('fixture');
    return { baseRevision: 3, map: out.data.map, log: out.data.log, arranged: out.data.arranged };
  };

  it('sends the base revision with the same-origin header, and reads the outcome', async () => {
    const { calls, fetchFn } = recorder(() => reply(200, { revision: 4, saved: true, change: { added: 1, modified: 2, removed: 0 } }));
    const out = await createServiceClient(fetchFn).save('dsl', body());
    expect(out).toEqual({ ok: true, revision: 4, saved: true, change: { added: 1, modified: 2, removed: 0 } });
    expect(calls[0].input).toBe('/api/worlds/dsl/map');
    expect(calls[0].init?.method).toBe('PUT');
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers['X-Requested-With']).toBe('shattered-maps');
    expect(headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(calls[0].init?.body as string).baseRevision).toBe(3);
  });

  it('reads an unchanged save as "nothing stored", with the counts defaulting to zero', async () => {
    const out = await createServiceClient(recorder(() => reply(200, { revision: 3, saved: false, change: {} })).fetchFn).save('dsl', body());
    expect(out).toEqual({ ok: true, revision: 3, saved: false, change: { added: 0, modified: 0, removed: 0 } });
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [409, 'stale'],
    [413, 'too-large'],
    [400, 'invalid'],
    [422, 'invalid'],
    [503, 'unavailable'],
    [500, 'error'],
  ])('maps a %i answer to "%s" and keeps the server’s words, revision and needed tier', async (status, kind) => {
    const { fetchFn } = recorder(() => reply(status, { message: `said ${status}`, revision: 9, needs: 'builder' }));
    const out = await createServiceClient(fetchFn).save('dsl', body());
    expect(out).toEqual({ ok: false, kind, status, message: `said ${status}`, revision: 9, needs: 'builder' });
  });

  it('gives a generic message when the refusal has none, and calls a 200 that is not a save an error', async () => {
    expect(await createServiceClient(recorder(() => reply(403, '<html>', 'text/html')).fetchFn).save(body())).toEqual({ ok: false, kind: 'forbidden', status: 403, message: 'The server answered 403.' });
    expect(await createServiceClient(recorder(() => reply(200, { hello: 1 })).fetchFn).save(body())).toMatchObject({ ok: false, kind: 'error', status: 200 });
  });

  it('keeps the work and says so when the network fails', async () => {
    const out = await createServiceClient(async () => {
      throw new TypeError('network down');
    }).save('dsl', body());
    expect(out).toMatchObject({ ok: false, kind: 'network', status: 0 });
    expect(!out.ok && out.message).toMatch(/kept in this browser/);
  });

  it('allows a save far longer than a probe before it gives up', async () => {
    jest.useFakeTimers();
    try {
      const slow = createServiceClient(() => new Promise<Response>((resolve) => setTimeout(() => resolve(reply(200, { revision: 4, saved: true, change: {} })), 30000)), 50);
      const pending = slow.save('dsl', body());
      await jest.advanceTimersByTimeAsync(31000);
      expect(await pending).toMatchObject({ ok: true, revision: 4 });
      expect(SAVE_TIMEOUT_MS).toBeGreaterThan(30000);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('sign-in and sign-out', () => {
  it('signs in by the server’s own redirect path', () => {
    expect(createServiceClient(undefined).signInUrl).toBe('/api/sso/start');
  });

  it('signs out with a same-origin POST and says whether it worked', async () => {
    const { calls, fetchFn } = recorder(() => reply(204, ''));
    expect(await createServiceClient(fetchFn).logout()).toBe(true);
    expect(calls[0].input).toBe('/api/sso/logout');
    expect(calls[0].init?.method).toBe('POST');
    expect((calls[0].init?.headers as Record<string, string>)['X-Requested-With']).toBe('shattered-maps');
    expect(await createServiceClient(recorder(() => reply(500, {})).fetchFn).logout()).toBe(false);
    expect(
      await createServiceClient(async () => {
        throw new Error('down');
      }).logout(),
    ).toBe(false);
  });
});

describe('flags for review', () => {
  const wireFlag = (over: Record<string, unknown> = {}) => ({
    id: 'f1',
    target: { kind: 'room', id: 'r-gate' },
    note: 'The gate faces the wrong way.',
    by: 'test-trusted',
    at: '2026-12-25T10:00:00.000Z',
    status: 'open',
    mine: true,
    ...over,
  });

  it('lists flags by status from the same origin, and says whether the account may review them', async () => {
    const { calls, fetchFn } = recorder(() => reply(200, { flags: [wireFlag(), wireFlag({ id: 'f2', status: 'resolved', resolution: { by: 'test-builder', at: '2026-12-25T11:00:00.000Z', note: 'Fixed.' } })], canReview: true }));
    const out = await createServiceClient(fetchFn).flags('dsl', 'all');
    expect(out.ok && out.canReview).toBe(true);
    expect(out.ok && out.flags.map((f) => f.id)).toEqual(['f1', 'f2']);
    expect(out.ok && out.flags[1].resolution).toEqual({ by: 'test-builder', at: '2026-12-25T11:00:00.000Z', note: 'Fixed.' });
    expect(calls[0].input).toBe('/api/worlds/dsl/flags?status=all');
    expect((calls[0].init?.headers as Record<string, string>)['X-Requested-With']).toBeUndefined();
  });

  it('refuses a list with a flag that is not one (so a lookalike answer is not taken for the queue)', async () => {
    for (const bad of [wireFlag({ status: 'closed' }), wireFlag({ target: { kind: 'area', id: 'a' } }), wireFlag({ mine: 'yes' }), { id: 'x' }, null]) {
      const out = await createServiceClient(recorder(() => reply(200, { flags: [bad], canReview: false })).fetchFn).flags('dsl', 'open');
      expect(out).toMatchObject({ ok: false, kind: 'error' });
    }
    expect(await createServiceClient(recorder(() => reply(200, { flags: [] })).fetchFn).flags('dsl', 'open')).toMatchObject({ ok: false });
  });

  it('keeps a flag whose resolution is damaged, without the resolution', async () => {
    const out = await createServiceClient(recorder(() => reply(200, { flags: [wireFlag({ resolution: { by: 1 } })], canReview: false })).fetchFn).flags('dsl', 'open');
    expect(out.ok && out.flags[0].resolution).toBeUndefined();
  });

  it('maps a refusal of the list, and a dead network', async () => {
    expect(await createServiceClient(recorder(() => reply(401, { message: 'Sign in.' })).fetchFn).flags('dsl', 'open')).toMatchObject({ ok: false, kind: 'unauthorized', message: 'Sign in.' });
    expect(await createServiceClient(recorder(() => reply(403, { message: 'Flags need a trusted account.', needs: 'trusted' })).fetchFn).flags('dsl', 'open')).toMatchObject({ kind: 'forbidden', needs: 'trusted' });
    expect(
      await createServiceClient(async () => {
        throw new Error('down');
      }).flags('dsl', 'open'),
    ).toMatchObject({ ok: false, kind: 'network' });
  });

  it('raises a flag with the same-origin header and reads the created flag', async () => {
    const { calls, fetchFn } = recorder(() => reply(201, { flag: wireFlag() }));
    const out = await createServiceClient(fetchFn).createFlag('sandbox', { kind: 'room', id: 'r-gate' }, 'The gate faces the wrong way.');
    expect(out.ok && out.flag.id).toBe('f1');
    expect(calls[0].input).toBe('/api/worlds/sandbox/flags');
    expect(calls[0].init?.method).toBe('POST');
    expect((calls[0].init?.headers as Record<string, string>)['X-Requested-With']).toBe('shattered-maps');
    expect(JSON.parse(calls[0].init?.body as string)).toEqual({ target: { kind: 'room', id: 'r-gate' }, note: 'The gate faces the wrong way.' });
  });

  it.each([
    [422, 'invalid', 'You already have 100 open flags.'],
    [403, 'forbidden', 'Flagging needs a trusted account.'],
    [401, 'unauthorized', 'Sign in.'],
    [413, 'too-large', 'Too big.'],
  ])('keeps the server’s words for a refused flag (%i)', async (status, kind, message) => {
    const out = await createServiceClient(recorder(() => reply(status, { message })).fetchFn).createFlag('dsl', { kind: 'link', id: 'l1' }, 'x');
    expect(out).toMatchObject({ ok: false, kind, message });
  });

  it('reads a refusal that is not JSON, for a flag and for the list', async () => {
    expect(await createServiceClient(recorder(() => reply(502, '<html>bad gateway</html>', 'text/html')).fetchFn).createFlag('dsl', { kind: 'room', id: 'r' }, 'x')).toMatchObject({ ok: false, kind: 'error', status: 502, message: 'The server answered 502.' });
    expect(await createServiceClient(recorder(() => reply(200, '<html></html>', 'text/html')).fetchFn).flags('dsl', 'open')).toMatchObject({ ok: false, kind: 'error' });
  });

  it('is an error when a 201 does not carry a flag, and a network failure when the server cannot be reached', async () => {
    expect(await createServiceClient(recorder(() => reply(201, { hello: 1 })).fetchFn).createFlag('dsl', { kind: 'room', id: 'r' }, 'x')).toMatchObject({ ok: false, kind: 'error' });
    expect(
      await createServiceClient(async () => {
        throw new Error('down');
      }).createFlag('dsl', { kind: 'room', id: 'r' }, 'x'),
    ).toMatchObject({ ok: false, kind: 'network' });
  });

  it('closes a flag by id (the id is escaped) with its status and note', async () => {
    const { calls, fetchFn } = recorder(() => reply(200, { flag: wireFlag({ status: 'dismissed' }) }));
    const out = await createServiceClient(fetchFn).resolveFlag('dsl', 'f/1', 'dismissed', 'Not a problem.');
    expect(out.ok && out.flag.status).toBe('dismissed');
    expect(calls[0].input).toBe('/api/worlds/dsl/flags/f%2F1/resolve');
    expect(JSON.parse(calls[0].init?.body as string)).toEqual({ status: 'dismissed', note: 'Not a problem.' });
    expect(await createServiceClient(recorder(() => reply(409, { message: 'That flag was already closed.' })).fetchFn).resolveFlag('dsl', 'f1', 'resolved', '')).toMatchObject({ ok: false, kind: 'stale' });
  });
});

describe('the worlds', () => {
  it('knows exactly the two worlds the server holds, and nothing else is one', () => {
    expect([...WORLD_IDS]).toEqual(['dsl', 'sandbox']);
    for (const id of ['dsl', 'sandbox']) expect(isWorldId(id)).toBe(true);
    for (const id of ['', 'DSL', 'dsl/', '..', 'constructor', '__proto__', 'sandbox2', null, undefined, 3, {}]) expect(isWorldId(id)).toBe(false);
  });

  it('lists them from the same origin, anonymously, as the server sends them', async () => {
    const { calls, fetchFn } = recorder(() => reply(200, { worlds: WORLDS_LISTED() }));
    const out = await createServiceClient(fetchFn).worlds();
    expect(out).toEqual({ ok: true, worlds: WORLDS_LISTED() });
    expect(calls[0].input).toBe('/api/worlds');
    expect(calls[0].init?.method).toBe('GET');
    expect((calls[0].init?.headers as Record<string, string>)['X-Requested-With']).toBeUndefined();
  });

  it('leaves out a world it does not know and a repeated one, and reads an unreadable copy as it is told', () => {
    const [dsl, sandbox] = WORLDS_LISTED();
    const unknown = { ...dsl, id: 'elsewhere' };
    const broken = { ...sandbox, revision: null, empty: false, unreadable: true };
    expect(readWorlds({ worlds: [unknown, dsl, { ...dsl, name: 'again' }, broken] })).toEqual([dsl, broken]);
    expect(readWorlds({ worlds: [] })).toEqual([]);
  });

  it.each([
    ['no list', {}],
    ['a list that is not an array', { worlds: 'dsl' }],
    ['null', null],
  ])('is not a world list when the answer has %s', (_name, body) => {
    expect(readWorlds(body)).toBeNull();
  });

  it.each([
    ['an unknown source kind', { sourceKind: 'ftp' }],
    ['a negative revision', { revision: -1 }],
    ['a revision that is not a number', { revision: 'two' }],
    ['no counts', { counts: undefined }],
    ['counts that are not whole numbers', { counts: { areas: 1.5, rooms: 2 } }],
    ['a configured flag that is not a boolean', { configured: 'yes' }],
    ['an empty flag that is not a boolean', { empty: 1 }],
    ['an unreadable flag that is not a boolean', { unreadable: null }],
    ['a name that is not text', { name: 5 }],
  ])('skips a world with %s', (_name, over) => {
    expect(readWorlds({ worlds: [{ ...WORLDS_LISTED()[0], ...over }] })).toEqual([]);
  });

  it('keeps a missing save time as none', () => {
    expect(readWorlds({ worlds: [{ ...WORLDS_LISTED()[0], savedAt: undefined }] })?.[0].savedAt).toBeNull();
  });

  it('says why the list could not be read: a refusal in the server’s words, an answer that is not a list, a dead network', async () => {
    expect(await createServiceClient(recorder(() => reply(503, { message: 'Worlds are paused.' })).fetchFn).worlds()).toMatchObject({ ok: false, kind: 'unavailable', message: 'Worlds are paused.' });
    expect(await createServiceClient(recorder(() => reply(200, { hello: 1 })).fetchFn).worlds()).toMatchObject({ ok: false, kind: 'error', status: 200 });
    expect(
      await createServiceClient(async () => {
        throw new Error('down');
      }).worlds(),
    ).toMatchObject({ ok: false, kind: 'network' });
  });
});

describe('loading a world from its source', () => {
  const loaded = { world: 'sandbox', revision: 1, savedAt: '2026-12-25T12:00:00.000Z', counts: { areas: 2, rooms: 3 }, withheld: ['arkane_a.are'] };

  it('posts with the same-origin header and no body, waits as long as a save, and reads what was stored', async () => {
    const { calls, fetchFn } = recorder(() => reply(200, loaded));
    const out = await createServiceClient(fetchFn).loadFromSource('sandbox');
    expect(out).toEqual({ ok: true, result: { revision: 1, savedAt: '2026-12-25T12:00:00.000Z', counts: { areas: 2, rooms: 3 }, withheld: ['arkane_a.are'] } });
    expect(calls[0].input).toBe('/api/worlds/sandbox/load');
    expect(calls[0].init?.method).toBe('POST');
    expect((calls[0].init?.headers as Record<string, string>)['X-Requested-With']).toBe('shattered-maps');
    expect(calls[0].init?.body).toBeUndefined();
    expect(SOURCE_TIMEOUT_MS).toBeGreaterThanOrEqual(100000);
  });

  it('gives the server a long time to read its source before it gives up', async () => {
    jest.useFakeTimers();
    try {
      const slow = createServiceClient(() => new Promise<Response>((resolve) => setTimeout(() => resolve(reply(200, loaded)), 90000)), 50);
      const pending = slow.loadFromSource('sandbox');
      await jest.advanceTimersByTimeAsync(91000);
      expect(await pending).toMatchObject({ ok: true });
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    [409, 'stale', 'not-empty', 'This world already has a map.'],
    [503, 'unavailable', 'source-not-configured', 'This world has no source set up on the server.'],
    [502, 'error', 'source-invalid', 'The folder is not a published map.'],
    [504, 'error', 'source-timeout', 'The source did not answer in time.'],
    [403, 'forbidden', 'needs-builder', 'Loading a world needs a builder account.'],
  ])('keeps the server’s reason for a %i so the page can tell the refusals apart', async (status, kind, error, message) => {
    const out = await createServiceClient(recorder(() => reply(status, { error, message })).fetchFn).loadFromSource('dsl');
    expect(out).toEqual({ ok: false, kind, status, message, code: error });
  });

  it('is an error when a 200 is not what a load answers, and a network failure when the server cannot be reached', async () => {
    expect(await createServiceClient(recorder(() => reply(200, { revision: 1 })).fetchFn).loadFromSource('dsl')).toMatchObject({ ok: false, kind: 'error', status: 200 });
    expect(await createServiceClient(recorder(() => reply(200, { ...loaded, withheld: [1] })).fetchFn).loadFromSource('dsl')).toMatchObject({ ok: false });
    expect(
      await createServiceClient(async () => {
        throw new Error('down');
      }).loadFromSource('dsl'),
    ).toMatchObject({ ok: false, kind: 'network' });
  });
});

describe('replacing a world from its source', () => {
  const previewWire = () => ({ world: 'dsl', ...STOCK_PREVIEW(3) });
  const resultWire = () => ({ world: 'dsl', revision: 4, savedAt: '2026-12-25T12:30:00.000Z', counts: { areas: 2, rooms: 4 }, withheld: [], ...STOCK_PLAN });

  it('previews with a POST and no body, and reads every number the confirm dialog shows', async () => {
    const { calls, fetchFn } = recorder(() => reply(200, previewWire()));
    const out = await createServiceClient(fetchFn).previewReplace('dsl');
    expect(out).toEqual({ ok: true, preview: STOCK_PREVIEW(3) });
    expect(calls[0].input).toBe('/api/worlds/dsl/replace/preview');
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[0].init?.body).toBeUndefined();
    expect((calls[0].init?.headers as Record<string, string>)['X-Requested-With']).toBe('shattered-maps');
  });

  it('replaces by naming the revision the preview was made from, and reads the outcome', async () => {
    const { calls, fetchFn } = recorder(() => reply(200, resultWire()));
    const out = await createServiceClient(fetchFn).replaceFromSource('dsl', 3);
    expect(out.ok && out.result).toMatchObject({ revision: 4, counts: { areas: 2, rooms: 4 }, flags: { kept: 2, closing: 1 } });
    expect(calls[0].input).toBe('/api/worlds/dsl/replace');
    expect(JSON.parse(calls[0].init?.body as string)).toEqual({ baseRevision: 3 });
  });

  it.each([
    ['a count that is negative', (w: Record<string, unknown>) => ({ ...w, arrangedLost: -1 })],
    ['a kind count that is not a number', (w: Record<string, unknown>) => ({ ...w, added: { ...STOCK_PLAN.added, byKind: { room: 'one' } } })],
    ['an example without an id', (w: Record<string, unknown>) => ({ ...w, removed: { ...STOCK_PLAN.removed, examples: [{ kind: 'room' }] } })],
    ['examples that are not a list', (w: Record<string, unknown>) => ({ ...w, modified: { ...STOCK_PLAN.modified, examples: 'r-gate' } })],
    ['no flags', (w: Record<string, unknown>) => ({ ...w, flags: undefined })],
    ['flag counts that are not numbers', (w: Record<string, unknown>) => ({ ...w, flags: { ...STOCK_PLAN.flags, kept: 'two' } })],
    ['a closing list that is not a list', (w: Record<string, unknown>) => ({ ...w, flags: { ...STOCK_PLAN.flags, closingList: 'f9' } })],
    ['a closing flag that targets an area', (w: Record<string, unknown>) => ({ ...w, flags: { ...STOCK_PLAN.flags, closingList: [{ id: 'f9', target: { kind: 'area', id: 'a' } }] } })],
    ['a closing flag without an id', (w: Record<string, unknown>) => ({ ...w, flags: { ...STOCK_PLAN.flags, closingList: [{ target: { kind: 'room', id: 'r' } }] } })],
    ['a base revision that is not a number', (w: Record<string, unknown>) => ({ ...w, baseRevision: 'x' })],
    ['no source counts', (w: Record<string, unknown>) => ({ ...w, source: undefined })],
    ['a withheld list that is not names', (w: Record<string, unknown>) => ({ ...w, withheld: 'arkane' })],
  ])('does not take a preview with %s for one', async (_name, spoil) => {
    const out = await createServiceClient(recorder(() => reply(200, spoil(previewWire()))).fetchFn).previewReplace('dsl');
    expect(out).toMatchObject({ ok: false, kind: 'error', status: 200 });
  });

  it('reads the load and replace answers from their own JSON, and says no to anything else', () => {
    expect(readLoadedFromSource(null)).toBeNull();
    expect(readLoadedFromSource({ revision: 1, counts: { areas: 1, rooms: 1 }, withheld: [] })).toEqual({ revision: 1, savedAt: null, counts: { areas: 1, rooms: 1 }, withheld: [] });
    expect(readReplaceResult(null)).toBeNull();
    expect(readReplaceResult(resultWire())?.revision).toBe(4);
  });

  it('does not take a replace answer without its plan for one', async () => {
    const { added, ...noPlan } = resultWire();
    expect(added.total).toBe(1);
    expect(await createServiceClient(recorder(() => reply(200, noPlan)).fetchFn).replaceFromSource('dsl', 3)).toMatchObject({ ok: false, kind: 'error' });
  });

  it.each([
    [409, 'stale', 'stale-revision', 'The map changed since you previewed the replace. Preview it again.'],
    [409, 'stale', 'empty', 'This world has no map to replace. Load it from its source instead.'],
    [403, 'forbidden', 'needs-manager', 'Replacing a world from its source needs a manager account.'],
    [400, 'invalid', 'missing-base', 'The request says no revision it was based on.'],
    [503, 'unavailable', 'source-not-configured', 'This world has no source set up on the server.'],
  ])('keeps the server’s reason for a refused replace (%i %s)', async (status, kind, error, message) => {
    const out = await createServiceClient(recorder(() => reply(status, { error, message, revision: 5 })).fetchFn).replaceFromSource('dsl', 3);
    expect(out).toEqual({ ok: false, kind, status, message, revision: 5, code: error });
    const preview = await createServiceClient(recorder(() => reply(status, { error, message })).fetchFn).previewReplace('dsl');
    expect(preview).toMatchObject({ ok: false, kind, code: error });
  });

  it('reports a dead network for the preview and for the replace', async () => {
    const down = createServiceClient(async () => {
      throw new Error('down');
    });
    expect(await down.previewReplace('dsl')).toMatchObject({ ok: false, kind: 'network' });
    expect(await down.replaceFromSource('dsl', 3)).toMatchObject({ ok: false, kind: 'network' });
  });
});

describe('publishing (E10, E13)', () => {
  const PUBLISHED = { revision: 3, versionId: '0123456789abcdef', publishedAt: '2026-12-26T09:00:00.000Z', files: 2, counts: { continents: 1, areas: 2, subzones: 2, rooms: 3, links: 2, offPageLinks: 0 }, bytes: 900, removed: 0, leftOut: { playerRecords: 0, roomHistories: 0 } };

  it('reads the publish capability, and still takes a server that does not send one as the server, unable to publish (E13)', () => {
    expect(readWhoAmI({ ...WHO.builder(), can: { ...WHO.builder().can, publish: true } })?.can.publish).toBe(true);
    const { publish: _unused, ...older } = WHO.builder().can;
    void _unused;
    expect(readWhoAmI({ ...WHO.builder(), can: older })?.can).toEqual({ ...older, publish: false });
    expect(readWhoAmI({ ...WHO.builder(), can: { ...older, publish: 'yes' } })?.can.publish).toBe(false);
    expect(readWhoAmI({ ...WHO.builder(), can: { ...older, edit: undefined } })).toBeNull(); // the other keys are still required
    expect(anonymous(true).can.publish).toBe(false);
  });

  it('reads the publish block of a world, and leaves it off for a world without one or with a broken one', () => {
    const dsl = { ...WORLDS_LISTED()[0] };
    const listed = (publish: unknown) => readWorlds({ worlds: [{ ...dsl, publish }] })?.[0];
    expect(listed({ enabled: true, publishedRevision: 4, versionId: '0123456789abcdef', publishedAt: '2026-12-26T09:00:00.000Z' })?.publish).toEqual({ enabled: true, publishedRevision: 4, versionId: '0123456789abcdef', publishedAt: '2026-12-26T09:00:00.000Z' });
    expect(listed({ enabled: false, publishedRevision: null, versionId: null, publishedAt: null })?.publish).toEqual({ enabled: false, publishedRevision: null, versionId: null, publishedAt: null });
    for (const broken of [undefined, null, 'on', { enabled: 'yes', publishedRevision: null, versionId: null, publishedAt: null }, { enabled: true, publishedRevision: 0, versionId: null, publishedAt: null }, { enabled: true, publishedRevision: 1.5, versionId: null, publishedAt: null }, { enabled: true, publishedRevision: 4, versionId: 7, publishedAt: null }, { enabled: true, publishedRevision: 4, versionId: null, publishedAt: 7 }]) {
      const world = listed(broken);
      expect(world).toBeDefined();
      expect(world && 'publish' in world).toBe(false);
    }
  });

  it('reads the state of the published folder and whether the release folder is written too, and leaves each off when it is not one (E19, E20)', () => {
    const dsl = { ...WORLDS_LISTED()[0] };
    const base = { enabled: true, publishedRevision: 4, versionId: '0123456789abcdef', publishedAt: '2026-12-26T09:00:00.000Z' };
    const listed = (extra: Record<string, unknown>) => readWorlds({ worlds: [{ ...dsl, publish: { ...base, ...extra } }] })?.[0]?.publish;
    for (const state of ['current', 'newer', 'unknown', 'empty', 'unreadable']) {
      expect(listed({ folder: { state, versionId: null, publishedAt: null }, release: true })).toEqual({ ...base, folder: { state, versionId: null, publishedAt: null }, release: true });
    }
    expect(listed({ folder: { state: 'newer', versionId: 'aaaa', publishedAt: '2026-12-27' }, release: false })).toEqual({ ...base, folder: { state: 'newer', versionId: 'aaaa', publishedAt: '2026-12-27' }, release: false });
    for (const broken of [undefined, null, 'newer', { state: 'stale', versionId: null, publishedAt: null }, { state: 'newer', versionId: 5, publishedAt: null }, { state: 'newer', versionId: null, publishedAt: 5 }, { versionId: null, publishedAt: null }]) {
      const publish = listed({ folder: broken, release: 'yes' });
      expect(publish).toEqual(base); // the block itself is kept; the part that is not one is left off
    }
  });

  it('reads what a publish answers, and nothing else', () => {
    expect(readPublishResult(PUBLISHED)).toEqual({ revision: 3, versionId: '0123456789abcdef', publishedAt: '2026-12-26T09:00:00.000Z', files: 2, counts: { areas: 2, rooms: 3 }, released: false });
    expect(readPublishResult({ ...PUBLISHED, released: true })?.released).toBe(true);
    expect(readPublishResult({ ...PUBLISHED, released: 'yes' })?.released).toBe(false);
    for (const broken of [null, 'x', {}, { ...PUBLISHED, revision: -1 }, { ...PUBLISHED, versionId: 5 }, { ...PUBLISHED, publishedAt: null }, { ...PUBLISHED, files: 'two' }, { ...PUBLISHED, counts: null }, { ...PUBLISHED, counts: { areas: 2 } }, { ...PUBLISHED, counts: { areas: -1, rooms: 3 } }]) {
      expect(readPublishResult(broken)).toBeNull();
    }
  });

  it('posts the revision it shows to the world\'s publish route with the editor header and the long timeout', async () => {
    const { calls, fetchFn } = recorder(() => reply(200, PUBLISHED));
    const out = await createServiceClient(fetchFn).publishWorld('dsl', 3);
    expect(out).toEqual({ ok: true, result: { revision: 3, versionId: '0123456789abcdef', publishedAt: '2026-12-26T09:00:00.000Z', files: 2, counts: { areas: 2, rooms: 3 }, released: false } });
    expect(calls).toHaveLength(1);
    expect(calls[0].input).toBe('/api/worlds/dsl/publish');
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[0].init?.body).toBe(JSON.stringify({ baseRevision: 3 }));
    expect((calls[0].init?.headers as Record<string, string>)['X-Requested-With']).toBe('shattered-maps');
    expect(SAVE_TIMEOUT_MS).toBeGreaterThanOrEqual(60000);
  });

  it.each([
    [401, 'unauthorized', 'unauthorized', 'Sign in to do that.'],
    [403, 'needs-builder', 'forbidden', 'Publishing needs a builder account.'],
    [409, 'stale-revision', 'stale', 'The map changed since you saw it. Reload it, then publish.'],
    [409, 'already-published', 'stale', 'This revision is already published. Save a change first.'],
    [422, 'invalid-map', 'invalid', 'The saved map does not pass the strict check, so nothing was published.'],
    [503, 'publish-off', 'unavailable', 'Publishing is not switched on for this server.'],
    [503, 'publish-failed', 'unavailable', 'The files could not be written to the folder this server publishes into. The host has to look at it.'],
  ])('reads a %s %s refusal as %s with the server\'s own words', async (status, error, kind, message) => {
    const out = await createServiceClient(recorder(() => reply(status, { error, message, revision: 5 })).fetchFn).publishWorld('dsl', 3);
    expect(out).toEqual({ ok: false, kind, status, message, revision: 5, code: error });
  });

  it('is an error when a 200 is not a publish answer, and "network" when the server cannot be reached', async () => {
    expect(await createServiceClient(recorder(() => reply(200, { revision: 3 })).fetchFn).publishWorld('dsl', 3)).toMatchObject({ ok: false, kind: 'error' });
    const down = createServiceClient(async () => {
      throw new Error('offline');
    });
    expect(await down.publishWorld('dsl', 3)).toMatchObject({ ok: false, kind: 'network' });
  });
});
