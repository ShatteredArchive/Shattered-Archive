import { DispatchEvent } from '../event-emitter/event-dispatcher';
import { ADDITIONS_STORAGE_KEY, DEFAULT_HOSTS, DEFAULT_PORTS } from '../simulacrumAdmin/connectionGate';
import { createConnectionWorld, createServerWorldCell, type ConnectionWorldReader } from './connectionWorld';

const SIM_HOST = DEFAULT_HOSTS[1];
const SIM_PORT = DEFAULT_PORTS[0];
const open = (host: unknown, port: unknown): void => DispatchEvent('game:remote-server:open', { type: 'socket-opened', host, port, receivedTimestamp: 'x' });
const close = (): void => DispatchEvent('game:remote-server:close', { type: 'socket-closed', payload: {} });

describe('createConnectionWorld (the client half of the permission profile)', () => {
  const readers: ConnectionWorldReader[] = [];
  const make = (storage?: { getItem(key: string): string | null }): ConnectionWorldReader => {
    const reader = createConnectionWorld(storage);
    readers.push(reader);
    return reader;
  };
  afterEach(() => {
    for (const reader of readers.splice(0)) reader.dispose();
  });

  it('tells a subscriber when the world changes, and only then (A78: the label of the window follows the connection)', () => {
    const reader = make();
    const heard: string[] = [];
    const stop = reader.subscribe(() => heard.push(reader.get()));
    open(SIM_HOST, SIM_PORT);
    open(SIM_HOST, SIM_PORT); // the same world again: no change, no call
    open('dsl-mud.org', 4000);
    close();
    close(); // closed twice: still one change
    expect(heard).toEqual(['sandbox', 'dsl', 'unknown']);
    stop();
    open('dsl-mud.org', 4000);
    expect(heard).toHaveLength(3); // an unsubscribed listener hears nothing more
  });

  it('forgets its subscribers when it is disposed', () => {
    const reader = createConnectionWorld();
    const heard: string[] = [];
    reader.subscribe(() => heard.push('called'));
    reader.dispose();
    open(SIM_HOST, SIM_PORT);
    expect(heard).toEqual([]);
  });

  it('is unknown before any connection has opened (a page that loaded late fails closed)', () => {
    expect(make().get()).toBe('unknown');
  });

  it('is the sandbox for the Simulacrum host and port, and the DSL for any other open connection', () => {
    const reader = make();
    open(SIM_HOST, SIM_PORT);
    expect(reader.get()).toBe('sandbox');
    open('dsl-mud.org', 4000);
    expect(reader.get()).toBe('dsl');
  });

  it('is the DSL, never the sandbox, for the right host on the wrong port or a string port', () => {
    const reader = make();
    open(SIM_HOST, 4000);
    expect(reader.get()).toBe('dsl');
    open(SIM_HOST, String(SIM_PORT));
    expect(reader.get()).toBe('dsl');
  });

  it('is the DSL when the event carries no usable host or port', () => {
    const reader = make();
    open(undefined, undefined);
    expect(reader.get()).toBe('dsl');
  });

  it('goes back to unknown when the connection closes', () => {
    const reader = make();
    open(SIM_HOST, SIM_PORT);
    close();
    expect(reader.get()).toBe('unknown');
  });

  it('accepts a host the owner added in storage, read at each open', () => {
    let stored: string | null = null;
    const reader = make({ getItem: (key) => (key === ADDITIONS_STORAGE_KEY ? stored : null) });
    open('192.168.1.20', SIM_PORT);
    expect(reader.get()).toBe('dsl');
    stored = JSON.stringify({ hosts: ['192.168.1.20'], ports: [] });
    open('192.168.1.20', SIM_PORT);
    expect(reader.get()).toBe('sandbox');
  });

  it('stops following once disposed', () => {
    const reader = make();
    reader.dispose();
    open(SIM_HOST, SIM_PORT);
    expect(reader.get()).toBe('unknown');
  });
});

describe('createServerWorldCell', () => {
  it('starts unknown and holds the last world it was given', () => {
    const cell = createServerWorldCell();
    expect(cell.get()).toBe('unknown');
    cell.set('sandbox');
    expect(cell.get()).toBe('sandbox');
    cell.set('dsl');
    expect(cell.get()).toBe('dsl');
  });
});
