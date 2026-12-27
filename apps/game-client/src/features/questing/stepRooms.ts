// apps/game-client/src/features/questing/stepRooms.ts
//
// A room for each step that acts in a place. A shop sale, a purchase or a vault put does nothing in the wrong room, so a step can name the room
// it must be done in (the title the game prints for it) and the engine does not send the step until the game says the bot is in that room.
// The setting `stepRooms` is JSON text: an object from step name to room title. A step with no room named is not checked. Pure.

export const STEP_NAMES = ['sell', 'buy', 'pouch', 'vault', 'egg', 'bees'] as const;
export type StepName = (typeof STEP_NAMES)[number];

export interface ParsedStepRooms {
  rooms: Partial<Record<StepName, string>>;
  /** One line for each entry that was left out, for the player to read. */
  problems: string[];
}

/** The setting in, the rooms out. A damaged value is no rooms at all, and says so. */
export function parseStepRooms(setting: unknown): ParsedStepRooms {
  const text = String(setting ?? '').trim();
  if (text === '' || text === '{}') return { rooms: {}, problems: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { rooms: {}, problems: ['The step rooms are not valid JSON, so none were used.'] };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return { rooms: {}, problems: ['The step rooms must be an object of step name and room, so none were used.'] };
  const rooms: Partial<Record<StepName, string>> = {};
  const problems: string[] = [];
  for (const [step, room] of Object.entries(raw as Record<string, unknown>)) {
    if (!(STEP_NAMES as readonly string[]).includes(step)) {
      problems.push(`Step "${step}" is not one of ${STEP_NAMES.join(', ')}: left out.`);
      continue;
    }
    if (typeof room !== 'string' || room.trim() === '') {
      problems.push(`Step "${step}" has no room title: left out.`);
      continue;
    }
    rooms[step as StepName] = room.trim();
  }
  return { rooms, problems };
}

const plain = (title: string): string =>
  title
    .replace(/\x1b\[[0-9;]*m/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/** The room the game reports is the room wanted, without colour codes, case or extra spaces. */
export function sameRoom(title: string | null, wanted: string): boolean {
  return title !== null && plain(title) === plain(wanted);
}
