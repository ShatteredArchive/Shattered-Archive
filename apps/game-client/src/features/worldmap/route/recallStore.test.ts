// The recall room kept per world and character, in a fake storage. Room ids and character keys are invented.
import { createRecallStore } from './recallStore';

function fakeStorage(fail = false) {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => {
      if (fail) throw new Error('blocked');
      return data.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (fail) throw new Error('full');
      data.set(k, v);
    },
    removeItem: (k: string) => {
      if (fail) throw new Error('blocked');
      data.delete(k);
    },
  };
}

describe('the kept recall room', () => {
  it('keeps a room for the character in the game and gives it back, in the same world only', () => {
    const storage = fakeStorage();
    const store = createRecallStore(() => 'char-a', storage);
    expect(store.load('dsl')).toBeNull();
    store.save('dsl', 'az1');
    expect(store.load('dsl')).toBe('az1');
    expect(store.load('other')).toBeNull();
  });

  it('keeps one room for each character: another character never reads it', () => {
    const storage = fakeStorage();
    let who: string | null = 'char-a';
    const store = createRecallStore(() => who, storage);
    store.save('dsl', 'az1');
    who = 'char-b';
    expect(store.load('dsl')).toBeNull();
    store.save('dsl', 'az2');
    who = 'char-a';
    expect(store.load('dsl')).toBe('az1');
  });

  it('forgets a room that was saved as null', () => {
    const storage = fakeStorage();
    const store = createRecallStore(() => 'char-a', storage);
    store.save('dsl', 'az1');
    store.save('dsl', null);
    expect(store.load('dsl')).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it.each([null, ''])('reads and keeps nothing with no character in the game (%p)', (who) => {
    const storage = fakeStorage();
    createRecallStore(() => 'char-a', storage).save('dsl', 'az1');
    const store = createRecallStore(() => who, storage);
    expect(store.load('dsl')).toBeNull();
    store.save('dsl', 'az9');
    expect(storage.data.size).toBe(1);
  });

  it('treats a blocked or full storage as nothing kept, without throwing', () => {
    const store = createRecallStore(() => 'char-a', fakeStorage(true));
    expect(() => store.save('dsl', 'az1')).not.toThrow();
    expect(() => store.save('dsl', null)).not.toThrow();
    expect(store.load('dsl')).toBeNull();
  });

  it('reads an empty stored value as no room', () => {
    const storage = fakeStorage();
    storage.setItem('shatteredarchive:recall-room:v1:dsl:char-a', '');
    expect(createRecallStore(() => 'char-a', storage).load('dsl')).toBeNull();
  });
});
