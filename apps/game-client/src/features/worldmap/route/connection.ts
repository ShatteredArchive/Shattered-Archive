// apps/game-client/src/features/worldmap/route/connection.ts
//
// Is the connection one the player pays for by the megabyte? The browser says so in two ways (the Network Information API): the player turned the
// data saver on, or the connection is a mobile network. Not every browser has it (Firefox and Safari do not); with no answer the connection is
// taken as not metered, and the setting "also on a metered connection" is the player's own word for the rest.

interface NetworkInformationLike {
  saveData?: boolean;
  /** `cellular`, `wifi`, `ethernet` ... (Chromium on Android). */
  type?: string;
  /** `slow-2g`, `2g`, `3g`, `4g`. */
  effectiveType?: string;
}

interface NavigatorLike {
  connection?: NetworkInformationLike;
}

const SLOW = new Set(['slow-2g', '2g']);

export function isMeteredConnection(nav: object | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  const connection = (nav as NavigatorLike | undefined)?.connection;
  if (!connection) return false;
  return connection.saveData === true || connection.type === 'cellular' || SLOW.has(connection.effectiveType ?? '');
}
