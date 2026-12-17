import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PROFILE_BANNER } from '@shatteredarchive/copilot-core';
import { getCopilotRuntime } from '../features/copilot/loader';
import { DispatchEvent } from '../features/event-emitter/event-dispatcher';
import { DEFAULT_HOSTS, DEFAULT_PORTS } from '../features/simulacrumAdmin/connectionGate';
import CopilotWindow from './CopilotWindow';

const stateBody = { connected: true, stale: false, staleAfterSeconds: 60, lastEventAgeSeconds: 1, inFight: false, room: null };
let stateWorld: string | undefined;
let suggestionList: unknown[] = [];
const original = globalThis.fetch;
let training: { enabled: boolean; world?: 'dsl' | 'sandbox'; canEnable: boolean; refusal?: string };
const posts: unknown[] = [];

beforeEach(() => {
  localStorage.clear();
  posts.length = 0;
  training = { enabled: false, world: 'sandbox', canEnable: true };
  stateWorld = undefined;
  suggestionList = [];
  getCopilotRuntime().enabled.set(true);
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    if (path === '/training' && init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)));
      if (!training.canEnable && JSON.parse(String(init.body)).enabled) return { ok: false, status: 409, json: async () => ({ reason: training.refusal }) } as unknown as Response;
      training = { ...training, enabled: JSON.parse(String(init.body)).enabled };
      return { ok: true, status: 200, json: async () => training } as unknown as Response;
    }
    const body = path === '/training' ? training : path === '/suggestions' ? { suggestions: suggestionList } : path === '/tickets' ? { tickets: [] } : path === '/stats/buckets' ? { buckets: {} } : { ...stateBody, ...(stateWorld === undefined ? {} : { world: stateWorld }) };
    return { ok: true, status: 200, json: async () => body } as unknown as Response;
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = original;
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));

describe('CopilotWindow: Claude training', () => {
  it('shows no banner while training is off, and the switch is in the settings tab for the Simulacrum', async () => {
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await settle();
    expect(screen.queryByLabelText('Claude training is on')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await settle(); // the settings tab starts its own poll when it mounts
    expect(screen.getByLabelText('Claude training')).not.toBeChecked();
  });

  it('turns training on from the settings, and the banner stays visible in the window from then on', async () => {
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByLabelText('Claude training'));
    await waitFor(() => expect(screen.getByLabelText('Claude training is on')).toHaveTextContent('Claude is training Copilot'));
    expect(posts).toEqual([{ enabled: true }]);
    fireEvent.click(screen.getByRole('button', { name: 'Suggestions' })); // the banner is not part of one tab
    expect(screen.getByLabelText('Claude training is on')).toBeInTheDocument();
  });

  it('shows the banner when the server already has training on (Claude turned it on), and clears it when the server says it is off', async () => {
    training = { enabled: true, world: 'sandbox', canEnable: true };
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await waitFor(() => expect(screen.getByLabelText('Claude training is on')).toBeInTheDocument());
    training = { enabled: false, world: 'dsl', canEnable: false, refusal: 'not-simulacrum' }; // the connection moved to the production game
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 3100))));
    expect(screen.queryByLabelText('Claude training is on')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await settle();
    expect(screen.queryByLabelText('Claude training')).toBeNull(); // no switch against the production game
  }, 10_000);

  it('shows nothing about training while Copilot is off', async () => {
    getCopilotRuntime().enabled.set(false);
    training = { enabled: true, world: 'sandbox', canEnable: true };
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await settle();
    expect(screen.queryByLabelText('Claude training is on')).toBeNull();
  });
});

