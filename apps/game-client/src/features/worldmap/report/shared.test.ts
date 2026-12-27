const opened: [string, string][] = [];

jest.mock('../../auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));
jest.mock('../../autoleveling/autoleveling-idb', () => ({
  ...jest.requireActual('../../autoleveling/autoleveling-idb'),
  hasIndexedDb: () => true,
  indexedDbKvStore: (db: string, store: string) => {
    opened.push([db, store]);
    return jest.requireActual('../../autoleveling/autoleveling-idb').memoryKvStore();
  },
}));

describe('the page reporter in a browser that has IndexedDB', () => {
  it('remembers what was sent in its own database, apart from the route skeleton', async () => {
    const { sharedMapFindings } = await import('./shared');
    expect(sharedMapFindings()).toBe(sharedMapFindings());
    expect(opened).toEqual([['shatteredarchive-findings', 'sent']]);
  });
});

describe('the page reporter, used directly', () => {
  it('posts a refused exit to the site address once the setting is on, and gives back the unsubscribe of the position watch', async () => {
    const realFetch = global.fetch;
    const fetchSpy = jest.fn(async () => ({ status: 200 }) as Response);
    global.fetch = fetchSpy as unknown as typeof fetch;
    try {
      const { sharedMapFindings, watchUnknownRooms } = await import('./shared');
      const { FINDINGS_WORLD } = await import('./mapFindings');
      const { sharedRouteSettings, __resetSharedRouteSettingsForTests } = await import('../route/routeSettings');
      await sharedMapFindings().exit('missing', 'az1', 'n', 'Hall');
      expect(fetchSpy).not.toHaveBeenCalled(); // off by default
      sharedRouteSettings(FINDINGS_WORLD).set({ shareMapExits: true });
      await sharedMapFindings().exit('missing', 'az1', 'n', 'Hall');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe('https://site.test/contribute/mapexit');
      expect(JSON.parse(String(init.body))).toMatchObject({ kind: 'missing', roomId: 'az1', dir: 'N', source: 'player' });

      const unsubscribe = jest.fn();
      const onPlaced = jest.fn(() => unsubscribe);
      expect(watchUnknownRooms({ onPlaced })).toBe(unsubscribe);
      expect(onPlaced).toHaveBeenCalledTimes(1);
      __resetSharedRouteSettingsForTests();
    } finally {
      global.fetch = realFetch;
    }
  });

  it('treats a site that cannot be reached as nothing sent: the report resolves, and a later try may send it', async () => {
    const realFetch = global.fetch;
    const fetchSpy = jest.fn(async () => Promise.reject(new Error('offline')));
    global.fetch = fetchSpy as unknown as typeof fetch;
    try {
      jest.resetModules();
      const { sharedMapFindings } = await import('./shared');
      const { FINDINGS_WORLD } = await import('./mapFindings');
      const { sharedRouteSettings, __resetSharedRouteSettingsForTests } = await import('../route/routeSettings');
      sharedRouteSettings(FINDINGS_WORLD).set({ shareMapExits: true });
      await expect(sharedMapFindings().exit('shut', 'az2', 'e', 'Gatehouse')).resolves.toBeUndefined();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      __resetSharedRouteSettingsForTests();
    } finally {
      global.fetch = realFetch;
    }
  });
});
