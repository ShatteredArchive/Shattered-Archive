import type { AudioSettings, BeepSound } from './audio-settings-store';

jest.mock('./audio-asset-store', () => ({ getAudioAssetBlob: jest.fn() }));
jest.mock('@shatteredarchive/utils-client', () => {
  const actual = jest.requireActual('@shatteredarchive/utils-client');
  return { ...actual, StripAnsi: jest.fn(actual.StripAnsi) };
});

const BEL = '\u0007';
const ESC = '\u001b';

// Web Audio is not in jsdom: a context that records what was started.
class FakeContext {
  static made: FakeContext[] = [];
  static initial: AudioContextState = 'running';
  state: AudioContextState = FakeContext.initial;
  currentTime = 5;
  destination = {};
  oscillators: Array<{ type: string; frequency: { value: number }; start: jest.Mock; stop: jest.Mock }> = [];
  gains: Array<{ value: number }> = [];
  sources: Array<{ start: jest.Mock }> = [];
  resume = jest.fn(async () => {
    this.state = 'running';
  });
  decodeAudioData = jest.fn(async () => ({}) as AudioBuffer);
  constructor() {
    FakeContext.made.push(this);
  }
  createOscillator() {
    const osc = { type: '', frequency: { value: 0 }, connect: jest.fn(), start: jest.fn(), stop: jest.fn() };
    this.oscillators.push(osc);
    return osc;
  }
  createGain() {
    const gain = { value: 1, setValueAtTime: jest.fn(), linearRampToValueAtTime: jest.fn() };
    this.gains.push(gain);
    return { gain, connect: jest.fn() };
  }
  createBufferSource() {
    const source = { buffer: null, connect: jest.fn(), start: jest.fn() };
    this.sources.push(source);
    return source;
  }
}

type Beep = typeof import('./audio-beep');
type Assets = { getAudioAssetBlob: jest.Mock };
type Loaded = { beep: Beep; assets: Assets; strip: jest.Mock };

// The module keeps its context and decoded files, so each test loads its own copy.
function load(): Loaded {
  let loaded!: Loaded;
  jest.isolateModules(() => {
    loaded = {
      beep: jest.requireActual<Beep>('./audio-beep'),
      assets: jest.requireMock<Assets>('./audio-asset-store'),
      strip: jest.requireMock<{ StripAnsi: jest.Mock }>('@shatteredarchive/utils-client').StripAnsi,
    };
  });
  return loaded;
}

const win = window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown };
const OSC: BeepSound = { kind: 'osc', frequencyHz: 880, durationMs: 60, volume: 0.18, type: 'square' };
const settings = (patch: Partial<AudioSettings> = {}): AudioSettings => ({
  beepsEnabled: true,
  beepOnBellChar: true,
  includeRules: [],
  excludePatterns: [],
  defaultBeep: OSC,
  ...patch,
});
const blob = () => ({ arrayBuffer: async () => new ArrayBuffer(1) }) as unknown as Blob;
const ctx = () => FakeContext.made[FakeContext.made.length - 1];

beforeEach(() => {
  FakeContext.made = [];
  FakeContext.initial = 'running';
  win.AudioContext = FakeContext;
});
afterEach(() => {
  delete win.AudioContext;
  delete win.webkitAudioContext;
  jest.useRealTimers();
});

describe('which lines beep', () => {
  const { decideBeepForLine } = load().beep;
  // A coloured line as the MUD sends it: the codes sit between the words a person reads.
  const tell = `${BEL}${ESC}[1;32mBob${ESC}[0m tells you ${ESC}[1;33m'run'${ESC}[0m`;

  it('beeps for BEL with the default sound, and not without it', () => {
    expect(decideBeepForLine(tell, settings())).toEqual({ shouldBeep: true, sound: OSC, reason: 'bell' });
    expect(decideBeepForLine('a quiet line', settings())).toEqual({ shouldBeep: false });
  });

  it('stays quiet when beeps, or BEL beeps, are turned off', () => {
    expect(decideBeepForLine(tell, settings({ beepsEnabled: false }))).toEqual({ shouldBeep: false });
    expect(decideBeepForLine(tell, settings({ beepOnBellChar: false }))).toEqual({ shouldBeep: false });
  });

  it('matches an exclusion against the words on screen, despite the colour codes between them', () => {
    expect(decideBeepForLine(tell, settings({ excludePatterns: ['', "Bob tells you 'run'"] }))).toEqual({
      shouldBeep: false,
    });
  });

  it('matches an inclusion the same way, without needing BEL, and uses the rule sound', () => {
    const own: BeepSound = { kind: 'osc', frequencyHz: 660, durationMs: 80, volume: 0.2 };
    const includeRules = [
      { id: 'off', pattern: 'Bob', enabled: false },
      { id: 'blank', pattern: '', enabled: true },
      { id: 'miss', pattern: 'Alice', enabled: true },
      { id: 'hit', pattern: 'Bob tells you', enabled: true, sound: own },
    ];

    expect(decideBeepForLine(tell, settings({ includeRules }))).toEqual({ shouldBeep: true, sound: own, reason: 'include' });
  });

  it('still beeps for BEL when no exclusion or inclusion matches', () => {
    const includeRules = [{ id: 'miss', pattern: 'Alice', enabled: true }];

    expect(decideBeepForLine(tell, settings({ includeRules, excludePatterns: ['Carol'] }))).toMatchObject({
      reason: 'bell',
    });
  });

  it('strips colour codes only when there is a phrase to match', () => {
    const { beep, strip } = load();
    strip.mockClear();

    expect(beep.decideBeepForLine(tell, settings())).toMatchObject({ reason: 'bell' });
    expect(strip).not.toHaveBeenCalled();

    beep.decideBeepForLine(tell, settings({ excludePatterns: ['Carol'] }));
    beep.decideBeepForLine(tell, settings({ includeRules: [{ id: 'miss', pattern: 'Alice', enabled: true }] }));
    expect(strip).toHaveBeenCalledTimes(2);
  });

  it('falls back to the default sound for a rule without one', () => {
    const includeRules = [{ id: 'hit', pattern: 'quiet', enabled: true }];
    expect(decideBeepForLine('a quiet line', settings({ includeRules }))).toMatchObject({ sound: OSC, reason: 'include' });
  });
});

