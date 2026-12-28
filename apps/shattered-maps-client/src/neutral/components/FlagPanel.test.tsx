import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderEditor } from '../../testing/renderEditor';
import { WHO, scriptedClient } from '../../testing/serviceFakes';

/** Flagging what looks wrong: who sees the panel, what it targets, the note's limit, and the server's answer. */

const room = { kind: 'room', id: 'r-gate' } as const;
const link = { kind: 'link', id: 'l1' } as const;
const panel = () => screen.queryByRole('region', { name: 'Flag for review' });
const note = () => screen.getByLabelText(/What looks wrong/) as HTMLTextAreaElement;
const flagButton = () => screen.getByRole('button', { name: /^Flag for review$|^Flagging…$/ }) as HTMLButtonElement;
const write = (text: string) => fireEvent.change(note(), { target: { value: text } });

beforeEach(() => localStorage.clear());

describe('who is offered it', () => {
  it.each([
    ['a viewer', WHO.anonymous()],
    ['an account with no role', WHO.noRole()],
  ])('is not shown to %s', async (_name, who) => {
    renderEditor(who, { selected: room, focus: { level: 'subzone', id: 's-fields' } });
    await screen.findByRole('group', { name: 'Arrange' });
    expect(panel()).toBeNull();
  });

  it.each([
    ['a trusted account', WHO.trusted()],
    ['a builder', WHO.builder()],
  ])('is shown to %s', async (_name, who) => {
    renderEditor(who, { selected: room, focus: { level: 'subzone', id: 's-fields' } });
    expect(await screen.findByRole('region', { name: 'Flag for review' })).toBeTruthy();
  });
});

describe('what it flags', () => {
  it('asks for a selection first: nothing to type into, nothing to send', async () => {
    renderEditor(WHO.trusted());
    await screen.findByRole('region', { name: 'Flag for review' });
    expect(screen.getByText('Select a room or one of its exits to flag it.')).toBeTruthy();
    expect(note().disabled).toBe(true);
    expect(flagButton().disabled).toBe(true);
    expect(flagButton().title).toBe('Select a room or an exit first.');
  });

  it('names the selected room, and the selected exit by the room it leaves', async () => {
    const { unmount } = renderEditor(WHO.trusted(), { selected: room, focus: { level: 'subzone', id: 's-fields' } });
    expect(await screen.findByText('Flagging: The Gate')).toBeTruthy();
    unmount();
    renderEditor(WHO.trusted(), { selected: link, focus: { level: 'subzone', id: 's-fields' } });
    expect(await screen.findByText('Flagging: The Gate, exit E')).toBeTruthy();
  });

  it('is for the audited map: with candidates showing it says so', async () => {
    const client = scriptedClient({ who: WHO.trusted() });
    renderEditor(WHO.trusted(), { client, selected: room, focus: { level: 'subzone', id: 's-fields' }, view: 'candidates' });
    expect(await screen.findByText('Switch to the audited map to flag something in it.')).toBeTruthy();
  });

  it('says nothing is selected when the selected room is not in the audited map', async () => {
    renderEditor(WHO.trusted(), { selected: { kind: 'room', id: 'r-gone' }, focus: { level: 'subzone', id: 's-fields' } });
    await screen.findByRole('region', { name: 'Flag for review' });
    expect(screen.getByText('Select a room or one of its exits to flag it.')).toBeTruthy();
    expect(flagButton().disabled).toBe(true);
  });
});

describe('the note', () => {
  it('stops a person typing past 500 characters, and counts them (E16)', async () => {
    renderEditor(WHO.trusted(), { selected: room, focus: { level: 'subzone', id: 's-fields' } });
    await screen.findByText('Flagging: The Gate');
    expect(note().maxLength).toBe(500);
    write('abc');
    expect(screen.getByText('3/500')).toBeTruthy();
  });

  it('needs words: blank or spaces only keeps the button closed, and says why', async () => {
    renderEditor(WHO.trusted(), { selected: room, focus: { level: 'subzone', id: 's-fields' } });
    await screen.findByText('Flagging: The Gate');
    expect(flagButton().disabled).toBe(true);
    expect(flagButton().title).toBe('Say what looks wrong in a few words.');
    write('    ');
    expect(flagButton().disabled).toBe(true);
    write('The gate faces the wrong way.');
    expect(flagButton().disabled).toBe(false);
    expect(flagButton().title).toBe('');
  });
});

describe('sending it', () => {
  it('sends the target and the trimmed note, clears the note, says so, and lists it under "Your flags"', async () => {
    const { client } = renderEditor(WHO.trusted(), { selected: link, focus: { level: 'subzone', id: 's-fields' } });
    await screen.findByText('Flagging: The Gate, exit E');
    write('  Leads to the wrong room.  ');
    await act(async () => fireEvent.click(flagButton()));
    expect(client.flagCalls).toContain('create:dsl:link:l1');
    expect(client.stored[0]).toMatchObject({ target: link, note: 'Leads to the wrong room.', status: 'open' });
    await waitFor(() => expect(note().value).toBe(''));
    expect(screen.getByRole('status').textContent).toContain('Flagged for review.');
    const mine = screen.getByRole('region', { name: 'Your flags' });
    expect(mine.textContent).toContain('Leads to the wrong room.');
  });

  it('shows the server’s refusal in its own words and keeps the note', async () => {
    const client = scriptedClient({ who: WHO.trusted(), flagFails: { ok: false, kind: 'invalid', status: 422, message: 'You already have 100 open flags. Wait for some to be reviewed.' } });
    renderEditor(WHO.trusted(), { client, selected: room, focus: { level: 'subzone', id: 's-fields' } });
    await screen.findByText('Flagging: The Gate');
    write('Something is off.');
    await act(async () => fireEvent.click(flagButton()));
    expect((await screen.findAllByRole('alert'))[0].textContent).toContain('You already have 100 open flags.');
    expect(note().value).toBe('Something is off.');
    expect(flagButton().disabled).toBe(false);
  });

  it('turns into the viewer’s page when the sign-in has ended', async () => {
    const client = scriptedClient({ who: WHO.trusted(), flagFails: { ok: false, kind: 'unauthorized', status: 401, message: 'Sign in.' } });
    const { onWho } = renderEditor(WHO.trusted(), { client, selected: room, focus: { level: 'subzone', id: 's-fields' } });
    await screen.findByText('Flagging: The Gate');
    write('Something is off.');
    await act(async () => fireEvent.click(flagButton()));
    await waitFor(() => expect(onWho).toHaveBeenCalledWith(expect.objectContaining({ signedIn: false })));
    expect((await screen.findAllByRole('alert')).some((a) => a.textContent === 'Your sign-in ended.')).toBe(true);
  });
});
