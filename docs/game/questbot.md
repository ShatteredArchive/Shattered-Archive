# Quest Bot

> **Diagrams.** The After diagrams of the quest tool (start, the stop at the store with the vault option, a Normal quest by the map) are in [quest-tool.md](quest-tool.md); the flow below is the older account of the cycle.
>
> **History.** The Quest Bot plugin is retired: its engine now runs as the standalone quest tool, wired by `hooks/useQuesting.ts` (see [quest-tool.md](quest-tool.md) for the wiring, the settings layers and how a start reads `pq info`). This page keeps the account of the quest cycle itself, which the engine still follows; where it says "the plugin" read "the quest tool".

Automates the full DSL quest cycle for characters based in Wargar, Thaxanos, Shadow, Darkonin, or Verminasia.

The per-home walks (`HOME_PATHS`), the built-in quest areas (`QUEST_AREAS`) and the stats text helpers (`buildStatsLines`, `ITEM_KEYWORDS`) live in `features/questing/` (`questHomes.ts`, `questAreas.ts`, `questText.ts`) and are imported by the engine; edit them there. The state machine described below is `features/questing/questEngine.ts` (`createQuestEngine()`, which talks to the game only through a `QuestHost`); `questbot.plugin.ts` no longer exists (deleted in work item `2026-12-23_quest-tool-window-and-shadow-route-fixes`); `questHost.ts` gives the engine its host.

## Main quest flow

```mermaid
flowchart TD
    START([pq start]) --> KNOCKDOWN_OFF["Disable Knockdown triggers"]
    KNOCKDOWN_OFF --> ATTEMPT{"Quest retries exhausted?<br/>(3 consecutive failures)"}
    ATTEMPT -- Yes --> GIVEUP["recall + refreshMovement<br/>to_resting_room — stop"]
    ATTEMPT -- No --> ALIAS["Run startAlias (if set)"]
    ALIAS --> FROM_RECALL{"First run or<br/>combat resume?"}

    FROM_RECALL -- "Yes (fromRecall=true)" --> RECALL_PATH["recall + refreshMovement<br/>Walk quest_master path"]
    FROM_RECALL -- "No (auto-restart)" --> BEES_GET{"beeContainer set?"}
    BEES_GET -- Yes --> GET_BEES["get bees [container]"]
    BEES_GET -- No --> WALK_QM
    GET_BEES --> WALK_QM[Walk to_quest_master path]
    RECALL_PATH --> EGG_CHECK

    WALK_QM --> EGG_CHECK{"eggQpThreshold > 0<br/>and QP ≥ threshold?"}
    EGG_CHECK -- Yes --> BUY_EGG["pq buy egg<br/>put egg [eggContainer]"]
    EGG_CHECK -- No --> PQ_REQ[pq request find]
    BUY_EGG --> PQ_REQ
    PQ_REQ --> ITEM["Capture: Vile thieves have stolen..."]
    ITEM --> AREA["Capture: Look in vicinity of area for room (the map's Route Guide reads the same line when Guide me for quests is on; it only sets a destination)"]
    AREA --> GO["May the gods go with you!"]
    GO --> AREA_KNOWN{"Area + room<br/>in config?"}
    AREA_KNOWN -- No --> BAD_QUEST["See: Bad quest area retry"]
    AREA_KNOWN -- Yes --> NAV_START[Walk to start_point]
    NAV_START --> NAV_AREA[Walk start_to_area]
    NAV_AREA --> COMB["Comb: send all steps synchronously<br/>(get all.keyword → move) × N → get all.keyword"]
    COMB --> PICKUP{"Item picked up?<br/>(terminal pattern match)"}
    PICKUP -- Yes --> TILDE["~ + recall<br/>refreshMovement"]

    TILDE --> WALK_QM2[Walk quest_master path]
    WALK_QM2 --> PQ_COMP[pq complete]
    PQ_COMP --> WORTH[worth]
    WORTH --> GEM_CHECK{"gold ≥ gemGoldThreshold<br/>and gem_merchant set?"}

    GEM_CHECK -- Yes --> GEM_WALK[Walk gem_merchant path]
    GEM_WALK --> GEM_POUCH{"gemPouch set?"}
    GEM_POUCH -- Yes --> PUT_GEM["put blue 'gem pouch'"]
    GEM_POUCH -- No --> RECALL2
    PUT_GEM --> RECALL2["recall<br/>refreshMovement"]
    GEM_CHECK -- No --> RECALL2

    RECALL2 --> REST_WALK[Walk to_resting_room]
    REST_WALK --> REST_CMD[rest_command]

    REST_CMD --> BEES_PUT{"beeContainer set?"}
    BEES_PUT -- Yes --> PUT_BEES["put bees [container]"]
    BEES_PUT -- No --> AUTO
    PUT_BEES --> AUTO

    AUTO{Auto-restart?}
    AUTO -- No --> IDLE([Idle])
    AUTO -- Yes --> COOLDOWN["You can now quest again."]
    COOLDOWN --> ATTEMPT

    IDLE --> STOP(["pq stop"])
    STOP --> KNOCKDOWN_ON["Re-enable Knockdown triggers"]
```

