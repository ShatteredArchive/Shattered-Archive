import { applyMapLayout, buildIndex, emptyMap, type BuilderLayout, type MapFile, type MapLayout } from '@shatteredarchive/shattered-maps-core';
import type { AdapterReport } from './adapter';
import {
  acceptLink,
  acceptMany,
  acceptRoom,
  editLink,
  editRoom,
  emptyLog,
  rejectItem,
  reopenItem,
  type ItemKind,
  type LinkEdits,
  type Meta,
  type Outcome,
  type ReviewLog,
  type RoomEdits,
} from './review';
import {
  diffPositions,
  emptySnapshot,
  isEmptySnapshot,
  mergeSeed,
  moveTarget,
  restorePositions,
  seedOfTarget,
  type ArrangeTarget,
  type LandMode,
  type PositionSnapshot,
} from './arrange';
import { placeFromLayout, skippedText } from './layoutApply';
import { placeOf } from './goto';
import { breadcrumb, defaultFocus, type Focus } from './zoom';

/** True when the place the focus names is still in `map` (the world level always is). */
function focusExists(map: MapFile, focus: Focus): boolean {
  return focus.level === 'world' || breadcrumb(map, focus).length > 0;
}

/**
 * The neutral viewer's state: the audited file (what the curator keeps), the candidates file (what is being reviewed), the review log,
 * and where the viewer is looking. A pure reducer; the provider in state.tsx adds persistence of the audited file and the log.
 */

export type ViewName = 'audited' | 'candidates';

export interface Selection {
  kind: ItemKind;
  id: string;
}

export interface NoticeState {
  tone: 'ok' | 'error';
  text: string;
}

/** One step of arranging that can be taken back: what it changed (the old values) and what the seed record and the log were before it. */
export interface UndoEntry {
  positions: PositionSnapshot;
  seed: PositionSnapshot;
  logLength: number;
}

/** How many arranging steps can be taken back (older ones are dropped). */
export const UNDO_LIMIT = 50;

export interface NeutralState {
  audited: MapFile;
  log: ReviewLog;
  /** What the pre-generated seed had for everything that was moved by hand (null: nothing). Kept with the audited file so a reset still works after a reload. */
  arranged: PositionSnapshot;
  /** This session's arranging steps, newest last; any other change to the audited file or the log empties it. */
  undo: UndoEntry[];
  candidates: MapFile | null;
  candidatesName: string | null;
  /** What the last import of a DslMapper document left behind (null for a map file). */
  importReport: AdapterReport | null;
  view: ViewName;
  focus: Focus | null;
  /** `null`: the floor with the most rooms. */
  floor: number | null;
  selected: Selection | null;
  notice: NoticeState | null;
  /** On the editor host: the revision of the shared map this state was last loaded from or saved as. `null` on every other host. */
  serviceRevision: number | null;
}

