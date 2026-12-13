// services/shattered-maps-core/src/discover/integrate.ts
//
// Folds an APPROVED discovery (the JSON file the C# approval job writes, `map-discovery/1`) into a map of the world it was found in, as a new area of "maybe" rooms.
// Pure and deterministic: the map in is not changed, the same file twice changes nothing (the area id is made from the content hash).
//
// The rules (ED1, ED2, ED12):
//   - one world: the world the caller asks for must be the file's world AND the world of the anchor room's id (`az` or `mr`), or nothing is added;
//   - a Simulacrum finding carries its stamp ("Simulacrum-found, to be verified on the DSL") in the source credit of every room, link and the area for good, and a
//     DSL integration refuses a file that carries one: it never becomes DSL data (a file of the DSL has no stamp);
//   - every room, link and the area is sourced `copilot` only, so the rooms are "maybe" rooms (maybe.ts, drawn hatched) and never replace an audited room: the
//     rooms are new ids in a new area, and the anchor keeps every exit it had (a reverse exit is added only on a free slot);
//   - the anchor must be a room of the map; an unknown anchor adds nothing.

import { COPILOT_LINK_CONFIDENCE } from '../maybe.js';
import { normalizeTitle } from '../identity.js';
import { cloneJson, ID_PATTERN, LIMITS, OPPOSITE, type Area, type Continent, type Direction, type Link, type MapFile, type MapSource, type Room } from '../schema.js';
import { DISCOVERY_ROOM_PREFIX, validateMapDiscovery, type DiscoveryWorld, type MapDiscoveryRequest } from './submission.js';

export const CONTRIBUTION_FORMAT = 'map-discovery/1';

/** The stamp a finding of the Simulacrum keeps for good. */
export const SANDBOX_STAMP = 'Simulacrum-found, to be verified on the DSL';

/** The id of the continent that holds every area of findings, in each world's own map. */
export const FOUND_CONTINENT_ID = 'found-by-copilot';

const AREA_PREFIX: Readonly<Record<DiscoveryWorld, string>> = { dsl: 'az-found-', sandbox: 'ma-found-' };

export interface DiscoveryContribution extends MapDiscoveryRequest {
  format: typeof CONTRIBUTION_FORMAT;
  hash: string;
  approvedAt: string;
  /** The stamp; `null` for a DSL finding. */
  verify: string | null;
}

export type ContributionCheck = { ok: true; contribution: DiscoveryContribution } | { ok: false; errors: string[] };

/** The file the approval job wrote: its own fields, then the request rules of `validateMapDiscovery` for the file's world. */
export function validateContribution(input: unknown, world: DiscoveryWorld): ContributionCheck {
  const errors: string[] = [];
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { ok: false, errors: ['The contribution must be an object.'] };
  const file = input as Record<string, unknown>;
  if (file.format !== CONTRIBUTION_FORMAT) errors.push(`format must be "${CONTRIBUTION_FORMAT}".`);
  if (typeof file.hash !== 'string' || !/^[0-9a-f]{16,64}$/.test(file.hash)) errors.push('hash must be a hex hash.');
  if (typeof file.approvedAt !== 'string' || Number.isNaN(Date.parse(file.approvedAt))) errors.push('approvedAt must be a date.');
  if (file.verify !== null && typeof file.verify !== 'string') errors.push('verify must be a text or null.');
  if (file.world !== world) errors.push(`the contribution is of world "${String(file.world)}", not "${world}".`);
  // ED2: the stamp and the world go together
  if (world === 'sandbox' && file.verify !== SANDBOX_STAMP) errors.push('a Simulacrum contribution must carry its "verify on the DSL" stamp.');
  if (world === 'dsl' && file.verify !== null) errors.push('a DSL contribution carries no stamp: a stamped (Simulacrum) finding is never DSL data.');

  const { format: _format, hash: _hash, approvedAt: _approvedAt, verify: _verify, ...request } = file;
  const checked = validateMapDiscovery(request, world, new Date(Date.now() + 365 * 24 * 3_600_000)); // the day was checked on receipt; here only its shape
  if (!checked.ok) errors.push(...checked.errors);
  return errors.length > 0 ? { ok: false, errors } : { ok: true, contribution: input as DiscoveryContribution };
}

export interface IntegrateReport {
  integrated: boolean;
  areaId?: string;
  roomIds?: string[];
  /** Why nothing was added, or what was left out. */
  notes: string[];
}

export interface IntegrateResult {
  map: MapFile;
  report: IntegrateReport;
}

function findRoom(map: MapFile, id: string): { room: Room; area: Area } | undefined {
  for (const c of map.continents) for (const a of c.areas) for (const s of a.subzones) for (const r of s.rooms) if (r.id === id) return { room: r, area: a };
  return undefined;
}


/**
 * Adds the contribution's rooms to `map` as a new area under the continent of findings. `world` is the world `map` belongs to: a contribution of another world,
 * with an anchor of another world's id, with a wrong stamp, or whose anchor the map does not hold adds nothing and says why.
 */