> **refreshMovement** — after each `recall`, sends `refreshCommand` twice if `move ≤ max_move / 3` (GMCP). Skipped if movement is still healthy.

> **Comb** — all steps for the assigned room are sent to the server in a single synchronous burst: `get all.keyword`, move, `get all.keyword`, move … ending with a final `get all.keyword`. The bot then waits for a pickup confirmation line in the terminal output.

## Bad quest area retry

When the assigned area or room is not in the config, the bot clears the quest and re-rolls up to 3 total attempts before giving up.

```mermaid
flowchart TD
    BAD(["Area/room not in config"]) --> EXHAUST{"questAttemptCount ≥ 3?"}
    EXHAUST -- Yes --> GIVEUP["recall + refreshMovement<br/>to_resting_room — stop"]
    EXHAUST -- No --> WORTH_R["worth"]
    WORTH_R --> EGG_BEFORE{"pendingEggBuy?"}
    EGG_BEFORE -- Yes --> DO_EGG["pq buy egg<br/>put egg [eggContainer]"]
    EGG_BEFORE -- No --> CLEAR
    DO_EGG --> CLEAR["pq clear"]
    CLEAR --> WAIT["Wait requestDelaySeconds (1 s), or the game's backoff<br/>when no clear is free · questAttemptCount++"]
    WAIT --> EGG_AFTER{"pendingEggBuy?<br/>(worth response arrived)"}
    EGG_AFTER -- Yes --> DO_EGG2["pq buy egg<br/>put egg [eggContainer]"]
    EGG_AFTER -- No --> REREQ
    DO_EGG2 --> REREQ["pq request find"]
    REREQ --> ASSIGNED{"Area/room<br/>in config?"}
    ASSIGNED -- Yes --> NAV(["Navigate to area"])
    ASSIGNED -- No --> EXHAUST
```

## Combat break and auto-resume

```mermaid
flowchart TD
    RUNNING([Bot running]) --> GMCP_F{"game:char-data<br/>is_fighting = true?"}
    GMCP_F -- No --> RUNNING
    GMCP_F -- Yes --> STOP["Stop bot<br/>combatBreakPending = true<br/>cancel doAfter timers"]

    STOP --> FLEE{"flee typed<br/>while in combat?"}
    FLEE -- Yes --> CANCELLED(["Stopped — use pq start<br/>combatBreakPending = false"])

    FLEE -- "No — combat ends naturally" --> TIMER["Start 30-second timer"]
    TIMER --> WHICH{"preCombatState?"}

    WHICH -- turning-in --> RESUME_TI["turnIn()"]
    WHICH -- combing --> RESUME_COMB["sendAllCombSteps()<br/>(remaining steps only)"]
    WHICH -- navigating --> RESUME_NAV["recall + refreshMovement<br/>navigateToArea()"]
    WHICH -- other --> RESUME_REQ["requestQuest(fromRecall=true)"]

    RESUME_TI --> RUNNING
    RESUME_COMB --> RUNNING
    RESUME_NAV --> RUNNING
    RESUME_REQ --> RUNNING
```

