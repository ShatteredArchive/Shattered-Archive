/**
 * Which game-log folder Copilot follows: the production game's (`dsl`, the default) or the Simulacrum's (`sandbox`). The game-server writes
 * each into its own folder, and Copilot follows exactly ONE at a time, because its state (the open connection, the room, the vitals, a
 * fight) belongs to one connection. Two sessions read through one feed overwrote each other, and Copilot answered for the wrong one.
 *
 * The choice is plain in-memory state, starts as `dsl` on every start, and is made through `POST /control` (the training pilot sets it
 * to `sandbox` before it signs in and back to `dsl` when it ends). `GET /state` reports it.
 */
export type LogSource = 'dsl' | 'sandbox';

export const LOG_SOURCES: readonly LogSource[] = ['dsl', 'sandbox'];

export function isLogSource(value: unknown): value is LogSource {
  return value === 'dsl' || value === 'sandbox';
}

export interface LogSourceSwitch {
  current(): LogSource;
  /** Whether the Simulacrum's folder is configured (without it `sandbox` is refused). */
  hasSandbox(): boolean;
  /** Returns `changed` when the source moved, `same` when it already was `source`, `unavailable` when `sandbox` has no folder. */
  set(source: LogSource): 'changed' | 'same' | 'unavailable';
}

/** The body of `POST /log-source`: exactly `{ "source": "dsl" | "sandbox" }`. */
export function validateLogSourceRequest(body: unknown): { ok: true; source: LogSource } | { ok: false; errors: string[] } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, errors: ['body must be an object'] };
  const record = body as Record<string, unknown>;
  const errors: string[] = [];
  for (const key of Object.keys(record)) if (key !== 'source') errors.push(`unknown field: ${key.slice(0, 40)}`);
  if (!isLogSource(record.source)) errors.push('source must be "dsl" or "sandbox"');
  return errors.length > 0 ? { ok: false, errors } : { ok: true, source: record.source as LogSource };
}

export function createLogSource(hasSandbox: boolean, onChange: (source: LogSource) => void): LogSourceSwitch {
  let source: LogSource = 'dsl';
  return {
    current: () => source,
    hasSandbox: () => hasSandbox,
    set(next) {
      if (next === 'sandbox' && !hasSandbox) return 'unavailable';
      if (next === source) return 'same';
      source = next;
      onChange(source);
      return 'changed';
    },
  };
}
