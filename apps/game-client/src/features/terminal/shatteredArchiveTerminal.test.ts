// The terminal's write handler, driven through the real window event with plain fake
// xterm objects (jsdom has no canvas/xterm). Focus: when auto-scroll is OFF each write
// must keep the user's scroll position, and the scroll container is looked up once, not
// with a DOM query on every received line.
import type { Terminal as XTerm } from '@xterm/xterm';
import type { FitAddon } from '@xterm/addon-fit';
import { ShatteredArchiveTerminal } from './shatteredArchiveTerminal';
import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import { setOmitRules } from '../userScripts/triggerOmitStore';
import { setTerminalWidth } from './terminalWidth';
import { setTerminalFont } from './terminalFont';
import { setTerminalWrapMode, TERMINAL_WRAP_CHANGED_EVENT } from './terminalWrapMode';

interface Fake {
  term: XTerm;
  root: HTMLElement;
  scroller: HTMLDivElement;
  write: jest.Mock;
  scrollToBottom: jest.Mock;
}

function makeTerm(): Fake {
  const root = document.createElement('div');
  const scroller = document.createElement('div');
  scroller.className = 'xterm-scrollable-element';
  root.appendChild(scroller);
  document.body.appendChild(root);

  const write = jest.fn();
  const scrollToBottom = jest.fn();
  const term = { element: root, write, scrollToBottom, cols: 80, rows: 24 } as unknown as XTerm;
  return { term, root, scroller, write, scrollToBottom };
}

const fit = { fit: jest.fn() } as unknown as FitAddon;
const send = (rawText: string, extra: object = {}) =>
  DispatchEvent('shatteredarchive:write-terminal', { rawText, ...extra });

let terminal: ShatteredArchiveTerminal;

beforeEach(() => {
  document.body.innerHTML = '';
  terminal = ShatteredArchiveTerminal.Instance;
  terminal.detach();
  setOmitRules([], 'dsl-mud');
});

afterEach(() => terminal.detach());

describe('write handler', () => {
  it('writes to the attached terminal and scrolls to the bottom when auto-scroll is on', () => {
    const f = makeTerm();
    terminal.attach(f.term, fit);

    send('hello\r\n');

    expect(f.write).toHaveBeenCalledWith('hello\r\n');
    expect(f.scrollToBottom).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no terminal is attached or the text is empty', () => {
    const f = makeTerm();
    send('lost');
    terminal.attach(f.term, fit);
    send('');

    expect(f.write).not.toHaveBeenCalled();
  });

  it('drops a line the omit rules match, but not one a user script wrote', () => {
    const f = makeTerm();
    terminal.attach(f.term, fit);
    setOmitRules([{ id: 'r', eventName: 'shatteredarchive:raw-data', matchText: 'spam', caseInsensitive: true }], 'dsl-mud');

    send('SPAM line');
    send('SPAM from a script', { fromUserScript: true });

    expect(f.write).toHaveBeenCalledTimes(1);
    expect(f.write).toHaveBeenCalledWith('SPAM from a script');
  });

  it('keeps the scroll position on every write when auto-scroll is off', () => {
    const f = makeTerm();
    terminal.attach(f.term, fit);
    terminal.setAutoScroll(false);
    f.scroller.scrollTop = 120;
    // xterm moves the viewport when it writes; the handler must put it back.
    f.write.mockImplementation(() => {
      f.scroller.scrollTop = 0;
    });

    send('one');
    expect(f.scroller.scrollTop).toBe(120);
    send('two');
    expect(f.scroller.scrollTop).toBe(120);
    expect(f.scrollToBottom).not.toHaveBeenCalled();
  });

  it('looks the scroll container up once across many writes', () => {
    const f = makeTerm();
    terminal.attach(f.term, fit);
    terminal.setAutoScroll(false);
    const query = jest.spyOn(f.root, 'querySelector');

    for (let i = 0; i < 25; i++) send(`line ${i}`);

    const lookups = query.mock.calls.filter(([sel]) => sel === '.xterm-scrollable-element');
    expect(lookups).toHaveLength(1);
  });

  it('finds the container again if xterm replaces it', () => {
    const f = makeTerm();
    terminal.attach(f.term, fit);
    terminal.setAutoScroll(false);
    send('first');

    f.root.removeChild(f.scroller);
    const replacement = document.createElement('div');
    replacement.className = 'xterm-scrollable-element';
    f.root.appendChild(replacement);
    replacement.scrollTop = 40;
    f.write.mockImplementation(() => {
      replacement.scrollTop = 0;
    });

    send('second');

    expect(replacement.scrollTop).toBe(40);
  });

  it('writes normally when auto-scroll is off but the terminal has no scroll container', () => {
    const f = makeTerm();
    f.root.removeChild(f.scroller);
    terminal.attach(f.term, fit);
    terminal.setAutoScroll(false);

    send('still written');

    expect(f.write).toHaveBeenCalledWith('still written');
    expect(f.scrollToBottom).not.toHaveBeenCalled();
  });

  it('forgets the cached container on detach, so a new terminal gets its own', () => {
    const first = makeTerm();
    terminal.attach(first.term, fit);
    terminal.setAutoScroll(false);
    send('a');
    terminal.detach();

    const second = makeTerm();
    terminal.attach(second.term, fit);
    terminal.setAutoScroll(false);
    second.scroller.scrollTop = 77;
    second.write.mockImplementation(() => {
      second.scroller.scrollTop = 0;
    });

    send('b');

    expect(second.scroller.scrollTop).toBe(77);
  });
});

