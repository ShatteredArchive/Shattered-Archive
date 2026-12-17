import { removeRetiredSpeechEngineData } from './retiredSpeechEngineCleanup';

const ENGINE_KEY = 'shatteredArchive.plugins.speechToText.advancedEngine';
const OTHER_KEY = 'shatteredArchive.plugins.speechToText.engineSettings';

function setCaches(value: unknown): void {
  Object.defineProperty(window, 'caches', { configurable: true, value });
}

function fakeCaches(names: string[]) {
  const stored = new Set(names);
  return { stored, delete: jest.fn(async (name: string) => stored.delete(name)) };
}

describe('removeRetiredSpeechEngineData', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(ENGINE_KEY, '{"modelId":"x"}');
    window.localStorage.setItem(OTHER_KEY, '{"language":"en-GB"}');
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete (window as { caches?: unknown }).caches;
  });

  it('removes the download record and the library cache, and nothing else', async () => {
    const caches = fakeCaches(['transformers-cache', 'some-other-cache']);
    setCaches(caches);

    await removeRetiredSpeechEngineData();

    expect(window.localStorage.getItem(ENGINE_KEY)).toBeNull();
    expect([...caches.stored]).toEqual(['some-other-cache']);
    expect(window.localStorage.getItem(OTHER_KEY)).toBe('{"language":"en-GB"}');
    expect(warn).not.toHaveBeenCalled();
  });

  it('changes nothing on a second run', async () => {
    const caches = fakeCaches(['transformers-cache']);
    setCaches(caches);
    await removeRetiredSpeechEngineData();

    await expect(removeRetiredSpeechEngineData()).resolves.toBeUndefined();

    expect(window.localStorage.length).toBe(1);
    expect(caches.stored.size).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it('removes the record in a browser without the Cache API', async () => {
    setCaches(undefined);

    await removeRetiredSpeechEngineData();

    expect(window.localStorage.getItem(ENGINE_KEY)).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns once and still removes the record when the cache cannot be deleted', async () => {
    setCaches({ delete: jest.fn().mockRejectedValue(new Error('SecurityError')) });

    await expect(removeRetiredSpeechEngineData()).resolves.toBeUndefined();

    expect(window.localStorage.getItem(ENGINE_KEY)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('warns once and still deletes the cache when storage throws', async () => {
    const caches = fakeCaches(['transformers-cache']);
    setCaches(caches);
    jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });

    await expect(removeRetiredSpeechEngineData()).resolves.toBeUndefined();

    expect(caches.stored.size).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('runs when the plugin store is loaded', () => {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('../../../hooks/usePlugins');
    });

    expect(window.localStorage.getItem(ENGINE_KEY)).toBeNull();
  });
});
