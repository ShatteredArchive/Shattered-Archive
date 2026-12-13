/**
 * Records of the archive's agent API turned into the fact lines a model reads. A line is built from chosen fields, what decides something
 * first (level), and never by cutting a record's JSON: that dropped a creature's level.
 */
export type ArchiveRecord = Record<string, unknown>;

/** The longest a name taken from a record may be, so one odd record cannot fill the prompt. */
const MAX_NAME = 60;

const isRecord = (value: unknown): value is ArchiveRecord => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : '');
const amount = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/**
 * The records of a reply, by the property that holds them (`areas`, `creatures`). Never "the first list in the reply": the areas reply
 * starts with a legend of its flags.
 */
export function replyList(json: unknown, property: 'areas' | 'creatures'): ArchiveRecord[] {
  if (!isRecord(json)) return [];
  const list = json[property];
  return Array.isArray(list) ? list.filter(isRecord) : [];
}

const sameTitle = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The creatures recorded in a room of exactly this title (the search also returns every room that merely contains the words). */
export function creaturesInRoom(json: unknown, room: string): ArchiveRecord[] {
  const wanted = text(room);
  return replyList(json, 'creatures').filter((creature) => sameTitle(text(creature.room), wanted));
}

/** The distinct area names of these creatures, in order. */
export function areasOf(creatures: readonly ArchiveRecord[]): string[] {
  return [...new Set(creatures.map((creature) => text(creature.area)).filter((area) => area !== ''))];
}

/** `a goblin guard: level 6, Evil, 120 health, recorded in Ice Goblins`: only what the record holds. */
export function creatureFact(creature: ArchiveRecord): string {
  const level = amount(creature.level);
  const health = amount(creature.health);
  const area = text(creature.area);
  const details = [
    level === undefined ? 'level unknown' : `level ${level}`,
    text(creature.alignment),
    health === undefined ? '' : `${health} health`,
    area === '' ? '' : `recorded in ${area}`,
  ].filter((part) => part !== '');
  return `${text(creature.name) || 'an unnamed creature'}: ${details.join(', ')}`;
}

/** Which area a room of this title is recorded in, with the area's levels when the areas reply holds that exact area. */
export function areaFact(name: string, reply: unknown): string {
  const area = replyList(reply, 'areas').find((candidate) => sameTitle(text(candidate.name), name));
  const min = amount(area?.minLevel);
  const max = amount(area?.maxLevel);
  const details = [text(area?.continent), min === undefined || max === undefined ? '' : `levels ${min} to ${max}`].filter((part) => part !== '');
  return `A room of this name is recorded in the area ${name}${details.length > 0 ? ` (${details.join(', ')})` : ''}`;
}