describe('CopilotWindow: the permission profile banner (A77)', () => {
  const openSocket = (host: string, port: number): void => {
    act(() => DispatchEvent('game:remote-server:open', { type: 'socket-opened', host, port, receivedTimestamp: 'x' }));
  };
  afterEach(() => {
    act(() => DispatchEvent('game:remote-server:close', { type: 'socket-closed', payload: {} }));
  });

  it('shows the banner when the server AND this browser say the Simulacrum and training is on', async () => {
    training = { enabled: true, world: 'sandbox', canEnable: true };
    openSocket(DEFAULT_HOSTS[1], DEFAULT_PORTS[0]);
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await waitFor(() => expect(screen.getByLabelText('Simulacrum permission profile')).toHaveTextContent(PROFILE_BANNER));
    fireEvent.click(screen.getByRole('button', { name: 'Settings' })); // not part of one tab
    expect(screen.getByLabelText('Simulacrum permission profile')).toBeInTheDocument();
  });

  it('shows no banner when training is off, even on the Simulacrum', async () => {
    openSocket(DEFAULT_HOSTS[1], DEFAULT_PORTS[0]);
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await settle();
    expect(screen.queryByLabelText('Simulacrum permission profile')).toBeNull();
  });

  it('shows no banner when the server says the Simulacrum but this browser is on another game (the two must agree)', async () => {
    training = { enabled: true, world: 'sandbox', canEnable: true };
    openSocket('dsl-mud.org', 4000);
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await waitFor(() => expect(screen.getByLabelText('Claude training is on')).toBeInTheDocument());
    expect(screen.queryByLabelText('Simulacrum permission profile')).toBeNull();
  });

  it('shows no banner when this browser has seen no connection, and none while Copilot is off', async () => {
    training = { enabled: true, world: 'sandbox', canEnable: true };
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await waitFor(() => expect(screen.getByLabelText('Claude training is on')).toBeInTheDocument());
    expect(screen.queryByLabelText('Simulacrum permission profile')).toBeNull();
    getCopilotRuntime().enabled.set(false);
    await settle();
    expect(screen.queryByLabelText('Simulacrum permission profile')).toBeNull();
  });
});

