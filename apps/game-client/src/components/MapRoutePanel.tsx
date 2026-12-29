// apps/game-client/src/components/MapRoutePanel.tsx
//
// The route to the destination, as words, in the least room: where it goes and the next step, with the rest folded under one button (the steps, the
// areas crossed, the options in force). It is the body of the route window (RouteWindow.tsx), which owns the chrome, Clear and Route. It only shows what the
// route service says (features/worldmap/route/routeService.ts); the line on the picture is drawn by the map window. With fog of war on, a room the player
// has not seen is not named: its step says the direction only (the route must not leak the map).

import React from 'react';
import type { Direction, RouteStep } from '@shatteredarchive/shattered-maps-core';
import type { Approach } from '../features/worldmap/api';
import { gateHint } from '../features/worldmap/route/gateHints';
import type {
  AvoidOption,
  IgnoredOption,
  RouteState,
  RouteSummary,
  UnavailableReason,
} from '../features/worldmap/route/routeService';
import type { RouteSettings } from '../features/worldmap/route/routeSettings';
import type { TaleState } from '../features/worldmap/route/taleGuide';
import route from '../styles/MapRoutePanel.module.scss';

export interface MapRoutePanelProps {
  state: RouteState;
  settings: RouteSettings;
  /** The rooms fog of war lets the player name; null when fog is off. */
  visible: ReadonlySet<string> | null;
  /** The tale being followed, shown under the next step with its Next step and Stop following buttons. */
  tale?: { state: TaleState; next: () => void; stop: () => void };
  /** Lifts the route options named: the Allow button of a no-route answer that names some. Without it the button is not drawn. */
  onAllow?: (options: readonly AvoidOption[]) => void;
}

/** The most areas named in "a way through ...": the rest are counted. */
const MAX_VIA_AREAS = 4;

/** A list in words: "water", "water and oceans", "water, oceans and air". */
function wordsOf(options: readonly AvoidOption[]): string {
  const words = options.map((option) => OPTION_WORDS[option]);
  return [words.slice(0, -1).join(', '), words[words.length - 1]].filter(Boolean).join(' and ');
}

/** "Allowing it gives a way through A › B › C and 2 more." */
function viaText(many: boolean, via: readonly string[]): string {
  const lead = many ? 'Allowing them together gives a way' : 'Allowing it gives a way';
  if (via.length === 0) return `${lead}.`;
  const shown = via.slice(0, MAX_VIA_AREAS).join(' › ');
  const rest = via.length - MAX_VIA_AREAS;
  return `${lead} through ${shown}${rest > 0 ? ` and ${rest} more` : ''}.`;
}

/** "Puxnu'kiza (Oceans), 1 zone away, starting in ocean": one area a way exists from. */
function approachText(approach: Approach, hint: string | null): string {
  const where = approach.continentName === null ? approach.name : `${approach.name} (${approach.continentName})`;
  const away = `${approach.hops} zone${approach.hops === 1 ? '' : 's'} away`;
  return `${where}, ${away}${approach.startSector === null ? '' : `, starting in ${approach.startSector}`}${hint === null ? '' : `; ${hint}`}`;
}

const DIRECTION_WORDS: Record<Direction, string> = {
  N: 'north',
  NE: 'northeast',
  E: 'east',
  SE: 'southeast',
  S: 'south',
  SW: 'southwest',
  W: 'west',
  NW: 'northwest',
  U: 'up',
  D: 'down',
};

const OPTION_WORDS: Record<AvoidOption, string> = {
  dangerous: 'dangerous areas',
  kingdoms: 'the kingdoms you chose',
  water: 'water',
  oceans: 'oceans',
  air: 'air',
  mazes: 'mazes',
  locked: 'locked doors',
};

const UNAVAILABLE: Record<UnavailableReason, string> = {
  'no-position': 'The map has not placed you yet. Walk into a room, and the route follows.',
  offline: 'The map is offline.',
  error: 'The map could not tell where you are.',
  'not-published': 'No map has been published yet.',
  unmapped: 'You are somewhere the map does not show, so there is no way to start from.',
  'ambiguous-area': 'Several areas have a room like this one. Say which room you are in (select it, then I am here).',
  'start-unmapped': 'The room you are in is not on the published map.',
  'broken-route': 'This saved route cannot be followed as it is.',
};