## Quest stats

QP, gold, and duration are recorded for every completed quest and persisted in IndexedDB (`shatteredArchive.questbot`). Running aggregates (sums + counts) are stored rather than individual records, so the database stays bounded regardless of run time. Up to 20 completed sessions are retained; older sessions are pruned automatically.

| Alias | Action |
|-------|--------|
| `pq stats` | Print current session, all-time, and per-area summary to the terminal |
| `pq stats reset` | Wipe all stored stats and reset the current session |

### What is tracked

| Store | Key | Data |
|-------|-----|------|
| `sessions` | `startedAt` (timestamp) | Per-session: quest count, total QP, total gold, total quest duration (ms) |
| `alltime` | `'stats'` | Cumulative: quest count, QP, gold, quest duration, session count, first quest timestamp |
| `areas` | area name | Per-area: quest count, QP, gold, quest duration, last seen timestamp |

### Stats output (`pq stats`)

```
[QuestBot] ── Session ───────────────────────────────────
  Started 14:23   Duration 1h 42m   Quests 18
  Earned  1,860 QP   12,600 gold
  /quest  103 QP   700 gold   5m 40s avg
  Rate    1,085 QP/hr

[QuestBot] ── All Time ──────────────────────────────────
  89 sessions   1,247 quests   since 2026-01-15
  Earned  130,940 QP   875,000 gold
  /quest  105 QP   701 gold   5m 22s avg

[QuestBot] ── Areas (by quests) ───────────────────────
  gahboom hill          234 q    24,570 QP   105/q   5m 10s avg
  jovar                 187 q    19,635 QP   105/q   5m 58s avg
  elemental planes       98 q    10,290 QP   105/q   6m 12s avg
```

> **Quest duration** is measured from "May the gods go with you!" to the reward line. Session wall-clock time (used for QP/hr rate) is measured from `pq start` to the current moment or `pq stop`.

## Configuration reference

| Field | Default | Purpose |
|-------|---------|---------|
| `homeLocation` | `auto` (was `wargar` in the plugin) | `auto` takes the home from the character's clan or kingdom (see [quest-tool.md](quest-tool.md)); a home key is a choice and decides the navigation path arrays |
| `questDifficulty` | `normal` | `normal` asks for `pq request find` and walks the area paths as always. `elite` asks for `pq request find elite` and plays its steps (see "Elite mode"); it needs "Guide me for quests" on in the route window, and `pq start` says so and does not start without it. A character with no saved value is Normal |
| `startAlias` | _(empty)_ | Alias name executed before each quest cycle. If the alias holds the automation (a script sends `shatteredarchive:automation-hold`, as the buff script does while it casts), the bot waits in state `buffing` until every hold is released, then walks. A release with `cancelled: true` (the player typed `~` during the buffs) stops the bot instead; a hold never released ends after its timeout (default 2 minutes) and the bot carries on with a warning. A stop, a fight or a dropped connection drops the wait. |
| `beeContainer` | _(empty)_ | Container holding beeswax earplugs (e.g. `shelf`). Retrieved on auto-restart cycles only (`to_quest_master` path). Not retrieved on manual `pq start` or combat resume — use `startAlias` for those cases. Returned to container after resting |
| `gemPouch` | `gem pouch` | Gem pouch to put blue gems into after buying. Leave blank to skip the put step |
| `gemGoldThreshold` | `550` (was `600`; a saved 600 is kept) | Minimum gold required to trigger the gem merchant step. Set to `0` to always visit when the path is configured |
| `gemBluePrice` | `550` | Gold one blue gem costs (55000 silver); the count bought is the gold over this, in one `buy N blue` |
| `gemMaxPerVisit` | `10` | The most blues bought at one stop |
| `normalByMap` | `true` | A Normal quest is walked and combed by the map when "Guide me for quests" is on: the nearest room of the quest area first, the item asked for once per room, the next nearest when it is not there. Off, or no map: the built-in area paths |
| `waitOutBackoff` | `true` | Wait out the quest cooldown and ask again, instead of stopping |
| `travelBuffs` | `c fly, c pass, c invis self` | Travel spells as the commands sent, in this order; the Safety tab lists the abilities of the character's race and class to tick, and a command can be added or edited. The list is the same one Autopilot offers (`features/autoleveling/abilityOptions.ts`) |
| `stepRooms` | `{}` | JSON, step name to the room the step must be done in (`sell`, `buy`, `pouch`, `vault`, `egg`, `bees`); see [quest-tool.md](quest-tool.md) |
| `afterPickupRules` | `[]` | Per-area rules for after the pickup: a room to walk to, commands, a `sell`, and an optional `vault` condition; see [quest-tool.md](quest-tool.md) |
| `autoRestart` | `true` | Auto-loop on `You can now quest again.` |
| `debug` | `false` | Log each navigation step and state transition |
| `refreshCommand` | `cast refresh` | Command sent twice after recalling when movement is at or below one third of maximum. Set to `quaff potion` or any alternative |
| `eggQpThreshold` | `0` | Run `pq buy egg` at the start of the next cycle when QP reaches this value. `0` disables |
| `eggContainer` | _(empty)_ | Container to stash the egg in after buying. Defaults to `gemPouch` if blank |

