/** Calls to the opponent card service. Names travel in request bodies only. A rejected promise means the service gave no usable answer. */
import { resolveApiBase } from './config';
import type { Assessment, FlaggedFight, Kit, OpponentCard, PlayerInfo, ScanStatus } from './types';

/** One capitalised word, as the service accepts it. */
export const NAME_RE = /^[A-Za-z][A-Za-z']{1,20}$/;

export interface OpponentCardApi {
  /** null: there is no record of this name. */
  lookup(name: string, signal: AbortSignal): Promise<OpponentCard | null>;
  /** Names on record that start with `prefix`. */
  names(prefix: string, signal: AbortSignal): Promise<string[]>;
  startScan(signal: AbortSignal): Promise<ScanStatus>;
  scanStatus(signal: AbortSignal): Promise<ScanStatus>;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isBound = (value: unknown): boolean => value === null || isCount(value);

const isFlagged = (value: unknown): value is FlaggedFight =>
  isObject(value) && isCount(value.lo) && isBound(value.hi) && (value.reason === 'low' || value.reason === 'high');

const isBase = (value: unknown): boolean =>
  value === null || (isObject(value) && [value.low, value.likely, value.high, value.readings].every(isCount));
const isAbsorbed = (value: unknown): boolean => isObject(value) && isBound(value.typical) && isCount(value.most);

const isPosition = (value: unknown): boolean => value === null || ['low', 'mid', 'high'].includes(value as string);

const isTheoretical = (value: unknown): boolean =>
  value === null || (isObject(value) && isCount(value.hp) && isCount(value.set));

export function isAssessment(value: unknown): value is Assessment {
  return (
    isObject(value) &&
    (value.flag === null || value.flag === 'red' || value.flag === 'unusual' || value.flag === 'none') &&
    (value.why === null || typeof value.why === 'string') &&
    isTheoretical(value.theoretical) &&
    isPosition(value.levelPosition) &&
    isPosition(value.peerPosition) &&
    isCount(value.peers) &&
    isCount(value.readings)
  );
}

const isWords = (value: unknown): boolean => Array.isArray(value) && value.every((word) => typeof word === 'string');
const isList = (value: unknown, is: (entry: Json) => boolean): boolean =>
  Array.isArray(value) && value.every((entry) => isObject(entry) && is(entry));

const isText = (value: unknown): boolean => value === undefined || typeof value === 'string';
export const isPlayer = (value: unknown): value is PlayerInfo =>
  isObject(value) &&
  [value.level, value.lastSeen].every((n) => n === undefined || isCount(n)) &&
  [value.race, value.class, value.org, value.sex, value.craft, value.craftRank, value.status, value.team, value.lastLogin, value.source].every(isText) &&
  (value.onRoster === undefined || typeof value.onRoster === 'boolean');

export function isKit(value: unknown): value is Kit {
  return (
    isObject(value) &&
    isList(value.skins, (skin) => typeof skin.color === 'string' && isWords(skin.slots)) &&
    isList(value.types, (type) => typeof type.group === 'string' && isWords(type.words)) &&
    isWords(value.others) &&
    isWords(value.risks) &&
    isList(value.weapons, (weapon) => typeof weapon.name === 'string' && isWords(weapon.damage) && isWords(weapon.risks))
  );
}

export function isCard(value: unknown): value is OpponentCard {
  return (
    isObject(value) &&
    typeof value.name === 'string' &&
    isBound(value.low) &&
    isBound(value.high) &&
    isCount(value.fights) &&
    isCount(value.used) &&
    Array.isArray(value.flagged) &&
    value.flagged.every(isFlagged) &&
    typeof value.fewFights === 'boolean' &&
    isBase(value.base) &&
    isAbsorbed(value.absorbed) &&
    typeof value.updatedAt === 'string'
  );
}

const isNames = (value: unknown): value is { names: string[] } => isObject(value) && isWords(value.names);

export function isScanStatus(value: unknown): value is ScanStatus {
  return (
    isObject(value) &&
    ['idle', 'running', 'done', 'failed'].includes(value.state as string) &&
    isCount(value.done) &&
    isCount(value.total)
  );
}

export function createOpponentCardApi(
  base: string = resolveApiBase(globalThis.localStorage),
  fetcher: typeof fetch = (input, init) => fetch(input, init),
): OpponentCardApi {
  const post = (path: string, body: object, signal: AbortSignal) =>
    fetcher(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });

  const read = async <T>(response: Response, is: (value: unknown) => value is T): Promise<T> => {
    if (!response.ok) throw new Error(`opponent card service answered ${response.status}`);
    const body: unknown = await response.json();
    if (!is(body)) throw new Error('unexpected answer from the opponent card service');
    return body;
  };

  return {
    async lookup(name, signal) {
      const response = await post('/cards/lookup', { name }, signal);
      if (response.status === 404) return null;
      const card = await read(response, isCard);
      // an assessment of an unknown shape is dropped: the card is still good
      return {
        ...card,
        assessment: isAssessment(card.assessment) ? card.assessment : null,
        kit: isKit(card.kit) ? card.kit : null,
        player: isPlayer(card.player) ? card.player : null,
      };
    },
    async names(prefix, signal) {
      if (!NAME_RE.test(prefix)) return []; // nothing the service would take
      return (await read(await post('/cards/names', { prefix }, signal), isNames)).names;
    },
    async startScan(signal) {
      return read(await post('/scan', {}, signal), isScanStatus);
    },
    async scanStatus(signal) {
      return read(await fetcher(`${base}/scan`, { signal }), isScanStatus);
    },
  };
}
