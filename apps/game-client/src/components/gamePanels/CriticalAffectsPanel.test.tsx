import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { DispatchEvent } from '../../features/event-emitter/event-dispatcher';
import { __resetForTests } from '../../features/affects/affectsStore';
import CriticalAffectsPanel from './CriticalAffectsPanel';

const saved = jest.fn();

const Harness: React.FC<{ initial: unknown }> = ({ initial }) => {
  const [settings, setSettings] = React.useState<Record<string, unknown>>({ names: initial });
  return (
    <CriticalAffectsPanel
      characterKey="dsl-mud::testchar"
      settings={settings}
      onSettings={(patch) => {
        saved(patch);
        setSettings((previous) => ({ ...previous, ...patch }));
      }}
    />
  );
};

const show = (names: unknown = []) => render(<Harness initial={names} />);
const trueUp = (...affects: unknown[]) =>
  act(() => {
    DispatchEvent('game:affects-trueup', { affects });
  });
const row = (name: string) => screen.getByRole('listitem', { name });
const type = (value: string) => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Effect name' }), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Watch' }));
};
const select = () => screen.queryByRole('combobox', { name: 'Watch an active effect' });

beforeEach(() => {
  __resetForTests();
  saved.mockClear();
});

describe('CriticalAffectsPanel', () => {
  it('says how long each watched buff lasts, or that it is missing', () => {
    show(['Sanctuary', 'haste', 'armor', 'shield', 'sneak']);
    trueUp(
      { n: 'sanctuary', d: 12 },
      { n: 'armor', d: 1 },
      { n: 'shield', d: 0 },
      { n: 'sneak', d: -1, m: 1 },
      { n: 'sneak', d: 5, m: 2 },
    );

    expect(row('Sanctuary')).toHaveTextContent('12 ticks');
    expect(row('haste')).toHaveTextContent('missing');
    expect(row('armor')).toHaveTextContent('1 tick');
    expect(row('shield')).toHaveTextContent('last tick');
    expect(row('sneak')).toHaveTextContent('permanent');
  });

  it('takes the longest of an effect with several modifiers', () => {
    show(['bless']);
    trueUp({ n: 'bless', d: 3, m: 1 }, { n: 'bless', d: 8, m: 2 });

    expect(row('bless')).toHaveTextContent('8 ticks');
  });

  it('adds a typed name once, whatever its case, and not a blank one', () => {
    show();

    type('  Haste ');
    type('haste');
    type('   ');

    expect(saved.mock.calls).toEqual([[{ names: ['Haste'] }]]);
    expect(screen.getByRole('textbox', { name: 'Effect name' })).toHaveValue('');
  });

  it('offers the active effects it is not watching yet', () => {
    show(['haste']);
    expect(select()).not.toBeInTheDocument();
    trueUp({ n: 'sanctuary', d: 5 }, { n: 'haste', d: 5 }, { n: 'armor', d: 5 }, { n: 'armor', d: 5, m: 1 });

    const options = within(select() as HTMLElement).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Watch an active effect…', 'armor', 'sanctuary']);
    fireEvent.change(select() as HTMLElement, { target: { value: 'armor' } });

    expect(saved).toHaveBeenLastCalledWith({ names: ['haste', 'armor'] });
    expect(row('armor')).toHaveTextContent('5 ticks');
  });

  it('stops watching one, and stays empty once all are gone', () => {
    show(['haste']);

    fireEvent.click(screen.getByRole('button', { name: 'Stop watching haste' }));

    expect(saved).toHaveBeenLastCalledWith({ names: [] });
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    expect(screen.getByText('Choose the buffs to watch.')).toBeInTheDocument();
  });

  it.each([['not a list'], [[5, null]]])('reads damaged settings (%j) as nothing watched', (names) => {
    show(names);

    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });
});
