import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { AudioSettingsModal } from './AudioSettingsModal';
import { getAudioSettings, setAudioSettings, type AudioSettings } from '../features/audio/audio-settings-store';
import { forgetDecodedAudio, playBeepSound } from '../features/audio/audio-beep';
import { deleteAudioAsset, listAudioAssets, saveAudioAsset } from '../features/audio/audio-asset-store';

jest.mock('../features/audio/audio-beep', () => ({ playBeepSound: jest.fn(), forgetDecodedAudio: jest.fn() }));
jest.mock('../features/audio/audio-asset-store', () => ({
  saveAudioAsset: jest.fn(),
  deleteAudioAsset: jest.fn(),
  listAudioAssets: jest.fn(),
  getAudioAssetBlob: jest.fn(),
}));

const play = playBeepSound as jest.Mock;
const forget = forgetDecodedAudio as jest.Mock;
const store = saveAudioAsset as jest.Mock;
const remove = deleteAudioAsset as jest.Mock;
const list = listAudioAssets as jest.Mock;

const OSC = { kind: 'osc', frequencyHz: 880, durationMs: 60, volume: 0.18, type: 'sine' } as const;
const base: AudioSettings = {
  beepsEnabled: true,
  beepOnBellChar: true,
  includeRules: [],
  excludePatterns: [],
  defaultBeep: OSC,
};

const onClose = jest.fn();
const open = (patch: Partial<AudioSettings> = {}) => {
  setAudioSettings({ ...base, ...patch });
  return render(<AudioSettingsModal isOpen onClose={onClose} />);
};
const tab = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const choose = async (input: HTMLElement) => {
  await act(async () => {
    fireEvent.change(input, { target: { files: [new File(['x'], 'ding.wav', { type: 'audio/wav' })] } });
  });
};
const exclusions = () => screen.getByPlaceholderText(/One substring per line/) as HTMLTextAreaElement;

beforeEach(() => {
  window.localStorage.clear();
  onClose.mockClear();
  play.mockClear();
  forget.mockClear();
  store.mockReset();
  remove.mockReset().mockResolvedValue(undefined);
  list.mockReset().mockResolvedValue([]);
});

