// The DSL MUD brackets a password prompt with two SOH (\u0001) characters. Everything between the two marks must
// never be written to a log. Moved here from services-server/src/logger-service.ts so the game server, the web client
// and (through a parity-checked copy) the phone app apply one rule. Pure and isomorphic: no Node or DOM types, the
// clock is injected.

const SOH_CHAR = '\u0001';
const SOH_BYTE = 0x01;

/** The longest a SOH can keep a connection's records out of a log (the MUD hides password echo this way). */
export const SOH_MAX_SUPPRESS_MS = 5 * 60 * 1000;

/** Key used for records that carry no connection id (server-level records). */
const NO_CONNECTION = '';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

// A Node Buffer is a Uint8Array. The tag check (not `instanceof`) keeps this true across realms, which is
// what a Buffer in a jest vm context or an iframe's array looks like.
function isUint8Array(v: unknown): v is Uint8Array {
  return Object.prototype.toString.call(v) === '[object Uint8Array]';
}

function textOrBytesHaveSoh(v: unknown): boolean {
  if (typeof v === 'string') return v.includes(SOH_CHAR);
  if (isUint8Array(v)) return v.includes(SOH_BYTE);
  return false;
}

/** Detect SOH in the common payload shapes: string | Uint8Array (a Buffer is one) | {data} / {text} holding either. */
export function containsSoh(payload: unknown): boolean {
  if (payload === undefined || payload === null) return false;
  if (textOrBytesHaveSoh(payload)) return true;
  if (isRecord(payload)) return textOrBytesHaveSoh(payload.data) || textOrBytesHaveSoh(payload.text);
  return false;
}

export interface SohGateOptions {
  enabled: boolean;
  /** When given, only these event types can open or close a hidden span; other types are only dropped while one is open. */
  sohToggleEventTypes?: string[];
  /** How long a SOH may hide a connection's records; never more than {@link SOH_MAX_SUPPRESS_MS} (also the default). */
  maxSuppressMs?: number;
  now?: () => number;
  containsSohFn?: (payload: unknown) => boolean;
}

/**
 * Decides, once per record, whether the SOH switch hides it.
 *
 * - A record that contains SOH (and whose event type may toggle, when an allowlist is given) flips the switch for ITS
 *   connection and is itself dropped. SOH normally comes in pairs: the first hides a password prompt, the second ends it.
 * - While a connection's switch is off, every record of THAT connection is dropped; other connections are untouched.
 * - A switch left off (an unpaired SOH, a connection that ended mid-prompt) turns itself back on once
 *   `maxSuppressMs` (never more than {@link SOH_MAX_SUPPRESS_MS}) has passed since it went off. The check runs on the next
 *   record of that connection, which is the only moment it could be observed. A SOH that arrives after that point
 *   starts a new suppression.
 * - `endConnection` forgets a connection, so its state can never outlive it.
 */
export class SohGate {
  private readonly enabled: boolean;
  private readonly sohTypes: Set<string> | undefined;
  private readonly maxSuppressMs: number;
  private readonly now: () => number;
  private readonly containsSohFn: (payload: unknown) => boolean;
  /** connection id -> time its switch went off; a connection that is absent is logging normally. */
  private readonly offSince = new Map<string, number>();

  constructor(args: SohGateOptions) {
    this.enabled = args.enabled;
    this.sohTypes = args.sohToggleEventTypes?.length ? new Set(args.sohToggleEventTypes) : undefined;
    const requested = args.maxSuppressMs;
    this.maxSuppressMs =
      typeof requested === 'number' && Number.isFinite(requested) && requested > 0
        ? Math.min(requested, SOH_MAX_SUPPRESS_MS)
        : SOH_MAX_SUPPRESS_MS;
    this.now = args.now ?? (() => Date.now());
    this.containsSohFn = args.containsSohFn ?? containsSoh;
  }

  /** True when the record must NOT be written. Call exactly once per record. */
  shouldDrop(eventType: string, payload: unknown, connectionId?: string): boolean {
    if (!this.enabled) return false;

    const key = connectionId ?? NO_CONNECTION;
    const now = this.now();

    const since = this.offSince.get(key);
    if (since !== undefined && now - since >= this.maxSuppressMs) {
      this.offSince.delete(key);
    }

    const canToggle = !this.sohTypes || this.sohTypes.has(eventType);
    if (canToggle && this.containsSohFn(payload)) {
      if (this.offSince.has(key)) this.offSince.delete(key);
      else this.offSince.set(key, now);
      return true;
    }

    return this.offSince.has(key);
  }

  /**
   * True while a hidden span is open for the connection (the switch is off and has not timed out). Read-only for the
   * answer of the next `shouldDrop`: an expired entry is deleted here exactly as `shouldDrop` would delete it, so the
   * two always agree. Lets a client mask its input field while the MUD is asking for a password.
   */
  isOpen(connectionId?: string): boolean {
    const key = connectionId ?? NO_CONNECTION;
    const since = this.offSince.get(key);
    if (since === undefined) return false;
    if (this.now() - since >= this.maxSuppressMs) {
      this.offSince.delete(key);
      return false;
    }
    return true;
  }

  /** Forget a finished connection: its next record (if any) is logged normally. */
  endConnection(connectionId: string): void {
    this.offSince.delete(connectionId);
  }
}
