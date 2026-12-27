// apps/game-client/src/features/terminal/shatteredArchiveTerminal.ts
import type { Terminal as XTerm } from '@xterm/xterm';
import type { FitAddon } from '@xterm/addon-fit';
import { ListenEvent } from '../event-emitter/event-dispatcher';
import { StripAnsi } from '@shatteredarchive/utils-client';
import { shouldOmitLine } from '../userScripts/triggerOmitStore';
import { getTerminalWidth, TERMINAL_WIDTH_CHANGED_EVENT } from './terminalWidth';
import { TERMINAL_FONT_CHANGED_EVENT, type TerminalFont } from './terminalFont';
import { WordWrapper } from './terminalWordWrap';
import { getTerminalWrapMode, TERMINAL_WRAP_CHANGED_EVENT } from './terminalWrapMode';

// The width xterm and FitAddon reserve for the vertical scrollbar when none is configured.
const SCROLLBAR_PX = 14;

export type WriteTerminalPayload = {
  rawText: string; // required for writes
  fromUserScript?: boolean;
  receivedTimestamp?: string;
};

export class ShatteredArchiveTerminal {
  private static _instance: ShatteredArchiveTerminal | null = null;
  private static _windowEventsRegistered = false;

  public static get Instance(): ShatteredArchiveTerminal {
    if (!ShatteredArchiveTerminal._instance) {
      ShatteredArchiveTerminal._instance = new ShatteredArchiveTerminal();
    }
    return ShatteredArchiveTerminal._instance;
  }

  private term: XTerm | null = null;
  private fit: FitAddon | null = null;
  private autoScroll = true;
  // Word wrapping happens here, before xterm.write: xterm itself only breaks at the last column. It counts the cursor column from the text, so
  // anything that moves the real cursor or the width (resize, width change, wrap-mode change) must invalidate it.
  private wrapper = new WordWrapper();
  private offResize: { dispose(): void } | null = null;
  // The xterm scroll container, looked up once and reused: with auto-scroll off every
  // received line used to run a DOM querySelector just to read its scrollTop.
  private scrollableEl: HTMLDivElement | null = null;

  private constructor() {
    this.attachWindowEvents();
  }

  public attach(term: XTerm, fitAddon: FitAddon): void {
    this.term = term;
    this.fit = fitAddon;
    this.wrapper = new WordWrapper();
    this.disposeResize();
    try {
      this.offResize = term.onResize(() => this.wrapper.invalidate());
    } catch {
      this.offResize = null; // a terminal without resize events
    }

    // Fit immediately, then re-fit once fonts are ready.
    this.Fit();
    this.refreshAll();
    this.fitAfterFontsReady();
  }

  public detach(): void {
    this.disposeResize();
    this.wrapper = new WordWrapper();
    this.term = null;
    this.fit = null;
    this.autoScroll = true;
    this.scrollableEl = null;
  }

  private disposeResize(): void {
    try {
      this.offResize?.dispose();
    } catch {
      // already disposed
    }
    this.offResize = null;
  }

  /** The terminal's scroll container, cached while it is still inside `root`. */
  private scrollableFor(root: HTMLElement): HTMLDivElement | null {
    if (this.scrollableEl && root.contains(this.scrollableEl)) return this.scrollableEl;
    this.scrollableEl = root.querySelector('.xterm-scrollable-element') as HTMLDivElement | null;
    return this.scrollableEl;
  }

  public setAutoScroll(enabled: boolean): void {
    this.autoScroll = !!enabled;
  }

  public Fit(): void {
    const f = this.fit;
    const t = this.term;
    if (!f || !t) return;

    try {
      const width = getTerminalWidth();
      if (width !== 'full') {
        this.fitFixedCols(t, width);
        return;
      }

      this.releaseFixedCols(t);
      // FitAddon already leaves room for the scrollbar: taking columns off again here would waste two.
      f.fit();
    } catch {
      // ignore
    }
  }

