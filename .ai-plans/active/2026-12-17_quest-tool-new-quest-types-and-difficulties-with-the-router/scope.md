# Scope: Start the Quest tool (questbot direct) alongside the improved router, solving the game owner's new quest types and difficulties

Item: item.md · Type: proposal · Scoped against: release/dev @ c31f2df6 · Date: 2026-12-17
Data classification of this work: Internal (rules: docs/standards/data-classification.md, DRAFT: the document still says the owner is to confirm it)

## What the work is

The game's quest changed: there are new quest types and difficulties with new steps, and the owner has only run a few of one kind ("pq request find elite"). The work starts the Quest tool that the 2026-12-06 proposal described, in step with the router work, beginning with what the owner's quest logs already show. It also asks that, once the quest item is picked up, the route goes to the task master instead of ending (item.md, "Proposed work").

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client/src/features/plugins/core-plugins/questbot.plugin.ts` (2053 lines) | The current bot. Sends `pq request find` only (no type or difficulty), parses the quest master lines, walks hand-written per-home arrays, combs in one burst, keeps its settings and statistics | change (or becomes the thin start/stop alias, per the 2026-12-06 decision) | `questbot.plugin.ts:278`, `:457`, `:1419`, `:1469` (the one `pq request find` command); `:1939` and `:1967` (`pq start`, `pq stop`) |
| `.../core-plugins/questbot-routes.ts` (125 lines) and the `quest_master` path arrays in the plugin | Hand-written route data per home; the only place that knows where each quest master is | change or replace by map routing | 5 homes (`HomeKey` at `questbot.plugin.ts:160`: wargar, thaxanos, shadow, darkonin, verm), each with a `quest_master` list (12 text matches of `quest_master:` count the `to_quest_master` lists and the type too) |
| `.../core-plugins/questbot-stats-idb.ts` (258 lines) | Saved quest statistics in IndexedDB | possibly change (what happens to them is an unknown) | `questbot-stats-idb.ts:50` (`indexedDB.open`) |
| `apps/game-client/src/features/worldmap/route/questLine.ts` (68 lines) and `questGuide.ts` (129 lines) | Read the quest master's lines and set or clear the route destination; the destination is cleared at pickup, hand-in or the congratulation line | change (new line forms; the way back to the task master) | `questGuide.ts:82-91` (`endQuestRoute`, cleared on `isQuestItemPickup`), `questLine.ts:16-23` (the only line forms it knows) |
| Route feature: `routeService.ts`, `routeWalker.ts`, `destinations.ts` | The pathfinder, the walker and the destination store a quest tool would use; the router item changes how a blocked route is explained and suggests where to start from | consumed, maybe extended (a second destination kind for the task master) | `route/destination.ts`, `route/routeWalker.ts` exist; the router item is `.ai-plans/active/2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates` (built, awaiting the owner's sign-off) |
| `apps/game-client/src/features/autoleveling/` (the Autopilot engine) | The 2026-12-06 proposal wants its stepwise execution, lag handling, emergency stop and statistics reused; how much is tied to fighting is not known | consumed or copied (a decision) | `autoleveling-engine.*.test.ts` files (50+ files in the folder) |
| Automation gates | The start gate, emergency stop, automation holds the proposal keeps as they are | consumed | `questbot.plugin.ts:31-32` (`mayStartAutomation`, `automationHoldLabels`) |
| Mobile copy `shatteredarchive-mobile/dsl-client/features/scripts/plugins/questbot.plugin.ts` (691 lines) | Holds its own questbot route arrays; the item says web first, then mobile | change later | the file and its three test files named `plugins-*`, `sender-classes-test.ts` |
| Docs `docs/game/questbot.md` (187 lines), `docs/shattered-maps/route-guide.md`, `docs/shattered-maps/user-guide.md` | Developer and player documentation of the bot and of "Guide me for quests" | change | `docs/game/questbot.md:1-64` (the main flow diagram), `user-guide.md:236` |
| Owner's game logs (Docker game-server logs, under the DSL repository's `GameLogs`) | The only evidence of what the new quest types say and do; the owner's 4.7 GB corpus | read (not by an agent without the owner's go) | the router item's `Server/Docs/GateFacts.md` records the same rule for the log job |

## Stakeholders

- **The owner and players who run task master quests**: the new modes, a route home after the pickup, fewer derailed runs.
- **The game owner (the person who runs the game)**: the quest text and steps are theirs; a change on their side can break the line parsing again.
- **The router item**: quest destinations in the new difficulties may be in areas that need the neighbouring-zone suggestions and gate evidence it built.
- **Mobile**: holds a second copy of the bot and the routes.
- **Docs**: a developer doc and the user guide both describe the current behaviour.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Quest master lines in the terminal (area, room, item, pickup, hand-in) | Internal (the quest text is game content; a line that names a character is Personal) | Read | New line forms to recognise; nothing is logged or stored by the route feature today |
| Per-home route arrays and the quest master's room | Internal | Read, maybe Store | Task master rooms would be read from the map or stored per home |
| Quest statistics in IndexedDB (`questbot-stats-idb.ts`) | Internal (per character; character names are Personal) | Read, Write, Store | Unchanged unless the tool changes what a record holds (an unknown) |
| The owner's game logs | Personal (gameplay logs, character names) | Read | A one-off mining or reading by the owner, aggregated with no text kept, as the gate-facts job does; never copied into the item folder |
| Commands sent to the game (`pq ...`, movement) | Internal | Send | New commands for the new types and difficulties (unknown); the gates stay as they are |

## Inputs for sizing

Not sized: that is for a human. Facts counted:

- Repositories touched: 2 (ShatteredArchive, shatteredarchive-mobile later); the DSL repository only if the quest rooms are read from the site.
- Code files named above: 3 in the plugin folder (`questbot.plugin.ts`, `questbot-routes.ts`, `questbot-stats-idb.ts`), 2 in the route feature (`questLine.ts`, `questGuide.ts`), 1 mobile plugin.
- Existing tests: 7 questbot test files in the plugin folder (`ls | grep -i quest`), 2 in the route feature (`questLine.test.ts`, `questGuide.test.ts`), plus the engine's 50+ autoleveling test files; 3 mobile test files mention the plugin.
- Homes in the plugin: 5, each with one `quest_master` path (recall room to the task master) and one `to_quest_master` path.
- The quest commands the plugin sends: 1 (`pq request find`); the new types, difficulties and steps: 0 known.
- Docs: 1 developer doc for the bot (`docs/game/questbot.md`), 1 end-user paragraph (`user-guide.md:236`), the route guide.
- Unknowns: 7 (see below).
- Game-rule lookups made while scoping: the archive's change-note board (1259 notes, newest 2026-11-26) holds no note describing the new quest types or difficulties (searches for the quest system and for elite quests returned only unrelated notes).

## Dependencies and order

- The 2026-12-06 proposal waited for the goal-route plan's Phases 4 and 5 (guidance and the walker). That plan is in `.ai-plans-completed/2026-12-05_goal-route-navigation-on-the-map`, and `route/routeWalker.ts` exists, so the dependency is met in code (to be confirmed against the plan at planning time).
- The router item is built and waits for the owner's sign-off; the Quest tool uses what it adds (the combined-option reason and the neighbouring-zone suggestions) for quest areas the router cannot reach.
- Evidence about the new quest types has to come first: from the owner's logs (the owner's go, or an owner-run job) and from the modes not yet tried, which only the owner can play. Work on a mode cannot start before there is a log of it.
- The route back to the task master needs the task master's room per home, which only the plugin's arrays hold today.

## Risks and unknowns

1. The list of new quest types and difficulties, what each asks, and the new steps: unknown. No change note describes them on the archive's board (checked above), and only a few "request find elite" quests are logged.
2. Whether the lines `questLine.ts` parses (`Look in the general vicinity of ...`, `Vile thieves have stolen ...`, the pickup and hand-in lines) are the same in the new types: unknown. A changed line means the destination is never set, silently.
3. Where the task master's room is for each of the 5 homes on the map, and whether the map names those rooms (room names are shared across areas; see `docs/shattered-maps/locating.md`).
4. How much of the Autopilot engine can be shared and how much is tied to fighting (carried over from the 2026-12-06 proposal).
5. What happens to the plugin's settings, route overrides and saved statistics when it becomes an alias (carried over).
6. Whether the quest tool and the route window's walker can both walk (one walker at a time, the emergency stop, the automation gate).
7. The glowing-marker line for collecting only when the item is seen (`(Glowing) <item> is here.`) is from December logs and has not been checked for every item, character or area (carried over); the current plugin does not use it (`grep Glowing` in `questbot.plugin.ts` found nothing).

A wrong assumption in 1 or 2 would send the bot on a quest it does not understand, with hand-written routes that already derail on a shut gate; the existing stops (emergency stop, three failed attempts, the automation gate) are the guard and must stay.

## Out of scope

- Changing the gates: the automation start gate, the emergency stop, the combat stop with the 30 second resume, and the three-failure stop stay as they are (item.md).
- The mobile copy in the first step (web first; item.md).
- Patching the current plugin first (the 2026-12-06 decision: the tool is built, the plugin is not patched).
- Any change to the game's rules or to the router's search (the router item owns those).
- Reading the owner's game logs without the owner's go.

## Decisions for the human

1. **How to learn the new quests.** Options: (a) the owner runs, or gives an explicit go for, a one-off log job that counts quest line forms (no text kept, like the gate-facts job), then the owner plays the untried modes while the tool logs what it sees; (b) the owner plays the modes first and sends the lines. Consequence: (a) gives a first list of types and line forms before any code, but covers only what was already played; (b) covers the untried modes but delays everything that depends on the line forms.
2. **The first slice.** Options: (a) only the route back to the task master after the pickup (route feature, no tool yet); (b) the line forms for the new types in `questLine.ts` and `questGuide.ts` (guide only, nothing walks); (c) the tool window and engine itself. Consequence: (a) and (b) deliver without waiting for the tool; (c) is the 2026-12-06 shape and carries unknowns 4 to 6.
3. **Where the task master's rooms come from.** Options: (a) read from the plugin's 5 home paths (the end of each `quest_master` path); (b) named on the map by the owner once, stored as data; (c) learned by the route feature when the player first stands at a quest master. Consequence: (a) ties the route feature to the plugin's data, (b) is a data file to keep, (c) needs a visit per home.

## Decisions recorded (2026-12-17, owner)

1. **Evidence:** a one-off log job that counts quest line forms (no text kept), then the owner plays the untried modes. The owner approved running the earlier gate-facts job on the same terms; running this one over the owner's logs is the owner's go to give when the job exists.
2. **First slice:** the route back to the task master after the item pickup (route feature only, no tool yet). The line forms for the new types and the tool window and engine come after it.
3. **Task master rooms:** use the path the questbot plugin already has for walking back to the quest master to turn the quest in with `pq complete` (the `quest_master` path arrays and the walk before `pq complete`, `questbot.plugin.ts:1546`). No new room data and no new data file.
