import type { SessionLogStore, SessionSummary } from './sessionLogStore';

/** The media type of a JSON Lines file. */
export const SESSION_FILE_MIME = 'application/x-ndjson';

const MAX_HOST_CHARS = 60;

/** Keep letters, digits, dot, dash and underscore; everything else (path separators, colons, spaces, control characters) becomes `_`. */
function safePart(text: string): string {
  const cleaned = text.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, MAX_HOST_CHARS);
  return cleaned === '' || /^\.+$/.test(cleaned) ? 'unknown' : cleaned;
}

/**
 * `sa-session-<yyyymmdd-hhmmss>-<host>-<port>.jsonl`. The time is UTC, so a file name does not depend on the machine's
 * time zone; the host is made safe for every file system (a name a player's own server picked could hold anything).
 */
export function sessionFileName(summary: Pick<SessionSummary, 'startedAt' | 'host' | 'port'>): string {
  const iso = new Date(summary.startedAt).toISOString(); // 2026-12-15T10:00:00.000Z
  const stamp = `${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 19).replace(/:/g, '')}`;
  return `sa-session-${stamp}-${safePart(summary.host)}-${Math.trunc(summary.port) || 0}.jsonl`;
}

/**
 * The session as a Blob, built from the stored chunks one at a time: the parts are chunk strings handed to the Blob,
 * never one concatenated string, so a long session does not need a string as long as itself (E9).
 */
export async function buildSessionBlob(store: SessionLogStore, sessionId: string): Promise<Blob> {
  const parts: string[] = [];
  for await (const text of store.readChunks(sessionId)) parts.push(text);
  return new Blob(parts, { type: SESSION_FILE_MIME });
}
