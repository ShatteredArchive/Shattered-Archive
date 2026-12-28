import { api, ApiError } from './client.js';

type Call = { url: string; init?: RequestInit };

function mockFetch(status: number, body: unknown): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return { ok: status < 400, status, statusText: `status ${status}`, json: async () => body } as unknown as Response;
  }) as unknown as typeof fetch;
  return calls;
}

describe('api map layout calls', () => {
  it('getLayout reads the shared layer of the (encoded) area file and passes the abort signal on', async () => {
    const calls = mockFetch(200, { file: 'a b.are', shared: null });
    const ctl = new AbortController();
    expect(await api.getLayout('a b.are', ctl.signal)).toEqual({ file: 'a b.are', shared: null });
    expect(calls[0].url).toBe('/api/map/a%20b.are/layout');
    expect(calls[0].init?.signal).toBe(ctl.signal);
  });

  it('getPersonalLayout returns the document, or null when none was saved', async () => {
    const doc = { rev: 2, updatedAt: 't', positions: { '100': { x: 1, y: 2 } } };
    mockFetch(200, { file: 'tiny.are', personal: doc });
    expect(await api.getPersonalLayout('tiny.are')).toEqual({ status: 'ok', doc });
    mockFetch(200, { file: 'tiny.are', personal: null });
    expect(await api.getPersonalLayout('tiny.are')).toEqual({ status: 'ok', doc: null });
  });

  it.each([
    [401, 'sign-in needed', /sign-in needed — set your builder token in the Access tab/],
    [403, 'a personal layout needs an account', /^a personal layout needs an account$/],
    [404, undefined, /this server keeps no personal layouts/],
  ])('getPersonalLayout turns a %i into "unavailable" with a reason', async (status, error, reason) => {
    mockFetch(status, error ? { error } : {});
    const res = await api.getPersonalLayout('tiny.are');
    expect(res.status).toBe('unavailable');
    expect((res as { reason: string }).reason).toMatch(reason);
  });

  it('getPersonalLayout still throws a failure that is not about missing access', async () => {
    mockFetch(500, { error: 'disk on fire' });
    await expect(api.getPersonalLayout('tiny.are')).rejects.toEqual(
      expect.objectContaining({ status: 500, message: 'disk on fire' }),
    );
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('network down');
    }) as unknown as typeof fetch;
    await expect(api.getPersonalLayout('tiny.are')).rejects.toThrow('network down');
  });

  it('putSharedLayout and putPersonalLayout send { baseRev, positions } as JSON with PUT', async () => {
    const positions = { '100': { x: 1, y: 2 } };
    const shared = mockFetch(200, { file: 'tiny.are', shared: { rev: 1, updatedAt: 't', positions } });
    await api.putSharedLayout('tiny.are', null, positions);
    expect(shared[0].url).toBe('/api/map/tiny.are/layout/shared');
    expect(shared[0].init?.method).toBe('PUT');
    expect((shared[0].init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(shared[0].init?.body))).toEqual({ baseRev: null, positions });

    const personal = mockFetch(200, { file: 'tiny.are', personal: { rev: 4, updatedAt: 't', positions } });
    await api.putPersonalLayout('tiny.are', 3, positions);
    expect(personal[0].url).toBe('/api/map/tiny.are/layout/personal');
    expect(personal[0].init?.method).toBe('PUT');
    expect(JSON.parse(String(personal[0].init?.body))).toEqual({ baseRev: 3, positions });
  });

  it('a 409 on a save is an ApiError carrying the status', async () => {
    mockFetch(409, { error: 'the layout moved on', currentRev: 5 });
    const err = await api.putSharedLayout('tiny.are', 1, {}).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(409);
  });

  it('deletePersonalLayout sends DELETE and returns whether a layout was removed', async () => {
    const calls = mockFetch(200, { file: 'tiny.are', deleted: true });
    expect(await api.deletePersonalLayout('tiny.are')).toEqual({ file: 'tiny.are', deleted: true });
    expect(calls[0].url).toBe('/api/map/tiny.are/layout/personal');
    expect(calls[0].init?.method).toBe('DELETE');
  });
});
