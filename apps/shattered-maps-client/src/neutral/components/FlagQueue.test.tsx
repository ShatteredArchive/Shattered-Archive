import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderEditor } from '../../testing/renderEditor';
import { WHO, scriptedClient, type ScriptedClient } from '../../testing/serviceFakes';
import type { Flag } from '../service/serviceClient';

/** The flags for review: a builder works the open queue, a trusted account sees its own and what became of them. */

const flag = (over: Partial<Flag> = {}): Flag => ({
  id: 'f1',
  target: { kind: 'room', id: 'r-gate' },
  note: 'The gate faces the wrong way.',
  by: 'test-trusted',
  at: '2026-12-25T10:00:00.000Z',
  status: 'open',
  mine: false,
  ...over,
});
const withFlags = (who = WHO.builder(), ...flags: Flag[]): ScriptedClient => {
  const client = scriptedClient({ who });
  client.stored.push(...flags);
  return client;
};
const queue = (name: 'Review queue' | 'Your flags') => screen.findByRole('region', { name });

beforeEach(() => localStorage.clear());

describe('who sees what', () => {
  it('shows nothing to a viewer or an account with no role', async () => {
    for (const who of [WHO.anonymous(), WHO.noRole()]) {
      const { unmount, client } = renderEditor(who);
      await screen.findByRole('group', { name: 'Arrange' });
      expect(screen.queryByRole('region', { name: /Review queue|Your flags/ })).toBeNull();
      expect(client.flagCalls).toEqual([]);
      unmount();
    }
  });

  it('shows a builder the open queue, asked for as "open"', async () => {
    const client = withFlags(WHO.builder(), flag(), flag({ id: 'f2', status: 'resolved', resolution: { by: 'test-builder', at: '2026-12-25T11:00:00.000Z', note: 'Fixed.' } }));
    renderEditor(WHO.builder(), { client });
    const q = await queue('Review queue');
    await waitFor(() => expect(within(q).getAllByRole('listitem')).toHaveLength(1));
    expect(client.flagCalls[0]).toBe('list:dsl:open');
  });

  it('words a dismissed flag and a resolution with no note', async () => {
    const who = WHO.trusted();
    const client = withFlags(who, flag({ mine: true, status: 'dismissed', resolution: { by: 'test-builder', at: '2026-12-26T09:00:00.000Z', note: '' } }));
    renderEditor(who, { client });
    const q = await queue('Your flags');
    await waitFor(() => expect(q.textContent).toContain('Dismissed by test-builder, 2026-12-26'));
    expect(q.textContent).not.toContain('2026-12-26:');
  });

  it('shows a trusted account its own flags, all statuses, with what became of them, and no way to close one', async () => {
    const who = WHO.trusted();
    const client = withFlags(who, flag({ mine: true }), flag({ id: 'f2', mine: true, status: 'resolved', resolution: { by: 'test-builder', at: '2026-12-25T11:00:00.000Z', note: 'Fixed.' } }), flag({ id: 'f3', mine: false }));
    renderEditor(who, { client });
    const q = await queue('Your flags');
    await waitFor(() => expect(within(q).getAllByRole('listitem')).toHaveLength(2));
    expect(client.flagCalls[0]).toBe('list:dsl:all');
    expect(q.textContent).toContain('Resolved by test-builder, 2026-12-25: Fixed.');
    expect(within(q).queryByRole('button', { name: 'Resolved' })).toBeNull();
    expect(within(q).queryByRole('button', { name: 'Dismiss' })).toBeNull();
    expect(within(q).getAllByText(/you, 2026-12-25/)).toHaveLength(2);
  });
});

describe('the states of the list', () => {
  it('says there is nothing to do when the queue is empty, and that you have flagged nothing when yours is', async () => {
    const { unmount } = renderEditor(WHO.builder());
    expect(await screen.findByText('No flags are waiting.')).toBeTruthy();
    unmount();
    renderEditor(WHO.trusted());
    expect(await screen.findByText('You have not flagged anything.')).toBeTruthy();
  });

  it('says it is loading until the first answer', async () => {
    const client = scriptedClient({ who: WHO.builder() });
    let answer: () => void = () => undefined;
    const real = client.flags;
    client.flags = (status) => new Promise((resolve) => (answer = () => resolve(real(status))));
    renderEditor(WHO.builder(), { client });
    expect(await screen.findByText('Loading…')).toBeTruthy();
    await act(async () => answer());
    expect(await screen.findByText('No flags are waiting.')).toBeTruthy();
  });

  it('shows why the list could not be read, and reads it again on Refresh', async () => {
    const client = scriptedClient({ who: WHO.builder(), flagFails: { ok: false, kind: 'unavailable', status: 503, message: 'The roles file on the server cannot be read.' } });
    renderEditor(WHO.builder(), { client });
    expect((await screen.findAllByRole('alert'))[0].textContent).toContain('cannot be read');
    expect(screen.queryByText('No flags are waiting.')).toBeNull();
    const before = client.flagCalls.length;
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Refresh' })));
    expect(client.flagCalls.length).toBe(before + 1);
  });

  it('turns into the viewer’s page when reading the list says the sign-in ended', async () => {
    const client = scriptedClient({ who: WHO.builder(), flagFails: { ok: false, kind: 'unauthorized', status: 401, message: 'Sign in.' } });
    const { onWho } = renderEditor(WHO.builder(), { client });
    await waitFor(() => expect(onWho).toHaveBeenCalledWith(expect.objectContaining({ signedIn: false })));
  });
});

