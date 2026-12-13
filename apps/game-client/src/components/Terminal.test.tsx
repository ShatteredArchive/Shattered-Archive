// The terminal component around xterm: refits, touch drag and fling scrolling, and tap-to-focus. xterm itself is not here
// (jsdom has no canvas), so the mocked hook puts the elements xterm would create into the container as React attaches it.
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { Terminal } from './Terminal';
import { ShatteredArchiveTerminal } from '../features/terminal/shatteredArchiveTerminal';

// What the fake xterm DOM holds for the next render.
const mockDom = { scroller: true, rowHeight: 20 as number | null, rowsStyle: null as Partial<CSSStyleDeclaration> | null };
const mockHook = { showJump: false, jump: jest.fn() };

jest.mock('../hooks/useTerminal', () => {
  const { useState } = jest.requireActual<typeof import('react')>('react');
  const build = (host: HTMLElement) => {
    if (mockDom.scroller) {
      const scroller = document.createElement('div');
      scroller.className = 'xterm-scrollable-element';
      host.appendChild(scroller);
    }
    if (mockDom.rowHeight !== null || mockDom.rowsStyle) {
      const rows = document.createElement('div');
      rows.className = 'xterm-rows';
      Object.assign(rows.style, mockDom.rowsStyle ?? {});
      if (mockDom.rowHeight !== null) {
        const row = document.createElement('div');
        row.getBoundingClientRect = () => ({ height: mockDom.rowHeight }) as DOMRect;
        rows.appendChild(row);
      }
      host.appendChild(rows);
    }
  };
  return {
    useTerminal: () => {
      const [containerRef] = useState(() => {
        let node: HTMLElement | null = null;
        return {
          get current() {
            return node;
          },
          set current(el: HTMLElement | null) {
            node = el;
            if (el && !el.firstChild) build(el);
          },
        };
      });
      return { containerRef, showJump: mockHook.showJump, handleJumpToLive: mockHook.jump };
    },
  };
});

const mockScrollLines = jest.fn();
jest.mock('../features/terminal/shatteredArchiveTerminal', () => ({
  ShatteredArchiveTerminal: { Instance: { Fit: jest.fn(), term: { scrollLines: (n: number) => mockScrollLines(n) } } },
}));

const fit = () => ShatteredArchiveTerminal.Instance.Fit as jest.Mock;

function pointer(target: Element, type: string, at: { x?: number; y?: number; pointerType?: string }) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { pointerType: at.pointerType ?? 'touch', pointerId: 1, clientX: at.x ?? 0, clientY: at.y ?? 0 });
  act(() => {
    target.dispatchEvent(event);
  });
}

const tick = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

function mount() {
  const view = render(<Terminal />);
  const pane = view.container.querySelector('#play-area-terminal-root') as HTMLDivElement;
  const scroller = pane.querySelector('.xterm-scrollable-element') as HTMLDivElement;
  return { ...view, pane, scroller };
}

const scrolled = () => mockScrollLines.mock.calls.reduce((sum, [n]) => sum + (n as number), 0);

beforeAll(() => {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
});

beforeEach(() => {
  jest.useFakeTimers();
  fit().mockClear();
  mockScrollLines.mockClear();
  mockHook.jump.mockClear();
  mockHook.showJump = false;
  Object.assign(mockDom, { scroller: true, rowHeight: 20, rowsStyle: null });
  Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() }, configurable: true });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('refitting', () => {
  it('waits for the pane to have a size, then fits, and fits again when the window changes', async () => {
    let size = 10;
    jest.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => size);
    jest.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(() => size);
    const view = mount();

    await tick(300);
    expect(fit()).not.toHaveBeenCalled();

    size = 400;
    await tick(50);
    expect(fit()).toHaveBeenCalled();

    fit().mockClear();
    act(() => {
      window.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new Event('orientationchange'));
    });
    await tick(50);
    expect(fit()).toHaveBeenCalledTimes(1); // one per frame, however many events

    view.unmount();
    fit().mockClear();
    window.dispatchEvent(new Event('resize'));
    await tick(50);
    expect(fit()).not.toHaveBeenCalled();
  });

  it('still fits when waiting for the fonts fails, and cancels a pending frame on unmount', async () => {
    jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(400);
    jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400);
    const failed = Promise.reject(new Error('fonts'));
    failed.catch(() => {});
    Object.defineProperty(document, 'fonts', { value: { ready: failed }, configurable: true });
    const first = mount();

    await tick(300);
    expect(fit()).toHaveBeenCalled();
    first.unmount();

    const view = mount();
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    fit().mockClear();
    view.unmount();
    await tick(20);
    expect(fit()).not.toHaveBeenCalled();
  });
});

