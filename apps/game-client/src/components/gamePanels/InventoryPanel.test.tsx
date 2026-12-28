import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import * as equipment from '../../features/equipment/equipment-store';
import { buildEqSnapshot } from '../../features/equipment/eq-parse';
import { __resetForTests, applyItemEvent, saveListing } from '../../features/inventory/inventoryStore';
import InventoryPanel from './InventoryPanel';

const saved = jest.fn();
let n = 0;
let key = '';

const Harness: React.FC<{ hidden?: unknown }> = ({ hidden = [] }) => {
  const [settings, setSettings] = React.useState<Record<string, unknown>>({ hidden });
  return (
    <InventoryPanel
      characterKey={key}
      settings={settings}
      onSettings={(patch) => {
        saved(patch);
        setSettings((previous) => ({ ...previous, ...patch }));
      }}
    />
  );
};

const item = (name: string, quantity = 1) => ({ name, quantity, flags: [] });
const listed = (...items: ReturnType<typeof item>[]) => act(() => saveListing(key, items));
const eq = (...lines: string[]) => act(async () => equipment.setEqSnapshot(key, buildEqSnapshot(lines)));
const names = (list: 'Carried' | 'On person') =>
  within(screen.getByRole('list', { name: list }))
    .queryAllByRole('listitem')
    .map((row) => row.getAttribute('aria-label'));

beforeEach(() => {
  window.localStorage.clear();
  __resetForTests();
  saved.mockClear();
  key = `dsl-mud::panel${(n += 1)}`;
  jest.spyOn(console, 'debug').mockImplementation(() => {});
  jest.spyOn(equipment, 'hydrateEquipment').mockResolvedValue();
});

afterEach(() => jest.restoreAllMocks());

describe('InventoryPanel', () => {
  it('says what to type while nothing is known, and loads the saved equipment', () => {
    render(<Harness />);

    expect(screen.getByText('Type inventory in the game to list what you carry.')).toBeInTheDocument();
    expect(screen.getByText('Type eq in the game to list what you wear.')).toBeInTheDocument();
    expect(equipment.hydrateEquipment).toHaveBeenCalledWith(key);
  });

  it('lists what is carried, with quantities, and an empty pack', () => {
    render(<Harness />);
    listed(item('a test apple', 3), item('a test ring'));

    expect(names('Carried')).toEqual(['a test apple', 'a test ring']);
    expect(screen.getByRole('listitem', { name: 'a test apple' })).toHaveTextContent('×3');

    listed();
    expect(screen.getByText('Nothing carried.')).toBeInTheDocument();
  });

  it('shows both of a pair, where each is, and leaves out empty places', async () => {
    render(<Harness />);

    await eq(
      '<worn on finger> (Glowing) a test ring',
      '<worn on finger> a test ring',
      '<worn around neck> a test charm',
      '<used as light> a test lantern',
      '<wielded> a test blade',
      '<held> ',
    );

    expect(names('On person')).toEqual(['a test ring', 'a test ring', 'a test charm', 'a test lantern', 'a test blade']);
    const text = screen.getByRole('list', { name: 'On person' }).textContent;
    expect(text).toContain('finger');
    expect(text).toContain('neck');
    expect(text).toContain('light');
    expect(text).toContain('wielded');
  });

  it('marks what a message changed, and a list that may be out of date', async () => {
    render(<Harness />);
    await eq('<worn on head> a test cap');
    listed(item('a test apple'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    await act(async () => equipment.patchEqSnapshot(key, { held: 'a test stone' }));
    act(() => applyItemEvent(key, { kind: 'death' }));

    expect(screen.getByRole('listitem', { name: 'a test stone' })).toHaveTextContent('new');
    expect(screen.getByRole('listitem', { name: 'a test cap' })).not.toHaveTextContent('new');
    expect(screen.getByRole('status')).toHaveTextContent('May be out of date.');
  });

  it('hides an item by name, keeps it hidden through a new listing, and shows it again', () => {
    render(<Harness />);
    listed(item('A Test Apple'), item('a test ring'));

    fireEvent.click(screen.getByRole('button', { name: 'Hide A Test Apple' }));
    listed(item('A Test Apple', 2), item('a test ring'));

    expect(saved).toHaveBeenCalledWith({ hidden: ['a test apple'] });
    expect(names('Carried')).toEqual(['a test ring']);

    fireEvent.click(screen.getByRole('button', { name: 'Hidden (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show a test apple' }));

    expect(names('Carried')).toEqual(['A Test Apple', 'a test ring']);
    expect(screen.queryByRole('button', { name: /^Hidden/ })).not.toBeInTheDocument();
  });

  it('reads damaged settings as nothing hidden', () => {
    render(<Harness hidden="no" />);
    listed(item('a test apple'));

    expect(names('Carried')).toEqual(['a test apple']);
  });
});
