// apps/game-client/src/features/character/listingCapture.ts
//
// Watches the game's text for one kind of listing and saves it for the character that asked. It runs whether or not anything
// shows the listing.
import { ListenEvent } from '../event-emitter/event-dispatcher';
import type { BlockReader } from '../terminal/blockReader';
import { extractTerminalText } from '../terminal/extractTerminalText';
import { createLineAssembler } from '../terminal/lineAssembler';
import { currentCharacterKey, startCharacterStore } from './characterStore';

export function createListingCapture<T>(options: {
  /** Keys the event listeners, so it must be the capture's own. */
  name: string;
  reader: BlockReader<T>;
  save(characterKey: string, listing: T): void;
  /** A line that is no part of a listing, while a character is playing. */
  other?(characterKey: string, line: string): void;
}): { start(): void; reset(): void } {
  const { name, reader, save, other } = options;
  const lines = createLineAssembler();
  /** The character the listing being read belongs to. */
  let owner: string | null = null;
  let disposers: Array<() => void> = [];

  const keep = (listing: T | null): void => {
    if (listing !== null && owner) save(owner, listing);
  };

  const readLine = (line: string): void => {
    const wasReading = reader.reading();
    keep(reader.line(line));
    const key = currentCharacterKey();
    if (reader.reading()) {
      if (!wasReading) owner = key;
      return;
    }
    if (key) other?.(key, line);
  };

  const onText = (payload: unknown): void => {
    const chunk = extractTerminalText(payload);
    if (!chunk) return;

    lines.push(chunk).forEach(readLine);
    keep(reader.idle(lines.unfinished()));
  };

  const drop = (): void => {
    lines.reset();
    reader.reset();
    owner = null;
  };

  return {
    start() {
      if (disposers.length) return;

      // the character store hears the text first, so a quit line has taken the character out before anything here reads on
      startCharacterStore();
      disposers = [
        ListenEvent<unknown>('shatteredarchive:raw-data', onText, { key: `${name}::terminal` }),
        ListenEvent<{ text?: unknown }>('shatteredarchive:command-sent', (data) => reader.commandSent(String(data?.text ?? '')), {
          key: `${name}::command`,
        }),
        ListenEvent('game:remote-server:open', drop, { key: `${name}::open` }),
        ListenEvent('game:remote-server:close', drop, { key: `${name}::close` }),
      ];
    },
    /** Test-only: stop listening and drop anything half read. */
    reset() {
      disposers.forEach((dispose) => dispose());
      disposers = [];
      drop();
    },
  };
}