describe('playing a tone', () => {
  it('starts the tone a line calls for, and nothing for a line that does not', async () => {
    const { beep } = load();

    await beep.tryBeepForLine('quiet', settings());
    expect(FakeContext.made).toHaveLength(0);
    await beep.tryBeepForLine(`${BEL}ding`, settings());

    const [osc] = ctx().oscillators;
    expect(osc.type).toBe('square');
    expect(osc.frequency.value).toBe(880);
    expect(osc.start).toHaveBeenCalledWith(5);
    expect(osc.stop).toHaveBeenCalledWith(5.06);
  });

  it.each([
    ['too high and too loud', { frequencyHz: 99999, durationMs: 99999, volume: 4 }, 6000, 9, 1],
    ['too low and negative', { frequencyHz: 0, durationMs: 0, volume: -1 }, 50, 5.01, 0],
    ['a volume that is not a number', { frequencyHz: 440, durationMs: 100, volume: NaN }, 440, 5.1, 0],
  ])('brings %s into range', async (_name, sound, frequency, stop, volume) => {
    await load().beep.playBeepSound({ kind: 'osc', ...sound });

    expect(ctx().oscillators[0].type).toBe('sine');
    expect(ctx().oscillators[0].frequency.value).toBe(frequency);
    expect(ctx().oscillators[0].stop).toHaveBeenCalledWith(stop);
    expect(ctx().gains[0].value).toBe(volume);
  });

  it('does nothing in a browser without Web Audio, and uses the webkit name where that is all there is', async () => {
    delete win.AudioContext;
    const none = load().beep;
    await none.playBeepSound(OSC);
    none.unlockAudio();
    expect(FakeContext.made).toHaveLength(0);

    win.webkitAudioContext = FakeContext;
    await load().beep.playBeepSound(OSC);
    expect(ctx().oscillators).toHaveLength(1);
  });
});

describe('when the browser has not let audio start', () => {
  beforeEach(() => {
    FakeContext.initial = 'suspended';
  });

  it('plays once resume succeeds', async () => {
    await load().beep.playBeepSound(OSC);
    expect(ctx().oscillators).toHaveLength(1);
  });

  it('drops a beep that cannot start in time, instead of playing it later with all the others', async () => {
    jest.useFakeTimers();
    const { beep } = load();
    let allow: () => void = () => {};
    const waiting = [1, 2, 3].map(() => beep.playBeepSound(OSC));
    ctx().resume.mockImplementation(() => new Promise<void>((done) => (allow = done)));
    waiting.push(beep.playBeepSound(OSC));

    await jest.advanceTimersByTimeAsync(300);
    await Promise.all(waiting);
    const played = ctx().oscillators.length;
    ctx().state = 'running';
    allow();
    await jest.advanceTimersByTimeAsync(300);

    expect(ctx().oscillators).toHaveLength(played);
  });

  it('stays silent when resume is refused', async () => {
    const { beep } = load();
    FakeContext.initial = 'suspended';
    beep.unlockAudio();
    ctx().state = 'suspended';
    ctx().resume.mockImplementation(() => Promise.reject(new Error('not allowed')));

    await beep.playBeepSound(OSC);

    expect(ctx().oscillators).toHaveLength(0);
  });

  it('unlockAudio resumes it from a gesture, and leaves a running one alone', async () => {
    const { beep } = load();

    beep.unlockAudio();
    expect(ctx().resume).toHaveBeenCalledTimes(1);
    beep.unlockAudio();
    expect(ctx().resume).toHaveBeenCalledTimes(1);

    ctx().state = 'suspended';
    ctx().resume.mockImplementation(() => Promise.reject(new Error('not allowed')));
    expect(() => beep.unlockAudio()).not.toThrow();
  });

  it('unlockAudio survives a browser that refuses to make a context', () => {
    win.AudioContext = function Refused() {
      throw new Error('no device');
    };
    expect(() => load().beep.unlockAudio()).not.toThrow();
  });
});

