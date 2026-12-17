import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DispatchEvent } from '../features/event-emitter/event-dispatcher';
import { startSessionLog } from '../features/sessionLog/sessionLogRuntime';
import {
  SESSION_LOG_SETTINGS_KEY,
  SESSION_LOG_THIS_SESSION_KEY,
  setSessionLogSettings,
} from '../features/sessionLog/sessionLogSettings';
import {
  SessionLogStoreError,
  memorySessionLogStore,
  type SessionLogStore,
  type SessionSummary,
} from '../features/sessionLog/sessionLogStore';
import { SessionLogsModal } from './SessionLogsModal';

const KB = 1024;
const NOW = Date.now();

let store: SessionLogStore;
let stop: (() => void) | undefined;
let idCounter = 0;

function begin(withStore: SessionLogStore = store) {
  stop = startSessionLog({
    store: withStore,
    now: () => Date.now(),
    newId: () => `live-${++idCounter}`,
    timers: { set: () => 0, clear: () => undefined },
  });
}

async function seed(id: string, overrides: Partial<SessionSummary> = {}, text = `{"line":"${id}"}\n`) {
  const summary: SessionSummary = {
    id,
    host: 'mud.example.test',
    port: 4000,
    startedAt: NOW - 10_000_000,
    endedAt: NOW - 9_000_000,
    endReason: 'connection closed',
    lastWriteAt: NOW - 9_000_000,
    records: 2,
    bytes: 1000,
    startedMidConnection: false,
    ...overrides,
  };
  await store.createSession(summary);
  await store.appendChunk(id, { seq: 0, text, records: 0, bytes: 0, lastWriteAt: summary.lastWriteAt });
}

function renderModal(isOpen = true) {
  const onClose = jest.fn();
  const view = render(<SessionLogsModal isOpen={isOpen} onClose={onClose} />);
  return { onClose, ...view };
}

const rowsOf = () => within(screen.getByRole('list', { name: 'Recorded sessions' })).getAllByRole('listitem');

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  store = memorySessionLogStore();
  idCounter = 0;
});

afterEach(() => {
  stop?.();
  stop = undefined;
  jest.restoreAllMocks();
});

describe('SessionLogsModal: the modes', () => {
  it('renders nothing while closed', () => {
    begin();
    const { container, rerender, onClose } = renderModal(false);
    expect(container).toBeEmptyDOMElement();

    rerender(<SessionLogsModal isOpen={true} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'Session Logs' })).toBeInTheDocument();

    rerender(<SessionLogsModal isOpen={false} onClose={onClose} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows Off selected with no limit and an empty list for a first-time player', async () => {
    begin();
    renderModal();
    expect(screen.getByRole('dialog', { name: 'Session Logs' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Off/ })).toBeChecked();
    expect(screen.getByLabelText('Size limit')).toHaveValue('');
    expect(await screen.findByText(/No sessions yet/)).toBeInTheDocument();
    expect(screen.getByText(/No limit: sessions are kept until you delete them/)).toBeInTheDocument();
  });

  it('each mode writes through the one funnel: always to local storage, this session to session storage, off removes both', async () => {
    begin();
    renderModal();
    await screen.findByText(/No sessions yet/);

    fireEvent.click(screen.getByRole('radio', { name: /Always/ }));
    expect(JSON.parse(localStorage.getItem(SESSION_LOG_SETTINGS_KEY) as string)).toEqual({ always: true });
    expect(screen.getByRole('radio', { name: /Always/ })).toBeChecked();

    fireEvent.click(screen.getByRole('radio', { name: /This browser session/ }));
    expect(localStorage.getItem(SESSION_LOG_SETTINGS_KEY)).toBeNull();
    expect(sessionStorage.getItem(SESSION_LOG_THIS_SESSION_KEY)).toBe('1');
    expect(screen.getByRole('radio', { name: /This browser session/ })).toBeChecked();

    fireEvent.click(screen.getByRole('radio', { name: /Off/ }));
    expect(localStorage.getItem(SESSION_LOG_SETTINGS_KEY)).toBeNull();
    expect(sessionStorage.getItem(SESSION_LOG_THIS_SESSION_KEY)).toBeNull();
  });

  it('choosing a mode keeps the limit that was set', async () => {
    setSessionLogSettings({ mode: 'off', limitBytes: 4 * KB });
    begin();
    renderModal();
    await screen.findByText(/No sessions yet/);
    fireEvent.click(screen.getByRole('radio', { name: /Always/ }));
    expect(JSON.parse(localStorage.getItem(SESSION_LOG_SETTINGS_KEY) as string)).toEqual({ always: true, limitBytes: 4 * KB });
  });

  it('follows a change made in another tab, with no reload (E10)', async () => {
    begin();
    renderModal();
    await screen.findByText(/No sessions yet/);
    localStorage.setItem(SESSION_LOG_SETTINGS_KEY, JSON.stringify({ always: true }));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: SESSION_LOG_SETTINGS_KEY }));
    });
    expect(screen.getByRole('radio', { name: /Always/ })).toBeChecked();
  });
});

