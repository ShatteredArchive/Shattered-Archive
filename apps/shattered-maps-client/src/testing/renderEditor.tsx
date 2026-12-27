import { render } from '@testing-library/react';
import type { MapFile } from '@shatteredarchive/shattered-maps-core';
import NeutralApp from '../neutral/NeutralApp';
import type { WhoAmI, WorldId, WorldInfo } from '../neutral/service/serviceClient';
import { initialState, type NeutralState, type Selection } from '../neutral/store';
import type { Focus } from '../neutral/zoom';
import { scriptedClient, type ScriptedClient } from './serviceFakes';

/** The Mapper in service mode with a scripted server and a chosen starting place, for the panels that only exist there. */

export interface EditorOptions {
  client?: ScriptedClient;
  map?: MapFile;
  focus?: Focus;
  selected?: Selection | null;
  view?: NeutralState['view'];
  storage?: Storage;
  /** The world the editor holds; the DSL unless a test is about another. */
  world?: WorldId;
  /** What the server listed; both worlds as the fakes have them unless a test says otherwise. */
  worlds?: WorldInfo[];
}

export function renderEditor(who: WhoAmI, options: EditorOptions = {}) {
  const client = options.client ?? scriptedClient({ who });
  const shared = client.shared;
  const base = initialState(options.map ?? shared.map, shared.log, shared.arranged);
  const initial: NeutralState = {
    ...base,
    serviceRevision: shared.revision,
    focus: options.focus ?? base.focus,
    selected: options.selected ?? null,
    view: options.view ?? base.view,
  };
  const onWho = jest.fn();
  const onSwitchWorld = jest.fn();
  const onOpenHome = jest.fn();
  const view = render(<NeutralApp initial={initial} service={{ world: options.world ?? 'dsl', worlds: options.worlds ?? client.listed, onSwitchWorld, onOpenHome, who, onWho, client, storage: options.storage ?? window.localStorage }} />);
  return { client, onWho, onSwitchWorld, onOpenHome, ...view };
}