describe('CopilotWindow: the two connections are always named (A78)', () => {
  const openSocket = (host: string, port: number): void => {
    act(() => DispatchEvent('game:remote-server:open', { type: 'socket-opened', host, port, receivedTimestamp: 'x' }));
  };
  const closeSocket = (): void => {
    act(() => DispatchEvent('game:remote-server:close', { type: 'socket-closed', payload: {} }));
  };
  afterEach(closeSocket);
  const connections = () => screen.getByLabelText('Copilot connections');
  const suggestion = (id: string, world: 'dsl' | 'sandbox') => ({ id, character: 'Agate-F', createdAt: 5, mode: 'exploration', sphere: 'world', kind: 'move', command: 'north', rationale: 'The only exit.', confidence: 0.8, confidenceSource: 'model', situationKey: 'k', world });

  it('says Simulacrum on both sides when the server and this browser are on it', async () => {
    stateWorld = 'sandbox';
    openSocket(DEFAULT_HOSTS[1], DEFAULT_PORTS[0]);
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await waitFor(() => expect(connections()).toHaveTextContent('Receiving from: Simulacrum'));
    expect(connections()).toHaveTextContent('Sending to: Simulacrum');
    expect(connections()).toHaveAttribute('data-agreement', 'agree');
    expect(connections()).not.toHaveTextContent('They differ');
  });

  it('says DSL on both sides for the production game', async () => {
    stateWorld = 'dsl';
    openSocket('dsl-mud.org', 4000);
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await waitFor(() => expect(connections()).toHaveTextContent('Receiving from: DSL'));
    expect(connections()).toHaveTextContent('Sending to: DSL');
    expect(connections()).toHaveAttribute('data-agreement', 'agree');
  });

  it('turns red and says nothing is sent when Copilot reads one game and this browser is on the other', async () => {
    stateWorld = 'sandbox';
    openSocket('dsl-mud.org', 4000);
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await waitFor(() => expect(connections()).toHaveAttribute('data-agreement', 'mismatch'));
    expect(connections()).toHaveTextContent('Receiving from: Simulacrum');
    expect(connections()).toHaveTextContent('Sending to: DSL');
    expect(connections()).toHaveTextContent('They differ, so nothing is sent.');
  });

  it('shows an unknown side as unknown, and does not call that a mismatch', async () => {
    stateWorld = 'sandbox';
    render(<CopilotWindow isOpen onClose={() => undefined} />); // this browser has seen no connection
    await waitFor(() => expect(connections()).toHaveTextContent('Receiving from: Simulacrum'));
    expect(connections()).toHaveTextContent('Sending to: unknown');
    expect(connections()).toHaveAttribute('data-agreement', 'unknown');
  });

  it('says unknown for a server that names no world (an older server)', async () => {
    openSocket('dsl-mud.org', 4000);
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await waitFor(() => expect(connections()).toHaveTextContent('Sending to: DSL'));
    await settle();
    expect(connections()).toHaveTextContent('Receiving from: unknown');
    expect(connections()).toHaveAttribute('data-agreement', 'unknown');
  });

  it('says unknown for what Copilot receives from once the server cannot be reached', async () => {
    stateWorld = 'dsl';
    openSocket('dsl-mud.org', 4000);
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await waitFor(() => expect(connections()).toHaveTextContent('Receiving from: DSL'));
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch; // the afterEach puts the real one back
    await waitFor(() => expect(connections()).toHaveTextContent('Receiving from: unknown'), { timeout: 6000 });
    expect(connections()).toHaveTextContent('Sending to: DSL');
  }, 15000);

  it("follows this browser's connection as it opens, changes and closes", async () => {
    stateWorld = 'sandbox';
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await waitFor(() => expect(connections()).toHaveTextContent('Receiving from: Simulacrum'));
    openSocket(DEFAULT_HOSTS[1], DEFAULT_PORTS[0]);
    expect(connections()).toHaveTextContent('Sending to: Simulacrum');
    openSocket('dsl-mud.org', 4000);
    expect(connections()).toHaveTextContent('Sending to: DSL');
    expect(connections()).toHaveAttribute('data-agreement', 'mismatch');
    closeSocket();
    expect(connections()).toHaveTextContent('Sending to: unknown');
  });

  it('is not shown while Copilot is off', async () => {
    getCopilotRuntime().enabled.set(false);
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await settle();
    expect(screen.queryByLabelText('Copilot connections')).toBeNull();
  });

  it('lists only the suggestions made for the game this browser is on', async () => {
    stateWorld = 'dsl';
    suggestionList = [suggestion('s-dsl', 'dsl'), suggestion('s-sim', 'sandbox')];
    openSocket('dsl-mud.org', 4000);
    render(<CopilotWindow isOpen onClose={() => undefined} />);
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Approve' })).toHaveLength(1));
  });

  it('refuses to send an approved command while the two connections differ, and says why', async () => {
    stateWorld = 'sandbox'; // Copilot reads the Simulacrum ...
    suggestionList = [suggestion('s1', 'dsl')]; // ... a suggestion made for the DSL (this browser's game) ...
    openSocket('dsl-mud.org', 4000); // ... and the browser is on the DSL
    const sent: string[] = [];
    const gate = { send: (c: string) => (sent.push(c), { ok: true as const }) } as unknown as import('../features/copilot/gate').CommandGate;
    render(<CopilotWindow isOpen onClose={() => undefined} gate={gate} world={getCopilotRuntime().world} />);
    await waitFor(() => expect(connections()).toHaveAttribute('data-agreement', 'mismatch'));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await settle();
    expect(sent).toEqual([]);
    expect(await screen.findByText(/Copilot is reading one game and this window is connected to another/)).toBeInTheDocument();
  });

  it('sends the same approval once the two connections agree', async () => {
    stateWorld = 'dsl';
    suggestionList = [suggestion('s1', 'dsl')];
    openSocket('dsl-mud.org', 4000);
    const sent: string[] = [];
    const gate = { send: (c: string) => (sent.push(c), { ok: true as const }) } as unknown as import('../features/copilot/gate').CommandGate;
    render(<CopilotWindow isOpen onClose={() => undefined} gate={gate} world={getCopilotRuntime().world} />);
    await waitFor(() => expect(connections()).toHaveAttribute('data-agreement', 'agree'));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await settle();
    expect(sent).toEqual(['north']);
  });
});
