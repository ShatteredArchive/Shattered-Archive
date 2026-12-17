import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { DispatchEvent } from '../../event-emitter/event-dispatcher';
import { startHiddenInputTracking } from '../../hiddenInput/hiddenInputState';
import { createVoiceDictationPlugin } from './voice-dictation.plugin';

const SETTINGS_KEY = 'shatteredArchive.plugins.speechToText.engineSettings';
const NOT_SUPPORTED = 'Voice dictation is not supported in this browser.';

/** Stands in for the browser's recognizer: the test decides what it "hears". */
class FakeRecognition {
  static instances: FakeRecognition[] = [];
  static throwOnStart = false;

  continuous = true;
  interimResults = true;
  lang = '';
  started = 0;
  stopped = 0;
  onresult: ((e: any) => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  onend: (() => void) | null = null;

  constructor() {
    FakeRecognition.instances.push(this);
  }

  start() {
    if (FakeRecognition.throwOnStart) throw new Error('blocked');
    this.started += 1;
  }

  stop() {
    this.stopped += 1;
    this.onend?.();
  }

  hear(...transcripts: string[]) {
    this.onresult?.({ resultIndex: 0, results: transcripts.map((transcript) => [{ transcript }]) });
  }
}

const latest = () => FakeRecognition.instances[FakeRecognition.instances.length - 1]!;
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const commandInput = () => byId<HTMLInputElement>('game-command-input');
const playButton = () => byId<HTMLButtonElement>('voice-dictation-mic-slot');
const floatingButton = () => byId<HTMLButtonElement>('voice-dictation-floating-mic');

function setup(config: Record<string, unknown> = {}) {
  const cfg: Record<string, unknown> = { ...createVoiceDictationPlugin().configSchema!.defaults, ...config };
  const actions = new Map<string, () => void>();
  const log = jest.fn();
  const error = jest.fn();
  const api = {
    getConfig: () => ({ ...cfg }),
    registerAction: (key: string, run: () => void) => actions.set(key, run),
    log,
    error,
  } as unknown as PluginRuntimeApi;

  const disable = createVoiceDictationPlugin().onEnable!(api) as () => void;
  return { cfg, actions, log, error, disable };
}

beforeEach(() => {
  FakeRecognition.instances = [];
  FakeRecognition.throwOnStart = false;
  (window as any).SpeechRecognition = FakeRecognition;
  window.localStorage.clear();
  document.body.innerHTML =
    '<input id="game-command-input" /><button id="voice-dictation-mic-slot"></button><textarea id="notes"></textarea>';
});

afterEach(() => {
  delete (window as any).SpeechRecognition;
});

describe('voice dictation: what it offers', () => {
  const plugin = createVoiceDictationPlugin();

  it('has no engine or model choice, and no download actions', () => {
    const schema = plugin.configSchema!;
    expect(schema.fields!.map((f) => f.key)).toEqual([
      'language',
      'customLanguage',
      'customVocabulary',
      'enablePlayArea',
      'enablePageItems',
      'debug',
    ]);
    expect(schema.actions!.map((a) => [a.key, a.label])).toEqual([
      ['sync-settings', 'Apply speech settings'],
      ['sync-targets', 'Apply target settings'],
    ]);
    expect(Object.keys(schema.defaults!)).not.toEqual(expect.arrayContaining(['engine']));
    expect(Object.keys(schema.defaults!)).not.toEqual(expect.arrayContaining(['advancedModel']));
  });

  it('describes itself as using the browser recognizer', () => {
    expect(plugin.manifest.description).toContain("your browser's built-in speech recognition");
    expect(plugin.manifest.description).not.toMatch(/advanced|wav2vec|offline/i);
  });
});

describe('voice dictation: a setting saved for the removed engine', () => {
  it('starts the browser recognizer and says nothing about it', () => {
    const old = { engine: 'advanced', advancedModel: 'Xenova/wav2vec2-base-960h' };
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...old, language: 'en-US', customVocabulary: [] }));
    const { log, error } = setup(old);

    playButton().click();

    expect(latest().started).toBe(1);
    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem(SETTINGS_KEY)!)).toEqual({ language: 'en-US', customVocabulary: [] });
  });
});

