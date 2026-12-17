import { readStorageEstimate } from './storageEstimate';

function setStorage(value: unknown) {
  Object.defineProperty(navigator, 'storage', { configurable: true, value });
}

afterEach(() => setStorage(undefined));

describe('readStorageEstimate', () => {
  it('returns what the browser reports', async () => {
    setStorage({ estimate: () => Promise.resolve({ usage: 5 * 1024 ** 2, quota: 100 * 1024 ** 2 }) });
    await expect(readStorageEstimate()).resolves.toEqual({ usage: 5 * 1024 ** 2, quota: 100 * 1024 ** 2 });
  });

  it.each([
    ['no storage manager', undefined],
    ['no estimate function', {}],
    ['an estimate that rejects', { estimate: () => Promise.reject(new Error('no')) }],
    ['an estimate that throws', { estimate: () => { throw new Error('no'); } }],
    ['an estimate with no numbers', { estimate: () => Promise.resolve({}) }],
    ['a usage that is not a number', { estimate: () => Promise.resolve({ usage: '1', quota: 5 }) }],
    ['a quota of zero', { estimate: () => Promise.resolve({ usage: 1, quota: 0 }) }],
  ])('gives nothing for %s', async (_name, storage) => {
    setStorage(storage);
    await expect(readStorageEstimate()).resolves.toBeUndefined();
  });
});
