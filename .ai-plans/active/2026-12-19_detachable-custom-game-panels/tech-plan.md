# Tech plan: Custom, detachable game panels in the web client

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ b37f9e59 (working tree had uncommitted changes) · Date: 2026-12-19
Standards: docs/standards/typescript.md, docs/standards/scss.md (both already decide every category needed)  ·  Data classification: personal
Edge-case catalog: persisted-settings-and-defaults, shared-event-bus, pointer-interaction, connection-lifecycle, overlay-layout,
theming-dark-mode, react-component-tests, ansi-color-handling, game-data-privacy, live-stream-views, test-environments,
served-fallback-data, privacy-compliance, game-text-state, second-window  ·
Classifiers added (user-approved): GAMETEXT-01, GAMETEXT-02, POPOUT-01, POPOUT-02

## Goal

A player can add, edit, disable and remove their own panels in the web client, keep them in the page or in separate browser windows,
and use them to see carried and worn items, abilities with costs, chosen buffs and detrimental effects, per character. Panels only
display, and never take the game input away.

## Out of scope

Mobile client · account sync · sharing panels between players · user-written panel types · any panel sending a command · live values
for class resources (stubs only) · timed states and marks on foes (stay with `2026-11-27_class-mechanics-live-tracker`) · typing in a
detached window reaching the game · new server endpoints or changes in the `DSL` repository.

## Owner decisions that bind this plan

- All four panel types; kept per character; display only; no sync; normal browser windows; class resources stubbed.
- Negative effects: built-in rules only. Known buffs with a mixed effect (frenzy, berserk, "we come, we come") are left out.
- The first character to log in adopts the old per-server equipment record.
- Typing in a detached window does nothing to the game.

## Game text the parsers rely on

Seen in the local game-server logs on 2026-12-19. Fixtures use invented character and item names (PRIVNAME-01).

| Purpose | Format |
|---|---|
| Carried listing | `You are carrying:` then item lines indented 5 spaces or prefixed `( N) `, flags in `(…)`; empty: `     Nothing.` |
| Spell listing | `Level  N: <name>  <cost> mana,  <pct>%`, two entries per line, continuation lines indented |
| Skill listing | same shape without cost: `<name>  <pct>%` |
| Added | `You get X.` / `You get N Xs from Y.` · `You buy X for N silver.` / `You buy N Xs for N silver.` · `<name> gives you X.` |
| Removed | `You drop X.` · `You give X to Y.` · `You put X in Y.` · `You sell X for N silver and N gold pieces.` · `You quaff X.` · `You eat X.` · `You recite X.` · `Your X explodes into fragments.` · `Your X blazes bright and is gone.` |
| Not a change | `You zap Y with X.` · `You drink … from X.` · coins · `You put X on your shoulder.` (that is wearing) |
| Do not capture | `You can't see a thing!` · `You peek at the inventory:` · `<container> holds:` |
| Pause prompt | `[Hit Return to continue]` / `[Push Enter to Continue]` |
| Other | death `You have been KILLED!!` · quit to menu `Alas, all good things must come to an end.` |

Not seen: a separate `songs` listing, and unlearned entries in a spell listing. Songs are recognised from the class ability catalog by
name; a song listing with its own format needs a capture first.

## Workflows (before and after)

### W1 — Equipment record        changed by: Phases 1, 7

Before (`pages/MainContainer.tsx:283-301`, `hooks/useEquipmentCapture.ts:120`)

```mermaid
flowchart LR
  A["Connection host and port"] --> B["connectionId (all DSL characters share one)"]
  C["eq output or wear message"] --> D["Equipment record keyed by connectionId"]
  B --> D
  D --> E["One entry per slot name"]
```

After

```mermaid
flowchart LR
  A["login data"] --> B["NEW character key from connectionId and name"]
  B --> C["CHANGED equipment record keyed by character"]
  D["First login, no record yet"] --> E["NEW copy the old record once"]
  E --> C
  F["eq output or wear message"] --> C
  C --> G["CHANGED worn list keeps both rings, necks and wrists, each with a dirty mark"]
```

### W2 — Affects        changed by: Phases 4, 5

Before (`hooks/useAffectsBlock.ts:72-158`)

```mermaid
flowchart LR
  A["GMCP affect messages and ticks"] --> B["State inside the affects block hook"]
  B --> C["Affects summary block"]
  B --> D["Cache written only while the block is mounted"]
```

After

```mermaid
flowchart LR
  A["GMCP affect messages and ticks"] --> B["CHANGED app-lifetime affects store"]
  B --> C["Affects summary block"]
  B --> D["NEW critical buffs panel"]
  B --> E["NEW harmful rules"]
  E --> F["NEW negative effects panel"]
  G["Connection closes"] --> H["NEW store is cleared"]
  H --> B
```

### W3 — Panel lifecycle        changed by: Phases 2, 3

Before: there are no user panels. The entry point that changes is the menu (`components/MainMenuBar.tsx:181-200`).

```mermaid
flowchart LR
  A["Game menu"] --> B["Fixed windows only"]
```

After

```mermaid
flowchart TD
  A["NEW Game menu, Panels"] --> B["NEW panel manager"]
  B -->|"add, edit, disable, remove"| C["NEW stored panel list per character"]
  C --> D["NEW panel in the page"]
  D -->|"Detach button"| E{"NEW did the browser open a window"}
  E -->|"yes"| F["NEW panel drawn in a separate window"]
  E -->|"no"| G["NEW stays in the page and says why"]
  F -->|"window closed"| D
```

