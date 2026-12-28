---
topic: "Long-running automation loops (autopilot): backstop timers, waits, retries and what ends a run"
prefix: RUNLOOP
applies-when: "autopilot, auto-leveling engine, run loop, round loop, backstop timeout, idleTimeoutMs, pause and resume, stop, retry, re-arm a buff, lap wait, delay between rounds, command queue and lag, disconnect, user script timers, delayed commands, doAfter, emergency stop, stop all, a plugin or agent that sends game commands, typed-input commands, acting on events and game text that arrive separately, a new run mode, a fight someone else started"
---

### RUNLOOP-01 An outer fatal timer is shorter than the inner timeout it backs up, and ignores lag the engine queued itself
- Applies when: an automation wraps a lower layer that has its own timeout, and an outer timer can end the run.
- Edge case: the movement backstop is `idleTimeoutMs`, 1000 ms by default (`autoleveling-engine.ts`, `waitForMovement`), while the movement tracker's own head-of-queue timeout is 1200 ms (`movementTracker.ts`). A reply delayed by the buff casts the engine had just queued ended the whole run with "Movement timed out".
- Required behaviour: the outer timer is longer than the inner timeout plus the lag the engine itself queued (known ability lag of recent sends). Expiry pauses the run with a visible reason so the player can resume; it does not end it.
- Verify: a test with a reply delayed past the old backstop but inside the lag allowance asserts the run continues; a test with no reply at all asserts the run pauses (status `paused`, reason shown), is not `error`, and resumes with a resync.
- Origin: 2026-11-18_autopilot-live-test-findings

### RUNLOOP-02 A long wait inside a run loop cannot be interrupted by Stop or Pause
- Applies when: a loop waits with a plain timer (`setTimeout` wrapped in a promise) for longer than a few seconds, such as the pause between laps.
- Edge case: `delayMs` cannot be cancelled. At 3 s that is harmless; at 3 minutes Stop leaves the engine "waiting" for up to 3 minutes, and a pause does not freeze the clock.
- Required behaviour: every wait longer than a few seconds is sliced (or listens for stop) so Stop ends it within a second; a pause freezes its remaining time and resumes it.
- Verify: a fake-timer test starts a multi-minute wait, calls stop, and asserts the run ends within one second of fake time; another pauses, advances the clock, resumes, and asserts the wait still has its remaining time.
- Origin: 2026-11-18_autopilot-live-test-findings

### RUNLOOP-03 A retry has no cap, no spacing and no single flight
- Applies when: code re-sends a command because its effect did not show (a buff that failed, an affect that dropped), or reacts to an event that can arrive many times in one moment.
- Edge case: affects dropped three or more at a time in 81 distinct seconds on 2026-11-14 (peak 13) and 102 on 2026-11-18 (peak 18). If each drop sends its own command the game queues them behind lag, the next movement reply is late, and the run stops.
- Required behaviour: one command is in flight at a time (a queue); a retry waits at least the ability's known lag; attempts are capped per drop and the engine gives up with one visible line; a failure that retrying cannot fix (no mana, no item left) is not retried.
- Verify: a test with 13 simultaneous drops asserts the sends are serial and spaced; a test with a cast that never takes effect asserts exactly the capped number of attempts and one give-up line; a test with the "no item" failure asserts no retry.
- Origin: 2026-11-18_autopilot-live-test-findings

### RUNLOOP-04 An app sent to the background can freeze the run's timers while its input keeps arriving
- Applies when: an automation in a mobile app runs on JavaScript timers and the app can be put in the background or the screen locked.
- Edge case: the platform stops the timers but still delivers game lines, so the run sends commands from those lines with every watchdog and pacing delay frozen, or all overdue timers fire together on return.
- Required behaviour: either the app has a measured way to keep timers running in the background (and a run uses it), or the run pauses when the app leaves the foreground: sends are held, remaining timer time is kept, and the player resumes it. The player is told which applies when a run starts.
- Verify: fake-timer tests that suspend mid-wait, advance the clock, feed a line and assert nothing is sent, then resume and assert the remaining time; an emulator run with the app in the background that records whether a timed step fired.
- Origin: 2026-11-26_mobile-crafting-helper-port-and-hud-docks

