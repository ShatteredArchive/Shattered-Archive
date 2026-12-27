import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { MapFile } from '@shatteredarchive/shattered-maps-core';
import { renderEditor } from '../../testing/renderEditor';
import { PUBLISH_ON, WHO, goldenShared, scriptedClient, type ScriptedClient } from '../../testing/serviceFakes';
import type { Failure, PublishOutcome } from '../service/serviceClient';

/** Publish: a builder is told what it writes before anything is asked, the saved revision is sent back, and every refusal is shown as it is. */

const refusal = (over: Partial<Failure>): Failure => ({ ok: false, kind: 'error', status: 500, message: 'Something went wrong.', ...over });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
const builder = (opts: Parameters<typeof scriptedClient>[0] = {}, publish: unknown = PUBLISH_ON): ScriptedClient => {
  const client = scriptedClient({ who: WHO.builder(), ...opts });
  client.listed = client.listed.map((w) => (w.id === 'dsl' && publish ? { ...w, publish: publish as never } : w));
  return client;
};

const entry = () => screen.findByRole('button', { name: /^Publish…/ });
const opened = async () => {
  const button = await entry();
  button.focus(); // a click focuses the button in a browser; the dialog hands the focus back to it
  fireEvent.click(button);
  return screen.findByRole('dialog', { name: 'Publish The DSL' });
};
const makeDirty = async () => {
  const create = within(await screen.findByRole('region', { name: 'Create an entry' }));
  fireEvent.change(create.getByLabelText('Title'), { target: { value: 'Old Mill' } });
  await act(async () => fireEvent.click(create.getByRole('button', { name: 'Create' })));
};

beforeEach(() => localStorage.clear());