describe('voice dictation: the command input', () => {
  it('appends the corrected words to what was typed, without trailing punctuation', () => {
    setup({ customVocabulary: ' gorgoth \n\n' });
    commandInput().value = 'cast';
    const typed = jest.fn();
    commandInput().addEventListener('input', typed);

    playButton().click();
    expect(playButton().classList.contains('vd-recording')).toBe(true);
    latest().hear('kill gorgot.', '  ');
    playButton().click(); // a second click stops

    expect(latest().stopped).toBe(1);
    expect(FakeRecognition.instances).toHaveLength(1);
    expect(commandInput().value).toBe('cast kill gorgoth');
    expect(typed).toHaveBeenCalledTimes(1);
    expect(playButton().classList.contains('vd-recording')).toBe(false);
  });

  it('leaves the input alone when nothing was heard', () => {
    setup();
    commandInput().value = 'look';

    playButton().click();
    latest().onresult!({ resultIndex: 0, results: [[undefined]] });
    latest().onend!();

    expect(commandInput().value).toBe('look');
    expect(playButton().classList.contains('vd-recording')).toBe(false);
  });

  it('reports a missing command input', () => {
    const { error } = setup();
    commandInput().remove();

    playButton().click();

    expect(error).toHaveBeenCalledWith('Command input not found.');
    expect(FakeRecognition.instances).toHaveLength(0);
  });

  it('hides the mic when the play area target is off', () => {
    setup({ enablePlayArea: false });

    expect(playButton().disabled).toBe(true);
    expect(playButton().style.display).toBe('none');
    playButton().click();
    expect(FakeRecognition.instances).toHaveLength(0);
  });
});

describe('voice dictation: other text fields', () => {
  it('dictates into the focused field and keeps its punctuation', () => {
    setup({ enablePageItems: true });
    const notes = byId<HTMLTextAreaElement>('notes');
    notes.focus();

    floatingButton().click();
    latest().hear('Meet me at the temple.');
    latest().onend!();

    expect(notes.value).toBe('Meet me at the temple.');
  });

  it('refuses while the command input has focus', () => {
    const { error } = setup({ enablePageItems: true });
    commandInput().focus();

    floatingButton().click();

    expect(error).toHaveBeenCalledWith(expect.stringContaining('Focus a text field'));
    expect(FakeRecognition.instances).toHaveLength(0);
  });

  it('removes and restores the floating mic when the target settings are applied', () => {
    const { cfg, actions } = setup({ enablePageItems: true });

    actions.get('sync-targets')!(); // already there: not added twice
    expect(document.querySelectorAll('#voice-dictation-floating-mic')).toHaveLength(1);

    cfg.enablePageItems = false;
    actions.get('sync-targets')!();
    expect(floatingButton()).toBeNull();
  });
});

describe('voice dictation: language', () => {
  const startedWith = () => {
    playButton().click();
    const { lang } = latest();
    playButton().click();
    return lang;
  };

  it('uses the custom code, falls back when it is blank, and follows "Apply speech settings"', () => {
    const { cfg, actions } = setup({ language: 'custom', customLanguage: ' pt-BR ', debug: true });
    expect(startedWith()).toBe('pt-BR');

    cfg.customLanguage = '  ';
    actions.get('sync-settings')!();
    expect(startedWith()).toBe('en-US');

    cfg.language = 'fr-FR';
    actions.get('sync-settings')!();
    expect(startedWith()).toBe('fr-FR');
  });

  it('listens for one utterance with final results only', () => {
    setup();
    playButton().click();

    expect(latest().continuous).toBe(false);
    expect(latest().interimResults).toBe(false);
  });
});

