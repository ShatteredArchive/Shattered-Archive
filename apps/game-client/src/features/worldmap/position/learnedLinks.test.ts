import { memoryKvStore, type KvStore } from '../../autoleveling/autoleveling-idb';
import { createLearnedLinks, LEARNED_EVIDENCE_PREFIX, LEARNED_PREFIX } from './learnedLinks';

const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

/** A clock that is moved by hand, one `YYYY-MM-DD` at a time. */
function clock(start = '2026-03-01') {
  let day = start;
  return {
    now: () => day,
    on: (next: string) => void (day = next),
    later: (days: number) => void (day = new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10)),
  };
}

describe('createLearnedLinks', () => {
  it('stores per world, room and direction with its evidence, and reads only its own world back', async () => {
    const kv = memoryKvStore();
    const dsl = createLearnedLinks(kv, 'dsl');
    const other = createLearnedLinks(kv, 'sandbox');
    await dsl.load();
    dsl.set('r1', 'N', 'r2');
    other.set('r1', 'N', 'x9');
    await settle();
    expect(await kv.get(`${LEARNED_EVIDENCE_PREFIX}dsl|r1|N`)).toMatchObject({
      v: 1,
      targets: [{ to: 'r2', n: 1, c: 0 }],
    });

    const again = createLearnedLinks(kv, 'dsl');
    expect(again.get('r1', 'N')).toBeUndefined(); // nothing until loaded
    await again.load();
    expect(again.get('r1', 'N')).toBe('r2');
    expect(again.get('r1', 'S')).toBeUndefined();
  });

  it('writes nothing for a sighting it has already counted today', async () => {
    const kv = memoryKvStore();
    const set = jest.spyOn(kv, 'set');
    const links = createLearnedLinks(kv, 'dsl');
    links.set('r1', 'N', 'r2');
    links.set('r1', 'N', 'r2');
    await settle();
    expect(set).toHaveBeenCalledTimes(1);
    expect(links.get('r1', 'N')).toBe('r2');
  });

  it('reads the older rows as one sighting each, and never rewrites them', async () => {
    const kv = memoryKvStore();
    await kv.set(`${LEARNED_PREFIX}dsl|r1|N`, 'old');
    await kv.set(`${LEARNED_PREFIX}dsl|r1|E`, 7);
    const set = jest.spyOn(kv, 'set');
    const links = createLearnedLinks(kv, 'dsl');
    await links.load();
    expect(links.get('r1', 'N')).toBe('old');
    expect(links.get('r1', 'E')).toBeUndefined(); // not a room id
    links.contradict('r1', 'N');
    await settle();
    expect(links.get('r1', 'N')).toBeUndefined();
    expect(await kv.get(`${LEARNED_PREFIX}dsl|r1|N`)).toBe('old');
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith(`${LEARNED_EVIDENCE_PREFIX}dsl|r1|N`, expect.anything());

    const again = createLearnedLinks(kv, 'dsl');
    await again.load();
    expect(again.get('r1', 'N')).toBeUndefined(); // the older row does not come back
  });

  describe('evidence', () => {
    it('lets a link walked for many days survive one contradiction, which a new link does not', () => {
      const days = clock('2026-01-01');
      const links = createLearnedLinks(memoryKvStore(), 'dsl', days.now);
      for (let i = 0; i < 50; i += 1) {
        links.set('r1', 'N', 'old');
        days.later(1);
      }
      links.contradict('r1', 'N');
      expect(links.get('r1', 'N')).toBe('old');
      const fresh = createLearnedLinks(memoryKvStore(), 'dsl', days.now);
      fresh.set('r1', 'N', 'new');
      fresh.contradict('r1', 'N');
      expect(fresh.get('r1', 'N')).toBeUndefined();
    });

    it('counts a day of contradictions once', () => {
      const days = clock();
      const links = createLearnedLinks(memoryKvStore(), 'dsl', days.now);
      for (let i = 0; i < 4; i += 1) {
        links.set('r1', 'N', 'old');
        days.later(1);
      }
      links.contradict('r1', 'N');
      links.contradict('r1', 'N');
      links.contradict('r1', 'N');
      expect(links.get('r1', 'N')).toBe('old'); // 4 days of 8 halved once
    });

    it('takes a change over when the new target is seen on separate days, and not before', () => {
      const days = clock();
      const links = createLearnedLinks(memoryKvStore(), 'dsl', days.now);
      for (let i = 0; i < 8; i += 1) {
        links.set('r1', 'N', 'old');
        days.later(1);
      }
      const seen: (string | undefined)[] = [];
      for (let i = 0; i < 6; i += 1) {
        links.set('r1', 'N', 'new');
        links.set('r1', 'N', 'new'); // the same day again counts nothing
        seen.push(links.get('r1', 'N'));
        days.later(1);
      }
      expect(seen).toEqual(['old', 'old', 'new', 'new', 'new', 'new']);
    });

    it('lets a link fade when it is not walked for long, and drops it once it weighs nothing', async () => {
      const kv = memoryKvStore();
      const days = clock();
      const links = createLearnedLinks(kv, 'dsl', days.now);
      for (let i = 0; i < 4; i += 1) {
        links.set('r1', 'N', 'r2');
        days.later(1);
      }
      days.later(170);
      expect(links.get('r1', 'N')).toBe('r2'); // 4 days, one half-life: 2
      days.later(20);
      expect(links.get('r1', 'N')).toBe('r2'); // 4 days, one half-life: 2
      days.later(180);
      expect(links.get('r1', 'N')).toBe('r2'); // two half-lives: 1, the least that still counts
      days.later(180);
      expect(links.get('r1', 'N')).toBeUndefined(); // three: half of that
      for (let i = 0; i < 4; i += 1) {
        links.contradict('r1', 'N');
        days.later(1);
      }
      await settle();
      expect(await kv.get(`${LEARNED_EVIDENCE_PREFIX}dsl|r1|N`)).toEqual({ v: 1, targets: [] });
    });

    it('keeps the likeliest few targets of one exit', () => {
      const days = clock();
      const links = createLearnedLinks(memoryKvStore(), 'dsl', days.now);
      for (const to of ['a', 'b', 'c', 'd']) {
        links.set('r1', 'N', to);
        days.later(1);
      }
      expect(links.get('r1', 'N')).toBe('d');
    });
  });

  it('never lets what is stored overwrite what changed this page', async () => {
    const kv = memoryKvStore();
    await kv.set(`${LEARNED_PREFIX}dsl|r1|N`, 'old');
    await kv.set(`${LEARNED_PREFIX}dsl|r1|S`, 'gone');
    await kv.set(`${LEARNED_EVIDENCE_PREFIX}dsl|r1|W`, { v: 1, targets: [{ to: 'x', n: 'many' }, 'junk'] });
    const links = createLearnedLinks(kv, 'dsl');
    links.set('r1', 'N', 'new');
    links.contradict('r1', 'S'); // nothing known yet, so nothing to count against
    await links.load();
    expect(links.get('r1', 'N')).toBe('new');
    expect(links.get('r1', 'S')).toBeUndefined(); // disproved before the read finished: the stored row does not bring it back
    expect(links.get('r1', 'W')).toBeUndefined();
  });

  it('works on without a store that cannot be read or written, and tries the read again', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const good = memoryKvStore();
    await good.set(`${LEARNED_PREFIX}dsl|r1|N`, 'r2');
    let broken = true;
    const kv: KvStore = {
      get: (key) => good.get(key),
      keys: async () => {
        if (broken) throw new Error('blocked');
        return good.keys();
      },
      set: async () => {
        throw new Error('full');
      },
      delete: async () => undefined,
    };
    const links = createLearnedLinks(kv, 'dsl');
    await links.load();
    links.set('r3', 'N', 'r4');
    await settle();
    expect(links.get('r3', 'N')).toBe('r4');
    broken = false;
    await links.load();
    expect(links.get('r1', 'N')).toBe('r2');
    expect(warn).toHaveBeenCalledWith('[worldMap] learned links could not be read');
    expect(warn).toHaveBeenCalledWith('[worldMap] a learned link could not be saved');
    warn.mockRestore();
  });

  it('forgets every link of its own world, the older rows too, and says so when the store will not', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const kv = memoryKvStore();
    await kv.set(`${LEARNED_PREFIX}dsl|r1|N`, 'old');
    await kv.set(`${LEARNED_PREFIX}sandbox|r1|N`, 'other');
    const links = createLearnedLinks(kv, 'dsl');
    await links.load();
    links.set('r2', 'E', 'r3');
    await settle();
    await links.forget();
    expect(links.get('r1', 'N')).toBeUndefined();
    expect(links.get('r2', 'E')).toBeUndefined();
    expect(await kv.keys()).toEqual([`${LEARNED_PREFIX}sandbox|r1|N`]);

    const stuck = createLearnedLinks({ ...kv, keys: () => Promise.reject(new Error('no')) }, 'dsl');
    await stuck.forget();
    expect(warn).toHaveBeenCalledWith('[worldMap] learned links could not be removed');
    warn.mockRestore();
  });
});

describe('createLearnedLinks: stored rows', () => {
  it('lets a stored row with nothing usable in it block the older row of the same exit', async () => {
    const kv = memoryKvStore();
    await kv.set(`${LEARNED_PREFIX}dsl|r1|N`, 'old');
    await kv.set(`${LEARNED_EVIDENCE_PREFIX}dsl|r1|N`, { v: 1 });
    const links = createLearnedLinks(kv, 'dsl');
    await links.load();
    expect(links.get('r1', 'N')).toBeUndefined();
  });
});
