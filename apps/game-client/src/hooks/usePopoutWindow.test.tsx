/**
 * A detached panel, with a second document standing in for the second browser window.
 */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { DispatchEvent } from '../features/event-emitter/event-dispatcher';
import { __resetForTests as resetCharacter, startCharacterStore } from '../features/character/characterStore';
import {
  __resetForTests as resetPanels,
  addPanel,
  getPanels,
  panelPopoutKey,
  removePanel,
  updatePanel,
} from '../features/gamePanels/panelStore';
import PanelHost from '../components/gamePanels/PanelHost';
import { mirrorDocument } from './usePopoutWindow';

const KEY = 'dsl-mud::testchar';

/** A second document. It gets the test's window as its own, which the queries need. */
function secondDocument(): Document {
  const other = document.implementation.createHTMLDocument('');
  Object.defineProperty(other, 'defaultView', { value: window });
  // jsdom cannot rewrite a document: writing a new, empty page is emptying it
  return Object.assign(other, {
    open: () => {
      other.head.replaceChildren();
      other.body.replaceChildren();
      return other;
    },
    write: jest.fn(),
    close: () => {},
  });
}

class FakeWindow extends EventTarget {
  document = secondDocument();
  closed = false;
  screenX = 100;
  screenY = 50;
  innerWidth = 320;
  innerHeight = 400;
  close = jest.fn(() => {
    this.closed = true;
    this.innerWidth = 0;
  });
}

let popup: FakeWindow;
let openSpy: jest.SpyInstance;
let onEdit: jest.Mock;
let view: ReturnType<typeof render>;

const inPopup = () => within(popup.document.body);
const flush = () => act(async () => {});

async function show() {
  onEdit = jest.fn();
  startCharacterStore();
  view = render(<PanelHost onEdit={onEdit} />);
  await act(async () => {
    DispatchEvent('game:character-login', { name: 'Testchar' });
  });
}

const detach = () => fireEvent.click(screen.getByRole('button', { name: 'Detach panel' }));

beforeEach(() => {
  window.localStorage.clear();
  resetCharacter();
  resetPanels();
  popup = new FakeWindow();
  openSpy = jest.spyOn(window, 'open').mockImplementation(() => popup as unknown as Window);
});

