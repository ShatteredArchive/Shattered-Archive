import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import ArrangeBar, { type ArrangeBarProps } from './ArrangeBar';

const props = (extra: Partial<ArrangeBarProps> = {}): ArrangeBarProps => ({
  on: false,
  unavailable: null,
  onToggle: jest.fn(),
  showSeed: false,
  hasMoves: false,
  onSeed: jest.fn(),
  undoSteps: 0,
  onUndo: jest.fn(),
  canReset: false,
  onReset: jest.fn(),
  moves: 'area',
  ...extra,
});
const button = (name: RegExp): HTMLButtonElement => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('ArrangeBar', () => {
  it('off: only Arrange and Show seed, a sentence about what Arrange does, and Show seed waits for a first move', () => {
    const p = props();
    render(<ArrangeBar {...p} />);
    expect(button(/^Arrange$/).getAttribute('aria-pressed')).toBe('false');
    expect(button(/Show seed/).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /Undo/ })).toBeNull();
    expect(screen.getByText(/Arrange moves things on the map by hand/)).toBeTruthy();
    fireEvent.click(button(/^Arrange$/));
    expect(p.onToggle).toHaveBeenCalledTimes(1);
  });

  it('on: Undo (with the number of steps) and "Put this level back", each only when there is something to do, and the sentence names what a drag moves', () => {
    const p = props({ on: true, undoSteps: 2, canReset: true, hasMoves: true });
    render(<ArrangeBar {...p} />);
    expect(button(/^Arrange$/).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Drag an area to move it; it lands on the nearest cell. Esc lets go.')).toBeTruthy();
    fireEvent.click(button(/Undo \(2\)/));
    fireEvent.click(button(/Put this level back/));
    fireEvent.click(button(/Show seed/));
    expect([p.onUndo, p.onReset, p.onSeed].map((f) => (f as jest.Mock).mock.calls.length)).toEqual([1, 1, 1]);
  });

  it('on with nothing to undo or put back: both are off, and Undo shows no number', () => {
    render(<ArrangeBar {...props({ on: true })} />);
    expect(button(/^Undo$/).disabled).toBe(true);
    expect(button(/Put this level back/).disabled).toBe(true);
  });

  it('says why it is not offered, and turns Arrange off', () => {
    render(<ArrangeBar {...props({ unavailable: 'Zoom out to a subzone to arrange rooms.' })} />);
    expect(button(/^Arrange$/).disabled).toBe(true);
    expect(screen.getByText('Zoom out to a subzone to arrange rooms.')).toBeTruthy();
  });

  it('showing the seed: says it is read-only, and the switch stays on to leave it even with no moves left', () => {
    render(<ArrangeBar {...props({ on: true, showSeed: true, hasMoves: false })} />);
    expect(button(/Show seed/).getAttribute('aria-pressed')).toBe('true');
    expect(button(/Show seed/).disabled).toBe(false);
    expect(screen.getByText(/Showing the positions the seed gave \(read-only\)/)).toBeTruthy();
    // what is on screen is the seed: Undo and Put back would change a map that is not shown, so they wait
    expect(button(/^Undo/).disabled).toBe(true);
    expect(button(/Put this level back/).disabled).toBe(true);
  });

  it('on at a level with nothing to move, says so', () => {
    render(<ArrangeBar {...props({ on: true, moves: null })} />);
    expect(screen.getByText('Nothing at this level can be moved by hand.')).toBeTruthy();
  });
});

it('says "a" before a word that starts with a consonant', () => {
  render(<ArrangeBar {...props({ on: true, moves: 'room' })} />);
  expect(screen.getByText('Drag a room to move it; it lands on the nearest cell. Esc lets go.')).toBeTruthy();
});