### RUNLOOP-05 A timer or delayed command outlives the connection it was started for
- Applies when: code that sends game commands, or runs user logic, does so on an interval or after a delay: user timers, delayed commands, bot retries, run loops.
- Edge case: the connection drops and the timer keeps firing into a dead socket, or fires after the reconnect and types into the name or password prompt, or acts on what was true before the drop.
- Required behaviour: repeating timers pause at the drop and, once the character is back in the game, start again with a full interval; a one-off delayed command is cancelled with one visible line; a run stops or pauses and says so. Delayed commands made while connected but not yet logged in still run, so login scripts keep working.
- Verify: a fake-timer test per sender: drop, advance past the interval, assert nothing runs, is sent or is echoed; reconnect and assert nothing runs until the character is in the game, then only after a full interval; assert a delayed command from before the drop never fires.
- Origin: 2026-11-26_mobile-crafting-helper-port-and-hud-docks

### RUNLOOP-06 A new sender of game commands is not wired to the stop-all control
- Applies when: code adds a plugin, loop, timer or agent that sends game commands without the player typing each one.
- Edge case: the stop-all control stops the senders that existed when it was built; a later one keeps sending while the player believes everything stopped.
- Required behaviour: every sender is declared as one of: stops on the control and stays stopped until started by hand; is held until the player resumes; runs only as the player's own typed command; or keeps running as a defensive reaction. The first two are connected to the control.
- Verify: a test that reads the sending plugins from the source and fails when one has no declaration; per stopping or held sender, a test that engages the control and asserts no further send.
- Origin: 2026-11-27_automation-emergency-stop

### RUNLOOP-07 A stopped job is brought back by its own late reply, pending timer or restart line
- Applies when: code stops a running automation that waits on game replies, timers or events.
- Edge case: the stop flips a flag, then the awaited reply, a "cooldown expired" line, a combat-ended update or a retry timer arrives and the job sends again.
- Required behaviour: stopping clears the job's timers and waiting state, so nothing that arrives afterwards sends a command.
- Verify: a test that stops mid-step, then delivers the awaited reply and each restart line or event and advances past every timer, and asserts nothing was sent.
- Origin: 2026-11-27_automation-emergency-stop

### RUNLOOP-08 A control meant for the player's own typing sits in a function automation also calls
- Applies when: a client treats typed input specially (a stop, a resume, a local command).
- Edge case: automation, quick buttons or an alias runner send through the same function as the typed line, so they trigger the control, or a program's command is swallowed by it.
- Required behaviour: typed-only handling lives at the typed-input entry point; programmatic senders and buttons use a path without it.
- Verify: a test that passes the control's text through each programmatic path and button handler and asserts the control does not run.
- Origin: 2026-11-27_automation-emergency-stop

### RUNLOOP-09 A recast of an active effect reads as a drop, or is sent twice
- Applies when: code reacts to an effect being removed or added, and re-applies effects that may still be active.
- Edge case: the game reports a recast of an active effect as removed and then added (seen in the game-server logs). A listener on the removal takes it for a drop and sends a second cast or uses up an item.
- Required behaviour: a recast in flight owns that effect until it is confirmed or gives up; its removal message triggers nothing else.
- Verify: a test that starts a recast, delivers the removal and then the addition, and asserts exactly one send.
- Origin: 2026-11-27_autopilot-buff-duration-and-chained-conditions

### RUNLOOP-10 An unknown condition makes a whole "any of" list true
- Applies when: conditions that treat missing data as "does not block" are combined with "any of".
- Edge case: "never block on unknown" is right when every condition must hold, but in an "any of" list one unknown condition opens the action whatever the known ones say.
- Required behaviour: an unknown condition is neutral. "All of" ignores it; "any of" holds only if a known condition holds, or every condition is unknown.
- Verify: a table test over true, false and unknown for both modes, including a false condition next to an unknown one under "any of".
- Origin: 2026-11-27_autopilot-buff-duration-and-chained-conditions

### RUNLOOP-11 An automation assumes which of two messages about one event is handled first
- Applies when: automation acts on a game event that arrives as more than one message, such as the "you moved" data and the room's text.
- Edge case: the data is handled first, the automation decides before it has read the text, and acts one step late: here the character walked
  past each creature and sent `kill` from the next room.
- Required behaviour: decide only after both can have arrived (check again after the settling pause, or wait for both); never rely on an order
  one server happens to use.
- Verify: a test that delivers the two messages in the reverse order and asserts the same decision is made, before anything further is sent.
- Origin: 2026-11-29_simulacrum-mounts-and-riding-skills

