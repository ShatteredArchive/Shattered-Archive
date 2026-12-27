# Scope: A Quest tool beside Autopilot with a categorized management UI, an up-to-date Shadow route, a configurable gem store stop, and the Eclipse tower map fix

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-23
Data classification of this work: personal (the evidence is the owner's game logs, which hold character names; nothing personal is written into the item) (rules: docs/standards/data-classification.md, DRAFT: the document still says "owner to confirm", and this scope follows it as written)

## What the work is

Four things the owner asked for together: (1) a Quest tool of its own, a Game-menu item with a window and an engine beside Autopilot, with the
quest features and settings grouped in categories; (2) a review of the Shadow home route so it is current; (3) the gem store stop, with a
configurable gold threshold; (4) a fix for the map breaking at the base of the Eclipse tower. The owner's logs hold a number of performed quests
as evidence. After scoping the owner decided to split (4) into its own bug item; this scope keeps (1) to (3).

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client/src/features/plugins/core-plugins/questbot.plugin.ts` (2395 lines) | The whole quest bot today: home paths, the walk, the comb, the Elite flow, gem and egg steps, stats, 12 `pq` verbs. Becomes the thin start/stop alias, and its logic moves to an engine | change | `questbot.plugin.ts:244` (`HOME_PATHS`), `:1814` (`completeQuestAndRest`), `:2055` (`configSchema` defaults) |
| New Quest engine and window (beside `features/autoleveling/`, `components/AutoLevelingWizard.tsx`) | The tool itself: engine, window, categories | new | Autopilot's engine is `features/autoleveling/autoleveling-engine.ts` (3536 lines); its window is `components/AutoLevelingWizard.tsx` (867 lines) with step components in `components/wizard/` |
| `apps/game-client/src/components/MainMenuBar.tsx`, `pages/MainContainer.tsx` | A "Quest…" item in the Game menu next to "Autopilot…", and the state that opens the window | change | `MainMenuBar.tsx:255` (`Autopilot…`), `MainContainer.tsx:240,253,401,422,487` (open state, handler, props, modal) |
| `features/plugins/core-plugins/questbot-routes.ts`, `routeOverrides.ts`, `components/PluginRoutesField.tsx` | Editable route overrides (`pq route`, the config editor) kept as fallbacks; the new window would need to edit them | change | `questbot-routes.ts` (125 lines), `PluginRoutesField.test.tsx:26` |
| `questbot-stats-idb.ts` (258 lines) | Saved quest statistics (what happens to them when the plugin becomes an alias) | change or keep | `questbot-stats-idb.ts` |
| Shadow home paths (`shadowHallFromRecall`, `shadowHallExitToRecall`, `shadowQuestMasterFromRecall`, `shadowQuestMasterToPortalRoom`, `eclipseTowerEntranceToResting`) | The route under review | change | `questbot.plugin.ts:205-242`, `:526-545`; test `questbot.plugin.shadowPaths.test.ts` |
| Gem step: `gem_merchant` path, `gemGoldThreshold`, `gemPouch` | The gem store stop and its threshold | change | `questbot.plugin.ts:1814-1832` (`completeQuestAndRest`), `:2106-2112` (the setting) |
| `apps/game-client/src/features/worldmap/` (`position/`, `route/`, `localWorld.ts`) | Where the map "breaks" at the Eclipse tower: the room locator and the route layer | change (once the cause is known) | `worldmap/position/positionService.ts`, `roomVariants.ts`, `docs/shattered-maps/locating.md` |
| Map data for the Eclipse Tower area (`apps/web-server/src/offline/continents/Arkania/areas.json`, the maps service) | The rooms the tower entrance is matched against | unknown until the cause is found | `areas.json` lists the area "Eclipse Tower" and "Eclipse Clan Hall"; the seed file `apps/shattered-maps-client/seed_data/mapdoc.json` holds 176 rooms and none in either area |
| `route/questGuide.ts`, `questLine.ts`, `questMaster.ts`, `features/questWalk.ts`, `features/questMasterPath.ts` | The route-side pieces the engine would use (the bridge, the quest master path, the step and hint parsing) | change | built by the 2026-12-17 item, phases 1 to 12 |
| Mobile copy `shatteredarchive-mobile/dsl-client/features/scripts/plugins/questbot.plugin.ts` | Holds the same route arrays; web first | later | 691 lines against 2395 on the web, so the two have already diverged |
| Docs | `docs/game/questbot.md`, `docs/game/autopilot.md` (the reference for a tool page), `docs/shattered-maps/route-guide.md`, the user guide and `ScriptingHelpModal.tsx` (the Quest Bot section at `:1051`, `:1833`), `core-plugins/.annotated`, `worldmap/.ai-context` | change | `docs/game/questbot.md:166` lists the settings |

## Stakeholders

- **Players of the game client** who run task master quests: the Quest window and menu item, the Shadow route, the gem stop and the map at the tower.
- **The owner:** plays the quests, supplies the logs, decides what the categories are, and signs off.
- **Players on the Shadow home** specifically: the route and the tower.
- **Mobile players:** the copy comes after the web; the gap between the two files already exists.
- **Documentation readers** (developers and players): questbot.md, the user guide and the plugin help text must follow the move from plugin to tool.
- **The map data owners / the maps service:** if the Eclipse tower fault is in the map data and not in the client.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| The owner's game logs (quest lines, route walks, tower entrance) | Personal | Read, as counts and scrubbed forms only | None stored; reading them needs the owner's go, and no line is quoted with names |
| Quest bot settings, route overrides, saved quest statistics (QP, gold, durations) | Internal | Read/Write/Store (local browser storage) | Move or stay on the same keys when the plugin becomes an alias (unknown) |
| Gold amount seen in the game's prompt | Internal | Read | New use: a number the engine compares to a threshold; nothing sent or logged beyond today's debug line |
| Room ids and counts on the map (learned quest givers, recall room) | Internal | Read/Write/Store | Unchanged by this item |
| Map room and area data for the Eclipse Tower | Public (game data) | Read, possibly Write if a map correction is needed | Unknown until the cause is found |

Added after scoping (decision 4):

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| The character's name as the key of its settings layer (`<connection>::<name>`) | Personal | Read/Write/Store in the browser only | The same key `characterStore.ts` already uses for other per-character data; nothing sent, nothing logged, never in a doc or a screenshot of the item |
| The character's kingdom and clan from the login data | Personal (it profiles a player) | Read, held in memory for the session | Not stored; cleared at the quit line, a drop and a new login (plan E47) |

No change moves data to a higher class. The one thing to watch is the evidence: logs are Personal and nothing from them goes into the item folder as a value.

## Inputs for sizing

Not sized: that is for a human. Counted facts:

- Files in `core-plugins/` named for questbot: 11 (the plugin, `questbot-routes.ts`, `questbot-stats-idb.ts`, and 8 test files). Command: `ls core-plugins/questbot*`.
- Questbot plugin: 2395 lines; settings in its `configSchema` start at `:2055`; 13 `key:` entries counted between lines 2055 and 2300; 12 distinct `pq` verbs found by grep (`start`, `stop`, `status`, `stats`, `route`, `debug`, `request`, `info`, `complete`, `buy`, `clear`, `areas`).
- Home locations in `HOME_PATHS`: 5 (`wargar`, `thaxanos`, `shadow`, `darkonin`, `verm`); `gem_merchant` is non-empty for 1 of them (`shadow`, `:544`) and `[]` for the others.
- Autopilot reference: 35 non-test files in `features/autoleveling/`, an engine of 3536 lines, a window of 867 lines with 13 non-test files in `components/wizard/`; 1 menu item, 1 open-state handler and 1 modal in `MainContainer.tsx`.
- Tests that exist around the quest bot: 8 plugin test files, `PluginRoutesField.test.tsx`, `useRoute.test.tsx`, and the route-side tests in `worldmap/route/` (`questGuide`, `questLine`, `questMaster`, `questGivers`). None exist for a Quest window or a Quest engine.
- Repos touched: 1 now (`ShatteredArchive`), 2 with the mobile copy.
- Storage: saved statistics in `questbot-stats-idb.ts` (IndexedDB), settings through `plugin-config`, route overrides through `routeOverrides.ts`.
- Deploy surface: none found for the web client work (no Dockerfile, compose or nginx file in the areas above); a map data correction, if needed, would go through the maps service.
- Unknowns listed below: 9.

## Dependencies and order

- The first slice of the 2026-12-17 item (route back to the task master, Elite Find in the plugin, the `questWalk` bridge) is built and is the base: its 12 phases are checked and wait for the owner's sign-off. This item builds on that code, so its sign-off or acceptance comes first.
- The Eclipse tower fault should be understood (reproduced with a captured view of the rooms) before anything is built for it; the Shadow route review needs a look at the logs from the owner.
- The categories of the window cannot be fixed until the owner says which features it manages (Unknown 1).
- The original 2026-12-06 decisions (own window plus an engine, the plugin as a thin alias) stand.

## Risks and unknowns

1. **The categories.** Which settings and features the window manages and how they are grouped is not decided. Autopilot's window is built as a step-by-step wizard (`AreaStep`, `CombatStep`, `RestStep`, `TargetsStep`, `WeightStep`, `ReviewStep`), which may or may not be the shape wanted here.
2. **How much of the Autopilot engine is shared.** Which parts are tied to fighting (`autoleveling-engine.ts` has fight, assist, riding and cast-window tests) and which are general (steps, lag, emergency stop, rest) is not established.
3. **The gem threshold is already configurable, and the figure differs from the owner's.** `gemGoldThreshold` exists as a text setting with default 600, not 550 (`questbot.plugin.ts:2061`, `:2106-2112`, and `docs/game/questbot.md:166`). It decides whether the step runs, and the step sends one `buy blue` (`:544`), so the item's "550 gold = buy a blue" may describe the game's price while the code compares gold to a visit threshold. What the owner wants changed is for scoping to confirm (decision below).
4. **The gem store exists for one home only, and its path may be a copy.** The path is named `gemMerchantFromVermTaskMaster` and is used for `shadow` (`:243-244`, `:544`); the `verm` home itself has an empty `gem_merchant` (`:691`). Whether the walk from the Shadow quest master room reaches a gem store is not verified in this scope.
5. **The Shadow route was last checked against the logs on 2026-12-06** (the test comment at `questbot.plugin.shadowPaths.test.ts:1-3`). What changed since, and which step sends the player the wrong way, is not known. The earlier item noted a wrong-way walk with no log, probably the position locator rather than the pathfinder, unconfirmed. The fault may be in the hand-written arrays, in the router, or in the locator.
6. **The Eclipse tower fault has no reproduction.** The community map does not have these rooms in its seed (`docs/shattered-maps/verification.md:94-95` names Eclipse Tower, Eclipse Tower Gateway and Chamber of Repose among the most-viewed rooms Azah's map lacks), and `docs/userscripts/room-hints/hidden-rooms.json` lists "common room of eclipse tower" and "eclipse tower" as hidden-room names. Whether the break is a missing room, a look-alike room, a hidden room or a link the map lacks is not known. The plugin itself walks the tower with fixed steps (`open west`, `w`, `u`, `enter mirror`, `:207`), so it is not affected the way the map is.
7. **Existing plugin settings, route overrides and saved statistics** when the plugin becomes an alias: whether they move, are read in place, or are migrated is not decided.
8. **One walker at a time.** The quest tool, the route guide plugin and Autopilot can each want to walk; the emergency stop and the automation start gate must cover the new engine. The gates are kept as they are today.
9. **A wrong assumption about "the Shadow route"**: if the wrong-direction fault is in the map router and not the plugin arrays, fixing the arrays will not change what the owner sees.

Data-classification flag: none moves data up a class. Evidence from logs stays counted or scrubbed.

## Out of scope

- Changing the gates (automation start gate, emergency stop, combat stop with a 30 second resume, three failed attempts stop the bot).
- Other quest types and difficulties beyond Elite Find until their steps have been seen (the first item's decision D1); the window may leave room for them.
- The mobile copy in the first step.
- Changes to the game's rules, or to the router's search (the router items own those).
- Reading the owner's game logs without the owner's go.
- Making a new feature of the egg or bee steps beyond placing their existing settings in the window.

## Decisions recorded (2026-12-23, owner)

1. **Eclipse tower map fault: split out.** It becomes its own bug item. This item keeps the Shadow route review. The tower rows in *Affected areas* (the `worldmap/` locator and route layer, and the Eclipse Tower map data) and Unknown 6 belong to that bug item; they stay listed here only so the split is visible. Consequence recorded: the Quest window work does not wait on the map investigation.
2. **Gem stop: make it work for every home.** Each of the five homes gets a gem store stop with its own path, and the gold threshold is configurable per the owner's request (the setting exists today as `gemGoldThreshold`, default 600). Consequence recorded: a verified path to a gem store is needed for the four homes without one (`wargar`, `thaxanos`, `darkonin`, `verm`), and the Shadow path, named for the Verm task master, is to be verified (Unknown 4). The owner's 550 gold per blue is to be kept as a number the owner can change; whether it is the threshold, the price, or both is for the tech plan to settle with the owner (Unknown 3).
3. **First version: everything.** Quoted: "Everything, and when the colored [route] message is seen with the pq prompts automatically handle the work to get to the item and get it". Read as: the window holds all existing settings in categories, the Elite Find flow as a first-class mode, the glowing-item trigger and nearest-first combing, and the quest bot acts on the coloured quest step and hint lines it sees (the yellow `PQ <verb> <target>` span and the step lines) by walking to the step's room and sending the hinted command, then collecting the item, without the player typing each step. Consequence recorded: this is the widest option; it carries Unknowns 1, 2 and 8, and one more (Unknown 10).

4. **Plugin retired; character aware (owner, 2026-12-23, at the tech-plan hand-over).** The questbot plugin is retired in favour of the new quest system (not left as an alias). The system is character aware: the player sets defaults for themselves as a user, with per-character overrides, and questing starts from the character's kingdom or clan, with renegades and loners established as a best effort from their recall room. These widen the scope by: the settings storage (two layers), the character identity (`features/character/characterStore.ts`), the login data (`kingdom`, `clan`), the recall tracker and the map's area facts, and the removal of the plugin from the registry. The settings keyed by a character name are Personal data kept in the browser only (no new place stored, no sync).

Added by this decision:

10. **Acting on the coloured message without a typed command.** The route feature never sends anything to the game by itself (RUNLOOP-14), and the 2026-12-17 plan satisfied that by having the player type `pq start` once, after which the bot plays the steps. Whether "automatically" means the same (one `pq start`, then each step by itself), or acts when the coloured lines appear with no `pq start`, is not stated. The second reading would remove the typed command that today starts every automated walk, and the start gate (`mayStartAutomation()`) and the emergency stop would need to cover it. The tech plan must settle this with the owner before building. Also unknown: which "[route]" message the owner means; the route window's text and the quest master's coloured step line are both candidates.
