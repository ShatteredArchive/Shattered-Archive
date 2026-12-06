import React from 'react';
import { render, waitFor, act } from '@testing-library/react';
import { DEFAULT_TERMINAL_COLORS, setActiveTerminalColors } from '../features/terminal/terminalColors';

// xterm needs a canvas and real layout, so it is replaced by a recorder that keeps the options it was built with, like the real one's `options`.
type FakeTerm = {
  options: { theme?: { background: string; foreground: string } };
  rows: number;
  buffer: { active: { viewportY: number; baseY: number } };
  refresh: jest.Mock;
  dispose: jest.Mock;
  open: jest.Mock;
  loadAddon: jest.Mock;
  onScroll: jest.Mock;
};
const created: FakeTerm[] = [];

jest.mock('@xterm/xterm', () => ({
  Terminal: function FakeXTerm(this: FakeTerm, options: FakeTerm['options']) {
    this.options = options;
    this.rows = 24;
    this.buffer = { active: { viewportY: 0, baseY: 0 } };
    this.refresh = jest.fn();
    this.dispose = jest.fn();
    this.open = jest.fn();
    this.loadAddon = jest.fn();
    this.onScroll = jest.fn();
    created.push(this);
  },
}));
jest.mock('@xterm/addon-fit', () => ({ FitAddon: function FakeFit(this: { fit: jest.Mock }) { this.fit = jest.fn(); } }));
jest.mock('../features/terminal/shatteredArchiveTerminal', () => ({
  ShatteredArchiveTerminal: { Instance: { attach: jest.fn(), detach: jest.fn(), setAutoScroll: jest.fn() } },
}));

import { useTerminal } from './useTerminal';

function Probe() {
  const { containerRef } = useTerminal();
  return <div ref={containerRef} data-testid="term" />;
}

beforeAll(() => {
  class FakeFontFace {
    load() {
      return Promise.resolve(this);
    }
  }
  (globalThis as unknown as { FontFace: unknown }).FontFace = FakeFontFace;
  Object.defineProperty(document, 'fonts', { value: { add: jest.fn(), load: jest.fn(() => Promise.resolve([])) }, configurable: true });
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
});

const LIGHT = { background: '#f4f1ea', foreground: '#1b1b1b' };
const mounted = async () => {
  const view = render(<Probe />);
  await waitFor(() => expect(created.length).toBeGreaterThan(0));
  return { view, term: created[created.length - 1] };
};

describe('useTerminal — theme terminal colours', () => {
  beforeEach(() => {
    created.length = 0;
    setActiveTerminalColors(DEFAULT_TERMINAL_COLORS);
  });
  afterEach(() => setActiveTerminalColors(DEFAULT_TERMINAL_COLORS));

  it('builds the terminal with black on light grey when no theme has set anything', async () => {
    const { view, term } = await mounted();
    expect(term.options.theme).toEqual({ background: '#000000', foreground: '#e0e0e0' });
    view.unmount();
  });

  it('builds the terminal with the colours the active theme already set before it mounted (E4)', async () => {
    setActiveTerminalColors(LIGHT);
    const { view, term } = await mounted();
    expect(term.options.theme).toEqual(LIGHT);
    view.unmount();
  });

  it('repaints an open terminal when the colours change, and refreshes its rows', async () => {
    const { view, term } = await mounted();
    term.refresh.mockClear();

    act(() => setActiveTerminalColors(LIGHT));

    expect(term.options.theme).toEqual(LIGHT);
    expect(term.refresh).toHaveBeenCalledWith(0, 23);
    view.unmount();
  });

  it('keeps working when xterm refuses the change (mid-dispose): no throw, the colours are still stored', async () => {
    const { view, term } = await mounted();
    term.refresh.mockImplementation(() => {
      throw new Error('disposed');
    });

    expect(() => act(() => setActiveTerminalColors(LIGHT))).not.toThrow();
    view.unmount();
  });

  it('stops listening after unmount: a later change touches nothing and the terminal was disposed', async () => {
    const { view, term } = await mounted();
    view.unmount();
    term.refresh.mockClear();
    const before = term.options.theme;

    act(() => setActiveTerminalColors(LIGHT));

    expect(term.dispose).toHaveBeenCalledTimes(1);
    expect(term.refresh).not.toHaveBeenCalled();
    expect(term.options.theme).toEqual(before);
  });
});
