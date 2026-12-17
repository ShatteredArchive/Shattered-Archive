import { act, renderHook, waitFor } from '@testing-library/react';
import { installFakeIndexedDb, type FakeIndexedDbController } from '../testing/fakeIndexedDb';
import { DEFAULT_FILE_VOLUME, useAudioFiles } from './useAudioFiles';
import { saveAudioAsset } from '../features/audio/audio-asset-store';
import { forgetDecodedAudio, playBeepSound } from '../features/audio/audio-beep';
import { setAudioSettings, type AudioSettings } from '../features/audio/audio-settings-store';
import { downloadBlob } from '../features/storedFiles/downloadBlob';

jest.mock('../features/audio/audio-beep', () => ({ playBeepSound: jest.fn(), forgetDecodedAudio: jest.fn() }));
jest.mock('../features/storedFiles/downloadBlob', () => ({ downloadBlob: jest.fn() }));

const play = playBeepSound as jest.Mock;
const forget = forgetDecodedAudio as jest.Mock;
const download = downloadBlob as jest.Mock;

const OSC = { kind: 'osc', frequencyHz: 880, durationMs: 60, volume: 0.18, type: 'sine' } as const;
const base: AudioSettings = {
  beepsEnabled: true,
  beepOnBellChar: true,
  includeRules: [],
  excludePatterns: [],
  defaultBeep: OSC,
};
const using = (assetId: string, volume = 0.6) => ({ kind: 'asset', assetId, volume }) as const;

// The fake database copies values through JSON, so a plain object with the fields the store reads stands in for the file.
const file = (name: string, size: number) => ({ name, size, type: 'audio/wav' }) as unknown as File;

let fake: FakeIndexedDbController;

beforeEach(() => {
  window.localStorage.clear();
  setAudioSettings(base);
  play.mockReset().mockResolvedValue(undefined);
  forget.mockReset();
  download.mockReset();
  fake = installFakeIndexedDb();
});

afterEach(() => {
  Object.defineProperty(navigator, 'storage', { configurable: true, value: undefined });
  fake.uninstall();
});

async function ready(draft: AudioSettings = base) {
  const view = renderHook(({ d }) => useAudioFiles(d), { initialProps: { d: draft } });
  await waitFor(() => expect(view.result.current.state.kind).not.toBe('loading'));
  return view;
}

const readyFiles = (view: { result: { current: ReturnType<typeof useAudioFiles> } }) => {
  const state = view.result.current.state;
  if (state.kind !== 'ready') throw new Error(`state is ${state.kind}`);
  return state;
};

describe('useAudioFiles: listing', () => {
  it('starts loading, then lists the stored files with their total size and where each is used', async () => {
    const a = await saveAudioAsset(file('boop.wav', 100));
    const b = await saveAudioAsset(file('ding.wav', 50));
    setAudioSettings({ ...base, defaultBeep: using(a.assetId) });

    const view = renderHook(() => useAudioFiles(base));
    expect(view.result.current.state).toEqual({ kind: 'loading' });
    await waitFor(() => expect(view.result.current.state.kind).toBe('ready'));

    const state = readyFiles(view);
    expect(state.totalBytes).toBe(150);
    const byName = Object.fromEntries(state.files.map((f) => [f.name, f.uses]));
    expect(byName['boop.wav']).toEqual([{ kind: 'default' }]);
    expect(byName['ding.wav']).toEqual([]);
    expect(state.files.map((f) => f.id).sort()).toEqual([a.assetId, b.assetId].sort());
  });

  it('is ready with no files for an empty store (E15)', async () => {
    const view = await ready();
    expect(readyFiles(view)).toEqual({ kind: 'ready', files: [], totalBytes: 0 });
  });

  it('is unavailable when the database cannot be opened (E8)', async () => {
    fake.failNextOpen({ name: 'SecurityError' });
    const view = await ready();
    expect(view.result.current.state).toEqual({ kind: 'unavailable' });
  });

  it('gives the browser estimate when there is one (E11)', async () => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { estimate: () => Promise.resolve({ usage: 10, quota: 1000 }) },
    });
    const view = await ready();
    await waitFor(() => expect(view.result.current.estimate).toEqual({ usage: 10, quota: 1000 }));
  });

  it('follows the draft: a sound changed in the window changes where the file is used', async () => {
    const a = await saveAudioAsset(file('boop.wav', 1));
    const view = await ready(base);
    expect(readyFiles(view).files[0].uses).toEqual([]);

    view.rerender({ d: { ...base, defaultBeep: using(a.assetId) } });

    expect(readyFiles(view).files[0].uses).toEqual([{ kind: 'default' }]);
  });

  it('follows the saved settings: another tab that saves a use changes it too (E3)', async () => {
    const a = await saveAudioAsset(file('boop.wav', 1));
    const view = await ready(base);

    act(() => setAudioSettings({ ...base, defaultBeep: using(a.assetId) }));

    expect(readyFiles(view).files[0].uses).toEqual([{ kind: 'default' }]);
  });
});