### W4 — Carried items        changed by: Phases 6, 7

Before: carried items are not tracked (only potion gourds, `features/plugins/core-plugins/gourd.plugin.ts`).

```mermaid
flowchart LR
  A["Game text"] --> B["Shown in the terminal only"]
```

After

```mermaid
flowchart TD
  A["Game text"] --> B["NEW line assembler"]
  B --> C{"NEW kind of line"}
  C -->|"complete carried listing"| D["NEW replace the list, all confirmed"]
  C -->|"item message"| E["NEW change the list and mark unconfirmed"]
  C -->|"cut off, refused or not ours"| F["NEW change nothing"]
  D --> G["NEW inventory panel"]
  E --> G
```

### W5 — Abilities        changed by: Phases 8, 9

Before: nothing reads the `spells` or `skills` output.

```mermaid
flowchart LR
  A["spells or skills output"] --> B["Shown in the terminal only"]
```

After

```mermaid
flowchart LR
  A["spells or skills output"] --> B["NEW listing capture"]
  B --> C["NEW ability record per character"]
  D["Class ability catalog"] --> E["NEW type and group by name"]
  C --> E
  E --> F["NEW ability panel"]
```

## Standards applied

- TypeScript ([typescript.md](../../../docs/standards/typescript.md)): camelCase modules under `features/<area>/`; co-located tests; no new
  `any`; storage fails safe with one `console.warn` that carries no values; every subscription returns its unsubscribe; `fetch` takes
  an `AbortSignal`.
- SCSS ([scss.md](../../../docs/standards/scss.md)): one module `styles/GamePanels.module.scss` with its palette variables and
  `color-scheme`; theme-following colours written `var(--sa-ui-<token>, <literal>)`.

## Design notes

- **Character key:** `<connectionId>::<lowercased name>`, from `game:character-login` (or `shatteredarchive:score-sheet-exp` when login
  data was missed, as `features/charData/levelProgressStore.ts:152-175` does). Cleared on connection close and on the quit line.
  Panels keep showing the last character, labelled "not in game", until a different one logs in. No character ever seen: the manager
  explains that panels appear once the game says who you are.
- **Stores** are module singletons with an idempotent `start()` (the `levelProgressStore.ts:105` pattern), so data is collected whether or
  not a panel exists. Each has `subscribe`/`get` for `useSyncExternalStore`.
- **Storage keys:** `shatteredArchive.panels.v1`, `shatteredArchive.inventory.v1`, `shatteredArchive.abilities.v1` (each
  `{ characters: { <key>: … } }`, read-modify-write of one character), `shatteredArchive.panels.geometry.<panelId>`.
- **In-page panel:** `useFloatingPanel` for drag and size; `useWindowLayer` for z-order with a new `escape: false`; mouse-down on
  anything that is not a form control is default-prevented so the command input keeps focus.
- **Detached panel:** `window.open('', 'sa-panel-<id>', 'popup,…')` from the click itself, a React portal into its body, and a mirror of
  the page's `<style>`, `<link rel=stylesheet>` and `<html>` attributes kept current by `MutationObserver`. No new HTML entry, so no
  Vite or nginx change.
- **Harmful rules** (`features/affects/harmfulAffects.ts`), for the owner to check at sign-off:
  - Named harmful, with or without a modifier: blindness, poison, curse, weaken, plague, sleep, charm person, deafen, silence,
    suffocate, choke, strangle, entwine, drown.
  - Left out (buffs): frenzy, berserk, we come we come, dragonskin setbonus.
  - Otherwise harmful when a modifier goes the bad way: below zero for hit roll, damage roll, the five attributes, hp, mana, moves and
    level; above zero for armor class and saves. `sex` and `none` are ignored.

## Edit map

