import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { downloadText } from '../fileio';
import { installPointerEvent } from '../../testing/pointerEvent';
import { WHO, goldenShared, scriptedClient, type ScriptedClient } from '../../testing/serviceFakes';
import ServiceGate from './ServiceGate';
import { LEGACY_DRAFT_KEY, draftKey, writeDraft, type Draft } from './draft';
import type { SaveOutcome, WhoAmI } from './serviceClient';
import { AUDITED_KEY } from '../persist';

jest.mock('../fileio', () => ({ ...jest.requireActual('../fileio'), downloadText: jest.fn() }));

const DRAFT_KEY = draftKey('dsl');

/**
 * The Mapper on the editor host, end to end with a scripted server: who may do what (E18, GATE-01 courtesy), saving with the base
 * revision, a stale save, a sign-in that ran out, unsaved work kept across a reload (E22), and the hosts with no server (E21, E31).
 * Controls are found by role and state (attribute-based, E33), never by colour or position.
 */

beforeAll(installPointerEvent);
beforeEach(() => {
  localStorage.clear();
  (downloadText as jest.Mock).mockClear();
});

const UNSAVED = /Shared map r\d+ · unsaved changes/;
const press = async (name: RegExp | string): Promise<void> => {
  await act(async () => {
    fireEvent.click(button(name));
  });
};
/** Save to server asks first: press it, then confirm. */
const save = async (): Promise<void> => {
  await press(/Save to server/);
  await press(/^Save revision \d+$/);
};
const button = (name: RegExp | string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const ready = async () => screen.findByRole('group', { name: 'Arrange' });
const dragFields = (dx: number, dy: number): void => {
  const box = document.querySelector('[data-area="a-fields"]') as Element;
  const picture = document.querySelector('[aria-label^="Map picture"]') as HTMLElement;
  fireEvent.pointerDown(box, { clientX: 100, clientY: 100, pointerId: 1, button: 0, isPrimary: true });
  fireEvent.pointerMove(picture, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1 });
  fireEvent.pointerUp(picture, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1 });
};

/** Renders the gate, with a way to say what the server says about the account next (`onWho` comes back through it). */
function open(who: WhoAmI | null, client: ScriptedClient = scriptedClient({ who })) {
  render(<ServiceGate client={client} />);
  return client;
}