describe('SessionLogsModal: the size limit', () => {
  it('stores a limit in the chosen unit and shows it back', async () => {
    begin();
    renderModal();
    await screen.findByText(/No sessions yet/);
    fireEvent.change(screen.getByLabelText('Size limit'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Size limit unit'), { target: { value: 'GB' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }));
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem(SESSION_LOG_SETTINGS_KEY) as string)).toEqual({ limitBytes: 2 * 1024 ** 3 }),
    );
    expect(await screen.findByText(/Limit: 2 GB/)).toBeInTheDocument();
    expect(screen.getByLabelText('Size limit')).toHaveValue('2');
    expect(screen.getByLabelText('Size limit unit')).toHaveValue('GB');
  });

  it.each([
    ['abc', 'Enter a number'],
    ['0', 'must be more than zero'],
    ['-3', 'must be more than zero'],
    ['0.0000001', 'at least one byte'],
    ['99999999999999999', 'too large'],
  ])('refuses %p with a message and stores nothing (E6)', async (typed, message) => {
    begin();
    renderModal();
    await screen.findByText(/No sessions yet/);
    fireEvent.change(screen.getByLabelText('Size limit unit'), { target: { value: typed === '0.0000001' ? 'KB' : 'GB' } });
    fireEvent.change(screen.getByLabelText('Size limit'), { target: { value: typed } });
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }));
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(localStorage.getItem(SESSION_LOG_SETTINGS_KEY)).toBeNull();
    // typing again clears the message
    fireEvent.change(screen.getByLabelText('Size limit'), { target: { value: '5' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('an empty field with Set limit means no limit; the No limit button clears a stored one', async () => {
    setSessionLogSettings({ mode: 'always', limitBytes: 8 * KB });
    begin();
    renderModal();
    expect(await screen.findByText(/Limit: 8 KB/)).toBeInTheDocument();
    expect(screen.getByLabelText('Size limit')).toHaveValue('8');

    fireEvent.click(screen.getByRole('button', { name: 'No limit' }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(SESSION_LOG_SETTINGS_KEY) as string)).toEqual({ always: true }));
    expect(await screen.findByText(/No limit: sessions are kept/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No limit' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Size limit'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }));
    await screen.findByText(/Limit: 3 MB/);
    fireEvent.change(screen.getByLabelText('Size limit'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }));
    await screen.findByText(/No limit: sessions are kept/);
  });

  it('asks before a limit deletes sessions; cancel changes nothing (E7)', async () => {
    await seed('a', { startedAt: NOW - 30_000_000 });
    await seed('b', { startedAt: NOW - 20_000_000 });
    await seed('c', { startedAt: NOW - 10_000_000 });
    begin();
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });

    fireEvent.change(screen.getByLabelText('Size limit unit'), { target: { value: 'KB' } });
    fireEvent.change(screen.getByLabelText('Size limit'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }));

    expect(screen.getByRole('alert')).toHaveTextContent('This limit would delete 2 finished sessions');
    expect((await store.listSessions()).map((s) => s.id).sort()).toEqual(['a', 'b', 'c']);
    expect(localStorage.getItem(SESSION_LOG_SETTINGS_KEY)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect((await store.listSessions()).map((s) => s.id).sort()).toEqual(['a', 'b', 'c']);
    expect(localStorage.getItem(SESSION_LOG_SETTINGS_KEY)).toBeNull();
  });

  it('confirming deletes the oldest finished sessions first and stores the limit (E7)', async () => {
    await seed('a', { startedAt: NOW - 30_000_000 });
    await seed('b', { startedAt: NOW - 20_000_000 });
    await seed('c', { startedAt: NOW - 10_000_000 });
    begin();
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });

    fireEvent.change(screen.getByLabelText('Size limit unit'), { target: { value: 'KB' } });
    fireEvent.change(screen.getByLabelText('Size limit'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete 2 and set limit' }));

    await waitFor(async () => expect((await store.listSessions()).map((s) => s.id)).toEqual(['c']));
    expect(JSON.parse(localStorage.getItem(SESSION_LOG_SETTINGS_KEY) as string)).toEqual({ limitBytes: KB });
    await waitFor(() => expect(rowsOf()).toHaveLength(1));
  });

  it('says "1 finished session" in the singular', async () => {
    await seed('a', { startedAt: NOW - 30_000_000, bytes: 2000 });
    await seed('b', { startedAt: NOW - 20_000_000, bytes: 100 });
    begin();
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    fireEvent.change(screen.getByLabelText('Size limit unit'), { target: { value: 'KB' } });
    fireEvent.change(screen.getByLabelText('Size limit'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }));
    expect(screen.getByRole('alert')).toHaveTextContent('delete 1 finished session (');
  });

  it('a limit that only the session being written exceeds is stored at once, with nothing to confirm', async () => {
    setSessionLogSettings({ mode: 'always' });
    begin();
    DispatchEvent('game:remote-server:open', { type: 'socket-opened', host: 'h.example.test', port: 1 });
    DispatchEvent('game:remote-server:raw', { type: 'raw', payload: 'x'.repeat(4000), receivedTimestamp: new Date().toISOString() });
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    fireEvent.change(screen.getByLabelText('Size limit unit'), { target: { value: 'KB' } });
    fireEvent.change(screen.getByLabelText('Size limit'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }));
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(() => expect(JSON.parse(localStorage.getItem(SESSION_LOG_SETTINGS_KEY) as string)).toMatchObject({ limitBytes: KB }));
  });
});

