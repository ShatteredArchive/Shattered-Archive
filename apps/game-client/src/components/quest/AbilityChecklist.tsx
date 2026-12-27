// apps/game-client/src/components/quest/AbilityChecklist.tsx
//
// The abilities of the character's class as a checklist, with a box that narrows the list, and a row for every command picked where the
// command can be edited, removed, or added by hand. It reads the class catalog and groups the abilities the way Autopilot's Combat step does
// (features/autoleveling/abilityOptions.ts), so both tools offer the same list for the same class. The value is the commands as one comma
// separated text (what the engine reads).

import React from 'react';
import { abilityCommand, groupedAbilityOptions, type AbilityOption } from '../../features/autoleveling/abilityOptions';
import { abilitiesForClass, getClassCatalog } from '../../features/autoleveling/autoleveling-classes';
import type { AutoPilotClass } from '../../features/autoleveling/autoleveling-content-types';
import { readWizardClass, type WizardClass } from '../../features/autoleveling/autolevelingClass';
import { getCharacterProfile } from '../../features/character/characterProfile';
import { buffIdOf, splitCommands } from '../../features/questing/travelBuffs';
import styles from '../../styles/QuestWindow.module.scss';
import PickerDropdown from './PickerDropdown';

export interface AbilityChecklistProps {
  /** The picked commands, comma separated. */
  value: string;
  onChange: (value: string) => void;
  label: string;
  /** The character the list is for (its class and level), or null for the user's own defaults. */
  characterKey: string | null;
  /** Tests give their own; the page reads the cached class catalog. */
  loadCatalog?: () => Promise<AutoPilotClass[]>;
}

const join = (commands: string[]): string => commands.join(', ');

export const AbilityChecklist: React.FC<AbilityChecklistProps> = ({
  value,
  onChange,
  label,
  characterKey,
  loadCatalog = getClassCatalog,
}) => {
  const [catalog, setCatalog] = React.useState<AutoPilotClass[] | null>(null);
  const [cls, setCls] = React.useState<WizardClass | null>(null);
  const [filter, setFilter] = React.useState('');
  const [typed, setTyped] = React.useState('');
  const commands = splitCommands(value);
  const level = getCharacterProfile(characterKey)?.level ?? null;

  React.useEffect(() => {
    let live = true;
    void loadCatalog().then(
      (loaded) => live && setCatalog(loaded),
      () => live && setCatalog([]),
    );
    void readWizardClass(characterKey).then((read) => live && setCls(read));
    return () => {
      live = false;
    };
  }, [loadCatalog, characterKey]);

  const abilities = React.useMemo(
    () => (catalog && cls ? abilitiesForClass(catalog, cls.className) : []),
    [catalog, cls],
  );
  const options: AbilityOption[] = React.useMemo(() => {
    const wanted = filter.trim().toLowerCase();
    return groupedAbilityOptions(abilities, level).filter((o) => !wanted || o.label.toLowerCase().includes(wanted));
  }, [abilities, level, filter]);

  const commandOf = (name: string): string | null => {
    const ability = abilities.find((a) => a.name === name);
    return ability ? abilityCommand(ability) : null;
  };
  const isPicked = (name: string): boolean => {
    const command = commandOf(name);
    const id = command === null ? null : buffIdOf(command);
    return id !== null && commands.some((c) => buffIdOf(c) === id);
  };
  const toggle = (name: string): void => {
    const command = commandOf(name);
    const id = command === null ? null : buffIdOf(command);
    if (command === null || id === null) return;
    onChange(join(isPicked(name) ? commands.filter((c) => buffIdOf(c) !== id) : [...commands, command]));
  };
  const edit = (index: number, text: string): void => onChange(join(commands.map((c, i) => (i === index ? text : c))));
  const remove = (index: number): void => onChange(join(commands.filter((_, i) => i !== index)));
  /** The commands are sent in the order listed: a row swaps places with its neighbour above (-1) or below (1). */
  const move = (index: number, by: -1 | 1): void => {
    const to = index + by;
    if (to < 0 || to >= commands.length) return;
    const next = [...commands];
    [next[index], next[to]] = [next[to], next[index]];
    onChange(join(next));
  };
  const add = (): void => {
    const text = typed.trim();
    if (text === '') return;
    setTyped('');
    onChange(join([...commands, text]));
  };

  const classLine =
    cls === null
      ? 'Reading your class…'
      : `Abilities of ${[getCharacterProfile(characterKey)?.raceName, cls.className].filter(Boolean).join(' ')}${
          cls.source === 'default' ? ' (the default class: the game has not shown yours yet)' : ''
        }`;

  return (
    <div>
      <div className={styles.desc}>{classLine}</div>
      <PickerDropdown summary={`Pick abilities (${commands.length} in the list)`} label={label}>
        <input
          className={styles.input}
          type="text"
          value={filter}
          placeholder="Type to filter abilities"
          aria-label="Filter abilities"
          onChange={(e) => setFilter(e.target.value)}
        />
        <div className={styles.checklist} role="group" aria-label={label}>
          {catalog === null ? <div className={styles.desc}>Loading the class abilities…</div> : null}
          {catalog !== null && abilities.length === 0 ? (
            <div className={styles.desc}>No abilities are known for this class. Add a command below.</div>
          ) : null}
          {options.map((option, i) => (
            <React.Fragment key={option.value}>
              {i === 0 || options[i - 1].group !== option.group ? (
                <div className={styles.listHead}>{option.group}</div>
              ) : null}
              <label className={styles.checkboxRow}>
                <input type="checkbox" checked={isPicked(option.value)} onChange={() => toggle(option.value)} />
                <span>{option.label}</span>
              </label>
            </React.Fragment>
          ))}
        </div>
      </PickerDropdown>
      <div className={styles.listHead}>Commands sent before a walk, in this order</div>
      {commands.length === 0 ? <div className={styles.desc}>None: no spell is cast.</div> : null}
      {commands.map((command, index) => (
        <div key={index} className={styles.commandRow}>
          <input
            className={styles.input}
            type="text"
            value={command}
            aria-label={`Command ${index + 1}`}
            onChange={(e) => edit(index, e.target.value)}
          />
          <button
            type="button"
            className={styles.linkButton}
            onClick={() => move(index, -1)}
            disabled={index === 0}
            aria-label={`Move ${command} up`}
            title="Send earlier"
          >
            ▲
          </button>
          <button
            type="button"
            className={styles.linkButton}
            onClick={() => move(index, 1)}
            disabled={index === commands.length - 1}
            aria-label={`Move ${command} down`}
            title="Send later"
          >
            ▼
          </button>
          <button
            type="button"
            className={styles.linkButton}
            onClick={() => remove(index)}
            aria-label={`Remove ${command}`}
          >
            Remove
          </button>
        </div>
      ))}
      <div className={styles.commandRow}>
        <input
          className={styles.input}
          type="text"
          value={typed}
          placeholder="Add a command, such as cast 'sanctuary'"
          aria-label="Add a command"
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') add();
          }}
        />
        <button type="button" className={styles.secondaryButton} onClick={add} disabled={typed.trim() === ''}>
          Add
        </button>
      </div>
    </div>
  );
};

export default AbilityChecklist;
