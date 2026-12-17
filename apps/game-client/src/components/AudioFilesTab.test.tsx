import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { installFakeIndexedDb, type FakeIndexedDbController } from '../testing/fakeIndexedDb';
import { AudioFilesTab } from './AudioFilesTab';
import { saveAudioAsset } from '../features/audio/audio-asset-store';
import { playBeepSound } from '../features/audio/audio-beep';
import { setAudioSettings, type AudioSettings } from '../features/audio/audio-settings-store';
import { downloadBlob } from '../features/storedFiles/downloadBlob';

jest.mock('../features/audio/audio-beep', () => ({ playBeepSound: jest.fn(), forgetDecodedAudio: jest.fn() }));
jest.mock('../features/storedFiles/downloadBlob', () => ({ downloadBlob: jest.fn() }));

const play = playBeepSound as jest.Mock;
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
const file = (name: string, size: number) => ({ name, size, type: 'audio/wav' }) as unknown as File;

let fake: FakeIndexedDbController;

beforeEach(() => {
  window.localStorage.clear();
  setAudioSettings(base);
  play.mockReset().mockResolvedValue(undefined);
  download.mockReset();
  fake = installFakeIndexedDb();
});

afterEach(() => fake.uninstall());

const rows = () => within(screen.getByRole('list', { name: 'Stored sound files' })).getAllByRole('listitem');
const rowOf = (name: string) => rows().find((r) => within(r).queryByText(name)) as HTMLElement;

async function show(draft: AudioSettings = base) {
  render(<AudioFilesTab draft={draft} />);
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
}