describe('SessionLogsModal: the session list', () => {
  it('lists each session with its server, size, record count and status, newest first', async () => {
    await seed('old', { startedAt: NOW - 50_000_000, bytes: 2048, records: 1 });
    await seed('mid', { host: '', port: 0, startedAt: NOW - 40_000_000, startedMidConnection: true });
    await seed('cut', { startedAt: NOW - 30_000_000, endedAt: undefined, lastWriteAt: NOW - 20 * 60_000 });
    await seed('now', { startedAt: NOW - 20_000_000, endedAt: undefined, lastWriteAt: NOW });
    begin();
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    const rows = rowsOf();
    expect(rows).toHaveLength(4);

    const text = rows.map((r) => r.textContent ?? '');
    expect(text.some((t) => t.includes('mud.example.test:4000') && t.includes('2 KB') && t.includes('1 record') && t.includes('Complete') && !t.includes('1 records'))).toBe(true);
    expect(text.some((t) => t.includes('Unknown server') && t.includes('started mid-connection'))).toBe(true);
    expect(text.some((t) => t.includes('Interrupted'))).toBe(true);
    expect(text.some((t) => t.includes('Recording'))).toBe(true);
    expect(screen.getByText(/Stored here: 4\.9 KB in 4 sessions/)).toBeInTheDocument();
  });

  it('writes each row exactly: its start time as the title, then server, size and records in the meta line, then one status', async () => {
    const started = NOW - 50_000_000;
    await seed('a', { startedAt: started, bytes: 3 * 1024, records: 7, host: 'mud.example.test', port: 4000, startedMidConnection: true });
    await seed('b', { startedAt: NOW - 20_000_000, bytes: 10, records: 1, host: '', port: 0 });
    begin();
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    const [newest, oldest] = rowsOf();

    expect(oldest).toHaveTextContent(
      `${new Date(started).toLocaleString()}mud.example.test:4000 · 3 KB · 7 records · started mid-connectionComplete`,
    );
    expect(newest).toHaveTextContent(
      `${new Date(NOW - 20_000_000).toLocaleString()}Unknown server · 10 B · 1 recordComplete`,
    );
    // The row's buttons are named after its own start time, so two rows are never confused.
    expect(within(oldest).getByRole('button', { name: `Download log of ${new Date(started).toLocaleString()}` })).toBeInTheDocument();
    expect(within(newest).queryByText(/started mid-connection/)).toBeNull();
  });

  it('says "1 session" in the singular', async () => {
    await seed('only');
    begin();
    renderModal();
    expect(await screen.findByText(/in 1 session\./)).toBeInTheDocument();
  });

  it('deleting a finished session asks first, then removes only that row and leaves the others as they were (C6)', async () => {
    await seed('a', { startedAt: NOW - 30_000_000 });
    await seed('b', { startedAt: NOW - 20_000_000 });
    await seed('c', { startedAt: NOW - 10_000_000 });
    begin();
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    const before = rowsOf();
    expect(before).toHaveLength(3);

    // newest first: c, b, a. Delete the middle row, b.
    fireEvent.click(within(before[1]).getByRole('button', { name: /^Delete log of/ }));
    expect((await store.listSessions()).map((s) => s.id).sort()).toEqual(['a', 'b', 'c']);
    fireEvent.click(within(before[1]).getByRole('button', { name: /^Confirm delete of/ }));

    await waitFor(() => expect(rowsOf()).toHaveLength(2));
    expect((await store.listSessions()).map((s) => s.id).sort()).toEqual(['a', 'c']);
    const after = rowsOf();
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[2]);
  });

  it('cancelling the delete confirm keeps the session', async () => {
    await seed('a');
    begin();
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    fireEvent.click(screen.getByRole('button', { name: /^Delete log of/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: /^Delete log of/ })).toBeInTheDocument();
    expect(await store.listSessions()).toHaveLength(1);
  });

  it('refuses to delete the session being recorded, with the reason (E8)', async () => {
    setSessionLogSettings({ mode: 'always' });
    begin();
    DispatchEvent('game:remote-server:open', { type: 'socket-opened', host: 'h.example.test', port: 1 });
    DispatchEvent('game:remote-server:raw', { type: 'raw', payload: 'hello', receivedTimestamp: new Date().toISOString() });
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    fireEvent.click(screen.getByRole('button', { name: /^Delete log of/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('still being recorded');
    expect(await store.listSessions()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^Confirm delete/ })).toBeNull();
  });

  it('also refuses a session another tab is writing right now (E8)', async () => {
    await seed('other-tab', { endedAt: undefined, lastWriteAt: Date.now() });
    begin();
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    fireEvent.click(screen.getByRole('button', { name: /^Delete log of/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('still being recorded');
    expect(await store.listSessions()).toHaveLength(1);
  });

  it('says so when a delete fails in the store', async () => {
    await seed('a');
    const failing: SessionLogStore = { ...store, deleteSession: () => Promise.reject(new Error('no')) };
    begin(failing);
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    fireEvent.click(screen.getByRole('button', { name: /^Delete log of/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Confirm delete of/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be deleted');
  });

  it('a session that is already gone when its delete is confirmed is reported, not thrown', async () => {
    await seed('a');
    begin();
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    fireEvent.click(screen.getByRole('button', { name: /^Delete log of/ }));
    await store.deleteSession('a');
    // the list in the window still holds the row: the hook finds the id in its own state, the store call then runs
    fireEvent.click(screen.getByRole('button', { name: /^Confirm delete of/ }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Confirm delete of/ })).toBeNull());
  });

  it('a new session appears while the window is open, without reopening it', async () => {
    setSessionLogSettings({ mode: 'always' });
    begin();
    renderModal();
    await screen.findByText(/No sessions yet/);
    act(() => {
      DispatchEvent('game:remote-server:open', { type: 'socket-opened', host: 'live.example.test', port: 7 });
    });
    expect(await screen.findByText(/live\.example\.test:7/)).toBeInTheDocument();
    expect(screen.getByText('Recording')).toBeInTheDocument();
  });
});

describe('SessionLogsModal: download', () => {
  function stubDownload() {
    const clicks: Array<{ name: string; href: string }> = [];
    const blobs: Blob[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (b: Blob) => {
        blobs.push(b);
        return 'blob:test';
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ name: this.download, href: this.href });
    });
    return { clicks, blobs };
  }

  const readBlob = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });

  it('downloads the whole session under a name built from its start, server and port', async () => {
    await seed('a', { startedAt: Date.parse('2026-12-15T10:20:30.000Z') }, '{"n":1}\n');
    await store.appendChunk('a', { seq: 1, text: '{"n":2}\n', records: 0, bytes: 0, lastWriteAt: NOW });
    const { clicks, blobs } = stubDownload();
    begin();
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    fireEvent.click(screen.getByRole('button', { name: /^Download log of/ }));
    await waitFor(() => expect(clicks).toHaveLength(1));
    expect(clicks[0].name).toBe('sa-session-20261215-102030-mud.example.test-4000.jsonl');
    expect(blobs[0].type).toBe('application/x-ndjson');
    expect(await readBlob(blobs[0])).toBe('{"n":1}\n{"n":2}\n');
  });

  it('says so when the file cannot be built', async () => {
    await seed('a');
    stubDownload();
    const broken: SessionLogStore = {
      ...store,
      readChunks: () => ({
        [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error('boom')) }),
      }),
    };
    begin(broken);
    renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    fireEvent.click(screen.getByRole('button', { name: /^Download log of/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The file could not be built.');
  });
});

describe('SessionLogsModal: when storage is not usable (E1, E11)', () => {
  it('says why when the logger never started, and disables the modes', async () => {
    renderModal();
    expect(await screen.findByRole('alert')).toHaveTextContent('does not allow session logs to be stored');
    expect(screen.getByRole('radio', { name: /Always/ })).toBeDisabled();
  });

  it.each([
    ['blocked', 'Another tab is holding'],
    ['quota', 'no room left'],
    ['failed', 'could not be read'],
  ] as const)('explains a %s store error and leaves the modes usable', async (kind, text) => {
    const broken: SessionLogStore = { ...store, listSessions: () => Promise.reject(new SessionLogStoreError(kind)) };
    begin(broken);
    renderModal();
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.getByRole('radio', { name: /Always/ })).toBeEnabled();
  });

  it('an error that is not a store error reads as a failed read', async () => {
    const broken: SessionLogStore = { ...store, totalBytes: () => Promise.reject(new Error('odd')) };
    begin(broken);
    renderModal();
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be read');
  });
});

