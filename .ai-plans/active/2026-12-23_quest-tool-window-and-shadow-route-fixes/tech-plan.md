# Tech plan: A Quest tool beside Autopilot with a categorized management UI, an up-to-date Shadow route, a configurable gem store stop, and the Eclipse tower map fix (the tower fault is split out, see scope.md)

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-23
Standards: docs/standards/typescript.md (formatting and lint, naming and layout, types, errors, async and state, testing), docs/standards/scss.md (naming and layout, colours that follow a theme)  ·  Data classification: personal (the evidence is the owner's logs; the plan holds none of it)
Edge-case catalog: automation-run-loops.md (RUNLOOP), persisted-settings-and-defaults.md (SETTINGS), command-templates.md (CMDTPL), connection-lifecycle.md (CONNLIFE), shared-event-bus.md (EVENTBUS), game-text-state.md (GAMETEXT), world-map-identity.md (MAPID), ansi-color-handling.md (ANSI), theming-dark-mode.md (TH), overlay-layout.md (OVERLAY), react-component-tests.md (RTEST), game-data-privacy.md (PRIVNAME), web-to-app-port.md (PORT)  ·  Classifiers added (user-approved 2026-12-23): SETTINGS-10 (layered settings) in persisted-settings-and-defaults.md, MAPID-21 (a home taken from one source and used as certain) in world-map-identity.md

## Goal

A "Quest…" item in the Game menu, next to "Autopilot…", opens a tabbed Quest window backed by its own engine (a standalone engine like Autopilot's, not the plugin's closure). With it:
the player starts and stops questing and sees its state; every quest setting sits in a category and is character aware (the player's own defaults, with per-character overrides, and the home taken from the character's kingdom or clan, a best guess from the recall room for renegades and loners); the Shadow route can be checked step by step against the map; the gem stop works for every home and its gold figures are settings (price 550, threshold 550 by default); a quest item is picked up only when the room shows it; and the bot acts, after the player's own Start, on the quest step and hint lines the route guide shows (the orange `[route]` lines). The `questbot` plugin is retired (owner's decision, 2026-12-23): its file, registry entry and sender-class entry go, and the typed `pq` commands that were the plugin's own (`pq start|stop|status|stats|route|debug|areas`) are handled by a core command module through the alias fallback. Testable: the engine's tests, the window's tests, the menu test, and one Playwright run of the window against the local stack.

## Out of scope

- The Eclipse tower map fault (its own bug item `2026-12-23_map-breaks-at-the-base-of-the-eclipse-tower`).
- Other quest types and difficulties beyond Normal Find and Elite Find, until their steps are seen (decision D1 of `2026-12-17_quest-tool-new-quest-types-and-difficulties-with-the-router`): the engine stops with a line, as the plugin does today.
- Cloud sync of Quest settings (Autopilot syncs through `UserRecord` kinds and a server validator in the DSL repo; that contract is not touched). Settings are local to the browser, per connection.
- The mobile copy (`shatteredarchive-mobile`), which has already diverged (691 lines against 2395). Recorded as a deferred box in the last phase.
- Changes to the gates: the automation start gate, the emergency stop, the combat stop with the 30 second resume, three failed attempts.
- Reading the owner's logs. A log count of Shadow wrong-way walks needs the owner's go and a job that does not exist; Phase 8 does not wait on it.

## Plan decisions (defaults, change before building)