export type NeutralAction =
  | { type: 'open-candidates'; map: MapFile; name: string; report?: AdapterReport }
  | { type: 'open-audited'; map: MapFile; log?: ReviewLog }
  | { type: 'reset-audited' }
  | { type: 'view'; view: ViewName }
  | { type: 'focus'; focus: Focus }
  | { type: 'floor'; floor: number | null }
  /** Goes to a room named by id (a stairs arrow, an exit that leaves the picture): its subzone, its floor and the room selected, in one step. A room that is not in the map (or is an alias) changes nothing but the notice. */
  | { type: 'go-to'; roomId: string; /** `false`: only look at the place (an area chosen from a search), select nothing. */ select?: boolean }
  /** Back to where the viewer was before a search began. A place that is no longer in the map falls back to the start of the map, with a notice; a selection that is gone is dropped. */
  | { type: 'go-back'; focus: Focus | null; floor: number | null; selected: Selection | null }
  | { type: 'select'; selected: Selection | null }
  | { type: 'accept-room'; id: string; meta: Meta; edits?: RoomEdits }
  | { type: 'accept-link'; id: string; meta: Meta; edits?: LinkEdits }
  | { type: 'accept-many'; items: { kind: ItemKind; id: string }[]; meta: Meta }
  | { type: 'reject'; kind: ItemKind; id: string; meta: Meta }
  | { type: 'reopen'; kind: ItemKind; id: string }
  | { type: 'edit-room'; id: string; edits: RoomEdits; meta: Meta }
  | { type: 'edit-link'; id: string; edits: LinkEdits; meta: Meta }
  /** Puts a Builder layout file's positions on the audited map's rooms (matched by room number); each moved room gets a log line. */
  | { type: 'apply-layout'; layout: BuilderLayout; fileName: string; meta: Meta }
  /** Puts a `shattered-map-layout` file's positions on the audited map (by id; the whole file is refused if the map lacks an id it names); each moved room gets a log line. */
  | { type: 'apply-map-layout'; layout: MapLayout; fileName: string; meta: Meta }
  /** Drags a continent, an area, a subzone (as a block) or a room to a cell of the audited map; a refused move changes nothing. */
  | { type: 'arrange-move'; target: ArrangeTarget; x: number; y: number; /** How it lands; absent is `snap` (whole cells). */ mode?: LandMode; meta: Meta }
  /** Puts things back where the seed had them (one step to undo, however many things are named). A subzone includes its rooms. */
  | { type: 'arrange-reset'; target: ArrangeTarget | ArrangeTarget[]; meta: Meta }
  | { type: 'arrange-undo' }
  /** The shared map from the server replaces the audited file, the log and the seed record (a load, a reload, or a draft put back). */
  | { type: 'service-sync'; map: MapFile; log: ReviewLog; arranged: PositionSnapshot; revision: number; notice?: NoticeState | null }
  /** The server stored a save: the revision moves, the work stays. */
  | { type: 'service-revision'; revision: number; notice?: NoticeState | null }
  /** A builder created something by hand (create.ts built `map`); the audited file becomes it, and the view goes to the new thing. */
  | { type: 'create-entry'; map: MapFile; focus?: Focus; selected?: Selection | null; text: string }
  /** This account deleted what it added (remove.ts built `map`); a selection or place that is gone is left. */
  | { type: 'remove-entry'; map: MapFile; text: string }
  /** A portal switched off or on (create.ts built `map`). */
  | { type: 'portal-state'; map: MapFile; text: string }
  | { type: 'notice'; notice: NoticeState | null };

export function initialState(audited: MapFile = emptyMap(), log: ReviewLog = emptyLog(), arranged: PositionSnapshot = emptySnapshot()): NeutralState {
  return {
    audited,
    log,
    arranged,
    undo: [],
    candidates: null,
    candidatesName: null,
    importReport: null,
    view: 'audited',
    focus: defaultFocus(audited),
    floor: null,
    selected: null,
    notice: null,
    serviceRevision: null,
  };
}

/** The map the viewer is showing. */
export function activeMap(state: NeutralState): MapFile {
  return state.view === 'candidates' && state.candidates ? state.candidates : state.audited;
}

const ok = (text: string): NoticeState => ({ tone: 'ok', text });
const bad = (text: string): NoticeState => ({ tone: 'error', text });

function applied(state: NeutralState, outcome: Outcome, text: string): NeutralState {
  return outcome.ok ? { ...state, audited: outcome.audited, log: outcome.log, notice: ok(text) } : { ...state, notice: bad(outcome.reason) };
}

/** A log with one more line for each room a move touched. */
function roomLines(log: ReviewLog, rooms: string[], meta: Meta, text: string): ReviewLog {
  const lead = meta.note ? `${meta.note}: ` : '';
  return {
    version: 1,
    decisions: [
      ...log.decisions,
      ...rooms.map((id) => ({ kind: 'room' as const, id, status: 'edited' as const, at: meta.at, note: `${lead}${text}`, edits: ['position'] })),
    ],
  };
}

