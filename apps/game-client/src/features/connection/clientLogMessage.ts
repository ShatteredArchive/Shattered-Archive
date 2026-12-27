// apps/game-client/src/features/connection/clientLogMessage.ts
//
// What the client prints to its own terminal (the quest bot, the route walker, the session log, a script) never reaches the game, so the server's log
// of a run held only what the player sent and the game answered: the reason a walk stopped or a shortcut was given up was not in it. The connection hook
// sends each such line to the game server as a `{ type: 'client-log' }` message. The server already writes every client message to its log
// (`game:client:input`, the payload keeps this type, so a reader tells it from a sent command, `type: 'data'`) and forwards only `data` to the game,
// so this needs no server change and the game never sees it. Pure: no socket, no events.

/** A line the client printed, as the server's log keeps it. */
export interface ClientLogMessage {
  type: 'client-log';
  /** The tag in square brackets that opens the line, lower case (`questbot`, `route`, `session log`). */
  source: string;
  /** The line without colour codes and without its tag. */
  text: string;
}

/** The longest line kept: a line of the client is a sentence, a longer one is cut rather than dropped. */
export const CLIENT_LOG_MAX_LENGTH = 600;

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;
const TAGGED = /^\[([^\]]{1,40})\]\s*(.*)$/;

/**
 * The messages for the text the client wrote to the terminal: one per line that opens with a `[Tag]` (the lines of the client's own features).
 * A command echo (`> look`), a blank line and untagged text are not logged: the first is already in the log as the command itself.
 */
export function clientLogMessages(rawText: string): ClientLogMessage[] {
  const out: ClientLogMessage[] = [];
  for (const line of rawText.split(/\r?\n/)) {
    const plain = line.replace(ANSI, '').replace(CONTROL, '').trim();
    const tagged = TAGGED.exec(plain);
    if (tagged === null) continue;
    const text = tagged[2].trim();
    if (text === '') continue;
    out.push({
      type: 'client-log',
      source: tagged[1].trim().toLowerCase(),
      text: text.length > CLIENT_LOG_MAX_LENGTH ? `${text.slice(0, CLIENT_LOG_MAX_LENGTH)}…` : text,
    });
  }
  return out;
}