describe('voice dictation: failures', () => {
  it('says so in a browser with no recognizer, and does not stay recording', () => {
    delete (window as any).SpeechRecognition;
    const { error } = setup();

    playButton().click();
    playButton().click();

    expect(error.mock.calls).toEqual([[NOT_SUPPORTED], [NOT_SUPPORTED]]);
    expect(playButton().classList.contains('vd-recording')).toBe(false);
    expect(commandInput().value).toBe('');
  });

  it('reports a recognizer error, named or not', () => {
    const { error } = setup();
    playButton().click();

    latest().onerror!({ error: 'not-allowed' });
    latest().onerror!({ error: '' });

    expect(error.mock.calls).toEqual([['Dictation error: not-allowed'], ['Dictation error: unknown']]);
  });

  it('reports a recognizer that will not start, and lets the next click try again', () => {
    FakeRecognition.throwOnStart = true;
    const { error } = setup();

    playButton().click();
    expect(error).toHaveBeenCalledWith('Failed to start dictation', expect.any(Error));
    expect(playButton().classList.contains('vd-recording')).toBe(false);

    FakeRecognition.throwOnStart = false;
    playButton().click();
    expect(latest().started).toBe(1);
  });

  it('survives a recognizer that throws on stop', () => {
    setup();
    playButton().click();
    latest().stop = () => {
      throw new Error('already stopped');
    };

    expect(() => playButton().click()).not.toThrow();
  });
});

describe('voice dictation: disabling', () => {
  it('stops the recording and takes both mics away', () => {
    const { disable } = setup({ enablePageItems: true });
    playButton().click();
    const recording = latest();

    disable();

    expect(recording.stopped).toBe(1);
    expect(floatingButton()).toBeNull();
    expect(playButton().disabled).toBe(true);
    expect(playButton().getAttribute('aria-hidden')).toBe('true');
    playButton().click();
    expect(FakeRecognition.instances).toHaveLength(1);
  });
});

describe('voice dictation: while the game asks for a password (C6)', () => {
  const SOH = '\u0001';
  let stopTracking: () => void;

  beforeEach(() => {
    stopTracking = startHiddenInputTracking();
  });

  afterEach(() => {
    stopTracking();
  });

  const hiddenSpan = (payload: string) => DispatchEvent('game:remote-server:raw', { payload });

  it('does not start listening for the command input, and says why', () => {
    const { error } = setup();
    hiddenSpan(`Password: ${SOH}`);

    playButton().click();

    expect(FakeRecognition.instances).toHaveLength(0);
    expect(playButton().classList.contains('vd-recording')).toBe(false);
    expect(error).toHaveBeenCalledWith('Dictation is off while the game is asking for a password. Type it instead.');
  });

  it('stops a recognition started before the span, and a click afterwards starts nothing new', () => {
    setup();
    playButton().click();
    hiddenSpan(SOH);
    // The span opening already stopped it; a click now starts nothing new.
    expect(latest().stopped).toBe(1);
    playButton().click();
    expect(FakeRecognition.instances).toHaveLength(1);
  });

  it('stops a recognition that is listening when the span opens, and drops what it heard', () => {
    const { error } = setup();
    commandInput().value = 'cast';
    playButton().click();
    latest().hear('hunter two');

    hiddenSpan(`Password: ${SOH}`);

    expect(latest().stopped).toBe(1);
    expect(commandInput().value).toBe('cast');
    expect(error).toHaveBeenCalledWith('Dictation stopped: the game is asking for a password, so what was heard was dropped.');
    expect(playButton().classList.contains('vd-recording')).toBe(false);
  });

  it('does not touch a recognition for another text field when the span opens', () => {
    setup({ enablePageItems: true });
    const notes = byId<HTMLTextAreaElement>('notes');
    notes.focus();
    floatingButton().click();
    latest().hear('some words');

    hiddenSpan(SOH);
    expect(latest().stopped).toBe(0);
    floatingButton().click();

    expect(notes.value).toBe('some words');
  });

  it('dictates into other fields while the span is open', () => {
    setup({ enablePageItems: true });
    hiddenSpan(SOH);
    const notes = byId<HTMLTextAreaElement>('notes');
    notes.focus();

    floatingButton().click();
    latest().hear('a note');
    floatingButton().click();

    expect(notes.value).toBe('a note');
  });

  it('stops listening to the span when the plugin is disabled', () => {
    const { disable } = setup();
    disable();
    playButton().click();
    hiddenSpan(SOH);
    expect(FakeRecognition.instances).toHaveLength(0);
  });

  it('dictates into the command input again once the span has closed', () => {
    setup();
    hiddenSpan(SOH);
    hiddenSpan(SOH);

    playButton().click();
    latest().hear('look');
    playButton().click();

    expect(commandInput().value).toBe('look');
  });
});
