import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import * as catalog from '../../features/autoleveling/autoleveling-classes';
import { __resetForTests, saveAbilities } from '../../features/abilities/abilityStore';
import AbilityPanel from './AbilityPanel';

const KEY = 'dsl-mud::testchar';
const saved = jest.fn();

const Harness: React.FC<{ initial?: Record<string, unknown> }> = ({ initial = {} }) => {
  const [settings, setSettings] = React.useState(initial);
  return (
    <AbilityPanel
      characterKey={KEY}
      settings={settings}
      onSettings={(patch) => {
        saved(patch);
        setSettings((previous) => ({ ...previous, ...patch }));
      }}
    />
  );
};

async function show(initial?: Record<string, unknown>) {
  const view = render(<Harness initial={initial} />);
  await act(async () => {});
  return view;
}

const ability = (name: string, cost: number | null = null, percent: number | null = 75) => ({ name, level: 1, cost, percent });
const spells = () => act(() => saveAbilities(KEY, { costed: true, abilities: [ability('test fire', 5), ability('test far', null, null)] }));
const skills = () => act(() => saveAbilities(KEY, { costed: false, abilities: [ability('test axe')] }));
const headings = () => screen.queryAllByRole('heading').map((h) => h.textContent);
const layout = () => fireEvent.click(screen.getByRole('button', { name: 'Layout' }));
const boxIn = (group: string, name: string) => within(screen.getByRole('group', { name: group })).getByRole('checkbox', { name });

beforeEach(() => {
  window.localStorage.clear();
  __resetForTests();
  saved.mockClear();
  jest.spyOn(catalog, 'getClassCatalog').mockResolvedValue([]);
});

afterEach(() => jest.restoreAllMocks());

describe('AbilityPanel', () => {
  it('says what to type before anything is listed', async () => {
    await show();

    expect(screen.getByText('Type spells and skills in the game to list your abilities.')).toBeInTheDocument();
    expect(headings()).toEqual([]);
  });

  it('lists spells with their cost and skills without, marking what is not learned', async () => {
    await show();
    spells();
    skills();

    expect(headings()).toEqual(['Spells', 'Skills']);
    expect(screen.getByRole('listitem', { name: 'test fire' })).toHaveTextContent('5 mana');
    expect(screen.getByRole('listitem', { name: 'test axe' })).not.toHaveTextContent('mana');
    expect(screen.getByRole('listitem', { name: 'test far' })).toHaveTextContent('not learned');
    expect(screen.getByRole('listitem', { name: 'test fire' })).not.toHaveTextContent('not learned');
  });

  it('hides a group and its costs, and brings them back', async () => {
    await show();
    spells();
    skills();
    layout();

    fireEvent.click(boxIn('Skills', 'Show'));
    fireEvent.click(boxIn('Spells', 'Cost'));

    expect(headings()).toEqual(['Spells']);
    expect(screen.getByRole('listitem', { name: 'test fire' })).not.toHaveTextContent('mana');
    fireEvent.click(boxIn('Skills', 'Show'));
    fireEvent.click(boxIn('Spells', 'Cost'));
    expect(headings()).toEqual(['Spells', 'Skills']);
    expect(saved).toHaveBeenLastCalledWith({ namesOnly: [] });
  });

  it('moves groups, keeping the places chosen for the other grouping', async () => {
    await show({ order: ['group:Attack'] });
    spells();
    skills();
    layout();
    expect(screen.getByRole('button', { name: 'Move Spells up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Skills down' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Move Skills up' }));

    expect(headings()).toEqual(['Skills', 'Spells']);
    expect(saved).toHaveBeenLastCalledWith({ order: ['group:Attack', 'type:Skills', 'type:Spells'] });
    fireEvent.click(screen.getByRole('button', { name: 'Move Skills down' }));
    expect(headings()).toEqual(['Spells', 'Skills']);
  });

  it('groups by the catalog\'s groups once it has loaded', async () => {
    jest.mocked(catalog.getClassCatalog).mockResolvedValue([
      { name: 'Tester', isReclass: false, abilities: [{ name: 'test fire', type: 'spell', level: 1, groups: ['Attack'] }] },
    ] as never);
    await show();
    spells();

    fireEvent.change(screen.getByRole('combobox', { name: 'Group abilities by' }), { target: { value: 'group' } });

    expect(headings()).toEqual(['Attack', 'Other']);
    expect(saved).toHaveBeenLastCalledWith({ groupBy: 'group' });
  });

  it('holds a place for a chosen class resource', async () => {
    await show();
    layout();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Threads' }));
    layout();

    expect(screen.getByText('Threads')).toBeInTheDocument();
    expect(screen.getByText('not available yet')).toBeInTheDocument();
    layout();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Threads' }));
    expect(screen.queryByText('not available yet')).not.toBeInTheDocument();
  });

  it('still lists abilities when the catalog cannot be had, and reads damaged settings as the defaults', async () => {
    jest.mocked(catalog.getClassCatalog).mockRejectedValue(new Error('offline'));
    await show({ hidden: 'no', order: 5, namesOnly: [null], resources: {}, groupBy: 'colour' });
    spells();

    expect(headings()).toEqual(['Spells']);
    expect(screen.getByRole('listitem', { name: 'test fire' })).toHaveTextContent('5 mana');
  });

  it('ignores a catalog that arrives after the panel is gone', async () => {
    let arrive: (classes: never) => void = () => {};
    jest.mocked(catalog.getClassCatalog).mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    const error = jest.spyOn(console, 'error');
    const view = await show();
    view.unmount();

    await act(async () => arrive([] as never));

    expect(error).not.toHaveBeenCalled();
  });
});