describe('hosts with no map server (E21, E31)', () => {
  it('shows the browser-only Mapper at once when there is no fetch or no client', () => {
    render(<ServiceGate client={null} />);
    expect(screen.getByRole('heading', { name: 'The audited file is empty' })).toBeTruthy();
    expect(screen.getByLabelText('Open the audited file')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Account' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Save to server/ })).toBeNull();
  });

  it('shows the browser-only Mapper when the origin answers but is not the map server, with no sign-in anywhere', async () => {
    open(null);
    expect(await screen.findByRole('heading', { name: 'The audited file is empty' })).toBeTruthy();
    expect(screen.queryByText(/Sign in/)).toBeNull();
    expect(screen.queryByRole('group', { name: 'Account' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Empty audited file' })).toBeTruthy();
  });
});

describe('loading the shared map', () => {
  it('says it is loading, then shows the shared map', async () => {
    const client = open(WHO.anonymous());
    expect(screen.getByRole('status').textContent).toBe('Loading the map…');
    await ready();
    expect(screen.getByRole('heading', { name: /Greenmarch/ })).toBeTruthy();
    expect(client.loadedWorlds).toEqual(['dsl']); // until the world home exists, the DSL's world is the one that opens
  });

  it('says why the shared map could not be loaded, and tries again on request', async () => {
    const client = scriptedClient({ who: WHO.anonymous() });
    const real = client.load;
    let first = true;
    client.load = async (world) => {
      if (first) {
        first = false;
        return { ok: false, message: 'The shared map could not be reached.' };
      }
      return real(world);
    };
    render(<ServiceGate client={client} />);
    expect((await screen.findByRole('alert')).textContent).toContain('The shared map could not be reached.');
    await press('Try again');
    await ready();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not touch the browser-only copy of the audited file', async () => {
    open(WHO.anonymous());
    await ready();
    expect(localStorage.getItem(AUDITED_KEY)).toBeNull();
  });
});

describe('what each kind of visitor can do (E18)', () => {
  it('a viewer can look but not arrange, edit or save, and is offered the sign-in', async () => {
    open(WHO.anonymous());
    await ready();
    expect(button(/^Arrange$/).disabled).toBe(true);
    expect(screen.getByText('Sign in to arrange the map.')).toBeTruthy();
    expect(button(/Save to server/).disabled).toBe(true);
    expect(button(/Save to server/).title).toMatch(/Sign in to edit rooms and links/);
    expect((screen.getByRole('link', { name: 'Sign in' }) as HTMLAnchorElement).getAttribute('href')).toBe('/api/sso/start');
    expect(screen.getByText('View only')).toBeTruthy();
    expect(screen.getByText('Sign in to edit rooms and links.')).toBeTruthy(); // said once, above the panels that are switched off
    expect(screen.getByLabelText('Note for the change').matches(':disabled')).toBe(true); // switched off by the fieldset around the panel
    expect(screen.getByText(/in the shared map\. Changes are kept once you Save to server\./)).toBeTruthy();
    expect(screen.queryByLabelText('Open the audited file')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Empty audited file' })).toBeNull();
    expect((screen.getByRole('region', { name: 'Layout files' }).closest('fieldset') as HTMLFieldSetElement).disabled).toBe(true);
  });

  it('a signed-in account with no role is told it can only look, and has no sign-in link', async () => {
    open(WHO.noRole());
    await ready();
    expect(button(/^Arrange$/).disabled).toBe(true);
    expect(screen.getAllByText('Your account can look at the map but not change it.')).toHaveLength(2); // beside Arrange, and above the side panels
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
    expect(within(screen.getByRole('group', { name: 'Account' })).getByText('test-viewer')).toBeTruthy();
  });

  it('shows no sign-in link when the server has none to offer, and says the map can only be looked at', async () => {
    open(WHO.anonymousNoSignIn());
    await ready();
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
    expect(screen.getAllByText(/Signing in is not set up on this server/).length).toBeGreaterThan(0);
  });

  it('a trusted account can arrange and edit, and the layout panels are open', async () => {
    open(WHO.trusted());
    await ready();
    expect(button(/^Arrange$/).disabled).toBe(false);
    expect(screen.getByLabelText('Note for the change').matches(':disabled')).toBe(false);
    expect(screen.queryByText(/^Sign in to |^Your account /)).toBeNull();
    expect((screen.getByRole('region', { name: 'Layout files' }).closest('fieldset') as HTMLFieldSetElement).disabled).toBe(false);
    expect(within(screen.getByRole('group', { name: 'Account' })).getByText('(trusted)')).toBeTruthy();
  });

  it('a builder account has the same controls open', async () => {
    open(WHO.builder());
    await ready();
    expect(button(/^Arrange$/).disabled).toBe(false);
    expect(within(screen.getByRole('group', { name: 'Account' })).getByText('(builder)')).toBeTruthy();
  });

  it('says so when the sign-in service or the role file is not available, and changes nothing meanwhile', async () => {
    open({ ...WHO.trusted(), can: { ...WHO.anonymous().can }, hubUnavailable: true });
    await ready();
    expect(button(/^Arrange$/).disabled).toBe(true);
    expect(screen.getAllByText(/sign-in service/).length).toBeGreaterThan(0);
  });

  it('says so when the role file cannot be read', async () => {
    open({ ...WHO.trusted(), can: { ...WHO.anonymous().can }, rolesLocked: true });
    await ready();
    expect(screen.getAllByText(/cannot read its list|could not be read/).length).toBeGreaterThan(0);
  });
});

describe('arranging and saving', () => {
  it('shows nothing unsaved at first, and Save waits for a change', async () => {
    open(WHO.trusted());
    await ready();
    expect(screen.getByText(/Shared map r3$/)).toBeTruthy();
    expect(button(/Save to server/).disabled).toBe(true);
    expect(button(/Save to server/).title).toMatch(/nothing to save/);
  });

  it('a move makes it unsaved; Save sends the base revision and the arranged map, then the revision moves on and the draft is gone', async () => {
    const client = open(WHO.trusted());
    await ready();
    fireEvent.click(button(/^Arrange$/));
    dragFields(48, 32);
    await waitFor(() => expect(screen.getByText(UNSAVED)).toBeTruthy());
    expect(button(/Save to server/).disabled).toBe(false);

    await save();
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Saved to the server as revision 4.'));
    expect(client.saves).toHaveLength(1);
    expect(client.saves[0].baseRevision).toBe(3);
    expect(Object.keys(client.saves[0].arranged.areas)).toEqual(['a-fields']);
    expect(client.saves[0].map.continents[0].areas.find((a) => a.id === 'a-fields')?.placement).toMatchObject({ x: 3, y: 2 });
    expect(screen.getByText(/Shared map r4$/)).toBeTruthy();
    expect(screen.queryByText(UNSAVED)).toBeNull();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(button(/Save to server/).disabled).toBe(true);
  });

  it('says "nothing was stored" when the server already had exactly this', async () => {
    open(WHO.trusted(), scriptedClient({ who: WHO.trusted(), save: () => ({ ok: true, revision: 3, saved: false, change: { added: 0, modified: 0, removed: 0 } }) }));
    await ready();
    fireEvent.click(button(/^Arrange$/));
    dragFields(48, 32);
    await waitFor(() => expect(button(/Save to server/).disabled).toBe(false));
    await save();
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('already had exactly this'));
  });

  it('keeps the draft while there are unsaved changes, after the pause', async () => {
    jest.useFakeTimers();
    try {
      open(WHO.trusted());
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10);
      });
      fireEvent.click(button(/^Arrange$/));
      dragFields(48, 32);
      expect(localStorage.getItem(DRAFT_KEY)).toBeNull(); // not on every step of a drag
      await act(async () => {
        await jest.advanceTimersByTimeAsync(700);
      });
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Draft;
      expect(draft.baseRevision).toBe(3);
      expect(Object.keys(draft.arranged.areas)).toEqual(['a-fields']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('writes the draft at once when the page is being left', async () => {
    open(WHO.trusted());
    await ready();
    fireEvent.click(button(/^Arrange$/));
    dragFields(48, 32);
    await waitFor(() => expect(screen.getByText(UNSAVED)).toBeTruthy());
    fireEvent(window, new Event('pagehide'));
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')).toMatchObject({ baseRevision: 3 });
  });

  it('says so when the browser will not keep the draft', async () => {
    open(WHO.trusted());
    await ready();
    fireEvent.click(button(/^Arrange$/));
    dragFields(48, 32);
    await waitFor(() => expect(screen.getByText(UNSAVED)).toBeTruthy());
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('would not keep a copy of your unsaved changes'), { timeout: 3000 });
    } finally {
      spy.mockRestore();
    }
  });

  describe('when the save is refused', () => {
    const arrangeAndSave = async (outcome: () => SaveOutcome | Promise<SaveOutcome>, who: WhoAmI = WHO.trusted()) => {
      const client = open(who, scriptedClient({ who, save: outcome }));
      await ready();
      fireEvent.click(button(/^Arrange$/));
      dragFields(48, 32);
      await waitFor(() => expect(button(/Save to server/).disabled).toBe(false));
      await save();
      return client;
    };

    it('a stale save keeps the work on screen and in a draft, and says what to do (409)', async () => {
      await arrangeAndSave(() => ({ ok: false, kind: 'stale', status: 409, message: 'The map changed.', revision: 5 }));
      await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Somebody saved the map since you loaded it'));
      expect(screen.getByText(UNSAVED)).toBeTruthy();
      expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')).toMatchObject({ baseRevision: 3 });
    });

    it('a sign-in that ran out turns the page into the viewer’s, keeps the draft, and offers the sign-in (401)', async () => {
      await arrangeAndSave(() => ({ ok: false, kind: 'unauthorized', status: 401, message: 'Sign in.' }));
      await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Your sign-in ended'));
      expect(screen.getByRole('link', { name: 'Sign in' })).toBeTruthy();
      expect(button(/^Arrange$/).disabled).toBe(true);
      expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')).toMatchObject({ baseRevision: 3 });
    });

    it('a network failure says the work is kept', async () => {
      await arrangeAndSave(() => ({ ok: false, kind: 'network', status: 0, message: 'The server could not be reached. Your changes are kept in this browser.' }));
      await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Your changes are kept in this browser'));
      expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull();
    });

    it('any other refusal shows the server’s words and says nothing was lost (403, 422, 413)', async () => {
      await arrangeAndSave(() => ({ ok: false, kind: 'forbidden', status: 403, message: 'That change needs a builder account.', needs: 'builder' }));
      await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('That change needs a builder account. Nothing was lost'));
      expect(screen.getByText(UNSAVED)).toBeTruthy();
    });

    it('can be saved again once the Saving state is over (no double save while one is running)', async () => {
      let release: (o: SaveOutcome) => void = () => undefined;
      const client = await arrangeAndSave(() => new Promise<SaveOutcome>((r) => (release = r)));
      // the file bar's button and the dialog's confirm button both say Saving… and are both off
      await waitFor(() => expect(screen.getAllByRole('button', { name: /Saving…/ }).map((b) => (b as HTMLButtonElement).disabled)).toEqual([true, true]));
      for (const busy of screen.getAllByRole('button', { name: /Saving…/ })) await act(async () => fireEvent.click(busy));
      expect(client.saves).toHaveLength(1);
      await act(async () => release({ ok: true, revision: 4, saved: true, change: { added: 0, modified: 1, removed: 0 } }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull()); // the dialog closes once the attempt is over
      await waitFor(() => expect(screen.getByRole('status').textContent).toContain('revision 4'));
    });
  });
});

describe('free placement: the switch and the host flag (E7, E8, E9, E10, E11)', () => {
  const free = (who: WhoAmI = WHO.trusted()): WhoAmI => ({ ...who, freePlacement: true });
  const landsGroup = () => screen.queryByRole('group', { name: 'A drop lands' });
  const dragWith = (dx: number, dy: number, extra: Record<string, unknown> = {}): void => {
    const box = document.querySelector('[data-area="a-fields"]') as Element;
    const picture = document.querySelector('[aria-label^="Map picture"]') as HTMLElement;
    fireEvent.pointerDown(box, { clientX: 100, clientY: 100, pointerId: 1, button: 0, isPrimary: true, ...extra });
    fireEvent.pointerMove(picture, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1, ...extra });
    fireEvent.pointerUp(picture, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1, ...extra });
  };
  const placementOfFields = (client: ScriptedClient) => client.saves[0].map.continents[0].areas.find((a) => a.id === 'a-fields')?.placement;

  it('shows no switch and snaps every drop, Alt held or not, when the host does not allow free placement', async () => {
    const client = open(WHO.trusted());
    await ready();
    fireEvent.click(button(/^Arrange$/));
    expect(landsGroup()).toBeNull();
    expect(screen.getByText('Snaps to whole cells')).toBeTruthy();
    dragWith(24, 8, { altKey: true });
    await waitFor(() => expect(screen.getByText(UNSAVED)).toBeTruthy());
    await save();
    await waitFor(() => expect(client.saves).toHaveLength(1));
    expect(placementOfFields(client)).toMatchObject({ x: 2, y: 1 });
  });

  it('shows the switch with the flag on, snap pressed first, and a free drop lands between cells and is saved so', async () => {
    const client = open(free());
    await ready();
    fireEvent.click(button(/^Arrange$/));
    expect(landsGroup()).not.toBeNull();
    expect(button(/Snap to cells/).getAttribute('aria-pressed')).toBe('true');
    await press(/^Free$/);
    expect(button(/^Free$/).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Lands between cells')).toBeTruthy();
    dragWith(24, 8);
    await waitFor(() => expect(screen.getByText(UNSAVED)).toBeTruthy());
    expect(screen.getByRole('status').textContent).toContain('Moved 1 area.');
    await save();
    await waitFor(() => expect(client.saves).toHaveLength(1));
    expect(placementOfFields(client)).toMatchObject({ x: 1.5, y: 0.5 });
  });

  it('lands a single drop free with Alt held, with the snap way chosen, and snaps the next without it (E8)', async () => {
    const client = open(free());
    await ready();
    fireEvent.click(button(/^Arrange$/));
    dragWith(24, 8, { altKey: true });
    await waitFor(() => expect(screen.getByText(UNSAVED)).toBeTruthy());
    await save();
    await waitFor(() => expect(client.saves).toHaveLength(1));
    expect(placementOfFields(client)).toMatchObject({ x: 1.5, y: 0.5 });
    dragWith(24, 8); // the area is at 1.5, 0.5 now: 1.5 and 0.5 cells more is the point 3, 1, which is a whole cell
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Moved 1 area.'));
    await save();
    await waitFor(() => expect(client.saves).toHaveLength(2));
    expect(client.saves[1].map.continents[0].areas.find((a) => a.id === 'a-fields')?.placement).toMatchObject({ x: 3, y: 1 });
  });

  it('keeps the chosen way in its own browser key: free is stored, snap removes the key, and no draft or view key carries it (E9, E10)', async () => {
    open(free());
    await ready();
    fireEvent.click(button(/^Arrange$/));
    await press(/^Free$/);
    expect(localStorage.getItem('shatteredmaps.placement')).toBe('free');
    expect(localStorage.getItem('shatteredmaps.view')).toBeNull();
    await press(/Snap to cells/);
    expect(localStorage.getItem('shatteredmaps.placement')).toBeNull();
  });

  it('opens in the way that was chosen last time, in any world, but only where the host allows it (E9, E10, E11)', async () => {
    localStorage.setItem('shatteredmaps.placement', 'free');
    const client = open(free());
    await ready();
    fireEvent.click(button(/^Arrange$/));
    expect(button(/^Free$/).getAttribute('aria-pressed')).toBe('true');
    dragWith(24, 8);
    await waitFor(() => expect(screen.getByText(UNSAVED)).toBeTruthy());
    await save();
    await waitFor(() => expect(client.saves).toHaveLength(1));
    expect(placementOfFields(client)).toMatchObject({ x: 1.5, y: 0.5 });
  });

  it('ignores a stored free choice when the host does not allow it: no switch, the drop snaps', async () => {
    localStorage.setItem('shatteredmaps.placement', 'free');
    const client = open(WHO.trusted());
    await ready();
    fireEvent.click(button(/^Arrange$/));
    expect(landsGroup()).toBeNull();
    dragWith(24, 8);
    await waitFor(() => expect(screen.getByText(UNSAVED)).toBeTruthy());
    await save();
    await waitFor(() => expect(client.saves).toHaveLength(1));
    expect(placementOfFields(client)).toMatchObject({ x: 2, y: 1 });
  });
});

describe('reloading the shared map', () => {
  it('loads the new copy at once when nothing is unsaved', async () => {
    const client = open(WHO.trusted());
    await ready();
    client.shared = { ...goldenShared(), revision: 6 };
    await press('Reload from server');
    await waitFor(() => expect(screen.getByText(/Shared map r6$/)).toBeTruthy());
    expect(screen.getByRole('status').textContent).toContain('Loaded revision 6');
    expect(client.loads).toBe(2);
  });

  it('asks first when there are unsaved changes, and does nothing if the answer is no', async () => {
    const client = open(WHO.trusted());
    await ready();
    fireEvent.click(button(/^Arrange$/));
    dragFields(48, 32);
    await waitFor(() => expect(screen.getByText(UNSAVED)).toBeTruthy());
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    await press('Reload from server');
    expect(confirm).toHaveBeenCalled();
    expect(client.loads).toBe(1);
    expect(screen.getByText(UNSAVED)).toBeTruthy();
    confirm.mockRestore();
  });

  it('keeps the unsaved work as a draft that can only be downloaded or discarded once the map has moved on', async () => {
    const client = open(WHO.trusted());
    await ready();
    fireEvent.click(button(/^Arrange$/));
    dragFields(48, 32);
    await waitFor(() => expect(screen.getByText(UNSAVED)).toBeTruthy());
    client.shared = { ...goldenShared(), revision: 5 };
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    await press('Reload from server');
    confirm.mockRestore();
    await waitFor(() => expect(screen.getByText(/the shared map has changed since/)).toBeTruthy());
    expect(screen.queryByRole('button', { name: /Restore my unsaved work/ })).toBeNull();
    fireEvent.click(button('Download it'));
    expect(downloadText).toHaveBeenCalledTimes(1);
    expect((downloadText as jest.Mock).mock.calls[0][0]).toMatch(/^map-editor-draft-dsl-\d{4}-\d{2}-\d{2}\.json$/);
    fireEvent.click(button('Discard it'));
    expect(screen.queryByText(/the shared map has changed since/)).toBeNull();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('says why when the reload fails, and keeps the page as it was', async () => {
    const client = open(WHO.trusted());
    await ready();
    client.load = async () => ({ ok: false, message: 'The shared map could not be reached.' });
    await press('Reload from server');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('could not be reached'));
    expect(screen.getByText(/Shared map r3$/)).toBeTruthy();
  });
});

describe('unsaved work from an earlier visit (E22)', () => {
  const stored = (baseRevision: number): void => {
    const s = goldenShared();
    const moved = { ...s.map, continents: s.map.continents.map((c) => ({ ...c, areas: c.areas.map((a) => (a.id === 'a-fields' ? { ...a, placement: { x: 3, y: 2, w: 2, h: 1 } } : a)) })) };
    writeDraft({ version: 1, world: 'dsl', baseRevision, at: '2026-12-25T09:00:00.000Z', map: moved, log: s.log, arranged: { ...s.arranged, areas: { 'a-fields': { x: 0, y: 0, w: 2, h: 1 } } } }, localStorage);
  };

  it('offers a draft of the current revision back: restoring makes it the working copy, unsaved, and it is not saved by itself', async () => {
    stored(3);
    const client = open(WHO.trusted());
    await ready();
    expect(screen.getByText(/holds unsaved work from an earlier visit\. Restore it/)).toBeTruthy();
    expect(screen.getByText(/Shared map r3$/)).toBeTruthy();
    fireEvent.click(button('Restore my unsaved work'));
    await waitFor(() => expect(screen.getByText(UNSAVED)).toBeTruthy());
    expect(screen.queryByText(/holds unsaved work/)).toBeNull();
    expect(client.saves).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toContain('not saved to the server until you press Save to server');
  });

  it('discarding the draft removes it and leaves the shared map as it was', async () => {
    stored(3);
    open(WHO.trusted());
    await ready();
    fireEvent.click(button('Discard it'));
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(screen.queryByText(UNSAVED)).toBeNull();
  });

  it('downloads a draft as an ordinary map file', async () => {
    stored(3);
    open(WHO.trusted());
    await ready();
    fireEvent.click(button('Download it'));
    const [, text] = (downloadText as jest.Mock).mock.calls[0] as [string, string];
    expect(JSON.parse(text).continents).toBeDefined();
  });

  it('a draft made from an older revision is offered for download or discard only', async () => {
    stored(2);
    open(WHO.trusted());
    await ready();
    expect(screen.getByText(/the shared map has changed since/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Restore my unsaved work' })).toBeNull();
  });

  describe('from the one-world editor (E12)', () => {
    const oldText = () => {
      const s = goldenShared();
      return JSON.stringify({ version: 1, baseRevision: 3, at: '2026-12-20T09:00:00.000Z', map: s.map, log: s.log, arranged: s.arranged });
    };

    it('is offered for download or hiding only, and never as a draft of the world that was opened', async () => {
      localStorage.setItem(LEGACY_DRAFT_KEY, oldText());
      open(WHO.trusted());
      await ready();
      expect(screen.getByText(/from the earlier one-map editor/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Restore my unsaved work' })).toBeNull();
      expect(screen.queryByText(UNSAVED)).toBeNull();
      expect(screen.getByText(/Shared map r3$/)).toBeTruthy();
    });

    it('downloads as a map file, and hiding the message keeps the draft in the browser', async () => {
      localStorage.setItem(LEGACY_DRAFT_KEY, oldText());
      open(WHO.trusted());
      await ready();
      fireEvent.click(button('Download it'));
      expect(JSON.parse(((downloadText as jest.Mock).mock.calls[0] as [string, string])[1]).continents).toBeDefined();
      fireEvent.click(button('Hide this message'));
      expect(screen.queryByText(/from the earlier one-map editor/)).toBeNull();
      expect(localStorage.getItem(LEGACY_DRAFT_KEY)).toBe(oldText());
    });

    it('shows beside the draft of this world when both exist, each with its own buttons', async () => {
      localStorage.setItem(LEGACY_DRAFT_KEY, oldText());
      stored(3);
      open(WHO.trusted());
      await ready();
      expect(screen.getByText(/from the earlier one-map editor/)).toBeTruthy();
      expect(screen.getByText(/holds unsaved work from an earlier visit\. Restore it/)).toBeTruthy();
      expect(screen.getAllByRole('button', { name: 'Download it' })).toHaveLength(2);
      fireEvent.click(screen.getByRole('button', { name: 'Restore my unsaved work' }));
      await waitFor(() => expect(screen.getByText(UNSAVED)).toBeTruthy());
    });
  });

  it('shows no banner when the stored draft is damaged', async () => {
    localStorage.setItem(DRAFT_KEY, '{broken');
    open(WHO.trusted());
    await ready();
    expect(screen.queryByText(/unsaved work from an earlier visit/)).toBeNull();
  });
});

describe('signing out', () => {
  it('asks the server to end the session and shows the viewer’s page', async () => {
    const client = open(WHO.trusted());
    await ready();
    await press('Sign out');
    await waitFor(() => expect(screen.getByText('View only')).toBeTruthy());
    expect(client.logouts).toBe(1);
    expect(button(/^Arrange$/).disabled).toBe(true);
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeTruthy();
  });
});

describe('replacing the shared map from a file is never offered (nothing can be removed from it)', () => {
  it('has no way to open an audited file or empty it, for any account', async () => {
    for (const who of [WHO.anonymous(), WHO.trusted(), WHO.builder()]) {
      const { unmount } = render(<ServiceGate client={scriptedClient({ who })} />);
      await ready();
      expect(screen.queryByLabelText('Open the audited file')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Empty audited file' })).toBeNull();
      unmount();
    }
  });
});