describe('useAudioFiles: leaving the tab before storage answers', () => {
  it.each([
    ['a list that arrives', false],
    ['a list that fails', true],
  ])('does not touch state for %s after the tab is gone', async (_name, failing) => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    await saveAudioAsset(file('boop.wav', 1));
    if (failing) fake.failNextOpen({ name: 'SecurityError' });
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { estimate: () => Promise.resolve({ usage: 1, quota: 10 }) },
    });

    const view = renderHook(() => useAudioFiles(base));
    view.unmount();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(view.result.current.state).toEqual({ kind: 'loading' });
    expect(view.result.current.estimate).toBeUndefined();
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe('useAudioFiles: remove', () => {
  it('deletes a file nothing uses, forgets its decoded copy and refreshes the list (E4, E5)', async () => {
    const a = await saveAudioAsset(file('boop.wav', 100));
    const b = await saveAudioAsset(file('ding.wav', 50));
    const view = await ready();

    let result: Awaited<ReturnType<typeof view.result.current.remove>> | undefined;
    await act(async () => {
      result = await view.result.current.remove(a.assetId);
    });

    expect(result).toEqual({ ok: true });
    expect(forget).toHaveBeenCalledWith(a.assetId);
    expect(readyFiles(view).files.map((f) => f.id)).toEqual([b.assetId]);
  });

  it('refuses a file the saved settings use, names the use and keeps the file (E1)', async () => {
    const a = await saveAudioAsset(file('boop.wav', 100));
    setAudioSettings({ ...base, includeRules: [{ id: 'r1', pattern: 'ding', enabled: true, sound: using(a.assetId) }] });
    const view = await ready();

    let result: unknown;
    await act(async () => {
      result = await view.result.current.remove(a.assetId);
    });

    expect(result).toEqual({ ok: false, reason: 'in-use', uses: [{ kind: 'rule', ruleId: 'r1', pattern: 'ding' }] });
    expect(forget).not.toHaveBeenCalled();
    expect(readyFiles(view).files).toHaveLength(1);
  });

  it('refuses a file only the unsaved draft uses, and allows it once the draft stops (E2)', async () => {
    const a = await saveAudioAsset(file('boop.wav', 100));
    const view = await ready({ ...base, defaultBeep: using(a.assetId) });

    let refused: unknown;
    await act(async () => {
      refused = await view.result.current.remove(a.assetId);
    });
    expect(refused).toEqual({ ok: false, reason: 'in-use', uses: [{ kind: 'default' }] });

    view.rerender({ d: base });
    let allowed: unknown;
    await act(async () => {
      allowed = await view.result.current.remove(a.assetId);
    });
    expect(allowed).toEqual({ ok: true });
    expect(readyFiles(view).files).toEqual([]);
  });

  it('reads the saved settings at the click: a delete started from an older render still refuses a use saved since (E3)', async () => {
    const a = await saveAudioAsset(file('boop.wav', 100));
    const view = await ready();
    const staleRemove = view.result.current.remove;

    act(() => setAudioSettings({ ...base, defaultBeep: using(a.assetId) }));

    let result: unknown;
    await act(async () => {
      result = await staleRemove(a.assetId);
    });
    expect(result).toMatchObject({ ok: false, reason: 'in-use' });
    expect(forget).not.toHaveBeenCalled();
  });

  it('says it failed and keeps the file when storage refuses the delete (E6, E18)', async () => {
    const a = await saveAudioAsset(file('boop.wav', 100));
    const view = await ready();
    fake.failNextRequest({ op: 'delete', store: 'assets' }, { name: 'QuotaExceededError' });

    let result: unknown;
    await act(async () => {
      result = await view.result.current.remove(a.assetId);
    });

    expect(result).toEqual({ ok: false, reason: 'failed' });
    expect(forget).toHaveBeenCalledWith(a.assetId);
    expect(readyFiles(view).files.map((f) => f.id)).toEqual([a.assetId]);
  });
});

describe('useAudioFiles: download', () => {
  it('hands the stored file to the browser under its own name', async () => {
    const a = await saveAudioAsset(file('boop.wav', 100));
    const view = await ready();
    const row = readyFiles(view).files[0];

    let result: unknown;
    await act(async () => {
      result = await view.result.current.download(row.id, row.name);
    });

    expect(result).toEqual({ ok: true });
    expect(download).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[0][1]).toBe('boop.wav');
    expect(row.id).toBe(a.assetId);
  });

  it('says the file is missing when it vanished between the list and the click (E12)', async () => {
    const a = await saveAudioAsset(file('boop.wav', 100));
    const view = await ready();
    const row = readyFiles(view).files[0];
    const other = renderHook(() => useAudioFiles(base));
    await waitFor(() => expect(other.result.current.state.kind).toBe('ready'));
    await act(async () => {
      await other.result.current.remove(a.assetId);
    });

    let result: unknown;
    await act(async () => {
      result = await view.result.current.download(row.id, row.name);
    });

    expect(result).toEqual({ ok: false, reason: 'missing' });
    expect(download).not.toHaveBeenCalled();
  });

  it('says it failed when the file cannot be read (E12)', async () => {
    await saveAudioAsset(file('boop.wav', 100));
    const view = await ready();
    const row = readyFiles(view).files[0];
    fake.failNextOpen({ name: 'UnknownError' });

    let result: unknown;
    await act(async () => {
      result = await view.result.current.download(row.id, row.name);
    });

    expect(result).toEqual({ ok: false, reason: 'failed' });
    expect(download).not.toHaveBeenCalled();
  });
});

