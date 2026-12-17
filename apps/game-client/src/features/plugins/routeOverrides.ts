// Editable default routes for a plugin: the plugin ships its routes (ordered lists of game commands) as defaults and the user may
// override any one. The stored value is `{ [routeId]: string[] }` holding ONLY the routes that were changed; a route with no entry
// follows the plugin's default (including future fixes to it), and deleting its entry is "reset to default".
// Used by the `routes` config field (the editor) and by plugins that resolve their routes (the quest bot).

export type RouteOverrides = Record<string, string[]>;

export const MAX_ROUTE_COMMANDS = 400;
export const MAX_COMMAND_LENGTH = 120;

/** One command per line; blank lines and surrounding spaces are dropped. */
export function commandsFromText(text: string): string[] {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

export const textFromCommands = (commands: readonly string[]): string => commands.join('\n');

/** The commands as a route may hold them, or the reason they cannot (too many, too long, not text). */
export function validateCommands(commands: unknown): { ok: true; commands: string[] } | { ok: false; reason: string } {
  if (!Array.isArray(commands)) return { ok: false, reason: 'a route is a list of commands' };
  const cleaned = commands.map((c) => (typeof c === 'string' ? c.trim() : null));
  if (cleaned.some((c) => c === null || c === '')) return { ok: false, reason: 'every command must be non-empty text' };
  if (cleaned.length > MAX_ROUTE_COMMANDS)
    return { ok: false, reason: `a route holds at most ${MAX_ROUTE_COMMANDS} commands` };
  const long = (cleaned as string[]).find((c) => c.length > MAX_COMMAND_LENGTH);
  if (long)
    return { ok: false, reason: `a command is limited to ${MAX_COMMAND_LENGTH} characters ("${long.slice(0, 20)}…")` };
  return { ok: true, commands: cleaned as string[] };
}

function sanitize(src: Record<string, unknown>): RouteOverrides {
  const out: RouteOverrides = {};
  for (const [id, value] of Object.entries(src)) {
    const v = validateCommands(value);
    if (id && v.ok) out[id] = v.commands;
  }
  return out;
}

/** Reads the stored value. Anything unreadable is "no overrides": a damaged value never stops a plugin. */
export function parseRouteOverrides(raw: unknown): RouteOverrides {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return sanitize(raw as Record<string, unknown>);
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? sanitize(parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** `{}` when nothing is overridden, so the stored setting equals the default and is not saved at all. */
export function stringifyRouteOverrides(overrides: RouteOverrides): string {
  return Object.keys(overrides).length ? JSON.stringify(overrides) : '{}';
}

export const isRouteCustomized = (overrides: RouteOverrides, id: string): boolean => Object.hasOwn(overrides, id);

/** The route with `id` set to `commands`; when they equal the default the override is dropped (there is nothing to customize). */
export function withRoute(
  overrides: RouteOverrides,
  id: string,
  commands: string[],
  defaultCommands: readonly string[],
): RouteOverrides {
  const next = { ...overrides };
  if (commands.length === defaultCommands.length && commands.every((c, i) => c === defaultCommands[i])) delete next[id];
  else next[id] = commands;
  return next;
}

export function withoutRoute(overrides: RouteOverrides, id: string): RouteOverrides {
  const next = { ...overrides };
  delete next[id];
  return next;
}
