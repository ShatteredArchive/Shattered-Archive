import React from 'react';
import { render, waitFor, act, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ShatteredArchiveTerminal } from '../features/terminal/shatteredArchiveTerminal';
import { DEFAULT_TERMINAL_COLORS, setActiveTerminalColors } from '../features/terminal/terminalColors';

// xterm needs a canvas and real layout, so it is replaced by a recorder that keeps the options it was built with, like the real one's `options`.
type FakeTerm = {
  options: { theme?: { background: string; foreground: string }; fontSize?: number; lineHeight?: number };
  rows: number;
  buffer: { active: { viewportY: number; baseY: number } };
  refresh: jest.Mock;
  dispose: jest.Mock;
  open: jest.Mock;
  loadAddon: jest.Mock;
  onScroll: jest.Mock;
  scrollToBottom: jest.Mock;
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
    this.scrollToBottom = jest.fn();
    created.push(this);
  },
}));
jest.mock('@xterm/addon-fit', () => ({ FitAddon: function FakeFit(this: { fit: jest.Mock }) { this.fit = jest.fn(); } }));
jest.mock('../features/terminal/shatteredArchiveTerminal', () => ({
  ShatteredArchiveTerminal: { Instance: { attach: jest.fn(), detach: jest.fn(), setAutoScroll: jest.fn(), Fit: jest.fn() } },
}));

import { useTerminal } from './useTerminal';
import { setTerminalFont } from '../features/terminal/terminalFont';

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

