import { useMemo, useState, type FormEvent } from 'react';
import { DIRECTIONS, LIMITS, SUBZONE_KINDS, buildIndex, type Direction, type SubzoneKind } from '@shatteredarchive/shattered-maps-core';
import { createArea, createContinent, createLink, createRoom, createSubzone, createTypedLink, type Created } from '../create';
import { buildFindIndex, search } from '../find';
import { entryKey, type Removal } from '../remove';
import { useService } from '../service/serviceState';
import { useNeutral } from '../state';
import { breadcrumb } from '../zoom';
import { DeleteEntry } from './EntryButtons';
import styles from '../../styles/CreatePanel.module.scss';

/**
 * Create entries by hand in the shared map: a continent, an area, a subzone, a room, an exit. Builder only (the server enforces it; the
 * panel is simply not offered to anyone else). Each entry is built by `create.ts`, which refuses what the map would refuse; what is
 * created is part of the shared map once **Save to server** is pressed.
 */

type Kind = 'room' | 'exit' | 'portal' | 'subzone' | 'area' | 'continent';
const KINDS: readonly [Kind, string][] = [
  ['room', 'A room'],
  ['exit', 'An exit'],
  ['portal', 'A portal'],
  ['subzone', 'A subzone'],
  ['area', 'An area'],
  ['continent', 'A continent'],
];
const MAX_TARGETS = 400;
const today = (): string => new Date().toISOString().slice(0, 10);