Paths are under `apps/game-client/src/` unless they start elsewhere.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `features/character/characterStore.ts` | new | - | current and last character, key, quit line | 1 |
| `pages/MainContainer.tsx` | 283-303 | `connectionIdForHost`, `useEquipmentCapture(connectionId)` | start the store; pass the character key to equipment hooks and modal | 1 |
| `pages/MainContainer.tsx` | 451-455 | `<EquipmentModal` | `connectionId={equipmentKey}` | 1 |
| `features/equipment/equipment-store.ts` | 170-248 | `getEquipmentState`, `hydrateEquipment` | one-time adoption of the old record | 1 |
| `components/MainMenuBar.tsx` | 181-200 | `Equipment…` | "Panels…" item and its prop | 2 |
| `pages/MainContainer.tsx` | 362-383, 511-512 | `<MainMenuBar`, `Local-only Copilot` | open handler; mount the panel host and manager | 2 |
| `hooks/useWindowLayer.ts` | 7-30, 65-88 | `interface Layer`, `onKeyDown`, `useWindowLayer` | `escape?: boolean`; Escape skips layers with it false | 2 |
| `features/gamePanels/panelTypes.ts`, `panelStore.ts` | new | - | definitions, per-character storage | 2 |
| `components/gamePanels/PanelHost.tsx`, `PanelManager.tsx`, `PanelFrame.tsx` | new | - | host, manager, frame | 2 |
| `styles/GamePanels.module.scss` | new | - | theming | 2 |
| `hooks/usePopoutWindow.ts`, `components/gamePanels/DetachedPanel.tsx` | new | - | separate window, style mirroring | 3 |
| `features/affects/affectsStore.ts` | 9-23 | `lastAffects` | owns the subscriptions, ticks and clearing | 4 |
| `hooks/useAffectsBlock.ts` | 72-158 | `useAffectsBlock` | reads the store | 4 |
| `components/gamePanels/CriticalAffectsPanel.tsx` | new | - | chosen buffs, present or missing | 4 |
| `features/affects/harmfulAffects.ts`, `components/gamePanels/NegativeAffectsPanel.tsx` | new | - | rules and panel | 5 |
| `features/inventory/itemLine.ts`, `inventoryListing.ts`, `itemMessages.ts`, `inventoryStore.ts`, `inventoryCapture.ts` | new | - | parse, store, capture | 6 |
| `pages/MainContainer.tsx` | 299-301 | `useEquipmentDeltas(connectionId)` | start inventory capture | 6 |
| `features/equipment/equipment-types.ts` | 41-52 | `EquipmentSlotSnapshot` | `worn` list with `dirty` | 7 |
| `features/equipment/eq-parse.ts` | 43-73 | `buildEqSnapshot` | fill `worn`, keeping repeated tags | 7 |
| `features/equipment/equipment-store.ts` | 424-476 | `patchEqSnapshot` | keep `worn` in step and mark dirty | 7 |
| `components/gamePanels/InventoryPanel.tsx` | new | - | carried and worn, show/hide | 7 |
| `features/abilities/abilityListing.ts`, `abilityStore.ts`, `abilityCapture.ts` | new | - | parse, store, capture | 8 |
| `features/abilities/classResources.ts`, `components/gamePanels/AbilityPanel.tsx` | new | - | layouts, resource stubs | 9 |
| `components/ScriptingHelpModal.tsx` | 33-44 | `{ id: 'plugins'` | "Game Panels" help section | 10 |
| `PRIVACY.md` | 46 | `## Data Storage` list | what panels keep in the browser | 10 |
| `docs/game/custom-panels.md` | new | - | player and developer guide with the After diagrams | 2-10 |
| `docs/game/user-equipment.md` | whole | `What’s stored` | per character, worn list | 1, 7 |
| `docs/game-client.md`, `docs/context.md`, `docs/architecture/Emitted Events.md` | check | - | update, or record as still accurate | 10 |
| `.ai-context` / `.annotated` in `components/`, `features/affects/`, `features/equipment/`, `hooks/`, `pages/` and the new folders | - | - | entries for what code cannot tell | each |
| `C:/Projects/Shattered-AI/tools/browser-test/game-panels-check.mjs`, `lib/theme-surfaces.mjs` | new / add | `SURFACES` | browser check; theme audit list | 2-10 |

