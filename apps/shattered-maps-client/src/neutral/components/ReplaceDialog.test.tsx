import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderEditor } from '../../testing/renderEditor';
import { WHO, WORLDS_LISTED, scriptedClient, type ScriptedClient } from '../../testing/serviceFakes';
import type { Failure, PreviewOutcome, ReplaceOutcome, ReplacePreview } from '../service/serviceClient';

/** Replace from source: managers only, the server's numbers shown before anything is asked, the base revision sent back, a stale base sent to review again. */

const subzoneFocus = { level: 'subzone', id: 's-fields' } as const;

const PREVIEW = (): ReplacePreview => ({
  baseRevision: 3,
  source: { areas: 5, rooms: 40 },
  current: { areas: 4, rooms: 38 },
  withheld: ['arkane_a.are'],
  added: { total: 25, byKind: { room: 20, area: 1, link: 4 }, examples: Array.from({ length: 20 }, (_, i) => ({ kind: 'room', id: `r-new-${i}` })) },
  modified: { total: 2, byKind: { room: 1, 'typed-link': 1, widget: 0 }, examples: [{ kind: 'room', id: 'r-gate' }, { kind: 'typed-link', id: 't-1' }] },
  removed: { total: 0, byKind: {}, examples: [] },
  arrangedLost: 7,
  logKept: 1,
  flags: { open: 3, kept: 1, closing: 2, closingList: [{ id: 'f1', target: { kind: 'room', id: 'r-gate' } }, { id: 'f2', target: { kind: 'link', id: 'l-x' } }, { id: 'f3', target: { kind: 'room', id: 'r-mine' } }] },
});
const QUIET = (): ReplacePreview => ({
  baseRevision: 3,
  source: { areas: 1, rooms: 1 },
  current: { areas: 1, rooms: 1 },
  withheld: ['a.are', 'b.are'],
  added: { total: 0, byKind: {}, examples: [] },
  modified: { total: 0, byKind: {}, examples: [] },
  removed: { total: 1, byKind: { widget: 1 }, examples: [{ kind: 'widget', id: 'w-1' }] },
  arrangedLost: 1,
  logKept: 0,
  flags: { open: 1, kept: 1, closing: 0, closingList: [] },
});
const NOTHING = (): ReplacePreview => ({ ...QUIET(), withheld: [], removed: { total: 0, byKind: {}, examples: [] }, arrangedLost: 0 });

const ok = (preview: ReplacePreview): PreviewOutcome => ({ ok: true, preview });
const refusal = (over: Partial<Failure>): Failure => ({ ok: false, kind: 'error', status: 500, message: 'Something went wrong.', ...over });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
const manager = (opts: Parameters<typeof scriptedClient>[0] = {}): ScriptedClient => scriptedClient({ who: WHO.manager(), preview: ok(PREVIEW()), ...opts });

const entry = () => screen.findByRole('button', { name: /Replace from source/ });
const opened = async () => {
  const button = await entry();
  button.focus(); // a click focuses the button in a browser; the dialog hands the focus back to it
  fireEvent.click(button);
  return screen.findByRole('dialog', { name: 'Replace The DSL from its source' });
};
const readyDialog = async () => {
  const dialog = await opened();
  await within(dialog).findByRole('button', { name: 'Replace the shared map' });
  return within(dialog);
};
const makeDirty = async () => {
  const create = within(await screen.findByRole('region', { name: 'Create an entry' }));
  fireEvent.change(create.getByLabelText('Title'), { target: { value: 'Old Mill' } });
  await act(async () => fireEvent.click(create.getByRole('button', { name: 'Create' })));
};

beforeEach(() => localStorage.clear());

describe('who is offered it', () => {
  it.each([
    ['a viewer', WHO.anonymous()],
    ['an account with no role', WHO.noRole()],
    ['a trusted account', WHO.trusted()],
    ['a builder', WHO.builder()],
  ])('is not offered to %s', async (_name, who) => {
    renderEditor(who);
    await screen.findByRole('group', { name: 'Arrange' });
    expect(screen.queryByRole('button', { name: /Replace from source/ })).toBeNull();
  });

  it('is offered to a manager, and asks nothing of the source until it is opened', async () => {
    const { client } = renderEditor(WHO.manager(), { client: manager() });
    expect(await entry()).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(client.sourceCalls).toEqual([]);
  });
});

