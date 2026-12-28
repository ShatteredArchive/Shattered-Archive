// The command bar while the game asks for a password (its hidden-input span is open): dots, an eye to show the text, and the
// field emptied when the prompt ends. Everything is driven by the game's real events through the real tracker.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { DispatchEvent, ListenEvent } from '../features/event-emitter/event-dispatcher';
import { HIDDEN_INPUT_DOTS, startHiddenInputTracking } from '../features/hiddenInput/hiddenInputState';
import { CommandInput } from './CommandInput';

const SOH = '\u0001';
const aliasCalls: string[] = [];

jest.mock('../features/userScripts/runtimeSingleton', () => ({
  RuntimeSingleton: {
    Runtime: {
      executeAlias: (line: string) => aliasCalls.push(line),
      cancelDoAfterTimers: () => {},
    },
  },
}));

let stopTracking: () => void;
let stopListening: () => void;
let terminal: string[];

beforeEach(() => {
  aliasCalls.length = 0;
  terminal = [];
  window.localStorage.clear();
  window.sessionStorage.clear();
  stopTracking = startHiddenInputTracking();
  stopListening = ListenEvent<{ rawText: string }>('shatteredarchive:write-terminal', (p) => terminal.push(p.rawText), {
    key: 'CommandInput.hiddenInput.test::terminal',
  });
});

afterEach(() => {
  stopListening();
  stopTracking();
  jest.useRealTimers();
});

const field = () => screen.getByPlaceholderText('Type commands…') as HTMLInputElement;
const eye = () => screen.queryByRole('button', { name: /typed text$/ });
const openPrompt = () => act(() => DispatchEvent('game:remote-server:raw', { payload: `Password: ${SOH}` }));
const closePrompt = () => act(() => DispatchEvent('game:remote-server:raw', { payload: `${SOH}\r\n` }));
// Dots come from CSS, never type="password": Chrome offers the saved sign-in over a password field whatever autocomplete says.
const dots = () => field().getAttribute('data-masked') === 'true';
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });

describe('the command input when no prompt is open', () => {
  it('is a plain text field with no eye (C10)', () => {
    render(<CommandInput sendRaw={() => {}} isConnected />);

    expect(field().type).toBe('text');
    expect(eye()).toBeNull();
  });
});

