import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderEditor } from '../../testing/renderEditor';
import { WHO, scriptedClient, type ScriptedClient } from '../../testing/serviceFakes';
import type { SaveOutcome } from '../service/serviceClient';
import { diffMap } from '../service/mapPatch';

jest.mock('../service/mapPatch', () => {
  const actual = jest.requireActual('../service/mapPatch');
  return { ...actual, diffMap: jest.fn(actual.diffMap) };
});

/** Save to server asks first: what it would store is counted before anything is sent, and only the confirm button sends it. */

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
const subzoneFocus = { level: 'subzone', id: 's-fields' } as const;
const OK: SaveOutcome = { ok: true, revision: 4, saved: true, change: { added: 1, modified: 0, removed: 0 } };

const makeDirty = async () => {
  const create = within(await screen.findByRole('region', { name: 'Create an entry' }));
  fireEvent.change(create.getByLabelText('Title'), { target: { value: 'Old Mill' } });
  await act(async () => fireEvent.click(create.getByRole('button', { name: 'Create' })));
};
const saveButton = () => screen.getByRole('button', { name: /Save to server/ }) as HTMLButtonElement;
const opened = async (client: ScriptedClient = scriptedClient({ who: WHO.builder() })) => {
  renderEditor(WHO.builder(), { client, focus: subzoneFocus });
  await makeDirty();
  saveButton().focus();
  fireEvent.click(saveButton());
  return screen.findByRole('dialog', { name: 'Save to the shared map' });
};

beforeEach(() => localStorage.clear());

describe('the confirm', () => {
  it('names the world and the revision, counts what changed, and says saving does not publish, with nothing sent yet', async () => {
    const client = scriptedClient({ who: WHO.builder() });
    const dialog = within(await opened(client));
    expect(dialog.getByText('Save your changes as revision 4 of The DSL?')).toBeTruthy();
    expect(dialog.getByText('Changed since you loaded it: 1 room.')).toBeTruthy();
    expect(dialog.getByText(/Everyone who opens this map sees it once it is saved\. Saving does not publish it to the game clients\./)).toBeTruthy();
    expect(client.saves).toEqual([]);
    expect(screen.getByRole('button', { name: 'Save revision 4' })).toBeTruthy();
  });

  it('says it could not itemise the changes, and that all of them are saved, when the comparison cannot say', async () => {
    (diffMap as jest.Mock).mockReturnValue({ ok: false });
    try {
      const dialog = within(await opened());
      expect(dialog.getByText('The changes could not be itemised; all of them are saved.')).toBeTruthy();
    } finally {
      (diffMap as jest.Mock).mockImplementation(jest.requireActual('../service/mapPatch').diffMap);
    }
  });

  it('cancels with nothing sent, and gives the focus back to the Save button', async () => {
    const client = scriptedClient({ who: WHO.builder() });
    const dialog = await opened(client);
    expect(document.activeElement).toBe(dialog); // not the confirm button: Enter must not save by accident
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(saveButton());
    expect(client.saves).toEqual([]);
    expect(screen.getByText(/unsaved changes/)).toBeTruthy();
  });

  it('closes without moving the focus when what had it was not an HTML element (a picture element)', async () => {
    renderEditor(WHO.builder(), { client: scriptedClient({ who: WHO.builder() }), focus: subzoneFocus });
    await makeDirty();
    const picture = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    picture.setAttribute('tabindex', '0');
    document.body.appendChild(picture);
    picture.focus();
    fireEvent.click(saveButton());
    const dialog = await screen.findByRole('dialog', { name: 'Save to the shared map' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).not.toBe(saveButton());
    picture.remove();
  });

  it('closes on Escape, ignores other keys, and keeps Tab inside it', async () => {
    const client = scriptedClient({ who: WHO.builder() });
    const dialog = await opened(client);
    const [confirm, cancel] = [within(dialog).getByRole('button', { name: 'Save revision 4' }), within(dialog).getByRole('button', { name: 'Cancel' })];
    cancel.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(confirm);
    confirm.focus();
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
    expect(client.saves).toEqual([]);
  });

  it('does nothing when the page behind it is clicked (E26)', async () => {
    const client = scriptedClient({ who: WHO.builder() });
    const dialog = await opened(client);
    fireEvent.click(dialog.parentElement as HTMLElement);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(client.saves).toEqual([]);
  });
});

describe('confirming', () => {
  it('sends the save once, then closes and shows the revision', async () => {
    const client = scriptedClient({ who: WHO.builder(), save: () => OK });
    const dialog = await opened(client);
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Save revision 4' })));
    expect(client.saves).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('revision 4'));
  });

  it('shows Saving… with every button off, ignores Tab and Escape, and closes when the attempt is over', async () => {
    const wait = deferred<SaveOutcome>();
    const client = scriptedClient({ who: WHO.builder(), save: () => wait.promise });
    const dialog = await opened(client);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save revision 4' }));
    await within(dialog).findByRole('button', { name: 'Saving…' });
    expect((within(dialog).getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(dialog);
    fireEvent.keyDown(dialog, { key: 'Escape' }); // not while it is sending
    expect(screen.getByRole('dialog')).toBeTruthy();
    await act(async () => wait.resolve(OK));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(client.saves).toHaveLength(1);
  });

  it('closes when the server refuses, and the page says why (nothing was lost)', async () => {
    const client = scriptedClient({ who: WHO.builder(), save: () => ({ ok: false, kind: 'forbidden', status: 403, message: 'That change needs a builder account.', needs: 'builder' }) });
    const dialog = await opened(client);
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Save revision 4' })));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('alert').textContent).toContain('That change needs a builder account. Nothing was lost');
  });
});