`node scripts/check-doc-impact.mjs` also lists 19 other docs that name `MainContainer`, `MainMenuBar`, `ScriptingHelpModal`,
`useWindowLayer`, `useAffectsBlock` or `affectsStore`. Phase 10 records each as updated or still accurate.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| C1 | SETTINGS-01, 02 | panel settings have defaults | only values that differ are stored, compared structurally | P2 `panelStore.test` |
| C2 | SETTINGS-03 | settings change while a panel is open | the panel reads the replaced record, no merged copy | P2 |
| C3 | SETTINGS-04 | manager, panel header and detach all write | one `savePanels` path | P2 |
| C4 | SETTINGS-05 | equipment adoption | once, copies, never deletes; safe on throwing storage | P1 |
| C5 | SETTINGS-06 | all panels removed, or all critical buffs cleared | stays empty; nothing is seeded | P2, P4 |
| C6 | SETTINGS-07 | editing a panel | the definition is spread, later fields survive | P2 |
| C7 | SETTINGS-08 | panel and group order | shown as the user arranged it | P2, P9 |
| C8 | SETTINGS-09 | title edited in a list | rows keyed by panel id; typing several characters keeps focus | P2 |
| C9 | EVENTBUS-01 | new listeners on shared events | unique keys; a default-key listener still fires | P1, P4, P6, P8 |
| C10 | EVENTBUS-02 | affects block and panels both mounted | one store applies each event once | P4 |
| C11 | POINTER-01 | buttons in a draggable header | a click reaches the button after and without a drag | P2 (browser) |
| C12 | CONNLIFE-02 | connection drops | current character, affects and part captures are cleared | P1, P4, P6, P8 |
| C13 | CONNLIFE-03 | character changes between a drop and reconnect | a capture writes to the character it started under | P6, P8 |
| C14 | CONNLIFE-04 | quit to menu with the socket open | quit line clears the character; a chat line quoting it does not | P1 |
| C15 | OVERLAY-01 | long lists, small viewport | panel body and manager scroll | P2 (browser) |
| C16 | OVERLAY-02 | panel in another document | font, colour and variables set on the panel root | P3 |
| C17 | TH-01, 02, 03, 04 | scrollbars, inputs, states | follow the theme, AA contrast | P2, P10 (browser) |
| C18 | TH-05 | theme switched with panels open, both windows | restyles without reload | P3 |
| C19 | TH-08, 10 | light themes | text and fill from the same source; states visible | P10 |
| C20 | TH-09 | new surfaces | added to `theme-surfaces.mjs` and audited | P10 |
| C21 | RTEST-01 | open/dirty/unconfirmed states | asserted through text, role or attribute | P2-P9 |
| C22 | RTEST-02 | MainContainer harness gains stubs | stable handles the test can reach | P2 |
| C23 | ANSI-01, 02 | colour codes and bell split across chunks | joined before stripping | P6, P8 |
| C24 | PRIVNAME-01 | fixtures from real text | invented names only; no log line copied with a name | P6, P8 |
| C25 | LIVESTRM-01 | capture buffers | capped; partial line capped; listeners keyed and disposable | P6, P8 |
| C26 | TESTENV-01, 03 | browser check | `.dev` origin, fake game socket, placeholder host read back | P2 |
| C27 | TESTENV-02 | fixtures | synthetic | P6, P8 |
| C28 | TESTENV-04 | a second monitor cannot be produced | recorded as not run; owner checks at sign-off | P3, sign-off |
| C29 | PRIVACY-01 | new data kept in the browser | `PRIVACY.md` says so | P10 |
| C30 | GAMETEXT-01 | unknown, ambiguous or plural item name | counts stay, marked unconfirmed | P6 |
| C31 | GAMETEXT-02 | blind, peek, container, paged and quit, split chunks | stored list unchanged unless a complete own listing | P6, P8 |
| C32 | POPOUT-01 | drag, keys, styles in the other window | own document used | P3 |
| C33 | POPOUT-02 | blocked, closed, game tab closed, reload | stays or returns to page; nothing left open | P3 |
| E1 | - | two rings, necks or wrists | both listed | P7 |
| E2 | - | stacks, and `combine` off (repeated lines) | one entry with the summed quantity | P6 |
| E3 | - | flags differ; parentheses inside a name | identity ignores leading flags only | P6 |
| E4 | - | `You get 2 … potions` | plural matched to the singular entry, else unconfirmed | P6 |
| E5 | - | coin messages | ignored | P6 |
| E6 | - | `You put X on your shoulder.` | treated as wearing, not put away | P6 |
| E7 | - | chat line quoting an item message | ignored (line starts with a speaker) | P6 |
| E8 | - | death | whole list marked unconfirmed | P6 |
| E9 | - | storage blocked or full | fails safe, works until reload | P2, P6, P8 |
| E10 | - | two tabs, different characters | neither overwrites the other; `storage` event reloads | P2 |
| E11 | - | mixed effects, armor class, saves, sex | per the rules above | P5 |
| E12 | - | Escape with a panel on top of a modal | the modal closes, the panel stays | P2 |
| E13 | - | click inside a panel | command input keeps focus; after a select it returns | P2 |
| E14 | - | equipment events used elsewhere | `event:wield:*`, `event:gear:*`, `event:disarm` unchanged | P1, P7 |
| E15 | - | no login data (GMCP off, custom server) | manager explains; equipment falls back to the server key | P1, P2 |
| E16 | - | narrow and compact layouts | panels stay inside the viewport | P2 (browser) |
| E17 | - | a lazy chunk adds styles after detaching | mirrored | P3 |
| E18 | - | a spell listing | replaces spells only; skills stay (and the reverse) | P8 |
| E19 | - | `create holy symbol 100 mana` | parsed with one space before the cost | P8 |
| E20 | - | panel removed or disabled while detached; character switch | its window closes | P3 |
| E21 | OVERLAY-03 | a panel appears (added, switched on, login) while a window is open | it does not cover it (amended: see A4) | P2 `useWindowLayer.test`, browser |
| E22 | OVERLAY-03 | panels lie where a menu opens | the open menu is above them (amended: see A4) | P2 `MainMenuBar.items.test`, browser |
| E23 | POPOUT-03 | a new window starts in quirks mode | standards mode, same look as the page | P3 |
| E24 | POPOUT-03 | the detached window itself is reloaded | it closes and the panel returns; no second game client | P3 |
| E25 | - | a permanent effect (negative duration) through a tick | stays permanent | P4 `affectsStore.test`, browser |
| E26 | - | one of two rings is removed | the named one leaves the worn list | P7 `useEquipmentDeltas.test`, browser |
| E27 | - | an ability is in several catalog groups and the playing class is unknown | shown once, under the broadest group | P9 `abilityGroups.test` (amended: see A11) |
| E28 | OVERLAY-04 | a name is typed into a panel and submitted | the keyboard goes back to the command input, so the next command is not typed into the panel | P10 `PanelHost.test`, browser |

Classifiers not applicable:

| Id | Reason |
|---|---|
| POINTER-02 | no new drag code; `useFloatingPanel` is reused unchanged |
| POINTER-03 | no wheel handling |
| POINTER-04 | no panned picture |
| CONNLIFE-01 | no socket is owned here; the app's dispatched open/close events are used |
| TH-06 | no new token layer |
| TH-07 | a new stylesheet, not a rewrite of literals |
| TH-11, TH-12 | no fixed-colour island and no theme editor |
| PRIVNAME-02 | no code is moved in from elsewhere |
| FALLBACK-01 | no service change; the ability catalog is read through the existing client cache |
| PRIVACY-02, 03 | no native dependency or SDK |

## Verification toolbox

Run from `C:/Projects/ShatteredArchive`. Build, typecheck and lint are independent, so run them side by side.