describe('AudioFilesTab', () => {
  it('lists each file with its size, where it is used and a usage line', async () => {
    const a = await saveAudioAsset(file('boop.wav', 2048));
    await saveAudioAsset(file('ding.wav', 1024));
    setAudioSettings({ ...base, defaultBeep: using(a.assetId) });

    await show();

    expect(rows()).toHaveLength(2);
    expect(rowOf('boop.wav')).toHaveTextContent('2 KB');
    expect(rowOf('boop.wav')).toHaveTextContent('Used by the default sound');
    expect(within(rowOf('boop.wav')).getByText('In use')).toBeInTheDocument();
    expect(rowOf('ding.wav')).toHaveTextContent('Not used');
    expect(within(rowOf('ding.wav')).queryByText('In use')).toBeNull();
    expect(screen.getByText(/Stored here: 3 KB in 2 files\./)).toBeInTheDocument();
  });

  it('names a rule that uses the file, and a file used twice names both', async () => {
    const a = await saveAudioAsset(file('boop.wav', 10));
    setAudioSettings({
      ...base,
      defaultBeep: using(a.assetId),
      includeRules: [{ id: 'r1', pattern: 'ding', enabled: true, sound: using(a.assetId) }],
    });

    await show();

    expect(rowOf('boop.wav')).toHaveTextContent('Used by the default sound and the rule "ding"');
  });

  it('says there are no files and where to choose one (E15)', async () => {
    await show();
    expect(screen.getByText('No sound files are stored. Choose one on the Sounds tab.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Stored sound files' })).toBeNull();
  });

  it('says the files cannot be read when storage is not available, with no list (E8)', async () => {
    fake.failNextOpen({ name: 'SecurityError' });
    await show();
    expect(screen.getByRole('alert')).toHaveTextContent('could not be read from browser storage');
    expect(screen.queryByRole('list', { name: 'Stored sound files' })).toBeNull();
  });

  it('refuses to delete a file in use, names the place, and keeps the file (E1)', async () => {
    const a = await saveAudioAsset(file('boop.wav', 10));
    setAudioSettings({ ...base, includeRules: [{ id: 'r1', pattern: 'ding', enabled: true, sound: using(a.assetId) }] });
    await show();

    fireEvent.click(within(rowOf('boop.wav')).getByRole('button', { name: 'Delete boop.wav' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This file is used by the rule "ding". Change that sound first, then delete it.',
    );
    expect(screen.queryByRole('button', { name: /^Confirm delete/ })).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it("refuses a file only this window's draft uses (E2)", async () => {
    const a = await saveAudioAsset(file('boop.wav', 10));
    await show({ ...base, defaultBeep: using(a.assetId) });

    fireEvent.click(screen.getByRole('button', { name: 'Delete boop.wav' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This file is used by the default sound.');
    expect(rows()).toHaveLength(1);
  });

  it('asks before deleting an unused file, then deletes it and shows the new total (E4)', async () => {
    await saveAudioAsset(file('boop.wav', 2048));
    await saveAudioAsset(file('ding.wav', 1024));
    await show();

    fireEvent.click(screen.getByRole('button', { name: 'Delete boop.wav' }));
    expect(rows()).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete of boop.wav' }));

    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.queryByText('boop.wav')).toBeNull();
    expect(screen.getByText(/Stored here: 1 KB in 1 file\./)).toBeInTheDocument();
  });

  it('Cancel on the question deletes nothing', async () => {
    await saveAudioAsset(file('boop.wav', 10));
    await show();

    fireEvent.click(screen.getByRole('button', { name: 'Delete boop.wav' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(rows()).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Delete boop.wav' })).toBeInTheDocument();
  });

  it('tells the player when storage refuses the delete, and the file stays listed (E18)', async () => {
    await saveAudioAsset(file('boop.wav', 10));
    await show();
    fake.failNextRequest({ op: 'delete', store: 'assets' }, { name: 'QuotaExceededError' });

    fireEvent.click(screen.getByRole('button', { name: 'Delete boop.wav' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete of boop.wav' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The file could not be deleted.');
    expect(rows()).toHaveLength(1);
  });

  it('clears the last notice when the player presses another button', async () => {
    const a = await saveAudioAsset(file('boop.wav', 10));
    await saveAudioAsset(file('ding.wav', 10));
    await show({ ...base, defaultBeep: using(a.assetId) });
    fireEvent.click(screen.getByRole('button', { name: 'Delete boop.wav' }));
    await screen.findByRole('alert');

    fireEvent.click(screen.getByRole('button', { name: 'Play ding.wav' }));

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('plays the file that was pressed', async () => {
    await saveAudioAsset(file('boop.wav', 10));
    const b = await saveAudioAsset(file('ding.wav', 10));
    await show();

    fireEvent.click(screen.getByRole('button', { name: 'Play ding.wav' }));

    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    expect(play).toHaveBeenCalledWith({ kind: 'asset', assetId: b.assetId, volume: 0.35 });
  });

  it('downloads the file under its name', async () => {
    await saveAudioAsset(file('boop.wav', 10));
    await show();

    fireEvent.click(screen.getByRole('button', { name: 'Download boop.wav' }));

    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    expect(download.mock.calls[0][1]).toBe('boop.wav');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says so when a file to download is no longer stored (E12)', async () => {
    const a = await saveAudioAsset(file('boop.wav', 10));
    await show();
    // Deleted behind the tab: another window of the app removed it after the list was read.
    const { deleteAudioAsset } = await import('../features/audio/audio-asset-store');
    await act(async () => {
      await deleteAudioAsset(a.assetId);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Download boop.wav' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('That file is no longer stored.');
    expect(download).not.toHaveBeenCalled();
  });

  it('says so when a file cannot be read for download (E12)', async () => {
    await saveAudioAsset(file('boop.wav', 10));
    await show();
    fake.failNextOpen({ name: 'UnknownError' });

    fireEvent.click(screen.getByRole('button', { name: 'Download boop.wav' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The file could not be downloaded.');
  });

  it('lists two files with the same name as two rows that act separately (E14)', async () => {
    const a = await saveAudioAsset(file('same.wav', 1024));
    await saveAudioAsset(file('same.wav', 2048));
    setAudioSettings({ ...base, defaultBeep: using(a.assetId) });
    await show();

    expect(rows()).toHaveLength(2);
    const unused = rows().find((r) => within(r).queryByText('In use') === null) as HTMLElement;
    expect(unused).toHaveTextContent('2 KB');
    fireEvent.click(within(unused).getByRole('button', { name: 'Delete same.wav' }));
    expect(within(unused).getByRole('button', { name: 'Confirm delete of same.wav' })).toBeInTheDocument();
  });

  it('shows a name with markup characters as text (E19)', async () => {
    await saveAudioAsset(file('<b>loud</b>.wav', 10));
    await show();
    expect(screen.getByText('<b>loud</b>.wav')).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
  });
});
