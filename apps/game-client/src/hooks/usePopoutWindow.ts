// apps/game-client/src/hooks/usePopoutWindow.ts
//
// A second browser window that the page draws into (with a portal). It gets the page's stylesheets and root attributes and
// keeps them in step, and it never outlives the page or the component that opened it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { parseGeometry } from './useFloatingPanel';
import type { PanelGeometry } from './useFloatingPanel';

const DEFAULT_SIZE = { width: 320, height: 420 };
/** For a window that went away without saying so. */
const CLOSED_POLL_MS = 500;
const STYLE_SOURCES = 'head style, head link[rel="stylesheet"], body > style';

/** Copies the page's styles and `<html>` attributes into `target` and follows their changes. Returns the stop function. */
export function mirrorDocument(source: Document, target: Document): () => void {
  const copies = new Map<Element, { copy: Element; html: string }>();

  const syncStyles = (): void => {
    const sources = Array.from(source.querySelectorAll(STYLE_SOURCES));
    for (const [node, entry] of copies) {
      if (!sources.includes(node)) {
        entry.copy.remove();
        copies.delete(node);
      }
    }

    sources.forEach((node, index) => {
      let entry = copies.get(node);
      if (!entry || entry.html !== node.outerHTML) {
        entry?.copy.remove();
        const copy = target.importNode(node, true);
        if (node instanceof HTMLLinkElement) copy.setAttribute('href', node.href);
        entry = { copy, html: node.outerHTML };
        copies.set(node, entry);
      }
      // moved only when out of place: re-inserting a stylesheet link makes the browser load it again
      if (target.head.children[index] !== entry.copy) target.head.insertBefore(entry.copy, target.head.children[index] ?? null);
    });
  };

  const syncRoot = (): void => {
    const from = source.documentElement;
    const to = target.documentElement;
    for (const { name } of Array.from(to.attributes)) {
      if (!from.hasAttribute(name)) to.removeAttribute(name);
    }
    for (const { name, value } of Array.from(from.attributes)) to.setAttribute(name, value);
  };

  syncStyles();
  syncRoot();

  const styles = new MutationObserver(syncStyles);
  styles.observe(source.head, { childList: true, subtree: true, characterData: true, attributes: true });
  const root = new MutationObserver(syncRoot);
  root.observe(source.documentElement, { attributes: true });

  return () => {
    styles.disconnect();
    root.disconnect();
  };
}

function savedGeometry(key: string): PanelGeometry | undefined {
  try {
    return parseGeometry(window.localStorage.getItem(key));
  } catch {
    return undefined;
  }
}

function saveGeometry(key: string, win: Window): void {
  const { screenX: x, screenY: y, innerWidth: width, innerHeight: height } = win;
  // a window that is already gone reports nothing
  if (!(width > 0 && height > 0)) return;
  try {
    window.localStorage.setItem(key, JSON.stringify({ x, y, width, height }));
  } catch {
    // blocked storage: the next window opens at the default size
  }
}

function windowFeatures(saved: PanelGeometry | undefined): string {
  const { width, height } = saved ?? DEFAULT_SIZE;
  const place = saved ? `,left=${saved.x},top=${saved.y}` : '';
  return `popup,width=${width},height=${height}${place}`;
}

function nameWindow(win: Window, title: string): void {
  win.document.title = title;
}

export type PopoutWindow = {
  /** The open window, or null while the content belongs in the page. */
  win: Window | null;
  /** The browser refused the last `open`. */
  blocked: boolean;
  /** Call it from the click itself, or the pop-up blocker refuses. */
  open: () => void;
  close: () => void;
};

export function usePopoutWindow(options: { name: string; title: string; geometryKey: string }): PopoutWindow {
  const { name, title, geometryKey } = options;
  const [win, setWin] = useState<Window | null>(null);
  const [blocked, setBlocked] = useState(false);
  const current = useRef<{ win: Window; release: () => void } | null>(null);

  const close = useCallback(() => {
    const open = current.current;
    if (!open) return;
    current.current = null;
    open.release();
    saveGeometry(geometryKey, open.win);
    open.win.close();
    setWin(null);
  }, [geometryKey]);

  const open = useCallback(() => {
    close();
    const opened = window.open('', name, windowFeatures(savedGeometry(geometryKey)));
    setBlocked(!opened);
    if (!opened) return;

    // A blank window is in quirks mode, where the page's styles do not apply the same way: writing the document puts it in
    // standards mode. It also empties a window of this name left by an earlier page. (It takes the page's address too, so
    // a reload there would start a second game client: the pagehide listener below closes the window first.)
    opened.document.open();
    opened.document.write('<!DOCTYPE html><html><head></head><body></body></html>');
    opened.document.close();
    const stopMirror = mirrorDocument(document, opened.document);
    opened.addEventListener('pagehide', close);
    window.addEventListener('pagehide', close);
    const poll = window.setInterval(() => {
      if (opened.closed) close();
    }, CLOSED_POLL_MS);

    current.current = {
      win: opened,
      release: () => {
        stopMirror();
        opened.removeEventListener('pagehide', close);
        window.removeEventListener('pagehide', close);
        window.clearInterval(poll);
      },
    };
    setWin(opened);
  }, [close, geometryKey, name]);

  useEffect(() => close, [close]);

  useEffect(() => {
    if (win) nameWindow(win, title);
  }, [win, title]);

  return { win, blocked, open, close };
}