- **P1 (owner, 2026-12-23): standalone engine, tabbed window, the plugin retired.** The engine is a class in `features/questing/` bound by a hook in `MainContainer`, as `useAutoLeveling` binds `AutoLevelingEngine`. The owner asked (2026-12-23, answering the implement question) to retire the questbot plugin in favour of the new quest system, so there is no forwarder plugin: the typed `pq start|stop|status|stats|route|debug|areas` lines are caught by `features/questing/questCommands.ts`, which `userScripts/runtimeSingleton.ts:104` (`aliasFallback`) calls after the plugin host. The other `pq` words (`pq request`, `pq info`, `pq complete`, `pq buy`, `pq clear`) are the game's own commands and are sent as before. Phase 2 still builds the engine behind a plugin adapter, because that is what lets the 8 existing plugin test files prove the extraction; Phase 3 removes the plugin and moves those tests to the engine.
- **P2: "automatically" means after the player's own Start.** RUNLOOP-14 and the 2026-12-17 plan: a setting or a detected line never starts a sender. The Start button, or a typed `pq start`, is the player's own command and goes through `mayStartAutomation()`. After it, the engine reads the same lines the route guide reads (the quest master's step lines and the yellow `PQ <verb> <target>` hint) and acts on them. The orange `[route]` lines the owner sees come from `route/questGuide.ts:76` (`writeRouteLine`); they are for the player, the engine acts on the game's own lines, so it needs no `[route]` text. If the owner wants the bot to start with no Start at all, that is a different decision and breaks RUNLOOP-14: not planned.
- **P3 (amended 2026-12-23, owner: character aware): settings are layered, in the browser, as overrides only.** The running value of a setting is `{...defaults, ...userDefaults, ...characterOverrides}`. *User defaults* (`questing-user-v1`) are what the player sets for themselves across characters; a *character override* (`questing-char-v1:<characterKey>`, the key of `features/character/characterStore.ts:101`, which is `<connection>::<name>`) holds only what that character does differently. The plugin's old saved settings were global to the browser, so the one-time migration (Phase 3) turns them into the user defaults. Route overrides (`pq route`) stay per home and per browser (they describe the world, not a character), and saved statistics keep their present storage, account-wide: per-character statistics are not in this plan (deferred, 11.8). Cloud sync of the user defaults across devices is not in this plan: Autopilot's sync is a server contract in the DSL repo (see Out of scope).
- **P6 (owner, 2026-12-23): the home starts from the character's kingdom or clan.** `login_data` carries `kingdom`, `is_kingdom`, `clan`, `is_clan` (`features/simulacrumAdmin/dslGmcpSchema.ts:70-80`) and reaches the client as `game:character-login` (`userScriptRuntime.ts:828-831`). The home is resolved in this order: (1) the player's own choice for this character, if set; (2) the character's clan or kingdom, through a table of affiliation names to the five homes, with the alias handling `auto-group-logic.ts` already has (New Thalos and NT are one); (3) for a renegade or loner (no clan, no kingdom), a best guess from the room recall leads to: the recall tracker's room (`route/questMaster.ts:80`), its map area, and that area's kingdom; (4) the user default home; (5) none, and the engine refuses to start with one line asking the player to choose. The window always says which of these gave the home ("from your clan", "from your recall room, a guess", "your choice").
- **P7 (owner, 2026-12-23): the character is known by its class, race and level, and Autopilot leans on that.** The game's `login_data` carries the name and level but not the class or race; those come only from the `score` text, read by the opt-in plugin `world-time-and-identity` (`shatteredarchive:identity-updated`), which forgets them at every new login name. A per-character profile (Phase 4A) keeps the last known class, race and level across sessions and logins. The class used is resolved in this order: the character's own choice, the class seen this session, the last known class, else a default class (warrior), and the source is always shown ("last known", "default"); a class that is merely the default is never reported as seen. Autopilot's remembered class and alignment, global today (`pref:global` in `autoleveling-user-data.ts`), become connection/user defaults with a per-character overlay (Phase 4B), the same layering as the quest settings. The race and class table of default buffs and combat abilities is follow-up work (`.ai-plans/proposed/2026-12-23_race-and-class-defaults-table-for-buffs-and-combat`); this plan only leaves one seam for it. Global scripts stay global; extending the overlay to userscripts is later work.
- **P4: the gem stop.** `gemBluePrice` (default 550, the game's own price: 1 blue = 55,000 silver = 550 gold, kingdoms tax it a little) and `gemGoldThreshold` (default 550, was 600): the stop happens when gold is at least the threshold; the number bought is `floor(gold / price)` capped by `gemMaxPerVisit` (default 10); each `buy blue` is sent on its own after the game answers the last. Where the store is: a learned room per home used through the route bridge, else the home's path array. Only Shadow has a path today.
- **P5: the Shadow route review is done on the map, not on the logs.** A "Check on map" button follows each path from the recall room by the map's links and shows the first step that leaves the map, the rooms it passes by title, and where it ends. The owner's go and a log count job are the second source and stay deferred.

## Workflows (before and after)

### W1 — Starting and running the quest cycle      changed by: Phases 2, 3, 4, 5
Before  (entry: `pq start` typed, `pluginHost.ts:416` `tryExecuteAlias` → `questbot.plugin.ts` `onAlias`; the state machine is the closure at `:1128`)
```mermaid
flowchart TD
  A["Player types pq start"] --> B["pluginHost.tryExecuteAlias"]
  B --> C["questbot onAlias: running, mayStartAutomation, Elite needs guide on"]
  C --> D["Closure state machine in createQuestBotPlugin"]
  E["Plugin events: raw-data, game:char-data, remote-server:close"] --> D
  D --> F["api.sendCommand to the game"]
  G["Settings: Plugins menu, Configure form"] --> D
  H["Emergency stop: plugin host stopper plugins"] --> D
```
After
```mermaid
flowchart TD
  A["Player clicks Start in the Quest window (NEW) or types pq start"] --> B["questing controller start (NEW)"]
  B --> C{"mayStartAutomation and a character in the game"}
  C -->|"no"| X["One visible line, nothing sent"]
  C -->|"yes"| D["QuestEngine (NEW, features/questing)"]
  E["ListenEvent raw-data, char-data, close with unique keys (NEW)"] --> D
  D --> F["Command send path used by Autopilot"]
  D --> S["Status store (NEW)"]
  S --> W["Quest window header and tabs (NEW)"]
  G["Settings store questing-config-v1 (NEW)"] --> D
  H["Emergency stopper questing (NEW)"] --> D
  P["Typed pq start, stop, status, stats, route: core commands via the alias fallback (NEW, plugin removed)"] --> B
```

### W2 — The gem stop after a quest      changed by: Phases 6, 7
Before  (`questbot.plugin.ts:1814` `completeQuestAndRest`, `:1818-1832`)
```mermaid
flowchart TD
  A["Hand-in line seen"] --> B{"gem_merchant path set and gold at least gemGoldThreshold 600"}
  B -->|"no"| R["recall, rest walk"]
  B -->|"yes"| C["Walk the path, which ends in one buy blue"]
  C --> D["put blue into the pouch"]
  D --> R
```
After
```mermaid
flowchart TD
  A["Hand-in line seen"] --> B{"gold at least threshold 550 (NEW setting)"}
  B -->|"no"| R["recall, rest walk"]
  B -->|"yes"| S{"gem store known for this home: a learned room or a path (CHANGED, every home)"}
  S -->|"none"| N["One line: no gem store set for this home"]
  N --> R
  S -->|"yes"| W["Walk there by the route bridge, else by the path"]
  W --> K["Count n = floor(gold / price) capped by max per visit (NEW)"]
  K --> L["buy blue, wait for the game's answer, repeat n times (NEW)"]
  L --> D["put blue into the pouch"]
  D --> R
```

### W3 — Finding the item of a Normal quest      changed by: Phases 9, 10
Before  (`questbot.plugin.ts:1782` `navigateToArea`, `:1349` `sendAllCombSteps`)
```mermaid
flowchart TD
  A["Place lines read: area and room"] --> B["Walk start_to_area as one burst"]
  B --> C["Send the room's comb steps as one burst with get all.item at every stop"]
  C --> D["Pickup line seen or the comb ends"]
```
After
```mermaid
flowchart TD
  A["Place lines read: area and room"] --> G["Route guide sets the destination (existing)"]
  G --> B{"Position sure and the area on the map"}
  B -->|"no"| F["Old path arrays, one step at a time (CHANGED)"]
  B -->|"yes"| W["Walk to the nearest candidate room by the bridge (NEW)"]
  W --> R["Arrived: wait for the room text and the data (NEW)"]
  F --> R
  R --> Q{"Glowing line for the item in the room (NEW)"}
  Q -->|"yes"| P["get all.item, once"]
  Q -->|"no"| M["Mark the room seen empty, narrow to the rest, next nearest (NEW)"]
  M --> W
  P --> H["Pickup line: return to the task master"]
  M -->|"no room left"| T["Retry with a new quest (existing, capped at three)"]
```

### W4 — Which settings and which home a character gets      changed by: Phases 3, 4, 5, 6
Before  (`questbot.plugin.ts:2060` defaults, `homeLocation` default `wargar`, `getPaths` `:1339`; settings are one global record in `shatteredArchive.plugins.installed`)
```mermaid
flowchart TD
  A["Plugin enabled"] --> B["Config = defaults plus the one saved record, global to the browser"]
  B --> C["homeLocation = wargar unless the player changed it"]
  C --> D["Paths for that home (route overrides applied)"]
  E["A different character logs in on the same browser"] --> B
```
After
```mermaid
flowchart TD
  L["login_data: name, kingdom, clan (NEW read)"] --> K["Character key = connection and name"]
  K --> S["Settings = defaults, then user defaults, then this character's overrides (NEW)"]
  L --> H1{"Home chosen for this character"}
  H1 -->|"yes"| HOME["Home and its source shown"]
  H1 -->|"no"| H2{"Clan or kingdom known and in the affiliation table"}
  H2 -->|"yes"| HOME
  H2 -->|"no"| H3{"Renegade or loner: a recall room learned and its area has a kingdom"}
  H3 -->|"yes"| G["Home from the recall room, marked a guess (NEW)"]
  G --> HOME
  H3 -->|"no"| H4{"User default home set"}
  H4 -->|"yes"| HOME
  H4 -->|"no"| N["No home: Start refused with one line (NEW)"]
  Q["Quit to menu, a drop or another character"] --> R["Forget the affiliation and the running copy (NEW)"]
  HOME --> P["Paths and gem store for that home"]
```

## Standards applied

- **TypeScript/TSX** (`docs/standards/typescript.md`): lint and prettier as run by `pnpm lint` and `pnpm --filter game-client run format` (review `git diff`, only changed files); new modules are camelCase under `features/questing/`, tests beside them; no new `any`, config narrowed from `unknown`; storage reads and writes fail safe with one fixed `console.warn` that holds no values; a hook that subscribes returns the unsubscribe, timers end on stop, disconnect and unmount of what the component owns (the engine lives for the app's life, not the window's: closing the window stops nothing); tests assert concrete behaviour and cover every added branch.
- **SCSS** (`docs/standards/scss.md`): one module `styles/QuestWindow.module.scss`, palette variables copied from `AutoLevelingWizard.module.scss`, `color-scheme: dark`, a theme-following colour is `var(--sa-ui-<token>, <the original literal>)` and a stylesheet never names a theme; `scripts/verify-scss-tokens.mjs` runs over it.

## Edit map

Lines as of 522b0ef2; the anchor is the identifier at that line.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/game-client/src/features/questing/questHomes.ts` | new | `HOME_PATHS`, `HomeKey`, `CharacterPaths` | The five homes' paths, labels and the shared path constants, moved out of the plugin unchanged | 1 |
| `apps/game-client/src/features/questing/questAreas.ts` | new | `QuestArea`, `parseCustomAreas` | The quest areas data and the custom-area parser, moved | 1 |
| `apps/game-client/src/features/questing/questText.ts` | new | `buildStatsLines`, `ITEM_KEYWORDS`, `fmt*` | The text helpers and item keywords, moved | 1 |
| `questbot.plugin.ts` | 179-243, 244, 697, 1068, 61-178 | `type HomeKey`, `HOME_PATHS`, `type QuestArea`, `parseCustomAreas`, `buildStatsLines` | Imports from the new modules instead of defining them | 1 |
| `apps/game-client/src/features/questing/questEngine.ts` | new | `createQuestEngine(host)` | The state machine from `createQuestBotPlugin` (`:1128-:2390`) behind a `QuestHost` (send, write to terminal, read and write settings, log) with `handleLine`, `onCharData`, `onClose`, `start`, `stop`, `emergencyStop`, `runAlias` | 2 |
| `questbot.plugin.ts` | 1128-2395 | `createQuestBotPlugin` | An adapter that builds the engine over `PluginRuntimeApi` and forwards `onEvent`, `onAlias`, `onEmergencyStop`; the 8 existing plugin test files stay as they are and must stay green | 2 |
| `apps/game-client/src/features/questing/questConfig.ts` | new | `QuestConfig`, `loadQuestConfig`, `saveQuestConfig` | Defaults, the user layer and the per-character layer (overrides only), `resolveConfig`, strict equality, migration of the plugin's saved config into the user layer | 3 |
| `apps/game-client/src/features/character/characterStore.ts` | 14, 88, 101 | `CharacterState`, `getCharacterState`, `currentCharacterKey` | Read-only: the character key the layers are stored under and the in-game flag | 3 |
| `apps/game-client/src/features/questing/questHome.ts` | new | `resolveHome` | The home order of P6 and its source label; the affiliation-to-home table (data, with tests); the recall-room guess through the recall tracker and the map's area facts | 4 |
| `apps/game-client/src/features/questing/affiliation.ts` | new | `readAffiliation`, `aliasesOf` | Reads `kingdom` and `clan` from the `game:character-login` payload, forgets them at the quit line, a drop and a new login (E47); the alias table lifted out of `auto-group-logic.ts:103` so both use one | 4 |
| `apps/game-client/src/features/plugins/core-plugins/auto-group-logic.ts` | 103 | `parseAffiliationList` | The alias handling moved to the shared module; behaviour and tests unchanged | 4 |
| `apps/game-client/src/features/questing/questStatus.ts` | new | `createQuestStatusStore` | The status snapshot (state, quest, item, area, session counters, gold/QP as last seen with their age) and subscribe | 3 |
| `apps/game-client/src/features/questing/questController.ts` | new | `sharedQuestController` | The one start/stop/pause entry used by the window, the `pq` forwarder and the event bus; asks `mayStartAutomation()` and the in-game gate | 3 |
| `apps/game-client/src/hooks/useQuesting.ts` | new | `useQuesting` | Builds and binds the engine for a connection (ListenEvent keys `QuestEngine::*`), registers `onEmergencyStop('questing', ...)`, ends on close | 3 |
| `apps/game-client/src/pages/MainContainer.tsx` | 331 | `const auto = useAutoLeveling` | Add `useQuesting(connectionId, gameConn.isConnected)` beside it | 3 |
| `apps/game-client/src/features/questing/questCommands.ts` | new | `tryQuestCommand` | The typed `pq start|stop|status|stats|route|debug|areas` lines, moved from `onAlias` (`questbot.plugin.ts:2275-2390`) and `handleRouteCommand` (`:1241`); calls the controller | 3 |
| `apps/game-client/src/features/userScripts/runtimeSingleton.ts` | 104 | `aliasFallback: (input) => pluginHost.tryExecuteAlias(input)` | Also try `tryQuestCommand(input)` after the plugin host | 3 |
| `questbot.plugin.ts` and its 8 test files | whole file | `createQuestBotPlugin` | Deleted in Phase 3; the tests move to `features/questing/` and drive the engine and the command module | 3 |
| `apps/game-client/src/features/plugins/registry.ts` | 20, 121-123 | `createQuestBotPlugin`, `id: 'questbot'` | The import and the registry entry removed | 3 |
| `apps/game-client/src/features/plugins/core-plugins/senderClasses.test.ts` | 21 | `questbot: ['job']` | The entry removed with the plugin; the engine's sender class is asserted in a new test | 3 |
| `apps/game-client/src/features/plugins/normalizePluginModule.ts` | 47 | comment naming questbot's `pq start` | The comment's example updated | 3 |
| `apps/game-client/src/components/PluginRoutesField.tsx` and its test | n/a | the shared route-override editor of the plugin form | Used by the Routes tab, or its logic reused (checked in Phase 6) | 6 |
| `apps/game-client/src/features/emergencyStop/emergencyStop.ts` | 24, 92 | `onEmergencyStop`, `mayStartAutomation` | Read-only: used by the hook and the controller | 3 |
| `apps/game-client/src/components/MainMenuBar.tsx` | 21, 48, 247-256 | `onOpenAutoLeveling`, `Autopilot…` | New prop `onOpenQuest` and a "Quest…" item after Autopilot | 5 |
| `apps/game-client/src/pages/MainContainer.tsx` | 240, 253, 401, 486-507 | `isAutoLevelingModalOpen`, `handleOpenAutoLeveling`, `<AutoLevelingWizard` | Open state, handler, menu prop and the `QuestWindow` element | 5 |
| `apps/game-client/src/components/QuestWindow.tsx`, `components/quest/*.tsx` | new | `QuestWindow`, tabs | The window: header (state, quest, Start/Stop/Pause (amended: see A4, no Pause)) and tabs Run, Quest types, Routes and homes, Shopping, Safety and gates, Stats | 5, 6 |
| `apps/game-client/src/styles/QuestWindow.module.scss` | new | palette block | Styles for the window, scrollbars, controls, placeholders and states (TH rows) | 5 |
| `apps/game-client/src/features/questing/gemStop.ts` | new | `planGemStop`, `gemBuyCount` | The count, the cap and the one-at-a-time buy; the store lookup | 7 |
| `apps/game-client/src/features/questing/gemStores.ts` | new | `createGemStoreList` | Learned gem store rooms per home (room ids only), validated on read | 7 |
| `questbot.plugin.ts` (moved to the engine in Phase 2) | 1814-1832, 2061, 2106 | `completeQuestAndRest`, `gemGoldThreshold` | Gem stop rewritten as W2; the 600 default becomes 550; `gemBluePrice`, `gemMaxPerVisit` added | 7 |
| `apps/game-client/src/features/questing/pathCheck.ts` | new | `checkPath` | Follows a path array over the loaded map graph from a start room and reports the rooms, the first break and the end; reuses `followDirections` | 8 |
| `apps/game-client/src/features/worldmap/route/questMaster.ts` | 80 | `createRecallTracker` | Read-only: the recall room is the check's start | 8 |
| `apps/game-client/src/features/questing/questHomes.ts` | Shadow arrays | `shadowQuestMasterFromRecall` and its siblings | Corrections the check and the owner's confirmation show | 8 |
| `apps/game-client/src/features/questing/glow.ts` | new | `isGlowingItemLine`, `createRoomItemWatch` | Reads `(Glowing) <item> is here.` with colour codes; decides after the room data and the text have both arrived | 9 |
| `apps/game-client/src/features/questWalk.ts` | 24-40, 50 | `QuestWalk`, `createQuestWalk` | Read-only for Phase 9; Phase 10 may add nothing (it already has `narrow`, `here`, `destination`) | 9, 10 |
| `features/questing/questEngine.ts` | Normal flow | `navigateToArea`, `sendAllCombSteps` (moved) | Stepwise walk and comb, the glow trigger, the map route with the path arrays as fallback | 9, 10 |
| `docs/game/questbot.md`, new `docs/game/quest-tool.md`, `docs/game/emergency-stop.md` (the "Who does what" row for questbot), `docs/game-client.md`, `docs/shattered-maps/route-guide.md` (W8), `docs/shattered-maps/surfaces.md` | n/a | n/a | The developer docs: the tool, the engine, the stored keys, the menu | 5, 11 |
| `components/ScriptingHelpModal.tsx` | 1051, 1832 | `plugin-questbot` | The end-user text: the Quest window and what `pq` still does | 11 |
| `apps/game-client/src/features/character/characterProfile.ts` | new | `createCharacterProfile`, `resolveClass` | The per-character class, race and level, kept across sessions and logins, and the class used when only the character is known (P7) | 4A |
| `apps/game-client/src/features/autoLeveling/autoleveling-user-data.ts` | 169-175, 639-650 | `AutoLevelPrefs`, `getPrefs`, `setPrefs` | `playerClass` and `playerAlignment` read through a character overlay over the existing global record | 4B |
| `apps/game-client/src/components/AutoLevelingWizard.tsx` | 369, 428, 710 | `prefs.playerClass`, `playerClass: cls` | The class preselected from `resolveClass` with its source shown; an edit writes the character layer or, by the switch, the user layer | 4B |
| `apps/game-client/src/features/autoLeveling/autoleveling-class-defaults.ts` | 1-30 | the seeded buffs and fight rows | Not changed: one named seam (`defaultsFor(race, className)`) the follow-up table plugs into | 4B |
| `apps/game-client/src/features/questing/.ai-context`, `components/.annotated`, `hooks/.annotated`, `pages/.annotated`, `features/plugins/core-plugins/.annotated`, `features/emergencyStop/.annotated` | n/a | n/a | Index entries for every touched folder (check-doc-impact lists them) | each phase |
| `docs/standards/edge-cases/README.md`, `persisted-settings-and-defaults.md`, `world-map-identity.md` | n/a | SETTINGS-10, MAPID-21 | Already written 2026-12-23 (owner-approved); the index rows need no change; a further classifier is added only if the owner confirms one at sign-off | 11 |
| `.ai-plans/active/2026-12-17_quest-tool-new-quest-types-and-difficulties-with-the-router/item.md` | state line | `state: active` | Not edited by this plan (its status text is the owner's to accept) | n/a |

Documentation present: `docs/game/questbot.md` (developer, current, names the plugin), `docs/game/autopilot.md` (the pattern), the Quest Bot section of `ScriptingHelpModal.tsx` (end-user). Missing: a developer doc for the tool itself (`docs/game/quest-tool.md`, created in Phase 5 and finished in Phase 11). Stale after this work: `questbot.md` (describes the plugin as the engine), the "questbot" row in `emergency-stop.md`.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | RUNLOOP-14 | A setting, the window opening, or a detected line starts the engine | Nothing is sent until Start or a typed `pq start`; the line reading only sets up state; the engine's start asks `mayStartAutomation()` | Phase 3 test: feed step, hint, pickup lines with the engine idle, assert nothing sent; Phase 5 test: opening the window sends nothing |
| E2 | RUNLOOP-06 | A new sender of game commands (the engine) | Declared in a sender-class test; `onEmergencyStop('questing')` ends the job and holds | Phase 3 `questEngine.emergencyStop.test.ts`, `senderClasses` update |
| E3 | RUNLOOP-07 | Stop mid step, then the awaited reply, a restart line ("You can now quest again."), a pickup line and every timer arrive | Nothing is sent after stop | Phase 2 and 3 tests per timer: combat resume 30 s, the nav retry, the elite step timer, the buy-reply wait |
| E4 | RUNLOOP-05 | Connection drops with timers pending | Timers cleared with one line; no send into the name prompt after reconnect | Phase 3 fake-timer test of close then reconnect |
| E5 | RUNLOOP-02 | The 30 second combat resume and any wait over a few seconds | Sliced or cancellable; Stop ends within a second; Pause freezes it | Phase 3 test |
| E6 | RUNLOOP-03 | `buy blue` repeated n times, `pq request` retries | One in flight; a refusal ("not enough gold", shop gone) is not retried; capped; one give-up line | Phase 7 test with a refusal on the third buy |
| E7 | RUNLOOP-08 | Window buttons and the event bus reach `start/stop` | Typed-only handling stays at the typed-input entry; the controller has no typed-input special-casing | Phase 3 test: the emergency binding text passed through the controller and the `pq` forwarder does not run the stop |
| E8 | RUNLOOP-11 | The glowing line and the room data/text arrive as separate messages | Decide only after both can have arrived; reversed order gives the same decision | Phase 9 test with both orders |
| E9 | RUNLOOP-12 | `questDifficulty` and the new settings are values in a closed list | Every place naming the value validates, words status, and survives save and load: validator, engine start, status text, window select, `pq status`, the Start gate | Phase 6 test per place and a grep list recorded in test-results.md |
| E10 | RUNLOOP-13 | A fight the engine did not start (a mob attacks on the way) | Existing combat stop and 30 s resume carry over unchanged; the 12 old combat tests stay green | Phase 2 (existing `emergencyStop`, `drop` tests) and a new engine combat test |
| E11 | RUNLOOP-15 | The next destination (task master, next candidate room) set while arrival listeners are still told | Set after every listener has seen the arrival; no walk starts without Start | Phase 10 test |
| E12 | RUNLOOP-01, 04, 09, 10 | Outer timers shorter than inner ones; app in background (mobile); recast of an active effect; unknown "any of" conditions | Not applicable: the engine adds no outer movement backstop of its own beyond the plugin's, there is no mobile work here, and it casts no recurring effect | not applicable |
| E13 | SETTINGS-01, 02 | Quest settings saved from a defaults-merged object | Only values that differ from the defaults are stored; equality is strict and structural (the old threshold 600 stored by an old save is migrated as an override only if it differs from the new default 550, and "600" the string is not 600 the number) | Phase 3 tests |
| E14 | SETTINGS-03 | Window edit while the engine runs | The running copy is replaced by `{...defaults, ...stored}`, not patched | Phase 6 test: change, reset to defaults, assert the engine reads the defaults |
| E15 | SETTINGS-04 | Settings reach storage by the window, the migration from the plugin, `pq route set`, a route override import | One normalising function; a test per route writing an old shape | Phase 3 and 5 tests |
| E16 | SETTINGS-05 | Migration from the plugin's saved config | One-shot (a marker), non-destructive (the plugin's record is left as it was), safe on throwing storage; second run writes nothing | Phase 3 tests |
| E17 | SETTINGS-06 | Route overrides and custom areas: "never set" against "deliberately emptied" (`none`) | An empty stored list stays empty; only "no record" takes the default | Phase 3 and 5 tests (the existing `pq route set ... none` cases are kept) |
| E18 | SETTINGS-07, 08, 09 | Editors for custom areas and path steps | Rows rebuilt by spread; the editor keeps the player's order; rows keyed by stable id | Phase 6 component tests with a live row typed in more than one character |
| E19 | CMDTPL-01, 02 | Commands the engine builds from the player's text: the gem pouch and egg container names, `refreshCommand`, `startAlias`, custom area steps | The pouch name is sent byte for byte through one raw path; no `{...}` or `<...>` reaches the game; a name with a line break or `;` is refused with one notice | Phase 7 test (pouch with spaces, quotes, `;`, line break) |
| E20 | CONNLIFE-02 | Gold, QP, movement, fighting flag learned in a session | Reset at the session's end; the status shows "as of" age, never a certain value (GAMETEXT-01) | Phase 3 test: close, reconnect, nothing carried over |
| E21 | CONNLIFE-03 | Settings are per character and the window is open across a switch of connection or character | A listener reads the config of the session it belongs to, resolved for that session's character key | Phase 3 test: change connection between drop and reconnect |
| E22 | CONNLIFE-04 | Start at the main menu or with no character | Refused with a visible reason; the gate reads the in-game flag, not "connected" | Phase 3 and 4 tests (button disabled with a reason) |
| E23 | CONNLIFE-01 | A replaced socket's late events | Not applicable: the engine does not own a socket; it reads the app's events | not applicable |
| E24 | EVENTBUS-01, 02 | New subscriptions to `shatteredarchive:raw-data`, `game:char-data`, `game:remote-server:close` that other code also listens to | Unique keys `QuestEngine::<purpose>`; a test registers a default-key listener before and after and proves both receive; the engine is the one owner of the state (the plugin is gone, so no second feeder) | Phase 3 tests |
| E25 | GAMETEXT-01, 02 | QP and gold from `worth` and from `game:char-data` | Shown "as of" with age; a partial or refused listing never overwrites a good value | Phase 3 test |
| E26 | ANSI-01, 02 | The glowing line and the hint arrive wrapped in colour codes or split | Matching works on the stripped text; the original is kept for the hint; a BEL is not stripped from sequences | Phase 9 tests with the colour forms |
| E27 | MAPID-06 | The path check and the bridge follow a link the map marks unknown or in conflict | The check shows it as unconfirmed and does not call the path good | Phase 8 test |
| E28 | MAPID-12, 13 | Arrival after `enter mirror`, `open west`, `u` | The check treats a typed exit as a step the graph must hold; the first room placed after the action is not taken as the room it led to | Phase 8 tests (typed exit present, missing, ambiguous) |
| E29 | MAPID-18, 20 | The engine chooses the goal (a quest room, a gem store) | The route's own settings (areas to avoid) are honoured; a way behind a membership is reported by the walker, never retried blind | Phase 10 test with an avoid setting |
| E30 | MAPID-02, 03, 07, 15, 16, 19 | Locator certainty, tuned rules, shortcuts, rule destinations, generated map review, shortlist | Not applicable: no locator rule, destination type or map file changes in this plan | not applicable |
| E31 | TH-01 to 05, 08, 09, 10 | A new themed window with forms and states | Scrollbars, native controls, hover/focus/disabled states, placeholders and selection use the theme; live theme switch reaches it; text on a themed fill is themed | Phase 5 and 5 UI checks and a computed-style test at two themes |
| E32 | TH-06, 07, 11, 12 | New token names, replaced literals, fixed islands, theme editing | Not applicable: the stylesheet is new, uses `--sa-ui-*` with fallbacks, has no island, edits no theme | not applicable |
| E33 | OVERLAY-01, 04 | A tab with a tall form inside a window with hidden overflow, fields beside the main input | Every tab scrolls to its end at a small window; after a field is used the terminal gets the keyboard back as Autopilot's does | Phase 5 UI check at a small size, Phase 6 test of focus |
| E34 | OVERLAY-02, 03 | A portaled popup; something that appears on its own | Not applicable: no portal; the window opens only from the menu | not applicable |
| E35 | RTEST-01, 02 | Tests of open/selected state through CSS-module class names, shared stubs | Active tab asserted by `aria-selected`; the menu test uses the shared `mockConn` handle | Phase 5 tests |
| E36 | PRIVNAME-01, 02 | Fixtures and test titles built from game text | Invented names only; no character name in a test, doc or screenshot | Phase 11 privacy grep |
| E37 | PORT-04 | Logic copied to the mobile repo | Deferred: the mobile copy is out of scope; its drift is recorded | Phase 11 deferred box |
| E38 | (plan) | Old plugin saved settings present, plugin disabled | The migration reads them whether or not the plugin is enabled; with no record the defaults apply | Phase 3 test |
| E39 | (plan) | Two starts at once (window click and `pq start`) | The second is refused with "already running"; one engine only | Phase 3 test |
| E40 | (plan) | Gold is 0, unknown, or below the price, or `gemMaxPerVisit` is 0 | No stop and one line (or a silent skip when unknown); never a negative count | Phase 7 table test |
| E41 | (plan) | A path array contains a step the check cannot read (`stand`, `c fly`, `enter mirror`) | Listed as "not a move" and skipped, or checked as a typed exit; never an exception | Phase 8 test |
| E42 | (plan) | No item seen in any candidate room | Retry with a new quest through the existing capped path (three failures stop) | Phase 9 and 9 tests |
| E43 | (plan) | The bridge is missing, the position is not sure or the area is not on the map | The path arrays are walked step by step and one line says why | Phase 10 test |
| E53 | RUNLOOP-07, 14 (A1) | The cooldown wait: the engine is waiting for "You can now quest again." (or a time from `pq info`) and the player stops it, or it was never started | The line sends nothing when the engine is stopped or was never started; a stop ends the wait and clears its timers; with `autoRestart` off the line only says so | Phase 3 tests: the line with the engine idle, stopped mid-wait and with autoRestart off |
| E54 | (A1) | `pq info` answers with a line the engine cannot read (the cooldown wording is not in the code), is refused, or does not answer | The engine does not guess a time: it shows "next quest: unknown", waits for "You can now quest again." and records the unread line's shape (no names) in the debug output; Start does not request a quest while it cannot tell whether one is active | Phase 3 tests with an unreadable answer, an empty answer and a late answer |
| E55 | (A1) | "You can now quest again." arrives while a quest is active, mid-walk, or while the engine is turning in | Ignored: it requests nothing (the old plugin ignored it outside `running` but not mid-quest) | Phase 3 test per state |
| E44 | RUNLOOP-08, 14 | The typed `pq` commands now reach the engine through `aliasFallback`, which scripts, aliases and doAfter timers also use | `pq start` from a script while the emergency hold is on is refused (`mayStartAutomation()`), a typed one runs; a `pq` word that is the game's own is never consumed | Phase 3 `questCommands.test.ts` |
| E45 | SETTINGS-05 | The retired plugin's saved record stays in `shatteredArchive.plugins.installed` | It is read once by the migration and never rewritten or deleted by it; an unknown id in the list does not break the Plugins menu or the pruning (`plugin-config.md`: "stored exactly as given") | Phase 3 tests: a list holding a `questbot` record loads, prunes other records, and keeps this one as it was |

Character-aware rows (decided 2026-12-23; the layer and home cases became the classifiers SETTINGS-10 and MAPID-21, which the owner approved):

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E46 | CONNLIFE-04, PORT-03 | A different character logs in on the same connection (quit to the menu, then another login), or the same one after a drop | The engine stops and says so; the running settings and the home are resolved again for the new character key at its next Start; nothing of the old character (affiliation, gold, QP, the home, a learned gem store) is read for the new one | Phase 3 and 4 tests: login as A, start, quit line, login as B, assert the home and the settings are B's and the run ended |
| E47 | PORT-03 | The kingdom and clan come from a once-per-login event (`login_data`) | Cleared on the quit line, on a drop and when another login arrives; never kept past the session (GAMETEXT-02: a login with no `kingdom` field is "unknown", not "none") | Phase 4 tests |
| E48 | MAPID-21 | The affiliation text differs from the table (case, "NT" and "New Thalos", a kingdom or clan that is not one of the five homes) | Matched case-insensitively with the alias table; a name not in the table gives "unknown" and falls to the next step of P6, never to a wrong home | Phase 4 table test over the names and aliases, with invented names for the not-in-table case (E36) |
| E49 | MAPID-21 | A renegade or loner: `is_clan` and `is_kingdom` both false | The recall-room guess is used only when the recall room is sure (MAPID-02) and its area has a kingdom the table knows; shown as "a guess"; a guess never overrides a choice or a known affiliation | Phase 4 tests: sure and unsure recall room, an area with no kingdom |
| E50 | MAPID-21 | The character is in a clan whose home differs from where they recall | The affiliation wins over the recall room; the window notes the difference once | Phase 4 test |
| E51 | SETTINGS-10 | A field is set at the character layer and then cleared, or set equal to the user default | Clearing removes the stored value and the field reads the user layer again; a value equal to the layer below is not stored | Phase 3 tests |
| E52 | SETTINGS-10 | The user default changes after a character override was stored | A field the character never set follows the new user default at once (the running copy is replaced, SETTINGS-03); a field the character set keeps its value | Phase 3 and 6 tests |
| E56 | GAMETEXT-01, 02 | The class or race text read from `score` is not one the game has (a title, a colour code, a half-printed line) | Stored only when it equals a class or race of the served catalog, case-insensitively; anything else is ignored and the last known value stays | Phase 4A `characterProfile.test.ts`: a known class, a title, an empty string, a catalog not loaded yet |
| E57 | CONNLIFE-04, PORT-03 | A second character logs in on the connection (the identity plugin clears race and class at each new name) | The profile is keyed by the character; the new character never inherits the previous one's class, race or level, and the last known of the old one is kept for its own next login | Phase 4A test: A with a class, login as B, then A again |
| E58 | SETTINGS-05, GAMETEXT-02 | Only the name and level are known (the identity plugin is off, or `score` has not been typed) | The last known class is used; with none, the default class (warrior) is used and labelled "default", never as seen; nothing is sent to learn it | Phase 4A `resolveClass` table test; the profile sends no command (RUNLOOP-06 stays unaffected) |
| E59 | SETTINGS-10, SETTINGS-05 | Autopilot's saved global class and alignment exist from before | The saved value becomes the user default and is never deleted or rewritten by the move; a character with no overlay reads it; one with an overlay reads its own | Phase 4B storage tests: a legacy record read, an overlay written, the legacy one unchanged |
| E60 | GAMETEXT-01 | A character's class changes (a reclass) or a different class is seen than the last known | The newly seen class replaces the last known one; the Autopilot overlay keeps the class the player chose until they change it, and the wizard says the seen class differs | Phase 4A and 4B tests |
| E61 | GAMETEXT-01 | Since 2026-12-24 the game prints the question hint as two yellow spans, "PQ QUESTION x or PQ ASK x" (38 of 40 question hints on 12-24 and 12-25) | The question form is sent once; the ask is never sent and never taken as the hint; the old single-span form still works | Phase 4C: `questLine.test.ts`, `questEngine.elite.test.ts` (done) |
| E62 | - | A quest is cleared and the next one requested | The request follows after `requestDelaySeconds` (default 1, 0 allowed, was a fixed 45 s), unless the clear ledger says the game will refuse it | Phase 4C: engine test with fake timers |
| E63 | GAMETEXT-01 | The game's clear backoff: three clears free in a rolling 60 minutes, the 4th waits 1 minute, the 5th 2, the 6th and later 5; a turn-in removes the most recent clear | The engine keeps its own ledger of clear times, predicts the wait and shows when the next request may be sent; the game's answer ("Quest cleared. You may request a quest now." or "Next quest in # min # sec.") wins over the prediction | Phase 4C: ledger table test, a refusal that overrides the prediction |
| E64 | CONNLIFE-04 | The page reloads, the connection drops or the character logs out with clears in the ledger | The ledger is kept per character and restored; `pq info`, `pq time` and "You can now quest again." only re-sync it, they are never the primary clock; with nothing known the bot asks `pq info` before it assumes a free clear | Phase 4C: restore test, resync test |
| E65 | - | The request offers a destination the player avoids (the trophy room of Ivory Waste is 27 of 130 Elite steps in the week) | The area is read from "Question the <npc> at <room> in <area>." and the quest is cleared at once, before any walking; a reroll uses a free clear only, and when none is left the bot takes the quest unless "wait out the backoff" is on | Phase 4C: avoid list test, no-free-clear test |
| E66 | - | A shortcut gate fails ("You lost your concentration."), does not land (no arrival in time) or lands in a room the path does not start from (it lands in six different rooms of the slums) | The bot walks from the recall room instead and says why in one line; after a landing it routes by the map from the room it is in, never by a fixed array that assumes one room | Phase 4C: failed, silent and every-landing tests |
| E67 | - | A travel buff (fly, pass door, invisibility) is missing, the cast fails, or the mana is short | Each is cast before the walk while its setting is on, retried a set number of times, then the run goes on with one line naming what is missing; never silent | Phase 4C: buff table test |
| E68 | - | The commands after the pickup (`open cab`, `get all cab`, `recall`) must reach the game in one burst so aggressive mobs do not act between them; the game does not split `;` itself (it answered `rescue x;ar` as one argument) | The engine sends each command of the rule separately in the same synchronous tick (the way the owner's alias reached the game, same millisecond), so no stop, timer or reply can come between them; the user's split character is not relied on | Phase 4C: one-tick batch test, a stop sends none after the batch starts |
| E69 | SETTINGS-10 | The cabinet rule belongs to the owner's local testing only | The mechanism (a rule per area and room: walk there, commands to send) is public; no rule is built in; the cabinet rule lives in the owner's own user defaults, so it is local by where it is stored, not by a build flag | Phase 4C: no rule by default, a stored rule runs |
| E70 | MAPID-02 | The array for Shadow's way from the recall room to the quest master (33 moves, the King's Way loop) and for the gem merchant (`e s s s s s w n`) differ from the walks in the week's logs (18 moves by the east gate, 26 of 26 turn-ins; `se s s s s w n`, 6 of 6) | Both arrays are replaced by the logged walks, pinned by tests built from the log sequences; Phase 8's map check proves them link by link | Phase 4C test, Phase 8 check |
| E71 | - | The cabinet's flatware is carried after the turn-in; unsold, the mobs of the kitchen are aggressive on the next visit. The week's logs: `sell flat` 10 times, each at the gem merchant after `pq complete` and `worth`, before `worth`, `buy blue`, `put blue gem` (150 gold a set) | A rule may name `sellAtMerchant` commands (the cabinet rule: `sell flat`); after the turn-in the bot goes to the home's gem merchant even when the gold is under the threshold, sends the sale first, reads `worth`, then buys blues from the gold it has then; a sale that fails ("You don't have that.") or a home with no merchant known says so in one line and the run goes on | Phase 4C: a sale below the threshold, the order sale then worth then buy, a failed sale, no merchant |

Classifiers not applicable (one line each): RUNLOOP-01, 04, 09, 10 (see E12); CONNLIFE-01 (E23); MAPID-02, 03, 07, 15, 16, 19 (E30); TH-06, 07, 11, 12 (E32); OVERLAY-02, 03 (E34); SETTINGS rows all covered; CMDTPL-03 (the engine hides no game reply, it only reads them); POPOUT, LOCAL, LIVESTRM, WSPKG are not in the picked files.

New classifiers: SETTINGS-10 and MAPID-21, written 2026-12-23 after the owner confirmed them (origin: this item). If the owner's sign-off testing finds another reusable case it is drafted then, and written only after the owner confirms. The row of `docs/standards/edge-cases/README.md` for the two files needs no change (their `applies-when` already covers layered settings and map identity).

## Verification toolbox

- Typecheck: `pnpm typecheck`. Lint: `pnpm exec eslint --max-warnings=0 <changed files>`; the whole repo gate is `pnpm lint`.
- Tests: `pnpm --filter game-client test -- <path pattern>` (the package script runs jest `--runInBand`); after an interrupted run check for leftover `jest-worker` processes. Filter output: `2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"`.
- Coverage of new code: the same command with `--coverage --collectCoverageFrom='<new files>'`.
- Build: `pnpm --filter game-client build`. SCSS tokens: `node scripts/verify-scss-tokens.mjs`.
- Doc impact: `node scripts/check-doc-impact.mjs <item folder>`.
- UI: Playwright through `C:/Projects/Shattered-AI/tools/browser-test` against `https://game-client.shatteredarchive.dev/` on the stack the owner already runs (nothing started or stopped), as `playwright/quest-master.mjs` of the 2026-12-17 item does, with a scripted stand-in for the game: `node <item>/playwright/quest-window.mjs [--showcase]`. Progress shots `screenshots/incremental/phase-NN_<name>.png`, final shots `saveShowcase`.
- API: the map is read through the existing client (`worldmap/api.ts`); the path check is exercised against the local maps API by the Phase 8 UI run, with no write.
- The real run (Phase 11) is the owner's: a character, a quest and the game are needed, and the owner's go.

## Phases

### [x] Phase 1 — Move the quest data and helpers out of the plugin
Goal:        the homes, paths, areas, item keywords and text helpers live in `features/questing/` and the plugin imports them; behaviour is identical
Depends on:  nothing
Workflow:    none

Work
- [x] 1.1 `features/questing/questHomes.ts` (new): `HomeKey`, `CharacterPaths`, `HOME_LABELS`, `HOME_PATHS` and the shared arrays from `questbot.plugin.ts:179-243` and `:244-696`, moved byte for byte
- [x] 1.2 `features/questing/questAreas.ts` (new): `QuestArea` and the area data (`:697-1060`), `parseCustomAreas` (`:1068`)
- [x] 1.3 `features/questing/questText.ts` (new): `ITEM_KEYWORDS`, `lastWord`, `stripAnsi`, `quoteArg`, `fmt*`, `buildStatsLines` (`:61-178` and the keyword table near `:165`)
- [x] 1.4 `questbot.plugin.ts`: import them; delete the originals
- [x] 1.5 Tests: `questHomes.test.ts` (every home has every key of `CharacterPaths`; every step is a direction, `open <dir>` or a known command; `gem_merchant` is non-empty only for `shadow`, a record of today's state); `questAreas.test.ts` (parser cases moved from the plugin tests); the 8 existing plugin test files unchanged and green
- [x] 1.6 Docs and indexes: new `features/questing/.ai-context`; `core-plugins/.annotated` (the moved symbols)

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all game-client tests · coverage of the new files · doc-impact 0 unresolved

State on exit: no behaviour change; the plugin is shorter.

### [x] Phase 2 — Extract the engine behind a host interface
Goal:        the state machine runs as `createQuestEngine(host)` in `features/questing/`, and the plugin is an adapter over it, with all existing tests green
Depends on:  Phase 1
Workflow:    W1 (the Before is preserved, the host is new)

Work
- [x] 2.1 `features/questing/questEngine.ts` (new): the closure of `createQuestBotPlugin` (`questbot.plugin.ts:1128-2390`) moved behind `QuestHost` (`send`, `write`, `config`, `updateConfig`, `log`, `now`, `setTimer`/`clearTimer` for tests); the entry points `onLine`, `onCharData`, `onClose`, `start`, `stop`, `emergencyStop`, `alias` — amended: see A2
- [x] 2.2 `questbot.plugin.ts`: `createQuestBotPlugin` builds a host over `PluginRuntimeApi` and forwards `onEvent`, `onAlias`, `onEmergencyStop`, `onEnable`; manifest and `configSchema` unchanged in this phase
- [x] 2.3 Tests: the 8 existing plugin test files, unchanged (they are the characterisation); new `questEngine.test.ts` driving the engine directly through a fake host for start, request, capture, navigate, hand-in, stop, combat break and resume (E3, E10)
- [x] 2.4 Docs and indexes: `features/questing/.ai-context` (the host interface and what the engine must not import: React, the plugin host); `core-plugins/.annotated`

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all game-client tests (the 8 plugin files green without edits) · coverage of `questEngine.ts` · doc-impact 0 unresolved

State on exit: same behaviour; the engine can be built without the plugin host.

### [x] Phase 3 — Bind the engine like Autopilot: settings, status, controller, hook, stopper
Goal:        the engine runs standalone from `MainContainer`, with its own settings, status store, emergency stop and event keys, the typed `pq` commands go to it through a core command module, and the questbot plugin is deleted
Depends on:  Phase 2
Workflow:    W1

Work
- [x] 3.1 `features/questing/questConfig.ts` (new): `QuestConfig`, the defaults, the two override layers (`questing-user-v1`, `questing-char-v1:<characterKey>`), `resolveConfig(characterKey)` = defaults, then user, then character; overrides-only at each layer (a value equal to the layer below it is not stored: E13), strict equality, the one normalising function (E13, E15), a way to clear one field of a layer so it falls back (E51), and the one-shot migration of the plugin's saved record `shatteredArchive.plugins.installed` (id `questbot`) into the user layer, non-destructive (E16, E17, E38)
- [x] 3.2 `features/questing/questStatus.ts` (new): the status snapshot and subscribe; gold and QP carry their age (E20, E25)
- [x] 3.3 (amended: see A4) `features/questing/questController.ts` (new): `start`, `stop`, `pause`, `resume`; asks `mayStartAutomation()` and the in-game flag; refuses a second start (E1, E22, E39)
- [x] 3.4 `hooks/useQuesting.ts` (new): builds the engine for the connection, binds `ListenEvent` with keys `QuestEngine::raw-data`, `::char-data`, `::close`, registers `onEmergencyStop('questing', ...)` and unsubscribes on cleanup (E2, E24)
- [x] 3.5 `pages/MainContainer.tsx:331`: mount `useQuesting` beside `useAutoLeveling`
- [x] 3.6 `features/questing/questCommands.ts` (new): `tryQuestCommand(input)` for the typed `pq start|stop|status|stats|route|debug|areas` lines (moved from `questbot.plugin.ts:2275-2390` and `handleRouteCommand` `:1241`), returning true when it consumed the line; any other `pq` word is not consumed and goes to the game as before. `userScripts/runtimeSingleton.ts:104`: `aliasFallback` also calls it after the plugin host (E7, E44)
- [x] 3.7 Retire the plugin: delete `questbot.plugin.ts`; remove its import and entry from `plugins/registry.ts:20,121-123`, its row from `senderClasses.test.ts:21` and the example in `normalizePluginModule.ts:47`; add a test that declares the engine's sender class (E2); the plugin's stored record is read by the migration (3.1) and left in place, untouched (E45)
- [x] 3.8 (amended: see A6) Tests: `questConfig.test.ts` (E13 to E17, E38, E45, and the layers: E51, E52, a migrated global record becoming the user layer, two characters with different overrides), `questController.test.ts` (E1, E22, E39), `questCommands.test.ts` (each consumed word, a game `pq` word not consumed, the emergency binding text passed through it runs no stop: E7; a `pq start` from a script while held is refused: E44), `useQuesting.test.tsx` (E24: default-key listeners both receive; unmount releases; E4 and E20 close and reconnect; E21 switch), `questEngine.emergencyStop.test.ts` (E2, E3, E5), and the 8 plugin test files moved to `features/questing/` as engine and command tests, asserting the same sent commands
- [x] 3.9 Docs and indexes: `docs/game/quest-tool.md` (new: engine, storage keys, events, stopper, the command module), `docs/game/emergency-stop.md` (the questbot row), `docs/game/questbot.md` (marked as the retired plugin's history, pointing to the tool doc), `hooks/.annotated`, `pages/.annotated`, `emergencyStop/.annotated`, `userScripts/.annotated`, `core-plugins/.annotated`, `plugins/.annotated`

- [x] 3.10 (amended: see A1) Start asks first: the controller sends `pq info` and the engine reads the answer before it requests anything: an unfinished quest is resumed (its step line, or the way back from the "Return to" line, as the route guide reads them), a quest on cooldown is waited out, and only with neither is `pq request find` sent. A `pq info` that cannot be read or does not answer asks nothing and says so (E54)
- [x] 3.11 (amended: see A1) The cooldown: "You can now quest again." ends the wait and starts the next quest only when the engine is running and `autoRestart` is on, and is ignored in every other state (E53, E55); `questStatus.ts` carries `nextQuestAt` (or unknown) and the engine sets it from `pq info`'s cooldown time once `questLine.ts` has a parser for it; the parser is written against the wording seen in the first real run, until then the time is unknown (E54). Tests: E53 and E55 per state; E54 with an unreadable, an empty and a late answer; a parsed cooldown time never starts a send by itself (RUNLOOP-14)
- [x] 3.12 resolved by A5, no longer deferred. Original: the wording of the cooldown line in `pq info` is not in the code or the docs; the owner's first real run (11.6) records its shape, scrubbed of names, in the debug output, and the parser is added then (a one-line amendment and a test). Waits on the owner.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-23): build · typecheck · lint · all game-client tests · coverage of the new files · doc-impact 0 unresolved · the After diagram of W1 matches

State on exit: the plugin no longer exists; the bot runs from the controller and the typed `pq` commands. There is no window yet, so a setting changes only through `pq route` and the stored keys; this is acceptable for one phase and the window is next. The Plugins menu no longer lists Quest Bot.

### [x] Phase 4 — The home comes from the character's kingdom or clan
Goal:        the engine knows which home a character quests from: their choice, else their clan or kingdom, else (renegade or loner) a guess from the recall room, and says where it came from
Depends on:  Phase 3
Workflow:    W4

Work
- [x] 4.1 (amended: see A7) `features/questing/affiliation.ts` (new): reads `kingdom`, `clan`, `is_kingdom`, `is_clan` from the `game:character-login` payload with a unique listener key `QuestEngine::login`; forgets them on the quit line (`characterStore.ts:12` `QUIT_LINE`), on `game:remote-server:close` and when another login arrives (E46, E47); `aliasesOf` lifted from `core-plugins/auto-group-logic.ts:103` so both share one table
- [x] 4.2 `features/questing/questHome.ts` (new): `resolveHome({ choice, affiliation, recallArea, userDefault })` in the order of P6, returning `{ home, source: 'choice' | 'affiliation' | 'recall-guess' | 'user-default' } | { home: null }`; the affiliation-to-home table for the five homes (data, one place) (E48, E49, E50)
- [x] 4.3 (amended: see A7) `questEngine.ts` `getPaths` (moved from `questbot.plugin.ts:1339`): paths and gem store come from the resolved home, not from a global `homeLocation`; `homeLocation` in the settings becomes `home` = `auto` or a home key, default `auto`; the old saved `homeLocation` is carried by the migration as the user default home (E38)
- [x] 4.4 `questController.ts`: Start with no home refuses with one line asking the player to choose one (E46)
- [x] 4.5 (amended: see A7) Tests: `affiliation.test.ts` (login payload with a clan, a kingdom, both false, no fields; cleared by the quit line, a drop and a second login; E46, E47), `questHome.test.ts` (table over choice, clan, kingdom, alias names, an unknown name, a sure and an unsure recall room, a recall area with no kingdom, the user default, none; E48 to E50), an engine test that two characters on one connection get their own home and settings (E46), `autoGroupLogic` tests unchanged and green
- [x] 4.6 Docs and indexes: `docs/game/quest-tool.md` (how the home is chosen), `features/questing/.ai-context`, `core-plugins/.annotated`

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-23): build · typecheck · lint · all game-client tests · coverage of the new files · doc-impact 0 unresolved · the After diagram of W4 matches (the window half arrives in Phases 5 and 6)

State on exit: the bot starts from the right home for each character without a setting; the window to see or change it is next.

### [x] Phase 4A — Know who the character is: class, race and level
Goal:        a per-character profile keeps the last known class, race and level across sessions and logins, and the class to use when only the character is known is resolved (own choice, seen, last known, else the default class) with its source; nothing is sent to learn it
Depends on:  Phase 4
Workflow:    W4

Work
- [x] 4A.1 `features/character/characterProfile.ts` (new): one record per character through `createCharacterRecords` (`character-profile-v1`): `{ level, className, raceName, seenAt }`. Fed by `game:character-login` (name, level), `shatteredarchive:identity-updated` (class, race: the identity plugin clears them at each new name, so the profile keeps what it last saw) and `shatteredarchive:score-sheet-exp` (level), each with a key of its own. Class and race are stored only when they equal a class or race of the served catalog (`autoleveling-classes.ts`) (E56); the profile sends no command (E58)
- [x] 4A.2 `resolveClass({ chosen, seen, lastKnown })` in the same file: own choice, then seen this session, then last known, then the default class (warrior), returning `{ className, source: 'chosen' | 'seen' | 'last-known' | 'default' }` (E58, E60); `describeClassSource` for the words the windows show. Race has no default: `null` when never seen
- [x] 4A.3 (amended: see A11) `hooks/useQuesting.ts`: bind the profile with the quest listeners' lifetime; `QuestStatus` carries the profile (level, class and source, race) for the window header of Phase 5
- [x] 4A.4 Tests: `characterProfile.test.ts` (login with a level, a class seen, a title or a colour code not stored E56, character A then B then A E57, the identity cleared at a new name keeps the last known, a reclass replaces the last known E60, a catalog not yet loaded stores nothing, storage that throws still holds the value in memory), `resolveClass` table (each source, the default, the default never reported as seen E58), `useQuesting.test.tsx` (the status carries the profile)
- [x] 4A.5 Docs and indexes: `docs/game/quest-tool.md` (the profile and the class order), `features/character/.annotated` or `.ai-context`, `hooks/.annotated`

Sign-off
- [x] 4A.S Exit gate verified and recorded in test-results.md (2026-12-25): build · typecheck · lint · all game-client tests · coverage of the new files · doc-impact 0 unresolved · the After diagram of W4 matches

State on exit: the client knows each character's class, race and level between sessions, and says where the class came from; Autopilot does not use it yet.

### [x] Phase 4B — Autopilot defaults on the connection and user, the character on top
Goal:        Autopilot's remembered class and alignment follow the same layering as the quest settings: the connection/user value is the default and a character can override it, and the wizard preselects the resolved class with its source shown
Depends on:  Phase 4A
Workflow:    W4

Work
- [x] 4B.1 `features/autoLeveling/autoleveling-user-data.ts:169-175,639-650`: `playerClass` and `playerAlignment` are read through a character overlay (`pref:char:<characterKey>`, overrides only, strict equality) over the existing `pref:global` record, which stays as the connection/user default and is never deleted or rewritten by the move (E59, SETTINGS-05, SETTINGS-10); `getPrefs(characterKey?)` and `setPrefs(patch, layer)`; a character key of another connection is never read (CONNLIFE-03)
- [x] 4B.2 `components/AutoLevelingWizard.tsx:369,428,710` and `components/wizard/CombatStep.tsx`: the class is preselected from `resolveClass` (the character's own choice, seen, last known, default) and its source is shown next to the select ("last known", "default", "seen at login"); choosing writes the character overlay, and "use for all my characters" writes the user default; when the seen class differs from the one the player chose, one line says so and nothing changes (E60)
- [x] 4B.3 (amended: see A11) `features/autoLeveling/autoleveling-class-defaults.ts`: no change to the data; one exported `defaultsFor(race, className)` seam, called by the wizard where the class defaults are seeded today, so the follow-up race and class table (a separate item) replaces the seed in one place. A race of `null` gives today's class-only result unchanged
- [x] 4B.4 Tests: `autoleveling-user-data.test.ts` (a legacy global record read for a character with no overlay, an overlay written and read back, the global record unchanged, two characters with different overlays, a different connection's character not read: E59, CONNLIFE-03), wizard tests (preselect per source, the source label, an edit writes the overlay, the switch writes the user default, the differing seen class line: E60), `autoleveling-class-defaults.test.ts` (the seam returns what it did)
- [x] 4B.5 UI check: `playwright/autopilot-class-source.mjs`: the wizard's Combat step with a scripted stand-in game and an invented character, shot `phase-4B_class-source.png` showing the source label (and the differing-class line in a second shot)
- [x] 4B.6 Docs and indexes: `docs/game/autopilot.md` (the layered class and alignment, the seam), `features/autoLeveling/.ai-context`, `components/wizard/.annotated`; end-user: the Autopilot help text names where the class comes from and how to change it for one character or for all

Sign-off
- [x] 4B.S Exit gate verified and recorded in test-results.md (2026-12-25): build · typecheck · lint · all game-client tests · coverage of the new code · UI check done · doc-impact 0 unresolved · the After diagram of W4 matches

State on exit: Autopilot starts from the character's class (own choice, seen, last known or the default) without asking again each time, per character, with the user's old global value as the default. The race and class table of default buffs and combat abilities is follow-up work.

### [x] Phase 4C — Elite quests from the week's logs: the hint, a quick turnaround, the way there and back
Goal:        `pq start` plays the Elite Find quests the owner actually gets (Ice Cavern, Jovar, the Ivory Waste trophy room) without the old 45 s wait, with the game's clear backoff tracked by the engine itself, the travel buffs and shortcuts as settings, the Shadow walks the logs show, and a rule that runs commands after the pickup in one burst
Depends on:  Phase 4 (may run before 4A and 4B: it is the owner's current trouble). Evidence: `log-audit-2026-12-25.md` (counts only), A9
Workflow:    W1, W3

Work
- [x] 4C.1 `worldmap/route/questLine.ts` `HINT`: accepts "PQ QUESTION x or PQ ASK x" (E61). Done 2026-12-25, with `questLine.test.ts` (3 cases) and `questEngine.elite.test.ts` (one engine case), both green; the old pattern was shown not to match the new line
- [x] 4C.2 `questEngine.ts` `retryWithNewQuest` (`:799-848`, the fixed 45 s timer): a clear ledger (`clearLedger.ts`, new: times of the last 60 minutes per character, restored on reload, a turn-in removes the latest) predicts the wait by the game's table (E63), reads "Quest cleared. You may request a quest now." and "Next quest in" as the truth, and sends the next request after `requestDelaySeconds` (default 1, 0 allowed, E62). `pq info`, `pq time` and "You can now quest again." only re-sync after a disconnect or a lost run (A1), never the primary clock (E64). `nextQuestAt` in the snapshot comes from the ledger when the game has not said Done 2026-12-25: `clearLedger.ts` (8 tests), `retryWithNewQuest` delays `max(requestDelaySeconds, wait)`, the 45 s timer is gone; persisted per character by `questHost` (`loadClears`/`saveClears`); E62, E63, E64 in `questEngine.test.ts` (7 cases).
- [x] 4C.3 `questEngine.ts` request capture: `avoidAreas` (a list of areas as the game prints them, empty by default; the owner sets theirs) read from "Question the <npc> at <room> in <area>."; an avoided area is cleared at once with no walk, using a free clear only; with none left the bot takes the quest, or waits when `waitOutBackoff` is on (E65). The three-bad-quests stop counts only quests that failed, not rerolls Done 2026-12-25: `avoidedAreas`/`avoidStepArea`, `parseStepArea`; E65 in `questEngine.elite.test.ts` (5 cases).
- [x] 4C.4 Post-pickup rules: `questAfterPickup.ts` (new): a list of rules `{ area, room?, commands }` (an empty list by default, E69); after the item is picked up and a rule matches the quest's area, the bot routes by the map to the rule's room (a room title in the area; unreachable or unknown: skip with one line and recall) and sends the rule's commands with `sendBatch` (E68). `QuestHost` gains `sendBatch(commands)`: each command is dispatched separately in one synchronous tick. Also `quickRecall` (default on): the pickup and the recall go out in one batch after "You uncover ...! Pick it up with GET." A rule also carries `sellAtMerchant` (the cabinet rule: `sell flat`): after the turn-in `completeQuestAndRest` (`:882`, which today decides the gem stop from the gold read before any sale) goes to the home's gem merchant whenever a rule asked for a sale, even under the gold threshold, sends the sale first, then `worth`, then buys from the gold it has then (E71); Phase 7's one-at-a-time buying (7.3) takes over the buying half Done 2026-12-25 (amended: see A10): the module is `afterPickup.ts` (8 tests) and the walk is `walkToPlace` over the new `goToPlace`/`routeToPlace` bridge; `questEngine.afterPickup.test.ts` (24 cases): walk, one burst, no second recall, the sale before buying, every refusal. `routeToPlace` found a real fault in its own test (a superseded request cleared the newer one's destination): fixed.
- [x] 4C.5 Travel buffs: `travelBuffs` (fly, pass door, invisibility; each on by default; the casts the owner uses: `c fly`, `c pass`, `c invis self`, with sanctuary kept as it is) checked and cast before the walk from the recall room, retried `buffRetries` times, one line naming what is missing (E67). First step: read the game's confirmation and wear-off lines for each from the logs (seen: "Your feet rise off the ground." for fly, "You turn translucent." and "You feel solid again." for pass door; invisibility's own lines are not settled) and keep them in a table with the log counts Done 2026-12-25 (amended: see A10): `travelBuffs.ts` + `questEngine.buffs.test.ts`; the invisibility lines were settled from the logs ("You fade out of existence." / "You are no longer invisible."). Added 4C.5b: the movement guard (below).
- [x] 4C.5b Movement guard (A10): `refreshMovement` reads `move`/`max_move` from `game:char-data`, casts `c refresh` once when movement is at or below `moveRefreshBelow` percent, waits for "You feel less tired." / "You feel fully refreshed!" and the prompt's new points, recasts on "You lost your concentration." or silence up to `buffRetries`, then goes on with one terminal line; unknown movement keeps the two casts of the old flow. Done 2026-12-25: `questEngine.movement.test.ts` (13 cases), the Elite legs in `questEngine.elite.test.ts` (3 cases).
- [x] 4C.6 Shortcuts: `useShortcuts` (default off for a home with none; the Shadow shortcut is `c gate slum lord`, 54 casts in the week, landing in six slum rooms) casts the gate at the start of a run, waits for the arrival (`room_data`), then routes by the map from where it landed; a lost concentration or no arrival in time walks from the recall instead (E66) Done 2026-12-25 (amended: see A10): `HOME_SHORTCUTS` and `useShortcuts` (default on; a home with no entry has none), the gate is waited for by its own line, not `room_data`; `questEngine.shortcut.test.ts` (16 cases).
- [x] 4C.7 `questHomes.ts`: `shadowQuestMasterFromRecall` becomes the logged east-gate walk (`se`, 2 `e`, 5 `s`, 5 `w`, 4 `n`, `nw`; 26 turn-ins in the week against none by the King's Way loop) and the Shadow gem merchant becomes `se`, 4 `s`, `w`, `n` (6 of 6); the recall-to-hall walk is already the walked one (37 times) and stays; the old comments about the loop are replaced by the new evidence (E70). `questEngine.shadowPaths.test.ts` pins each with the log sequence Done 2026-12-25: `questHomes.ts` arrays and `questHomes.test.ts`, `questEngine.shadowPaths.test.ts`, `questEngine.routes.test.ts` updated.
- [x] 4C.8 Tests: ledger table (three free, then 1, 2, 5 minutes; a turn-in; a rolling hour; a restore; a refusal overriding the prediction), the quick re-request with fake timers (0, 1, the backoff wait), the avoid list (cleared at once, no walk, no free clear left), the one-tick batch (all sent, none after a stop between), a rule with no room, shortcuts (success, lost concentration, silent, each landing room), buffs (all present, one missing, a failed cast), the Shadow paths, the sale before the buying (below the threshold, a failed sale); every row E61 to E71 Done 2026-12-25: tests listed in `test-results.md` (Phase 4C).
- [x] 4C.9 Docs and indexes: `docs/game/quest-tool.md` (the ledger, the settings keys, the rules, the shortcuts), `docs/game/questbot.md` (the 45 s wait is gone), `features/questing/.annotated` and `.ai-context`, `features/worldmap/.ai-context` (done for the hint); the keys join Phase 6's Routes and Safety tabs (amended: see A9) Done 2026-12-25: docs and indexes updated; `check-doc-impact` result in `test-results.md`.
- [ ] 4C.10 deferred: the owner's replay: a day of `pq start` on Elite against the real game with the ledger shown; waits on the owner's go

Sign-off
- [x] 4C.S Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all game-client tests · coverage of the new code · doc-impact 0 unresolved · the After diagrams of W1 and W3 match (2026-12-25; 4C.10 stays deferred to the owner)

State on exit: Elite runs without the 45 s wait, tracks the clear backoff itself, skips avoided areas, casts its buffs, can gate and walk, and runs after-pickup rules in one burst. The settings are in the config and the controller; their form fields arrive in Phase 6.

### [x] Phase 5 — The menu item, the window shell and the Run tab
Goal:        "Quest…" opens a window with a status header (character, home and its source), Start/Stop/Pause (amended: see A4, no Pause), and the Run tab showing the cycle, the current quest and the session counters
Depends on:  Phase 4
Workflow:    W1, W4

Work
- [x] 5.1 `components/MainMenuBar.tsx:21,48,247-256`: prop `onOpenQuest` and a "Quest…" item after Autopilot
- [x] 5.2 `pages/MainContainer.tsx:240,253,401,486-507`: open state, handler, prop, `QuestWindow`
- [x] 5.3 `components/QuestWindow.tsx`, `components/quest/RunTab.tsx`, `styles/QuestWindow.module.scss` (new): header with the character's name, the home and where it came from ("from your clan", "from your recall room, a guess", "your choice"), state, quest item and area, Start/Stop/Pause (amended: see A4, no Pause) (disabled with a visible reason when the gate is closed or no home is known, E22, E46), tabs as `role="tab"` with `aria-selected` (E35); closing the window stops nothing
- [x] 5.4 Tests: `MainMenuBar.quest.test.tsx` (the item sits after Autopilot and calls `onOpenQuest`, using the shared handle of RTEST-02), `MainContainer.menu.test.tsx` row, `QuestWindow.test.tsx` (open and close, Start calls the controller, a closed gate shows its reason, active tab by `aria-selected`, opening sends nothing: E1)
- [x] 5.5 UI check: `playwright/quest-window.mjs`, shot `phase-05_run-tab.png`, at the normal and a small window size (E33)
- [x] 5.6 Docs and indexes: `docs/game/quest-tool.md` (the window), `docs/game-client.md` (the menu), `components/.annotated`, `pages/.annotated`

- [x] 5.7 (amended: see A1) The Run tab shows the time until the next quest from `nextQuestAt` as a countdown when it is known ("unknown" otherwise), what `pq info` said to do next (the step, or the way back) and whether the bot is waiting on the cooldown; a test per state and a fake-timer test that the countdown ends at zero without sending anything

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-25): build · typecheck · lint · all game-client tests · scss tokens verified · coverage · UI check done · doc-impact 0 unresolved

State on exit: the window opens, starts and stops the bot and shows its state. The other tabs are empty placeholders that say "next phase" and are not reachable until Phase 6 (hidden, not half-wired).

### [x] Phase 6 — The settings tabs
Goal:        every quest setting is in a category tab and edits the engine's settings store
Depends on:  Phase 5
Workflow:    W1

Work
- [x] 6.1 `components/quest/TypesTab.tsx`: quest difficulty (Normal, Elite), the "Guide me for quests" requirement with its state and a link to the route window, what stops on an unsupported type (E9)
- [x] 6.2 `components/quest/RoutesTab.tsx`: the home (Auto, or one of the five, with where Auto got it from), the path lists per key with the editor (route overrides, "none" kept as deliberately empty: E17), custom areas editor (E18)
- [x] 6.3 `components/quest/ShoppingTab.tsx`: gem pouch, egg QP threshold and container, bee container (the gem figures arrive in Phase 7)
- [x] 6.4 `components/quest/SafetyTab.tsx`: the gates as read-only facts (start gate, emergency stop, combat stop with the 30 second resume, three failures), auto restart, refresh command, start alias, debug
- [x] 6.5 `components/quest/StatsTab.tsx`: the session and all-time figures from `questbot-stats-idb.ts`, the same text as `pq stats`, with Reset behind a confirmation
- [x] 6.6 Tests: one component test per tab asserting the stored override after an edit and nothing stored when set back to the default (E13); a live-row test typing more than one character (E18); a reset-to-defaults test reading the engine's running copy (E14); a per-place list for the closed difficulty value (E9); focus returns to the terminal after a field is used (E33)
- [x] 6.7 UI check: shots `phase-06_<tab>.png` for each tab, and `phase-06_scope-switch.png` (both scopes)
- [x] 6.8 Docs and indexes: `docs/game/quest-tool.md` (the categories and keys), `components/.annotated`
- [x] 6.9 The scope switch, above the tabs: "Editing: My defaults" or "Editing: <character name>" (the name only as the logged-in character's own, on screen, never stored in a shot of the item). Every field shows whether its value is the built-in default, a user default or this character's own, with "Use my default" to clear a character value (E51); a field edited under "My defaults" shows, on a character that overrides it, that the character keeps its own (E52). With no character in the game only "My defaults" can be edited. Tests: a field set per scope, a clear, a user change reaching a character that never set it, a character with its own value unchanged (E51, E52, E46); the editing scope follows a change of character

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-25): build · typecheck · lint · all game-client tests · scss tokens · coverage · UI checks done · doc-impact 0 unresolved

State on exit: every setting the plugin's form had is in the window, and the route-override editor of `PluginRoutesField.tsx` is reused or its logic carried over (the file is deleted only if nothing else imports it).

### [ ] Phase 7 — The gem stop for every home, with price and threshold as settings
Goal:        after a hand-in the bot buys as many blues as the gold allows, at a store known for the home, with the figures set in the Shopping tab
Depends on:  Phase 6
Workflow:    W2

Work
- [x] 7.1 (amended: see A11) `features/questing/gemStop.ts` (new): `gemBuyCount(gold, price, max)` and `planGemStop(config, gold, homeStore)` (E40)
- [ ] 7.2 deferred (amended: see A11: a route override of `gem_merchant` per home covers the store, and the Shopping tab says whether the way is known; learning a room from where the player stands waits on the owner wanting it): `features/questing/gemStores.ts` (new): per home, learned room ids, validated on read, a button "This room is the gem store" that records the located room only when the position is sure (MAPID-02 respected)
- [x] 7.3 (amended: see A11) `questEngine.ts` `completeQuestAndRest` (moved from `questbot.plugin.ts:1814-1832`): W2 After: walk by the bridge when a store room is known, else the home's path; send `buy blue` one at a time, waiting for the game's answer, stopping on a refusal (E6); `put blue <pouch>` through the one raw path (E19)
- [x] 7.4 `questConfig.ts`: `gemBluePrice` 550, `gemGoldThreshold` 550 (was 600; an old saved 600 is kept as the player's override, E13), `gemMaxPerVisit` 10
- [x] 7.5 (amended: see A11) `components/quest/ShoppingTab.tsx`: the three figures as number fields, the per-home store state ("path set", "room learned", "none: no stop"), the learn button
- [x] 7.6 Tests: `gemStop.test.ts` table (gold 0, below price, exactly price, many times the price, max 0, unknown gold), engine tests for W2 including a refusal on the third buy and a stop mid-way (E3, E6), pouch name cases (E19), UI test of the learn button refusing an unsure position
- [x] 7.7 Docs and indexes: `docs/game/questbot.md` (the settings table), `docs/game/quest-tool.md`, `ScriptingHelpModal.tsx` text prepared for Phase 11
- [ ] 7.8 deferred: the paths or rooms of the gem store for `wargar`, `thaxanos`, `darkonin` and `verm` are the owner's to supply (the Archive has no shop data: `archive_npc_shops` found no blue-diamond seller); until then those homes show "none: no stop". Waits on the owner.

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-12-25): build · typecheck · lint · all game-client tests · scss tokens · coverage · UI check done · doc-impact 0 unresolved · the After diagram of W2 matches

State on exit: Shadow buys blues by the new rule; each other home skips with one line until its store is set.

### [ ] Phase 8 — Check the Shadow route on the map, then correct it
Goal:        every path of every home can be followed over the map from the recall room, the first step that leaves the map is shown, and the Shadow arrays are corrected where the check or the owner shows an error
Depends on:  Phase 6
Workflow:    none

Work
- [x] 8.1 `features/questing/pathCheck.ts` (new): `checkPath(graph, startRoom, steps)` using `followDirections` (`route/questMaster.ts`): typed exits (`enter mirror`, `open west`) handled as exits the graph must hold, non-moves (`stand`, `c fly`) listed and skipped, an unconfirmed link marked (E27, E28, E41)
- [x] 8.2 (amended: see A11) `components/quest/RoutesTab.tsx`: "Check on map" per path, starting from the remembered recall room (`sharedRecallTracker()`), showing the rooms by title, the first break and the end; a clear line when no recall room is known
- [x] 8.3 Tests: `pathCheck.test.ts` over fake graphs (a straight path, a closed door step, a typed exit present, missing and ambiguous, an unconfirmed link, an unknown step), a component test of the button
- [ ] 8.4 deferred (the check needs the owner's recall room on the map; see A11): Run the check on the five homes' arrays on the owner's stack and record, per array, the result counts only in test-results.md (no room text of a character's session)
- [ ] 8.5 deferred (waits on 8.4; Shadow's hall and tower rooms are absent from the community map seed; see A11): Correct `shadowQuestMasterFromRecall` and its siblings in `questHomes.ts` for every break found; update `questbot.plugin.shadowPaths.test.ts` (moved with the engine) with the corrected walks and the log-based comments kept
- [ ] 8.6 deferred: the owner's wrong-way walks. The map check finds a wrong path, not a wrong locator; a log count job over the owner's logs needs the owner's go and does not exist yet. Waits on the owner; if the check is clean the fault is in the locator or the router, and goes to the tower bug item's evidence job.
- [x] 8.7 Docs and indexes: `docs/game/quest-tool.md` (the check), `docs/shattered-maps/route-guide.md` (the recall room is read by the check), `components/.annotated`

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md (2026-12-25): build · typecheck · lint · all game-client tests · coverage · UI check done · doc-impact 0 unresolved

State on exit: the owner can check any route on the map; Shadow's arrays match what the check can prove.

### [ ] Phase 9 — Pick the item up only when it is seen
Goal:        a Normal quest's comb moves one step at a time and sends `get all.<item>` only when the room shows the glowing line
Depends on:  Phase 3
Workflow:    W3

Work
- [ ] 9.1 deferred (not built: the Normal quest-item glow wording is not in the logs; the game's "I see no <item> here." is used instead; see A11): `features/questing/glow.ts` (new): `isGlowingItemLine(line, item)` over stripped text (E26) and `createRoomItemWatch` that decides after both the room data and the room text have arrived (E8)
- [x] 9.2 (amended: see A11) `questEngine.ts` `sendAllCombSteps` (moved from `:1349`): send one step, wait for the arrival, decide; the old burst remains as a setting "Comb fast (old way)" default off, until the owner has played the new way
- [x] 9.3 (amended: see A11) Tests: glow line forms from the game text (the two examples in the item, with and without colour, split across chunks, a player quoting it), the two arrival orders, a pickup only when seen, a room with no item moves on, three failures stop (E42), stop mid-comb sends nothing (E3)
- [x] 9.4 Docs and indexes: `docs/game/questbot.md` and `docs/game/quest-tool.md` (the glow rule and what is not known: whether every item and every area shows it, from the item's unknowns)

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md (2026-12-25): build · typecheck · lint · all game-client tests · coverage · doc-impact 0 unresolved · W3 After (the arrival half) matches

State on exit: the comb is stepwise and seen-only for the path-array walk; the map-routed walk is Phase 10.

### [x] Phase 10 — Route a Normal quest by the map, nearest room first
Goal:        a Normal quest walks to its room by the route bridge, tries the nearest candidate room first and marks rooms seen empty, with the path arrays as the fallback
Depends on:  Phase 9
Workflow:    W3

Work
- [x] 10.1 `questEngine.ts` `navigateToArea` (moved from `:1782`): when the guide has set a destination and the position is sure, start `questWalk().start()`; on arrival run Phase 9's decision; when empty call `questWalk().narrow(rest)` and start the next (E11, E29)
- [x] 10.2 Fallback: no bridge, no sure position, or the area not on the map: the old arrays one step at a time with one line saying why (E43)
- [x] 10.3 Tests: a fake bridge with candidate rooms, the order nearest first, a seen-empty room not revisited, the avoid setting honoured (E29), the next destination set after the arrival listeners (E11), the fallbacks (E43), no room left retries with a new quest (E42)
- [x] 10.4 Docs and indexes: `docs/shattered-maps/route-guide.md` (W8: the Normal flow), `docs/game/quest-tool.md`

Sign-off
- [x] 10.S Exit gate verified and recorded in test-results.md (2026-12-25): build · typecheck · lint · all game-client tests · coverage · doc-impact 0 unresolved · the After diagram of W3 matches

State on exit: Normal and Elite both walk by the map when they can.

### [ ] Phase 11 — Final checks, documentation, showcase and the real run
Goal:        the whole is verified, documented and shown; the owner's own checks are listed
Depends on:  Phases 1 to 10
Workflow:    W1, W2, W3

Work
- [x] 11.1 Full checks with coverage: `pnpm typecheck`, `pnpm lint`, `pnpm --filter game-client test` with coverage of `features/questing/`, `hooks/useQuesting.ts`, `components/quest/`, build, scss tokens; results in test-results.md
- [x] 11.2 `node scripts/check-doc-impact.mjs <item folder>`: each listed doc is updated or recorded `checked, still accurate: <reason>` (the `.ai-code-review` and theme docs naming `MainContainer.tsx` are expected to be "unrelated change")
- [x] 11.3 The After diagrams of W1 to W3 move into `docs/game/quest-tool.md`; `docs/game/questbot.md` is shortened to the plugin forwarder and links to it; the Quest Bot section of `ScriptingHelpModal.tsx` (`:1051`, `:1832`) describes the window and the `pq` commands that remain
- [x] 11.4 (amended: see A13) Showcase: `showcase_01_run-tab.png`, `showcase_02_shopping-tab.png`, `showcase_03_route-check.png`, `showcase_04_scope-switch.png` with `saveShowcase`, copied to `screenshots/showcase/`; every shot is taken against the scripted stand-in game with an invented character, never a real one (data-classification rule 3)
- [x] 11.5 Privacy grep of the changed files and the item folder (E36)
- [ ] 11.6 deferred: the real run, the owner's: one Normal and one Elite quest with the bot from the window on the local stack, with a gem stop on Shadow; the log is kept for review. Waits on the owner's go.
- [ ] 11.7 deferred: the mobile copy of the quest bot (E37, PORT-04). Waits on the owner's decision to port.
- [ ] 11.8 deferred: per-character statistics and cloud sync of the user defaults across devices. Saved statistics stay account-wide in the browser (`questbot-stats-idb.ts`), and the user layer is local; both would need a decision (statistics: a schema change; sync: a record kind and the DSL server validator, as Autopilot has). Waits on the owner.

Sign-off
- [x] 11.S Exit gate verified and recorded in test-results.md (2026-12-25; amended: see A13): all checks green · doc-impact: no finding names a file of this item · diagrams in the developer doc · showcase tracked

State on exit: the Quest tool is complete on the web; the owner's run and the mobile port remain as the deferred boxes above.

### [ ] Phase 12 — The flatware: keep it in the vault when the shop's price falls, and a room for every step
Goal: after a quest the flatware goes to the shop while the shop still pays well, and into the owner's vault when the shop holds enough of it or its price has fallen under a set value; every step that acts in a place can name the room it must be done in, and is not done in another room
Depends on: Phases 7 and 10 (the gem stop and the after-pickup rules) · Workflow: W2 (the stop after a quest)
Log findings (counts and game wording only, 2026-12-25; the logs of 2026): the shop pays 150 gold for the first set, then 112, 84 and 63 for each one more it holds (150, 112.5, 84.4, 63.3 rounded down: a quarter less for each set held), and goes back to 150 some hours later. The sale answer is "You sell a set of golden flatware for N silver and N gold pieces." followed by "N gold and N silver are collected for <kingdom>'s coffers." The shop's `list` shows the sets it holds in a Qty column: "[Lv Blues Silver Qty] Item" and a row "[40 0 16665 2 ] a set of golden flatware" (Qty 2). The vault's answer to `put <item> vault` is "You put <item> in the mystic vault." and "You do not have that item." when it is not carried. Not in the logs: the game's answer to a sale or a vault put in a room that has no shop or vault, and any "value" answer from the shopkeeper, so neither is relied on: a step is guarded by the room title the game reports, and the price offered is an estimate from the quantity.

Work
- [x] 12.1 `features/questing/stepRooms.ts` (new): the setting `stepRooms` (JSON text, step name to room title: `sell`, `buy`, `pouch`, `vault`, `egg`, `bees`) parsed with a line for each entry left out; `sameRoom(title, wanted)` compares without colour codes, case or surrounding space
- [x] 12.2 `questEngine.ts`: the host gives `roomTitle()` (the last `game:room-data` title); `atRoom(api, step, then, otherwise)` runs a step at once when no room is named, else waits for the named room (the walk's last move) up to a limit, then runs it, or says one line and does not run it; used by the sale, the buy, the pouch, the vault, the egg and the bees steps
- [x] 12.3 `features/questing/saleDecision.ts` (new): reads the shop's `list` row of the item (Qty), estimates the offer as the base price times three quarters for each set held, and decides sell or vault from the rule's `vault` condition (`whenShopHolds`, `whenOfferBelow`); an unreadable list decides to sell and says so
- [x] 12.4 `afterPickup.ts`: a rule's optional `vault` object (`commands`, `room`, `item`, `baseGold`, `whenShopHolds`, `whenOfferBelow`) beside `sell`; no rule is built in
- [x] 12.5 `questEngine.ts` `completeQuestAndRest`: at the store, `list` is sent when the rule has a vault condition, the decision is made, the sale is sent or held back; a held-back sale is done at the vault after the buy: recall, the home's `vault` path, the room check, the vault commands, recall; no vault route or a failed room check sells it instead and says so
- [x] 12.6 `questHomes.ts`: a `vault` path for every home (empty: the owner's to supply, as the gem store paths in 7.8), editable as a route override
- [x] 12.7 Tests: `stepRooms.test.ts`, `saleDecision.test.ts` (the list row, quantities 0 to many, the estimate series 150, 112, 84, 63, either condition, neither, an unreadable list), `afterPickup.test.ts` (the vault object), `questEngine.vault.test.ts` (sells at once with no condition; sells when the shop holds little; vaults when it holds enough or the offer is low; the room guard holds a step in the wrong room and runs it in the right one; no vault path sells instead)
- [x] 12.8 UI: the Routes tab shows the step rooms and the vault path as settings (the generic settings panel); `playwright/quest-window.mjs` checks both fields exist
- [x] 12.9 Docs and indexes: `docs/game/quest-tool.md` (the rule's vault, the step rooms, the estimate and what is not known), `docs/game/questbot.md`, `features/questing/.ai-context` and `.annotated`, the in-app Quest Bot help
- [ ] 12.10 deferred: the vault route of each home and a real run of the sale decision against the game, the owner's (the Shadow vault is in the Chamber of Repose)

Sign-off
- [x] 12.S Exit gate verified and recorded in test-results.md (2026-12-25): build · typecheck · lint · all game-client tests · coverage of the new code · doc-impact 0 unresolved · the After diagram of W2 matches

State on exit: a rule with a `vault` condition keeps the flatware out of a full shop; without one nothing changes.

### [ ] Phase 13 — Owner feedback after the first test
Goal:        the owner's eleven points from testing the deployed tool are built: a non-modal window that is remembered, quests placed by the map with a clear when they cannot be, a pickable avoid list, terse help, travel spells as commands, and cross-continent travel options
Depends on:  Phases 5 to 12 · Workflow: W1, W2 (the unplayed-type and avoid-list clears)

Work
- [x] 13.1 `components/QuestWindow.tsx`, `styles/QuestWindow.module.scss`: the window floats with no backdrop (`useFloatingPanel`, `useWindowLayer`), so the game input stays usable; its place and size are saved (`shatteredarchive:questwindow:v1`)
- [x] 13.2 `hooks/useRememberedOpen.ts` (new), `routeWindow.ts`, `MainContainer.tsx`: the open state of the map, route and quest windows is kept across restarts (`shatteredarchive:windows-open:v1`)
- [x] 13.3 Quest placing: the setting reads "Walk quests by the map" (no "Normal"); a quest type the bot cannot place (hunt, bounty and the rest) is cleared and asked for anew instead of stopping (one resumed from `pq info` still stops: it is the player's); the avoid list applies to every quest type (a Normal quest's "Look in the general vicinity of" area, an Elite quest's first step) and reads "Areas to avoid". Review: the Normal comb tries each room once for the item and goes to the next nearest; an Elite quest follows its steps to the end target, then turns in (existing tests E31, E42). Amended: see A14
- [x] 13.4 `components/quest/AreaChecklist.tsx`, `features/questing/listText.ts` (new): the areas as a filterable checklist, continents, areas, subzones A to Z
- [x] 13.5 `questConfig.ts`: `waitOutBackoff` on by default
- [x] 13.6 `questbot-routes.ts`, `QuestWindow.tsx`, `questWindowModel.ts`: the task master to gem store route is named so and shown first for the home, editable in the Routes tab
- [x] 13.7 `routeSettings.ts`, `shortcuts.ts`, `routeService.ts`, `routeWalker.ts`, `useWorldMap.ts`, `MapRouteSettings.tsx`: gate, portal and nexus can each be switched off; a glittering stone container is named and the stone is taken out and held before a portal or nexus; the gate never crosses continents
- [x] 13.8 `questSettingsSchema.ts`, `QuestSettingsPanel.tsx`: one terse sentence per setting, the longer text behind an (i) (`HelpInfoButton`)
- [x] 13.9 `travelBuffs.ts`, `features/autoleveling/abilityOptions.ts` (new, shared with `CombatStep.tsx`), `components/quest/AbilityChecklist.tsx`: travel spells are the commands sent; a checklist of the abilities of the character's race and class plus add and edit
- [x] 13.10 Tests: `useRememberedOpen.test.tsx`, `routeWindow.test.ts`, `QuestWindow.test.tsx`, `AreaChecklist.test.tsx`, `AbilityChecklist.test.tsx`, `QuestSettingsPanel.test.tsx`, `listText.test.ts`, `abilityOptions.test.ts`, `travelBuffs.test.ts`, `questEngine.mapComb.test.ts` (avoid list for Normal, a type that cannot be placed), `questEngine.elite.test.ts`, `questEngine.buffs.test.ts`, `routeWalker.test.ts`, `shortcuts.test.ts`, `routeSettings.test.ts`
- [x] 13.11 UI check: `playwright/quest-window.mjs` (33 checks); `phase-13_quests-tab.png`, `phase-13_safety-tab.png`; showcase 05 and 06
- [x] 13.14 (A14, owner messages 12 to 14) The long lists are pull-downs: `components/quest/PickerDropdown.tsx` shows only a button until opened, used by `AreaChecklist` and `AbilityChecklist`
- [x] 13.15 (A14) Bug: "The route could not start: there is no route to walk" although the map showed a path. `features/questWalk.ts`: `settled()`, `goToPlace()` and a narrowed destination now hold the route service (it only searches while held) and wait for the search of THIS destination before the walk starts; the engine awaits `settled()` after `narrow()` (`questEngine.ts`)
- [x] 13.16 (A14) Bug: the gate was cast before the travel spells, and the start alias did not run. `questEngine.ts`: travel spells before the gate (`tryShortcut`), the start alias also for a quest resumed from `pq info`, and a start alias that matches no alias is reported in the terminal (`runStartAlias`). Not reproduced against the live game: the log of the run shows `stand`, the gate, then the travel spells, and no alias command at all
- [x] 13.12 Docs and indexes: `docs/game/quest-tool.md`, `docs/game/questbot.md`, `docs/game/autopilot.md`, `docs/shattered-maps/route-guide.md`; `.annotated` of components, hooks, autoleveling, questing
- [ ] 13.13 deferred: portal and nexus with a stone against the live game, and a hunt, bounty or other quest type's own place on the map: the owner's, with the game and their characters (the wording of those quests was not in the logs)

Sign-off
- [x] 13.S Exit gate verified and recorded in test-results.md (2026-12-25): build · typecheck · lint of the changed files · all game-client tests · Playwright 33/33 · deployed game-client

State on exit: the first-test feedback is built; the live checks in 13.13 remain the owner's.

### [x] Phase 14 — Fixes from the owner's own game log of 2026-12-25 (A15)
Goal: a quest run does not waste movement on a gate answer it gave up on too early, applies the buffs script before it walks, uses the game's own affects for the travel spells, and a map exit the game does not have is walked around instead of ending the walk.
Depends on: Phase 13
Workflow: none changed in shape (the walk, the shortcut and the preparation each gain a check)

Work
- [x] 14.1 `routeGraph.ts` `blocked` option, `routeService.ts` `blockExit` (kept until another world is shown), `routeWalker.ts` exit pre-check against the game's exit list (door steps excepted), re-plan up to 3 times, "Alas, you cannot go that way." as a map error when the service can block
- [x] 14.2 `questEngine.ts`: the gate wait adds `lagAllowanceMs` of the commands sent before it; travel spells are judged by `getAffects()` ticks left (recast below 5) with cast lags from `BUFF_CATALOG`; the start alias is announced ("Start alias: ..." / "No start alias is set ...") and waited for through `onCommandSent` plus prompts (quiet 2.5 s, cap 120 s); `questHost.ts` and `questEngineTestKit.ts` carry `affects` and `onCommandSent`
- [x] 14.3 Tests: `routeWalker.test.ts` (8), `routeGraph.test.ts` (2), `routeService.test.ts` (3), `questEngine.shortcut.test.ts` (5), `questEngine.buffWait.test.ts` (10)
- [x] 14.4 Docs and indexes: `docs/game/quest-tool.md`, `docs/shattered-maps/route-guide.md`, `.annotated` of questing, `.ai-context` of worldmap
- [x] 14.5 Compared with the owner's hand-run quest of the same day (test-results.md, Phase 14)
- [ ] 14.6 deferred: a live quest by the bot with the owner's alias (the alias-not-triggering cause is not proven; the new lines show which layer is read), and the phantom `E` exit of the forest room `az11082` in the map data itself: the owner's

Sign-off
- [x] 14.S Exit gate verified and recorded in test-results.md (2026-12-25): typecheck · lint of the changed files · all game-client tests (487 suites, 8320 tests) · deployed game-client

State on exit: see 14.6.

### [x] Phase 15 — A replay harness over the week's logs, and what it found (A16)
Goal: the route and the walker are checked against what the owner's characters really did, by a tool that can be run again after any later change.
Depends on: Phase 14
Workflow: none changed

Work
- [x] 15.1 `locate/replay.ts`: `ReplayView.move` and an `onFailure` hook (no-exit, shut, other); `route/walkReplay.ts` (walk recorder, graph of a map, scoring, scenarios, baseline); `scripts/replay-walks.mjs` (counts, `--check-baseline`, `--write-scenarios`)
- [x] 15.2 `walkScenarios.json` (13 scenarios lifted from the logs of 2026-12-18 to 2026-12-25) and `walkScenarios.test.ts`: the real route service and walker against a game that refuses the exits the logs showed and publishes the exit list as GMCP does
- [x] 15.3 Found by the replay and fixed: (a) the exit-list pre-check of Phase 14 would have called ten shut gates (exits with no door in the map) map errors: removed, the game's answer decides; (b) after a refused exit the search did not look beyond two area hops, so the forest phantom ended in "no route" although a way round of 45 moves exists. A wider margin was tried first (12 area hops) and measured wrong on the real map (182 pages for that way round, a corridor of 342 areas, the cap is 60), so it was reverted; Phase 16 is the fix (A17)
- [x] 15.4 Tests: core `walkReplay.test.ts` (24), `replay.test.ts` (the moves it matched), client `walkScenarios.test.ts` (14), `routeService.test.ts` (the way round given up while the map is not held); each fix proved by breaking it (MAX_REPLANS 0, the pre-check put back)
- [x] 15.5 Docs and indexes: `docs/shattered-maps/walk-replay.md` (new), `locating.md`, `route-guide.md`; `.ai-context` of docs/shattered-maps, worldmap and core scripts; `.annotated` of core locate
- [ ] 15.6 deferred: the live check with the owner's next quest; refreshing the scenarios and baseline from later logs (the command is in walk-replay.md)

Sign-off
- [x] 15.S Exit gate verified and recorded in test-results.md (2026-12-25): typecheck · lint of the changed files · game-client 488 suites / 8337 tests · shattered-maps-core 60 suites / 1198 tests · deployed game-client

State on exit: see 15.6.

### [x] Phase 16 — The route skeleton: the whole map's exits kept for good (A17)
Goal: a route, and the way round an exit the game refused, is searched over every area the client has ever seen, with no page load and no corridor, so a 45-move way round through ten areas is found, and an unreachable goal ends in a fraction of a second instead of loading the world.
Depends on: Phase 15
Workflow: none changed (the route search gets its rooms from a different place)

Work
- [x] 16.1 `route/routeNodes.ts` (new): `indexArea`, `nodeOf`, `withoutBlocked`, the one builder of a search node from a page; `route/routeSkeleton.ts` (new): per-area nodes in memory, `adopt` (a map version), `hydrate`/persist through a key/value store, `absorb`, `warmOrder`, `warm` (one at a time, nearest first, stops on abort or a failed page)
- [x] 16.2 `api.ts`: `getArea(id, signal, { keep: false })` does not remember the page (warming must not keep 30 MB of pages in the api's own cache)
- [x] 16.3 `routeGraph.ts`: option `skeleton` (a held room needs no page, corridor or cap; a room an held area lacks is unmapped without a page; every loaded page is absorbed) and `loadTitles`; `routeService.ts`: the wide search after a refused exit is back to the usual corridor (the measured reason is in its comment)
- [x] 16.4 `routeService.ts`: the service owns one skeleton per world, adopts the map version after reading the index, hydrates it once, passes it to both searches, loads titles before summarising, and warms after a search (only while bound and placed; the last release aborts it); `useWorldMap.ts` passes the IndexedDB store and `warm: true`
- [x] 16.5 Tests: `routeSkeleton.test.ts` (16: serving, version change, persistence, order, warm, abort, restart, node builder), `routeGraph.skeleton.test.ts` (5), `routeService.test.ts` (three: given up while not held, found once held and no search page loaded, no warm when not asked or not listening), `walkScenarios.test.ts` (every phantom played held and not held), `api.test.ts` (keep: false)
- [x] 16.6 Docs and indexes: `route-guide.md` ("The route skeleton"), `walk-replay.md` gotchas, worldmap `.ai-context`; this plan and `test-results.md` corrected where they described the wider margin
- [ ] 16.7 deferred: a check of the skeleton against the whole real map in the running client (the scenarios hold slices of 26 areas); a refresh by changed area instead of by whole map version (needs the site to say which areas changed); the site's `route-areas` taking refused exits (a C# change, not authorised under this plan); a setting to switch the background warm-up off for a metered connection

Sign-off
- [x] 16.S Exit gate verified and recorded in test-results.md (2026-12-25): typecheck · lint of the changed files · game-client 490 suites / 8369 tests · coverage of the new modules 100% statements, branches and lines (routeGraph 99.25% statements, one callback uncovered) · check-private-names · doc-impact reviewed · deployed game-client

State on exit: see 16.7.

## Risks and rollback

- R1: Phase 2 moves about 1,200 lines of closure into a module. Mitigation: the 8 existing plugin test files, unchanged, are the check; Phase 2 does not merge until they are green. Rollback: revert the phase; the plugin holds the original.
- R2: Phase 3 changes who owns the running job and deletes the plugin. Rollback: revert Phase 3; Phase 2's adapter, which the engine's host interface makes possible, is the last state in which the plugin existed. The plugin's saved settings are never deleted (E45), so a revert finds them.
- R2b: a player who had the plugin disabled and a `pq start` habit now has the engine always present; it still runs only after their own `pq start` or Start click (P2).
- R2c: the mobile app keeps its own questbot plugin; the two diverge until the port (11.7).
- R3: The 600 to 550 default change alters when existing players visit the store; a player who saved 600 keeps 600 (stored as an override).
- R4: The gem stop buys several blues with one `buy blue` each; the game's reply to a buy and to a refusal has not been read in logs by this plan. The first real run (11.6) checks it; until then the count is capped by `gemMaxPerVisit`.
- R5: Whether every quest item and every area shows the glowing line is not known (item unknowns). Mitigation: "Comb fast (old way)" stays as a setting until the owner has played the new way (9.2).
- R6: The path check shows what the map holds, not what the locator reports; a clean check with a wrong-way walk points at the locator (8.6).
- R7: Autopilot and the Quest engine can both want to walk; both register emergency stoppers and ask `mayStartAutomation()`, and the route walker accepts one walk at a time (`routeWalker.ts:228`).
- Rollback overall: Phases 1 and 2 change no behaviour; Phases 3 to 10 add the controller, the layered settings, the window and the rules; Phase 3 deletes the plugin, so a revert of Phase 3 is the way back to a plugin-hosted engine (Phase 2's adapter), and the plugin's saved settings were read and never deleted (E16, E45).

## Plan amendments

- **A1 (2026-12-23, Phase 1 in progress, requested by the owner, minor: adds engine behaviour inside the existing Phase 3 and 5 files).** Original: the engine requests a quest on Start and again on "You can now quest again." (carried over from the plugin, `questbot.plugin.ts:898`, setting `autoRestart`); `pq info` is used only for the Elite step and the "Return to" line. Changed: the engine leans on the game's own state. (a) Start sends `pq info` first and acts on its answer: an unfinished quest is resumed (its step, or the way back to the task master by the "Return to" line), a quest on cooldown is waited out with the time shown, and only with neither is a quest requested. (b) The cooldown time `pq info` prints, once its wording is known, becomes `nextQuestAt` in the status store and a countdown on the Run tab; "You can now quest again." stays the trigger that ends the wait and is also what starts the next quest (never a timer guess). (c) "Where you should go" is the destination the route guide already sets from the step and "Return to" lines, now also read at resume. Wider impact: `questStatus.ts` (a `nextQuestAt` field), `questLine.ts` (a cooldown parser, only once the wording is confirmed), RUNLOOP-07/14 (a wait ends on stop and never starts a send by itself). Edge rows E53 to E55 and boxes 3.10, 3.11, 3.12 and 5.7 added (the Run-tab countdown is box 5.7); the original text of the boxes is unchanged.
- **A2 (2026-12-23, Phase 2, minor).** Original: the engine entry points are `onLine`, `onCharData`, `onClose`, `start`, `stop`, `emergencyStop`, `alias`, and the host has `now` and `setTimer`/`clearTimer`. Built: the closure moved byte for byte, so its entry points are the plugin hooks it already had (`onEvent`, `onAlias`, `onEmergencyStop`, `onConnectionClosed`); `start`, `stop` and the line and char-data handling are reached through `onAlias` and `onEvent` today, and Phase 3 adds the controller that calls them. The host is `getConfig`, `sendCommand`, `writeTerminal`, `updateConfig` and an optional `persistConfig` (the plugin adapter saves route edits into the plugin record); `now` and the timer pair are not added, because the tests drive the timers with jest fake timers and the engine already reads `Date.now()` and `setTimeout` only for the 30 s, 45 s and step waits. Wider impact: none outside the Phase 2 files; Phase 3 reads the engine through the same four entry points.
- **A3 (2026-12-23, Phase 2, minor).** Original: the Edit map lists `senderClasses.test.ts` only for Phase 3 (the entry removed with the plugin). Found: it reads each plugin source as text and requires `mayStartAutomation(` in a `job` plugin; after the move that call is in `questEngine.ts`, so the guard failed for `questbot`. Changed: the guard also reads `questing/questEngine.ts` as part of `questbot` (a `DELEGATES` map), so it still proves the quest sender is connected to the emergency stop. Wider impact: Phase 3 deletes the plugin and binds the stop in `useQuesting`; that phase must give this guard its own check for the new binding (a `questing` entry) and drop `questbot` from `CLASSES` and `DELEGATES`. (Done in Phase 3: see A6.)
- **A4 (2026-12-23, Phase 3, minor).** Original: box 3.3 gives the controller `pause` and `resume`, and E5 says "Pause freezes it". Found: the engine walks by sending a whole queued walk in one burst and the game keeps walking it, so there is nothing the engine can freeze and later resume; a pause would only be a stop that forgets where it was. Changed: the controller has `start` and `stop` only; the Run tab (Phase 5) shows Start and Stop, and E5 is met by Stop ending every wait within a second (the stop tests clear the 30 s resume, the 45 s retry and the new `pq info` waits). Wider impact: Phase 5 box 5.x must not draw a Pause button.
- **A5 (2026-12-23, Phase 3, approved by the owner: "review the logs over the last several days for different responses to pq info", their go to read the game logs for this).** Original: A1 and box 3.12 say the wording of the cooldown in `pq info` is unknown and waits for the owner's first real run. Found: the Docker game-server logs from 2026-12-12 on hold the real wording (read as scrubbed shapes only, nothing personal kept): `pq info` with no quest says "You aren't currently on a quest." then either "You may request a quest now." or "Next quest in # min # sec."; with a quest it prints "Time remaining: # min # sec.", the kind line, "Recover <item>.", the speakerless "Look in the general vicinity of <area> for <room>!", "Question the <npc> at <room> in <area>." and "Return to ... (<area>)."; `pq time` has hour forms; a premature request is answered "Next quest in # min # sec."; the end of a wait is "You can now quest again.". Changed: boxes 3.10 and 3.11 are built against that wording (`questLine.ts` gained `isNotOnQuest`, `isMayRequestQuest`, `isQuestAgain`, `parseQuestCooldown`, `isActiveQuestInfo`, `parseRecoverItem`), and 3.12 is resolved. A start sends `pq info` and the engine acts on the answer (state `asking`; cooldown waited out with `nextQuestAt`; an active Normal quest resumed from its item and place; an active Elite quest handed to the step machinery; nothing readable in 5 s stops the run, E54). "You can now quest again." acts only for a running idle bot with auto-restart on (E53, E55); a "Next quest in ..." line while a request is out means the game refused it, so the bot idles and hands the attempt back. The older engine tests get a stand-in game that answers the start's `pq info` ("free to request") so their walk and request assertions stay; tests that fired the quest-again line right after a start now reach idle first (a refused request, or three bad quests). Wider impact: `QuestSnapshot` carries `nextQuestAt`; Phase 5 box 5.7 shows it; the Elite step machinery is unchanged.
- **A6 (2026-12-23, Phase 3, minor).** Original and found, in one list: (a) A3's `DELEGATES` map is replaced by a `describe` in `senderClasses.test.ts` that checks the engine file sends commands, asks `mayStartAutomation(`, has an emergency stop, that `useQuesting.ts` registers `onEmergencyStop('questing'` and that no `questbot` plugin source remains; (b) `questSettingsSchema.ts` (the field definitions the plugin held inline) and `questEngineTestKit.ts` (the old plugin call shape for the moved tests) are new files not in the Edit map; (c) `PluginConfigModal.test.tsx` used the questbot plugin as its fixture, so it now mocks the registry with a fixture built from the quest defaults and fields; (d) the plugin file was removed with `git rm` (the deletion is staged) after the owner answered "Remove the old item" when a safety check refused a plain delete; (e) `tryQuestCommand` is tested in `questController.test.ts` (a `describe`), not in a separate `questCommands.test.ts`; (f) `gemGoldThreshold` keeps the plugin's default '600' until Phase 7 sets it to 550 (the plugin's default stays untouched so a migrated record is not read as changed); (g) the 8 `no-explicit-any` warnings carried in the moved code were fixed with a typed `saRuntime()` and typed payloads, so `questing/` lints at 0 warnings. Wider impact: none outside Phase 3 files.
- **A7 (2026-12-23, Phase 4, the table approved by the owner).** Original: 4.1 lifts `aliasesOf` from `auto-group-logic.ts:103`; 4.3 renames the setting `homeLocation` to `home` with default `auto`; the affiliation-to-home table is not written down. Found: (a) the alias table is `affiliationKeys` in `core-plugins/who-line.ts`, already exported and used by `auto-group-logic.ts`, so `questHome.ts` imports it and nothing is lifted; (b) renaming the key would re-key every stored record and about ten test files for no behaviour, so the key stays `homeLocation`, its default becomes `auto` (a home key is the character's or the user's choice) and the saved plugin value migrates unchanged (E38); (c) the owner decided the table: clans Wargar and Shadow, kingdoms Thaxanos, Darkonin and Verminasia, each to its own home; New Thalos is a separate kingdom with no home, so it falls through; and the home label "Shadow (New Thalos)" is now "Shadow". Added: `recallKingdom.ts` (+ `recallKingdomBinding.ts`, the real lookup through the map's recall tracker, `getRoomArea` and the site's kingdom flags, fetched once per recall room); a host member `resolveHome` the engine asks at every start (a host without it, like the engine tests, reads `homeLocation` as before); the refusal `no-home` is the engine's; `QuestStatus` carries `home`; the hook ends a run when the character quits or another logs in on the connection, with one line (E46), which Phase 3 had not done. Wider impact: Phase 5 and 6 show `status.home` and `describeHomeSource`, and the Phase 6 home select offers "Automatic" plus the five homes; `questSettingsSchema.ts` already does.
- **A8 (2026-12-23, requested by the owner, approved: "After Phase 4, before the window").** Original: Autopilot is out of this plan and the plan knows a character only by its name, clan or kingdom. Changed: two phases are inserted after Phase 4, numbered 4A and 4B so that no later phase, amendment or log line is renumbered: 4A keeps a per-character profile of class, race and level and resolves the class to use when only the character is known (own choice, seen, last known, else warrior, the source always shown); 4B moves Autopilot's remembered class and alignment from one global record to the connection/user default with a per-character overlay, and the wizard preselects the resolved class. Plan decision P7, edge rows E56 to E60 and four Edit-map rows added. The race and class table of default buffs and combat abilities (a Tools UI the user can correct) is captured as a separate proposal, `2026-12-23_race-and-class-defaults-table-for-buffs-and-combat`, and only a seam (`defaultsFor`) is left here; userscripts per character are later work and global scripts stay global. The same proposal also moves the world time and identity plugin into the core with a light per-line probe; Phase 4A reads the events that plugin emits today (`shatteredarchive:identity-updated`, `shatteredarchive:score-sheet-exp`), and the move must keep those names and payloads, so 4A does not wait for it. Wider impact: Phase 5's window header reads the profile (class, race, level and their source); Phase 6's scope switch and "Automatic" wording are the same as the Autopilot ones; Autopilot's tests, wizard and storage are now touched by this plan (`autoleveling-user-data.ts`, `AutoLevelingWizard.tsx`, `CombatStep.tsx`).



- **A9 (2026-12-25, requested by the owner, who asked for an audit of the last week of logs for Elite quests; the owner's go to read them was this request; significant: a phase is added, approved by the request, its order to be confirmed).** Original: Elite quests are walked by the guide and the bot waits a fixed 45 s after a clear; the plan holds no clear backoff, no avoid list, no travel buffs, no shortcuts and no after-pickup step. Found in the logs of 2026-12-18 to 12-25 (8 files, counts and shapes only, `log-audit-2026-12-25.md`): (a) since 12-24 the game prints the question hint as "PQ QUESTION x or PQ ASK x" and the hint pattern did not match it, which stops a quest at the first step: fixed now (4C.1, E61); (b) the Elite steps are three places: Jovar (about 40 %), the Ice Crystal Cavern (about 39 %) and the Ivory Waste trophy room (about 21 %), each a witness to question then one action (`search sack`, `move stones`, `search boots`, `open coffer`, `lift plank`, `dig`) then `get` then `recall`; (c) the owner clears and re-requests within 1 to 2 s, and `help pquest` now states the backoff (three free clears in a rolling hour, then 1, 2, 5 minutes; a turn-in gives one back); (d) the owner's walk from the recall room to the quest master is the east-gate route (18 moves, 26 of 26 turn-ins) where the code has the 33-move King's Way loop, and the gem merchant is `se s s s s w n` where the code has `e s s s s s w n`; the recall-to-hall walk matches the code (37 of 37); (e) the owner's shortcut is `c gate slum lord` (54 casts), which lands in six different slum rooms; (f) the owner casts `c fly`, `c pass`, `c invis self`, `c sanc` (66, 110, 81, 89 times); (g) after the Jovar kitchen item the owner sends `open cab`, `get all cab` and `recall` in one burst (same millisecond: the client splits on its split character and the game itself does not), then sells the flatware at the gem merchant (10 of 10) before buying blues. Changed: Phase 4C added after 4B, to run first because it is the current trouble, with rows E61 to E71; its settings (`requestDelaySeconds`, `avoidAreas`, `waitOutBackoff`, `travelBuffs`, `buffRetries`, `useShortcuts`, `quickRecall`, the after-pickup rules) get their fields in Phase 6's Routes and Safety tabs (6.2, 6.4 amended: see A9) and the cabinet rule is the owner's own user default, never built in (E69). Phase 7's buying (7.3) and Phase 8's check (8.4) are unchanged and take over the buying and the map proof. Wider impact: `QuestHost` gains `sendBatch`; `QuestStatus` shows the ledger's next-request time; `docs/game/quest-tool.md` and `questbot.md` change in 4C.9. Not decided: whether `waitOutBackoff` defaults off (proposed, the bot takes the quest rather than idle) and the invisibility confirmation line.
- **A10 (2026-12-25, owner: "settle invisibility success, ensure movement (stamina) is tracked so that the refresh action is applied as needed and the quest engine respects it, then continue"; minor: built as asked, differences from 4C text recorded).** Original: 4C.4 named `questAfterPickup.ts`, 4C.6 a gate that waits for `room_data`, and the settings included `quickRecall`. Built: (a) `afterPickup.ts` is the rule module; the walk to the rule's room is `walkToPlace` over `goToPlace` on the route bridge (`routeToPlace` in the quest guide), shared with the shortcut; a rule that cannot be followed is skipped with one line and its commands are never sent in the wrong room; (b) the shortcut waits for the game's own line ("You step through a gate and vanish.", 40 of 55 casts in the week; "You failed." / "You lost your concentration." recast up to `buffRetries`; no answer in 4 s or no mana walks the usual path) and then walks by the map to a named room (`HOME_SHORTCUTS`, Shadow: the Room of Holy Ceremony in Verminasia) instead of `room_data`, because the landing room is one of six; if the gate opened but the map cannot walk on, the bot recalls and walks the home path; it works from the hall and from a `pq start` (a spell does not need the hall); `useShortcuts` defaults on and does nothing for a home with no gate; (c) `returnByRecall` (default on) returns an Elite pickup by recall and the home path, as the logs show, with the map return kept behind it; (d) `quickRecall` is NOT built: the recall already goes out on the pickup line (or inside the rule's burst), so there is nothing to speed up; (e) the movement guard (4C.5b); (f) the invisibility lines are settled; (g) `waitOutBackoff` defaults off and the east-gate walk replaced the King's Way array, as the owner's reply to the audit accepted. Wider impact: `QuestHost.sendBatch`, `QuestWalk.goToPlace`, `QuestGuide.routeToPlace`, the settings keys `moveRefreshBelow`, `buffRetries`, `requestDelaySeconds`, `avoidAreas`, `waitOutBackoff`, `travelBuffs`, `afterPickupRules`, `returnByRecall`, `useShortcuts`; the test kit sets `travelBuffs: ''`, `returnByRecall: false`, `useShortcuts: false` so the older topic tests keep their meaning; `useQuesting.test.tsx` and `PluginConfigModal.test.tsx` were updated to the new defaults. Addendum, the same day (the owner ran the deployed build): `pq start` requested a Normal Find (the default difficulty was still Normal, kept from the plugin by E34/E45) for "Arkane Sewers / Glowing Cave", an area the Normal tables do not know, and sent nothing for 100 s. The shipped difficulty is now Elite (`pq request find elite`), Normal stays a choice; a Normal quest in an area the tables do not know still has no map route (Phase 10). The deployed build also has no menu item or window for the settings (the plugin's modal went with the plugin in Phase 3): the window is Phase 5 and the settings tabs Phase 6, both next.

- **A11 (2026-12-25, Phases 5 to 10 and 4A to 4B, built-as differences; minor, recorded together).** Original and built: (a) 5 and 6 were built together: one data-driven `QuestSettingsPanel` with `TAB_SETTINGS` in `questWindowModel.ts` serves the four settings tabs, instead of a TypesTab, RoutesTab, ShoppingTab and SafetyTab file each (the Run, Stats and the route check are their own components); (b) each setting saves at once (no Save button); (c) the Stats tab shows the same figures as `pq stats`, not the same text; (d) the window is its own modal, so there is no focus handback (OVERLAY-04); (e) 7.1 `planGemStop` takes one object, and the stop sends one counted `buy N blue` instead of one buy at a time (the game takes a count, and refuses a short purse whole); 7.2 the learned gem-store rooms are deferred (a route override of `gem_merchant` per home covers the store; the Shopping tab says whether the way is known); (f) 8.2 the Routes tab has a separate "Check a walk on the map" section with a choice of path, not a button on each path; 8.4 to 8.6 wait on the owner's recall room and the Shadow rooms the community map lacks; (g) 9.1 `glow.ts` was not built: the quest-item glow wording of Normal quests is not in the logs of the last weeks, so the Normal walk combs room by room by the map and takes the game's own "I see no <item> here." as the answer that the item is not in the room (`mapComb` in `questEngine.ts`); the old tables remain behind the setting `normalByMap` (default on, with the route guide) and when the map cannot be used; (h) new settings `normalByMap`, `gemBluePrice` and `gemMaxPerVisit`; (i) 4A.3: the profile is read by the window from its own store rather than carried in `QuestStatus`; the class catalog comes from `getClassCatalog` (cache first, the public list Autopilot uses) so a class is learned without Autopilot having been opened; the profile also keeps `classSeenAt`, to tell "seen at login" from "last known"; (j) 4B ran after the window phases so the fixes reached the owner first; `defaultsFor(race, input)` takes the race and ignores it today.
- **A12 (2026-12-25, requested by the owner, in a message while the plan was being built; significant: a phase is added, approved by the request).** Original: the gem stop sells what the after-pickup rule lists (`sell`) at the gem merchant and always sells, and a step has no room of its own. Changed: Phase 12 is added at the end: the sale can be turned into a vault put by a condition on what the shop holds or pays, and every step that acts in a place can name the room it must be done in. The owner's examples: the shop pays 150 gold at first and less as it fills; Shadow's vault is in the Chamber of Repose and `put flatware vault` is what is sent there; the wrong room does nothing for a shop or a vault. Wider impact: `CharacterPaths` gains a key (every home), the after-pickup rule gains an optional object, a new setting `stepRooms`, and the host gains `roomTitle()`. The final checks of Phase 11 run after Phase 12.

- **A13 (2026-12-25, final checks, minor).** Original: 11.4 names the showcase files `showcase_03_route-check.png` and `showcase_04_scope-switch.png`, and 11.S says doc-impact 0 unresolved. Built: the route check lives in the Routes tab, so the shots are `showcase_03_scope-switch.png` and `showcase_04_routes-tab.png`; `check-doc-impact` still lists findings, every one a file basename shared with other uncommitted work (unrelated change, recorded in test-results.md Phase 11), so "0 unresolved" is read as "0 findings that name a file of this item". Two react-hooks/react-refresh warnings remain in `AutoLevelingWizard.tsx` code that exists at HEAD. Wider impact: none.

- **A14 (2026-12-25, requested by the owner after testing the deployed tool; significant: a phase is added, approved by the request).** Original: the tool plays Normal and Elite Find quests and stops on any other type; the avoid list is "Elite areas to avoid" and applies to Elite steps only; the window is modal; the gate, portal and nexus are one "shortcuts" switch. Built: Phase 13 (13.14 to 13.16 were added by three later owner messages: the pull-down lists, "the route could not start", and the buff and alias order). Decisions taken from the request: (a) the avoid list applies to every quest type and is keyed `avoidAreas` (it was `avoidAreas` while only Elite quests used it; renamed on the owner's word that nothing was saved under it, so there is no migration); (b) a quest type the bot cannot place is cleared and asked for anew (counted as a bad quest) instead of stopping, and one resumed from `pq info` still stops; (c) the glittering stone container is a route setting beside the gate, portal and nexus switches; (d) route labels now say "task master". Wider impact: the Phase 11 and 12 final checks were re-run after Phase 13 (A13 still holds); the sign-off asked earlier was answered "Not yet testing" and is asked again.

- **A15 (2026-12-25, requested by the owner after a log review; significant: a phase is added, approved by the request).** Original: the gate waited a fixed 4 s; travel spells were judged by the bot's own on/off lines; the start alias was run without a word and not waited for; a refused step ended the quest walk. Built: Phase 14 as above. Decisions from the request: the map's room is one of many with the same title, so the nearest goal is the search (already the multi-goal search), and a map exit the game contradicts is walked around, not trusted; the game's affects store and the Autopilot lag helpers are reused instead of new bookkeeping. Wider impact: the route walker and service gain optional parts (a service without `blockExit` behaves as before), the Elite refused-move clear now follows only a walk that gave up.

- **A16 (2026-12-25, requested by the owner: "write a harness that can replay optimal quest executions and check the logs after future changes"; significant: a phase and a tool are added, approved by the request).** Original: the walker and route changes of A15 were proved by unit tests with invented rooms only. Built: Phase 15. Decisions: the harness builds on the existing locator replay (no second log parser) and on the real route search and the real client service and walker; scenarios hold ids and directions only so they may be committed; the baseline is a set of shares with a one-point tolerance. Wider impact: A15's exit-list pre-check is removed (the replay showed ten shut gates it would have misjudged); (the first version of this phase widened the route service's area margin after a blocked exit; that was wrong at world scale and is replaced by A17); `replay.ts` gained two optional hooks (no change to its counts).

- **A17 (2026-12-25, requested by the owner: "if it has a relatively low memory cost, we should probably cache way more route information, potentially strategically, by area and continent"; significant: a phase is added, approved by the request).** Original: the route search loaded area pages under a corridor of two area hops and a cap of 60 pages, and A16 widened the corridor after a refused exit to 12 hops. Measured on the real map that widening cannot work (182 pages for the forest way round, a 342-area corridor, 356 to 359 pages for a goal with no way) and was reverted. Built: Phase 16. Decisions: keep the exits, not the pages (a held area is a few small objects per room); fill it from every loaded page, warm the rest in the background nearest-first with pages not kept by the api, persist per area under the map version; the same `findRoute` runs over it, so avoid rules and costs cannot differ; titles stay in the pages. Wider impact: the api gains an optional argument; the background warm-up downloads every area page once per map version (about 3 MB compressed) and stores about 7 MB; a service built without `deps.skeleton` keeps a memory-only skeleton and never warms.

## Progress log

- 2026-12-23: plan written against enhancement/routing-questing @ 522b0ef2. Owner decisions in: engine standalone, tabbed window, tower fault split out, gem stop for every home, first version holds everything.
- 2026-12-23: owner asked (second answer at the implement question) for the quest system to be character aware: user defaults with per-character overrides, and questing based on the kingdom or clan, a best effort from the recall room for renegades and loners. Plan changed before any code: P3 layered, P6 added, W4 added, E46 to E52 added, a new Phase 4 (home from affiliation), later phases renumbered +1 (Phases 5 to 11), a scope switch (6.9), deferred box 11.8 for per-character statistics and cloud sync.
- 2026-12-23: owner asked to retire the questbot plugin in favour of the new quest system (answering the implement question). Plan changed before any code: no forwarder plugin; Phase 3 deletes it and adds `questCommands.ts` on the alias fallback; E44 and E45 added; R2 reworded.

- 2026-12-23: Phase 1 done. Data and helpers moved byte for byte into features/questing/; plugin 2396 to 1358 lines; typecheck, lint, 7420 tests green; new files at 100% coverage. Plan amendment A1 (pq info and the quest-again line) recorded in Phase 3.

- 2026-12-23: Phase 2 done. The state machine moved byte for byte into features/questing/questEngine.ts behind QuestHost (createQuestEngine); the plugin is a 204-line adapter; the 8 plugin test files ran unedited and green; 45 new engine tests. Amendments A2 (entry points and host shape) and A3 (the sender-class guard also reads the engine).

- 2026-12-23: Phase 3 done. The engine runs standalone: `useQuesting` binds it in `MainContainer` with its own listener keys and the `questing` emergency stopper; settings are in a user layer and a per-character layer (the old plugin record is read once and never written); typed `pq` words go through `questCommands`; `questbot.plugin.ts` is deleted. A start now asks `pq info` first (A5: the wording came from the logs, the owner's go), pause was dropped (A4), other deviations in A6. 449 suites, 7652 tests green; questing files at 97 to 100% statements, lint and typecheck clean.

- 2026-12-23: Phase 4 done. The home is resolved at every start: the character's choice, their clan then kingdom as the game named them at login, a guess from the recall room's kingdom for a renegade or loner, the user's default, else a refusal asking for a choice. Table approved by the owner (A7). 453 suites, 7730 tests green; typecheck and lint clean.

- 2026-12-23: owner asked for Autopilot to be tied to the character (class, race, level; last known class, else a default class) with connection/user defaults and a character overlay, and for the race and class defaults table to be captured as follow-up work. Phases 4A and 4B added after Phase 4 (A8); the table is a separate proposed item.

- 2026-12-25: owner asked for an audit of the last week of logs for Elite quests (the alias `request`, the Ivory Waste trophy room, quick clears, the clear backoff, shortcuts and failed gates, fly/pass door/invis, the cabinet in Jovar run in one burst, the flatware sold at the gem merchant). Eight log files read (counts only, `log-audit-2026-12-25.md`). Found and fixed at once: the game's new "PQ QUESTION x or PQ ASK x" hint was not recognised (4C.1 done, tests green). Phase 4C added with rows E61 to E71 and amendment A9; the rest of 4C is not built yet.

- 2026-12-25: Phase 4C built: the clear ledger and the 1 s re-request, the avoid list, travel buffs, the movement guard, the after-pickup rules with the sale at the gem merchant, `returnByRecall`, the shortcut, the logged Shadow walks; amendment A10. Exit gate in `test-results.md`. 4C.10 (the owner's replay on the real game) stays deferred.

- 2026-12-25: Phases 4A and 4B built: the character profile (level, class, race, last known class) feeds the window and the Autopilot wizard, which keeps its defaults on the connection and user with the character on top; amendment A11. Playwright 6/6 for the wizard.
- 2026-12-25: Phases 5 to 10 built together: the Quest window (Game > Quest...), the schema driven settings tabs, the gem stop for every home, the route check on the map, the pickup guard and the map comb for Normal quests; amendment A11 lists the differences and the deferred boxes.
- 2026-12-25: owner asked for the flatware to go to the vault when the shop price falls, and for a room for every step. Phase 12 added (A12) and built: stepRooms, the sale decision, the vault trip; the vault route of each home is the owner's to supply.
- 2026-12-25: Phase 11 run after Phase 12: full suite 478 suites, 8176 tests green, build, typecheck, scss tokens OK; game-client deployed three times (game-server untouched); Playwright 25/25; four showcase shots; amendment A13.

- 2026-12-25: owner tested and sent eleven points (non-modal window, remembered open state, quests placed by the map with a clear when they cannot be, area checklist, backoff on, task master to gem store route, gate/portal/nexus with a glittering stone, terse help, travel spells as commands with a shared ability list, "Areas to avoid" for every type). Phase 13 added (A14) and built; full suite green, game-client deployed, Playwright 33/33.
- 2026-12-25: owner asked why the margin was 12 areas and whether to cache more. Measured: 12 was a guess and wrong at world scale (reverted); built the route skeleton (Phase 16, A17).

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/game/quest-tool.md) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
