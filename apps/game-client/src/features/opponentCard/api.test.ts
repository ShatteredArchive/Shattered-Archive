import { isPlayer, createOpponentCardApi } from './api';
import { API_BASE_STORAGE_KEY, DEV_API_BASE, resolveApiBase } from './config';

const card = { name: 'Vorn', low: 900, high: 1100, fights: 1, used: 1, flagged: [{ lo: 1, hi: null, reason: 'low' }], fewFights: true, base: { low: 1, likely: 2, high: 3, readings: 4 }, absorbed: { typical: 5, most: 6 }, updatedAt: 'now' };
const signal = new AbortController().signal;
const answer = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body }) as Response;
const apiWith = (status: number, body: unknown) => {
  const fetcher = jest.fn(async () => answer(status, body));
  return { api: createOpponentCardApi('https://x.shatteredarchive.dev', fetcher as unknown as typeof fetch), fetcher };
};

describe('opponent card api', () => {
  it('sends the name in the body, never in the address', async () => {
    const { api, fetcher } = apiWith(200, card);
    await expect(api.lookup('Vorn', signal)).resolves.toEqual({ ...card, assessment: null, kit: null, player: null });
    expect(fetcher).toHaveBeenCalledWith('https://x.shatteredarchive.dev/cards/lookup', expect.objectContaining({ method: 'POST', body: '{"name":"Vorn"}', signal }));
  });

  it('reads 404 as no record', async () => {
    await expect(apiWith(404, { error: 'no record' }).api.lookup('Vorn', signal)).resolves.toBeNull();
  });

  it('starts a scan and reads its status', async () => {
    const status = { state: 'running', done: 1, total: 2 };
    const { api, fetcher } = apiWith(202, status);
    await expect(api.startScan(signal)).resolves.toEqual(status);
    await expect(api.scanStatus(signal)).resolves.toEqual(status);
    expect(fetcher).toHaveBeenLastCalledWith('https://x.shatteredarchive.dev/scan', { signal });
  });

  it.each([
    ['an error status', 500, card],
    ['a body that is not an object', 200, null],
    ['a missing number', 200, { ...card, low: 'many' }],
    ['a bad upper bound', 200, { ...card, high: 'x' }],
    ['a bad flagged entry', 200, { ...card, flagged: [{ lo: 1, hi: 2, reason: 'other' }] }],
    ['a flagged list that is not a list', 200, { ...card, flagged: {} }],
    ['a base with a missing number', 200, { ...card, base: { low: 1 } }],
    ['no absorbed figures', 200, { ...card, absorbed: null }],
  ])('rejects %s', async (_what, status, body) => {
    await expect(apiWith(status, body).api.lookup('Vorn', signal)).rejects.toThrow();
  });

  it('rejects a scan answer in the wrong shape', async () => {
    await expect(apiWith(200, { state: 'odd', done: 0, total: 0 }).api.scanStatus(signal)).rejects.toThrow('unexpected answer');
  });

  it('uses the dev address and the global fetch by default', async () => {
    const original = globalThis.fetch;
    const fetcher = jest.fn(async () => answer(404, {}));
    globalThis.fetch = fetcher as unknown as typeof fetch;
    try {
      await createOpponentCardApi().lookup('Vorn', signal);
    } finally {
      globalThis.fetch = original;
    }
    expect(fetcher).toHaveBeenCalledWith(`${DEV_API_BASE}/cards/lookup`, expect.anything());
  });
});

describe('opponent card address', () => {
  const stored = (value: string | null) => ({ getItem: (key: string) => (key === API_BASE_STORAGE_KEY ? value : null) });

  it('takes an allowed override and refuses a public one', () => {
    expect(resolveApiBase(stored('http://localhost:65120'))).toBe('http://localhost:65120');
    expect(resolveApiBase(stored('https://example.com'))).toBe(DEV_API_BASE);
    expect(resolveApiBase(stored(null))).toBe(DEV_API_BASE);
    expect(resolveApiBase(undefined)).toBe(DEV_API_BASE);
  });

  it('falls back when storage is blocked', () => {
    expect(resolveApiBase({ getItem: () => { throw new Error('blocked'); } })).toBe(DEV_API_BASE);
  });
});