describe("full width fit", () => {
  beforeEach(() => setTerminalWidth("full"));

  it("keeps the size FitAddon chose: it has already left room for the scrollbar", () => {
    const f = makeTerm();
    const scrollbar = document.createElement("div");
    scrollbar.className = "scrollbar vertical";
    Object.defineProperty(scrollbar, "offsetWidth", { value: 14 });
    f.scroller.appendChild(scrollbar);
    const resize = jest.fn();
    Object.assign(f.term, { resize, _core: { _renderService: { dimensions: { css: { cell: { width: 8 } } } } } });
    (fit.fit as jest.Mock).mockClear();

    terminal.attach(f.term, fit);

    expect(fit.fit).toHaveBeenCalled();
    expect(resize).not.toHaveBeenCalled();
  });

  it("survives a terminal with no element, and a fit that throws", () => {
    const f = makeTerm();
    Object.assign(f.term, { element: undefined });
    expect(() => terminal.attach(f.term, fit)).not.toThrow();

    (fit.fit as jest.Mock).mockImplementationOnce(() => {
      throw new Error("disposed");
    });
    expect(() => terminal.Fit()).not.toThrow();
  });
});

describe("refit once the fonts have loaded", () => {
  const settle = () => jest.advanceTimersByTimeAsync(300);
  beforeEach(() => {
    jest.useFakeTimers();
    setTerminalWidth("full");
    (fit.fit as jest.Mock).mockClear();
  });
  afterEach(() => {
    jest.useRealTimers();
    Object.defineProperty(document, "fonts", { value: undefined, configurable: true });
  });

  it("fits on attach, again when the fonts are ready, and twice more for late layout, redrawing each time", async () => {
    Object.defineProperty(document, "fonts", { value: { ready: Promise.resolve() }, configurable: true });
    const f = makeTerm();
    const refresh = jest.fn();
    Object.assign(f.term, { refresh });
    terminal.attach(f.term, fit);
    await settle();

    expect(fit.fit).toHaveBeenCalledTimes(4);
    expect(refresh).toHaveBeenCalledTimes(4);
    expect(refresh).toHaveBeenLastCalledWith(0, 23);
  });

  it("fits only once when the fonts fail to load, and a failing redraw is not fatal", async () => {
    const ready = Promise.reject(new Error("fonts"));
    ready.catch(() => {});
    Object.defineProperty(document, "fonts", { value: { ready }, configurable: true });
    const f = makeTerm();
    Object.assign(f.term, {
      refresh: () => {
        throw new Error("disposed");
      },
    });

    expect(() => terminal.attach(f.term, fit)).not.toThrow();
    await settle();
    expect(fit.fit).toHaveBeenCalledTimes(1);
  });
});

