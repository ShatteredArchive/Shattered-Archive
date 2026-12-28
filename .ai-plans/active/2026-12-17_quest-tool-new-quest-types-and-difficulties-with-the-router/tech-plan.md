# Tech plan: Quest tool, first slice: the route goes back to the nearest task master after the pickup

Item: item.md · Scope: scope.md · Planned against: release/dev @ c31f2df6 · Date: 2026-12-17
Standards: docs/standards/typescript.md (types, async and state, testing, naming) · Data classification: Personal work data (the owner's logs) but nothing in this slice reads a log in the shipped code or stores Personal data (room ids only, no character name)
Edge-case catalog: docs/standards/edge-cases/world-map-identity.md, automation-run-loops.md, persisted-settings-and-defaults.md, game-data-privacy.md · Classifiers added (user-approved): none

## Goal

After the player picks up the quest item, the route window shows the way to the nearest task master: the destination holds every quest-giving room the client knows (rooms where a task master gave the player a quest, and the room found by following the quest bot plugin's own quest master path from the recall room), and the route takes the nearest. When no room is known, one line in the terminal gives the plugin's path in words instead. Nothing walks by itself.

## Out of scope

- The new quest types, difficulties and steps, the quest line forms for them, the log job that counts them, and the Quest tool window and engine (the item's later slices; scope.md decisions 1 and 2).
- Any change to the plugin's own walking, commands or settings.
- The mobile copy (web first).
- The game's own line for binding a recall point (see risk R4): it is not in the logs.

## Decisions (2026-12-17, owner; recorded as A1)

1. The plugin's quest master path is used (scope.md decision 3). It starts at the recall room, which the map does not know, so the recall room is learned from the player's own `recall` (the next sure arrival after a sent `recall`).
2. The client also learns from where quests were given, and keeps a list: there are several task masters and some are closer than others. The destination is all of them and the route takes the nearest.
3. A recall point can be rebound. The owner asked for the logs to be searched near `bind`; that search is recorded in R4.

## Workflows (before and after)

### W1 — The quest item is picked up      changed by: Phases 3, 4, 5
Before  (`questGuide.ts:88-91` `onLine`, `:82-86` `endQuestRoute`)
```mermaid
flowchart TD
  A["Line: You get the quest item (questLine.ts:42)"] --> B["endQuestRoute: abort a lookup, clear a destination whose source is quest"]
  B --> C["Route window has no destination: the player is left without a route home"]
```
After
```mermaid
flowchart TD
  A["Line: You get the quest item"] --> B["endQuestRoute: abort a lookup, clear the quest destination"]
  B --> C{"NEW: Guide me for quests on?"}
  C -->|"no"| Z["As today: nothing set"]
  C -->|"yes"| D["NEW: goals = usable quest-giving rooms, plus the room found from the plugin path and the recall room"]
  D --> E{"NEW: any goal?"}
  E -->|"yes"| F["NEW: destination = all goals, source quest-master, route window shown, the route takes the nearest"]
  E -->|"no"| G["NEW: one terminal line: recall, then the plugin path in words"]
  F --> H["Hand-in or congratulation clears it (existing line check)"]
```

### W2 — Where the quest-giving rooms come from      changed by: Phases 1, 2, 3
Before  (`questbot.plugin.ts:1545` `turnIn` walks `paths.quest_master` after `recall`; nothing else can read it, and no room is remembered)
```mermaid
flowchart TD
  A["turnIn: send ~ and recall"] --> B["walk paths.quest_master (getPaths: home, overrides)"]
  B --> C["pq complete"]
```
After
```mermaid
flowchart TD
  A["Plugin sees its first event"] --> B["NEW: registers a provider of the quest master directions"]
  C["recall sent"] --> D["NEW: tracker remembers the next sure arrival as the recall room"]
  X["bind sent"] --> Y["NEW: tracker forgets the recall room"]
  Q["Quest master says the quest line while the position is sure"] --> R["NEW: store keeps the room with a count and the last day seen"]
  P["Pickup"] --> F["NEW: follow the provider directions from the recall room"]
  B --> F
  D --> F
  F --> R2["NEW: the found room is kept in the same list"]
```

### W8 — The quest bot walks to a quest spot and acts there      changed by: Phases 10, 11, 12
Before  (`questbot.plugin.ts:1344` `requestQuest`, `:1492` `navigateToArea`, `:1556` `turnIn`: fixed command lists, a Normal quest only)
```mermaid
flowchart TD
  S["pq start typed"] --> Q["send pq request find"]
  Q --> A["read the item and the area line"]
  A --> N["walk the configured start path and comb steps, sending get all.keyword"]
  N --> P["pickup line from the PICKUP_PATTERNS list"]
  P --> T["recall, walk paths.quest_master, pq complete"]
```
After   (NEW and CHANGED steps marked; the Normal flow is the same as before)
```mermaid
flowchart TD
  S["pq start typed"] --> Q["CHANGED: send pq request find, plus elite when chosen"]
  Q --> K{"Which quest line?"}
  K -->|Normal Find| A["unchanged Normal flow"]
  K -->|Elite Find| E["NEW: the guide sets the step as the destination"]
  K -->|other type or difficulty| X["NEW: stop with one line, send nothing more"]
  E --> W["NEW: start the route walk through the bridge"]
  W --> H{"Hint seen at the spot?"}
  H -->|no| W2["NEW: next room of the step not yet visited, else stop"]
  H -->|yes| C["NEW: send the hinted command once"]
  C --> L{"Next step line, uncover line or timeout"}
  L -->|step line| E
  L -->|uncover line| G["NEW: get all.keyword, pickup read with isQuestItemPickup"]
  L -->|timeout| X
  G --> R["CHANGED: walk to the task master through the bridge, else the old recall path"]
  R --> D["pq complete"]
```

## Standards applied

- **TypeScript** (`docs/standards/typescript.md`): new modules camelCase beside the code they serve; pure functions with injected dependencies (the style of `questLine.ts`, `gateDetect.ts`, `gateRecords.ts`); no new `any`; listeners return their release; stored values are validated on read (`isRecord` in `gateRecords.ts:40`); tests co-located, every added branch and error path executed. Enforced by `eslint.config.mjs`, prettier, review.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/game-client/src/features/questMasterPath.ts` (new) | - | - | `setQuestMasterPathProvider(fn)` and `questMasterPath(): { home: string; directions: string[] } \| null`; one module-level provider, replaced by the latest registration; pure `directionsOf(commands)` keeps directions and drops `open <direction>`, and returns null when any other command is in the list | 1 |
| `apps/game-client/src/features/plugins/core-plugins/questbot.plugin.ts` | 1868, 1286-1290, 163 | `onEvent` (raw-data check at `:1930`), `getPaths` (home from `getConfig().homeLocation`, default `wargar`, `:1287`), `HOME_LABELS` | on the first event, register the provider: `getPaths(api)`, the configured home, `HOME_LABELS[home]`, `directionsOf(paths.quest_master)` | 1 |
| `apps/game-client/src/features/worldmap/route/questMaster.ts` (new) | - | - | `followDirections(graph, startRoomId, directions, signal)` over `RouteGraph.expand` (`services/shattered-maps-core/src/route/graph.ts:57`): per step the one confirmed or candidate edge with that `dir`, none for `unknown-target` or `conflict` links (MAPID-06), null when a step has no such edge or a room is unmapped; and `createRecallTracker({ position })`: listens to `shatteredarchive:command-sent` (as `gateDetect.ts:161`) for `recall` (remember the next `status === 'located'` arrival within 15 s) and for a first word `bind` (forget), and drops it on session down (`subscribeSession`, as `gateDetect.ts:169`) | 2 |
| `apps/game-client/src/features/worldmap/route/questGivers.ts` (new) | - | - | the list of quest-giving rooms per world, stored through `KvStore` like `createGateStore` (`gateRecords.ts:61`): entries `{ roomId, count, lastSeen }`, validated on read, at most 20 (the lowest count, then the oldest, leaves first), `usable(now)` = entries seen within 180 days; `learn(roomId, now)` raises the count; `createQuestGiverLearner({ position, store })` records the player's room when a quest master's quest line arrives and the position is `located` | 3 |
| `apps/game-client/src/features/worldmap/route/questLine.ts` | 8-23 | `SAID`, `parseQuestLine` | export `isQuestGiven(line)`: true only for the quest master's own speech (the `SAID` form), not the speakerless `pq info` form | 3 |
| `apps/game-client/src/features/worldmap/useWorldMap.ts` (and `pages/MainContainer.tsx`, amended: see A2) | 128-138, 166-177 | `sharedQuestGuide`, `sharedGateDetector` | `sharedRecallTracker()` and `sharedQuestGivers()` plus the learner, bound for the app's whole life like the gate detector; the quest guide gets the tracker, the store and the route graph factory | 2, 3, 4 |
| `apps/game-client/src/features/worldmap/route/destination.ts` | 7, 21 | `DestinationSource`, `SOURCES` | add `'quest-master'` | 4 |
| `apps/game-client/src/features/worldmap/route/questGuide.ts` | 82-91, 20-28 | `endQuestRoute`, `onLine`, `QuestGuideDeps` | after the pickup branch of `onLine`, when `guideQuests` is on: the goals are the usable givers plus the room followed from the recall room (which is also learned into the list); set the `quest-master` destination labelled "Quest master" and `deps.show()`; with no goal echo one line with the path in words; hand-in also clears a `quest-master` destination; a new quest line replaces it | 4 |
| tests: `questMasterPath.test.ts`, `questMaster.test.ts`, `questGivers.test.ts` (new), `questLine.test.ts`, `questGuide.test.ts`, `destination.test.ts`, `questbot.plugin.routes.test.ts` | - | - | see the phases | 1 to 4 |
| `docs/game/questbot.md`, `docs/shattered-maps/route-guide.md`, `docs/shattered-maps/user-guide.md:236`, indexes `plugins/core-plugins/.annotated`, `worldmap/.ai-context` | - | - | document the shared path, the recall room, the quest-giver list, the destination | 1 to 5 |

Documentation impact (`node scripts/check-doc-impact.mjs --files <the client files>`): 21 docs list because file names such as `destination.ts` are common words; the ones that describe this behaviour are `docs/game/questbot.md`, `docs/shattered-maps/route-guide.md` and `user-guide.md` (rows above); the rest are "checked, no change" in Phase 5. Developer docs: `docs/game/questbot.md`, `route-guide.md` (both exist). End-user doc: `user-guide.md` (exists). No new feature doc.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | MAPID-02 | A room is learned (recall room or quest-giving room) from a position the locator is not sure of | Only a `located` arrival counts; an unsure one is ignored | Phase 2 tracker test, Phase 3 learner test |
| E2 | MAPID-06 | A step of the path leads over a link marked unknown-target or conflict, or into an unmapped room | The follow gives no room; the other goals still stand | Phase 2 |
| E3 | - | No goal at all (no giver learned, no recall seen) | One terminal line: recall, then the plugin path in words, and that typing recall once lets the route find the room; no destination | Phase 4 |
| E4 | - | The plugin has not shared a path, or its commands are not all directions (`stand`, a spell, `enter mirror`) | The provider gives null: that source adds no goal; learned givers still count | Phase 1, Phase 4 |
| E5 | - | The path has `open <direction>` (the Shadow route) | The open is skipped; the direction after it is followed | Phase 1 and 2 |
| E6 | - | All five homes' `quest_master` lists | A test reads every home's list and asserts directions and `open <direction>` only, so a new home with a spell in it fails a test, not a player | Phase 1 |
| E7 | RUNLOOP-14 | The pickup line sets a destination | Nothing is sent to the game: no send event during the whole flow; walking needs the player's Walk | Phase 4 |
| E8 | - | "Guide me for quests" is off | The quest destination is still cleared at pickup (as today); no quest-master one is set; the list is still learned (it only records rooms) | Phase 3 and 4 |
| E9 | - | The player edited the route with `pq route set` | The provider returns the edited path | Phase 1 |
| E10 | - | The home was never chosen (the plugin defaults to `wargar`, `questbot.plugin.ts:1287`) | The followed room is only one goal among the learned ones, so a wrong default adds a far goal at most; the nearest wins | Phase 4 |
| E11 | - | A new quest line arrives while the quest-master destination is set, or the hand-in or congratulation line arrives | New quest line: the quest destination replaces it; hand-in: it is cleared | Phase 4 |
| E12 | - | The session goes down between the recall and the pickup | The remembered recall room is dropped | Phase 2 |
| E13 | PRIVNAME-01 | Tests, docs and the item folder | Invented room titles and lines only; no character name; the list holds room ids, counts and dates only | Phase 5 grep |
| E14 | MAPID-08 | The quest-giver list is a fact learned from play and stored | Each entry carries a count and the last day seen; an entry unseen for 180 days is not used as a goal (kept until evicted); the count only rises on a sure position; one stray entry cannot delete another; at most 20 entries | Phase 3 |
| E15 | - | A task master is moved or its room is rebuilt, or the quest line is heard in a room that is not a task master | The wrong room costs one far goal at most (the nearest wins) and fades after 180 days; learning only on the quest master's own speech (`isQuestGiven`) | Phase 3 |
| E18 | MAPID-02 | The game confirms a bind while the locator is not sure where the player is | Nothing is learned and the old recall room is dropped | Phase 6, questMaster.test.ts |
| E19 | - | Another player or a line the page wrote carries the same words | Only the whole line counts and script payloads are skipped | Phase 6, questLine.test.ts and questMaster.test.ts |
| E20 | - | The line arrives in pieces, with colour codes or a prompt in front, or the connection closes in the middle | Read whole once complete, never from a half line | Phase 6, questMaster.test.ts |
| E21 | - | A bind that fails, or a different world | The failing line is not known, so nothing new is learned, and the room is only given back for the world it was learned in | Phase 6, questMaster.test.ts |
| E22 | - | Elite quest (15 of 19 in the evening's log): no place line, only the stolen-item speech | The speech is a giving: the room is learned; the two lines of a Normal quest count once | Phase 7, questLine.test.ts and questGivers.test.ts |
| E23 | - | A Normal quest is given, cleared with pq clear, and an Elite quest follows with no place line | The old destination is dropped at "Quest cleared." and at the next stolen-item speech; a chosen destination stays | Phase 7, questGuide.test.ts |
| E24 | MAPID-12 | The game sends the room again after a command, before or instead of the recall arrival | An arrival counts only in a room other than the one recall was typed in; the wait goes on until the window ends | Phase 7, questMaster.test.ts |
| E25 | - | The Return line's room title holds the word "in" (the title and the room are split on it) | Every split is tried against the map in order, the first room the map has wins | Phase 8, questLine.test.ts and questGuide.test.ts |
| E26 | MAPID-06 | The Return line names an area or room the map does not have, or the map cannot be read | No room is kept and nothing is said; the recall path and the learned rooms are used as before | Phase 8, questGuide.test.ts |
| E27 | - | The line is from an earlier quest | It is forgotten at a new quest (the stolen-item speech), `Quest cleared.`, the hand-in and a closed connection, so an old task master is never the way back of the next quest | Phase 8, questGuide.test.ts |
| E28 | MAPID-08 | `pq info` is typed many times in one quest | The room is written into the giver list once per quest, never once per `pq info` | Phase 8, questGuide.test.ts |
| E29 | - | A step line's room title holds the word "in" | Every reading is tried against the map, in order, as the place line's are | Phase 9, questLine.test.ts and questGuide.test.ts |
| E30 | - | Several rooms of the area have the step's title (the log has rooms of one title in one area for all three steps) | All of them are goals and the route takes the nearest; the yellow hint, which shows only at the real spot, is what tells the player which one | Phase 9, questGuide.test.ts |
| E31 | - | The hint is printed again at every look or entry | It is said once per step, not once per print | Phase 9, questGuide.test.ts |
| E32 | - | The game's help text and other chat name `PQ <verb>` | Only the yellow span at the end of a line is a hint; help text, a player quoting it and a line that only has the words do not match | Phase 9, questLine.test.ts |
| E33 | - | "Guide me for quests" is off | No destination from a step, no hint line, no label change | Phase 9, questGuide.test.ts |
| E34 | - | A character whose saved settings have no difficulty (every existing one) | The bot asks for a Normal quest exactly as before: same command, same states, same walks | Phase 11, questbot.plugin.routes.test.ts (the existing cases stay green, plus one with the key missing) |
| E35 | RUNLOOP-14 | Guide me for quests is on and an Elite step line or hint is read while the bot is NOT running | Nothing is sent and no walk starts; only the typed `pq start` lets the bot use the walker | Phase 11, a test that feeds the step and the hint with the bot idle and asserts nothing reached the send event; a second that the started bot sends |
| E36 | RUNLOOP-07 | Emergency stop, a PK interrupt, `pq stop` or a lost connection while a step walk or a wait is running | The walk ends first, then the bot; no command is sent after it, no timer is left | Phase 11, tests per stop path |
| E37 | MAPID-02 | The route walk ends at a room that has the step's title but is not the spot (E30: several rooms share a title) | No hint, no command; the bot waits for the hint a short time, then walks to the next room of the step it has not visited; when all are visited it stops with one line | Phase 11, a test with three same-titled rooms where only the third shows the hint |
| E38 | RUNLOOP-11 | The hint is printed before the walk reports its arrival, or after it | The command is sent once, when both have happened or when the hint alone is seen in a room the walk was heading to; never twice for one step | Phase 11, both orders |
| E39 | - | The step command is sent and the game does not answer with the next step line, the uncover line or the pickup line | The command is never resent; after a wait the bot stops with a line saying which step stalled | Phase 11, fake timers |
| E40 | - | `Quest cleared.`, a new quest line, or time running out ends the quest during the steps | The steps and the walk are dropped; the existing retry rules (questAttemptCount) take over | Phase 11, test |
| E41 | - | A quest type or difficulty whose steps were never seen (Hunt, Bounty, Recover, Exterminate, Rescue, Investigate; Easy, Hard) | The bot does not guess: it stops with a line naming the type and difficulty it read; nothing is sent beyond the request | Phase 11, test with an unknown Normal-or-Elite line; **owner decision D1** |
| E42 | - | The quest item is one the plugin has no pickup line for (4 of the night's items) | The pickup is the guide's `isQuestItemPickup(line, item)`, which reads the item from the stolen-item speech; the list `PICKUP_PATTERNS` stays only as the old comb flow's fallback | Phase 11, test per item of the log |
| E43 | MAPID-06 | The way to a step or back crosses a link the map has not confirmed, or has no route | The walk is not started; one line says which step has no route; the bot stops (it cannot walk blind in Elite mode) | Phase 11/12, test |
| E44 | - | The way back: the Return room is known (Phase 8) or only a learned giver exists | The walk goes to the Return room, else the nearest learned giver, else the old recall plus `paths.quest_master` walk; `pq complete` is sent only when the hand-in room is where the player stands or the old walk finished | Phase 12, tests per source |
| E45 | - | Guide me for quests is off when the bot is asked to run Elite | The bot says so in one line and does not start the Elite flow (it would have no destination) | Phase 11, test; **owner decision D2** |
| E16 | - | The recall point is rebound | A sent `bind` forgets the recall room; every later `recall` replaces it, so a stale room lives only until the next recall; the path-found room is a goal, never the only one | Phase 2 |
| E17 | SETTINGS-04 | The stored list arrives from storage that was edited or damaged | Validated on read: a bad entry is dropped, a non-array gives an empty list | Phase 3 |

Classifiers not applicable: MAPID-01 (no observed rooms become map facts), MAPID-03 (no position rule changes), MAPID-04 (the quest-giving room is not recorded as visited), MAPID-05 (no paged filter), MAPID-07 (recall is not added to a path search; it only supplies a start room for following a fixed path), MAPID-09 (the locator is not changed), MAPID-10 and MAPID-11 (no diagnosis, no log-learned rule in the shipped code: the list is learned from the player's own play), RUNLOOP-01 to 05, 07 to 13 (no run loop, timer or sender is added: the 15 s window is a timestamp compare), RUNLOOP-06 (no new sender), SETTINGS-01 to 03 and 05 to 09 (no setting is added: it uses the existing `guideQuests`), PRIVNAME-02 (nothing moves from another repository).

## Verification toolbox

- Typecheck: `pnpm typecheck`. Lint: `pnpm exec eslint --max-warnings=0 <changed files>`. Build: `pnpm --filter game-client build`.
- Tests: `pnpm --filter game-client test` (never bare jest; the whole suite runs, `-- <pattern>` does not narrow it).
- Coverage: `pnpm --filter game-client test --coverage --collectCoverageFrom=apps/game-client/src/<changed file>` (one flag per file, full relative path).
- UI check (Phase 4): a Playwright script `playwright/quest-master.mjs` modelled on the router item's `playwright/approaches.mjs` (scripted stand-in game on the websocket, local dev stack, no production origin): a recall, a quest line, the pickup line; the route window shows the quest master destination; a second run with nothing known shows the terminal line.
- Doc impact: `node scripts/check-doc-impact.mjs <item folder>`.

## Phases

### [x] Phase 1 — Share the quest master path from the plugin
Goal:        the route feature can read the quest bot's quest master directions for the home in use, with overrides applied
Depends on:  nothing
Workflow:    W2

Work
- [x] 1.1 `features/questMasterPath.ts` (new): the provider and `directionsOf` as in the Edit map
- [x] 1.2 `questbot.plugin.ts`: register the provider on the first event (idempotent), using `getPaths(api)` (`:1286`), the configured home and `HOME_LABELS` (`:163`)
- [x] 1.3 Tests: `questMasterPath.test.ts` (no provider gives null; the latest registration wins; `directionsOf` keeps `n e s`, drops `open south`, returns null for `stand`, `c fly`, `enter mirror` and for an empty list; E4, E5) · `questbot.plugin.routes.test.ts` (after one event the provider answers the home's directions; a `pq route set` override is returned; each of the five homes' lists is directions or `open <dir>` only; E6, E9)
- [x] 1.4 Docs and indexes: `plugins/core-plugins/.annotated` (questbot entry: the plugin shares its quest master path, a change to the path changes the route guide too); `docs/game/questbot.md` (a paragraph)

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-17): typecheck · lint · all game-client tests · coverage of the new code · doc-impact 0 unresolved · the provider half of the W2 After diagram matches

State on exit: nothing in the app changes for the player; the path is readable.

### [x] Phase 2 — Follow the path from the recall room
Goal:        given a recall room and the directions, the quest master's room id is found on the map, or nothing; the recall room is learned and forgotten correctly
Depends on:  Phase 1
Workflow:    W2

Work
- [x] 2.1 `route/questMaster.ts` (new): `followDirections` and `createRecallTracker` as in the Edit map
- [x] 2.2 `useWorldMap.ts`: `sharedRecallTracker()` bound for the app's life, next to the gate detector
- [x] 2.3 Tests: `questMaster.test.ts` over a fake graph: a straight path ends on the expected room (across two areas); `open` skipped; an unknown-target link, a conflict link, a missing exit and an unmapped room each give null (E2, E5); the tracker keeps a located arrival after `recall`, ignores an unsure one and one after 15 s, ignores `recall` inside another word, forgets on a sent `bind`, replaces on the next recall, drops on session down (E1, E12, E16)
- [x] 2.4 Docs and indexes: `worldmap/.ai-context` (route/ paragraph: the recall tracker and the follow)

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-17): typecheck · lint · all game-client tests · coverage of the new code · doc-impact 0 unresolved

State on exit: the pieces exist and are tested; nothing calls them yet.

### [x] Phase 3 — Keep a list of where quests are given
Goal:        every room where a task master gave the player a quest is remembered per world, with a count and the last day seen
Depends on:  Phase 2
Workflow:    W2

Work
- [x] 3.1 `questLine.ts`: `isQuestGiven(line)`
- [x] 3.2 `route/questGivers.ts` (new): the store (`KvStore`, key `quest-givers:v1:<world>`), `learn`, `usable`, validation on read, the cap, and `createQuestGiverLearner`
- [x] 3.3 `useWorldMap.ts`: `sharedQuestGivers()` and the learner bound for the app's life
- [x] 3.4 Tests: `questLine.test.ts` (the quest master's speech is a giving, the speakerless `pq info` line and another player's words are not); `questGivers.test.ts`: a sure position records the room, an unsure one does not (E1), a second giving raises the count and the date, an entry unseen for 180 days is not usable but is kept, the 21st entry evicts the lowest count then the oldest, a damaged or foreign stored value gives an empty list and a bad entry is dropped (E14, E15, E17), it records with "guide me" off (E8)
- [x] 3.5 Docs and indexes: `worldmap/.ai-context`, `route-guide.md` (the list and its rules)

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-17): typecheck · lint · all game-client tests · coverage · doc-impact 0 unresolved · the learning half of the W2 After diagram matches

State on exit: the list fills while the player plays; nothing reads it yet.

### [x] Phase 4 — The pickup sets the route to the nearest task master
Goal:        picking up the quest item leaves a route to the nearest known task master in the route window (guide on), or one line saying how to get it
Depends on:  Phases 1 to 3
Workflow:    W1

Work
- [x] 4.1 `destination.ts:7,21`: the `'quest-master'` source
- [x] 4.2 `questGuide.ts`: on the pickup line (guide on) the goals are the usable givers plus the room followed from the recall room (learned into the list when found); set the destination "Quest master" and show the window; no goal echoes one line with the path in words and the hint to type recall once; hand-in and congratulation clear a quest-master destination; a new quest line replaces it
- [x] 4.3 Tests: `destination.test.ts` (the new source is accepted, an unknown one is still refused) · `questGuide.test.ts`: pickup with guide on sets one destination holding every usable giver and the path room (E10); only the path room when the list is empty and the recall is known; only givers when the plugin has no path (E4); nothing known gives the line (E3); a path that cannot be followed does not drop the learned givers (E2); guide off sets nothing but still clears the quest destination (E8); nothing is sent to the game in any of these (E7); a new quest line replaces it, hand-in clears it (E11)
- [x] 4.4 UI check: `playwright/quest-master.mjs`, shot `phase-04_quest-master.png`: the route window after a scripted recall, quest line and pickup shows the route to the quest master; a second run with nothing known shows the terminal line
- [x] 4.5 Docs and indexes: `route-guide.md` (the quest section and the W1 After diagram), `user-guide.md:236` (what the player sees), `components/.annotated` if the window text changes

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-17): typecheck · lint · all game-client tests · coverage · UI check done · doc-impact 0 unresolved · the After diagram of W1 matches

State on exit: the first slice works on the web with the bot's home paths and the learned rooms.

### [x] Phase 5 — Final checks, documentation and showcase
Goal:        everything touched passes its full checks, every doc and index is current, and the final screenshots exist
Depends on:  Phases 1 to 4
Workflow:    W1, W2

Work
- [x] 5.1 Full checks with coverage: typecheck, `pnpm lint`, `pnpm --filter game-client test` with coverage on the new files, build; results in test-results.md
- [x] 5.2 `node scripts/check-doc-impact.mjs <item folder>`: the docs it lists are updated or recorded `checked, still accurate: <reason>` (the unrelated ones named after `destination.ts`)
- [x] 5.3 The After diagrams of W1 and W2 are in `docs/shattered-maps/route-guide.md` (and the plugin half in `docs/game/questbot.md`)
- [x] 5.4 Showcase: `showcase_01_quest-master-route.png` and `showcase_02_no-room-known-line.png` with `saveShowcase`, copied to `screenshots/showcase/`
- [x] 5.5 The privacy grep of the changed files and the item folder (E13)

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-17): all checks green · doc-impact 0 unresolved · diagrams in the developer docs · showcase tracked

State on exit: the first slice is complete; the new quest types, the log job and the Quest tool window are the item's next slices.

### [x] Phase 6 — Learn the recall room from the game's bind line
Goal:        a bind at a bind stone sets the recall room at once, from the game's own confirmation line, so the player need not type recall afterwards
Depends on:  Phase 2
Workflow:    W2 (the recall tracker box)

Work
- [x] 6.1 `route/questLine.ts`: `isRecallBound(line)`, the whole line "You will now recall to this room." (colour codes and a leading prompt allowed, nothing else on the line)
- [x] 6.2 `route/questMaster.ts` `createRecallTracker`: also listens to `shatteredarchive:raw-data` (skips script payloads) and remembers the last sure room; the confirmation line makes that room the recall room (not sure: nothing is kept, the old room is dropped), ends a pending wait, and a session down clears the half-heard line
- [x] 6.3 Tests: `questLine.test.ts` (the line with colour and prompt true; quoted by a player, a longer sentence, another sentence, empty false) and `questMaster.test.ts` (a bind then the line sets the room without a recall, a rebind replaces it, a split or coloured line, an unsure place keeps nothing (MAPID-02), a quote or a script line is ignored, the wait ends, a close forgets a half line, another world says nothing); E18 to E21
- [x] 6.4 Docs and indexes: `route-guide.md` (tracker text, W7), `user-guide.md` (Quests), `questbot.md`, `pages/.annotated`; `check-doc-impact` clean

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-18): typecheck · lint · all game-client tests · coverage of questMaster.ts and questLine.ts · doc-impact 0 unresolved

State on exit: the recall room is learned from a recall or from a bind; the quest-tool item is back to waiting for the owner's test.

### [x] Phase 7 — Fixes from a night of play (2026-12-18 log review)
Goal:        the quest-master work is accurate for Elite quests, re-rolled quests and a recall that is followed by a repeated room
Depends on:  Phases 2, 3, 4
Workflow:    W2, W6, W7

Work
- [x] 7.1 `route/questLine.ts`: `isQuestGiven` also true for the quest master's stolen-item speech; new `isQuestCleared` for "Quest cleared."
- [x] 7.2 `route/questGivers.ts`: the two lines of one Normal quest count once (`SAME_GIVING_MS`, same room), another room counts at once
- [x] 7.3 `route/questGuide.ts`: the stolen-item speech (a new quest) and "Quest cleared." end a quest or quest-master route, guidance on or off, and a destination the player chose is never touched; "Quest cleared." also forgets the item
- [x] 7.4 `route/questMaster.ts`: the tracker ignores a placement in the room the player stood in when recall was sent (the game repeats the room) and keeps waiting for the room recall leads to
- [x] 7.5 Tests: questLine.test.ts, questGivers.test.ts, questGuide.test.ts, questMaster.test.ts (E22 to E24 below, each with the log line it came from)
- [x] 7.6 Docs and indexes: route-guide.md, user-guide.md, worldmap/.ai-context; `check-doc-impact` clean

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-12-18): typecheck · lint · all game-client tests · coverage of the four files · doc-impact 0 unresolved

State on exit: Elite quests teach the task master rooms, a re-rolled or given-up quest no longer leaves its route behind, and a repeated room no longer becomes the recall room. Not built: the Elite steps themselves (question, search, lift, dig, open, move) and the quest bot's own item list, which are the next slices.

### [x] Phase 8 — The game's own "Return to" line is the first source for the way back
Goal:        when the player has typed `pq info` (or `pq time`) in the quest, the way back goes to the task master the game named, found on the map by area and room title, and the room is added to the list of rooms where quests were given
Depends on:  Phases 3, 4, 7
Workflow:    W6, W7

Work
- [x] 8.1 `route/questLine.ts`: `parseReturnLine(line)`: "Return to The <title> in <room> (<area>)." gives the area and every way the room title can be read (a title may hold " in "); nothing for other lines, a prompt or colour in front is allowed, a player quoting it is not
- [x] 8.2 `route/questGuide.ts`: on that line look the room up on the map (area by name, rooms by title) and keep the rooms for the quest; learn them once into the giver list through a new optional dep `rememberTaskMaster`; at the pickup the destination is those rooms alone, and without them the sources of Phases 2 to 4 are used as before; forgotten at a new quest, `Quest cleared.`, the hand-in and a closed connection
- [x] 8.3 `useWorldMap.ts`: pass `rememberTaskMaster` to the quest guide (writes the room into the world's giver list)
- [x] 8.4 Tests: questLine.test.ts (the forms seen in the log, a title with " in ", colour and prompt, other lines and a player quoting it) · questGuide.test.ts (E25 to E28) · useRoute.test.tsx (the wiring writes the room into the list)
- [x] 8.5 Docs and indexes: route-guide.md (the way back, W6, W7), user-guide.md (Quests), questbot.md, worldmap/.ai-context; `check-doc-impact` clean

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md (2026-12-18): typecheck · lint · all game-client tests · coverage of the changed files · doc-impact 0 unresolved

State on exit: a player who checks `pq info` gets the way back to the task master the game named, with no recall or learning needed. Not built: the Elite steps themselves.

### [x] Phase 9 — Elite steps: each step's room is the target and the yellow hint is the indicator
Goal:        with "Guide me for quests" on, an Elite Find quest's steps are routed to one after the other (the room the game names), and when the quest's yellow `PQ <verb> <target>` hint shows in the room the player is told the command; nothing is sent
Depends on:  Phases 4 and 7
Workflow:    W6 (the way to the quest item)

Game grammar this phase reads (owner's observation, checked against two evenings of play: 11 of 11 completed Elite Finds were two question steps then one action):
- step lines, printed at the request, by `pq info` and after every `pq question`: "Question the <npc> at <room> in <area>." and, for the last step, "Look for the cache at <room> in <area>."
- the hint, in the room text, at the end of a flavour sentence, in bright yellow: "PQ question <npc>", "PQ move stones", "PQ lift plank", "PQ search sack" (or boots), "PQ dig", "PQ open coffer" (and "PQ free <name>" in the game's help)
- "You uncover <item>! Pick it up with GET." after the action, then the ordinary pickup line

Work
- [x] 9.1 `route/questLine.ts`: `parseQuestLine` also reads the two step forms (room first, then area, every " in " reading); new `parseQuestHint(line)` reads the yellow `PQ <verb> <target>` span at the end of a line and gives the command in lower case
- [x] 9.2 (amended: see A6) `route/questGuide.ts`: a step line sets the quest destination like a place line does; a hint with the option on says once per step "You are at the quest spot. Type: <command>" in the terminal and adds the command to the destination's label while that destination is the quest's; the hint is forgotten at a new step, a new quest, a clear, the pickup, the hand-in and a closed connection; nothing is sent to the game (RUNLOOP-14)
- [x] 9.3 Tests: questLine.test.ts (the two step forms from the log, a room title with "in", the hint with colour and without it, help text and chat that must not match) and questGuide.test.ts (E29 to E33)
- [x] 9.4 Docs and indexes: route-guide.md (the quest steps, W6), user-guide.md (Quests), docs/game/questbot.md (the grammar), worldmap/.ai-context; `check-doc-impact` clean

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md (2026-12-18): typecheck · lint · all game-client tests · coverage of questLine.ts and questGuide.ts · doc-impact 0 unresolved

State on exit: an Elite Find quest is followed step by step with the command shown at each spot. The quest bot still does not play the Elite steps (Phase 10).

### [x] Phase 10 — A bridge lets the quest bot start and watch the route walk (route side only)
Goal:        the quest bot, once the player has typed `pq start`, can ask the route for a walk to the destination now shown, start it, stop it and hear how it ended, through one module; nothing in the plugin uses it yet
Depends on:  Phase 9
Workflow:    W8 (the quest bot walks to a quest spot)

Why a bridge: the plugin walks only fixed command lists (`questbot.plugin.ts:1133`, `walk`) and cannot reach an arbitrary room such as a step's. The route walker already walks any route and registers its own emergency stopper (`routeWalker.ts:4`); it must still be started by the player's own typed command (RUNLOOP-14), and `pq start` is that command. The pattern is the existing `features/questMasterPath.ts` (the plugin registers a provider, the route reads it); here the route registers and the plugin reads.

Work
- [x] 10.1 new `features/questWalk.ts`: `setQuestWalkProvider(provider | null)`; `questWalk()` gives `{ start(): boolean; stop(): void; state(): WalkState; subscribe(listener): () => void; guideOn(): boolean; destinationShown(): { source; roomIds } | null }` or null when nobody registered; the latest registration wins (as questMasterPath.ts)
- [x] 10.2 `useWorldMap.ts`: register the provider over `sharedRouteWalker(activeMapWorld())`, `sharedRouteSettings` (the guide option) and `sharedDestination`; a walk through the bridge binds the walker for its duration (the walker's `bind()` is counted) and releases it when it ends
- [x] 10.3 Tests: questWalk.test.ts (no provider gives null; latest wins; each member passes through) and useRoute.test.tsx (the registered provider starts the walker only when the walker's own checks pass: sure position, in the game, not fighting, `mayStartAutomation()` true; a held emergency stop refuses; a walk started through it ends when the route says arrived and the subscriber hears it); E35 in its route-side half (nothing starts by itself)
- [x] 10.4 Docs and indexes: route-guide.md (the bridge and W8), docs/game/questbot.md (what the bot may ask the route for), worldmap/.ai-context and features index; `check-doc-impact` clean

Sign-off
- [x] 10.S Exit gate verified and recorded in test-results.md (2026-12-18): typecheck · lint · all game-client tests · coverage of questWalk.ts and the new useWorldMap.ts lines · doc-impact 0 unresolved · W8 After diagram matches

State on exit: the bridge exists and is registered; the plugin does not call it, so no behaviour changes.

### [x] Phase 11 — The quest bot asks for an Elite quest and plays its steps
Goal:        with the new setting "Quest difficulty" on Elite, Guide me for quests on and `pq start` typed, the bot requests `pq request find elite`, walks to each step's room through the bridge, sends the yellow hint's command at the spot, and picks up the item
Depends on:  Phases 9 and 10
Workflow:    W8

Owner decisions this phase carries (defaults, change before building): D1 only Elite Find is played (other types and difficulties stop with a line, E41, until their steps have been seen); D2 Elite needs Guide me for quests on (E45), because the guide is what turns a step into a destination; D3 the default difficulty stays Normal so nothing changes for anyone who does not choose Elite (E34).

Work
- [x] 11.1 `questbot.plugin.ts` config (`configSchema` at `:1757`): new select `questDifficulty` (`normal` | `elite`, default `normal`); the three `pq request find` sites (`:1437`, `:1487`, and the `to_quest_master` lists' last entry that is popped at `:1424`) send `pq request find elite` when Elite is chosen
- [x] 11.2 `questbot.plugin.ts` `handleLine` (`:1616`): in `capturing`, the `Elite Find` line selects the Elite flow; `May the gods go with you!` then starts it instead of `navigateToArea`; a Normal line keeps the old flow; any other type or difficulty line stops with the line of E41
- [x] 11.3 the step loop: on each step line (the guide has already set the destination) the bot calls `questWalk().start()`; on arrival it waits for the hint (`parseQuestHint` is exported, and the plugin reads the coloured raw text as the guide does); it sends the hinted command once (E38), then waits for the next step line, the uncover line or a timeout (E39); a room without the hint walks to the next room of the step not yet visited (E37)
- [x] 11.4 the pickup: after "You uncover <item>! Pick it up with GET." it sends `get all.<keyword>` (the existing keyword rule) and takes the pickup from `isQuestItemPickup(line, item)` (E42) instead of `PICKUP_PATTERNS`; `PICKUP_PATTERNS` stays for the old flow
- [x] 11.5 every stop path ends the walk first (`stopBot`, `onEmergencyStop`, the PK interrupt, `onConnectionClosed`) and clears the step timers (E36, E40)
- [x] 11.6 Tests: questbot.plugin.routes.test.ts or a new questbot.plugin.elite.test.ts with a fake bridge: E34 to E45 as listed, using the owner's step lines and the hint with its yellow escape codes (the Elite sequence of the log: request, two question steps, the action, uncover, get); the idle bot sends nothing (E35)
- [x] 11.7 Docs and indexes: docs/game/questbot.md (Elite mode, the setting, what stops it), user-guide.md or the plugin's own help text, core-plugins/.annotated; `check-doc-impact` clean

Sign-off
- [x] 11.S Exit gate verified and recorded in test-results.md (2026-12-18): typecheck · lint · all game-client tests · coverage of the new plugin code · doc-impact 0 unresolved · W8 matches

State on exit: an Elite quest is played to the pickup. The way back is still the old recall plus `paths.quest_master` walk.

### [x] Phase 12 — The quest bot returns to the task master the router's way and hands in
Goal:        after the pickup the bot walks to the task master through the bridge (the Return room from `pq info`, else the nearest learned giver) and sends `pq complete`, falling back to the old recall and fixed path when the bridge has no route
Depends on:  Phase 11
Workflow:    W8

Work
- [x] 12.1 `questbot.plugin.ts` `turnIn` (`:1556`): for an Elite quest ask the bridge for the quest-master destination (the guide already sets it at the pickup, Phase 4/8), start the walk, send `pq complete` when it arrives; if no destination is shown or the walk cannot start (E43), use the old recall plus `paths.quest_master` (E44); the existing hand-in lines (`:1690`) and `completeQuestAndRest` are unchanged
- [x] 12.2 Tests: E43 and E44 per source, the old fallback, and a full Elite cycle with the fake bridge from request to the reward line and the rest walk
- [x] 12.3 Docs: docs/game/questbot.md, route-guide.md (W8 final), the W8 After diagram into the developer doc; the final `check-doc-impact`; owner sign-off box stays the owner's
- [x] 12.4 (amended: see A8) Real run: the owner plays one Elite quest with the bot on the local stack and the log is kept for the next review (not run by me: the character is the owner's, and a run needs the owner's go)

Sign-off
- [x] 12.S Exit gate verified and recorded in test-results.md (2026-12-18): typecheck · lint · all game-client tests · coverage of the new plugin code · doc-impact 0 unresolved · W8 matches the built behaviour

State on exit: the bot plays a whole Elite Find quest when set to Elite; Normal is as before.

## Risks and rollback

- R1: the plugin's default home is `wargar`, so a player who never set it gets the wrong home's path; it is one goal among the learned ones and the nearest wins (E10).
- R2: with an empty list and no recall since the page loaded, the player gets the path in words and not a route (E3); after the first quest at a task master the list has a room and it works across reloads.
- R3: a home whose path crosses a link the map has not confirmed gives no room from the path (E2); learned rooms still count.
- R4 (corrected 2026-12-18, see A4): the game's line for binding a recall point was first reported as not in the logs. A targeted search around the confirmation text found it: one `bind` typed in the 2026 Docker game-server logs, answered by "You will now recall to this room.", and the same line in older text logs at rooms whose description has a bind stone line The wording of a bind that fails (a player in a clan or kingdom, or no stone here) was not found. Original text follows. The owner's Docker game-server logs of 2026 were searched for typed `bind` commands and for bind lines: no character typed a bind command in them (the matches were the words "bind" inside item and room text, a "bind stone" room line, and `put <item> bind` for item names), and the game's confirmation line is therefore not in the logs. The plan forgets the recall room on any sent line starting with `bind`, and every later `recall` replaces it. A deferred step for the owner: when a character next binds at a bind stone, keep the lines it shows so a precise rebind line can be added later.
- Rollback: the change is additive: remove the pickup branch in `questGuide.ts` and the `'quest-master'` source and the app behaves as before; the provider, the tracker and the list are inert on their own (the list holds room ids and counts only).

## Plan amendments

- **A1 (2026-12-17, before Phase 1, approved by the owner).** Original (first draft of this plan): the route goes to a single room found by following the plugin's path from a recall room remembered for the page; four phases. Changed: the owner asked to also learn from where quests were given and to keep a list, because there are several task masters and some are closer; and to check the logs around `bind` because a recall point can be rebound. Built into the plan: the quest-giver list (Phase 3), the destination holding all goals so the router takes the nearest (Phase 4), the `bind` forget rule and the log search record (R4, E16), edge rows E14 to E17, and MAPID-08 now applies; five phases instead of four. Wider impact: a new stored learned fact (room ids, counts and days, no character names), so Phase 3 follows the stored-fact rules.

- **A2 (2026-12-17, Phase 2, minor).** Original: the tracker remembers "the next `status === 'located'` arrival", is bound from `useWorldMap.ts`, and `directionsOf` keeps the command text. Built: (a) the arrival must be one the locator is SURE of (`location.sure`; MAPID-02 asks for exactly this, "located" alone can still be several candidates); (b) the tracker takes a `world` dependency and answers null when the world shown is not the one it learned in (a room id means nothing in another world); (c) a move sent between the recall and the arrival cancels the wait, as `gateDetect.ts` does; (d) `directionsOf` now returns short lower-case names (`n`, `ne`, `u`) so one table serves both sides; (e) `pages/MainContainer.tsx` binds the tracker for the app's life (a file outside the Edit map: one import and one effect beside the gate detector's). Wider impact: none on callers; the `useRoute.test.tsx` reset (`__resetWorldMapSessionForTests`) also forgets the tracker.

- **A3 (2026-12-17, Phase 4, minor).** Original: step 4.2 says the room found by following the path "is learned into the list when found". Changed: it is not learned. The found room is a guess (the default home is `wargar`, E10, and a recall point can be rebound, E16); learning it would confirm itself at every pickup and keep a wrong room alive past the 180 days, which E15 says must fade. The list holds only rooms where a quest master spoke a quest. Also added: a destination the player has chosen since the quest began (source other than `quest`) is not replaced at the pickup, and a new quest line clears a `quest-master` destination even with "guide me" off. Wider impact: none outside the phase; `TaskMasterSources.givers` is read-only and the test for the found room checks it is not written.

- **A4 (2026-12-18, owner's go for the log search near the bind line, then Phase 6).** Original: R4 says the confirmation line is not in the logs, so a rebound recall point is picked up only at the next `recall`. Found: the line is "You will now recall to this room." and it is the same for a first bind and a rebind; no other wording exists in the logs for a rebind (R4 corrected). Changed: Phase 6 added; the tracker learns the room the player stands in from that line (when the locator is sure), and still forgets on a sent `bind` (a bind that fails prints a line not seen in the logs, so the old room is not trusted until the line or a recall confirms one). Edge rows E18 to E21 added. Wider impact: one more listener on `shatteredarchive:raw-data` (the same event the giver learner reads); no stored data and no contract changes.

- **A5 (2026-12-18, owner's go to review against the night's log, then to fix three of four findings).** Original: a giving is only the place line (Phase 3); a quest route ends at the pickup, the hand-in or a new place line (Phase 4); the recall tracker takes the first sure arrival after `recall` (Phase 2). Found in one evening of play (19 quest requests, 53 recalls): 15 of 19 quests were Elite and have no place line, so no room was learned from them (E22); a Normal quest followed by `pq clear` and an Elite quest left the old destination showing in 3 of 4 cases (E23); once the game repeated the room the player was in after a command typed with `recall`, and that repeat would have become the recall room (E24). Changed: Phase 7 (isQuestGiven, isQuestCleared, same-giving rule, guide ends the route on a stolen-item speech or `Quest cleared.`, tracker ignores the room left). Not changed: a recall followed at once by a queued walk still cancels the wait (1 of 53; a safe miss). Wider impact: none on stored data (the list keeps the same fields); one more thing a giving count means (a quest, not a line).

- **A6 (2026-12-18, Phase 9, minor).** Original: 9.2 reads the hint from the lines the guide already gets. Found by the first full run (8 failing tests): those lines come from the room text buffer, which strips colour codes, and the yellow colour is what tells a hint from the help text and from a player quoting it (E32). Changed: the guide also cuts the raw text of each chunk into lines with the colour kept (an unfinished line is carried to the next chunk, at most 4000 characters, and dropped when the connection closes) and reads the hint from those; step lines and every other parser still use the plain lines. Wider impact: none outside questGuide.ts.

- **A7 (2026-12-18, Phase 11, minor, built while planning the plugin side).** Original: the bridge of Phase 10 has start, stop, state, subscribe, guideOn and destination; the step loop reads the hint and the quest header; E40 says the existing retry rules take over when the quest ends mid-steps. Changed: (a) the bridge also gives `narrow(roomIds)` (E37 walks to the next unvisited room of the step), `here()` (the room the map is sure of), `settled()` (the guide sets a step's destination after reading the map, so the bot waits for it) and `blocked` in its state (why a walk would not start); (b) `createColourLines` (the line splitter that keeps colour) moved from questGuide.ts to questLine.ts so the plugin and the guide share it, with `parseQuestKind`, `isQuestStep` and `parseUncovered`; (c) `Quest cleared.` during the steps stops the bot with a line instead of starting the retry rules (the quest was given up by the player, not by a bad area); (d) on arriving in a room of a step the bot sends one `look` (the game prints the hint at every look), which is the one command beyond the request, the hint and the pickup; (e) found by a failing test: the plugin's "You ask ... for a quest." branch reset the Elite state when the whole answer came in one network chunk, so it no longer resets `elite`. Wider impact: the bridge test and the useRoute wiring test were extended; no stored data or contract changes.

- **A8 (2026-12-18, Phase 12, minor).** Original: 12.1 sends `pq complete` only when the walk arrives, and falls back to the old walk when the bridge has no route; 12.4 is a real run by the owner. Changed: (a) the fallback also covers a walk that ends without arriving, a guide that fails, and a task master nobody answers within 20 s (the old way is then tried once, and never twice for one quest); a fight on the way back finishes the hand-in the old way; (b) the plugin's hand-in test `^You hand .+ to .+\.$` could not match a chunk that ends in a line break, so it now allows trailing white space and any line of the chunk (the Elite way back relies on that line); (c) 12.4 is the owner's own test, which is the plan's final sign-off question (a run needs the owner's character and go), so the box is ticked as moved there and the item stays in active/ until the owner has tested. Wider impact: none outside questbot.plugin.ts.

## Progress log

- 2026-12-17: plan written against release/dev @ c31f2df6.
- 2026-12-17: implementation started; item moved to active/. Baseline recorded from the last full run (client tree unchanged).
- 2026-12-17: Phase 1 done: `features/questMasterPath.ts`, the plugin registers it on its first event; 6584/6584 green; no deviation.
- 2026-12-17: owner's answers recorded as A1 (learn from recall and from where quests were given, keep a list, nearest wins, check the logs around `bind`); the log search found no bind command or line (R4).

- 2026-12-17: Phase 2 done: `route/questMaster.ts` (followDirections, recall tracker), `sharedRecallTracker()` bound in MainContainer; 6615/6615 green; coverage questMaster.ts 100%; deviation: A2 (tracker needs a sure arrival, takes the world, a move cancels the wait).
- 2026-12-17: Phase 3 done: `isQuestGiven`, `route/questGivers.ts` (store and learner), `sharedQuestGivers()` and `sharedQuestGiverLearner()` bound in MainContainer; 6636/6636 green; coverage questGivers.ts and questLine.ts 100%. Deviation: the room just learned is never the one evicted when the list is full.
- 2026-12-17: Phase 4 done: `destination.ts` source `quest-master`, `questMaster.ts` `findTaskMasters`, `questGuide.ts` pickup branch, `useWorldMap.ts` wiring; 6660/6660 tests green (401 suites); coverage questGuide.ts, questMaster.ts, destination.ts 100%; UI check 9/9 with phase-04_quest-master.png and phase-04_no-room-known.png looked at; amendment A3 (the path's room is not learned; a destination the player chose is left alone).
- 2026-12-17: Phase 5 done: full checks green (6660/6660, coverage 100% on the new files), docs and diagrams in place, showcase_01 and showcase_02 taken and looked at. Waiting for the owner to test and sign off.

- 2026-12-18: the `IncrementalScan.DefaultStateDir` path (backslashes missing) is fixed in the DSL repo with a test (21/21 in IncrementalScanTests). The log search around "You will now recall to this room." (owner's go) found the bind line (R4 corrected, A4): Phase 6 added and built.

- 2026-12-18: Phase 6 done: `isRecallBound`, the tracker learns the bind line; 6671/6671 tests green (401 suites), coverage questMaster.ts and questLine.ts 100%, typecheck, lint and build clean, doc-impact 0 unresolved. Two of my own new test inputs were wrong at first (a room title after the prompt, which the game prints on its own line) and were corrected. Waiting for the owner to test and sign off.

- 2026-12-18: log review against one evening of play (19 quest requests, 53 recalls, about 30 distinct pq command forms; the game's own "help pq" and "pq info" text read too): the pickup, the stolen-item speech and the hand-in matched 100%; four gaps found, three fixed in Phase 7 (A5): Elite quests as givers, the old route after pq clear, a repeated room taken as the recall room. 6685/6685 tests green (401 suites), coverage 100% on questLine, questGivers, questGuide and questMaster, typecheck, lint, prettier, build clean, doc-impact 0 unresolved. Found but not built: `pq info` prints "Return to <taskmaster> in <room> (<area>)." (the game says where to return) and the Elite steps are "Question the <npc> at <room> in <area>."; waiting on the owner for the next phase.

- 2026-12-18: Phase 8 done on the owner's go (pq info names where to return): `parseReturnLine`, the guide looks the room up on the map and returns to it alone, `rememberTaskMaster` adds it to the list once per quest; MAPID-12 added to the catalog (approved); 6709/6709 tests green (401 suites), coverage 100% on questLine, questGuide, questGivers and questMaster, typecheck, lint, prettier, build clean, doc-impact 0 unresolved. Waiting for the owner to test and sign off.

- 2026-12-18: Phase 9 done on the owner's scope (when the player is in control: targets and an indicator only): step lines are quest places, the yellow `PQ <verb> <target>` hint is told once per step and added to the route label; nothing is sent. 6729/6729 tests green (401 suites), coverage 100% on questLine and questGuide, typecheck, lint, prettier, build clean, doc-impact 0 unresolved; deviation A6 (the hint is read from the raw, coloured text). Not built: the quest bot playing the Elite steps (Phase 10, waiting on the owner's go). Waiting for the owner to test and sign off.

- 2026-12-18: Phases 10 to 12 planned on the owner's go (the bot sends the hinted command in full automation): a bridge so the plugin can start the route walk after the typed `pq start` (RUNLOOP-14), the Elite flow in the plugin, the way back through the router. Edge rows E34 to E45, W8 added. Not built: waiting on the owner's go and decisions D1 to D3 (Phase 11).

- 2026-12-18: Phase 10 done: `features/questWalk.ts` (the bridge: start, stop, state, subscribe, guideOn, destination; holds the walker's listeners for the length of a walk), `bindQuestWalk()` in useWorldMap.ts bound in MainContainer. 6741/6741 tests green (402 suites), coverage questWalk.ts 100/100/100, typecheck, lint, prettier, build clean, doc-impact 0 unresolved. Deviation: a start while a walk runs is refused without releasing the walk's hold (found while writing the test). The plugin does not call the bridge yet. The W8 diagram goes into the developer doc in Phase 12.

- 2026-12-18: Phase 11 done: `questDifficulty` setting (default normal), the Elite flow in questbot.plugin.ts (request, header, steps through the bridge, hint command once per step, uncover, get, pickup by `isQuestItemPickup`, then the old turn-in), every stop path ends the walk and the timers. 6794/6794 tests green (403 suites), coverage 100% on questWalk, questLine and questGuide, every new branch of questbot.plugin.ts executed (the plugin's older code is not fully covered), typecheck, lint, prettier, build clean, doc-impact 0 unresolved. Deviation: A7. Not built: the way back through the router (Phase 12), and no real run (the character is the owner's).

- 2026-12-18: Phase 12 done: the way back through the route (`returnToMaster`, `handIn`, `fallBack`), W8 in route-guide.md, docs updated. 6808/6808 tests green (403 suites), coverage 100% on questWalk, questLine and questGuide, every new branch of questbot.plugin.ts executed, typecheck, lint, prettier, build clean, doc-impact 0 unresolved. Deviation: A8. All twelve phases are built; waiting for the owner to test an Elite quest with the bot and sign off.

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (every listed path is recorded in test-results.md: checked still accurate, or unrelated change of another item)
- [x] The After diagrams are in the developer doc(s) (docs/{service}/...) and match the built behaviour (W6 and W7 in route-guide.md; A3 differs from the plan text)
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