export function integrateDiscovery(map: MapFile, contribution: unknown, world: DiscoveryWorld): IntegrateResult {
  const checked = validateContribution(contribution, world);
  if (!checked.ok) return { map, report: { integrated: false, notes: checked.errors } };
  const c = checked.contribution;
  const notes: string[] = [];
  const refuse = (...why: string[]): IntegrateResult => ({ map, report: { integrated: false, notes: [...notes, ...why] } });

  if (!findRoom(map, c.anchor.roomId)) return refuse(`the anchor room "${c.anchor.roomId}" is not in this map.`);

  const suffix = c.hash.slice(0, 12);
  const prefix = DISCOVERY_ROOM_PREFIX[world];
  const areaId = `${AREA_PREFIX[world]}${suffix}`;
  if (map.continents.some((x) => x.areas.some((a) => a.id === areaId))) return { map, report: { integrated: false, areaId, notes: ['already integrated.'] } };

  const roomId = (key: string): string => `${prefix}f${suffix}-${key}`;
  const outId = (key: string, dir: Direction): string => `${prefix}fl${suffix}-${key}-${dir.toLowerCase()}`;
  const inId = (key: string, dir: Direction): string => `${outId(key, dir)}-in`;
  const taken = new Set<string>();
  for (const x of map.continents) for (const a of x.areas) for (const s of a.subzones) for (const r of s.rooms) taken.add(r.id);
  for (const l of map.links) taken.add(l.id);
  const wanted = [areaId, ...c.rooms.map((r) => roomId(r.key)), ...c.rooms.flatMap((r) => r.exits.flatMap((e) => [outId(r.key, e.dir), inId(r.key, e.dir)]))];
  const clash = wanted.filter((id) => !ID_PATTERN.test(id) || taken.has(id));
  if (clash.length > 0) return refuse(`an id would collide or is not valid: ${clash.slice(0, 3).join(', ')}.`);
  if (taken.size + c.rooms.length > LIMITS.maxRooms) return refuse('the map is full.');

  const out = cloneJson(map);
  const anchor = findRoom(out, c.anchor.roomId)!.room;
  if (normalizeTitle(anchor.title) !== normalizeTitle(c.anchor.title)) notes.push(`the anchor's title in the map is "${anchor.title}", the finding says "${c.anchor.title}".`);

  const source: MapSource = { kind: 'copilot', ref: c.hash.slice(0, 16), date: c.day, ...(c.verify === null ? {} : { credit: c.verify }) };
  const known = new Set(c.rooms.map((r) => r.key));
  const links: Link[] = [];
  const rooms: Room[] = [];
  for (const r of c.rooms) {
    const exits: Room['exits'] = {};
    for (const exit of r.exits) {
      let to: string | null = null;
      if (exit.toKey !== undefined && known.has(exit.toKey)) to = roomId(exit.toKey);
      else if (exit.toTitle !== undefined && normalizeTitle(exit.toTitle) === normalizeTitle(c.anchor.title)) to = anchor.id;
      exits[exit.dir] = outId(r.key, exit.dir);
      links.push({
        id: outId(r.key, exit.dir), from: roomId(r.key), dir: exit.dir, to,
        state: to === null ? 'unknown-target' : 'candidate',
        confidence: to === null ? 0 : COPILOT_LINK_CONFIDENCE,
        offPage: to === anchor.id, traversals: 0, reverse: false, sources: [source],
      });
      if (to !== anchor.id) continue;
      // the way back: the anchor gets the opposite exit only on a free slot, so an audited exit is never replaced
      const back = OPPOSITE[exit.dir];
      if (anchor.exits[back] !== undefined) {
        notes.push(`the anchor already has an exit ${back}: left as it is (the found room "${r.title}" is not joined from it).`);
        continue;
      }
      anchor.exits[back] = inId(r.key, exit.dir);
      links.push({ id: inId(r.key, exit.dir), from: anchor.id, dir: back, to: roomId(r.key), state: 'candidate', confidence: COPILOT_LINK_CONFIDENCE, offPage: true, traversals: 0, reverse: false, sources: [source] });
    }
    rooms.push({ id: roomId(r.key), title: r.title, ...(r.sector === undefined ? {} : { sector: r.sector }), exits, sources: [source] });
  }

  const continent: Continent =
    out.continents.find((x) => x.id === FOUND_CONTINENT_ID) ?? out.continents[out.continents.push({ id: FOUND_CONTINENT_ID, name: 'Found by Copilot', areas: [] }) - 1];
  const area: Area = {
    id: areaId,
    name: `Found by Copilot: ${c.rooms[0]?.title ?? 'new rooms'}`.slice(0, LIMITS.shortText),
    placement: null,
    subzones: [{ id: `${areaId}-rooms`, name: 'Found rooms', kind: 'consistent', rooms }],
    sources: [source],
  };
  continent.areas.push(area);
  out.links.push(...links);
  return { map: out, report: { integrated: true, areaId, roomIds: rooms.map((r) => r.id), notes } };
}