describe('playing a sound file', () => {
  const asset: BeepSound = { kind: 'asset', assetId: 'a1', volume: 0.5 };
  const url: BeepSound = { kind: 'file', url: '/ding.wav', volume: 0.5 };
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('reads and decodes a stored file once, and plays it each time', async () => {
    const { beep, assets } = load();
    assets.getAudioAssetBlob.mockResolvedValue(blob());

    await beep.playBeepSound(asset);
    await beep.playBeepSound(asset);

    expect(assets.getAudioAssetBlob).toHaveBeenCalledTimes(1);
    expect(ctx().decodeAudioData).toHaveBeenCalledTimes(1);
    expect(ctx().sources).toHaveLength(2);
    expect(ctx().sources[1].start).toHaveBeenCalled();
    expect(ctx().gains[0].value).toBe(0.5);
  });

  it('forgets a deleted file: it is read again on the next play and, with the file gone, makes no sound (E5)', async () => {
    const { beep, assets } = load();
    assets.getAudioAssetBlob.mockResolvedValueOnce(blob()).mockResolvedValue(null);

    await beep.playBeepSound(asset);
    expect(ctx().sources).toHaveLength(1);

    beep.forgetDecodedAudio(asset.assetId);
    await beep.playBeepSound(asset);

    expect(assets.getAudioAssetBlob).toHaveBeenCalledTimes(2);
    expect(ctx().sources).toHaveLength(1);
  });

  it('keeps the decoded copy of a file that was not forgotten, and forgetting one that never played is harmless', async () => {
    const { beep, assets } = load();
    assets.getAudioAssetBlob.mockResolvedValue(blob());

    await beep.playBeepSound(asset);
    beep.forgetDecodedAudio('some-other-file');
    await beep.playBeepSound(asset);

    expect(assets.getAudioAssetBlob).toHaveBeenCalledTimes(1);
    expect(ctx().sources).toHaveLength(2);
  });

  it('stays silent for a file that is gone or is not audio', async () => {
    const { beep, assets } = load();
    assets.getAudioAssetBlob.mockResolvedValueOnce(null).mockResolvedValue(blob());
    await beep.playBeepSound(asset);
    ctx().decodeAudioData.mockRejectedValue(new Error('not audio'));

    await beep.playBeepSound(asset);

    expect(ctx().sources).toHaveLength(0);
  });

  it('tries a file again after a read that failed', async () => {
    const { beep, assets } = load();
    assets.getAudioAssetBlob.mockRejectedValueOnce(new Error('storage blocked')).mockResolvedValue(blob());

    await beep.playBeepSound(asset);
    expect(ctx().sources).toHaveLength(0);
    await beep.playBeepSound(asset);

    expect(ctx().sources).toHaveLength(1);
  });

  it('does not cache a failed decode, so the next beep reads the file again', async () => {
    const { beep, assets } = load();
    assets.getAudioAssetBlob.mockResolvedValue(blob());
    await beep.playBeepSound(OSC);
    ctx().decodeAudioData.mockRejectedValueOnce(new Error('busy'));

    await beep.playBeepSound(asset);
    expect(ctx().sources).toHaveLength(0);
    await beep.playBeepSound(asset);

    expect(assets.getAudioAssetBlob).toHaveBeenCalledTimes(2);
    expect(ctx().sources).toHaveLength(1);
  });

  it('fetches a URL sound once for repeat beeps', async () => {
    const { beep } = load();
    const fetched = jest.fn().mockResolvedValue({ blob: async () => blob() });
    global.fetch = fetched as unknown as typeof fetch;

    await beep.playBeepSound(url);
    await beep.playBeepSound(url);

    expect(fetched.mock.calls).toEqual([['/ding.wav']]);
    expect(ctx().sources).toHaveLength(2);
  });

  it('fetches and plays a URL sound, and stays silent when that fails', async () => {
    const { beep } = load();
    global.fetch = jest.fn().mockResolvedValue({ blob: async () => blob() }) as unknown as typeof fetch;
    await beep.playBeepSound(url);
    expect(ctx().sources).toHaveLength(1);

    ctx().decodeAudioData.mockRejectedValue(new Error('not audio'));
    await beep.playBeepSound({ ...url, url: '/broken.wav' } as BeepSound);
    global.fetch = jest.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
    await beep.playBeepSound({ ...url, url: '/gone.wav' } as BeepSound);

    expect(ctx().sources).toHaveLength(1);
  });

  it('ignores a sound kind it does not know', async () => {
    await load().beep.playBeepSound({ kind: 'midi' } as unknown as BeepSound);
    expect(ctx().sources).toHaveLength(0);
    expect(ctx().oscillators).toHaveLength(0);
  });
});
