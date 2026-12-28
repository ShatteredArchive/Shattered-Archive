import '@testing-library/jest-dom';
import { act, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { DispatchEvent } from '../../features/event-emitter/event-dispatcher';
import { __resetForTests as resetCharacter, startCharacterStore } from '../../features/character/characterStore';
import {
  __resetForTests as resetPanels,
  addPanel,
  getPanels,
  PANELS_STORAGE_KEY,
  updatePanel,
} from '../../features/gamePanels/panelStore';
import { openWindowCount } from '../../hooks/useWindowLayer';
import PanelHost from './PanelHost';
import { keepGameFocus, returnGameFocus } from './panelFocus';

const KEY = 'dsl-mud::testchar';

const login = () =>
  act(() => {
    DispatchEvent('game:character-login', { name: 'Testchar' });
  });

function show() {
  const onEdit = jest.fn();
  startCharacterStore();
  const view = render(<PanelHost onEdit={onEdit} />);
  return { onEdit, ...view };
}

const panel = (name: string) => screen.getByRole('region', { name });

beforeEach(() => {
  window.localStorage.clear();
  resetCharacter();
  resetPanels();
});

afterEach(() => {
  resetCharacter();
});

describe('PanelHost', () => {
  it('draws nothing until a character is known, then its enabled panels of known types', async () => {
    window.localStorage.setItem(
      PANELS_STORAGE_KEY,
      JSON.stringify({
        characters: {
          [KEY]: [
            { id: 'p-1', type: 'inventory', title: 'Bags' },
            { id: 'p-2', type: 'buffs', enabled: false },
            { id: 'p-3', type: 'timers', title: 'From a newer build' },
            { id: 'p-4', type: 'negative' },
          ],
        },
      }),
    );
    show();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();

    await login();

    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['Bags', 'Negative effects']);
    expect(within(panel('Bags')).getByText('Type inventory in the game to list what you carry.')).toBeInTheDocument();
    expect(screen.queryByText(/not in game/)).not.toBeInTheDocument();
  });

  it('keeps showing the last character, saying so, after it leaves', async () => {
    addPanel(KEY, 'inventory');
    show();
    await login();

    await act(async () => {
      DispatchEvent('game:remote-server:close', {});
    });

    expect(within(panel('Inventory')).getByText('Testchar · not in game')).toBeInTheDocument();
  });

  it('follows a change made while it is open', async () => {
    const added = addPanel(KEY, 'inventory');
    show();
    await login();

    await act(async () => {
      updatePanel(KEY, added.id, { title: 'Renamed' });
    });

    expect(panel('Renamed')).toBeInTheDocument();
  });

  it('edits, disables and removes from the header, asking before removing', async () => {
    const first = addPanel(KEY, 'inventory', 'One');
    const second = addPanel(KEY, 'buffs', 'Two');
    const { onEdit } = show();
    await login();

    fireEvent.click(within(panel('One')).getByRole('button', { name: 'Edit panel' }));
    expect(onEdit).toHaveBeenCalledWith(first.id);

    fireEvent.click(within(panel('One')).getByRole('button', { name: 'Disable panel' }));
    expect(screen.queryByRole('region', { name: 'One' })).not.toBeInTheDocument();
    expect(getPanels(KEY)[0].enabled).toBe(false);

    fireEvent.click(within(panel('Two')).getByRole('button', { name: 'Remove panel' }));
    fireEvent.click(within(panel('Two')).getByRole('button', { name: 'Keep' }));
    expect(getPanels(KEY).map((p) => p.id)).toEqual([first.id, second.id]);

    fireEvent.click(within(panel('Two')).getByRole('button', { name: 'Remove panel' }));
    fireEvent.click(within(panel('Two')).getByRole('button', { name: 'Remove' }));
    expect(getPanels(KEY).map((p) => p.id)).toEqual([first.id]);
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('comes to the front when pressed and is not an Escape target', async () => {
    addPanel(KEY, 'inventory', 'One');
    addPanel(KEY, 'buffs', 'Two');
    show();
    await login();
    const z = (name: string) => Number(panel(name).style.zIndex);
    expect(openWindowCount()).toBe(2);
    expect(z('Two')).toBeGreaterThan(z('One'));

    fireEvent.pointerDown(within(panel('One')).getByText('One'));
    expect(z('One')).toBeGreaterThan(z('Two'));

    const press = createEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent(document.body, press);
    expect(press.defaultPrevented).toBe(false);
    expect(screen.getAllByRole('region')).toHaveLength(2);
  });

  it('leaves the keyboard with the command input when the panel is pressed', async () => {
    addPanel(KEY, 'inventory', 'One');
    show();
    await login();

    const press = createEvent.mouseDown(within(panel('One')).getByRole('button', { name: 'Disable panel' }));
    fireEvent(within(panel('One')).getByRole('button', { name: 'Disable panel' }), press);

    expect(press.defaultPrevented).toBe(true);
  });
});

describe('a panel body', () => {
  it('keeps what is chosen in it on the panel', async () => {
    const added = addPanel(KEY, 'buffs', 'Watch');
    show();
    await login();

    fireEvent.change(screen.getByRole('textbox', { name: 'Effect name' }), { target: { value: 'haste' } });
    fireEvent.click(screen.getByRole('button', { name: 'Watch' }));

    expect(getPanels(KEY).find((p) => p.id === added.id)?.settings).toEqual({ names: ['haste'] });
    expect(within(panel('Watch')).getByRole('listitem', { name: 'haste' })).toHaveTextContent('missing');
  });

  it('gives the keyboard back to the game once a typed name is submitted', async () => {
    const command = document.body.appendChild(document.createElement('input'));
    command.id = 'game-command-input';
    addPanel(KEY, 'buffs', 'Watch');
    show();
    await login();
    const name = screen.getByRole('textbox', { name: 'Effect name' });

    name.focus();
    fireEvent.change(name, { target: { value: 'haste' } });
    expect(name).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Watch' }));
    const back = document.activeElement === command;
    command.remove();

    expect(back).toBe(true);
  });
});

describe('panel focus rules', () => {
  const mouseEvent = (target: Element, offsetX = 0, offsetY = 0) => ({
    target,
    nativeEvent: { offsetX, offsetY },
    preventDefault: jest.fn(),
  });

  const sized = (width: number, height: number) => {
    const element = document.createElement('div');
    Object.defineProperty(element, 'clientWidth', { value: width });
    Object.defineProperty(element, 'clientHeight', { value: height });
    return element;
  };

  it.each(['input', 'select', 'textarea', 'label'])('lets a press on a %s take the focus', (tag) => {
    const event = mouseEvent(document.createElement(tag));
    keepGameFocus(event as never);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('lets a press on a scrollbar keep its default, on either edge', () => {
    for (const event of [mouseEvent(sized(100, 100), 105, 10), mouseEvent(sized(100, 100), 10, 105)]) {
      keepGameFocus(event as never);
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
  });

  it('keeps the focus for a press inside the content', () => {
    const event = mouseEvent(sized(100, 100), 50, 50);
    keepGameFocus(event as never);
    expect(event.preventDefault).toHaveBeenCalled();
  });

  describe('after a choice', () => {
    let command: HTMLInputElement;

    beforeEach(() => {
      command = document.createElement('input');
      command.id = 'game-command-input';
      document.body.appendChild(command);
    });

    afterEach(() => {
      command.remove();
    });

    const choose = (target: Element) => returnGameFocus({ target } as never);
    const input = (type: string, owner: Document = document) => {
      const element = owner.createElement('input');
      element.type = type;
      return element;
    };

    it.each([document.createElement('select'), document.createElement('form'), input('checkbox'), input('radio')])(
      'returns to the command input',
      (target) => {
        choose(target);
        expect(command).toHaveFocus();
      },
    );

    it('stays while text is being typed', () => {
      choose(input('text'));
      expect(command).not.toHaveFocus();
    });

    it('does nothing for a choice made in another window', () => {
      choose(input('checkbox', document.implementation.createHTMLDocument()));
      expect(command).not.toHaveFocus();
    });

    it('does nothing when there is no command input', () => {
      command.remove();
      expect(() => choose(input('checkbox'))).not.toThrow();
    });
  });
});
