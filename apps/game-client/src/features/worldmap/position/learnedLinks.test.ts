import { memoryKvStore, type KvStore } from '../../autoleveling/autoleveling-idb';
import { createLearnedLinks } from './learnedLinks';

const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

describe('createLearnedLinks', () => {
  it('stores per world, room and direction, and reads only its own world back', async () => {
    const kv = memoryKvStore();
    const dsl = createLearnedLinks(kv, 'dsl');
    const other = createLearnedLinks(kv, 'sandbox');
    await dsl.load();
    dsl.set('r1', 'N', 'r2');
    other.set('r1', 'N', 'x9');
    await settle();
    expect(await kv.get('learned|dsl|r1|N')).toBe('r2');

    const again = createLearnedLinks(kv, 'dsl');
    expect(again.get('r1', 'N')).toBeUndefined(); // nothing until loaded
    await again.load();
    expect(again.get('r1', 'N')).toBe('r2');
    expect(again.get('r1', 'S')).toBeUndefined();
  });

  it('removes a link, and writes nothing for a link that is already as asked', async () => {
    const kv = memoryKvStore();
    const set = jest.spyOn(kv, 'set');
    const del = jest.spyOn(kv, 'delete');
    const links = createLearnedLinks(kv, 'dsl');
    links.set('r1', 'N', 'r2');
    links.set('r1', 'N', 'r2');
    expect(set).toHaveBeenCalledTimes(1);
    links.remove('r1', 'N');
    links.remove('r1', 'N');
    await settle();
    expect(del).toHaveBeenCalledTimes(1);
    expect(links.get('r1', 'N')).toBeUndefined();
  });

  it('never lets what is stored overwrite what changed this page, and ignores a value that is not a room id', async () => {
    const kv = memoryKvStore();
    await kv.set('learned|dsl|r1|N', 'old');
    await kv.set('learned|dsl|r1|S', 'gone');
    await kv.set('learned|dsl|r1|E', 7);
    const links = createLearnedLinks(kv, 'dsl');
    links.set('r1', 'N', 'new');
    links.remove('r1', 'S');
    await links.load();
    expect(links.get('r1', 'N')).toBe('new');
    expect(links.get('r1', 'S')).toBeUndefined();
    expect(links.get('r1', 'E')).toBeUndefined();
  });

  it('works on without a store that cannot be read or written, and tries the read again', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const good = memoryKvStore();
    await good.set('learned|dsl|r1|N', 'r2');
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
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
