// apps/game-client/src/components/MapRouteSettings.tsx
//
// What a route must go round, and what it may go through. Changes are kept at once (per world, in this browser) and the route is searched
// again. Kingdoms and dangerous areas come from the site's own facts about its areas: when the site does not publish them, those two options
// are shown disabled with the reason, never silently ignored. Only kingdoms that are on the map can be chosen: the route cannot go round
// a place it does not know. It is the body of the route window (RouteWindow.tsx), whose header carries Back and Close.

import React from 'react';
import type { WorldMapApi } from '../features/worldmap/api';
import { loadAreaMeta, type AreaMetaState } from '../features/worldmap/route/areaMeta';
import type { Tale } from '../features/worldmap/route/mappedTales';
import type { GateRecord } from '../features/worldmap/route/gateRecords';
import type { RouteSettings } from '../features/worldmap/route/routeSettings';
import route from '../styles/MapRoutePanel.module.scss';

export interface MapRouteSettingsProps {
  api: WorldMapApi;
  settings: RouteSettings;
  onChange: (patch: Partial<RouteSettings>) => void;
  onReset: () => void;
  /** The tales of the tales guide; `followed` is the id of the one being followed. */
  tales?: { list: readonly Tale[]; followed: string | null; follow: (taleId: string) => void };
  /** The gates, portals and nexuses recorded for the character playing. */
  gates?: { records: readonly GateRecord[]; forget: (record: GateRecord) => void };
}

type Facts = { status: 'loading' } | AreaMetaState;

const SIMPLE: { key: 'avoidWater' | 'avoidOceans' | 'avoidAir' | 'avoidMazes'; label: string; hint: string }[] = [
  { key: 'avoidWater', label: 'Go round water', hint: 'swimming, boat-only and underwater rooms' },
  { key: 'avoidOceans', label: 'Go round the ocean', hint: 'open sea' },
  { key: 'avoidAir', label: 'Go round the air', hint: 'rooms you would need wings for' },
  { key: 'avoidMazes', label: 'Go round mazes', hint: 'tangled areas that are slow to cross' },
];

/** What limits using a recorded cast, in words. */
function gateRule(record: GateRecord): string {
  if (record.spell !== 'gate') return '';
  const level = record.recommendedLevel;
  return level === undefined ? 'same continent' : `same continent, level ${Math.max(1, level - 3)} or higher`;
}