/** What the route was searched with, as the short names shown in the chips. */
function optionChips(settings: RouteSettings, ignored: readonly IgnoredOption[]): { name: string; applied: boolean }[] {
  const chips: { name: string; applied: boolean }[] = [];
  const add = (on: boolean, name: string, option?: IgnoredOption): void => {
    if (on) chips.push({ name, applied: option === undefined || !ignored.includes(option) });
  };
  add(settings.avoidWater, 'Avoids water');
  add(settings.avoidOceans, 'Avoids oceans');
  add(settings.avoidAir, 'Avoids air');
  add(settings.avoidMazes, 'Avoids mazes');
  add(settings.avoidDangerous, 'Avoids dangerous areas', 'dangerous');
  add(
    settings.avoidKingdoms.length > 0,
    `Avoids ${settings.avoidKingdoms.length} kingdom${settings.avoidKingdoms.length === 1 ? '' : 's'}`,
    'kingdoms',
  );
  add(settings.allowLocked, 'Goes through locked doors');
  return chips;
}

function stepText(step: RouteStep, summary: RouteSummary, visible: ReadonlySet<string> | null): string {
  // a step with no direction is a shortcut: what to type is what worked before
  const way = step.dir === null ? (step.shortcut?.label ?? step.command) : DIRECTION_WORDS[step.dir];
  const named = step.to === summary.goal ? undefined : summary.titles[step.to];
  // a room fog hides keeps its name to itself: the direction is all the step says (C2)
  const place = named !== undefined && (visible === null || visible.has(step.to)) ? ` to ${named}` : '';
  const flags = [
    step.shortcut ? 'you have used this' : '',
    // a typed exit learned from play and not yet confirmed: it has worked for others, so it is not promised
    step.typedState !== undefined && step.typedState !== 'confirmed' ? 'has worked before, not confirmed' : '',
    step.door ? (step.door === 'locked' ? 'locked door' : 'door') : '',
    step.floorChange ? `goes ${step.floorChange}` : '',
  ].filter((flag) => flag !== '');
  return `${way}${place}${flags.length > 0 ? ` (${flags.join(', ')})` : ''}`;
}

const TaleLine: React.FC<NonNullable<MapRoutePanelProps['tale']>> = ({ state, next, stop }) => {
  if (state.phase === 'idle') return null;
  if (state.phase === 'ended') {
    return (
      <p className={route.note} role="status" data-testid="route-tale">
        {state.notice}
      </p>
    );
  }
  const last = state.step === state.total - 1;
  return (
    <div className={route.tale} role="group" aria-label="Tale" data-testid="route-tale">
      <p className={route.taleStep} role="status">
        <strong>{state.title}</strong> · step {state.step + 1} of {state.total}: {state.label}
        {state.reached ? ' (reached)' : ''}
      </p>
      {state.notice && <p className={route.note}>{state.notice}</p>}
      <div className={route.taleButtons}>
        <button type="button" className={route.action} onClick={next}>
          {last ? 'Finish the tale' : 'Next step'}
        </button>
        <button type="button" className={route.action} onClick={stop}>
          Stop following
        </button>
      </div>
    </div>
  );
};

