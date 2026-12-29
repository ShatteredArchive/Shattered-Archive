# Quest tool

The quest automation (the old Quest Bot plugin, retired) runs as its own feature beside Autopilot. It is not a plugin: it has no entry in the Plugins menu, no plugin record and no `onEnable`. `useQuesting(connectionId)` in `MainContainer` builds one engine per connection, feeds it the game's text and stops it with the emergency stop. Nothing starts by itself: a quest run starts only from `pq start` typed by the player (or the Start button of the Quest window).

The state machine itself, the per-home walks and the stats are described in [questbot.md](questbot.md) (history of the plugin, still the best account of the quest cycle). This page covers how the tool is wired.

## Files

All under `apps/game-client/src/` unless noted.

| File | What it holds |
|---|---|
| `features/questing/questEngine.ts` | `createQuestEngine()`: the state machine. Reaches the game, the terminal and settings only through a `QuestHost`. Entry points `onEvent`, `onAlias`, `onEmergencyStop`, `onConnectionClosed`, plus `start`, `resume`, `stop`, `snapshot`. |
| `features/questing/questHost.ts` | `createQuestHost(connectionId)`: sends commands with the `shatteredarchive:send-command` event for that connection, writes terminal lines with `shatteredarchive:write-terminal`, reads the settings of the current character. |
| `features/questing/questConfig.ts` | The settings: defaults, the user layer and the per-character layer, `resolveConfig`, `saveConfigPatch`, `migratePluginRecord`. |
| `features/questing/questHome.ts` | `resolveHome`: which of the five homes a character quests from, and where that came from; the clan and kingdom names of each home (`HOME_AFFILIATIONS`). |
| `features/questing/affiliation.ts` | The clan and kingdom the game named at login (`game:character-login`), kept for that session only. |
| `features/questing/recallKingdom.ts`, `recallKingdomBinding.ts` | The kingdom around the room the character's recall leads to: the map's recall tracker, its room-to-area answer and the site's kingdom flags. |
| `features/questing/questStatus.ts` | A store of the engine's snapshot (`useSyncExternalStore`): what a window shows. Gold and QP carry the time they were read (`ageOf`). |
| `features/questing/questController.ts` | `start()` and `stop()` for a button or a typed command, with the in-game check and the held-stop check; `command(input)` for the typed words. |
| `features/questing/questCommands.ts` | `tryQuestCommand(input)`: the typed `pq start`, `pq resume`, `pq stop`, `pq status`, `pq stats`, `pq route`, `pq debug`, `pq areas` lines. Anything else (`pq request`, `pq info`, `pq complete`, ...) is not taken and goes to the game. |
| `features/questing/clearLedger.ts` | The engine's own count of `pq clear` in a rolling hour (3 free, then 1, 2 and 5 minutes), saved per character by `questHost` (`questing-clears-v1:<characterKey>`). |
| `features/questing/travelBuffs.ts` | The travel spells (fly, pass door, invisibility): their cast commands and the game's on and off lines. |
| `features/questing/afterPickup.ts` | The after-pickup rules: the `afterPickupRules` setting parsed into per-area rules. |
| `features/questing/questSettingsSchema.ts` | The settings fields (labels, kinds, choices) the window and the tests read. |
| `features/questing/questWindowModel.ts` | The window's words and tables: the tabs, which settings sit in which tab (`TAB_SETTINGS`), where the home came from, why a start was refused, the countdown. |
| `components/QuestWindow.tsx` | The window: header (character, home, state, Start, Resume, Stop), the scope switch, the six tabs. |
| `components/quest/QuestSettingsPanel.tsx`, `RunTab.tsx`, `StatsTab.tsx` | The settings fields of one tab (layered store), the Run tab, the Stats tab. |
| `hooks/useQuesting.ts` | The binding: three event-bus listeners with their own keys, the emergency stopper, a one second status tick. |
| `features/worldmap/route/questLine.ts` | The game-text parsers the engine and the route guide share (the quest header, the step lines, and the `pq info` lines below). |

## Wiring

- `useQuesting` registers `ListenEvent` with the keys `QuestEngine::raw-data`, `QuestEngine::char-data` and `QuestEngine::close`. A default key is per event name, so a second default-key listener would replace the first; the unique keys prevent that.
- `onEmergencyStop('questing', ...)` ends the run and returns `'Quest'` when something was running. The engine sends nothing on the stop. The stopper only runs for the typed binding (see [emergency-stop.md](emergency-stop.md)).
- A typed `pq ...` line reaches `tryQuestCommand` through the `aliasFallback` of `features/userScripts/runtimeSingleton.ts`, after the player's own aliases and the plugin aliases. With no controller (the hook unmounted) it takes nothing.
- On unmount the engine is stopped quietly, the controller is cleared and the status store is reset.
- A start is refused with a terminal line when no character is in the game (`characterStore`), while the emergency stop holds a script start (`mayStartAutomation()`), when a run already exists, and for an Elite difficulty with the route guide off.

## The window

The window floats: no backdrop, no focus taken, dragged by its header and resized from its corner (`useFloatingPanel`, saved under `shatteredarchive:questwindow:v1`), so the command input behind it keeps working. Whether the map, the route window and this window were open is kept (`hooks/useRememberedOpen.ts`, `shatteredarchive:windows-open:v1`) and they come back after a restart. Each setting has a one-line description and an (i) that opens its longer help (`help` in `questSettingsSchema.ts`).

