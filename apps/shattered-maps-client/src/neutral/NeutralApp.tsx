import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { NeutralProvider, useNeutral } from "./state";
import { activeMap, type NeutralState, type Selection } from "./store";
import { EMPTY_INDEX, buildFindIndex, search, type AreaGroup, type PlaceHit, type RoomHit } from './find';
import { isEmptySnapshot, seedOf, seedOfTarget, type ArrangeTarget, type LandMode } from './arrange';
import type { ArrangeGrain } from './arrangeDrag';
import { loadPlacement, savePlacement } from './placementMode';
import type { ItemStatus } from './review';
import { placeOf } from './goto';
import { breadcrumb, children, type Focus } from './zoom';
import AccountBar from './components/AccountBar';
import AreaFinder from './components/AreaFinder';
import ArrangeBar from './components/ArrangeBar';
import CreatePanel from './components/CreatePanel';
import DraftBanner from './components/DraftBanner';
import FileBar from './components/FileBar';
import FindPanel from './components/FindPanel';
import FlagPanel from './components/FlagPanel';
import FlagQueue from './components/FlagQueue';
import SubmissionQueue from './components/SubmissionQueue';
import LegacyNotice from './components/LegacyNotice';
import LayoutPanel from './components/LayoutPanel';
import MapLayoutPanel from './components/MapLayoutPanel';
import ExportPanel from './components/ExportPanel';
import ReviewPanel from './components/ReviewPanel';
import RoomPanel from './components/RoomPanel';
import SliceView from './components/SliceView';
import ZoomControl from './components/ZoomControl';
import { ServiceBridge, useService, type ServiceProps } from './service/serviceState';
import '../styles/neutral-base.scss';
import styles from '../styles/NeutralApp.module.scss';

/**
 * The Mapper on the neutral map model: zoom from a continent down to one room, gaps and conflicts and off-page links drawn as such, the
 * baseline of a room, and the review of candidates into the audited layer file. The classic editor is retired; `LegacyNotice` offers what it left in the browser.
 */

const today = (): string => new Date().toISOString().slice(0, 10);

/** Where the viewer was before the first choice from a search: what "Back to start" goes back to. */
interface Origin {
  focus: Focus | null;
  floor: number | null;
  selected: Selection | null;
}