const noun = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** What one arranging step changed, written as a sentence for the notice. */
function movedText(changed: PositionSnapshot): string {
  const parts: string[] = [];
  const c = Object.keys(changed.continents).length;
  const a = Object.keys(changed.areas).length;
  const r = Object.keys(changed.rooms).length;
  if (c > 0) parts.push(noun(c, 'continent', 'continents'));
  if (a > 0) parts.push(noun(a, 'area', 'areas'));
  if (r > 0) parts.push(noun(r, 'room', 'rooms'));
  return parts.join(' and ');
}

/** One step that moved things: the new map, a log line per moved room, the seed record and an undo step. */
function stage(state: NeutralState, next: MapFile, changed: PositionSnapshot, meta: Meta, lineText: string, notice: NoticeState): NeutralState {
  return {
    ...state,
    audited: next,
    log: roomLines(state.log, Object.keys(changed.rooms), meta, lineText),
    arranged: mergeSeed(state.arranged, changed),
    undo: [...state.undo, { positions: changed, seed: state.arranged, logLength: state.log.decisions.length }].slice(-UNDO_LIMIT),
    notice,
  };
}

function arranging(state: NeutralState, action: Extract<NeutralAction, { type: 'arrange-move' | 'arrange-reset' }>): NeutralState {
  if (state.view !== 'audited') return { ...state, notice: bad('Arranging works on the audited file: switch to it first.') };
  let next: MapFile;
  let text: string;
  if (action.type === 'arrange-move') {
    const out = moveTarget(state.audited, action.target, action.x, action.y, action.mode ?? 'snap');
    if (!out.ok) return { ...state, notice: bad(out.reason) };
    next = out.map;
    text = 'moved by hand';
  } else {
    const targets = Array.isArray(action.target) ? action.target : [action.target];
    const part = targets.reduce((all, t) => mergeSeed(all, seedOfTarget(state.audited, state.arranged, t)), emptySnapshot());
    next = restorePositions(state.audited, part);
    text = 'put back where the seed had it';
  }
  const changed = diffPositions(state.audited, next);
  if (isEmptySnapshot(changed)) return { ...state, notice: ok(action.type === 'arrange-move' ? 'It is already there.' : 'It is already where the seed had it.') };
  const notice = ok(`${action.type === 'arrange-move' ? 'Moved' : 'Put back'} ${movedText(changed)}.`);
  const staged = stage(state, next, changed, action.meta, text, notice);
  // a reset forgets the seed of what it put back; a move keeps the first value (stage merged it)
  return action.type === 'arrange-move' ? staged : { ...staged, arranged: forgetSeed(state.arranged, changed) };
}

/** The seed record without the things that were just put back. */
function forgetSeed(seed: PositionSnapshot, putBack: PositionSnapshot): PositionSnapshot {
  const drop = <T,>(from: Record<string, T>, ids: Record<string, unknown>): Record<string, T> =>
    Object.fromEntries(Object.entries(from).filter(([id]) => !(id in ids)));
  return { continents: drop(seed.continents, putBack.continents), areas: drop(seed.areas, putBack.areas), rooms: drop(seed.rooms, putBack.rooms) };
}

/** Every action that is not about arranging, and changes the audited file or the log, makes the undo steps stale: they are dropped. */
export function neutralReducer(state: NeutralState, action: NeutralAction): NeutralState {
  const next = reduce(state, action);
  const mine = ['arrange-move', 'arrange-reset', 'arrange-undo', 'apply-layout', 'apply-map-layout'].includes(action.type);
  return !mine && next.undo.length > 0 && (next.audited !== state.audited || next.log !== state.log) ? { ...next, undo: [] } : next;
}