const MapRouteSettings: React.FC<MapRouteSettingsProps> = ({ api, settings, onChange, onReset, tales, gates }) => {
  const [facts, setFacts] = React.useState<Facts>({ status: 'loading' });
  const [areaNames, setAreaNames] = React.useState<Record<string, string>>({});
  const recorded = gates?.records.length ?? 0;

  // the names of the areas the casts landed in, only when there is one to name
  React.useEffect(() => {
    if (recorded === 0) return undefined;
    const controller = new AbortController();
    void api.getIndex(controller.signal).then((index) => {
      if (controller.signal.aborted || !index.ok) return;
      setAreaNames(Object.fromEntries(index.value.areas.map((area) => [area.id, area.name])));
    });
    return () => controller.abort();
  }, [api, recorded]);

  React.useEffect(() => {
    const controller = new AbortController();
    void loadAreaMeta(api, controller.signal).then((answer) => {
      if (!controller.signal.aborted) setFacts(answer);
    });
    return () => controller.abort();
  }, [api]);

  const ready = facts.status === 'ready' ? facts.meta : null;
  const missing =
    facts.status === 'unavailable'
      ? 'This site does not say which areas are kingdoms or dangerous, so those two options cannot be used here.'
      : facts.status === 'error'
        ? 'The site’s list of kingdoms and dangerous areas could not be read, so those two options are off for now.'
        : null;

  const toggleKingdom = (id: string, on: boolean): void => {
    const rest = settings.avoidKingdoms.filter((k) => k !== id);
    onChange({ avoidKingdoms: on ? [...rest, id] : rest });
  };

  const mapped = tales?.list.filter((tale) => tale.steps.length > 0) ?? [];
  const unmapped = (tales?.list.length ?? 0) - mapped.length;

  return (
    <div className={route.options} role="group" aria-label="Route options">
      <label>
        <input
          type="checkbox"
          checked={settings.guideQuests}
          onChange={(event) => onChange({ guideQuests: event.target.checked })}
        />
        Guide me for quests
      </label>
      <p className={route.note}>Shows the way to where the quest master says. It does not walk.</p>
      {tales && (
        <fieldset>
          <legend>Tales</legend>
          {mapped.length > 0 && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={settings.guideTales}
                  onChange={(event) => onChange({ guideTales: event.target.checked })}
                />
                Go on to the next tale step when I arrive
              </label>
              <ul className={route.tales} aria-label="Mapped tales">
                {mapped.map((tale) => (
                  <li key={tale.id}>
                    <span>
                      {tale.title}
                      {tale.place ? ` (${tale.place})` : ''}
                      <span className={route.taleCount}>
                        {tale.steps.length} step{tale.steps.length === 1 ? '' : 's'}
                        {tale.status === 'partial' ? ', partly mapped' : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      className={route.action}
                      aria-label={`${tales.followed === tale.id ? 'Show the way for' : 'Follow'} ${tale.title}`}
                      onClick={() => tales.follow(tale.id)}
                    >
                      {tales.followed === tale.id ? 'Show the way' : 'Follow'}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {unmapped > 0 && (
            <p className={route.note}>
              {unmapped === 1 ? '1 tale is not mapped yet.' : `${unmapped} tales are not mapped yet.`}
            </p>
          )}
        </fieldset>
      )}
      {SIMPLE.map((option) => (
        <label key={option.key} title={option.hint}>
          <input
            type="checkbox"
            checked={settings[option.key]}
            onChange={(event) => onChange({ [option.key]: event.target.checked })}
          />
          {option.label}
        </label>
      ))}
      <label title="Areas the site marks as dangerous">
        <input
          type="checkbox"
          checked={settings.avoidDangerous}
          disabled={ready === null}
          onChange={(event) => onChange({ avoidDangerous: event.target.checked })}
        />
        Go round dangerous areas
      </label>
      <label title="A locked door is planned through as if you could open it">
        <input
          type="checkbox"
          checked={settings.allowLocked}
          onChange={(event) => onChange({ allowLocked: event.target.checked })}
        />
        Go through locked doors
      </label>
      <label title="Loads the rest of the map in the background, nearest areas first, so a way round a blocked exit is found at once. About 3 MB once per map version.">
        <input
          type="checkbox"
          checked={settings.warmMap}
          onChange={(event) => onChange({ warmMap: event.target.checked })}
        />
        Load the whole map in the background
      </label>
      <label title="Off by default: a mobile network or a data saver counts as metered, and the map is not loaded in the background there.">
        <input
          type="checkbox"
          checked={settings.warmMapMetered}
          disabled={!settings.warmMap}
          onChange={(event) => onChange({ warmMapMetered: event.target.checked })}
        />
        Also on a metered connection
      </label>
      {__COPILOT_LOCAL__ && (
        <fieldset>
          <legend>Help correct the map</legend>
          <label title="Off by default. Tells the site, once each, about an exit the game refused or a shut door the map has none for: the room, the direction, the day. Never your name or what you are doing.">
            <input
              type="checkbox"
              checked={settings.shareMapExits}
              onChange={(event) => onChange({ shareMapExits: event.target.checked })}
            />
            Share exits the map gets wrong
          </label>
          <label title="Off by default. Tells the site, once each, about a room the map does not know: its title, its exits and the room you came from. Never its description, your name or what you are doing.">
            <input
              type="checkbox"
              checked={settings.shareUnknownRooms}
              onChange={(event) => onChange({ shareUnknownRooms: event.target.checked })}
            />
            Share rooms the map does not know
          </label>
        </fieldset>
      )}
      {gates && (
        <fieldset>
          <legend>Gateposts I have used</legend>
          <label>
            <input
              type="checkbox"
              checked={settings.shortcuts}
              onChange={(event) => onChange({ shortcuts: event.target.checked })}
            />
            Use them as shortcuts
          </label>
          <label title="A gate works within one continent">
            <input
              type="checkbox"
              checked={settings.useGate}
              disabled={!settings.shortcuts}
              onChange={(event) => onChange({ useGate: event.target.checked })}
            />
            Gate (within a continent)
          </label>
          <label title="A portal can cross continents and burns a glittering stone">
            <input
              type="checkbox"
              checked={settings.usePortal}
              disabled={!settings.shortcuts}
              onChange={(event) => onChange({ usePortal: event.target.checked })}
            />
            Portal (needs a glittering stone)
          </label>
          <label title="A nexus can cross continents and burns a glittering stone">
            <input
              type="checkbox"
              checked={settings.useNexus}
              disabled={!settings.shortcuts}
              onChange={(event) => onChange({ useNexus: event.target.checked })}
            />
            Nexus (needs a glittering stone)
          </label>
          <label title="A portal or nexus takes a glittering stone out of this container and holds it before the cast. Blank: you hold one yourself.">
            Glittering stones are kept in
            <input
              type="text"
              value={settings.stoneContainer}
              placeholder="pouch"
              aria-label="Glittering stone container"
              onChange={(event) => onChange({ stoneContainer: event.target.value })}
            />
          </label>
          {gates.records.length > 0 && (
            <ul className={route.tales} aria-label="Gateposts I have used">
              {gates.records.map((record) => (
                <li key={`${record.spell} ${record.gatepostName}`}>
                  <span>
                    {record.spell} {record.gatepostName}
                    <span className={route.taleCount}>
                      {[areaNames[record.areaId], gateRule(record)].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <button
                    type="button"
                    className={route.action}
                    aria-label={`Forget ${record.spell} ${record.gatepostName}`}
                    onClick={() => gates.forget(record)}
                  >
                    Forget
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className={route.note}>
            A gatepost is learned when you cast gate, portal or nexus at it and arrive there. It is kept in this
            browser.
          </p>
        </fieldset>
      )}

      <fieldset disabled={ready === null}>
        <legend>Go round these kingdoms</legend>
        {facts.status === 'loading' && <p className={route.note}>Reading the site’s list of kingdoms…</p>}
        {missing !== null && (
          <p className={route.unavailable} role="note">
            {missing}
          </p>
        )}
        {ready !== null && (
          <>
            <div className={route.kingdoms}>
              {ready.kingdoms.map((kingdom) => (
                <label key={kingdom.mapAreaId}>
                  <input
                    type="checkbox"
                    checked={settings.avoidKingdoms.includes(kingdom.mapAreaId)}
                    onChange={(event) => toggleKingdom(kingdom.mapAreaId, event.target.checked)}
                  />
                  {kingdom.name}
                </label>
              ))}
            </div>
            {ready.unmappedKingdoms > 0 && (
              <p className={route.note}>
                {ready.unmappedKingdoms === 1
                  ? '1 other kingdom is not on the map, so it cannot be avoided.'
                  : `${ready.unmappedKingdoms} other kingdoms are not on the map, so they cannot be avoided.`}
              </p>
            )}
          </>
        )}
      </fieldset>

      <div className={route.buttons}>
        <button type="button" className={route.action} onClick={onReset}>
          Use the defaults
        </button>
      </div>
    </div>
  );
};

export default MapRouteSettings;
