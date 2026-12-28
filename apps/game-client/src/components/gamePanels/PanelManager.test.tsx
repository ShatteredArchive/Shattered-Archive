import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { DispatchEvent } from '../../features/event-emitter/event-dispatcher';
import { __resetForTests as resetCharacter, startCharacterStore } from '../../features/character/characterStore';
import { __resetForTests as resetPanels, addPanel, getPanels } from '../../features/gamePanels/panelStore';
import PanelManager from './PanelManager';

const KEY = 'dsl-mud::testchar';

const login = () =>
  act(() => {
    DispatchEvent('game:character-login', { name: 'Testchar' });
  });

function open(focusId?: string) {
  const onClose = jest.fn();
  startCharacterStore();
  const view = render(<PanelManager focusId={focusId} onClose={onClose} />);
  return { onClose, ...view };
}

const rows = () => screen.queryAllByRole('listitem');

beforeEach(() => {
  window.localStorage.clear();
  resetCharacter();
  resetPanels();
});

afterEach(() => {
  resetCharacter();
});

describe('PanelManager', () => {
  it('explains that panels need a character, and offers none until one is known', async () => {
    open();

    expect(screen.getByText(/appear once the game says who you are/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ New panel' })).not.toBeInTheDocument();

    await login();

    expect(screen.getByRole('button', { name: '+ New panel' })).toBeInTheDocument();
    expect(screen.getByText('Panels for Testchar')).toBeInTheDocument();
    expect(screen.getByText('No panels yet.')).toBeInTheDocument();
  });

  it('adds a panel of the chosen type and title', async () => {
    open();
    await login();

    fireEvent.change(screen.getByRole('combobox', { name: 'Panel type' }), { target: { value: 'buffs' } });
    expect(screen.getByText('The buffs you choose to watch, and which of them are missing.')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'New panel title' }), { target: { value: '  Wards  ' } });
    fireEvent.click(screen.getByRole('button', { name: '+ New panel' }));

    expect(getPanels(KEY)).toEqual([expect.objectContaining({ type: 'buffs', title: 'Wards', enabled: true })]);
    expect(screen.getByRole('textbox', { name: 'New panel title' })).toHaveValue('');
    expect(rows()).toHaveLength(1);
  });

  it('renames a panel letter by letter without losing the row', async () => {
    await act(async () => {
      addPanel(KEY, 'inventory');
      addPanel(KEY, 'negative');
    });
    open();
    await login();
    const input = within(rows()[0]).getByRole('textbox', { name: 'Panel title' });
    input.focus();

    fireEvent.change(input, { target: { value: 'B' } });
    fireEvent.change(input, { target: { value: 'Ba' } });
    fireEvent.change(input, { target: { value: 'Bag' } });

    expect(input).toBeInTheDocument();
    expect(input).toHaveFocus();
    expect(getPanels(KEY)[0].title).toBe('Bag');
    expect(rows()[0]).toHaveAccessibleName('Bag');
    expect(rows()[1]).toHaveAccessibleName('Negative effects');
  });

  it('puts the cursor in the title of the panel it was opened for', async () => {
    addPanel(KEY, 'inventory');
    const second = addPanel(KEY, 'negative', 'Bad things');
    startCharacterStore();
    DispatchEvent('game:character-login', { name: 'Testchar' });
    open(second.id);

    expect(screen.getByDisplayValue('Bad things')).toHaveFocus();
  });

  it('switches a panel off and on', async () => {
    addPanel(KEY, 'inventory');
    open();
    await login();
    const box = screen.getByRole('checkbox', { name: 'Show this panel' });
    expect(box).toBeChecked();

    fireEvent.click(box);
    expect(box).not.toBeChecked();
    expect(getPanels(KEY)[0].enabled).toBe(false);

    fireEvent.click(box);
    expect(getPanels(KEY)[0].enabled).toBe(true);
  });

  it('removes a panel only after the question is answered yes', async () => {
    addPanel(KEY, 'inventory');
    open();
    await login();

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Remove?');
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(getPanels(KEY)).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(getPanels(KEY)).toEqual([]);
    expect(rows()).toHaveLength(0);
  });

  it('says the character has left, and still manages its panels', async () => {
    open();
    await login();
    await act(async () => {
      DispatchEvent('game:remote-server:close', {});
    });

    expect(screen.getByText('Panels for Testchar (not in game)')).toBeInTheDocument();
  });

  it('closes by its button, the backdrop and Escape, not by a press inside', async () => {
    const { onClose, container } = open();

    fireEvent.mouseDown(screen.getByRole('dialog', { name: 'Panels' }));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Close panels' }));
    fireEvent.mouseDown(container.firstChild as Element);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