describe('the assessment in a card', () => {
  const card = { name: 'Vorn', low: 1, high: 2, fights: 1, used: 1, flagged: [], fewFights: true, base: null, absorbed: { typical: null, most: 3 }, updatedAt: 'now' };
  const good = { flag: null, why: null, theoretical: null, levelPosition: 'mid', peerPosition: null, peers: 0, readings: 2 };
  const lookUp = (assessment: unknown) => {
    const fetcher = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ ...card, assessment }) }));
    return createOpponentCardApi('http://cards.test', fetcher as unknown as typeof fetch).lookup('Vorn', new AbortController().signal);
  };

  it('is kept when it has the expected shape', async () => {
    expect((await lookUp(good))!.assessment).toEqual(good);
    const full = { ...good, flag: 'red', why: 'likely over', theoretical: { hp: 1, set: 25 } };
    expect((await lookUp(full))!.assessment).toEqual(full);
  });

  it('is dropped, and the card kept, otherwise', async () => {
    for (const bad of [undefined, null, {}, { ...good, peers: null }, { ...good, flag: 'odd' }, { ...good, why: 1 }, { ...good, theoretical: { hp: 1 } }]) {
      expect(await lookUp(bad)).toEqual({ ...card, assessment: null, kit: null, player: null });
    }
  });
});

describe('the kit in a card', () => {
  const card = { name: 'Vorn', low: null, high: null, fights: 0, used: 0, flagged: [], fewFights: false, base: null, absorbed: { typical: null, most: 0 }, updatedAt: '' };
  const good = {
    skins: [{ color: 'red', slots: ['head'] }], types: [{ group: 'slash', words: ['slash'] }], others: [], risks: ['poison'],
    weapons: [{ name: 'a test blade', damage: [], risks: [] }],
  };
  const lookUp = (kit: unknown) => {
    const fetcher = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ ...card, kit }) }));
    return createOpponentCardApi('http://cards.test', fetcher as unknown as typeof fetch).lookup('Vorn', new AbortController().signal);
  };

  it('is kept when it has the expected shape and dropped otherwise', async () => {
    expect((await lookUp(good))!.kit).toEqual(good);
    for (const bad of [null, {}, { ...good, skins: [1] }, { ...good, types: [{ group: 1, words: [] }] }, { ...good, others: [1] }, { ...good, weapons: null }]) {
      expect((await lookUp(bad))!.kit).toBeNull();
    }
  });
});

describe("names", () => {
  const signal = new AbortController().signal;
  const answering = (body: unknown) => jest.fn(async (_input: unknown, _init?: RequestInit) => ({ ok: true, status: 200, json: async () => body }) as Response);

  it("asks with the prefix in the body, and not at all for text the service would refuse", async () => {
    const fetcher = answering({ names: ["Vorn"] });
    const api = createOpponentCardApi("http://cards.test", fetcher);
    expect(await api.names("Vo", signal)).toEqual(["Vorn"]);
    expect(fetcher.mock.calls[0][0]).toBe("http://cards.test/cards/names");
    expect(fetcher.mock.calls[0][1]?.body).toBe("{\"prefix\":\"Vo\"}");
    expect(await api.names("Vo rn", signal)).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects an answer that is not a list of names", async () => {
    await expect(createOpponentCardApi("http://cards.test", answering({ names: [1] })).names("Vo", signal)).rejects.toThrow("unexpected");
  });
});

describe("player details", () => {
  it("keeps well shaped details and drops the rest", () => {
    expect(isPlayer({ level: 51, race: "Sea Elf" })).toBe(true);
    expect(isPlayer({ level: "51" })).toBe(false);
    expect(isPlayer({ org: 5 })).toBe(false);
    expect(isPlayer(null)).toBe(false);
  });
});