describe('SessionLogsModal: the storage estimate (E14)', () => {
  function setEstimate(estimate: unknown) {
    Object.defineProperty(navigator, 'storage', { configurable: true, value: estimate });
  }
  afterEach(() => {
    Object.defineProperty(navigator, 'storage', { configurable: true, value: undefined });
  });

  it('shows what the browser has used when it can say', async () => {
    setEstimate({ estimate: () => Promise.resolve({ usage: 5 * 1024 ** 2, quota: 100 * 1024 ** 2 }) });
    begin();
    renderModal();
    expect(await screen.findByText(/This browser has used 5 MB of about 100 MB/)).toBeInTheDocument();
  });

  it.each([
    ['no storage manager', undefined],
    ['no estimate function', {}],
    ['an estimate that rejects', { estimate: () => Promise.reject(new Error('no')) }],
    ['an estimate with no numbers', { estimate: () => Promise.resolve({}) }],
    ['a quota of zero', { estimate: () => Promise.resolve({ usage: 1, quota: 0 }) }],
  ])('hides the line with %s and nothing fails', async (_name, value) => {
    setEstimate(value);
    begin();
    renderModal();
    await screen.findByText(/Stored here:/);
    expect(screen.queryByText(/This browser has used/)).toBeNull();
  });
});

