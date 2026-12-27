import { screen, within } from '@testing-library/react';
import { renderEditor } from '../../testing/renderEditor';
import { WHO } from '../../testing/serviceFakes';
import { WORLD_FOCUS } from '../zoom';

/** The choices of "Goes to" in the link editor of the audited-file panel: they are the rooms of the page the editor is looking at. */
function targetChoices(): string[] {
  const select = screen.getByLabelText('Goes to') as HTMLSelectElement;
  return within(select)
    .getAllByRole('option')
    .map((o) => o.textContent ?? '');
}

describe('ReviewPanel: where a link may be pointed', () => {
  const link = { kind: 'link', id: 'l1' } as const;

  it('offers the rooms of the open subzone, and the current target by its name', () => {
    renderEditor(WHO.builder(), { focus: { level: 'subzone', id: 's-fields' }, selected: link });
    expect(targetChoices()).toEqual(['Unknown (no target)', 'The Gate', 'The Barn']);
  });

  it('offers no rooms at the world picture: the current target is kept as "another page" and "no target" stays available', () => {
    renderEditor(WHO.builder(), { focus: WORLD_FOCUS, selected: link });
    expect(targetChoices()).toEqual(['Unknown (no target)', 'r-barn (another page)']);
  });
});