export default function CreatePanel() {
  const service = useService();
  const { state, dispatch } = useNeutral();
  const [kind, setKind] = useState<Kind>('room');
  const [text, setText] = useState('');
  const [terrain, setTerrain] = useState('');
  const [vnum, setVnum] = useState('');
  const [x, setX] = useState('');
  const [y, setY] = useState('');
  const [subzoneKind, setSubzoneKind] = useState<SubzoneKind>('consistent');
  const [dir, setDir] = useState<Direction | ''>('');
  const [target, setTarget] = useState('');
  const [vouch, setVouch] = useState<'confirmed' | 'candidate'>('confirmed');
  const [command, setCommand] = useState('enter ');
  const [wanted, setWanted] = useState('');
  const [chosen, setChosen] = useState<{ continent?: string; area?: string; subzone?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);

  const map = state.audited;
  const path = useMemo(() => (state.focus ? breadcrumb(map, state.focus) : []), [map, state.focus]);
  const index = useMemo(() => buildIndex(map), [map]);

  const continents = map.continents.map((c) => ({ id: c.id, label: c.name }));
  const areas = map.continents.flatMap((c) => c.areas.map((a) => ({ id: a.id, label: `${c.name} › ${a.name}` })));
  const subzones = map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.map((s) => ({ id: s.id, label: `${c.name} › ${a.name} › ${s.name}` }))));

  const pick = (options: { id: string }[], explicit: string | undefined, focused: string | undefined): string => {
    for (const id of [explicit, focused]) if (id !== undefined && options.some((o) => o.id === id)) return id;
    return options[0]?.id ?? '';
  };
  const continentId = pick(continents, chosen.continent, path.find((c) => c.level === 'continent')?.id);
  const areaId = pick(areas, chosen.area, path.find((c) => c.level === 'area')?.id);
  const subzoneId = pick(subzones, chosen.subzone, path.find((c) => c.level === 'subzone')?.id);

  // an exit starts in the selected room (or the room of the selected exit)
  const fromId = state.selected === null ? null : state.selected.kind === 'room' ? state.selected.id : (index.links.get(state.selected.id)?.from ?? null);
  const from = fromId === null ? undefined : index.rooms.get(fromId);
  const freeDirs = from ? DIRECTIONS.filter((d) => from.room.exits[d] === undefined) : [];
  const dirValue = dir !== '' && freeDirs.includes(dir) ? dir : (freeDirs[0] ?? '');
  const targets = useMemo(() => {
    if (!from) return [];
    return [...index.rooms.values()]
      .filter((r) => r.areaId === from.areaId && r.room.aliasOf === undefined && r.room.id !== from.room.id)
      .map((r) => ({ id: r.room.id, title: r.room.title }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [index, from]);

  // the whole map is searched for where a portal comes out; indexed only while a portal is being made
  const finder = useMemo(() => (kind === 'portal' ? buildFindIndex(map) : null), [kind, map]);
  const found = useMemo(() => {
    if (!finder) return [];
    return search(finder, wanted)
      .groups.flatMap((c) => c.areas.flatMap((a) => a.rooms.map((r) => ({ id: r.id, label: `${c.continentName} › ${a.areaName} › ${r.title}` }))))
      .filter((r) => r.id !== fromId)
      .slice(0, MAX_TARGETS);
  }, [finder, wanted, fromId]);
  const destination = found.some((r) => r.id === target) ? target : (found[0]?.id ?? '');

  if (!service || !service.who.can.create || state.view !== 'audited') return null;

  const emptyOnes: { entry: Removal; label: string }[] = [
    ...map.continents.filter((c) => c.areas.length === 0).map((c) => ({ entry: { kind: 'continent', id: c.id } as Removal, label: `continent ${c.name}` })),
    ...map.continents.flatMap((c) => c.areas.filter((a) => a.subzones.length === 0).map((a) => ({ entry: { kind: 'area', id: a.id } as Removal, label: `area ${a.name}` }))),
    ...map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.filter((s) => s.rooms.length === 0).map((s) => ({ entry: { kind: 'subzone', id: s.id } as Removal, label: `subzone ${s.name} of ${a.name}` })))),
  ].filter((e) => service.mine.has(entryKey(e.entry)));

  const meta = { at: today() };
  const finish = (made: Created, label: string, where: (id: string) => { focus?: { level: 'continent' | 'area' | 'subzone'; id: string }; select?: 'room' | 'link' }): void => {
    if (!made.ok) {
      setProblem(made.reason);
      return;
    }
    const view = where(made.id);
    setProblem(null);
    setText('');
    setTerrain('');
    setVnum('');
    setX('');
    setY('');
    dispatch({
      type: 'create-entry',
      map: made.map,
      focus: view.focus,
      selected: view.select ? { kind: view.select, id: made.id } : null,
      text: `Created ${label}. It is part of the shared map once you Save to server.`,
    });
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const name = text.trim();
    if (kind === 'continent') {
      const made = createContinent(map, text, meta);
      finish(made, `the continent ${name}`, (id) => ({ focus: { level: 'continent', id } }));
    } else if (kind === 'area') {
      const made = createArea(map, continentId, text, meta);
      finish(made, `the area ${name}`, (id) => ({ focus: { level: 'area', id } }));
    } else if (kind === 'subzone') {
      const made = createSubzone(map, areaId, { name: text, kind: subzoneKind }, meta);
      finish(made, `the subzone ${name}`, (id) => ({ focus: { level: 'subzone', id } }));
    } else if (kind === 'room') {
      if ((x === '') !== (y === '')) {
        setProblem('Give both coordinates (x and y), or neither.');
        return;
      }
      const made = createRoom(
        map,
        subzoneId,
        { title: text, sector: terrain, vnum: vnum === '' ? undefined : Number(vnum), coords: x === '' ? undefined : { x: Number(x), y: Number(y) } },
        meta,
      );
      finish(made, `the room ${name}`, () => ({ focus: { level: 'subzone', id: subzoneId }, select: 'room' }));
    } else if (kind === 'portal') {
      if (from === undefined || fromId === null) {
        setProblem('Select the room the portal is in.');
        return;
      }
      // the box starts with the word to save typing; alone it names nothing
      if (command.trim().toLowerCase() === 'enter') {
        setProblem('Type what is entered as well, for example “enter mirror”.');
        return;
      }
      const made = createTypedLink(map, { from: fromId, command, to: destination }, meta);
      finish(made, `a portal from ${from.room.title}`, () => ({}));
      if (made.ok) {
        setCommand('enter ');
        dispatch({ type: 'select', selected: { kind: 'room', id: fromId } });
      }
    } else {
      if (from === undefined || fromId === null) {
        setProblem('Select the room the exit starts in.');
        return;
      }
      const made = createLink(map, { from: fromId, dir: dirValue as Direction, to: target === '' ? null : target, state: vouch }, meta);
      finish(made, `an exit ${dirValue} from ${from.room.title}`, () => ({ select: 'link' }));
    }
  };

  const select = (label: string, value: string, options: { id: string; label: string }[], set: (v: string) => void) => (
    <label className={styles.field}>
      {label}
      <select value={value} onChange={(e) => set(e.target.value)}>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
  const named = (label: string) => (
    <label className={styles.field}>
      {label}
      <input value={text} onChange={(e) => setText(e.target.value)} maxLength={LIMITS.shortText} />
    </label>
  );

  const needsParent = (kind === 'area' && continents.length === 0) || (kind === 'subzone' && areas.length === 0) || (kind === 'room' && subzones.length === 0);
  const noParentText = kind === 'room' ? 'Create a subzone first: a room has to belong to one.' : kind === 'subzone' ? 'Create an area first.' : 'Create a continent first.';

  return (
    <section className={styles.panel} aria-label="Create an entry">
      <h3>Create</h3>
      <form className={styles.form} onSubmit={submit}>
        <label className={styles.field}>
          What to create
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as Kind);
              setProblem(null);
            }}
          >
            {KINDS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>

        {kind === 'continent' && named('Name')}
        {kind === 'area' && (
          <>
            {select('In the continent', continentId, continents, (v) => setChosen({ ...chosen, continent: v }))}
            {named('Name')}
          </>
        )}
        {kind === 'subzone' && (
          <>
            {select('In the area', areaId, areas, (v) => setChosen({ ...chosen, area: v }))}
            {named('Name')}
            <label className={styles.field}>
              Kind
              <select value={subzoneKind} onChange={(e) => setSubzoneKind(e.target.value as SubzoneKind)}>
                {SUBZONE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {kind === 'room' && (
          <>
            {select('In the subzone', subzoneId, subzones, (v) => setChosen({ ...chosen, subzone: v }))}
            {named('Title')}
            <label className={styles.field}>
              Terrain (optional)
              <input value={terrain} onChange={(e) => setTerrain(e.target.value)} maxLength={LIMITS.shortText} />
            </label>
            <label className={styles.field}>
              Room number (optional)
              <input type="number" min={0} max={LIMITS.maxVnum} step={1} value={vnum} onChange={(e) => setVnum(e.target.value)} />
            </label>
            <div className={styles.pair}>
              <label className={styles.field}>
                x (optional)
                <input type="number" step={1} value={x} onChange={(e) => setX(e.target.value)} />
              </label>
              <label className={styles.field}>
                y (optional)
                <input type="number" step={1} value={y} onChange={(e) => setY(e.target.value)} />
              </label>
            </div>
          </>
        )}
        {kind === 'exit' &&
          (from === undefined ? (
            <p className={styles.hint}>Select the room the exit starts in.</p>
          ) : freeDirs.length === 0 ? (
            <p className={styles.hint}>{from.room.title} has an exit in every direction.</p>
          ) : (
            <>
              <p className={styles.hint}>From: {from.room.title}</p>
              <label className={styles.field}>
                Direction
                <select value={dirValue} onChange={(e) => setDir(e.target.value as Direction)}>
                  {freeDirs.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                Leads to
                <select value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="">Not known yet</option>
                  {targets.slice(0, MAX_TARGETS).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </label>
              {targets.length > MAX_TARGETS && <p className={styles.hint}>Only the first {MAX_TARGETS} rooms of this area are listed.</p>}
              <label className={styles.field}>
                You vouch that it is
                <select value={vouch} onChange={(e) => setVouch(e.target.value as 'confirmed' | 'candidate')}>
                  <option value="confirmed">Confirmed</option>
                  <option value="candidate">A candidate</option>
                </select>
              </label>
            </>
          ))}

        {kind === 'portal' &&
          (from === undefined ? (
            <p className={styles.hint}>Select the room the portal is in.</p>
          ) : (
            <>
              <p className={styles.hint}>From: {from.room.title}</p>
              <label className={styles.field}>
                What is typed
                <input value={command} onChange={(e) => setCommand(e.target.value)} maxLength={LIMITS.command} />
              </label>
              <label className={styles.field}>
                Find the room it comes out in
                <input value={wanted} onChange={(e) => setWanted(e.target.value)} maxLength={LIMITS.shortText} />
              </label>
              {select('Comes out in', destination, found, setTarget)}
              {wanted.trim().length >= 2 && found.length === 0 && <p className={styles.hint}>No room matches. A room that is not in the map is created first.</p>}
              <p className={styles.hint}>A portal only some characters can use does not belong here: add it to your own map in the game client.</p>
            </>
          ))}

        {needsParent && <p className={styles.hint}>{noParentText}</p>}
        <button type="submit" disabled={needsParent || (kind === 'exit' && (from === undefined || freeDirs.length === 0)) || (kind === 'portal' && (from === undefined || destination === ''))}>
          Create
        </button>
        {problem !== null && (
          <p className={styles.problem} role="alert">
            {problem}
          </p>
        )}
      </form>
      {service.who.can.delete && emptyOnes.length > 0 && (
        <ul aria-label="Empty entries you added">
          {emptyOnes.map((e) => (
            <li key={entryKey(e.entry)}>
              <DeleteEntry entry={e.entry} label={e.label} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