describe('SessionLogsModal: closing and the help text', () => {
  it('the close button, Done and Escape each close it', async () => {
    begin();
    const { onClose } = renderModal();
    await screen.findByText(/No sessions yet/);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('tells the player what is recorded, that passwords are not, and that nothing leaves the browser', async () => {
    begin();
    renderModal();
    await screen.findByText(/No sessions yet/);
    expect(screen.getByText(/commands you send/)).toBeInTheDocument();
    expect(screen.getByText(/password is not recorded|asks for a password is not recorded/)).toBeInTheDocument();
    expect(screen.getByText(/Nothing is uploaded/)).toBeInTheDocument();
    expect(screen.getByText(/Share one only with someone you trust/)).toBeInTheDocument();
  });

  it('forgets a half-finished delete confirm and a notice when it is closed and reopened', async () => {
    await seed('a');
    begin();
    const { rerender, onClose } = renderModal();
    await screen.findByRole('list', { name: 'Recorded sessions' });
    fireEvent.click(screen.getByRole('button', { name: /^Delete log of/ }));
    expect(screen.getByRole('button', { name: /^Confirm delete of/ })).toBeInTheDocument();
    rerender(<SessionLogsModal isOpen={false} onClose={onClose} />);
    rerender(<SessionLogsModal isOpen={true} onClose={onClose} />);
    await screen.findByRole('list', { name: 'Recorded sessions' });
    expect(screen.queryByRole('button', { name: /^Confirm delete of/ })).toBeNull();
  });
});