| Check | Command |
|---|---|
| Build | `pnpm --filter @shatteredarchive/game-client build` |
| Typecheck | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Focused tests | `pnpm exec jest --config jest.config.cjs --runInBand apps/game-client/src/<folder>` |
| All client tests | `pnpm --filter @shatteredarchive/game-client test` |
| Coverage of new code | the focused command plus `--coverage --collectCoverageFrom=<new files>` |
| Browser check | `node C:/Projects/Shattered-AI/tools/browser-test/game-panels-check.mjs [showcase]` |
| Docs | `node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-19_detachable-custom-game-panels` |

No endpoint is added or changed, so there are no API checks. The browser check follows `hidden-input-check.mjs`: it opens
`https://game-client.shatteredarchive.dev/`, fakes `/ws/game` with `routeWebSocket`, connects through the client's own dialog to a
placeholder host it reads back, and sends invented `raw` and `gmcp` messages, so no game server is involved. It needs the dev
`game-client` container rebuilt with the phase's code; ask the owner before rebuilding.

## Phases

### [x] Phase 1 — Characters and per-character equipment
Goal:        the client knows which character is playing and keeps equipment for each one.
Depends on:  nothing
Workflow:    W1

Work
- [x] 1.1 (amended: see A1) `features/character/characterStore.ts` (new): `{ key, name, inGame }` with current and last; started from the app; login, score-sheet fallback, close, quit line
- [x] 1.2 (amended: see A2) `pages/MainContainer.tsx:283-303, 451-455`: `equipmentKey = character key ?? connectionId`, passed to capture, deltas and the modal
- [x] 1.3 (amended: see A3) `features/equipment/equipment-store.ts:170-248`: adopt the old per-server record once per server (state and profile), marker `shatteredArchive.equipment.adopted.v1:<connectionId>`
- [x] 1.4 Tests: `characterStore.test.ts` (C12, C14, C9, E15), `equipment-store.adopt.test.ts` (C4: run twice, frozen input, throwing storage), and first tests for `eq-parse`, `eq-delta-parse` and `useEquipmentDeltas` events (E14)
- [x] 1.5 Docs and indexes: `docs/game/user-equipment.md` (per character, adoption); index entries in `features/equipment/`, `features/character/`, `pages/`

Sign-off
- [x] 1.S (2026-12-19) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · coverage of new code · doc-impact 0 unresolved for the files touched · W1 first half matches

State on exit: equipment is per character; no panels exist yet.

### [x] Phase 2 — Panels in the page
Goal:        a player can add, edit, disable and remove panels that float over the game without blocking it.
Depends on:  Phase 1
Workflow:    W3

Work
- [x] 2.1 `features/gamePanels/panelTypes.ts`, `panelStore.ts` (new): definitions `{ id, type, title, enabled, settings }`, one save path, `storage` event reload
- [x] 2.2 `hooks/useWindowLayer.ts:7-30, 65-88`: `escape?: boolean`
- [x] 2.3 `components/gamePanels/PanelFrame.tsx`, `PanelHost.tsx` (new): header with edit, disable, remove; focus rule; body says what the panel will show
- [x] 2.4 `components/gamePanels/PanelManager.tsx` (new): "+ New panel", type and title, enable, remove with a confirm question, the "who you are" explanation
- [x] 2.5 `components/MainMenuBar.tsx:181-200` and `pages/MainContainer.tsx:362-383, 511-512`: "Panels…" item, mount host and manager
- [x] 2.6 `styles/GamePanels.module.scss` (new)
- [x] 2.7 Tests: `panelStore.test.ts` (C1-C7, E9, E10), `PanelManager.test.tsx` (C8, C21), `PanelHost.test.tsx` (E13), `useWindowLayer.test.tsx` (E12), MainMenuBar and MainContainer tests (C22); existing menu-order test stays green
- [x] 2.8 UI check: create `game-panels-check.mjs`: add, drag, resize, click a header button after a drag, type in the command input with panels open, 1440x900 and 390x844 (C11, C15, C17, C26, E16), shot `phase-02_panels-in-page.png`
- [x] 2.9 Docs and indexes: `docs/game/custom-panels.md` (create: managing panels); indexes for `features/gamePanels/`, `components/gamePanels/`, `hooks/`

Sign-off
- [x] 2.S (2026-12-19) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · coverage · browser check · doc-impact · W3 in-page part matches

State on exit: panels can be managed; their bodies are placeholders; no detaching.

### [x] Phase 3 — Detached windows
Goal:        any panel can be moved into its own browser window and back.
Depends on:  Phase 2
Workflow:    W3

Work
- [x] 3.1 `hooks/usePopoutWindow.ts` (new): open from the click, blocked result, mirror styles and `<html>` attributes, close on `pagehide` of either window, `closed` poll as a backstop, remember size and position
- [x] 3.2 `components/gamePanels/DetachedPanel.tsx` (new) and Detach / Return buttons in `PanelFrame`; after a reload the panel is in the page and offers Detach
- [x] 3.3 Tests: `usePopoutWindow.test.tsx` (C16, C18, C32, C33, E17, E20) with a fake second document, including a click handled inside the portal
- [x] 3.4 UI check: detach, theme switch, close the popup, close the game tab, shot `phase-03_detached.png`; a second monitor is recorded as not run (C28)
- [x] 3.5 Docs and indexes: `custom-panels.md` (detaching, pop-up blockers, keyboard focus)

Sign-off
- [x] 3.S (2026-12-20) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · coverage · browser check · doc-impact · W3 matches