describe('touch scrolling', () => {
  it('scrolls a line per row height dragged, keeping the remainder for the next move', () => {
    const { scroller } = mount();

    pointer(scroller, 'pointerdown', { y: 100 });
    pointer(scroller, 'pointermove', { y: 110 });
    expect(mockScrollLines).not.toHaveBeenCalled();
    pointer(scroller, 'pointermove', { y: 145 });

    expect(mockScrollLines).toHaveBeenCalledWith(-2); // 45px down at 20px a row: two lines back
  });

  it('a sideways drag scrolls the pane, for a fixed line width wider than the screen', () => {
    const { scroller, pane } = mount();
    pane.scrollLeft = 100;

    pointer(scroller, 'pointerdown', { x: 200 });
    pointer(scroller, 'pointermove', { x: 170 });
    expect(pane.scrollLeft).toBe(130);
    pointer(scroller, 'pointermove', { x: 190 });
    expect(pane.scrollLeft).toBe(110);
  });

  it.each([
    ['the line height of the rows when there is no row yet', { lineHeight: '30px' }, 60, -2],
    ['1.2 times the font size for a normal line height', { fontSize: '20px', lineHeight: 'normal' }, 48, -2],
    ['18px when there is nothing to measure', null, 36, -2],
  ])('uses %s', (_name, rowsStyle, drag, lines) => {
    Object.assign(mockDom, { rowHeight: null, rowsStyle });
    const { scroller } = mount();

    pointer(scroller, 'pointerdown', { y: 0 });
    pointer(scroller, 'pointermove', { y: drag });

    expect(mockScrollLines).toHaveBeenCalledWith(lines);
  });

  it('keeps scrolling after a flick, slowing to a stop', async () => {
    const { scroller } = mount();
    pointer(scroller, 'pointerdown', { y: 0 });
    for (let y = 40; y <= 200; y += 40) {
      await tick(16);
      pointer(scroller, 'pointermove', { y });
    }
    const dragged = scrolled();

    pointer(scroller, 'pointerup', { y: 200 });
    await tick(2000);
    const flung = scrolled();
    await tick(2000);

    expect(flung).toBeLessThan(dragged); // more lines back after the finger left
    expect(scrolled()).toBe(flung);
  });

  it('a new touch stops a fling, and a slow release starts none', async () => {
    const { scroller } = mount();
    pointer(scroller, 'pointerdown', { y: 0 });
    await tick(16);
    pointer(scroller, 'pointermove', { y: 300 });
    pointer(scroller, 'pointercancel', { y: 300 });
    await tick(32);

    pointer(scroller, 'pointerdown', { y: 0 });
    const stopped = scrolled();
    await tick(1000);
    expect(scrolled()).toBe(stopped);

    pointer(scroller, 'pointerup', { y: 0 });
    await tick(1000);
    expect(scrolled()).toBe(stopped);
  });

  it('ignores the mouse, and moves or releases with no touch in progress', () => {
    const { scroller } = mount();

    pointer(scroller, 'pointermove', { y: 100 });
    pointer(scroller, 'pointerup', { y: 100 });
    pointer(scroller, 'pointerdown', { y: 0, pointerType: 'mouse' });
    pointer(scroller, 'pointermove', { y: 100, pointerType: 'mouse' });
    pointer(scroller, 'pointerdown', { y: 0 });
    pointer(scroller, 'pointermove', { y: 100, pointerType: 'mouse' });
    pointer(scroller, 'pointerup', { y: 100, pointerType: 'mouse' });

    expect(mockScrollLines).not.toHaveBeenCalled();
  });

  it('does nothing once xterm has removed its scroll element, or when it never made one', () => {
    const first = mount();
    first.scroller.className = '';
    pointer(first.scroller, 'pointerdown', { y: 0 });
    pointer(first.scroller, 'pointermove', { y: 100 });
    expect(mockScrollLines).not.toHaveBeenCalled();
    first.unmount();

    mockDom.scroller = false;
    const { pane } = mount();
    pointer(pane, 'pointerdown', { y: 0 });
    pointer(pane, 'pointermove', { y: 100 });
    expect(mockScrollLines).not.toHaveBeenCalled();
  });
});

describe('tap to focus', () => {
  const setup = () => {
    const view = mount();
    const input = document.createElement('input');
    input.id = 'game-command-input';
    document.body.appendChild(input);
    return { ...view, input };
  };
  afterEach(() => document.getElementById('game-command-input')?.remove());

  it('a mouse click focuses the command input', () => {
    const { pane, input } = setup();
    pointer(pane, 'pointerdown', { x: 10, y: 10, pointerType: 'mouse' });
    pointer(pane, 'pointermove', { x: 12, y: 11, pointerType: 'mouse' });
    pointer(pane, 'pointerup', { x: 12, y: 11, pointerType: 'mouse' });

    expect(input).toHaveFocus();
  });

  it('selecting text by dragging, or touching, leaves the focus alone', () => {
    const { pane, input } = setup();
    pointer(pane, 'pointermove', { x: 50, y: 10, pointerType: 'mouse' }); // no button down yet
    pointer(pane, 'pointerdown', { x: 10, y: 10, pointerType: 'mouse' });
    pointer(pane, 'pointermove', { x: 60, y: 10, pointerType: 'mouse' });
    pointer(pane, 'pointerup', { x: 60, y: 10, pointerType: 'mouse' });
    pointer(pane, 'pointerdown', {});
    pointer(pane, 'pointermove', {});
    pointer(pane, 'pointerup', {});

    expect(input).not.toHaveFocus();
  });
});

it('offers Jump to Live only while scrolled back', () => {
  mount().unmount();
  expect(screen.queryByRole('button', { name: 'Jump to Live' })).toBeNull();

  mockHook.showJump = true;
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'Jump to Live' }));

  expect(mockHook.jump).toHaveBeenCalledTimes(1);
});