describe('ArrangeBar: what a drag moves, and how a drop lands', () => {
  const group = (): HTMLElement | null => screen.queryByRole('group', { name: 'A drag moves' });

  it('at an area, while arranging: a One room / Whole subzone switch, the chosen one pressed, a click reports the other', () => {
    const onGrain = jest.fn();
    render(<ArrangeBar {...props({ on: true, moves: 'room', grain: 'room', onGrain })} />);
    expect(group()).toBeTruthy();
    expect(button(/One room/).getAttribute('aria-pressed')).toBe('true');
    expect(button(/Whole subzone/).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button(/Whole subzone/));
    expect(onGrain).toHaveBeenCalledWith('zone');
    fireEvent.click(button(/One room/));
    expect(onGrain).toHaveBeenLastCalledWith('room');
  });

  it('shows the zone choice pressed when that is the grain', () => {
    render(<ArrangeBar {...props({ on: true, moves: 'subzone', grain: 'zone', onGrain: jest.fn() })} />);
    expect(button(/Whole subzone/).getAttribute('aria-pressed')).toBe('true');
    expect(button(/One room/).getAttribute('aria-pressed')).toBe('false');
  });

  it('has no switch at the other levels (no grain given), while Arrange is off, nothing can move, or the seed is shown', () => {
    const { rerender } = render(<ArrangeBar {...props({ on: true })} />);
    expect(group()).toBeNull();
    rerender(<ArrangeBar {...props({ on: false, grain: 'room', onGrain: jest.fn() })} />);
    expect(group()).toBeNull();
    rerender(<ArrangeBar {...props({ on: true, moves: null, grain: 'room', onGrain: jest.fn() })} />);
    expect(group()).toBeNull();
    rerender(<ArrangeBar {...props({ on: true, showSeed: true, hasMoves: true, grain: 'room', onGrain: jest.fn() })} />);
    expect(group()).toBeNull();
  });

  it('says drops snap to whole cells while arranging, and the title says why', () => {
    const { rerender } = render(<ArrangeBar {...props({ on: true })} />);
    const chip = screen.getByText('Snaps to whole cells').closest('span') as HTMLElement;
    expect(chip.getAttribute('title')).toMatch(/whole cell[\s\S]*nearest one/);
    expect(screen.queryByRole('group', { name: 'A drop lands' })).toBeNull(); // the host does not allow free placement: no choice is offered
    rerender(<ArrangeBar {...props({ on: false })} />);
    expect(screen.queryByText('Snaps to whole cells')).toBeNull();
    rerender(<ArrangeBar {...props({ on: true, moves: null })} />);
    expect(screen.queryByText('Snaps to whole cells')).toBeNull();
  });
});

describe('ArrangeBar: which mode a drag is in', () => {
  const mode = (): HTMLElement => document.querySelector('[data-mode]') as HTMLElement;

  it('says Pan mode while Arrange is off, with a mark that is not only a colour', () => {
    render(<ArrangeBar {...props()} />);
    expect(mode().getAttribute('data-mode')).toBe('pan');
    expect(mode().textContent).toBe('✋Pan mode');
    expect(mode().querySelector('[aria-hidden="true"]')?.textContent).toBe('✋');
  });

  it('says Arrange mode while Arrange is on at a level where something can be moved', () => {
    render(<ArrangeBar {...props({ on: true })} />);
    expect(mode().getAttribute('data-mode')).toBe('arrange');
    expect(mode().textContent).toBe('✥Arrange mode');
  });

  it('stays in Pan mode when Arrange is on but nothing at this level can move (a room), or while the seed is shown', () => {
    const { rerender } = render(<ArrangeBar {...props({ on: true, moves: null })} />);
    expect(mode().getAttribute('data-mode')).toBe('pan');
    rerender(<ArrangeBar {...props({ on: true, showSeed: true, hasMoves: true })} />);
    expect(mode().getAttribute('data-mode')).toBe('pan');
  });

  it('says Pan only when arranging is not offered (not signed in), next to the reason', () => {
    render(<ArrangeBar {...props({ unavailable: 'Sign in to arrange the map.' })} />);
    expect(mode().textContent).toBe('✋Pan only');
    expect(screen.getByText('Sign in to arrange the map.')).toBeTruthy();
    expect(button(/^Arrange$/).disabled).toBe(true);
  });

  it('is drawn as a pill that takes the accent in arrange mode, and the picture shows the move cursor while arranging', () => {
    const bar = fs.readFileSync(path.join(__dirname, '../../styles/ArrangeBar.module.scss'), 'utf8');
    expect(bar).toMatch(/\.mode\s*\{[^}]*&\[data-mode='arrange'\]\s*\{[^}]*border-color:\s*\$accent/);
    const view = fs.readFileSync(path.join(__dirname, '../../styles/SliceView.module.scss'), 'utf8');
    expect(view).toMatch(/&\[data-arranging='true'\]\s*\{[^}]*border-color:\s*\$accent[\s\S]*?cursor:\s*move/);
  });
});

