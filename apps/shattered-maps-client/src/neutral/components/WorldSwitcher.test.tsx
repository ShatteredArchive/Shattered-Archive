import { fireEvent, render, screen } from '@testing-library/react';
import NeutralApp from '../NeutralApp';
import { WHO, WORLDS_LISTED, scriptedClient } from '../../testing/serviceFakes';
import { renderEditor } from '../../testing/renderEditor';

/** The world select in the header: which world this editor holds, and the way to the other (E10). */

const select = () => screen.getByRole('combobox', { name: 'World' }) as HTMLSelectElement;
const optionTexts = () => Array.from(select().options).map((o) => o.textContent);

beforeEach(() => localStorage.clear());

describe('the world switcher', () => {
  it('lists each world with its revision or "empty", the open one at the page’s own revision, and selects the open one', () => {
    renderEditor(WHO.trusted());
    expect(optionTexts()).toEqual(['The DSL (r3)', 'The Simulacrum (empty)']);
    expect(select().value).toBe('dsl');
  });

  it('marks the open world empty when its revision is 0, whatever the list said', () => {
    const [dsl, sandbox] = WORLDS_LISTED();
    const client = scriptedClient({ who: WHO.builder() });
    client.shared = { ...client.shared, revision: 0 };
    renderEditor(WHO.builder(), { client, world: 'sandbox', worlds: [dsl, { ...sandbox, empty: false, revision: 4 }] });
    expect(optionTexts()).toEqual(['The DSL (r3)', 'The Simulacrum (empty)']);
    expect(select().value).toBe('sandbox');
  });

  it('says a world whose stored copy cannot be read cannot be read', () => {
    const [dsl, sandbox] = WORLDS_LISTED();
    renderEditor(WHO.trusted(), { worlds: [dsl, { ...sandbox, empty: false, unreadable: true, revision: null }] });
    expect(optionTexts()).toEqual(['The DSL (r3)', 'The Simulacrum (cannot be read)']);
  });

  it('calls a world the list gave no revision for revision 0 rather than printing nothing', () => {
    const [dsl, sandbox] = WORLDS_LISTED();
    renderEditor(WHO.trusted(), { worlds: [dsl, { ...sandbox, empty: false, revision: null }] });
    expect(optionTexts()).toEqual(['The DSL (r3)', 'The Simulacrum (r0)']);
  });

  it('shows the revision of a world that is not open as the list had it', () => {
    const [dsl, sandbox] = WORLDS_LISTED();
    renderEditor(WHO.trusted(), { worlds: [dsl, { ...sandbox, empty: false, revision: 7 }] });
    expect(optionTexts()).toEqual(['The DSL (r3)', 'The Simulacrum (r7)']);
  });

  it('asks the page for the world that was chosen, and not for the one already open', () => {
    const { onSwitchWorld } = renderEditor(WHO.trusted());
    fireEvent.change(select(), { target: { value: 'dsl' } });
    expect(onSwitchWorld).not.toHaveBeenCalled();
    fireEvent.change(select(), { target: { value: 'sandbox' } });
    expect(onSwitchWorld).toHaveBeenCalledWith('sandbox');
  });

  it('ignores a value that is not one of the worlds', () => {
    const { onSwitchWorld } = renderEditor(WHO.trusted());
    const odd = document.createElement('option');
    odd.value = 'elsewhere';
    odd.textContent = 'Elsewhere';
    select().append(odd);
    fireEvent.change(select(), { target: { value: 'elsewhere' } });
    expect(onSwitchWorld).not.toHaveBeenCalled();
  });

  it('is not shown when the server holds one world only', () => {
    renderEditor(WHO.trusted(), { worlds: WORLDS_LISTED().slice(0, 1) });
    expect(screen.queryByRole('combobox', { name: 'World' })).toBeNull();
  });

  it('is not shown on a host with no server', () => {
    render(<NeutralApp />);
    expect(screen.queryByRole('combobox', { name: 'World' })).toBeNull();
  });
});