State on exit: panels work in page and detached; bodies are still placeholders.

### [x] Phase 4 — Affects store and the critical buffs panel
Goal:        the player sees which of the buffs they care about are up, how long each lasts and which are missing.
Depends on:  Phase 2
Workflow:    W2

Work
- [x] 4.1 `features/affects/affectsStore.ts:9-23`: subscribe, normalise, tick and clear on close in the store (`start`, `subscribe`, `get`)
- [x] 4.2 `hooks/useAffectsBlock.ts:72-158`: `useSyncExternalStore` over the store; same return shape
- [x] 4.3 `components/gamePanels/CriticalAffectsPanel.tsx` (new): choose names from active affects or by typing; present with ticks, or "missing"
- [x] 4.4 Tests: `affectsStore.test.ts` (C9, C10, C12), the existing `useAffectsBlock.test.ts` stays green, `CriticalAffectsPanel.test.tsx` (C5)
- [x] 4.5 UI check: send `affect_data`, `add_affect`, `remove_affect`, `tick`, shot `phase-04_critical.png`
- [x] 4.6 Docs and indexes: `custom-panels.md`; `features/affects/` index (the store owns affects)

Sign-off
- [x] 4.S (2026-12-20) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · coverage · browser check · doc-impact · W2 matches up to the critical panel

State on exit: one panel type is real; the affects list now empties when the connection closes.

### [x] Phase 5 — Negative effects panel
Goal:        detrimental effects on the character are listed by the built-in rules.
Depends on:  Phase 4
Workflow:    W2

Work
- [x] 5.1 `features/affects/harmfulAffects.ts` (new): the named lists and the stat direction rule from "Design notes"
- [x] 5.2 `components/gamePanels/NegativeAffectsPanel.tsx` (new): name, the bad modifiers, ticks left
- [x] 5.3 Tests: `harmfulAffects.test.ts` (E11: each list, each location and sign), `NegativeAffectsPanel.test.tsx`
- [x] 5.4 UI check: poison, blindness, frenzy (absent), an armor class penalty, shot `phase-05_negative.png`
- [x] 5.5 Docs and indexes: `custom-panels.md` (the rules, in player words)

Sign-off
- [x] 5.S (2026-12-20) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · coverage · browser check · doc-impact · W2 matches

State on exit: both affect panels work.

### [x] Phase 6 — Tracking carried items
Goal:        the client keeps a list of what each character carries from the game's text.
Depends on:  Phase 1
Workflow:    W4

Work
- [x] 6.1 `features/inventory/itemLine.ts` (new): count prefix, leading flags, name, name normalising and plural matching
- [x] 6.2 `inventoryListing.ts` (new): header to the game's terminator (a blank line, a prompt, or at idle an unfinished line that is not an item, which covers custom prompts); a disconnect or a half item line discards it; pause prompts (keep the capture; a non-empty `shatteredarchive:command-sent` while paused discards it); blind, peek and container headers ignored
- [x] 6.3 `itemMessages.ts` (new): the Added and Removed formats; wear and stop-using through `parseEqDeltaLine`; coins; death
- [x] 6.4 `inventoryStore.ts`, `inventoryCapture.ts` (new) and `pages/MainContainer.tsx:299-301`: chunk to line assembly with capped partial line, per-character record, `unconfirmed` marks
- [x] 6.5 Tests: one file per module (C9, C12, C13, C23-C25, C27, C30, C31, E2-E9)
- [x] 6.6 Docs and indexes: `custom-panels.md` developer part (formats and their source); `features/inventory/` index

Sign-off
- [x] 6.S (2026-12-20) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · coverage · doc-impact · W4 capture part matches

State on exit: the list is collected and stored; nothing shows it yet.

### [x] Phase 7 — Inventory panel
Goal:        the player sees what is carried and what is worn, chooses what to show, and sees what is unconfirmed.
Depends on:  Phases 2, 6
Workflow:    W1, W4

Work
- [x] 7.1 `features/equipment/equipment-types.ts:41-52`, `eq-parse.ts:43-73`: a `worn` list that keeps repeated slot tags; old snapshots without it are read from `slots`
- [x] 7.2 `equipment-store.ts:424-476`: patches update `worn` and set `dirty`; an `eq` capture clears it
- [x] 7.3 `components/gamePanels/InventoryPanel.tsx` (new): Carried and On person, quantities, dirty and unconfirmed marks, show/hide per item (only hidden names are stored), empty state "Type inventory"
- [x] 7.4 Tests: `eq-parse` and `equipment-store` cases (E1, E14), `InventoryPanel.test.tsx` (C21, hide survives a new listing)
- [x] 7.5 UI check: listing, quaff, wear, remove, `eq`, hide an item, shot `phase-07_inventory.png`
- [x] 7.6 Docs and indexes: `custom-panels.md`, `user-equipment.md` (worn list)

Sign-off
- [x] 7.S (2026-12-20) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · coverage · browser check · doc-impact · W1 and W4 match

State on exit: inventory panel works.

### [x] Phase 8 — Tracking abilities
Goal:        the client keeps each character's spells and skills with level, cost and practice.
Depends on:  Phase 1
Workflow:    W5

