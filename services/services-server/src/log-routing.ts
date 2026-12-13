// services/services-server/src/log-routing.ts
/**
 * Which log folder a game connection belongs to. The game-server proxies BOTH the production game and the Simulacrum (the owner's own
 * experimental MUD). Their records must never share a folder: Copilot follows one connection at a time, and two sessions interleaved in
 * the same files made it watch the wrong one. A connection to one of the sandbox targets is logged by a second logger (its own folder);
 * every other connection, and every record written before a target is known, goes to the main one.
 *
 * Pure: no file, no environment. The caller builds the second logger and passes the environment value in.
 */

/** Parses a comma-separated `host:port` list (`SANDBOX_LOG_TARGETS`). Entries that are not `host:port` are dropped, case is folded. */
export function parseTargets(text: string | undefined): string[] {
  if (text === undefined) return [];
  const out: string[] = [];
  for (const entry of text.split(',')) {
    const match = /^([^\s:]+):(\d{1,5})$/.exec(entry.trim().toLowerCase());
    if (match === null) continue;
    const port = Number(match[2]);
    if (port < 1 || port > 65535) continue;
    out.push(`${match[1]}:${port}`);
  }
  return out;
}

/** True when `host:port` is one of `targets` (both already normalised by {@link parseTargets}). Anything that is not a host and a port is false. */
export function isSandboxTarget(host: unknown, port: unknown, targets: readonly string[]): boolean {
  if (typeof host !== 'string' || host.trim() === '') return false;
  const number = Number(port);
  if (!Number.isInteger(number)) return false;
  return targets.includes(`${host.trim().toLowerCase()}:${number}`);
}

/**
 * The target of a client's first message, when it is a connect message (`{"type":"connect","host":...,"port":...}`); undefined for
 * anything else (invalid JSON, another message type).
 */
export function connectTarget(raw: string): { host: unknown; port: unknown } | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const record = parsed as Record<string, unknown>;
  return record.type === 'connect' ? { host: record.host, port: record.port } : undefined;
}