describe("font changes", () => {
  beforeEach(() => {
    setTerminalWidth("full");
    setTerminalFont({ fontSize: 13, lineHeight: 1.2 });
  });
  afterAll(() => setTerminalFont({ fontSize: 13, lineHeight: 1.2 }));

  it("gives an open terminal the new size and line height, then re-fits and redraws it", () => {
    const f = makeTerm();
    const refresh = jest.fn();
    Object.assign(f.term, { options: {}, refresh });
    terminal.attach(f.term, fit);
    (fit.fit as jest.Mock).mockClear();
    refresh.mockClear();

    setTerminalFont({ fontSize: 18, lineHeight: 1.5 });

    expect(f.term.options).toEqual({ fontSize: 18, lineHeight: 1.5 });
    expect(fit.fit).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith(0, 23);
  });

  it("touches nothing while no terminal is attached", () => {
    (fit.fit as jest.Mock).mockClear();

    setTerminalFont({ fontSize: 20, lineHeight: 1 });

    expect(fit.fit).not.toHaveBeenCalled();
  });
});

describe("other events", () => {
  afterEach(() => jest.restoreAllMocks());

  it("keeps console-only text off the screen", () => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    const f = makeTerm();
    DispatchEvent("shatteredarchive:write-console", { rawText: "before attach" });
    terminal.attach(f.term, fit);

    DispatchEvent("shatteredarchive:write-console", { rawText: "" });
    DispatchEvent("shatteredarchive:write-console", { rawText: "\u001b[31mdebug\u001b[0m" });

    expect(f.write).not.toHaveBeenCalled();
  });

  it("keeps writing when xterm refuses to scroll", () => {
    const f = makeTerm();
    f.scrollToBottom.mockImplementation(() => {
      throw new Error("disposed");
    });
    terminal.attach(f.term, fit);

    send("one");
    send("two");

    expect(f.write).toHaveBeenCalledTimes(2);
  });
});