const MapRoutePanel: React.FC<MapRoutePanelProps> = ({ state, settings, visible, tale, onAllow }) => {
  const [folded, setFolded] = React.useState(true);
  // the options a no-route answer says would open a way, and so the Allow button's target
  const blockers: readonly AvoidOption[] =
    state.phase !== 'no-route' ? [] : state.blockedBy !== null ? [state.blockedBy] : state.blockedByMany;
  const summary = state.phase === 'route' || state.phase === 'tentative' ? state.route : null;
  const at = state.phase === 'route' ? state.at : 0;
  const ignored = 'ignored' in state ? state.ignored : [];
  const steps = summary ? summary.steps.slice(at) : [];
  // the areas still ahead, by name: an area the site's list does not name is left out
  const crossed = summary
    ? summary.areaIds.filter((id) => id in summary.areaNames).map((id) => summary.areaNames[id])
    : [];

  const headline = ((): string => {
    switch (state.phase) {
      case 'idle':
        return state.notice ?? 'No destination yet. Select a room on the map, then press Route.';
      case 'searching':
        return 'Finding the way…';
      case 'route':
        return steps.length === 0
          ? 'You are at the end of the route.'
          : `Next: ${stepText(steps[0], state.route, visible)} · ${steps.length} step${steps.length === 1 ? '' : 's'} left`;
      case 'tentative':
        return `You may be in one of ${state.candidates} rooms. This is the way from the likeliest.`;
      case 'arrived':
        return state.sure ? 'You have arrived.' : 'You are probably at the destination.';
      case 'no-route':
        if (state.blockedBy !== null)
          return `No way was found while avoiding ${OPTION_WORDS[state.blockedBy]}. ${viaText(false, state.via)}`;
        if (state.blockedByMany.length > 0)
          return `No way was found while avoiding ${wordsOf(state.blockedByMany)} together. ${viaText(true, state.via)}`;
        return state.nothingHelps && optionChips(settings, ignored).some((chip) => chip.applied)
          ? 'No way was found on the map from here, and none of the route options you have on would open one.'
          : 'No way was found on the map from here.';
      case 'limit':
        return 'The way is too long to search. Choose a nearer destination.';
      case 'error':
        return 'The map could not be read just now. It tries again when you move.';
      default:
        // a broken route names its step, which no fixed line can
        return state.reason === 'broken-route' ? state.message : UNAVAILABLE[state.reason];
    }
  })();

  const destination = 'destination' in state ? state.destination : null;
  const chips = destination ? optionChips(settings, ignored) : [];
  const ignoredText = ignored.map((option) =>
    option === 'dangerous'
      ? 'The site does not say which areas are dangerous, so that option is not applied.'
      : 'The site does not say which areas are kingdoms, so that option is not applied.',
  );

  // What the site has seen of gates to the areas the route is blocked towards: the destination's own areas (every rule that is not an approach) and each approach.
  const approachIds = state.phase === 'no-route' ? new Set(state.approaches.map((a) => a.areaId)) : new Set<string>();
  const destinationGates =
    state.phase === 'no-route'
      ? Object.entries(state.gateRules)
          .filter(([areaId]) => !approachIds.has(areaId))
          .map(([, rules]) => gateHint(rules))
          .filter((hint): hint is string => hint !== null)
      : [];

  return (
    <div className={route.body} role="group" aria-label="Route" data-state={state.phase}>
      {destination && (
        <p className={route.destination}>
          To <strong>{destination.label}</strong>
        </p>
      )}
      <p className={route.headline} role="status" aria-live="polite" data-testid="route-headline">
        {headline}
      </p>
      {onAllow && blockers.length > 0 && (
        <button type="button" className={route.action} data-testid="route-allow" onClick={() => onAllow(blockers)}>
          Allow {wordsOf(blockers)}
        </button>
      )}
      {state.phase === 'no-route' && state.approaches.length > 0 && (
        <>
          <p className={route.note} data-testid="route-approaches-intro">
            With the options you have on, a way does exist from these areas near the destination. This is a suggestion, not a route:
          </p>
          <ul className={route.approaches} aria-label="Areas a way exists from" data-testid="route-approaches">
            {state.approaches.map((approach) => (
              <li key={approach.areaId}>{approachText(approach, gateHint(state.gateRules[approach.areaId]))}</li>
            ))}
          </ul>
          {state.moreApproaches > 0 && (
            <p className={route.note} data-testid="route-approaches-more">
              {state.moreApproaches} more not shown.
            </p>
          )}
        </>
      )}
      {destinationGates.length > 0 && (
        <p className={route.note} data-testid="route-gate-hint">
          Seen in the destination's area: {destinationGates.join('; ')}. Not a promise, a gate can still fail.
        </p>
      )}
      {tale && <TaleLine {...tale} />}
      {ignoredText.map((text) => (
        <p key={text} className={route.note}>
          {text}
        </p>
      ))}
      {destination && (steps.length > 0 || chips.length > 0) && (
        <>
          <button
            type="button"
            className={route.fold}
            aria-expanded={!folded}
            aria-controls="route-details"
            onClick={() => setFolded((f) => !f)}
          >
            {folded ? '▸' : '▾'} {steps.length > 0 ? `Steps (${steps.length})` : 'Route options'}
          </button>
          {!folded && (
            <div id="route-details" className={route.details}>
              {crossed.length > 1 && <p className={route.note}>Through {crossed.join(' › ')}.</p>}
              {steps.length > 0 && summary && (
                <ol className={route.steps} aria-label="Steps">
                  {steps.map((step, i) => (
                    <li key={`${at + i}`} aria-current={i === 0 ? 'step' : undefined}>
                      {stepText(step, summary, visible)}
                    </li>
                  ))}
                </ol>
              )}
              <ul className={route.chips} aria-label="Route options in force">
                {chips.map((chip) => (
                  <li key={chip.name} data-applied={chip.applied}>
                    {chip.applied ? chip.name : `${chip.name} (not applied)`}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default MapRoutePanel;