Game > Quest… (the item after Autopilot in `MainMenuBar`, opened by `MainContainer`, which passes the window the hook's `status` and `controller`) opens `QuestWindow`. It owns no bot state: the engine runs from `useQuesting`, and closing the window stops nothing. Opening it sends nothing.

- **Header:** the character in the game on this connection, the home with where it came from (`homeLine`: "from your clan or kingdom", "from your recall room, a guess", "your choice", "your default home"), the state, Start, Resume and Stop (Resume: see "Resume after an interruption" below). Start and Resume are disabled with the reason beside it when the controller is not ready, no character is in the game, or no home is known; a start the engine refuses (`held`, `guide-off`, ...) shows the engine's reason (`refusalText`). There is no Pause: see amendment A4.
- **Tabs** (`role="tab"`, `aria-selected`): Run (state, quest, attempt, the time to the next quest, the session figures with the age of the gold and QP readings), Quests (difficulty, avoided areas, backoff, the delay; the "Guide me for quests" requirement with its state and a button for the route window), Routes (home, shortcuts, return by recall, the after-pickup rules, the route editor), Shopping (gem pouch and threshold, egg, bees), Safety (the gates as facts, then auto restart, start alias, travel spells, refresh and the movement settings, debug), Stats (the saved totals and areas, Reset behind a question).
- **Scope switch** above the settings tabs: "My defaults" or the character in the game. With no character (or a character of another connection) only "My defaults" is offered. Each field is saved at once into that layer (there is no Save button); a value equal to the layer below is not stored. A field names its origin (built-in default, my default, this character) and offers "Use my default" or "Use the built-in default" to stop overriding. A field edited under "My defaults" that the character overrides says the character keeps its own value.
- **Seen:** under the header's character, `profileLine` says the level, race and class this browser last learned (`features/character/characterProfile.ts`, storage `character-profile-v1`, one record per character), or "not seen yet". The profile is learned from the login data, the score sheet and the identity the score sheet fills, so nothing is sent. A class is kept only when the served class catalog names it; a race only when it looks like a race name. `resolveClass({chosen, seen, lastKnown})` is the order the tools use (choice, seen, last known, default Warrior) and returns its source; the default is never reported as seen.
- The route editor is `PluginRoutesField`, reused unchanged. The saved statistics are the browser's and account-wide.

## Settings and storage

Settings keep the plugin's thirteen keys and defaults and add the Phase 4C ones (`moveRefreshBelow`, `buffRetries`, `requestDelaySeconds`, `avoidAreas`, `waitOutBackoff`, `travelBuffs`, `afterPickupRules`, `returnByRecall`, `walkWhenShorter`, `useShortcuts`; described below). They are layered: defaults, then the user's own values, then the values of one character. Each layer stores only what differs from the layer below it.

| Key | Holds |
|---|---|
| `questing-user-v1` | The user layer. |
| `questing-char-v1:<characterKey>` | One character's overrides; the key is `<connection>::<lowercased name>`. |
| `questing-migrated-v1` | Set after the first migration of the old plugin record. |

The migration reads the plugin's saved config (`shatteredArchive.plugins.installed`, id `questbot`) once, copies its non-default values into the user layer, and never writes or deletes the plugin record. A record of a plugin that is no longer registered is left exactly as stored by the plugin list's pruning.

The stats (`shatteredArchive.questbot` in IndexedDB) are unchanged.

## What the engine keeps itself

The engine does not lean on the game's messages to know where it stands; the lines (`pq info`, `You can now quest again.`) only re-sync it after a disconnect or a missed line.

- **Clears.** Every `Quest cleared.` (the bot's own or the player's, also while the bot is not running) goes into the clear ledger. The game gives 3 free clears in a rolling 60 minutes; the 4th waits 1 minute, the 5th 2, the 6th and later 5, and a turn-in gives the latest clear back (`help pquest`). After a clear the next request goes out after `requestDelaySeconds` (default 1), or after the game's wait when no clear is free. The ledger is only an estimate (a missed turn-in refund or a clear made elsewhere makes it over-count), so the game's own `You can clear this quest without a wait.` (printed with a quest assignment and by `pq info`) overrules it: the next clear drops the ledger's surplus (`assumeFree`, at most 2 clears kept) and asks again after the plain delay. The word is used once, by the next clear. The ledger is reset by a start and by a closed connection.
- **Avoided areas.** `avoidAreas` ("Areas to avoid" in the window) lists the areas the player does not want in any quest (the Ivory Waste trophy room, for example). An Elite quest is checked against the area its first step names; a Normal quest against the area of "Look in the general vicinity of <area> for <room>!". A quest resumed from `pq info` is never cleared for its place: it is the player's. The window picks them from a checklist of the map's continents, areas and subzones (A to Z, a box narrows it; `components/quest/AreaChecklist.tsx`), saved as comma separated names. A name matches the area the step names, or a whole-word match anywhere in the step line (a picked subzone). A request in one is cleared at once, before any walking, as long as a clear is free; with none free the bot waits out the game's delay and clears it anyway (`waitOutBackoff`, on by default), or takes the quest when it is switched off. Avoid clears do not count toward the three bad quests that end a cycle.
- **A step walk that reaches look-alike rooms.** When the walk ends in a room of the step but the map "cannot tell whether this room is the destination" (a cavern of rooms with one title, one of which the map holds with other exits), the bot looks once: the hint shows if the quest's mob is there and the step goes on; with none it clears the quest and asks anew, as for a refused move, instead of standing still until the player presses Resume (2026-12-26, during a bloodbath: the arena's `BB>` lines were not the cause).
- **A quest the bot cannot place.** A quest just asked for whose type is not a Normal or Elite Find (hunt, bounty and the rest: their wording was never read from the logs, so the map cannot be asked for their place) is cleared and asked for anew, once, counted as a bad quest; one resumed from `pq info` stops the bot with a line instead. An Elite step walk the game refuses (`Alas, you cannot go that way.`, a way that stays shut, a gate that took the bot nowhere: the route walker's "the move failed", "still shut" and "did not take you anywhere") is treated the same way, and so is a walk the map itself cannot carry on (the room the bot stands in "is not on the map", as when the game renames a hallway the map still holds under its old title; "not sure which room", "no other way was found", "no route from here", "the move was not confirmed", too far to search, the map could not be read; on 2026-12-25 a run stood still for four minutes in such a room because only a refused move was recovered): the bot recalls, walks to the task master, clears and asks anew; a walk ended by "the destination changed" (the guide moved the quest's destination, as an Elite step names the next place to go) goes on toward the destination now shown, and stops only when that is not the quest's (a place the player chose); a walk ended by the player, a fight or a lost connection still stops it. The refusal only reaches the bot after the route walker has given up: the walker first re-plans up to three times around an exit the game answers "Alas, you cannot go that way." (see the route guide), so one phantom map exit no longer clears the quest. When a Normal quest's place cannot be worked out (no route, no area in the built-in paths, every room combed) it is cleared the same way.
- **A step with several rooms of one title** (three Ice Crystal Caverns in the Venerable Forest). The step's destination holds every room of that title. An arrival clears the destination, so `QuestWalk` keeps the walk's goal (`goal()`) and the bot narrows it to the rooms it has not looked in (`narrow()`), then walks on and looks again, until the hint shows or none is left (then it stops). In a stretch of look-alike rooms the locator is never sure which room it is in, so the arrival says which room the route led to (`arrived.room`, read by `here()`), and the next search starts from that room (`reckonedRoom` in `routeService.ts`, see `docs/shattered-maps/locating.md`). Before this, `here()` was null in such rooms, the bot had looked in no room it knew, and it stopped with "No hint showed in the rooms of this step" at the first cavern. Two more rules belong to this flow. (1) A step that names the room the bot already stands in (the pilgrim at the Ice Crystal Cavern, asked for from a cavern of the same title) is arrived at the moment the guide sets it, which clears the destination: `beginStepWalk` reads `goal()` (the shown destination, else the one just arrived at) and looks at once instead of stopping with "The route has no room for this step". `QuestWalk.newStep()` is told when a step line begins, so the arrival of the step before (compared by object, as two steps can name the same place) is never taken for the new step's goal. (2) The bot does not wait out the hint timer after a `look`: it sends the sentinel (`worth`) behind the look, and the game's answer to it comes after the room and its hint, so a step with no hint in a room moves on after the game's answer (about half a second) and not after the six-second wait, which stays as the ceiling (plus the lag the command log still counts).
- **Movement.** The engine reads `move` and `max_move` from `game:char-data`. Before a long walk with movement at or below `moveRefreshBelow` percent it casts `c refresh` once, waits for `You feel less tired.` or `You feel fully refreshed!` and the prompt's new points, and recasts on `You lost your concentration.` or silence up to `buffRetries` casts (about a third of casts fail). Unknown movement falls back to the old two casts. A stop, a fight or a closed connection drops the wait.
- **Travel buffs.** `travelBuffs` is a comma separated list of the commands to send (default `c fly, c pass, c invis self`; empty turns them off), cast one at a time before a walk. The window offers the character's class abilities in a pull-down (`components/quest/PickerDropdown.tsx`: only its button shows until it is opened; the areas to avoid use the same one) with the commands in use listed below it to add and edit (`components/quest/AbilityChecklist.tsx`; the grouping and level tags are `features/autoleveling/abilityOptions.ts`, the same list Autopilot's Combat step uses). Fly, pass door and invisibility are known by their lines below (a bare name saved before the setting held commands still works); any other command is cast once for each quest and taken as on. Success lines: `Your feet rise off the ground.`, `You turn translucent.`, `You fade out of existence.`; wear-off lines: `You float gently to the ground.`, `You feel solid again.`, `You are no longer invisible.`. A cast that prints nothing means the spell is already on. A failed cast is retried up to `buffRetries`; with no mana the bot says so and goes on.
- **Order of preparation.** Each quest starts with the start alias (the player's buff script, `startAlias`; a name that matches no alias is reported in the terminal instead of being skipped silently; a quest resumed from `pq info` gets it too), then the travel spells, then the gate or the walk. The travel spells are cast before the home's gate, not after it: they stay on through the gate. They are sent in the order of the "Commands sent before a walk, in this order" list on the Safety tab; the ▲ and ▼ buttons beside each command move it one place earlier or later (the first cannot go up, the last cannot go down).

  **The start alias is announced and waited for.** The run prints `[QuestBot] Start alias: <name>`, or once per run `No start alias is set for this character or in your defaults, so no buffs script runs before the quest (Safety tab).` when none resolves. A script that holds the automation (`shatteredarchive:automation-hold`/`-release`) is waited for as before. A script that does not (a `buffs.cast` global that sends `a`, waits for the affects and sends the casts) is waited for by watching the game: the host's `onCommandSent` (`shatteredarchive:command-sent`, fired for every line that really reaches the game) sees the lines the alias sends. The game works through the character's commands strictly in order and each cast holds the queue about 3 seconds, so a count of prompts or a quiet clock says nothing about whether the casts are done (a tick, a channel line or another sender's answer is a prompt too). Once the alias has sent nothing for 2.5 seconds (`ALIAS_QUIET_MS`) the bot sends the sentinel `worth` (`autoleveling-queue.ts`, the drain barrier) and goes on only when the game answers `Your current worth:`, which it can do only after every line sent before it. A line the alias sends behind the sentinel is asked for again. An alias that sent nothing needs no sentinel. After 120 seconds of an alias that keeps sending (`ALIAS_MAX_MS`), or 3 minutes (`BARRIER_CEILING_MS`) with no answer to the sentinel, the bot says so and goes on. A stop, an emergency stop, a fight or a closed connection drops the wait, and a late answer sends nothing. A host without `onCommandSent` does not wait. Another sender's `worth` answer (a plugin, the player) can close the barrier early: the reply waits below still add the queued lag, so that is bounded. Every reply wait of the run (the refresh cast, a travel spell's cast, the gate) is its base time plus the lag the game still has queued, read from the shared command log (`sharedCommandLog()`, fed by the same `command-sent` event, the one owner of that listener).

  **The travel spells read the game's own list of affects.** For fly, pass door and invisibility the engine asks `getAffects()` (`features/affects/affectsStore.ts`, the store behind Autopilot's buff tracking, ticks left in `d`): present with five or more ticks left is skipped, absent or below five is cast again (`TRAVEL_MIN_TICKS`); only a spell the store does not know (a custom command such as `c haste`) falls back to the on/off lines the bot saw this run. Cast lags come from `BUFF_CATALOG` (`autoleveling-buff-catalog.ts`, `lagSec`; 3.1 seconds when the catalog has none) and are added to the same `sentLog`.
- **The route is found before the walk starts.** A destination set by the guide has its route searched by the route service, and the service only searches while something holds it. `QuestWalk.settled()` (and `goToPlace()`, and a narrowed destination) holds it, waits for the search of THIS destination (not an earlier one's route) up to twenty seconds, and the hold passes to the walk when it starts (`features/questWalk.ts`). Before this the walk could start on the empty "searching" state and stop with "There is no route to walk", although the route appeared a moment later.

**The helmet at the end of the run.** The beeswax earplugs sit in the helmet slot, so a home's `rest_command` begins with (or contains) `wear helm` to put the normal helmet back on. `restCommands()` in `questEngine.ts` sends that step only when the earplugs container (`beeContainer`) is set; with none set nothing took the helmet off and the step is left out (a run that rested with a "wear helm" nobody needed, 2026-12-26). The route editor still shows the built-in route unchanged.

**What the player does when the run home is over.** `afterQuestCommands` (Routes tab, "After the quest is handed in"; commands split on `;` and on lines, blanks dropped) is sent after the home's own last commands and the helmet: `restCommands()` is `homeRestCommands()` (the home's `rest_command`, helmet step as above) followed by these, at every place a run home ends (the hand-in, and the rest after three failed quests). Nothing in it is walked or checked, and it is empty by default. Every home's built-in `rest_command` is only `wear helm` now (Darkonin's is empty), so a way ends where its last step ends (Shadow at `enter mirror`); the old `land`, `stand` and `rest <furniture>` (`rest pew`, `rest slab`, `rest cot`, `rest blanket`) are what a player now puts here.

**Rest at quest master.** With `restAtQuestMaster` on (Routes tab, off by default, every home), the run home ends with the quest master. After the hand-in there is no second recall; after a gem store or vault trip the bot recalls and walks `quest_master`, as it does after three failed quests. The next request sends only `stand` and the `c ...` casts of `to_quest_master`, then asks, with no walking and no home gate, so the character has to stay put. It goes by where the last run home left the character, not by the setting at that moment. `rest`, `sleep` and `sit` lose their furniture argument (it is in the resting room), and the bees container has to be carried. `returnToStart` comes first when both are on.

**Before a recall.** At a start, a resume, a resume after a fight and after a walk back to the start room, the engine first places the player (a `look` when the map cannot) and asks the map for the home's task master (`QuestWalk.goToTaskMaster`: the room the home's `quest_master` walk leads to from the recall room, so another kingdom's master is never picked). Standing there, it sends no recall and walks nothing. A map walk with fewer moves than the home path is walked (`walkWhenShorter`); a tie, a way over the sea, no route, a failed walk or a recall room not yet learned means recall as before.

**A quest already in hand.** `pq info` does not say whether the item was picked up, so a resumed quest first reads `inventory` (closed by a `worth` sentinel). Carried: to the task master by the rule above, then `pq complete`. Not carried: on to the quest's place, by the map from where the player stands when the map plays it; the built-in area tables start at the recall room, so they still recall.

**The next quest after a walk back.** The home's `to_quest_master` starts in the resting room, so from the start room (or from a walk back still under way, which is given up) the bot sends only its `stand` and casts, then recalls and walks `quest_master` (or takes the home's gate).

