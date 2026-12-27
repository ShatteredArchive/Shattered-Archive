import { PLACEMENT_KEY, loadPlacement, savePlacement } from './placementMode';

/** The remembered way a drop lands (E9, E10): its own key, only `free` is stored, one choice per browser. */

const memory = (initial: Record<string, string> = {}) => {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
};

describe('loadPlacement', () => {
  it('is snap when nothing is stored, and for anything but exactly free', () => {
    expect(loadPlacement(memory())).toBe('snap');
    for (const raw of ['snap', 'FREE', 'true', '', '{"mode":"free"}', 'free ']) expect(loadPlacement(memory({ [PLACEMENT_KEY]: raw }))).toBe('snap');
  });

  it('is free when free is stored', () => {
    expect(loadPlacement(memory({ [PLACEMENT_KEY]: 'free' }))).toBe('free');
  });

  it('is snap when the browser refuses to read', () => {
    const refusing = { getItem: () => { throw new Error('denied'); } };
    expect(loadPlacement(refusing)).toBe('snap');
  });

  it('reads the real local storage by default', () => {
    localStorage.clear();
    expect(loadPlacement()).toBe('snap');
    localStorage.setItem(PLACEMENT_KEY, 'free');
    expect(loadPlacement()).toBe('free');
    localStorage.clear();
  });
});

describe('savePlacement', () => {
  it('writes free under its own key and removes the key for snap, so nothing but the choice is stored', () => {
    const store = memory({ 'shatteredmaps.view': '{"floors":"all"}' });
    expect(savePlacement('free', store)).toBe(true);
    expect([...store.data.entries()]).toEqual([['shatteredmaps.view', '{"floors":"all"}'], [PLACEMENT_KEY, 'free']]);
    expect(savePlacement('snap', store)).toBe(true);
    expect([...store.data.keys()]).toEqual(['shatteredmaps.view']);
  });

  it('says so when the browser refuses to write, and never throws', () => {
    const refusing = { setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('full'); } };
    expect(savePlacement('free', refusing)).toBe(false);
    expect(savePlacement('snap', refusing)).toBe(false);
  });

  it('writes to the real local storage by default', () => {
    localStorage.clear();
    expect(savePlacement('free')).toBe(true);
    expect(localStorage.getItem(PLACEMENT_KEY)).toBe('free');
    savePlacement('snap');
    expect(localStorage.getItem(PLACEMENT_KEY)).toBeNull();
  });
});
