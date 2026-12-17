// The record shapes of a client-side session log. They equal the game server's JSONL lines
// (services-server/src/logger-service.ts: type, subtype, level, timestamp, payload) so a file a player downloads
// reads exactly like one the server wrote, and tools that read server logs (the DSL log viewer, Copilot's log reader)
// accept it. Pure and isomorphic like the rest of this package; the phone app runs a parity-checked copy.
//
// Game text is stored RAW: ANSI colour codes and BEL/OSC sequences are kept byte for byte. JSON escapes the control
// characters in the line and parsing the line gives the original string back.

export interface SessionLogRecord {
  /** The event name, as the server writes it (`game:remote-server:raw`, `game:client:input`) or a client-only one. */
  type: string;
  /** The payload's own `type` when it is an object that has one (the server derives it the same way), else ''. */
  subtype: string;
  level: string;
  /** ISO 8601 with milliseconds, UTC: what the server's winston timestamp writes. */
  timestamp: string;
  payload: unknown;
}

/** The server logs both directions at debug level; so do the client records. */
const LEVEL = 'debug';

/** `new Date(ms).toISOString()`, the format of the server's timestamps. */
export function toIsoTimestamp(ms: number): string {
  return new Date(ms).toISOString();
}

/** Text from the MUD: `{type:'raw', data}`, as the server logs what it relays. */
export function buildRawRecord(data: string, timestamp: string): SessionLogRecord {
  return { type: 'game:remote-server:raw', subtype: 'raw', level: LEVEL, timestamp, payload: { type: 'raw', data } };
}

/**
 * A line the player (or a script) sent. The server logs the client's WebSocket message as a JSON STRING, so the payload
 * is the text `{"type":"data","data":"<text>"}`, and `subtype` is empty because a string has no `type`.
 */
export function buildInputRecord(text: string, timestamp: string): SessionLogRecord {
  return {
    type: 'game:client:input',
    subtype: '',
    level: LEVEL,
    timestamp,
    payload: JSON.stringify({ type: 'data', data: text }),
  };
}

/** The target of the session, in the shape of the server's first client message (a JSON string payload). */
export function buildConnectRecord(host: string, port: number, timestamp: string): SessionLogRecord {
  return {
    type: 'game:client:input',
    subtype: '',
    level: LEVEL,
    timestamp,
    payload: JSON.stringify({ type: 'connect', host, port }),
  };
}

export interface SessionStartInfo {
  host: string;
  port: number;
  /** True when logging was turned on after the connection was already open: earlier text is not in the file. */
  startedMidConnection: boolean;
}

/** Client-only marker: the first record of a session file. */
export function buildSessionStartRecord(info: SessionStartInfo, timestamp: string): SessionLogRecord {
  return {
    type: 'game:client:session:start',
    subtype: '',
    level: LEVEL,
    timestamp,
    payload: { host: info.host, port: info.port, startedMidConnection: info.startedMidConnection },
  };
}

/** Client-only marker: the last record of a session file that ended in an orderly way. */
export function buildSessionEndRecord(reason: string, timestamp: string): SessionLogRecord {
  return { type: 'game:client:session:end', subtype: '', level: LEVEL, timestamp, payload: { reason } };
}

/** One JSONL line: the record as JSON and the newline the server's file transport adds. */
export function toJsonlLine(record: SessionLogRecord): string {
  return `${JSON.stringify(record)}\n`;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * The UTF-8 byte length of a string, without TextEncoder (this package has no DOM or Node types). A surrogate pair is
 * one 4-byte character; a lone surrogate counts 3 bytes, as an encoder writes it (U+FFFD).
 */
export function recordBytes(line: string): number {
  let bytes = 0;
  for (let i = 0; i < line.length; i += 1) {
    const code = line.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && isLowSurrogate(line.charCodeAt(i + 1))) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}