describe('General', () => {
  it('saves the two beep switches, and BEL cannot be switched while beeps are off', () => {
    open();
    const [enabled, onBell] = screen.getAllByRole('checkbox');

    fireEvent.click(onBell);
    fireEvent.click(enabled);
    expect(onBell).toBeDisabled();
    click('Save');

    expect(getAudioSettings()).toMatchObject({ beepsEnabled: false, beepOnBellChar: false });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('plays the default beep on demand', () => {
    open();
    click('Test default beep');
    expect(play).toHaveBeenCalledWith(OSC);
  });

  it('comes back to the switches from another tab', () => {
    open();
    tab('Exclusions');
    expect(screen.queryByRole('button', { name: 'Test default beep' })).toBeNull();

    tab('General');
    expect(screen.getByRole('button', { name: 'Test default beep' })).toBeInTheDocument();
  });
});

describe('Exclusions', () => {
  it('lets phrases with spaces be typed on several lines, and saves them trimmed', () => {
    open({ excludePatterns: ['old one'] });
    tab('Exclusions');
    expect(exclusions().value).toBe('old one');

    for (const value of ['tells ', 'tells you\n', 'tells you\n\n  beeps you  ']) {
      fireEvent.change(exclusions(), { target: { value } });
      expect(exclusions().value).toBe(value);
    }
    click('Save');

    expect(getAudioSettings().excludePatterns).toEqual(['tells you', 'beeps you']);
  });

  it('drops unsaved text when reopened', () => {
    const view = open({ excludePatterns: ['kept'] });
    tab('Exclusions');
    fireEvent.change(exclusions(), { target: { value: 'thrown away' } });

    view.rerender(<AudioSettingsModal isOpen={false} onClose={onClose} />);
    expect(view.container).toBeEmptyDOMElement();
    view.rerender(<AudioSettingsModal isOpen onClose={onClose} />);
    tab('Exclusions');

    expect(exclusions().value).toBe('kept');
  });
});

describe('Sounds', () => {
  it('edits and tests the tone', () => {
    open();
    tab('Sounds');

    fireEvent.change(screen.getByLabelText('Frequency (Hz)'), { target: { value: '440' } });
    fireEvent.change(screen.getByLabelText('Duration (ms)'), { target: { value: '200' } });
    fireEvent.change(screen.getByLabelText('Volume (0..1)'), { target: { value: '0.5' } });
    click('Test');
    click('Use oscillator');
    click('Save');

    const edited = { ...OSC, frequencyHz: 440, durationMs: 200, volume: 0.5 };
    expect(play).toHaveBeenCalledWith(edited);
    expect(getAudioSettings().defaultBeep).toEqual(edited);
  });

  it('gives a tone with no waveform the sine wave', () => {
    open({ defaultBeep: { kind: 'osc', frequencyHz: 700, durationMs: 50, volume: 0.1 } });
    tab('Sounds');
    click('Use oscillator');
    click('Save');
    expect(getAudioSettings().defaultBeep).toMatchObject({ frequencyHz: 700, type: 'sine' });
  });

  it('uses a chosen file, adjusts its volume, and deletes the file it replaces on Save', async () => {
    store.mockResolvedValue({ assetId: 'new' });
    open({ defaultBeep: { kind: 'asset', assetId: 'old', volume: 0.3 } });
    tab('Sounds');
    expect(screen.getByText('Local file')).toBeInTheDocument();

    await choose(screen.getByLabelText(/Choose local audio/));
    fireEvent.change(screen.getByLabelText('Volume (0..1)'), { target: { value: '0.9' } });
    expect(remove).not.toHaveBeenCalled();
    click('Save');

    expect(getAudioSettings().defaultBeep).toEqual({ kind: 'asset', assetId: 'new', volume: 0.9 });
    expect(remove.mock.calls).toEqual([['old']]);
    // The decoded copy of the replaced file goes with it, so it cannot keep playing (E7).
    await waitFor(() => expect(forget.mock.calls).toEqual([['old']]));
  });

  it('goes back from a file to a tone', () => {
    open({ defaultBeep: { kind: 'file', url: '/ding.wav', volume: 0.3 } });
    tab('Sounds');
    expect(screen.getByText('URL')).toBeInTheDocument();

    click('Use oscillator');

    expect(screen.getByText('Oscillator')).toBeInTheDocument();
  });

  it('does nothing when the file picker is closed without a file', () => {
    open();
    tab('Sounds');
    fireEvent.change(screen.getByLabelText(/Choose local audio/), { target: { files: [] } });
    expect(store).not.toHaveBeenCalled();
  });
});

describe('Inclusions', () => {
  const rule = { id: 'r1', pattern: 'Bob', enabled: true };
  const withFile = { ...rule, sound: { kind: 'asset', assetId: 'bob', volume: 0.3 } as const };
  const other = { id: 'r2', pattern: 'Alice', enabled: true };

  it('adds, edits and saves rules, dropping the ones left empty', () => {
    open();
    tab('Inclusions');
    expect(screen.getByText('No inclusion rules yet.')).toBeInTheDocument();

    click('+ Add inclusion rule');
    click('+ Add inclusion rule');
    const [first] = screen.getAllByPlaceholderText(/Substring match/);
    fireEvent.change(first, { target: { value: '  tells you  ' } });
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    click('Save');

    expect(getAudioSettings().includeRules).toEqual([expect.objectContaining({ pattern: 'tells you', enabled: false })]);
  });

  it('tests, overrides and resets the sound of one rule only', () => {
    open({ includeRules: [rule, other] });
    tab('Inclusions');
    const nth = (name: string) => screen.getAllByRole('button', { name })[0];

    fireEvent.click(nth('Test'));
    expect(play).toHaveBeenLastCalledWith(OSC);
    fireEvent.click(nth('Osc'));
    fireEvent.click(nth('Test'));
    expect(play).toHaveBeenLastCalledWith(expect.objectContaining({ frequencyHz: 660 }));
    fireEvent.click(nth('Default'));
    fireEvent.click(nth('Test'));
    expect(play).toHaveBeenLastCalledWith(OSC);
  });

  it('gives a rule its own file', async () => {
    store.mockResolvedValue({ assetId: 'mine' });
    open({ includeRules: [rule] });
    tab('Inclusions');

    await choose(screen.getByLabelText(/File…/));
    fireEvent.change(screen.getByLabelText(/File…/), { target: { files: [] } });
    click('Save');

    expect(getAudioSettings().includeRules[0].sound).toEqual({ kind: 'asset', assetId: 'mine', volume: 0.35 });
    expect(store).toHaveBeenCalledTimes(1);
  });

  it('Remove then Cancel keeps the rule and its file', () => {
    open({ includeRules: [withFile] });
    tab('Inclusions');

    click('Remove');
    click('Cancel');

    expect(remove).not.toHaveBeenCalled();
    expect(getAudioSettings().includeRules).toEqual([withFile]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Remove then Save deletes the file, and a delete that fails is not fatal', async () => {
    remove.mockRejectedValue(new Error('blocked'));
    open({ includeRules: [withFile, other] });
    tab('Inclusions');

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
    click('Save');

    await waitFor(() => expect(remove).toHaveBeenCalledWith('bob'));
    await waitFor(() => expect(forget).toHaveBeenCalledWith('bob'));
    expect(getAudioSettings().includeRules).toEqual([other]);
  });

  it.each([
    ['Cancel', () => click('Cancel')],
    ['the close button', () => click('✕')],
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
  ])('%s deletes a file that was chosen but not saved, and keeps the saved one', async (_name, close) => {
    store.mockResolvedValue({ assetId: 'unsaved' });
    open({ includeRules: [other], defaultBeep: { kind: 'asset', assetId: 'saved', volume: 0.3 } });
    tab('Inclusions');
    await choose(screen.getByLabelText(/File…/));

    close();

    expect(remove.mock.calls).toEqual([['unsaved']]);
    await waitFor(() => expect(forget.mock.calls).toEqual([['unsaved']]));
    expect(getAudioSettings().includeRules).toEqual([other]);
  });
});

describe('Files tab', () => {
  const stored = { id: 'new', name: 'ding.wav', mime: 'audio/wav', size: 1024, createdAt: 1 };

  it('is the fifth tab and says when no files are stored (E15)', async () => {
    open();
    tab('Files');
    expect(await screen.findByText('No sound files are stored. Choose one on the Sounds tab.')).toBeInTheDocument();
  });

  it('lists a file chosen on the Sounds tab, refuses to delete it while the draft uses it, and deletes it once the draft stops (E2, E9)', async () => {
    store.mockResolvedValue({ assetId: 'new' });
    list.mockResolvedValue([stored]);
    open();
    tab('Sounds');
    await choose(screen.getByLabelText(/Choose local audio/));

    tab('Files');
    expect(await screen.findByText('ding.wav')).toBeInTheDocument();
    expect(screen.getByText(/Used by the default sound/)).toBeInTheDocument();
    click('Delete ding.wav');
    expect(await screen.findByRole('alert')).toHaveTextContent('This file is used by the default sound.');
    expect(remove).not.toHaveBeenCalled();

    tab('Sounds');
    click('Use oscillator');
    tab('Files');
    expect(await screen.findByText(/Not used/)).toBeInTheDocument();
    click('Delete ding.wav');
    click('Confirm delete of ding.wav');

    await waitFor(() => expect(remove).toHaveBeenCalledWith('new'));
    await waitFor(() => expect(forget).toHaveBeenCalledWith('new'));
  });

  it('refuses a file the saved settings use even though the draft changed it (a Cancel would bring it back) (E1)', async () => {
    list.mockResolvedValue([stored]);
    open({ defaultBeep: { kind: 'asset', assetId: 'new', volume: 0.3 } });
    tab('Sounds');
    click('Use oscillator');
    tab('Files');
    await screen.findByText('ding.wav');

    click('Delete ding.wav');

    expect(await screen.findByRole('alert')).toHaveTextContent('This file is used by the default sound.');
    expect(remove).not.toHaveBeenCalled();
  });

  it('a delete on the Files tab is not part of Cancel: Cancel does not delete a file that is in use by the saved settings', async () => {
    list.mockResolvedValue([stored]);
    open({ defaultBeep: { kind: 'asset', assetId: 'new', volume: 0.3 } });
    tab('Files');
    await screen.findByText('ding.wav');

    click('Cancel');

    expect(remove).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