describe('the confirm', () => {
  it('says what it writes and when production shows it, with the revision and the counts, before anything is sent', async () => {
    const client = builder();
    renderEditor(WHO.builder(), { client });
    const dialog = within(await opened());
    expect(dialog.getByText(/Publish the shared map \(revision 3: 2 areas, 3 rooms\)/)).toBeTruthy();
    expect(dialog.getByText(/writes the files the web game client and the mobile client read\. Production shows it after the owner's next deploy\./)).toBeTruthy();
    expect(dialog.getByText(/This saved map becomes the published one/)).toBeTruthy();
    expect(client.sourceCalls).toEqual([]);
  });

  it('says it also writes the DSL repository\'s release folder, and what production waits for, where the host has one (E21)', async () => {
    renderEditor(WHO.builder(), { client: builder({}, { ...PUBLISH_ON, release: true }) });
    const dialog = within(await opened());
    expect(dialog.getByText(/to your local site and to the DSL repository's release folder\. Production shows it after you commit that repository and deploy it\./)).toBeTruthy();
    expect(dialog.queryByText(/after the owner's next deploy/)).toBeNull();
  });

  it('says "1 area, 1 room" in the singular', async () => {
    const map = JSON.parse(JSON.stringify(goldenShared().map)) as MapFile;
    map.continents[0].areas = [map.continents[0].areas[0]];
    map.continents[0].areas[0].subzones = [map.continents[0].areas[0].subzones[0]];
    map.continents[0].areas[0].subzones[0].rooms = [map.continents[0].areas[0].subzones[0].rooms[0]];
    renderEditor(WHO.builder(), { client: builder(), map });
    expect(within(await opened()).getByText(/\(revision 3: 1 area, 1 room\)/)).toBeTruthy();
  });

  it('cancels with nothing sent, and gives the focus back to the button that opened it', async () => {
    const client = builder();
    renderEditor(WHO.builder(), { client });
    const dialog = await opened();
    expect(document.activeElement).toBe(dialog);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(await entry());
    expect(client.sourceCalls).toEqual([]);
  });

  it('closes without moving the focus when what had it was not an HTML element (a picture element)', async () => {
    renderEditor(WHO.builder(), { client: builder() });
    const button = await entry();
    const picture = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    picture.setAttribute('tabindex', '0');
    document.body.appendChild(picture);
    picture.focus();
    fireEvent.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Publish The DSL' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).not.toBe(button);
    picture.remove();
  });

  it('closes on Escape, and keeps Tab inside it', async () => {
    renderEditor(WHO.builder(), { client: builder() });
    const dialog = await opened();
    const [publish, cancel] = [within(dialog).getByRole('button', { name: 'Publish' }), within(dialog).getByRole('button', { name: 'Cancel' })];
    cancel.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(publish);
    publish.focus();
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(cancel);
    dialog.focus();
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(cancel);
    dialog.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' }); // from the dialog itself, forwards: the browser moves it, nothing is held back
    expect(document.activeElement).toBe(dialog);
    fireEvent.keyDown(dialog, { key: 'a' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('with every button disabled, keeps the focus on the dialog', async () => {
    const wait = deferred<PublishOutcome>();
    renderEditor(WHO.builder(), { client: builder({ publish: () => wait.promise }) });
    const dialog = await opened();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await within(dialog).findByRole('button', { name: 'Publishing…' });
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(dialog);
    fireEvent.keyDown(dialog, { key: 'Escape' }); // not while it is writing
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect((within(dialog).getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => wait.resolve({ ok: true, result: { revision: 3, versionId: '0123456789abcdef', publishedAt: '2026-12-26T09:00:00.000Z', files: 2, counts: { areas: 2, rooms: 3 } } }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('publishing', () => {
  it('sends the revision the page shows, closes, says what production waits for and shows the marker', async () => {
    const client = builder();
    renderEditor(WHO.builder(), { client });
    const dialog = await opened();
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' })));
    expect(client.sourceCalls).toEqual(['publish:dsl:3']);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText("Published revision 3: 2 areas, 3 rooms. Production shows it after the owner's next deploy.")).toBeTruthy();
    expect(screen.getByText('Published r3')).toBeTruthy();
    const button = screen.getByRole('button', { name: /^Publish…/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toBe('Revision 3 is already published.');
  });

  it.each([
    ['somebody saved since', refusal({ kind: 'stale', status: 409, code: 'stale-revision', revision: 4, message: 'The map changed since you saw it. Reload it, then publish.' }), 'The map changed since you saw it. Reload it, then publish.'],
    ['the account is not allowed', refusal({ kind: 'forbidden', status: 403, code: 'needs-builder', message: 'Publishing needs a builder account.' }), 'Publishing needs a builder account.'],
    ['the host switched it off', refusal({ kind: 'unavailable', status: 503, code: 'publish-off', message: 'Publishing is not switched on for this server.' }), 'Publishing is not switched on for this server.'],
    ['the map cannot be published', refusal({ kind: 'invalid', status: 422, code: 'invalid-map', message: 'The saved map does not pass the strict check, so nothing was published.' }), 'The saved map does not pass the strict check, so nothing was published.'],
    ['the server cannot be reached', refusal({ kind: 'network', status: 0, message: 'The server could not be reached.' }), 'The server could not be reached.'],
  ])('shows the reason as an alert when %s, with nothing else to press but Close', async (_name, failure, text) => {
    renderEditor(WHO.builder(), { client: builder({ publish: failure }) });
    const dialog = within(await opened());
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Publish' })));
    expect((await dialog.findByRole('alert')).textContent).toBe(text);
    expect(dialog.queryByRole('button', { name: 'Publish' })).toBeNull();
    fireEvent.click(dialog.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(/^Published r\d/)).toBeNull(); // only "already published" teaches the marker (the next test)
  });

  it('says the revision is published already, and shows "Published r3" after the server said so', async () => {
    renderEditor(WHO.builder(), { client: builder({ publish: refusal({ kind: 'stale', status: 409, code: 'already-published', revision: 3 }) }) });
    const dialog = within(await opened());
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Publish' })));
    expect((await dialog.findByRole('alert')).textContent).toBe('Revision 3 is already published. Save a change first.');
    fireEvent.click(dialog.getByRole('button', { name: 'Close' }));
    expect(screen.getByText('Published r3')).toBeTruthy();
  });

  it('turns into the viewer\'s page when the sign-in has ended', async () => {
    const client = builder({ publish: refusal({ kind: 'unauthorized', status: 401, message: 'Sign in to do that.' }) });
    const { onWho } = renderEditor(WHO.builder(), { client });
    const dialog = within(await opened());
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Publish' })));
    await waitFor(() => expect(onWho).toHaveBeenCalledWith(expect.objectContaining({ signedIn: false })));
  });
});

describe('unsaved changes (E12)', () => {
  it('closes Publish with the reason until the changes are saved, then opens it', async () => {
    const client = builder();
    renderEditor(WHO.builder(), { client, focus: { level: 'subzone', id: 's-fields' } });
    await makeDirty();
    const button = (await entry()) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toMatch(/^Save to server first/);
    expect(screen.getByText(/^Save to server first/, { selector: '[role="status"]' })).toBeTruthy();
    fireEvent.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save to server' })));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Save revision \d+$/ })));
    await waitFor(() => expect((screen.getByRole('button', { name: /^Publish…/ }) as HTMLButtonElement).disabled).toBe(false));
    expect(client.sourceCalls).toEqual([]);
  });
});