describe('ArrangeBar: the way a drop lands, when the host allows free placement (E7, E9)', () => {
  const lands = () => screen.queryByRole('group', { name: 'A drop lands' });

  it('offers Snap to cells and Free beside the chip, snap pressed by default, only while arranging', () => {
    const { rerender } = render(<ArrangeBar {...props({ on: true, freeAllowed: true, placement: 'snap', onPlacement: jest.fn() })} />);
    expect(lands()).not.toBeNull();
    expect(button(/Snap to cells/).getAttribute('aria-pressed')).toBe('true');
    expect(button(/^Free$/).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Snaps to whole cells')).toBeTruthy();
    expect(screen.getByText(/lands on the nearest cell \(Alt held: where you let go\)\. Esc lets go\./)).toBeTruthy();
    rerender(<ArrangeBar {...props({ on: false, freeAllowed: true, placement: 'snap', onPlacement: jest.fn() })} />);
    expect(lands()).toBeNull();
    rerender(<ArrangeBar {...props({ on: true, moves: null, freeAllowed: true, onPlacement: jest.fn() })} />);
    expect(lands()).toBeNull();
    rerender(<ArrangeBar {...props({ on: true, showSeed: true, freeAllowed: true, onPlacement: jest.fn() })} />);
    expect(lands()).toBeNull();
  });

  it('says Free is chosen in the chip, its title and the sentence, and reports the choice', () => {
    const onPlacement = jest.fn();
    render(<ArrangeBar {...props({ on: true, freeAllowed: true, placement: 'free', onPlacement })} />);
    expect(button(/^Free$/).getAttribute('aria-pressed')).toBe('true');
    expect(button(/Snap to cells/).getAttribute('aria-pressed')).toBe('false');
    const chip = screen.getByText('Lands between cells').closest('span') as HTMLElement;
    expect(chip.getAttribute('title')).toMatch(/hundredth of a cell[\s\S]*half a cell apart/);
    expect(screen.getByText('Drag an area to move it; it lands where you let go. Esc lets go.')).toBeTruthy();
    fireEvent.click(button(/Snap to cells/));
    expect(onPlacement).toHaveBeenLastCalledWith('snap');
    fireEvent.click(button(/^Free$/));
    expect(onPlacement).toHaveBeenLastCalledWith('free');
  });

  it('shows no choice and keeps saying snap when the host does not allow it, even if a way was chosen', () => {
    render(<ArrangeBar {...props({ on: true, freeAllowed: false, placement: 'free', onPlacement: jest.fn() })} />);
    expect(lands()).toBeNull();
    expect(screen.getByText('Snaps to whole cells')).toBeTruthy();
    expect(screen.getByText('Drag an area to move it; it lands on the nearest cell. Esc lets go.')).toBeTruthy();
  });

  it('shows no choice when the page gave no way to report one', () => {
    render(<ArrangeBar {...props({ on: true, freeAllowed: true })} />);
    expect(lands()).toBeNull();
  });
});

