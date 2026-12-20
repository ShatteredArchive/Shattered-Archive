/**
 * The page's part of the player's panels: the menu item, the manager and the panels themselves.
 */
import { resetMainContainerHarness } from '../testing/mainContainerHarness';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { DispatchEvent } from '../features/event-emitter/event-dispatcher';
import { __resetForTests as resetCharacter } from '../features/character/characterStore';
import { __resetForTests as resetPanels, addPanel } from '../features/gamePanels/panelStore';
import * as equipmentStore from '../features/equipment/equipment-store';
import { __resetForTests as resetAffects, getAffects } from '../features/affects/affectsStore';
import { __resetForTests as resetCapture } from '../features/inventory/inventoryCapture';
import { __resetForTests as resetAbilityCapture } from '../features/abilities/abilityCapture';
import { __resetForTests as resetAbilities, getAbilities } from '../features/abilities/abilityStore';
import { __resetForTests as resetInventory, getInventory } from '../features/inventory/inventoryStore';
import MainContainer from './MainContainer';

async function renderPage() {
  render(<MainContainer />);
  await screen.findByText('classic-shell');
}

const login = () =>
  act(async () => {
    DispatchEvent('game:character-login', { name: 'Testchar' });
  });

beforeEach(() => {
  resetMainContainerHarness();
  window.localStorage.clear();
  resetCharacter();
  resetPanels();
  resetAffects();
  resetCapture();
  resetInventory();
  resetAbilityCapture();
  resetAbilities();
  jest.spyOn(equipmentStore, 'adoptEquipmentRecord').mockResolvedValue();
});

afterEach(() => {
  resetCharacter();
  jest.restoreAllMocks();
});

describe('MainContainer — panels', () => {
  it('opens the manager from the menu and closes it again', async () => {
    await renderPage();
    expect(screen.queryByRole('dialog', { name: 'Panels' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Panels…'));
    expect(screen.getByRole('dialog', { name: 'Panels' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close panels' }));
    expect(screen.queryByRole('dialog', { name: 'Panels' })).not.toBeInTheDocument();
  });

  it('counts effects from the start, before anything shows them', async () => {
    await renderPage();

    act(() => {
      DispatchEvent('game:affects-trueup', { affects: [{ n: 'sanctuary', d: 5 }] });
    });

    expect(getAffects().map((affect) => affect.n)).toEqual(['sanctuary']);
  });

  it('collects carried items from the start', async () => {
    await renderPage();
    await login();

    act(() => {
      DispatchEvent('shatteredarchive:raw-data', { text: 'You are carrying:\r\n     a test apple\r\n\r\n' });
    });

    expect(getInventory('dsl-mud::testchar')?.items).toHaveLength(1);
  });

  it('collects abilities from the start', async () => {
    await renderPage();
    await login();

    act(() => {
      DispatchEvent('shatteredarchive:raw-data', { text: 'Level  1: test axe 100%\r\n\r\n' });
    });

    expect(getAbilities('dsl-mud::testchar')?.uncosted).toHaveLength(1);
  });

  it('shows the character panels and opens the manager on the one being edited', async () => {
    addPanel('dsl-mud::testchar', 'inventory', 'Bags');
    await renderPage();
    await login();

    const panel = screen.getByRole('region', { name: 'Bags' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Edit panel' }));

    expect(screen.getByRole('dialog', { name: 'Panels' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Bags')).toHaveFocus();
  });
});