## The quest master path and the route guide

The route guide of the map window reads the `quest_master` walk of the chosen home (with any `pq route set` edit applied) through `features/questMasterPath.ts`; the engine registers it with the first event it sees and nothing is sent by it. It only counts as a path when every command is a move or an `open <direction>`: a spell, `stand` or `enter` in the list means the route guide has no path (the bot itself still walks it). `questbot.plugin.routes.test.ts` checks that all five homes give a path of moves only. See [route-guide.md](../shattered-maps/route-guide.md).

The route guide's use of it, as built (the full flow is W6 and W7 in [../shattered-maps/route-guide.md](../shattered-maps/route-guide.md)): the plugin only offers the directions; the client remembers the recall room from the player's own `recall` or from the game's "You will now recall to this room." after a `bind`, keeps the rooms where quest masters spoke a quest, and, when the player typed `pq info`, takes the task master the game's "Return to … in <room> (<area>)." line names; otherwise at the pickup sets the nearest of them (and the room the directions lead to from the recall room) as the destination "Quest master". Nothing the plugin sends or walks changes.

## The route walk bridge

`features/questWalk.ts` is the one way the bot may ask the route feature to walk to the destination now shown (a quest step, the task master): `questWalk()` gives `start()`, `stop()`, `state()` (walking, arrived, the walker's ending line), `subscribe()`, `guideOn()` and `destination()`, or null before the app has registered it. It is the counterpart of `questMasterPath.ts`. The bot must call `start()` only while it is running (the player typed `pq start`, RUNLOOP-14); the walker asks `mayStartAutomation()`, and the emergency stop, a fight, a lost connection or another move ends the walk. Elite mode (below) is its one caller.

## Home path keys

| Key | Description |
|-----|-------------|
| `quest_master` | Walk from recall point to the quest master. Used on `pq start` and after combat resume |
| `to_quest_master` | Walk from resting room to quest master (includes buffs such as `c fly`/`c pass`). Used on auto-restart cycles only |
| `to_resting_room` | Walk from recall point back to the resting room |
| `rest_command` | Commands the way home itself needs (the helmet step); resting is the player's `afterQuestCommands` |
| `gem_merchant` | Walk from quest master to gem merchant + buy command. Empty = skip step |
| `justice_bind` | Walk to Arkane justice bind point |
| `icewall_port` | Walk to Icewall ship portal |
| `alth_port` | Walk to Althainia ship portal |
| `alth_arena` | Walk to Althainia via gaming portal |
| `tropica_port` | Walk to Tropica ship portal |
| `succubus` | `c gate bloody nose` gate path |

## Elite quest steps in the game (as seen in play, 2026-12)

Read from the game's own output over two evenings of Elite Find quests; other quest types (`help pq` lists find, hunt, investigate, recover, bounty, exterminate and rescue) and other difficulties were not seen. Every completed Elite Find was two question steps, then one action:

- the request, `pq info` and every `pq question` print the next step: "Question the <npc> at <room> in <area>."; after the second question the step is "Look for the cache at <room> in <area>." with "The trail leads <direction> from here.";
- at each spot the room text ends a flavour sentence with the command in bright yellow: `PQ question <npc>`, then at the cache `PQ move stones`, `PQ lift plank`, `PQ search sack` (or `boots`), `PQ dig` or `PQ open coffer` (the help also names `PQ FREE <name>`); the line is printed again at every look or entry;
- the action prints "You uncover <item>! Pick it up with GET."; `get` then picks the item up and `pq complete` hands it in; `pq info` also prints "Return to <taskmaster> in <room> (<area>)."
- `pq clear` gives three clears in an hour without a wait, and the quest bot's item list (`PICKUP_PATTERNS`) holds only five items while the game has more.

The route guide reads these lines to show the way and the command ([../shattered-maps/route-guide.md](../shattered-maps/route-guide.md)).

## Elite mode (`questDifficulty` = `elite`)

Typed `pq start` is the player's start; nothing is walked or sent before it (RUNLOOP-14). The bot then, in `features/questing/questEngine.ts` (`handleQuestLines` and the functions above `requestQuest`):

1. sends `pq request find elite` and reads the quest's header ("Elite Find - ..."): a Normal Find is played as before; any other type or difficulty stops the bot with one line and sends nothing more (their steps have not been seen);
2. on each step line waits for the route guide to set the destination, walks to it through `features/questWalk.ts` and, once in a room of the step, sends one `look` (the game prints the hint again at every look);
3. sends the yellow hint's command once per step (`PQ question <npc>`, `PQ dig`, ...). A hint that is not yellow, or the last step's hint printed again before the new step is walked to, is ignored. Rooms of an area can share a title: when no hint shows within 6 s the bot walks to the next room of the step it has not visited, and stops when all were tried;
4. on "You uncover <item>!" sends `get all.<keyword>`; the pickup is read with the route guide's `isQuestItemPickup` (the item the quest master named), so items missing from `PICKUP_PATTERNS` work; then the way back (step 5).
5. the guide shows the task master as the destination (the room `pq info` named, else the nearest known one); the bot walks there through the bridge and sends `pq complete` and `worth` when it arrives (or when it already stands in that room). When nothing is shown, the walk will not start or ends without arriving, or nobody takes the quest within 20 s, it says why in one line and uses the old way: `turnIn` (recall, the home's `quest_master` path, `pq complete`), once. A fight on the way back also finishes the hand-in the old way.

It stops, with one line, when: no route or no destination exists for a step, the walk cannot start or ends without arriving, a command is not followed by the game going on within 20 s (the command is never sent again), the item is not picked up in 20 s, `Quest cleared.` is read, the player types `pq stop`, the emergency stop is used, a player-kill interrupt, or the connection closes. A fight stops the walk like any fight; after it the bot types `pq info` to hear the step again and goes on. The route walker itself ends on a fight, another typed move and a lost connection.

## Ports walked by the map

A quest route goes from the task master to its area through a port (`justice_bind`, `icewall_port`, `alth_port`, `alth_arena`, `tropica_port`). When
`features/questing/questPorts.ts` names the room a port comes out in, the bot walks there with the map (published portals included), then goes into the area
as before. The table is empty until the portals are published and the rooms confirmed, so every port still uses the commands in `questHomes.ts`.

- A route you edited for that port (**Settings**, routes) is always used as written.
- When the map cannot set out (no such room, no way, no route support), the home path is sent, since nothing has moved yet.
- When the walk breaks off part way, the bot recalls, goes back to the task master and asks for another quest.

```mermaid
flowchart TD
  A["Quest area and room known"] --> B{"Arrival room known and path not edited?"}
  B -- "no" --> P["Send the home path"]
  B -- "yes" --> C["Walk by map to the arrival room"]
  C -- "could not set out" --> P
  C -- "broke off" --> R["Recall, task master, new quest"]
  C -- "arrived" --> S["Start to area, then comb"]
  P --> S
```
