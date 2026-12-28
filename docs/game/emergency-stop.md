# Emergency stop

A typed line that starts with the emergency stop binding (`~~` by default) always drops unsent and delayed commands and sends the
clear-stack command once and then the rest of the line. When automation is running it also ends every running job and holds automatic
senders until the player presses **Resume automation**; with nothing running it leaves no hold, bar or notice. Players read about it in `docs/command-shortcuts.md` and in the in-game scripting help.

This describes the web client. The stop is a one-time cancel plus a hold: Resume lifts the hold and restarts nothing.

## Files

| File | Role |
|---|---|
| `features/emergencyStop/emergencyStop.ts` | registry of stoppers, the hold, script marking. No imports |
| `features/emergencyStop/matchEmergencyStop.ts` | pure match of a typed line |
| `hooks/useGameCommand.ts` | the only caller of both: typed input. A line typed while the game asks for a password is never matched (`docs/game/hidden-input.md`), so a password equal to the binding stops nothing |
| `components/EmergencyStopBar.tsx` | the "Automation stopped" bar with Resume |
| `features/accessibility/accessibility-settings-store.ts` | `emergencyStopKey` |

## The binding

`emergencyStopKey` lives with the other command keys (`shatteredarchive.accessibility.settings.v1`). It is trimmed, capped at 16
characters, falls back to `~~` when empty, and is not stored while it equals the default. It is read on every typed line, so a change
applies at once. It does not read `enableLocalPrefixes`. What is sent is always `clearStackCommand`, never the typed binding.

## Using it from code

- A source that runs a job registers a stopper with `onEmergencyStop(key, stop)`; a plugin implements
  `IPluginModule.onEmergencyStop` instead (`PluginHost` registers itself as the `plugins` stopper). A stopper returns the name of
  what it ended, and **sends nothing**. The name is what makes the stop hold: return nothing when idle. A stopper that throws also
  holds, since what it guards may still be running (`PluginHost` names such a plugin as "could not be stopped").
- Something that sends by itself asks `isEmergencyStopHeld()` before sending.
- A job's start path asks `mayStartAutomation()`: false only while held and inside `runAsScript`, so a start the player types runs.
  `UserScriptRuntime.scheduleDoAfter` wraps its callback in `runAsScript`; that is the only way a script reaches a plugin's start.
- UI follows the hold with `subscribeEmergencyStop` and `isEmergencyStopHeld`.

Never call the match or `engageEmergencyStop` from a path that scripts, macros or buttons use (`typedInputOnly.test.ts` fails).

## Who does what

| Sender | On the stop | While held |
|---|---|---|
| Autopilot (`autopilot` stopper, `AutoLevelingEngine.emergencyStop`) | run or preparing start ends | starts only by hand |
| Quest tool (`questing` stopper in `hooks/useQuesting.ts`, `features/questing/questEngine.ts`), crafting-helper, enchant, gourd scan | job ends, a pending `worth` sentinel and a wait for the gate included (the quest tool's stopper names `Quest` and sends nothing) | starts only by hand |
| Route Guide walk (`route walk`, `features/worldmap/route/routeWalker.ts`, a feature of the map, not a plugin) | the walk ends (the stopper names `route walk`) and sends nothing | starts only by the Walk button, never by itself |
| Copilot auto-run (local builds) | counts as running while its window is open, the focus is the AI agent and a rule is on | suggestions wait; the owner's Approve still sends |
| roller, level-progress auto `worth` | nothing to cancel | not sent |
| pending `doAfter` | cancelled | new ones run |
| brew, warlock-alphabet, gourd quaff/drop/toss/apply | nothing | work normally |
| standup, disarm, respell, auto-group; user triggers, timers, aliases | nothing | keep running |

`core-plugins/senderClasses.test.ts` fails when a core plugin sends commands without a declared class.

## Workflows

### A typed line

```mermaid
flowchart TD
  A["Enter in the command input"] --> M{"Starts with the emergency binding"}
  M -->|"yes"| S["Run every registered stopper"]
  S --> D["Flush the queue and cancel doAfter"]
  D --> E["Queue the clear command once, then the rest of the line"]
  E --> R{"Was anything running"}
  R -->|"yes"| N["Hold, terminal notice and stopped bar"]
  R -->|"no"| Z["Nothing more"]
  M -->|"no"| B["preprocessOutgoingCommand"]
  B --> C{"Starts with the clear-stack key"}
  C -->|"yes"| D2["Flush the queue and cancel doAfter"]
  D2 --> E2["Queue the clear command and the rest"]
  C -->|"no"| F["Queue the split commands"]
```

### The hold

```mermaid
stateDiagram-v2
  [*] --> Running
  Running --> Held: typed emergency binding with something running
  Running --> Running: typed emergency binding with nothing running
  Held --> Held: typed binding again
  Held --> Held: disconnect and reconnect
  Held --> Running: Resume button
  Held --> [*]: page reload
```

The hold is memory only. It survives a reconnect on purpose: it is the player's choice, not session data.

### An automatic send or a job start

```mermaid
flowchart TD
  A["Copilot suggestion, roll prompt or automatic worth"] --> H{"Held"}
  H -->|"yes"| W["Do not send"]
  H -->|"no"| B["Plugin or gate sends"]
  J["Job start command"] --> K{"Held and started from a doAfter"}
  K -->|"yes"| R["Refuse with one line"]
  K -->|"no"| B
```

## Gotchas

- The hold is set before the stoppers run, so whatever a stopper sets off already sees it; it is taken back when none of them had
  anything to stop.
- With nothing running there is no hold, so a user timer or trigger can start a job right after (the owner's choice).
- roller and level-progress have no job, so on their own they do not count as running and do not make the stop hold.
- Calling Autopilot's `stop()` writes `stopping...` even with no run, which is why the stop uses `emergencyStop()`.
- A `doAfter` the player typed is treated as a script's: it is cancelled by the stop, and while held it cannot start a job.
- Not covered: a script that schedules its own browser timer, or dispatches app events directly.
- Typed `~` and `~~` both dispatch `shatteredarchive:clear-stack` (detail `{ emergency }`) just before the clear command is sent, so a script can drop its own queued work; automation that waits on a script uses `shatteredarchive:automation-hold` / `automation-release` (features/automationWait). See the Scripting help.
- The client's queue drains in microtasks, so most of a typed stack is already with the game; clearing it is the clear command's job.
- Moves the game discards after the clear leave the movement tracker waiting until its own timeout.

## Tests

`features/emergencyStop/*.test.ts`, `hooks/useGameCommand.emergencyStop.test.tsx`, `hooks/useAutoLeveling.emergencyStop.test.tsx`,
`components/EmergencyStopBar.test.tsx`, `components/AccessibilitySettingsModal.emergencyStop.test.tsx`,
`features/autoleveling/autoleveling-engine.emergencyStop.test.ts`, and the plugin tests beside each core plugin.