Work
- [x] 8.1 `features/abilities/abilityListing.ts` (new): `Level N:` blocks, two entries per line, continuations, cost optional
- [x] 8.2 `abilityStore.ts`, `abilityCapture.ts` (new) and start beside inventory capture: a listing with costs replaces the costed bucket, one without replaces the other; paging as in 6.2
- [x] 8.3 Tests: listing, store and capture (C9, C12, C13, C23-C25, C31, E9, E18, E19)
- [x] 8.4 Docs and indexes: `custom-panels.md` developer part; `features/abilities/` index

Sign-off
- [x] 8.S (2026-12-20) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · coverage · doc-impact · W5 capture part matches

State on exit: abilities are collected; nothing shows them yet.

### [x] Phase 9 — Ability panel and class resource stubs
Goal:        the player lays out their abilities by group, with names only or names and cost.
Depends on:  Phases 2, 8
Workflow:    W5

Work
- [x] 9.1 `features/abilities/classResources.ts` (new): Entropy, Reckoning, Applause, Grace, Malice, Threads, temporal debt, each "not available yet"
- [x] 9.2 `components/gamePanels/AbilityPanel.tsx` (new): group by type (spell, skill, song) or by catalog group (`getClassCatalog`, cached); per group show, order, names or names and cost; chosen resource stubs; empty state "Type spells and skills"
- [x] 9.3 Tests: `AbilityPanel.test.tsx` (C7, C21; catalog unavailable still lists abilities, typed by whether they have a cost)
- [x] 9.4 UI check: both listings, each layout, a stub shown, shot `phase-09_abilities.png`
- [x] 9.5 Docs and indexes: `custom-panels.md`

Sign-off
- [x] 9.S (2026-12-20) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · coverage · browser check · doc-impact · W5 matches

State on exit: all four panel types work.

### [x] Phase 10 — Help, privacy, themes and final checks
Goal:        the panels are documented, audited in every theme and shown working together.
Depends on:  Phases 1-9
Workflow:    none

Work
- [x] 10.1 `components/ScriptingHelpModal.tsx:33-44`: "Game Panels" help section
- [x] 10.2 `PRIVACY.md:46`: what panels keep in the browser and that it is not sent (C29)
- [x] 10.3 `lib/theme-surfaces.mjs`: panel and manager surfaces; run the theme audit (C17, C19, C20)
- [x] 10.4 Tests: full run for the touched package with coverage of the new folders; help section test
- [x] 10.5 UI check: `showcase_01_panels.png`, `showcase_02_detached.png`, `showcase_03_manager.png`, `showcase_04_light-theme.png`
- [x] 10.6 Docs and indexes: After diagrams into `custom-panels.md`; every doc-impact hit updated or recorded

Sign-off
- [x] 10.S (2026-12-20) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · coverage · browser check · doc-impact 0 unresolved · all After diagrams match

State on exit: feature complete, awaiting the owner's play test.

## Risks and rollback

- **The carried list can drift.** It is only as good as the messages seen. The unconfirmed mark and `inventory` are the correction.
- **Message formats not listed** (theft, quest rewards, crafting, vault use) are missed until a capture shows them.
- **A paged listing** that the player abandons with something other than a typed command cannot be told from a complete one.
- **Custom prompts** that look like an item line (five leading spaces) would be read as one more item.
- **Affects summary block** changes source in Phase 4; its existing tests are the guard.
- **Equipment keys** change in Phase 1. Rollback: the old per-server records are never deleted, so the earlier build reads them again.
- **Harmful and buff lists** are a first draft for the owner to correct.
- Rollback otherwise: the new storage keys are ignored by earlier builds.

## Plan amendments

- **A1** (2026-12-19, Phases 1, 6, 8; minor). Plan: line assembly lived in `inventoryCapture.ts`. Change: it is its own module,
  `features/terminal/lineAssembler.ts`, because the quit line in Phase 1 needs the same chunk joining as the Phase 6 and 8 captures.
  No behaviour beyond the plan; an unfinished line over 4096 characters is dropped whole.
- **A2** (2026-12-19, Phase 1; minor). Plan: one `equipmentKey` for capture, deltas and the modal. Change: capture and deltas use it as
  written; the modal also falls back to the last character of the same connection once they leave the game. Why: otherwise the modal
  would show the old per-server record, frozen at adoption. Follows the design note "Panels keep showing the last character".
- **A3** (2026-12-19, Phase 1; minor). Plan: adopt state and profile. Change: the hotbar dock preference is copied too, so it does not
  silently reset per character. Also `testing/fakeIndexedDb.ts` (not in the Edit map) accepts `createIndex`, which the equipment store
  calls.
- **A4** (2026-12-19, Phase 2; found by the browser check). Plan: panels join the window stack like any window. Change: a layer with
  `escape: false` opens above other such layers and below everything else, and the menu bar is raised above floating windows only
  while a menu is open (`MainMenuBar.tsx`, inline, so no file outside the Edit map changes). Why: a panel added from the manager was
  drawn over the manager, and on a narrow screen panels covered the Game menu. New rows E21, E22; classifier OVERLAY-03 (approved by
  user 2026-12-19).
- **A5** (2026-12-19, Phase 3; minor). Plan: Detach / Return buttons in `PanelFrame`. Change: the header and body moved to a new
  `components/gamePanels/PanelChrome.tsx`, drawn by both `PanelFrame` and `DetachedPanel`, so the two cannot differ. Each window's
  place is stored under its own key, `<panel geometry key>.popout` (the design note named only the in-page key), removed with the
  panel (`panelStore.ts`). The new window is rewritten as a standards-mode page (rows E23, E24).
