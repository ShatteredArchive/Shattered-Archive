// The custom-theme calls of cloudSync: the route, the method, the bearer token, the body, the cap that is checked BEFORE any request, and how a 401,
// the server's refusal text and a network failure come back. The cap constant mirrors the server's (CustomThemeRecords.MaxThemes).
import { CUSTOM_THEMES_MAX, loadCustomThemes, loadMapSubmissions, saveCustomThemes, sendMapSubmission, withdrawMapSubmission } from './cloudSync';
import { CUSTOM_THEME_MAX_COUNT, makeCustomThemeId, type CustomTheme } from '../hudLayout/customThemeTypes';
import { getPalette } from '../hudLayout/themePalettes';

jest.mock('./siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

const getToken = jest.fn();
const clearToken = jest.fn();
jest.mock('./authTokenStore', () => ({ getToken: () => getToken(), clearToken: () => clearToken() }));

const make = (name: string): CustomTheme => ({ id: makeCustomThemeId(), name, updatedAt: 5, palette: { ...getPalette('sky-high'), label: name } });

function answer(status: number, body?: unknown): Response {
  return { status, ok: status >= 200 && status < 300, json: async () => body } as unknown as Response;
}

let fetchMock: jest.Mock;
const originalFetch = globalThis.fetch;

beforeEach(() => {
  getToken.mockReset();
  clearToken.mockReset();
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = originalFetch;
});

describe('CUSTOM_THEMES_MAX', () => {
  it('is the local cap, 30, which the server enforces too', () => {
    expect(CUSTOM_THEMES_MAX).toBe(30);
    expect(CUSTOM_THEMES_MAX).toBe(CUSTOM_THEME_MAX_COUNT);
  });
});

describe('saveCustomThemes', () => {
  it('PUTs the whole list to the themes route with the bearer token', async () => {
    getToken.mockReturnValue({ token: 'tok-1' });
    fetchMock.mockResolvedValue(answer(200, { count: 2 }));
    const themes = [make('A'), make('B')];

    const result = await saveCustomThemes(themes);

    expect(result).toEqual({ kind: 'ok', data: { count: 2 } });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://site.test/api/user-content/themes');
    expect(init.method).toBe('PUT');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer tok-1' });
    expect(JSON.parse(init.body as string)).toEqual(JSON.parse(JSON.stringify(themes)));
  });

  it('refuses 31 themes before any request, so the cloud copy is left as it was (CLOUDSYNC-01)', async () => {
    getToken.mockReturnValue({ token: 'tok-1' });
    const themes = Array.from({ length: CUSTOM_THEMES_MAX + 1 }, (_, i) => make(`T${i}`));
    const result = await saveCustomThemes(themes);
    expect(result).toEqual({ kind: 'error', message: expect.stringContaining('31') });
    expect(fetchMock).not.toHaveBeenCalled();
    // exactly 30 is allowed
    fetchMock.mockResolvedValue(answer(200, { count: 30 }));
    expect(await saveCustomThemes(themes.slice(0, 30))).toEqual({ kind: 'ok', data: { count: 30 } });
  });

  it('sends an empty list too (it is how the cloud copy is cleared by a device that has none and has merged)', async () => {
    getToken.mockReturnValue({ token: 'tok-1' });
    fetchMock.mockResolvedValue(answer(200, {}));
    await saveCustomThemes([]);
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].body).toBe('[]');
  });

  it('sends nothing without a sign-in token and clears the stored token on a 401', async () => {
    getToken.mockReturnValue(null);
    expect(await saveCustomThemes([make('A')])).toEqual({ kind: 'unauthenticated' });
    expect(fetchMock).not.toHaveBeenCalled();
    getToken.mockReturnValue({ token: 'tok-1' });
    fetchMock.mockResolvedValue(answer(401));
    expect(await saveCustomThemes([make('A')])).toEqual({ kind: 'unauthenticated' });
    expect(clearToken).toHaveBeenCalledTimes(1);
  });

  it("returns the server's refusal text, and reports a network failure without throwing", async () => {
    getToken.mockReturnValue({ token: 'tok-1' });
    fetchMock.mockResolvedValue(answer(400, { error: "item[0]: 'palette.ui.bg' must be a #rrggbb colour" }));
    expect(await saveCustomThemes([make('A')])).toEqual({ kind: 'error', message: "item[0]: 'palette.ui.bg' must be a #rrggbb colour" });
    fetchMock.mockRejectedValue(new Error('offline'));
    expect(await saveCustomThemes([make('A')])).toEqual({ kind: 'error', message: 'offline' });
  });
});

describe('loadCustomThemes', () => {
  it('GETs the themes route with the bearer token and returns the array as it came', async () => {
    getToken.mockReturnValue({ token: 'tok-2' });
    const stored = [make('A')];
    fetchMock.mockResolvedValue(answer(200, stored));

    expect(await loadCustomThemes()).toEqual({ kind: 'ok', data: stored });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://site.test/api/user-content/themes');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok-2');
    expect(init.method).toBeUndefined();
  });

  it('is unauthenticated without a token and on a 401', async () => {
    getToken.mockReturnValue(null);
    expect(await loadCustomThemes()).toEqual({ kind: 'unauthenticated' });
    getToken.mockReturnValue({ token: 't' });
    fetchMock.mockResolvedValue(answer(401));
    expect(await loadCustomThemes()).toEqual({ kind: 'unauthenticated' });
  });
});

describe('map submissions', () => {
  const sent = { format: 'map-submission/1' as const, world: 'dsl', rooms: [], portals: [{ from: 'a', command: 'enter x', to: 'b' }], routes: [] };

  it('posts, lists and withdraws with the bearer token', async () => {
    getToken.mockReturnValue({ token: 'tok-1' });
    fetchMock.mockResolvedValueOnce(answer(200, { id: 's1', status: 'pending' })).mockResolvedValueOnce(answer(200, { submissions: [] })).mockResolvedValueOnce(answer(204));
    expect(await sendMapSubmission(sent)).toEqual({ kind: 'ok', data: { id: 's1', status: 'pending' } });
    expect(await loadMapSubmissions()).toEqual({ kind: 'ok', data: { submissions: [] } });
    expect(await withdrawMapSubmission('a/b')).toEqual({ kind: 'ok', data: undefined });
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init.method ?? 'GET'])).toEqual([
      ['https://site.test/api/map-submissions', 'POST'],
      ['https://site.test/api/map-submissions', 'GET'],
      ['https://site.test/api/map-submissions/a%2Fb', 'DELETE'],
    ]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(sent);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tok-1');
  });
});