### RUNLOOP-12 A new run mode is routed through code that assumes the old modes' inputs
- Applies when: a mode is added to a closed list of run modes (autopilot's `AutoLevelMode`), or a mode's inputs (route, area, round loop) are made optional.
- Edge case: every place that names a mode value or assumes a route gives the new mode the old behaviour. The stored-value validator resets it to the default, the engine refuses to start without a route, the status text says "round 1", and Start asks for an area the mode never walks.
- Required behaviour: before the work is called done, list every place that names a mode value, validates one, requires a route, or words a status. Each handles the new mode or says why not, and the stored value survives a save and a load on every client.
- Verify: a test per place: the validator keeps the value, the engine starts with no route, the status text names the mode, the Start gate allows it; plus a search that lists every file naming an existing mode value, each marked handled or not applicable.
- Origin: 2026-12-02_autopilot-auto-assist-mode

### RUNLOOP-13 A fight the automation did not start is run through code that assumes it did
- Applies when: automation reacts to combat that someone else began (a group leader, a pet, a mob), or to a fight state that appears without its own engage command.
- Edge case: state that is set only when the engine engages (the tracked target, the engaged keyword, the lock against a second engage) is missing or stale. The engine sends `kill` while already fighting, a stale target's death line ends the new fight, or `{name}` in an attack is filled with the previous mob.
- Required behaviour: a fight with no engage enters through its own path that sets the same state the engage path sets and clears it at the end. The engage path checks the live fighting flag before it sends.
- Verify: tests where a fight begins from GMCP with no engage (the rows run and no `kill` is sent), where a stale target's death line does not end the new fight, and where `{name}` is dropped from a row.
- Origin: 2026-12-02_autopilot-auto-assist-mode

### RUNLOOP-14 A setting or a detected line starts a sender by itself
- Applies when: a toggle, or a recognised game line, enables or sets up a feature that sends game commands (guidance that can also walk, a quest helper, a macro).
- Edge case: turning on "guide me" or reading a quest line also starts the walk, so the character moves with no click or typed command from the player, and the emergency stop has nothing to hold back.
- Required behaviour: the setting or the line may set up guidance (a destination, a highlight); starting to send needs the player's own click or typed command, and goes through the job's start path that asks `mayStartAutomation()`.
- Verify: a test that turns the setting on, feeds the trigger line, and asserts nothing was handed to the send event; a second test that the explicit start sends.
- Origin: 2026-12-05_goal-route-navigation-on-the-map

### RUNLOOP-15 A next destination set inside the arrival notice keeps a walk going that was started for one place
- Applies when: something sets the next destination automatically when the current one is reached, and a walker or other sender follows the destination.
- Edge case: the next destination is set while listeners are still being told of the arrival, so the walker sees a new route instead of "arrived" and either gives a wrong reason or walks on without a press.
- Required behaviour: the next destination is set after every listener has seen the arrival, and no walk starts without the player's press.
- Verify: a test with a walker walking to the first place: it ends with "Arrived", the second route is shown, and no further command is sent.
- Origin: 2026-12-19_router-explore-the-unknown-modes

### RUNLOOP-16 Completion is judged by counting prompts or by a quiet clock, not by the game's answer to the last command
- Applies when: automation waits for a script, alias or burst of commands to finish before its next step.
- Edge case: a prompt also follows ticks, channel and immortal lines and other players' actions, and a quiet window shorter than one ability lag is true between every two casts. A start alias sent 17 casts; 17 prompts had arrived while 4 casts were still queued, so the next steps were sent behind them and every later reply came late.
- Required behaviour: the burst is finished when the game has answered a sentinel command sent after its last line (the game's input queue is in order); a count of prompts or a quiet time may only decide when to send the sentinel, never that the burst is done.
- Verify: a simulated first-in-first-out game replays a burst with unrelated prompts mixed in, at 1x and at 4x lag, and asserts that nothing is sent before the sentinel's answer.
- Origin: 2026-12-25_quest-bot-sequencing-under-game-input-lag

### RUNLOOP-17 A reply line is credited to the wait that is open, not to the command that caused it
- Applies when: a wait is answered by a pattern ("You lost your concentration.", "You failed.") and other commands, such as the player's own alias, may be queued ahead of the one waited for.
- Edge case: a queued cast's failure line was taken as the gate cast's answer, so the gate was cast a second time and the fallback ran while the first gate was still in the queue.
- Required behaviour: the command waited for is sent only into an empty queue (after a drain), or its wait accepts only a reply that arrives after every earlier command has been answered; a wait that was open when the command was not yet running answers nothing.
- Verify: a simulated queue holding a failing cast ahead of the command asserts that the command is sent once and that its wait is not answered by the earlier cast's line.
- Origin: 2026-12-25_quest-bot-sequencing-under-game-input-lag