describe('what the preview shows', () => {
  it('names the world by its id when the list from the server does not have it', async () => {
    renderEditor(WHO.manager(), { client: manager(), worlds: [WORLDS_LISTED()[1]] });
    fireEvent.click(await entry());
    expect(await screen.findByRole('dialog', { name: 'Replace dsl from its source' })).toBeTruthy();
  });

  it('shows exactly the numbers the server gave, with the lists, the flags that close by name and the files left out', async () => {
    renderEditor(WHO.manager(), { client: manager() });
    const dialog = await readyDialog();
    expect(dialog.getByText(/Source: 5 areas, 40 rooms\. Shared map now \(revision 3\): 4 areas, 38 rooms\./)).toBeTruthy();
    expect(dialog.getByText('1 file is left out on purpose: arkane_a.are.')).toBeTruthy();
    expect(dialog.getByRole('heading', { name: 'Added from the source: 25' })).toBeTruthy();
    expect(dialog.getByText(/20 rooms, 4 exits, 1 area\./)).toBeTruthy();
    const added = dialog.getByRole('list', { name: 'Added from the source, the first 20' });
    expect(within(added).getAllByRole('listitem')).toHaveLength(21);
    expect(within(added).getByText('and 5 more')).toBeTruthy();
    expect(dialog.getByRole('heading', { name: 'Set back to the source: 2' })).toBeTruthy();
    expect(dialog.getByText(/1 room, 1 typed link\./)).toBeTruthy();
    expect(dialog.getByRole('heading', { name: 'Lost: none' })).toBeTruthy();
    expect(dialog.getByText("7 hand-placed positions reset to the source's.")).toBeTruthy();
    expect(dialog.getByText('The review log keeps its 1 decision.')).toBeTruthy();
    expect(dialog.getByText(/3 open flags: 1 kept open, 2 closed as dismissed with the note "replaced from source"\./)).toBeTruthy();
    const closing = within(dialog.getByRole('list', { name: 'Flags that close' }));
    expect(closing.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['The Gate', 'exit l-x', 'room r-mine']);
  });

  it('words the small numbers in the singular, a kind it does not know as it came, and a preview with nothing to lose', async () => {
    renderEditor(WHO.manager(), { client: manager({ preview: ok(QUIET()) }) });
    const dialog = await readyDialog();
    expect(dialog.getByText('2 files are left out on purpose: a.are, b.are.')).toBeTruthy();
    expect(dialog.getByRole('heading', { name: 'Lost: 1' })).toBeTruthy();
    expect(dialog.getByText(/1 widget\./)).toBeTruthy();
    expect(dialog.getByText('1 hand-placed position reset to the source\'s.')).toBeTruthy();
    expect(dialog.getByText('The review log keeps its 0 decisions.')).toBeTruthy();
    expect(dialog.getByText(/1 open flag: 1 kept open, 0 closed/)).toBeTruthy();
    expect(dialog.queryByRole('list', { name: 'Flags that close' })).toBeNull();
    expect(dialog.getByRole('heading', { name: 'Added from the source: none' })).toBeTruthy();
  });

  it('says when no position is reset and nothing is left out', async () => {
    renderEditor(WHO.manager(), { client: manager({ preview: ok(NOTHING()) }) });
    const dialog = await readyDialog();
    expect(dialog.getByText('No hand-placed positions are reset.')).toBeTruthy();
    expect(dialog.queryByText(/left out on purpose/)).toBeNull();
  });

  it('says what the source cannot give instead of a preview, and offers no Replace', async () => {
    const client = manager({ preview: refusal({ kind: 'unavailable', status: 503, code: 'source-not-configured', message: 'This server has no source set up for this world.' }) });
    renderEditor(WHO.manager(), { client });
    const dialog = within(await opened());
    expect((await dialog.findByRole('alert')).textContent).toBe('This server has no source set up for this world.');
    expect(dialog.queryByRole('button', { name: 'Replace the shared map' })).toBeNull();
    fireEvent.click(dialog.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(client.sourceCalls).toEqual(['preview:dsl', 'preview:dsl']));
    fireEvent.click(await dialog.findByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('turns the page into the viewer\'s when the sign-in ended while the preview was read', async () => {
    const { onWho } = renderEditor(WHO.manager(), { client: manager({ preview: refusal({ kind: 'unauthorized', status: 401, message: 'Sign in.' }) }) });
    await opened();
    await waitFor(() => expect(onWho).toHaveBeenCalledTimes(1));
    expect(onWho.mock.calls[0][0]).toMatchObject({ signedIn: false });
  });
});

describe('confirming', () => {
  it('sends the revision the preview was made at, closes, and shows the new copy with a note about the flags it closed', async () => {
    const client = manager();
    renderEditor(WHO.manager(), { client });
    const dialog = await readyDialog();
    client.shared = { ...client.shared, revision: 4 };
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Replace the shared map' })));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(client.sourceCalls).toEqual(['preview:dsl', 'replace:dsl:3']);
    expect(await screen.findByText('Replaced from source as revision 4: 2 areas, 4 rooms. 1 flag was closed.')).toBeTruthy();
    expect(screen.getByText(/Shared map r4$/)).toBeTruthy();
    expect(client.loads).toBe(1);
    expect(client.flagCalls.filter((c) => c === 'list:dsl:open').length).toBeGreaterThanOrEqual(2);
  });

  it('counts the flags it closed in the plural', async () => {
    const { added, modified, removed, arrangedLost, logKept, flags } = PREVIEW();
    const client = manager({ replace: { ok: true, result: { revision: 4, savedAt: null, counts: { areas: 3, rooms: 9 }, withheld: [], added, modified, removed, arrangedLost, logKept, flags } } });
    renderEditor(WHO.manager(), { client });
    const dialog = await readyDialog();
    client.shared = { ...client.shared, revision: 4 };
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Replace the shared map' })));
    expect(await screen.findByText('Replaced from source as revision 4: 3 areas, 9 rooms. 2 flags were closed.')).toBeTruthy();
  });

  it('keeps the dialog on its Replacing state, disabled, until the server answers; Escape does not close it then', async () => {
    const pending = deferred<ReplaceOutcome>();
    const client = manager({ replace: () => pending.promise });
    renderEditor(WHO.manager(), { client });
    const dialog = await readyDialog();
    fireEvent.click(dialog.getByRole('button', { name: 'Replace the shared map' }));
    const button = await dialog.findByRole('button', { name: 'Replacing…' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect((dialog.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    client.shared = { ...client.shared, revision: 4 };
    await act(async () => pending.resolve({ ok: true, result: { revision: 4, savedAt: null, counts: { areas: 1, rooms: 1 }, withheld: [], added: PREVIEW().added, modified: PREVIEW().modified, removed: PREVIEW().removed, arrangedLost: 0, logKept: 0, flags: { open: 0, kept: 0, closing: 0, closingList: [] } } }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Replaced from source as revision 4: 1 area, 1 room.')).toBeTruthy();
  });

  it('refuses a stale base, says nothing was replaced, and on "Review again" reads the new numbers before anything else is asked', async () => {
    const client = manager({ replace: refusal({ kind: 'stale', status: 409, code: 'stale-revision', revision: 9, message: 'The shared map changed.' }) });
    renderEditor(WHO.manager(), { client });
    const dialog = await readyDialog();
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Replace the shared map' })));
    const alert = await dialog.findByRole('alert');
    expect(alert.textContent).toBe('The shared map changed while you were looking (it is now revision 9). Nothing was replaced. Review the new numbers before you decide.');
    expect(dialog.queryByRole('button', { name: 'Replace the shared map' })).toBeNull();
    expect(client.loads).toBe(0);
    fireEvent.click(dialog.getByRole('button', { name: 'Review again' }));
    await dialog.findByRole('button', { name: 'Replace the shared map' });
    expect(client.sourceCalls).toEqual(['preview:dsl', 'replace:dsl:3', 'preview:dsl']);
  });

  it('words a stale base without a revision, too', async () => {
    renderEditor(WHO.manager(), { client: manager({ replace: refusal({ kind: 'stale', status: 409, code: 'stale-revision', message: 'x' }) }) });
    const dialog = await readyDialog();
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Replace the shared map' })));
    expect((await dialog.findByRole('alert')).textContent).toBe('The shared map changed while you were looking. Nothing was replaced. Review the new numbers before you decide.');
  });

  it('shows the server\'s own words for any other refusal and offers to try again or close', async () => {
    const client = manager({ replace: refusal({ kind: 'unavailable', status: 502, code: 'source-unreadable', message: 'The source could not be read.' }) });
    renderEditor(WHO.manager(), { client });
    const dialog = await readyDialog();
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Replace the shared map' })));
    expect((await dialog.findByRole('alert')).textContent).toBe('The source could not be read.');
    expect(dialog.getByRole('button', { name: 'Try again' })).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so when the replace worked but the new copy could not be loaded', async () => {
    const client = manager({ loadFails: 'The server did not answer.' });
    renderEditor(WHO.manager(), { client });
    const dialog = await readyDialog();
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Replace the shared map' })));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('The map was replaced from its source as revision 4, but the new copy could not be loaded: The server did not answer. Use Reload from server.')).toBeTruthy();
  });

  it('turns the page into the viewer\'s when the sign-in ended at the confirm', async () => {
    const { onWho } = renderEditor(WHO.manager(), { client: manager({ replace: refusal({ kind: 'unauthorized', status: 401, message: 'Sign in.' }) }) });
    const dialog = await readyDialog();
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Replace the shared map' })));
    await waitFor(() => expect(onWho).toHaveBeenCalledTimes(1));
  });
});

describe('leaving without replacing', () => {
  it('Cancel asks nothing more of the server and puts the focus back on the button that opened it', async () => {
    const client = manager();
    renderEditor(WHO.manager(), { client });
    const opener = await entry();
    const dialog = await readyDialog();
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(client.sourceCalls).toEqual(['preview:dsl']);
    expect(document.activeElement).toBe(opener);
  });

  it('leaves the focus alone when what held it was not an HTML element', async () => {
    renderEditor(WHO.manager(), { client: manager() });
    const mark = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    mark.setAttribute('tabindex', '0');
    document.body.appendChild(mark);
    mark.focus();
    fireEvent.click(await entry());
    const dialog = await screen.findByRole('dialog');
    expect(document.activeElement).toBe(dialog);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).not.toBe(dialog);
    mark.remove();
  });

  it('Escape closes it', async () => {
    const client = manager();
    renderEditor(WHO.manager(), { client });
    await readyDialog();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(client.sourceCalls).toEqual(['preview:dsl']);
  });

  it('drops a preview that arrives after the dialog was closed', async () => {
    const pending = deferred<PreviewOutcome>();
    const client = manager({ preview: () => pending.promise });
    renderEditor(WHO.manager(), { client });
    const dialog = within(await opened());
    expect(dialog.getByRole('status').textContent).toBe('Reading the source…');
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    await act(async () => pending.resolve(ok(PREVIEW())));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('unsaved work', () => {
  it('warns about it, keeps it as a draft that cannot be put back over the new copy, and does not warn when there is none', async () => {
    const client = manager();
    renderEditor(WHO.manager(), { client, focus: subzoneFocus });
    const clean = await readyDialog();
    expect(clean.queryByText(/You have unsaved changes here/)).toBeNull();
    fireEvent.click(clean.getByRole('button', { name: 'Cancel' }));

    await makeDirty();
    const dialog = await readyDialog();
    expect(dialog.getByText(/You have unsaved changes here\. They stay in this browser as a draft/)).toBeTruthy();
    client.shared = { ...client.shared, revision: 4 };
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Replace the shared map' })));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(localStorage.getItem('shatteredmaps.service.draft.dsl')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /Restore/ })).toBeNull();
    expect(screen.queryByText(/unsaved changes/)).toBeNull();
  });

  it('refuses to start while a save is still running, and the entry is off meanwhile', async () => {
    const pending = deferred<{ ok: true; revision: number; saved: boolean; change: { added: number; modified: number; removed: number } }>();
    const client = manager({ save: () => pending.promise });
    renderEditor(WHO.manager(), { client, focus: subzoneFocus });
    await makeDirty();
    const dialog = await readyDialog();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Save to server/ })));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Save revision \d+$/ })));
    await waitFor(() => expect((screen.getByRole('button', { name: /Replace from source/ }) as HTMLButtonElement).disabled).toBe(true));
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Replace the shared map' })));
    expect((await dialog.findByRole('alert')).textContent).toBe('A save or load is still running here. Wait for it to finish, then try again.');
    expect(client.sourceCalls).toEqual(['preview:dsl']);
    await act(async () => pending.resolve({ ok: true, revision: 4, saved: true, change: { added: 1, modified: 0, removed: 0 } }));
  });
});

describe('the keyboard', () => {
  it('keeps Tab inside the dialog, wrapping from the last control to the first and back', async () => {
    renderEditor(WHO.manager(), { client: manager() });
    await readyDialog();
    const box = screen.getByRole('dialog');
    const items = Array.from(box.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]'));
    const first = items[0];
    const last = items[items.length - 1];
    expect(first.tagName).toBe('UL');
    expect(last.textContent).toBe('Cancel');
    last.focus();
    expect(fireEvent.keyDown(last, { key: 'Tab' })).toBe(false);
    expect(document.activeElement).toBe(first);
    expect(fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(last);
    box.focus();
    expect(fireEvent.keyDown(box, { key: 'Tab', shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(last);
    // in the middle, and for other keys, the browser's own movement is left alone
    first.focus();
    expect(fireEvent.keyDown(first, { key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(first, { key: 'a' })).toBe(true);
  });

  it('holds the focus on the dialog itself when nothing in it can be reached', async () => {
    const pending = deferred<ReplaceOutcome>();
    renderEditor(WHO.manager(), { client: manager({ preview: ok(NOTHING()), replace: () => pending.promise }) });
    const dialog = await readyDialog();
    fireEvent.click(dialog.getByRole('button', { name: 'Replace the shared map' }));
    await dialog.findByRole('button', { name: 'Replacing…' });
    const box = screen.getByRole('dialog');
    expect(fireEvent.keyDown(box, { key: 'Tab' })).toBe(false);
    expect(document.activeElement).toBe(box);
    await act(async () => pending.resolve(refusal({ message: 'Stopped.' })));
  });
});
