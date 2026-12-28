// apps/game-client/src/components/quest/QuestSettingsPanel.tsx
//
// The settings of one Quest tab: each field from the schema, read and written through the layered store. Under "My defaults" an edit
// writes the user's layer; under a character it writes that character's overrides. A field says where its value comes from, and a
// button gives it back to the layer below (SETTINGS-10). Every edit is saved at once (there is no Save button): a value equal to the
// layer below is not stored, so it keeps following that layer.

import React, { useEffect, useState } from 'react';
import {
  clearConfigField,
  QUEST_DEFAULTS,
  resolveConfig,
  saveConfigPatch,
  sourceOf,
  subscribeConfig,
  type QuestConfigKey,
  type QuestLayer,
} from '../../features/questing/questConfig';
import type { WorldMapApi } from '../../features/worldmap/api';
import { QUEST_SETTINGS_FIELDS, type QuestSettingField } from '../../features/questing/questSettingsSchema';
import HelpInfoButton from '../HelpInfoButton';
import { PluginRoutesField } from '../PluginRoutesField';
import { AbilityChecklist } from './AbilityChecklist';
import { AreaChecklist } from './AreaChecklist';
import styles from '../../styles/QuestWindow.module.scss';

export interface QuestSettingsPanelProps {
  keys: readonly QuestConfigKey[];
  /** The layer an edit writes. */
  layer: QuestLayer;
  /** The character in the game on this connection, or null: used for "this character keeps its own value". */
  characterKey: string | null;
  characterName: string | null;
  /** The hall whose routes the Routes field shows first (the home in use); the field falls back to the first hall. */
  focusGroup?: string | null;
  /** The map client the area list is read from (the page passes the shared one). */
  mapApi?: WorldMapApi;
}

/** Re-renders when any layer is written. */
function useConfigVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => subscribeConfig(() => setVersion((v) => v + 1)), []);
  return version;
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

export const QuestSettingsPanel: React.FC<QuestSettingsPanelProps> = ({
  keys,
  layer,
  characterKey,
  characterName,
  focusGroup,
  mapApi,
}) => {
  useConfigVersion();
  // the fields whose (i) is open
  const [helpOpen, setHelpOpen] = useState<ReadonlySet<string>>(new Set());
  const toggleHelp = (key: string) =>
    setHelpOpen((open) => {
      const next = new Set(open);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const viewKey = layer.kind === 'character' ? layer.characterKey : null;
  const values = resolveConfig(viewKey);
  const fields = keys
    .map((key) => QUEST_SETTINGS_FIELDS.find((f) => f.key === key))
    .filter((f): f is QuestSettingField => f !== undefined);

  const origin = (key: QuestConfigKey): 'character' | 'user' | 'default' => {
    if (layer.kind === 'character') return sourceOf(key, layer.characterKey);
    return sourceOf(key, null);
  };

  const write = (key: QuestConfigKey, value: string | boolean) => {
    saveConfigPatch(layer, { [key]: value });
  };

  const renderControl = (f: QuestSettingField, key: QuestConfigKey) => {
    const value = values[key];
    if (f.type === 'routes') {
      return (
        <PluginRoutesField
          key={focusGroup ?? ''}
          field={f}
          value={value}
          focusGroup={
            focusGroup ?? (f.focusGroupFrom ? String(values[f.focusGroupFrom as QuestConfigKey] ?? '') : undefined)
          }
          onChange={(json) => write(key, json)}
        />
      );
    }
    if (f.widget === 'areas') {
      return <AreaChecklist value={String(value)} onChange={(text) => write(key, text)} label={f.label} api={mapApi} />;
    }
    if (f.widget === 'abilities') {
      return (
        <AbilityChecklist
          value={String(value)}
          onChange={(text) => write(key, text)}
          label={f.label}
          characterKey={characterKey}
        />
      );
    }
    if (f.type === 'boolean') {
      return (
        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            checked={value === true}
            onChange={(e) => write(key, e.target.checked)}
            aria-label={f.label}
          />
          <span>{f.label}</span>
        </label>
      );
    }
    if (f.type === 'select') {
      return (
        <select
          className={styles.input}
          value={String(value)}
          onChange={(e) => write(key, e.target.value)}
          aria-label={f.label}
        >
          {f.options.map((o: { value: string; label: string }) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    }
    if (f.type === 'textarea') {
      return (
        <textarea
          className={styles.input}
          rows={6}
          value={String(value)}
          placeholder={f.placeholder}
          onChange={(e) => write(key, e.target.value)}
          aria-label={f.label}
        />
      );
    }
    return (
      <input
        className={styles.input}
        type="text"
        value={String(value)}
        placeholder={f.placeholder}
        onChange={(e) => write(key, e.target.value)}
        aria-label={f.label}
      />
    );
  };

  return (
    <div onKeyUp={stop} onKeyPress={stop}>
      {fields.map((f) => {
        const key = f.key as QuestConfigKey;
        const from = origin(key);
        const own = (layer.kind === 'character' && from === 'character') || (layer.kind === 'user' && from === 'user');
        // a default edited for the user does not reach a character that set the field itself (E52)
        const overridden =
          layer.kind === 'user' && characterKey !== null && sourceOf(key, characterKey) === 'character';
        const takeBack = layer.kind === 'character' ? 'Use my default' : 'Use the built-in default';
        return (
          <div key={f.key} className={styles.field} data-setting={f.key}>
            <div className={styles.labelRow}>
              {f.type === 'boolean' ? null : <div className={styles.label}>{f.label}</div>}
              {f.help ? (
                <HelpInfoButton topic={f.label} open={helpOpen.has(f.key)} onToggle={() => toggleHelp(f.key)} />
              ) : null}
              <span className={`${styles.origin} ${own ? styles.originOwn : ''}`}>
                {from === 'character' ? 'this character' : from === 'user' ? 'my default' : 'built-in default'}
              </span>
              {own ? (
                <button
                  type="button"
                  className={styles.linkButton}
                  onClick={() => clearConfigField(layer, key)}
                  title={`Stop overriding: read ${layer.kind === 'character' ? 'my default' : 'the built-in default'} again (${String(
                    layer.kind === 'character' ? resolveConfig(null)[key] : QUEST_DEFAULTS[key],
                  )})`}
                >
                  {takeBack}
                </button>
              ) : null}
            </div>
            {f.description ? <div className={styles.desc}>{f.description}</div> : null}
            {f.help && helpOpen.has(f.key) ? (
              <div className={styles.helpText} role="note">
                {f.help}
              </div>
            ) : null}
            {renderControl(f, key)}
            {overridden ? (
              <div className={styles.note}>
                {characterName ?? 'This character'} keeps its own value for this setting, so this change does not reach
                them.
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};

export default QuestSettingsPanel;
