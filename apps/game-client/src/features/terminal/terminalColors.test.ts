import {
  DEFAULT_TERMINAL_COLORS,
  TERMINAL_COLORS_CHANGED_EVENT,
  getActiveTerminalColors,
  setActiveTerminalColors,
} from './terminalColors';
import { ListenEvent } from '../event-emitter/event-dispatcher';

describe('terminalColors', () => {
  afterEach(() => setActiveTerminalColors(DEFAULT_TERMINAL_COLORS));

  it('starts as black on light grey', () => {
    expect(getActiveTerminalColors()).toEqual({ background: '#000000', foreground: '#e0e0e0' });
    expect(DEFAULT_TERMINAL_COLORS).toEqual({ background: '#000000', foreground: '#e0e0e0' });
  });

  it('stores what is set and announces it with both colours', () => {
    const seen: unknown[] = [];
    const off = ListenEvent<unknown>(TERMINAL_COLORS_CHANGED_EVENT, (p) => seen.push(p));
    setActiveTerminalColors({ background: '#f0f0f0', foreground: '#101010' });
    off();

    expect(getActiveTerminalColors()).toEqual({ background: '#f0f0f0', foreground: '#101010' });
    expect(seen).toEqual([{ background: '#f0f0f0', foreground: '#101010' }]);
  });

  it('announces nothing when the colours are already the active ones, in either order of the two fields changing', () => {
    const seen: unknown[] = [];
    const off = ListenEvent<unknown>(TERMINAL_COLORS_CHANGED_EVENT, (p) => seen.push(p));
    setActiveTerminalColors({ background: '#000000', foreground: '#e0e0e0' }); // same as the default
    setActiveTerminalColors({ background: '#000000', foreground: '#ffffff' }); // only the foreground differs
    setActiveTerminalColors({ background: '#111111', foreground: '#ffffff' }); // only the background differs
    setActiveTerminalColors({ background: '#111111', foreground: '#ffffff' }); // repeat
    off();

    expect(seen).toEqual([
      { background: '#000000', foreground: '#ffffff' },
      { background: '#111111', foreground: '#ffffff' },
    ]);
  });

  it('keeps its own copy, so changing the object passed in later changes nothing', () => {
    const colors = { background: '#222222', foreground: '#dddddd' };
    setActiveTerminalColors(colors);
    colors.background = '#ff0000';
    expect(getActiveTerminalColors().background).toBe('#222222');
  });
});