function Screen() {
  const { state, dispatch } = useNeutral();
  const { focus, selected, view, log, notice, importReport } = state;
  const service = useService();
  const editReason = service ? service.reasonFor('edit') : null;
  const arrangeReason = service ? service.reasonFor('arrange') : null;
  // the review panel edits the audited file when that is shown, and decides on candidates when they are
  const reviewReason = service ? service.reasonFor(view === 'audited' ? 'edit' : 'accept') : null;
  const [arrangeOn, setArrangeOn] = useState(false);
  const [showSeed, setShowSeed] = useState(false);
  const hasMoves = !isEmptySnapshot(state.arranged);
  // the seed is the audited map with everything moved by hand put back; it is only looked at
  const seen = showSeed && view === 'audited' && hasMoves;
  const seed = useMemo(() => (seen ? seedOf(state.audited, state.arranged) : null), [seen, state.audited, state.arranged]);
  const map = seed ?? activeMap(state);

  const roomStatus = useMemo(() => {
    const latest = new Map<string, ItemStatus>();
    for (const d of log.decisions) if (d.kind === 'room') latest.set(d.id, d.status);
    return latest;
  }, [log]);
  const statusOf = useCallback((id: string): ItemStatus => roomStatus.get(id) ?? 'candidate', [roomStatus]);

  const selectedRoomId = selected?.kind === 'room' ? selected.id : selected?.kind === 'link' ? (map.links.find((l) => l.id === selected.id)?.from ?? null) : null;
  const empty = map.continents.length === 0;

  // finding a place: the box, the results (worked out one frame after the typing, so a long list is not drawn per keystroke), the rooms ringed after a
  // choice, and where the viewer was before the first choice. The index and the rings are worked out from the map shown, so an edit or another view is followed.
  const [text, setText] = useState('');
  const deferred = useDeferredValue(text);
  const [ringQuery, setRingQuery] = useState<string | null>(null);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const [areasOpen, setAreasOpen] = useState(false);
  const wantIndex = text.trim() !== '' || ringQuery !== null;
  const findIndex = useMemo(() => (wantIndex ? buildFindIndex(map) : EMPTY_INDEX), [wantIndex, map]);
  const result = useMemo(() => search(findIndex, deferred), [findIndex, deferred]);
  const matches = useMemo(() => (ringQuery === null ? undefined : search(findIndex, ringQuery).matchIds), [findIndex, ringQuery]);
  // Escape takes the rings off (an arrange drag that is in progress uses the key first: it marks the event used)
  useEffect(() => {
    if (ringQuery === null) return;
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) setRingQuery(null);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [ringQuery]);
  // the first choice from the find bar or the area finder remembers where the viewer was; later ones keep that first place (Back to start)
  const remember = (): void => {
    setOrigin((was) => was ?? { focus, floor: state.floor, selected });
    setFocusRequest((n) => n + 1);
  };
  const begin = (): void => {
    remember();
    setRingQuery(result.query);
  };
  // an area chosen from the finder opens as a click on its box does (the same `focus` step); there is no search, so the rings are left as they are
  const pickFinderArea = (areaId: string): void => {
    remember();
    setAreasOpen(false);
    dispatch({ type: 'focus', focus: { level: 'area', id: areaId } });
  };
  const pickRoom = (room: RoomHit): void => {
    begin();
    dispatch({ type: 'go-to', roomId: room.id });
  };
  const pickArea = (area: AreaGroup): void => {
    begin();
    dispatch({ type: 'go-to', roomId: area.open.roomId, select: false });
  };
  const pickPlace = (place: PlaceHit): void => {
    begin();
    dispatch({ type: 'focus', focus: { level: place.kind, id: place.id } });
  };
  // an exit (or a linked room) that takes the viewer out of the picture they are working on is a first step too, so Back to start can return to it; a
  // stairs arrow or a link to a room of the same picture is not (the floor buttons already go back)
  const goTo = (roomId: string, how: 'go-to' | 'focus'): void => {
    const place = placeOf(map, roomId);
    if (place && focus && !breadcrumb(map, place.focus).some((c) => c.level === focus.level && c.id === focus.id)) remember();
    dispatch(how === 'go-to' ? { type: 'go-to', roomId } : { type: 'focus', focus: { level: 'room', id: roomId } });
  };
  const goBack = (): void => {
    // the button is there only while there is a start to go back to
    dispatch({ type: 'go-back', ...(origin as Origin) });
    setOrigin(null);
    setRingQuery(null);
    setFocusRequest((n) => n + 1);
  };

  // what a drag moves at this level, and what "put this level back" would put back
  const movable = view === 'audited' && focus !== null && focus.level !== 'room';
  // at an area a drag moves the room pressed, or (the switch in the bar) its whole subzone; the other levels have one answer
  const [grain, setGrain] = useState<ArrangeGrain>('room');
  // how a drop lands: only the host can allow the free way (`whoami.freePlacement`); the choice is this browser's, kept under its own key
  const freeAllowed = service?.who.freePlacement === true;
  const [placement, setPlacement] = useState<LandMode>(() => loadPlacement());
  const choosePlacement = (mode: LandMode): void => {
    setPlacement(mode);
    savePlacement(mode);
  };
  const moves = focus && movable ? (focus.level === 'world' ? 'continent' : focus.level === 'continent' ? 'area' : focus.level === 'area' ? (grain === 'room' ? 'room' : 'subzone') : 'room') : null;
  const levelTargets = useMemo<ArrangeTarget[]>(
    () => (focus && movable ? children(state.audited, focus).map((c) => ({ level: c.level, id: c.id })) : []),
    [focus, movable, state.audited],
  );
  const canReset = useMemo(
    () => levelTargets.some((t) => !isEmptySnapshot(seedOfTarget(state.audited, state.arranged, t))),
    [levelTargets, state.audited, state.arranged],
  );

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <h1>Shattered Maps</h1>
        <FileBar />
        <AccountBar />
      </header>

      <DraftBanner />
      <LegacyNotice />

      {notice && (
        <div className={`${styles.notice} ${notice.tone === 'error' ? styles.error : ''}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
          <span>{notice.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => dispatch({ type: 'notice', notice: null })}>
            ×
          </button>
        </div>
      )}

      {importReport && (
        <details className={styles.report} open>
          <summary>
            Read {importReport.rooms} rooms and {importReport.links} exits from the DslMapper document ({importReport.continents} continents, {importReport.areas} areas)
          </summary>
          {importReport.notes.length === 0 ? <p>Nothing was left behind.</p> : <ul>{importReport.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        </details>
      )}

      {focus && !empty && <ZoomControl map={map} focus={focus} onFocus={(f) => dispatch({ type: 'focus', focus: f })} />}

      {focus && !empty && (
        <FindPanel text={text} onText={setText} result={result} onPickPlace={pickPlace} onPickArea={pickArea} onPickRoom={pickRoom} canGoBack={origin !== null} onBack={goBack} ringed={ringQuery !== null} areasOpen={areasOpen} onAreas={() => setAreasOpen((open) => !open)} />
      )}

      {focus && !empty && areasOpen && <AreaFinder map={map} focus={focus} onPickArea={pickFinderArea} />}

      {empty || !focus ? (
        <main className={styles.empty}>
          <h2>{view === 'audited' ? 'The audited file is empty' : 'Nothing in this file'}</h2>
          {service && (
            <p>
              This world has no map yet. <button type="button" onClick={service.openHome}>Open a map…</button> to fill it from its source (a builder can), or start it here with the form below.
            </p>
          )}
          <p>Open a candidates file (a map file from Copilot or the Azah import, or a DslMapper document) and review what is in it into the audited file.</p>
          <CreatePanel />
        </main>
      ) : (
        <main className={styles.main}>
          <div className={styles.map}>
            <ArrangeBar
              on={arrangeOn && movable}
              unavailable={
                arrangeReason ??
                (view !== 'audited' ? 'Arranging works on the audited file: switch to it first.' : focus?.level === 'room' ? 'Zoom out to a subzone to arrange rooms.' : null)
              }
              onToggle={() => {
                setArrangeOn((on) => !on);
                setShowSeed(false);
              }}
              showSeed={seen}
              hasMoves={hasMoves}
              onSeed={() => setShowSeed((on) => !on)}
              undoSteps={state.undo.length}
              onUndo={() => dispatch({ type: 'arrange-undo' })}
              canReset={canReset}
              onReset={() => dispatch({ type: 'arrange-reset', target: levelTargets, meta: { at: today() } })}
              moves={moves}
              grain={movable && focus?.level === 'area' ? grain : undefined}
              onGrain={setGrain}
              freeAllowed={freeAllowed}
              placement={placement}
              onPlacement={choosePlacement}
            />
            <SliceView
              map={map}
              focus={focus}
              floor={state.floor}
              onFloor={(floor) => dispatch({ type: 'floor', floor })}
              onFocus={(f) => dispatch({ type: 'focus', focus: f })}
              onSelectRoom={(id) => dispatch({ type: 'select', selected: { kind: 'room', id } })}
              onGoTo={(roomId) => goTo(roomId, 'go-to')}
              matches={matches}
              focusRequest={focusRequest}
              selectedRoom={selectedRoomId}
              statusOf={view === 'candidates' ? statusOf : undefined}
              arrange={
                arrangeOn && movable && !seen
                  ? { onMove: (target, x, y, mode) => dispatch({ type: 'arrange-move', target, x, y, mode, meta: { at: today() } }), grain, placement, freeAllowed }
                  : undefined
              }
            />
          </div>
          <aside className={styles.side}>
            {reviewReason && <p className={styles.reason}>{reviewReason}</p>}
            {selectedRoomId && (
              <RoomPanel
                map={map}
                roomId={selectedRoomId}
                selectedLink={selected?.kind === 'link' ? selected.id : null}
                onSelectLink={(id) => dispatch({ type: 'select', selected: { kind: 'link', id } })}
                onGoTo={(id) => goTo(id, 'focus')}
              />
            )}
            <FlagPanel />
            <FlagQueue />
            <SubmissionQueue />
            <CreatePanel />
            <fieldset className={styles.gated} disabled={reviewReason !== null} title={reviewReason ?? undefined}>
              <ReviewPanel />
            </fieldset>
            <ExportPanel />
            <fieldset className={styles.gated} disabled={editReason !== null} title={editReason ?? undefined}>
              <LayoutPanel />
              <MapLayoutPanel />
            </fieldset>
          </aside>
        </main>
      )}
    </div>
  );
}

export default function NeutralApp({ initial, service }: { initial?: NeutralState; service?: ServiceProps }) {
  return (
    <NeutralProvider initial={initial} who={service?.who}>
      {service ? (
        <ServiceBridge service={service}>
          <Screen />
        </ServiceBridge>
      ) : (
        <Screen />
      )}
    </NeutralProvider>
  );
}