  /** Exactly `cols` columns whatever the pane's width; a pane narrower than that scrolls sideways. */
  private fitFixedCols(t: XTerm, cols: number): void {
    const el = t.element;
    const pane = el?.parentElement;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cell = (t as any)._core?._renderService?.dimensions?.css?.cell;
    if (!el || !pane || !cell?.width || !cell?.height) return;

    // Width first: the horizontal scrollbar it may bring takes height away from the rows.
    el.style.minWidth = `${Math.ceil(cols * cell.width) + SCROLLBAR_PX}px`;
    pane.style.overflowX = 'auto';

    const rows = Math.max(1, Math.floor(pane.clientHeight / cell.height));
    if (t.cols !== cols || t.rows !== rows) t.resize(cols, rows);
  }

  private releaseFixedCols(t: XTerm): void {
    const el = t.element;
    if (!el?.style.minWidth) return;

    el.style.minWidth = '';
    const pane = el.parentElement;
    if (pane) {
      pane.style.overflowX = '';
      pane.scrollLeft = 0;
    }
  }

  private refreshAll(): void {
    const t = this.term;
    if (!t) return;

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const anyTerm = t as any;
      if (typeof anyTerm.refresh === 'function' && Number.isFinite(anyTerm.rows) && anyTerm.rows > 0) {
        anyTerm.refresh(0, Math.max(0, anyTerm.rows - 1));
      }
    } catch {
      // ignore
    }
  }

  private fitAfterFontsReady(): void {
    // On hard refresh, xterm may measure before preferred fonts load.
    // Waiting for document.fonts.ready, then fit+refresh, fixes “HMR ok / refresh bad”.
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const fonts = (document as any).fonts;
      if (!fonts?.ready) return;

      void fonts.ready
        .then(() => {
          this.Fit();
          this.refreshAll();

          // One extra delayed fit helps with late font swaps/layout settle.
          window.setTimeout(() => {
            this.Fit();
            this.refreshAll();
          }, 50);

          window.setTimeout(() => {
            this.Fit();
            this.refreshAll();
          }, 250);
        })
        .catch(() => {
          // ignore
        });
    } catch {
      // ignore
    }
  }

  private attachWindowEvents(): void {
    if (ShatteredArchiveTerminal._windowEventsRegistered) return;

    ListenEvent<WriteTerminalPayload>('shatteredarchive:write-terminal', (payload) => {
      const t = this.term;
      if (!t) return;

      const raw = payload.rawText;
      if (!raw) return;

      if (!payload.fromUserScript && shouldOmitLine('shatteredarchive:raw-data', payload.rawText)) {
        return;
      }

      // Save scroll position if autoScroll is false
      let prevScrollTop: number | null = null;
      let scrollable: HTMLDivElement | null = null;
      if (!this.autoScroll && t.element) {
        scrollable = this.scrollableFor(t.element);
        if (scrollable) {
          prevScrollTop = scrollable.scrollTop;
        }
      }

      t.write(getTerminalWrapMode() === 'word' ? this.wrapper.write(raw, t.cols) : raw);

      if (this.autoScroll) {
        try {
          t.scrollToBottom();
        } catch {
          // ignore
        }
      } else if (scrollable && prevScrollTop !== null) {
        scrollable.scrollTop = prevScrollTop;
      }
    });

    ListenEvent<WriteTerminalPayload>('shatteredarchive:write-console', (payload) => {
      const t = this.term;
      if (!t) return;

      const raw = payload.rawText;
      if (!raw) return;

      const cleanText = StripAnsi(raw);

      console.log('shatteredarchive:write-console', {
        cleanText,
      });
    });

    ListenEvent(TERMINAL_WRAP_CHANGED_EVENT, () => this.wrapper.invalidate(), { key: 'ShatteredArchiveTerminal::wrap-changed' });

    ListenEvent(TERMINAL_WIDTH_CHANGED_EVENT, () => {
      this.wrapper.invalidate();
      this.Fit();
      this.refreshAll();
    });

    ListenEvent<{ font: TerminalFont }>(TERMINAL_FONT_CHANGED_EVENT, ({ font }) => {
      const t = this.term;
      if (!t) return;

      // A new cell size, so the columns and rows that fit change with it.
      t.options.fontSize = font.fontSize;
      t.options.lineHeight = font.lineHeight;
      this.Fit();
      this.refreshAll();
    });

    ShatteredArchiveTerminal._windowEventsRegistered = true;
  }
}