describe('useAudioFiles: play', () => {
  it("plays at the draft's volume for the file when the draft uses it", async () => {
    const a = await saveAudioAsset(file('boop.wav', 1));
    setAudioSettings({ ...base, defaultBeep: using(a.assetId, 0.2) });
    const view = await ready({ ...base, defaultBeep: using(a.assetId, 0.9) });

    await act(async () => view.result.current.play(a.assetId));

    expect(play).toHaveBeenCalledWith({ kind: 'asset', assetId: a.assetId, volume: 0.9 });
  });

  it('plays at the saved volume when only the saved settings use the file', async () => {
    const a = await saveAudioAsset(file('boop.wav', 1));
    setAudioSettings({ ...base, includeRules: [{ id: 'r1', pattern: 'x', enabled: true, sound: using(a.assetId, 0.7) }] });
    const view = await ready(base);

    await act(async () => view.result.current.play(a.assetId));

    expect(play).toHaveBeenCalledWith({ kind: 'asset', assetId: a.assetId, volume: 0.7 });
  });

  it('plays an unused file at the volume a newly chosen file starts with', async () => {
    const a = await saveAudioAsset(file('boop.wav', 1));
    const view = await ready();

    await act(async () => view.result.current.play(a.assetId));

    expect(play).toHaveBeenCalledWith({ kind: 'asset', assetId: a.assetId, volume: DEFAULT_FILE_VOLUME });
    expect(DEFAULT_FILE_VOLUME).toBe(0.35);
  });

  it('stays quiet and does not throw when the sound cannot be played (E13)', async () => {
    const a = await saveAudioAsset(file('boop.wav', 1));
    const view = await ready();
    play.mockRejectedValue(new Error('no audio'));

    await expect(act(async () => view.result.current.play(a.assetId))).resolves.not.toThrow();
  });
});