describe('a builder works a flag', () => {
  it('shows the place, the note, who and when, and goes to the place', async () => {
    const client = withFlags(WHO.builder(), flag({ target: { kind: 'link', id: 'l2' } }));
    renderEditor(WHO.builder(), { client });
    const q = await queue('Review queue');
    await within(q).findByText('The Barn, exit W');
    expect(q.textContent).toContain('The gate faces the wrong way.');
    expect(q.textContent).toContain('test-trusted, 2026-12-25');
    fireEvent.click(within(q).getByRole('button', { name: 'Go to it' }));
    expect(await screen.findByRole('article', { name: 'Room The Barn' })).toBeTruthy();
  });

  it('says when what was flagged is no longer in the map, and cannot go to it', async () => {
    const client = withFlags(WHO.builder(), flag({ target: { kind: 'room', id: 'r-gone' } }));
    renderEditor(WHO.builder(), { client });
    const q = await queue('Review queue');
    await within(q).findByText('No longer in the map');
    expect((within(q).getByRole('button', { name: 'Go to it' }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(q).getByLabelText('Note for the flag on a place that is gone')).toBeTruthy();
  });

  it('resolves it with a note: the server is told, the flag leaves the open queue, and the page says so', async () => {
    const client = withFlags(WHO.builder(), flag());
    renderEditor(WHO.builder(), { client });
    const q = await queue('Review queue');
    const note = await within(q).findByLabelText('Note for the flag on The Gate');
    expect((note as HTMLInputElement).maxLength).toBe(500);
    fireEvent.change(note, { target: { value: '  Turned it round.  ' } });
    await act(async () => fireEvent.click(within(q).getByRole('button', { name: 'Resolved' })));
    expect(client.flagCalls).toContain('resolve:dsl:f1:resolved');
    expect(client.stored[0].resolution?.note).toBe('Turned it round.');
    await waitFor(() => expect(screen.getByText('No flags are waiting.')).toBeTruthy());
    expect(screen.getByRole('status').textContent).toContain('Flag marked resolved.');
  });

  it('dismisses it', async () => {
    const client = withFlags(WHO.builder(), flag());
    renderEditor(WHO.builder(), { client });
    const q = await queue('Review queue');
    await act(async () => fireEvent.click(await within(q).findByRole('button', { name: 'Dismiss' })));
    expect(client.flagCalls).toContain('resolve:dsl:f1:dismissed');
    expect(client.stored[0].status).toBe('dismissed');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Flag dismissed.'));
  });

  it('shows the server’s refusal beside the flag and leaves it open', async () => {
    const client = withFlags(WHO.builder(), flag());
    const real = client.resolveFlag;
    client.resolveFlag = async () => ({ ok: false, kind: 'stale', status: 409, message: 'That flag was already closed.' });
    renderEditor(WHO.builder(), { client });
    const q = await queue('Review queue');
    await act(async () => fireEvent.click(await within(q).findByRole('button', { name: 'Resolved' })));
    expect((await within(q).findByRole('alert')).textContent).toBe('That flag was already closed.');
    expect(client.stored[0].status).toBe('open');
    client.resolveFlag = real;
  });

  it('turns into the viewer’s page when closing says the sign-in ended', async () => {
    const client = withFlags(WHO.builder(), flag());
    client.resolveFlag = async () => ({ ok: false, kind: 'unauthorized', status: 401, message: 'Sign in.' });
    const { onWho } = renderEditor(WHO.builder(), { client });
    const q = await queue('Review queue');
    await act(async () => fireEvent.click(await within(q).findByRole('button', { name: 'Dismiss' })));
    await waitFor(() => expect(onWho).toHaveBeenCalledWith(expect.objectContaining({ signedIn: false })));
  });
});