function reduce(state: NeutralState, action: NeutralAction): NeutralState {
  switch (action.type) {
    case 'open-candidates':
      return {
        ...state,
        candidates: action.map,
        candidatesName: action.name,
        importReport: action.report ?? null,
        view: 'candidates',
        focus: defaultFocus(action.map),
        floor: null,
        selected: null,
        notice: ok(`Opened ${action.name}.`),
      };
    case 'open-audited': {
      const showingAudited = state.view === 'audited' || !state.candidates;
      return {
        ...state,
        audited: action.map,
        log: action.log ?? state.log,
        arranged: emptySnapshot(),
        undo: [],
        view: showingAudited ? 'audited' : state.view,
        focus: showingAudited ? defaultFocus(action.map) : state.focus,
        floor: null,
        selected: null,
        notice: ok('Opened the audited file.'),
      };
    }
    case 'service-sync':
      return {
        ...state,
        audited: action.map,
        log: action.log,
        arranged: action.arranged,
        undo: [],
        view: 'audited',
        // keep looking where we were while that place still exists, else start from the top
        focus: state.focus && focusExists(action.map, state.focus) ? state.focus : defaultFocus(action.map),
        floor: null,
        selected: null,
        serviceRevision: action.revision,
        notice: action.notice ?? null,
      };
    case 'service-revision':
      return { ...state, serviceRevision: action.revision, notice: action.notice ?? state.notice };
    case 'create-entry':
      return { ...state, audited: action.map, view: 'audited', focus: action.focus ?? state.focus, selected: action.selected ?? null, notice: ok(action.text) };
    case 'remove-entry': {
      const index = buildIndex(action.map);
      const kept = state.selected !== null && (state.selected.kind === 'room' ? index.rooms.has(state.selected.id) : index.links.has(state.selected.id));
      const focus = state.focus && focusExists(action.map, state.focus) ? state.focus : defaultFocus(action.map);
      return { ...state, audited: action.map, focus, selected: kept ? state.selected : null, notice: ok(action.text) };
    }
    case 'portal-state':
      return { ...state, audited: action.map, notice: ok(action.text) };
    case 'reset-audited': {
      const showingAudited = state.view === 'audited' || !state.candidates;
      return {
        ...state,
        audited: emptyMap(),
        log: emptyLog(),
        arranged: emptySnapshot(),
        undo: [],
        view: showingAudited ? 'audited' : state.view,
        focus: showingAudited ? null : state.focus,
        selected: null,
        notice: ok('The audited file and the review log are empty again.'),
      };
    }
    case 'view': {
      if (action.view === 'candidates' && !state.candidates) return { ...state, notice: bad('Open a candidates file first.') };
      const map = action.view === 'candidates' ? (state.candidates as MapFile) : state.audited;
      const keep = state.focus !== null && breadcrumb(map, state.focus).length > 0;
      return { ...state, view: action.view, focus: keep ? state.focus : defaultFocus(map), floor: null, selected: null };
    }
    case 'focus':
      return { ...state, focus: action.focus, floor: null, selected: action.focus.level === 'room' ? { kind: 'room', id: action.focus.id } : null };
    case 'floor':
      return { ...state, floor: action.floor };
    case 'go-to': {
      const place = placeOf(activeMap(state), action.roomId);
      if (!place) return { ...state, notice: bad('That room is not in this map.') };
      return { ...state, focus: place.focus, floor: place.floor, selected: action.select === false ? null : { kind: 'room', id: action.roomId } };
    }
    case 'go-back': {
      const map = activeMap(state);
      if (action.focus === null || !focusExists(map, action.focus)) return { ...state, focus: defaultFocus(map), floor: null, selected: null, notice: ok('The place you started from is not in this map any more, so this is the start of the map.') };
      const index = buildIndex(map);
      const kept = action.selected !== null && (action.selected.kind === 'room' ? index.rooms.has(action.selected.id) : index.links.has(action.selected.id));
      return { ...state, focus: action.focus, floor: action.floor, selected: kept ? action.selected : null };
    }
    case 'select':
      return { ...state, selected: action.selected };
    case 'accept-room':
      return state.candidates
        ? applied(state, acceptRoom(state.candidates, state.audited, state.log, action.id, action.meta, action.edits), 'Room accepted.')
        : { ...state, notice: bad('Open a candidates file first.') };
    case 'accept-link':
      return state.candidates
        ? applied(state, acceptLink(state.candidates, state.audited, state.log, action.id, action.meta, action.edits), 'Link accepted.')
        : { ...state, notice: bad('Open a candidates file first.') };
    case 'accept-many': {
      if (!state.candidates) return { ...state, notice: bad('Open a candidates file first.') };
      const out = acceptMany(state.candidates, state.audited, state.log, action.items, action.meta);
      const text = `Accepted ${out.accepted} of ${action.items.length}.${out.skipped.length > 0 ? ` ${out.skipped.length} skipped: ${out.skipped[0].reason}.` : ''}`;
      return { ...state, audited: out.audited, log: out.log, notice: out.skipped.length > 0 && out.accepted === 0 ? bad(text) : ok(text) };
    }
    case 'reject': {
      const out = rejectItem(state.log, action.kind, action.id, action.meta);
      return out.ok ? { ...state, log: out.log, notice: ok(`${action.kind === 'room' ? 'Room' : 'Link'} rejected.`) } : { ...state, notice: bad(out.reason) };
    }
    case 'reopen': {
      const out = reopenItem(state.log, action.kind, action.id);
      return out.ok ? { ...state, log: out.log, notice: ok('Back in the queue.') } : { ...state, notice: bad(out.reason) };
    }
    case 'edit-room':
      return applied(state, editRoom(state.audited, state.log, action.id, action.edits, action.meta), 'Room changed.');
    case 'edit-link':
      return applied(state, editLink(state.audited, state.candidates ?? emptyMap(), state.log, action.id, action.edits, action.meta), 'Link changed.');
    case 'apply-layout': {
      const out = placeFromLayout(state.audited, state.log, action.layout, action.fileName, action.meta);
      if (!out.ok) return { ...state, notice: bad(out.reason) };
      const skipped = skippedText(out.report);
      const changed = diffPositions(state.audited, out.audited);
      return {
        ...state,
        audited: out.audited,
        log: out.log,
        arranged: mergeSeed(state.arranged, changed),
        undo: [...state.undo, { positions: changed, seed: state.arranged, logLength: state.log.decisions.length }].slice(-UNDO_LIMIT),
        notice: ok(`Placed ${out.report.placed} room${out.report.placed === 1 ? '' : 's'} from ${action.fileName}${skipped ? `; ${skipped}` : ''}.`),
      };
    }
    case 'apply-map-layout': {
      const out = applyMapLayout(state.audited, action.layout);
      if (!out.ok) return { ...state, notice: bad(`${action.fileName} was not applied: ${out.errors[0]}${out.errors.length > 1 ? ` (and ${out.errors.length - 1} more)` : ''}`) };
      const changed = diffPositions(state.audited, out.map);
      if (isEmptySnapshot(changed)) return { ...state, notice: bad(`${action.fileName} changes nothing: everything it names already stands where it says.`) };
      return stage(state, out.map, changed, action.meta, `placed from ${action.fileName}`, ok(`Placed ${movedText(changed)} from ${action.fileName}.`));
    }
    case 'arrange-move':
    case 'arrange-reset':
      return arranging(state, action);
    case 'arrange-undo': {
      const last = state.undo[state.undo.length - 1];
      if (!last) return { ...state, notice: bad('There is nothing to undo.') };
      return {
        ...state,
        audited: restorePositions(state.audited, last.positions),
        log: { version: 1, decisions: state.log.decisions.slice(0, last.logLength) },
        arranged: last.seed,
        undo: state.undo.slice(0, -1),
        notice: ok('Took back the last move.'),
      };
    }
    case 'notice':
      return { ...state, notice: action.notice };
  }
}

