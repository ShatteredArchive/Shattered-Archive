export const FILE_NAME_MAX = 200;
const WILDCARD = '*';

/**
 * A plain file name: not empty, not a dot name, no separator and no control character, at most `FILE_NAME_MAX` characters. The one rule
 * for a name from the config (the withhold list) and for a name a source lists, so neither can ever stand for a path.
 */
export function isPlainFileName(name: string): boolean {
  return name.length > 0 && name.length <= FILE_NAME_MAX && name !== '.' && name !== '..' && !/[\\/\u0000-\u001f]/.test(name);
}

/**
 * A withhold entry: a plain file name, or a plain prefix followed by one `*` (`arkane_*`). Anything else (a bare `*`, a `*` in the
 * middle, a path) is refused, so an entry can never match more than a file-name prefix.
 */
export function isWithholdEntry(entry: string): boolean {
  const stem = entry.endsWith(WILDCARD) ? entry.slice(0, -1) : entry;
  return !stem.includes(WILDCARD) && isPlainFileName(stem);
}

/** Whether a withhold entry holds back this file. */
export function withholdMatches(entry: string, file: string): boolean {
  return entry.endsWith(WILDCARD) ? file.startsWith(entry.slice(0, -1)) : entry === file;
}