describe('the command input while the game asks for a password', () => {
  it('dots the field (still type=text, so no saved-password offer) and offers the eye, named for what it does (C10)', () => {
    render(<CommandInput sendRaw={() => {}} isConnected />);
    openPrompt();

    expect(field().type).toBe('text');
    expect(dots()).toBe(true);
    const button = screen.getByRole('button', { name: 'Show typed text' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('type')).toBe('button');
  });

  it('asks the browser and password managers to leave the field alone (E8)', () => {
    render(<CommandInput sendRaw={() => {}} isConnected />);
    openPrompt();

    expect(field().getAttribute('autocomplete')).toBe('off');
    for (const attr of ['data-lpignore', 'data-1p-ignore', 'data-bwignore']) expect(field().getAttribute(attr)).toBe('true');
    expect(field().getAttribute('data-form-type')).toBe('other');
  });

  it('shows what was typed before the prompt opened as dots, and keeps it until the prompt ends (E2)', () => {
    render(<CommandInput sendRaw={() => {}} isConnected />);
    type('abc');
    openPrompt();

    expect(field().type).toBe('text');
    expect(dots()).toBe(true);
    expect(field().value).toBe('abc');
  });

  it('the eye shows the text and hides it again, and the field is the same element with the caret where it was (C8, E9)', () => {
    render(<CommandInput sendRaw={() => {}} isConnected />);
    openPrompt();
    const before = field();
    type('hunter2');
    before.focus();
    before.setSelectionRange(3, 3);

    const button = screen.getByRole('button', { name: 'Show typed text' });
    // A press must not take focus: its default mousedown action is cancelled.
    expect(fireEvent.mouseDown(button)).toBe(false);
    // So is its release: Chrome moves the caret to the start on a release over a button unless the page cancels it.
    expect(fireEvent.mouseUp(button)).toBe(false);
    fireEvent.click(button);

    expect(field()).toBe(before);
    expect(field().type).toBe('text');
    expect(dots()).toBe(false);
    expect(field().value).toBe('hunter2');
    expect(document.activeElement).toBe(before);
    expect(field().selectionStart).toBe(3);
    const pressed = screen.getByRole('button', { name: 'Hide typed text' });
    expect(pressed.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(pressed);

    expect(field()).toBe(before);
    expect(field().type).toBe('text');
    expect(dots()).toBe(true);
    expect(field().value).toBe('hunter2');
    expect(screen.getByRole('button', { name: 'Show typed text' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('puts the caret back after the eye, because a browser moves it to the start when the type changes (C8)', () => {
    render(<CommandInput sendRaw={() => {}} isConnected />);
    openPrompt();
    type('hunter2');
    field().focus();
    field().setSelectionRange(2, 5);
    const place = jest.spyOn(HTMLInputElement.prototype, 'setSelectionRange');
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Show typed text' }));
      expect(place).toHaveBeenCalledTimes(1);
      expect(place).toHaveBeenCalledWith(2, 5);
      place.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Hide typed text' }));
      expect(place).toHaveBeenCalledTimes(1);
    } finally {
      place.mockRestore();
    }
  });

  it('starts hidden at every prompt and keeps the choice nowhere (C9)', () => {
    render(<CommandInput sendRaw={() => {}} isConnected />);
    openPrompt();
    fireEvent.click(screen.getByRole('button', { name: 'Show typed text' }));
    expect(dots()).toBe(false);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);

    closePrompt();
    openPrompt();

    expect(dots()).toBe(true);
    expect(screen.getByRole('button', { name: 'Show typed text' })).toBeTruthy();
  });

  it('sends the typed text exactly and shows dots in the terminal, with the eye pressed or not (C1, C3)', async () => {
    const sendRaw = jest.fn();
    render(<CommandInput sendRaw={sendRaw} isConnected />);
    openPrompt();

    type('hunter2');
    await act(async () => {
      fireEvent.keyDown(field(), { key: 'Enter' });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show typed text' }));
    type('p4ss;word');
    await act(async () => {
      fireEvent.keyDown(field(), { key: 'Enter' });
    });

    expect(sendRaw.mock.calls).toEqual([['hunter2'], ['p4ss;word']]);
    expect(aliasCalls).toEqual([]);
    expect(terminal.filter((t) => t.includes(HIDDEN_INPUT_DOTS))).toHaveLength(2);
    expect(terminal.join('')).not.toContain('hunter2');
    expect(terminal.join('')).not.toContain('p4ss');
    expect(field().value).toBe('');
  });
});

describe('when the prompt ends the field is emptied and the eye goes (C7, E1, E2, E11)', () => {
  const endings: Array<[string, () => void]> = [
    ['the closing mark', closePrompt],
    ['a close event (a disconnect)', () => act(() => DispatchEvent('game:remote-server:close', { type: 'socket-closed' }))],
    [
      'a new connection opening',
      () => act(() => DispatchEvent('game:remote-server:open', { type: 'socket-opened', host: 'mud.example.test', port: 4000 })),
    ],
    [
      'the 5 minute timer',
      () => {
        act(() => {
          jest.advanceTimersByTime(5 * 60 * 1000);
        });
      },
    ],
  ];

  it.each(endings)('by %s', (_name, end) => {
    jest.useFakeTimers();
    render(<CommandInput sendRaw={() => {}} isConnected />);
    type('left over');
    openPrompt();
    type('hunter2');
    fireEvent.click(screen.getByRole('button', { name: 'Show typed text' }));

    end();

    expect(field().value).toBe('');
    expect(field().type).toBe('text');
    expect(eye()).toBeNull();
  });

  it('keeps a line typed after the prompt has ended', () => {
    render(<CommandInput sendRaw={() => {}} isConnected />);
    openPrompt();
    closePrompt();

    type('look');

    expect(field().value).toBe('look');
  });

  it('shows a disabled eye while not connected (the field is disabled too)', () => {
    const { rerender } = render(<CommandInput sendRaw={() => {}} isConnected />);
    openPrompt();
    rerender(<CommandInput sendRaw={() => {}} isConnected={false} />);

    // The placeholder changes while disconnected, so the field is found by its id.
    expect((document.getElementById('game-command-input') as HTMLInputElement).disabled).toBe(true);
    expect((eye() as HTMLButtonElement).disabled).toBe(true);
  });
});