describe('useTerminal — the open terminal', () => {
  const instance = () => ShatteredArchiveTerminal.Instance as unknown as Record<'Fit' | 'setAutoScroll' | 'detach', jest.Mock>;
  const observers: Array<{ resize: () => void; disconnect: jest.Mock }> = [];
  let jumpToLive: () => void = () => {};

  // Stands in for Terminal.tsx: the container, the Jump to Live button, and xterm's hidden textarea inside the container.
  function Host({ textarea = true }: { textarea?: boolean }) {
    const { containerRef, showJump, handleJumpToLive } = useTerminal();
    React.useEffect(() => {
      jumpToLive = handleJumpToLive;
    }, [handleJumpToLive]);
    return (
      <>
        <div ref={containerRef}>{textarea && <textarea className="xterm-helper-textarea" />}</div>
        {showJump && <button onClick={handleJumpToLive}>Jump to Live</button>}
      </>
    );
  }
  const open = async (props: { textarea?: boolean } = {}) => {
    const view = render(<Host {...props} />);
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    const term = created[created.length - 1];
    await waitFor(() => expect(term.onScroll).toHaveBeenCalled());
    const scrollTo = (viewportY: number, baseY: number) => {
      term.buffer.active = { viewportY, baseY };
      act(() => term.onScroll.mock.calls[0][0]());
    };
    return { view, term, scrollTo };
  };
  const nextFrame = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

  beforeAll(() => {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      disconnect = jest.fn();
      observe = jest.fn();
      constructor(resize: () => void) {
        observers.push({ resize, disconnect: this.disconnect });
      }
    };
  });
  beforeEach(() => {
    created.length = 0;
    observers.length = 0;
    for (const mock of [instance().Fit, instance().setAutoScroll, instance().detach]) mock.mockReset();
  });

  it('builds nothing when it is unmounted before the fonts have loaded', async () => {
    render(<Host />).unmount();
    await act(async () => {});

    expect(created).toHaveLength(0);
  });

  it('throws the terminal away when there is no element to open it in', async () => {
    function NoElement() {
      useTerminal();
      return null;
    }
    render(<NoElement />);

    await waitFor(() => expect(created[0]?.dispose).toHaveBeenCalledTimes(1));
    expect(created[0].open).not.toHaveBeenCalled();
  });

  it("keeps the on-screen keyboard away from xterm's textarea", async () => {
    const { view } = await open();
    const textarea = view.container.querySelector('textarea') as HTMLTextAreaElement;

    expect(textarea.tabIndex).toBe(-1);
    for (const [name, value] of [['readonly', 'true'], ['inputmode', 'none'], ['autocomplete', 'off'], ['spellcheck', 'false']]) {
      expect(textarea.getAttribute(name)).toBe(value);
    }
  });

  it('manages without a textarea', async () => {
    const { term } = await open({ textarea: false });
    expect(term.open).toHaveBeenCalledTimes(1);
  });

  it('re-fits and redraws on the first frame and whenever the pane or window changes, until unmounted', async () => {
    const { view, term } = await open();
    await nextFrame();
    expect(instance().Fit).toHaveBeenCalled();

    instance().Fit.mockClear();
    term.refresh.mockClear();
    act(() => {
      observers[0].resize();
      window.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new Event('orientationchange'));
    });
    expect(instance().Fit).toHaveBeenCalledTimes(3);
    expect(term.refresh).toHaveBeenCalledTimes(3);

    view.unmount();
    instance().Fit.mockClear();
    window.dispatchEvent(new Event('resize'));
    expect(instance().Fit).not.toHaveBeenCalled();
    expect(observers[0].disconnect).toHaveBeenCalled();
  });

  it('survives a fit or redraw that throws', async () => {
    const failing = () => {
      throw new Error('mid-dispose');
    };
    instance().Fit.mockImplementation(failing);
    const { term } = await open();
    term.refresh.mockImplementation(failing);
    await nextFrame();

    expect(() => {
      observers[0].resize();
      window.dispatchEvent(new Event('resize'));
    }).not.toThrow();
    expect(term.refresh).toHaveBeenCalled();
  });

  it('offers Jump to Live once scrolled back, and returns to the bottom when used', async () => {
    const { view, term, scrollTo } = await open();

    scrollTo(5, 20);
    expect(instance().setAutoScroll).toHaveBeenLastCalledWith(false);
    fireEvent.click(view.getByRole('button', { name: 'Jump to Live' }));

    expect(term.scrollToBottom).toHaveBeenCalledTimes(1);
    expect(instance().setAutoScroll).toHaveBeenLastCalledWith(true);
    expect(view.queryByRole('button')).toBeNull();
  });

  it('turns auto-scroll back on when the user scrolls to the bottom themselves', async () => {
    const { view, scrollTo } = await open();

    scrollTo(5, 20);
    scrollTo(20, 20);

    expect(instance().setAutoScroll).toHaveBeenLastCalledWith(true);
    expect(view.queryByRole('button')).toBeNull();
  });

  it('keeps the button right when the terminal refuses auto-scroll or the jump', async () => {
    instance().setAutoScroll.mockImplementation(() => {
      throw new Error('gone');
    });
    const { view, term, scrollTo } = await open();

    scrollTo(5, 20);
    term.scrollToBottom.mockImplementationOnce(() => {
      throw new Error('disposed');
    });
    fireEvent.click(view.getByRole('button'));
    expect(view.getByRole('button')).toBeInTheDocument(); // the jump failed: still offered

    fireEvent.click(view.getByRole('button'));
    expect(view.queryByRole('button')).toBeNull();
    scrollTo(20, 20);
    expect(view.queryByRole('button')).toBeNull();
  });

  it('ignores a jump before the terminal exists, and a late scroll after unmount', async () => {
    const view = render(<Host />);
    expect(() => jumpToLive()).not.toThrow();
    await waitFor(() => expect(created[0]?.onScroll).toHaveBeenCalled());
    const onScroll = created[0].onScroll.mock.calls[0][0];

    view.unmount();
    instance().setAutoScroll.mockClear();
    onScroll();

    expect(instance().setAutoScroll).not.toHaveBeenCalled();
  });

  it('still disposes the terminal when detaching or disconnecting fails', async () => {
    const { view, term } = await open();
    const failing = () => {
      throw new Error('already gone');
    };
    instance().detach.mockImplementation(failing);
    observers[0].disconnect.mockImplementation(failing);

    expect(() => view.unmount()).not.toThrow();
    expect(term.dispose).toHaveBeenCalledTimes(1);
  });
});

describe('useTerminal — theme terminal colours', () => {
  beforeEach(() => {
    created.length = 0;
    setActiveTerminalColors(DEFAULT_TERMINAL_COLORS);
  });
  afterEach(() => setActiveTerminalColors(DEFAULT_TERMINAL_COLORS));

  it('builds the terminal with the chosen font size and line height', async () => {
    setTerminalFont({ fontSize: 18, lineHeight: 1.5 });

    const { view, term } = await mounted();

    expect(term.options).toMatchObject({ fontSize: 18, lineHeight: 1.5 });
    view.unmount();
    setTerminalFont({ fontSize: 13, lineHeight: 1.2 });
  });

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