afterEach(() => {
  view?.unmount();
  resetCharacter();
  document.head.replaceChildren();
  document.documentElement.removeAttribute('data-hud-theme');
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('a detached panel', () => {
  it('leaves the page for its own window, titled after the panel, and its buttons work there', async () => {
    const added = addPanel(KEY, 'inventory', 'Bags');
    await show();

    detach();

    expect(openSpy).toHaveBeenCalledWith('', `sa-panel-${added.id}`, 'popup,width=320,height=420');
    expect(screen.queryByRole('region', { name: 'Bags' })).not.toBeInTheDocument();
    expect(popup.document.title).toBe('Bags');
    expect(inPopup().getByText('Type inventory in the game to list what you carry.')).toBeTruthy();

    const focus = jest.spyOn(window, 'focus').mockImplementation(() => {});
    fireEvent.click(inPopup().getByRole('button', { name: 'Edit panel' }));
    expect(focus).toHaveBeenCalled();
    expect(onEdit).toHaveBeenCalledWith(added.id);

    await act(async () => {
      updatePanel(KEY, added.id, { title: 'Pockets' });
    });
    expect(popup.document.title).toBe('Pockets');
  });

  it('comes back by its Return button, and opens next time where it was', async () => {
    const added = addPanel(KEY, 'inventory', 'Bags');
    await show();
    detach();

    fireEvent.click(inPopup().getByRole('button', { name: 'Return panel to the page' }));

    expect(popup.close).toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'Bags' })).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(panelPopoutKey(added.id)) as string)).toEqual({
      x: 100,
      y: 50,
      width: 320,
      height: 400,
    });

    popup = new FakeWindow();
    detach();
    expect(openSpy).toHaveBeenLastCalledWith('', `sa-panel-${added.id}`, 'popup,width=320,height=400,left=100,top=50');
  });

  it('returns when its window is closed by the browser', async () => {
    addPanel(KEY, 'inventory', 'Bags');
    await show();
    detach();

    act(() => {
      popup.dispatchEvent(new Event('pagehide'));
    });

    expect(screen.getByRole('region', { name: 'Bags' })).toBeInTheDocument();
  });

  it('returns when its window vanishes without saying so', async () => {
    jest.useFakeTimers();
    const added = addPanel(KEY, 'inventory', 'Bags');
    await show();
    detach();
    act(() => {
      jest.advanceTimersByTime(600);
    });
    expect(screen.queryByRole('region', { name: 'Bags' })).not.toBeInTheDocument();

    popup.close();
    act(() => {
      jest.advanceTimersByTime(600);
    });

    expect(screen.getByRole('region', { name: 'Bags' })).toBeInTheDocument();
    // a gone window reports no size: nothing is remembered from it
    expect(window.localStorage.getItem(panelPopoutKey(added.id))).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('closes its window when the game page is left', async () => {
    addPanel(KEY, 'inventory', 'Bags');
    await show();
    detach();

    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });

    expect(popup.close).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['removed', (id: string) => removePanel(KEY, id)],
    ['switched off', (id: string) => updatePanel(KEY, id, { enabled: false })],
  ])('closes its window when the panel is %s', async (_, change) => {
    const added = addPanel(KEY, 'inventory', 'Bags');
    await show();
    detach();

    await act(async () => {
      change(added.id);
    });

    expect(popup.close).toHaveBeenCalled();
    expect(popup.document.body).toBeEmptyDOMElement();
  });

  it('closes its window when another character logs in', async () => {
    addPanel(KEY, 'inventory', 'Bags');
    await show();
    detach();

    await act(async () => {
      DispatchEvent('game:character-login', { name: 'Otherchar' });
    });

    expect(popup.close).toHaveBeenCalled();
  });

  it('can be disabled and removed from its own window', async () => {
    addPanel(KEY, 'inventory', 'Bags');
    await show();
    detach();

    fireEvent.click(inPopup().getByRole('button', { name: 'Remove panel' }));
    fireEvent.click(inPopup().getByRole('button', { name: 'Keep' }));
    fireEvent.click(inPopup().getByRole('button', { name: 'Disable panel' }));
    expect(getPanels(KEY)[0].enabled).toBe(false);

    await act(async () => {
      updatePanel(KEY, getPanels(KEY)[0].id, { enabled: true });
    });
    popup = new FakeWindow();
    detach();
    fireEvent.click(inPopup().getByRole('button', { name: 'Remove panel' }));
    fireEvent.click(inPopup().getByRole('button', { name: 'Remove' }));
    expect(getPanels(KEY)).toEqual([]);
  });

  it('stays in the page and says why when the browser blocks the window, and can try again', async () => {
    addPanel(KEY, 'inventory', 'Bags');
    openSpy.mockReturnValueOnce(null);
    await show();

    detach();

    expect(screen.getByRole('region', { name: 'Bags' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Your browser blocked the new window.');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('region', { name: 'Bags' })).not.toBeInTheDocument();
  });

  it('opens at the default size when storage is blocked, and still closes', async () => {
    addPanel(KEY, 'inventory', 'Bags');
    await show();
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    detach();
    fireEvent.click(inPopup().getByRole('button', { name: 'Return panel to the page' }));

    expect(openSpy).toHaveBeenLastCalledWith('', expect.any(String), 'popup,width=320,height=420');
    expect(popup.close).toHaveBeenCalled();
  });

  it('writes a fresh standards-mode page, emptying a window of the same name left by an earlier page', async () => {
    addPanel(KEY, 'inventory', 'Bags');
    popup.document.body.innerHTML = '<p>left over</p>';
    await show();

    detach();

    expect(popup.document.write).toHaveBeenCalledWith(expect.stringMatching(/^<!DOCTYPE html>/));
    expect(inPopup().queryByText('left over')).toBeNull();
  });
});

describe('mirrorDocument', () => {
  const styleTexts = (target: Document) =>
    Array.from(target.head.querySelectorAll('style, link'), (node) => node.textContent);
  const addStyle = (text: string) => {
    const style = document.createElement('style');
    style.textContent = text;
    document.head.appendChild(style);
    return style;
  };

  it('copies styles and stylesheet links, and follows additions, edits, moves and removals', async () => {
    const first = addStyle('.a{}');
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/assets/app.css';
    document.head.appendChild(link);
    const target = document.implementation.createHTMLDocument('');
    target.head.replaceChildren(); // as a new window is

    const stop = mirrorDocument(document, target);
    expect(styleTexts(target)).toEqual(['.a{}', '']);
    expect(target.querySelector('link')?.getAttribute('href')).toBe('http://localhost/assets/app.css');
    const copiedLink = target.querySelector('link');

    const late = addStyle('.late{}'); // a lazy chunk's styles
    await flush();
    expect(styleTexts(target)).toEqual(['.a{}', '', '.late{}']);

    first.textContent = '.a{color:red}';
    await flush();
    expect(styleTexts(target)).toEqual(['.a{color:red}', '', '.late{}']);
    // an unchanged link is not re-inserted
    expect(target.querySelector('link')).toBe(copiedLink);

    document.head.appendChild(first); // moved last, as the user's own CSS is
    late.remove();
    await flush();
    expect(styleTexts(target)).toEqual(['', '.a{color:red}']);

    stop();
    addStyle('.after{}');
    await flush();
    expect(styleTexts(target)).toEqual(['', '.a{color:red}']);
  });

  it('copies the attributes of the html element and follows a theme switch', async () => {
    document.documentElement.setAttribute('data-hud-theme', 'one');
    const target = document.implementation.createHTMLDocument('');
    target.documentElement.setAttribute('data-stale', 'x');

    const stop = mirrorDocument(document, target);
    expect(target.documentElement.getAttribute('data-hud-theme')).toBe('one');
    expect(target.documentElement.hasAttribute('data-stale')).toBe(false);

    document.documentElement.setAttribute('data-hud-theme', 'two');
    await flush();
    expect(target.documentElement.getAttribute('data-hud-theme')).toBe('two');

    document.documentElement.removeAttribute('data-hud-theme');
    await flush();
    expect(target.documentElement.hasAttribute('data-hud-theme')).toBe(false);
    stop();
  });
});
