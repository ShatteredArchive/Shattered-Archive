---
topic: "Porting a web-client feature to the mobile app: inputs and events the web produces elsewhere"
prefix: PORT
applies-when: "port to mobile, port from the web client, dsl-client, shatteredarchive-mobile, ported engine, event:* events, shatteredarchive: events, UserScriptRuntime special lines, movement tracker, plugins that emit events"
---

### PORT-01 A port that swaps the event bus and the send call still misses the events the web produces in other modules
- Applies when: code is ported from the web client to the app and listens to events (`event:*`, `shatteredarchive:*`, `game:*`) or reads helper modules (a tracker, a pattern constant) whose producer or definition lives in a web plugin, the script runtime or another feature folder.
- Edge case: the port compiles and its tests pass against mocks, because the subscription and the handler are ported but nothing on the app ever emits the event. The ported feature then never sees a death, a flee or a completed move and stalls or times out on a real connection.
- Required behaviour: before the port is called complete, list every event the ported code listens to and every module it imports from outside its own folder; name the producer or owner of each on both platforms; build or deliberately stub each one the app lacks, in a phase of its own, with a test that the app emits it from a real sample line.
- Verify: a table in the plan or the developer doc with one row per event and import (web producer, app producer); a test per app-side producer that feeds a sample line and asserts the event and its payload shape; the device run shows a real event reaching the ported code.
- Origin: 2026-09-12_autoleveling-mobile-port (creature death, flee, movement and raw-line events of the autopilot engine)

### PORT-02 A port from synchronous browser storage to asynchronous app storage lets an action overwrite data that has not loaded yet
- Applies when: web code that reads `localStorage` is ported to the app, or any store is read asynchronously and then written back.
- Edge case: a command or tap arrives before the load finishes. The store looks empty, the action adds to the empty store and writes it, and everything saved before is gone. A failed load that is treated as "nothing saved" does the same.
- Required behaviour: writes are refused, with a visible notice, until the load has succeeded; a failed load is not an empty store and is retried; writes to one key are applied in the order they were made.
- Verify: a test with a delayed load that acts first and asserts the refusal and the unchanged stored value; one with a failing read that asserts nothing is written; one with two quick writes and a slow first write that asserts the second value is the stored one.
- Origin: 2026-11-26_mobile-crafting-helper-port-and-hud-docks

### PORT-03 A character identity remembered from a one-time login event survives the session it belongs to
- Applies when: data or commands are keyed on a character name, level or other identity cached from an event that arrives once per login.
- Edge case: the cache is not cleared on disconnect, so the next session (another character, or no login data because it was switched off or not re-sent) reads the previous name and files data under it.
- Required behaviour: the cached identity is cleared at every session end (server close, user disconnect, replaced connection), and an action that needs it refuses, visibly, while it is unknown.
- Verify: a test that logs in, ends the session each of the three ways, connects again without login data and asserts the action is refused and nothing is written.
- Origin: 2026-11-26_mobile-crafting-helper-port-and-hud-docks

### PORT-04 A copy of shared logic drifts from its source
- Applies when: logic is copied into another repository or app because it cannot import the original (a parser, a locator, a calculation).
- Edge case: the original gains a fix or a rule, the copy does not, and the two clients give different answers while both test suites stay green.
- Required behaviour: one set of input and expected-output fixtures is shared and run against both copies, and a check fails when the two fixture files differ.
- Verify: a test in each repository over the same fixture file, and a check that compares the files when both repositories are present.
- Origin: 2026-11-18_world-map-extensions-round-2

### PORT-05 A port applied as a patch silently loses changes that sat beside another work item's lines
- Applies when: web changes are carried to the app by applying a diff, or by filtering a diff that holds more than one item's work.
- Edge case: a hunk is rejected, or is filtered out because it also holds lines the app already has, and a change inside it goes with it. The
  port compiles and the existing tests pass; here the app kept the durations of a dropped connection.
- Required behaviour: after the patch, every line the item added to the source is found in the target or has a stated reason not to be there;
  rejected and filtered hunks are read in full. Every cleanup path (disconnect, stop, session end) the item added is exercised on the app.
- Verify: a listing of added source lines missing from the target, each explained; a ported test per cleanup path that fails without the line.
- Origin: 2026-11-27_autopilot-buff-duration-and-chained-conditions

### PORT-06 A web feature that decorates the shared renderer's picture after it is drawn leaves the phone's page undecorated
- Applies when: a web feature changes the SVG the shared map renderer draws (marks on rooms, a ring, a line, dimming the rest) and the phone shows the same picture in its own WebView page.
- Edge case: the web window edits the picture it holds, and the phone's page is separate code that never runs that step. The ported state is computed and passes its tests, and nothing is drawn.
- Required behaviour: the phone's page gets its own marking step for the same state, built on what the renderer writes (the room and name attributes), and an older stored renderer that lacks them draws nothing rather than something wrong.
- Verify: a page test that injects the state into the page script and asserts which rooms carry the mark and that the line exists; a screenshot of the phone's map with the state set, opened and described.
- Origin: 2026-12-17_mobile-goal-route-navigation-on-the-map