describe("fixed line width", () => {
  // A pane holding xterm\x27s element, with cells 8px wide and 16px tall (jsdom has no layout, so the pane height is stated).
  function makeSized({ paneHeight = 320, cell = { width: 8, height: 16 } as object | null } = {}) {
    const pane = document.createElement("div");
    const el = document.createElement("div");
    pane.appendChild(el);
    document.body.appendChild(pane);
    Object.defineProperty(pane, "clientHeight", { value: paneHeight, configurable: true });

    const term = {
      element: el,
      cols: 100,
      rows: 10,
      resize: jest.fn(),
      refresh: jest.fn(),
      write: jest.fn(),
      scrollToBottom: jest.fn(),
      _core: { _renderService: { dimensions: { css: { cell } } } },
    };
    term.resize.mockImplementation((cols: number, rows: number) => Object.assign(term, { cols, rows }));
    return { term, pane, el };
  }
  const attach = (term: object) => terminal.attach(term as unknown as XTerm, fit);

  beforeEach(() => {
    (fit.fit as jest.Mock).mockClear();
    setTerminalWidth("full");
  });
  afterAll(() => setTerminalWidth("full"));

  it("resizes to exactly the chosen columns, with rows from the pane, and lets the pane scroll sideways", () => {
    setTerminalWidth(120);
    const s = makeSized();
    attach(s.term);

    expect(s.term.resize).toHaveBeenLastCalledWith(120, 20);
    expect(s.el.style.minWidth).toBe("974px"); // 120 x 8 + the 14px scrollbar
    expect(s.pane.style.overflowX).toBe("auto");
    expect(fit.fit).not.toHaveBeenCalled();
  });

  it("does not resize again when the size already matches", () => {
    setTerminalWidth(80);
    const s = makeSized();
    attach(s.term);
    s.term.resize.mockClear();

    terminal.Fit();

    expect(s.term.resize).not.toHaveBeenCalled();
  });

  it("re-fits an open terminal when the width changes, and gives the pane back on Full", () => {
    const s = makeSized();
    attach(s.term);

    setTerminalWidth(80);
    expect(s.term.resize).toHaveBeenLastCalledWith(80, 20);
    s.pane.scrollLeft = 50;
    (fit.fit as jest.Mock).mockClear();

    setTerminalWidth("full");

    expect(fit.fit).toHaveBeenCalled();
    expect(s.el.style.minWidth).toBe("");
    expect(s.pane.style.overflowX).toBe("");
    expect(s.pane.scrollLeft).toBe(0);
  });

  it("clears the width on Full even when the element has left its pane", () => {
    setTerminalWidth(80);
    const s = makeSized();
    attach(s.term);
    s.pane.removeChild(s.el);

    setTerminalWidth("full");

    expect(s.el.style.minWidth).toBe("");
  });

  it("changes nothing until xterm has measured its cells", () => {
    setTerminalWidth(120);
    for (const cell of [null, { width: 0, height: 16 }, { width: 8, height: 0 }]) {
      const s = makeSized({ cell });
      attach(s.term);

      expect(s.term.resize).not.toHaveBeenCalled();
      expect(s.el.style.minWidth).toBe("");
    }
  });

  it("does nothing for a terminal that is not in a pane yet, or has no element", () => {
    setTerminalWidth(120);
    const loose = makeSized();
    loose.pane.removeChild(loose.el);
    attach(loose.term);
    const unopened = makeSized();
    attach(Object.assign(unopened.term, { element: undefined }));

    expect(loose.term.resize).not.toHaveBeenCalled();
    expect(loose.el.style.minWidth).toBe("");
    expect(unopened.term.resize).not.toHaveBeenCalled();
  });

  it("keeps at least one row when the pane has no height", () => {
    setTerminalWidth(80);
    const s = makeSized({ paneHeight: 0 });
    attach(s.term);

    expect(s.term.resize).toHaveBeenLastCalledWith(80, 1);
  });

  it("leaves the pane alone on Full when no fixed width was ever applied", () => {
    const s = makeSized();
    s.pane.style.overflowX = "scroll";
    s.pane.scrollLeft = 25;
    attach(s.term);

    expect(s.pane.style.overflowX).toBe("scroll");
    expect(s.pane.scrollLeft).toBe(25);
  });

  it("ignores a width change while no terminal is attached, then applies it on attach", () => {
    const s = makeSized();
    setTerminalWidth(80);
    expect(s.term.resize).not.toHaveBeenCalled();

    attach(s.term);

    expect(s.term.resize).toHaveBeenLastCalledWith(80, 20);
  });
});
describe("word wrapping", () => {
  const ESC = "\u001b";
  // A fake whose column count is `cols`, with the resize subscription xterm offers (the other fakes have none).
  function makeWrapTerm(cols: number) {
    const f = makeTerm();
    const dispose = jest.fn();
    let onResize: () => void = () => undefined;
    Object.assign(f.term, {
      cols,
      onResize: jest.fn((handler: () => void) => {
        onResize = handler;
        return { dispose };
      }),
    });
    return { ...f, dispose, resize: () => onResize() };
  }
  const written = (f: { write: jest.Mock }) => f.write.mock.calls.map((c) => c[0] as string);
  const MOVED = `aaaa bbbb cccc ddd${ESC}[0m${ESC}[16G${ESC}[K\r\ndddd eeee`;

  beforeEach(() => setTerminalWrapMode("word"));
  afterAll(() => {
    setTerminalWrapMode("word");
    setTerminalWidth("full");
  });

  it("moves a word that does not fit to the next line before it reaches xterm", () => {
    const f = makeWrapTerm(18);
    terminal.attach(f.term, fit);

    send("aaaa bbbb cccc dddd eeee");

    expect(written(f)).toEqual([MOVED]);
  });

  it("writes text that fits exactly as it came", () => {
    const f = makeWrapTerm(18);
    terminal.attach(f.term, fit);

    send("hello\r\n");
    send("<10hp> ");

    expect(written(f)).toEqual(["hello\r\n", "<10hp> "]);
  });

  it("leaves xterm to wrap by itself in Anywhere mode, and follows a change of mode at the next write", () => {
    const f = makeWrapTerm(18);
    terminal.attach(f.term, fit);

    setTerminalWrapMode("anywhere");
    send("aaaa bbbb cccc dddd eeee");
    setTerminalWrapMode("word");
    send("\r\naaaa bbbb cccc dddd eeee");

    expect(written(f)).toEqual(["aaaa bbbb cccc dddd eeee", `\r\n${MOVED}`]);
  });

  it("does not trust the column after a resize: the rest of that line passes unchanged", () => {
    const f = makeWrapTerm(20);
    terminal.attach(f.term, fit);

    send("aaaa bbbbbbbbbbbbb");
    f.resize();
    send("bbbb");

    expect(written(f)).toEqual(["aaaa bbbbbbbbbbbbb", "bbbb"]);
  });

  it("does not trust the column after a width change or a switch of the wrap mode", () => {
    const f = makeWrapTerm(20);
    terminal.attach(f.term, fit);

    send("aaaa bbbbbbbbbbbbb");
    setTerminalWidth(120);
    send("bbbb");
    send("\r\naaaa bbbbbbbbbbbbb");
    setTerminalWrapMode("anywhere");
    setTerminalWrapMode("word");
    send("bbbb");

    expect(written(f)).toEqual(["aaaa bbbbbbbbbbbbb", "bbbb", "\r\naaaa bbbbbbbbbbbbb", "bbbb"]);
  });

  it("still hears the wrap-mode change when another listener is added on the same event with the default key", () => {
    const f = makeWrapTerm(20);
    terminal.attach(f.term, fit);
    const late = jest.fn();
    const off = ListenEvent(TERMINAL_WRAP_CHANGED_EVENT, late);

    send("aaaa bbbbbbbbbbbbb");
    setTerminalWrapMode("anywhere");
    setTerminalWrapMode("word");
    send("bbbb");

    expect(late).toHaveBeenCalledTimes(2);
    expect(written(f)).toEqual(["aaaa bbbbbbbbbbbbb", "bbbb"]);
    off();
  });

  it("stops listening for resizes on detach, and a new terminal starts from column zero", () => {
    const first = makeWrapTerm(18);
    terminal.attach(first.term, fit);
    send("aaaa bbbb cccc ");
    terminal.detach();
    expect(first.dispose).toHaveBeenCalledTimes(1);

    const second = makeWrapTerm(18);
    terminal.attach(second.term, fit);
    send("aaaa bbbb cccc dddd eeee");

    expect(written(second)).toEqual([MOVED]);
  });

  it("copes with a terminal that has no resize subscription and one whose subscription cannot be disposed", () => {
    const plain = makeTerm();
    (plain.term as unknown as { cols: number }).cols = 18;
    terminal.attach(plain.term, fit);
    send("aaaa bbbb cccc dddd eeee");
    expect(written(plain)).toEqual([MOVED]);

    const stubborn = makeWrapTerm(18);
    stubborn.dispose.mockImplementation(() => {
      throw new Error("already disposed");
    });
    terminal.attach(stubborn.term, fit);
    expect(() => terminal.detach()).not.toThrow();
  });

  it("gives the same text whichever feature wrote the pieces", () => {
    const f = makeWrapTerm(18);
    terminal.attach(f.term, fit);

    send("aaaa bbbb cccc ");
    send("ddd", { fromUserScript: true });
    send("d eeee");

    expect(written(f).join("")).toBe(MOVED);
  });

  it("keeps the saved scroll position when a word is moved with auto-scroll off, in one write", () => {
    const f = makeWrapTerm(18);
    terminal.attach(f.term, fit);
    terminal.setAutoScroll(false);
    f.scroller.scrollTop = 120;
    f.write.mockImplementation(() => {
      f.scroller.scrollTop = 0;
    });

    send("aaaa bbbb cccc dddd eeee");

    expect(f.write).toHaveBeenCalledTimes(1);
    expect(f.scroller.scrollTop).toBe(120);
  });
});