Verminasia is on the Arkania continent, so its `justice_bind` goes overland from the quest master instead of through `enter ark`.

**Back to the room the bot was started in.** With `returnToStart` on (Routes tab, "Return to the room I started in"), a start notes the room the player stands in when the map is sure of it (`takeStock`: `QuestWalk.here()`, kept as `startRoom`; taken at every start so the setting can be switched on later, and said once only when it is on). After the hand-in, the gem store and the vault, `backToStart` replaces the walk to the resting room: it waits until the game has answered a `worth` sentinel sent behind everything before it (always, not only when the command log shows lag: the gem store's walk is plain moves, a buy and a put, which carry none, and on 2026-12-26 the map walk back started on top of that queued walk, its moves interleaved with it, the bot ended in a shop, cast a gate there and recalled after the 15 s wait), then shows the way to that room by its id (`QuestWalk.goToRoom`, destination source `map`) and walks it with the same walk the pickup rule uses (`walkTo`), so the route takes the shortcuts and portals any route takes. On arrival it sends the home's non-resting commands (the helmet), the player's `afterQuestCommands` and the bees; the home's resting furniture is left out. When the map could not place the player at the start, has no way, will not start the walk or ends short of the room, the bot says why and rests as usual (a recall and the home's way). A stop ends the walk.

## When the game answers late (a timer macro, a cast)

A cast holds the game's input queue for about three seconds, and a move sent behind it is answered only when the queue reaches it. A user timer script that sends a cast (a food macro: `c 'create food'`, `drink`, `get`, `eat`) in the middle of a walk therefore delays the next room. On 2026-12-26 that made the movement tracker call the move stalled after 1.2 s, the walk ended with "the move failed. (timeout)", and the bot recalled and cleared a good quest. Three layers now cover it:

1. **The tracker waits out known lag.** `movementTracker.setBusyAllowance` is given the shared command log's allowance (`pages/MainContainer.tsx`). A move queued behind a cast is timed from when the game is expected to be done with it, plus `BUSY_MARGIN_MS` (2 s, because the estimate of a cast runs short). With nothing queued the timeout is the plain 1.2 s.
2. **A stalled walk is resumed, not given up.** When a walk still ends with "(timeout)" or "the move was not confirmed", the engine (`resumeStalledWalk` in `questEngine.ts`) waits until the game has answered everything sent (the `worth` sentinel), sends `look` so the map places the character, and walks on. Two tries a quest; a refusal by the game ("Alas, you cannot go that way") is still given up at once.
3. **The bot hears user timers.** `userScriptRuntime.tickTimers` dispatches `shatteredarchive:user-timer-fired` (`{ id, name, group?, intervalMs, at }`; constant `USER_TIMER_FIRED_EVENT` in `userScripts/userTimerEvent.ts`) before a timer script runs. The host passes it to the engine as `onUserTimer`. A stall within 30 s of a timer firing is put down to the timer and does not use up the two tries (up to six a quest), and the debug line names the timer. The engine cannot see what a script will send, only that one ran; the lag itself comes from the command log.

## Resume after an interruption (the Resume button, `pq resume`)

A player attack ("Help! I am being attacked by ..."), a fight, a stop or a lost walk leaves the character wherever it was, with the quest still on in the game. **Start** with that quest active reads `pq info` and then recalls and walks from the task master's hall, which throws away a long walk. **Resume** (`QuestEngine.resume`, `QuestController.resume`, `beginRun(api, true)` in `questEngine.ts`) carries the quest on from where the character stands:

1. The same refusals as a start (no character, the emergency stop held, a run going, no home, Elite with the route guide off). It also takes over from the automatic "Combat ended: resuming in 30s" countdown a fight left, so two runs never walk at once (a Start now does the same).
2. It sends `pq info` and reads the answer. The route guide turns the quest's lines back into the destination, so nothing depends on what the route window still shows. **No active quest** (not on one, a cooldown, no answer) ends the run with "Nothing to resume: ... Press Start to begin a quest" and asks for nothing.
3. A Normal quest walked by the map (`normalByMap`) goes straight to the map comb with no `recall`; the start alias still runs first, like a start. With the map off, the area tables are written from the recall room, so a resume recalls like a start. An Elite quest walks to the step `pq info` names, as it always did after a start (no recall).
4. **Re-placing the bot.** The route is searched from the character's room, so the directions follow the place. When a resumed walk cannot start from it, `realign` puts the place right, once each: a `look` when the map does not know the room (`QuestWalk.here()` is null: the map places the character by what the game shows), then a `recall` when the room is known but no way leads from it, or when the way shown crosses the open sea (`routeAtSea`, which a character on foot cannot walk, as in the way back to the task master). After either it waits for the game to answer (the `worth` sentinel), lets the route be searched again from the new place (`QuestWalk.settled()`) and tries the walk again. A Normal quest whose walk still cannot start falls back to the area tables (the character is at the recall room by then); an Elite quest stops with "The route could not start". A stop at any point ends the wait. A run that is not a resume never re-places itself.
5. **The room the run began in** (`returnToStart`) stays the one noted by the earlier start when there is one; a resume notes the room only when none was kept, so the walk back after the hand-in does not go to where the fight happened.

Not covered: a quest whose item is already in hand when the run broke off. `pq info` still shows its place, so the walk goes there and finds nothing; hand it in yourself, or clear it. Tests: `questEngine.resume.test.ts`, `questController.test.ts` (resume, `pq resume`), `QuestWindow.test.tsx`.

## After the item is picked up

`afterPickupRules` is a JSON list, one rule per area: `{"area", "room", "commands", "sell"}`. No rule is built in; each player keeps their own in their own settings. The game's command stack is cleared (`~`) once, when the rule starts and before its commands; the hand-in does not clear it again, because a `~` after the burst cancels the commands the game still holds (`get all cabinet` under lag, 2026-12-26). With no rule the hand-in clears it as before. A rule's `item` (else `vault.item`, else the word after `sell`) names what the rule collects: the sale and the vault trip happen only when the game says `You get|take … <item> … from …` after the burst; with nothing collected the bot says `No <item> was collected, so there is nothing to sell.` and goes on (a rule whose sell is a bare `sell all` has no item and always sells). When the quest's area has a rule the engine walks to the named room by the map (`goToPlace` on the route bridge, a room found by title), sends the commands in one burst (`QuestHost.sendBatch`: one send event per command in one synchronous loop, because the game does not split `;` itself), then goes on to the hand-in without a second `recall` if the burst had one. `sell` commands are kept for the gem merchant: after the hand-in the bot walks to the merchant even with gold under the threshold, sells first, and buys blues only when the gold reached the threshold. With no merchant path for the home the bot says the sale was not made. A rule that cannot be followed (no route, no such room, the walk ended short of it) is skipped with a terminal line and the commands are never sent in the wrong room.

After a pickup, at any difficulty, the bot recalls and walks the home's path to the quest master: a Normal quest always does, and an Elite one does while `returnByRecall` is on (the default). `returnByRecall` therefore only decides the Elite return: on, it returns as the player does, `recall` and the home's path to the quest master; off, it walks the whole way by the map. `walkWhenShorter` (default on, Elite only, and only with `returnByRecall` on) skips the recall when the map's way from where the bot stands is shorter: after the pickup the bot reads the route to the task master the guide shows (`QuestWalk.routeLength()`, the moves of the route now shown), compares it with the moves of the home's `quest_master` path from the recall room (the recall itself costs no moves), and walks from here only when it takes fewer. It recalls when the home path is not plain movement, the guide shows no task master, the map has no route, the guide could not read the line, or a rule already recalled; standing in the task master's room it hands in at once. The comparison waits for the route search (normally instant, at most twenty seconds). `returnByRecall` off still walks the whole way by the map. A way by the map that goes over the open sea (the route lists the Oceans continent among `continentNames`; `QuestWalk.routeAtSea()`) is never walked, whatever the setting: the map links the coasts of the continents, and on 2026-12-26 a bot in Icewall walked towards Arkane until the game said there was no way on. The bot says so and takes the usual way (recall and the home path).

## Shortcuts

A gate works within one continent. Crossing continents is the clan or kingdom portal on foot, then the gate; a portal or a nexus the player has used before is a bonus: the route window's options choose which of gate, portal and nexus a route may use and where the glittering stones are kept (`useGate`, `usePortal`, `useNexus`, `stoneContainer` in `routeSettings.ts`). A portal or nexus cast takes `glittering` out of that container and holds it first (`get glittering <container>`, `hold glittering`), because the cast burns the stone: `You draw upon the power of a glittering white stone. It flares brightly and vanishes! A shimmering gate rises up before you.` With no container named the player holds a stone. The Quest window's Routes tab says so and opens the route window.

`useShortcuts` (default on): for a home with a gate (`HOME_SHORTCUTS` in `questHomes.ts`: Shadow has `c gate slum lord`), the bot casts the gate instead of recalling, waits for `You step through a gate and vanish.`, then walks to the quest master's room by the map. `You failed.`, `You lost your concentration.` recast up to `buffRetries`; no mana walks the usual path. **The gate goes into an empty queue.** After `stand` and the travel spells the bot sends the sentinel `worth` and casts the gate only when the game has answered it (skipped when nothing that carries lag was sent since the game last answered), so a failure line of an earlier queued cast is never taken for the gate's. The answer is waited for 4 seconds PLUS the lag still queued (`lagAllowanceMs` over the shared command log, the helper Autopilot uses): a cast delays the NEXT command by its lag (about 3.1 seconds, 6.1 for imbue). **The room says what the gate did.** The host's `roomKey` (room title, sector and sorted exits from the game's room data) is read just before the cast. After `You step through a gate and vanish.` the bot waits for the next prompt (at most 3 seconds, `GATE_SETTLE_MS`) and reads it again (the prompt can come before the host has read the new room, so an unchanged room is looked at every 100 ms for up to 2 seconds, `ROOM_LAG_MS`, before it counts: without that the gate fell back to the usual way 9 ms after landing, 2026-12-26): still unchanged means the gate did not take the bot, and the checked fallback runs (one visible line, then the usual way); changed, or a room that cannot be read before or after, goes on by the map. With no answer in time the bot sends the sentinel and reads the room after the game has answered: changed means the line was missed and the walk goes on by the map, unchanged or no answer for 3 minutes means the fallback, with a line saying how long it waited. A late gate line while the sentinel is out still answers the gate. The recall and the whole path are sent once the game is through its queue, never as a burst behind queued casts. **The gate's lag counts from the moment it opens.** The game's answer to the first move after a gate comes 2-3 seconds late (the bot recalled 1.2 seconds after its first move, 2026-12-26), so once the bot has landed (and cast the travel spells) it records the gate in the command log again and sends the sentinel `worth`: the map walk starts only when the game has answered it, and no answer in 3 minutes (`BARRIER_CEILING_MS`) is the checked fallback, with the line "The game did not answer in time after the gate". A host without `roomKey` takes the game's line as before. If the gate opened but the map cannot take the bot on, the bot recalls and walks from the recall room.

## Which home a character quests from

The home is resolved for the character in the game on the connection, again at every start (`resolveHomeFor` in `questHost.ts`, handed to the engine as `host.resolveHome`). The order, and what the window shows next to it:

| Step | Source label | Notes |
|---|---|---|
| 1. The character's own choice (the `homeLocation` setting at the character layer set to a home) | your choice | `auto` is no choice. |
| 2. The clan, then the kingdom, the game named at login | from your clan or kingdom | Names are matched case-insensitively across long and short forms (`affiliationKeys` in `who-line.ts`): Wargar, Shadow (clans), Thaxanos, Darkonin, Verminasia (kingdoms). A name that belongs to none of the five (New Thalos is a kingdom, not a home) is unknown and falls through, never to a wrong home. |
| 3. A renegade or loner (the game said both flags are false): the kingdom around the recall room | from your recall room, a guess | Only when the recall tracker is sure of the room and that area is one of the five kingdoms. A guess never overrides a choice or a named affiliation. |
| 4. The user's default home (the `homeLocation` setting at the user layer) | your default | A character set to `auto` does not fall back to it. |
| 5. None | not chosen | A start is refused with one line asking the player to choose a home. |

The clan and kingdom are said once per login, so they are forgotten on the quit line, on a dropped connection and when another login arrives; a login that does not carry a field says nothing about it, which is not the same as having none. A character that quits or is replaced by another login on the connection ends a running quest with one line. When a choice or an affiliation points at a different home than the recall room's kingdom, the status carries `recallHome` so the window can note it once.

## What `pq info` and the cooldown do

A start does not request a quest blindly. The engine sends `pq info` first (state `asking`) and acts on the answer:

| The game says | The engine does |
|---|---|
| `You may request a quest now.` | Walks from recall and sends the request. |
| `You aren't currently on a quest.` alone | Waits 1.2 s for more lines, then requests. |
| `Next quest in # min # sec.` (hours, minutes, seconds, each optional) | Stays idle with the wait shown and `nextQuestAt` set; asks for nothing until `You can now quest again.` (with auto-restart off it says so and asks for nothing). |
| An active quest: `Time remaining: ...`, `Recover <item>.` or `You are on a quest to recover <item>!`, `Look in the general vicinity of <area> for <room>!` | Normal: takes the item, area and room, recalls and walks there. Elite: the existing step machinery takes over (route guide on). If the item and place cannot be read it stops and says so. |
| Nothing it can read within 5 s | Asks for nothing, stops the run, says so, and keeps the shapes of the unread lines (digits as `#`) in the debug output. |

After each reward (`granting you N quest points`) the engine sends `pq info` once more: the `Next quest in ...` answer sets `nextQuestAt`, so the Run tab counts down live instead of showing "unknown", and `You may request a quest now.` leaves it empty. The same reward saves its run time (`cycleMs`: from the last reward, or from the start of the run for the first) with the all-time totals (`totalCycleMs`, `cycleQp` in `questbot-stats-idb.ts`); the Stats tab and `pq stats` work "Quest points an hour" from them (waits included), and the Run tab shows the session's rate, projected once at each reward from the session's average (its quest points over the time from its start to that reward, scaled to an hour: `projectedQph`, kept by the engine as `sessionQpPerHour`), so it holds still between rewards instead of falling with the clock; "—" before the first reward. A record saved before these were kept shows "—" until new rewards come in.

`You can now quest again.` starts the next quest only when the engine is running, idle and `autoRestart` is on; in any other state it is ignored. A `Next quest in ...` line while a request is out means the game refused it: the engine goes idle, hands the attempt back and keeps the time. The time never starts a send by itself; only the game's own line does.

## Gem store stop

After a hand-in the engine walks to the home's `gem_merchant` path, sends the sales of what the quest gave (so it is not carried into the next visit) and, when the gold last read reaches the threshold, buys blue gems with one counted command (`buy 3 blue`). `gemStop.ts` decides the count: gold over `gemGoldThreshold` (default 550 gold, the price of a blue is 55000 silver), divided by `gemBluePrice`, capped by `gemMaxPerVisit` (default 10). With none affordable the engine says so and buys nothing. With a pouch set (`gemPouch`) the gems are put in it (`put blue 'gem pouch'` for one, `put all.blue 'gem pouch'` for more). The home's store route comes from the Routes tab (`gem_merchant`); learning it from the room the player stands in is deferred.

### Sell the item, or keep it for the vault

A rule of `afterPickupRules` can carry a `vault` object beside `sell` (`afterPickup.ts` `VaultRule`, `saleDecision.ts`): `{"commands":"put flatware vault","item":"flatware","baseGold":150,"whenShopHolds":3,"whenOfferBelow":100,"room":"Chamber of Repose"}`. At the store the engine sends `list`, reads the Qty column of the row that names `item` ("[Lv Blues Silver Qty] Item", a row "[40 0 16665 2 ] a set of golden flatware"; "--" is none) and decides: keep it for the vault when the shop holds at least `whenShopHolds`, or when the estimated offer is under `whenOfferBelow` gold (either one is enough; 0 means not checked). Otherwise it sells. A list with no row for the item in 3 seconds sells, and says so.

- **The estimate.** The 2026 logs show the shop paying 150 gold for the first set and then 112, 84 and 63: a quarter less for each set it already holds (`150 * 0.75^held`, rounded down), and back to 150 some hours later. The offer is therefore an estimate from the quantity and `baseGold` (what the shop pays for the first one; required with `whenOfferBelow`). The real offer is only known after the sale ("You sell a set of golden flatware for N silver and N gold pieces."). The shopkeeper's own "value" answer is not in the logs, so it is not used.
- **The vault trip.** A kept item is put in the vault after the blues are bought: recall, the home's `vault` route (Routes: "Recall to the vault room", built in for Shadow as the recall walk to the Chamber of Repose, where its mystic vault is; empty for the other homes until set), the room check, the `commands`, then the usual recall and walk to rest. With no `vault` route for the home the item is sold instead, and one line says so. If the vault room is not reached the item stays in the pack and one line says so.
- **Not known from the logs:** the game's answer to a sale or a vault put in a room that has no shop or vault. That is why the steps are guarded by the room (next section) instead of by the game's answer. The vault's own answers are "You put <item> in the mystic vault." and "You do not have that item.".

### A room for each step

The setting `stepRooms` (Routes tab) names, as JSON, the room each step must be done in: `{"sell":"Ethan's Jewelry and Gem Store","vault":"Chamber of Repose"}`. Steps: `sell`, `buy`, `pouch`, `vault`, `egg`, `bees` (`stepRooms.ts`). The engine's `guard()` sends a step only once the game's last `room_data` title (the host's `roomTitle()`, from `features/room/roomDataStore.ts`) is that room, compared without colour, case or extra spaces; with no room named, or a host that cannot tell the room, the step is sent at once in the same tick, as before. After 8 seconds in another room the step is not sent, one line says so, and the cycle carries on. A stop or a newer run cancels a step that is waiting. A rule's own `vault.room` wins over the `vault` step room.

## Normal quests by the map

With "Guide me for quests" on and `normalByMap` (default on), a Normal quest walks to the area through the route guide instead of the old per-area tables, then combs the area room by room (`mapComb` in `questEngine.ts`): one `get all.<item>` per room, the game's "I see no <item> here." narrows the rooms left, a pickup ends the comb, and an area with nothing found sends the bot back to the quest master for a new quest. With the setting off, or no map, the old tables burst runs. A glow-line reader was not built: the quest items' glow wording does not appear in the game logs.

## Route check

The Routes tab's check (`RouteCheck.tsx`, `pathCheck.ts`) walks each route of the home over the map from the recall room, and names the first step that has no exit, only an unsure link, an unmapped room or text it cannot read. `openRouteGraph` (`useWorldMap.ts`) gives it the shared graph.

## After diagrams (as built)

```mermaid
flowchart TD
  A["Start: the Quest window button or a typed pq start"] --> B["Controller start: asks mayStartAutomation, a character in the game, a home"]
  B -->|"refused"| X["One visible line, nothing sent"]
  B -->|"ok"| D["QuestEngine behind the QuestHost"]
  E["useQuesting listeners: raw-data, char-data, close"] --> D
  D --> F["shatteredarchive:send-command"]
  D --> S["Status store, once a second and after every event"]
  S --> W["Quest window"]
  G["Settings: built-in, my defaults, this character"] --> D
  H["Emergency stopper questing"] --> D
```

```mermaid
flowchart TD
  A["Hand-in line seen"] --> B{"gold at least the threshold and a store path"}
  B -->|"no"| R["recall, rest walk"]
  B -->|"yes"| W["Walk the store path"]
  W --> G1{"room set for sell and reached"}
  G1 -->|"no after 8 s"| R2["Skip the sale, line says so"]
  G1 -->|"yes or none set"| V{"vault rule and a vault route"}
  V -->|"no"| S["Send the sale"]
  V -->|"yes"| L["list, read the Qty, estimate the offer"]
  L -->|"holds enough or offer low"| K["Keep it for the vault"]
  L -->|"otherwise"| S
  S --> Y["buy N blue by the gold, put in the pouch (each in its room when set)"]
  K --> Y
  R2 --> Y
  Y --> T{"kept for the vault"}
  T -->|"yes"| U["recall, vault route, room check, put in the vault"]
  T -->|"no"| R
  U --> R
```

```mermaid
flowchart TD
  A["Place lines read: area and room"] --> G{"normalByMap, guide on, map usable"}
  G -->|"no"| F["Old path tables, one burst"]
  G -->|"yes"| W["Walk to the area by the route bridge"]
  W --> C["Comb: get all.item once in a room"]
  C -->|"I see no item here"| N["Narrow to the rooms not visited, next nearest"]
  N --> C
  C -->|"pickup line"| P["Back to the quest master"]
  N -->|"no room left"| T["Recall, a new quest, capped at three"]
```

### W1: the start of a quest cycle, sequenced by what the game has answered

The game works through the character's commands in order, so each step below waits for the game's answer, not for a clock or a count of prompts. The waits named "plus the queued lag" are the base time plus the shared command log's allowance (at most 20 seconds).

```mermaid
flowchart TD
  A["pq start, then the start alias runs"] --> B["the alias sends its lines, the game queues them"]
  B --> C{"the alias has sent nothing for 2.5 s"}
  C -- "it sent no line" --> E["stand"]
  C -- "it kept sending for 120 s" --> CE["says so, carries on"]
  C -- "it sent lines" --> S["send the sentinel worth, wait for Your current worth"]
  S -- "the alias sent more behind it" --> S
  S -- "answered: the queue is empty" --> E
  S -- "no answer in 3 minutes" --> CE
  CE --> E
  E --> T["each travel spell: cast, wait 2.5 s plus the queued lag, silence means already on"]
  T --> D{"was anything that carries lag sent since the game last answered"}
  D -- "no" --> K["note the room key"]
  D -- "yes" --> S2["send the sentinel, wait for its answer"]
  S2 -- "answered" --> K
  S2 -- "no answer in 3 minutes" --> F
  K --> G["cast the gate into the empty queue, wait 4 s plus the queued lag"]
  G -- "the gate line" --> P["wait for the next prompt, at most 3 s, read the room key"]
  P -- "changed or unreadable" --> W["travel spells, then the map walks to the quest master"]
  P -- "unchanged for 2 s" --> F["one visible line, then recall, the home path and pq request"]
  G -- "failed line, casts left" --> G
  G -- "failed line, none left, or no mana" --> F
  G -- "no line in time" --> S3["send the sentinel, a late gate line still answers"]
  S3 -- "answered, room changed" --> W
  S3 -- "answered, room the same, or no answer in 3 minutes" --> F
```

## Tests

- The window: `components/QuestWindow.test.tsx` (open and close, Start and Stop and the reasons, the tabs by `aria-selected`, the scope switch, the Run countdown, the Stats tab), `components/quest/QuestSettingsPanel.test.tsx` (the layers, take-backs, every tab's keys), `features/questing/questWindowModel.test.ts` (every setting in exactly one tab), `components/MainMenuBar.quest.test.tsx` and `pages/MainContainer.menu.test.tsx` (the menu item). Browser check: `.ai-plans/active/2026-12-23_quest-tool-window-and-shadow-route-fixes/playwright/quest-window.mjs`.
- `features/questing/*.test.ts` and `hooks/useQuesting.test.tsx`: the engine through a fake host (`questEngine.test.ts` and the topic files `questEngine.*.test.ts`), the controller, the commands, the settings and the status store.
- `questEngineTestKit.ts` gives the topic files the old plugin's call shape. Its stand-in game answers the `pq info` a start sends with "no quest, free to request" and does not record it, so those files keep asserting the walk and the request. `questEngine.test.ts` has `manualInfo` to play the answer itself (the cooldown, active-quest and silent cases).
- The vault and the room guard: `questEngine.vault.test.ts` (sell or keep by the shop's quantity and the estimate, the vault trip, every guarded step in the right and the wrong room, a stop while waiting, the egg and bees steps), `saleDecision.test.ts`, `stepRooms.test.ts`, `afterPickup.test.ts` (the vault object).
- `core-plugins/senderClasses.test.ts` checks that the engine sends commands, asks `mayStartAutomation()`, has an emergency stop, and that `useQuesting` registers the stopper.