- **A6** (2026-12-20, Phase 4; approved by user 2026-12-20). Plan: move the affects behaviour into the store unchanged. Change: a
  negative duration (permanent) is no longer counted down to 0 on a tick, so the Affects Summary block keeps the game's number
  too. Why: the critical panel would have shown a permanent buff as on its last tick. New row E25. Minor, same amendment:
  `MainContainer.tsx` starts the store so effects are counted with nothing showing, and the duration wording is in a small
  `components/gamePanels/affectTime.ts` that the negative panel shares.
- **A7** (2026-12-20, Phase 5; minor, from the game-server GMCP logs). The buff is sent as "we come, we come" (with a comma), and
  saves also arrive as the location "save vs spell", counted like `saves`. A permanent line makes its effect permanent.
- **A8** (2026-12-20, Phase 6; minor, from the game-server logs). (a) A listing also ends at any complete line that is not an item:
  room events are appended straight after the last item. One with no item and no `Nothing.` is discarded. (b) Item lines can be
  indented six spaces. (c) Plurals are the whole name plus "s", without the article; container messages end `(in inventory)`;
  names hold "from", "in" and "to", so a sentence is split only before an article or a capital. (d) "gives you" also reports
  gestures and help text, which are left out. (e) The per-character store is a shared module,
  `features/character/characterRecords.ts` (not in the Edit map), for Phase 8 to reuse.
- **A9** (2026-12-20, Phase 7; significant, approved by user 2026-12-20). Plan: `patchEqSnapshot` keeps `worn` in step. Found: "You
  wear X on your arms." was not recognised (361 times in the logs), and the slot-based removal cannot say which ring came off.
  Change: `eq-delta-parse.ts` reads the arms message; `useEquipmentDeltas.ts` removes the named item through a new
  `removeWornItem`; the list logic is in a new `features/equipment/worn.ts`. New row E26. The panel marks a message-made
  entry "new".
- **A10** (2026-12-20, Phase 8; minor). Unlearned entries (`n/a`, no cost) do appear in listings and are kept. The pager
  and capture code the plan gave the inventory is shared with abilities as `features/terminal/blockReader.ts` and
  `features/character/listingCapture.ts` (not in the Edit map), so there is one copy; the inventory tests are unchanged and
  green.
- **A11** (2026-12-20, Phase 9; minor). The grouping is in a new `features/abilities/abilityGroups.ts` (not in the Edit map).
  The plan did not say which group an ability with several is shown in; the first one put dodge-like and common spells under one
  class's list ("GravebinderUtility" for armor), so the broadest group is used, and catalog ids are shown as words. New row E27.
  The catalog arrives after the panel opens: until then, and when it cannot be fetched, class grouping shows everything as
  "Other".
- **A12** (2026-12-20, Phase 10; minor). Found in the showcase shot: after a name was added in the critical buffs panel the
  keyboard stayed in the panel's field. A submitted form now returns it to the command input, as a select or tick box does. New
  row E28.
- **A13** (2026-12-20, Phase 10; minor). W4 After showed every item message marking the list unconfirmed. As built (and as
  Phase 6 described), a message that can be applied changes the list and only one that cannot marks it unconfirmed. The diagram in
  `docs/game/custom-panels.md` shows the built behaviour.

## Progress log

- 2026-12-19 planned.
- 2026-12-19 implementation started; item moved to active/. Plan sha b37f9e59 is HEAD; uncommitted edits from other items touch no Edit-map file except `components/.annotated`.
- 2026-12-19 Phase 1 done: character store, per-character equipment, one-time adoption. Deviations A1-A3 (minor).
- 2026-12-19 Phase 2 done: panels in the page. The browser check found two stacking bugs, fixed (A4, E21, E22); OVERLAY-03 approved and added. Dev game-client rebuilds approved for the plan.
- 2026-12-20 Phase 3 done: detached windows. A5 (minor). The browser check found the new window in quirks mode (fixed) and a test-tool stall of its stylesheets (check fixed). POPOUT-03 and TESTENV-05 approved. (Recorded and the classifiers written later the same day: the command that should have done it was blocked.)
- 2026-12-20 Phase 4 done: the store owns affects; critical buffs panel. A6 (permanent effects, approved).
- 2026-12-20 Phase 5 done: negative effects panel. A7 (names as the game sends them).
- 2026-12-20 Phase 6 done: carried items are collected and stored. A8 (formats measured in the logs).
- 2026-12-20 Phase 7 done: inventory panel. A9 (arms message, paired slots; approved).
- 2026-12-20 Phase 8 done: spells and skills are collected. A10 (shared listing code, n/a entries).

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagrams are in `docs/game/custom-panels.md` and match the built behaviour
- [ ] Owner play test: a panel on a second monitor; `inventory`, `eq`, `spells`, `skills`; the harmful and buff lists checked
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
- 2026-12-20 Phase 9 done: the ability panel with class resource placeholders; all four panel types work. A11 (grouping rule).
- 2026-12-20 Phase 10 done: help, privacy, theme audit, showcase shots, flows in the doc. A12 (keyboard after a typed name), A13 (W4 diagram). Awaiting the owner's play test.
- 2026-12-20 OVERLAY-04 approved and added. Sign-off asked: the owner has not tested yet; the item stays active.
