import { fireEvent, render, screen } from '@testing-library/react';
import { WORLDS_LISTED } from '../../testing/serviceFakes';
import type { SaveSummary } from '../service/serviceState';
import SaveDialog from './SaveDialog';

/** The words of the confirm for each thing a save can carry, fed the summaries the bridge could produce (the bridge itself is tested in serviceState.test.tsx). */

let summary: SaveSummary;
const save = jest.fn(async () => undefined);
jest.mock('../service/serviceState', () => ({
  useService: () => ({ save, saveSummary: () => summary, world: 'dsl', worlds: WORLDS_LISTED() }),
}));

const none = { continents: 0, areas: 0, subzones: 0, rooms: 0, links: 0 };
const shown = (s: SaveSummary) => {
  summary = s;
  render(<SaveDialog onClose={() => undefined} />);
  return screen.getByRole('dialog').textContent as string;
};

beforeEach(() => save.mockClear());

it.each([
  [{ ...none, rooms: 1 }, 'Changed since you loaded it: 1 room.'],
  [{ continents: 1, areas: 2, subzones: 3, rooms: 4, links: 5 }, 'Changed since you loaded it: 1 continent, 2 areas, 3 subzones, 4 rooms, 5 links.'],
  [{ ...none, areas: 1, links: 2 }, 'Changed since you loaded it: 1 area, 2 links.'],
])('lists only the kinds that changed, each in its singular or plural (%j)', (changed, text) => {
  expect(shown({ nextRevision: 4, changed, log: false, layout: false })).toContain(text);
});

it('says nothing was edited when only the layout changed, and that the layout is saved too', () => {
  const text = shown({ nextRevision: 4, changed: none, log: false, layout: true });
  expect(text).toContain('No room, link or area changed. Also saved: the arranged layout.');
});

it('says the review decisions are saved too', () => {
  expect(shown({ nextRevision: 4, changed: { ...none, rooms: 1 }, log: true, layout: false })).toContain('1 room. Also saved: the review decisions.');
});

it('lists both when the decisions and the layout are carried', () => {
  expect(shown({ nextRevision: 4, changed: { ...none, rooms: 1 }, log: true, layout: true })).toContain('Also saved: the review decisions and the arranged layout.');
});

it('says nothing extra when only the entries changed', () => {
  expect(shown({ nextRevision: 4, changed: { ...none, rooms: 2 }, log: false, layout: false })).not.toContain('Also saved');
});

it('sends nothing until the confirm button is pressed', () => {
  shown({ nextRevision: 4, changed: none, log: false, layout: false });
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Save revision 4' }));
  expect(save).toHaveBeenCalledTimes(1);
});
