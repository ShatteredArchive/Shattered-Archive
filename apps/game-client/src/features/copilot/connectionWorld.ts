import type { ConnectionWorld } from '@shatteredarchive/copilot-core';
import { ListenEvent } from '../event-emitter/event-dispatcher';
import { isSimulacrumConnection, readAdditions, type ReadableStorage } from '../simulacrumAdmin/connectionGate';

/** One listener per key in the shared dispatcher: these are this module's own (see simulacrumAdmin/runtime.ts). */
export const KEY_OPEN = 'copilot::connection-world-open';
export const KEY_CLOSE = 'copilot::connection-world-close';

interface SocketPayload {
  host?: unknown;
  port?: unknown;
}

/** The world the server last reported: a small holder the window writes when /state answers and the send guard reads when a command is about to go. */
export interface ServerWorldCell {
  set(world: ConnectionWorld): void;
  get(): ConnectionWorld;
}

export function createServerWorldCell(): ServerWorldCell {
  let world: ConnectionWorld = 'unknown';
  return { set: (next) => void (world = next), get: () => world };
}

export interface ConnectionWorldReader {
  /**
   * What this browser's own connection is: `sandbox` when the host and port are the Simulacrum's, `dsl` for any other open connection, and
   * `unknown` before one has opened and after it closed. It is the client's half of the permission profile; the server reads its own half
   * and the two must agree (agreedWorld in copilot-core).
   */
  get(): ConnectionWorld;
  /** Called when the world changes (a connection opened or closed); returns the stop function. For `useSyncExternalStore`, so the window's label follows the connection. */
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

/**
 * Follows `game:remote-server:open` and `:close` (emitted by `hooks/useGameConnection.ts`). Fails closed: a page that loaded after the
 * connection opened never saw the event and reads `unknown`, which keeps the floor. The owner's additions to the accepted hosts are read
 * from storage on every open, like Simulacrum Admin does.
 */
export function createConnectionWorld(storage?: ReadableStorage): ConnectionWorldReader {
  let world: ConnectionWorld = 'unknown';
  const listeners = new Set<() => void>();
  const set = (next: ConnectionWorld): void => {
    if (next === world) return;
    world = next;
    for (const listener of [...listeners]) listener();
  };
  const stopOpen = ListenEvent<SocketPayload>(
    'game:remote-server:open',
    (payload) => {
      const host = typeof payload?.host === 'string' ? payload.host : undefined;
      const port = typeof payload?.port === 'number' ? payload.port : undefined;
      set(isSimulacrumConnection(host, port, readAdditions(storage)) ? 'sandbox' : 'dsl');
    },
    { key: KEY_OPEN },
  );
  const stopClose = ListenEvent<SocketPayload>('game:remote-server:close', () => set('unknown'), { key: KEY_CLOSE });
  return {
    get: () => world,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    dispose() {
      stopOpen();
      stopClose();
      listeners.clear();
    },
  };
}
