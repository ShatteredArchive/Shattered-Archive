# Scope: Emergency stop that halts all automation and returns manual control (web and mobile)

Item: item.md · Type: proposal · Date: 2026-11-27
Scoped against: ShatteredArchive `release/dev` @ `a2d812d`; shatteredarchive-mobile `main` @ `206e63f`
Data classification of this work: personal (rules: `docs/standards/data-classification.md`, **DRAFT**)

Paths starting `web:` are under `ShatteredArchive/apps/game-client/src/`; `mobile:` under `shatteredarchive-mobile/dsl-client/`.

## What the work is

A configurable "emergency stop" binding, `~~` by default, in the web client and the mobile app. A typed line starting with it stops all
automation, drops queued and delayed commands, sends the configured clear-stack command once, then sends any text after the binding, and
leaves the player in manual control.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| web: typed-input preprocessing | Recognise the binding before the `~` prefix (today `~~x` is sent as `~`, `~x`) | change | `features/accessibility/accessibility-command.ts:45-56` |
| web: command hook and outbound queue | Drops unsent lines and `doAfter` timers on `~`; no hook for stopping anything else | change | `hooks/useGameCommand.ts:72-97`, `features/commands/outbound-queue.ts:13` |
| web: settings store and Accessibility Settings window | Holds the command keys; each is coerced to one character | change | `components/AccessibilitySettingsModal.tsx:70-75`, `features/accessibility/accessibility-settings-store.ts:11-32` |
| web: Autopilot | Has `stop()` and a stop event; nothing on typed `~` calls it | change | `features/autoleveling/autoleveling-engine.ts:1273-1287`, `hooks/useAutoLeveling.ts:335-342`, `pages/MainContainer.tsx:263` |
| web: Copilot (local builds only) | One send gate; refuses when switched off, when Autopilot runs, or just after typing. Auto-run comes from the review list | change | `features/copilot/gate.ts:59-67`, `features/copilot/autoApprove.ts:117-119`, `components/CopilotReview.tsx:54-64` |
| web: user scripts | Triggers, timers, aliases and `doAfter` in JS, Lua and Python send commands | change | `features/userScripts/userScriptRuntime.ts:495-519`, `:985-1016`, `features/userScripts/runtimeSingleton.ts:428-436` |
| web: plugin host and bundled script timers | Where a shared stop signal would reach plugins; only `enable`/`disable` exist | change | `features/plugins/pluginHost.ts:276-359`, `features/plugins/pluginScriptRunner.ts:108-135` |
| web: 12 plugins that send commands | auto-group, brew, crafting-helper, disarm, enchant, gourd, level-progress, questbot, respell, roller, standup, warlock-alphabet | change | `features/plugins/core-plugins/*.plugin.ts` |
| mobile: typed-input preprocessing and connection manager | Same `~` logic; flushes the outbound queue only | change | `mobile:features/connection/command-preprocess.ts:76-87`, `features/connection/connection-manager.ts:324-333` |
| mobile: settings storage and screen | `command:settings`, one character per key | change | `mobile:features/connection/command-settings-storage.ts:29-67`, `app/(tabs)/settings.tsx:519-528` |
| mobile: Autopilot controller | One app-wide controller with `stop()` | change | `mobile:features/autoleveling/autoleveling-controller.ts:202-205`, `features/autoleveling/useAutoLeveling.ts:36-41` |
| mobile: user scripts | Timers and `doAfter`; the `doAfter` cancel handle is discarded, so it cannot be cancelled today | change | `mobile:features/scripts/script-runtime.ts:207-212`, `:394-411` |
| mobile: plugin host and 10 plugins that send commands | brew, crafting-helper, disarm, enchant, gourd, questbot, respell, roller, standup, warlock-alphabet | change | `mobile:features/scripts/plugin-host.ts`, `features/scripts/plugins/*.plugin.ts` |
| Help and docs | Describe the binding and what it stops | change | `docs/command-shortcuts.md`, `web:components/ScriptingHelpModal.tsx:394-398` |

Copilot has no client in the mobile app (a search of `components`, `features` and `app` found only two Autopilot files mentioning it).

### How commands reach the game today

- **Web:** plugins, scripts, Autopilot and Copilot send through the `shatteredarchive:send-command` event. Typed lines also end up on it
  when the script runtime is loaded (`features/userScripts/userScriptRuntime.ts:360-364`), and it carries no source, so at that point the
  player's commands cannot be told from automated ones (`hooks/useGameConnection.ts:165-176`).
- **Mobile:** Autopilot queues through `sendProgrammatic` (`features/connection/connection-manager.ts:374-379`). Scripts and plugins send
  straight to the socket (`:250-253`, `features/scripts/script-engine.ts:123-125`), including the output of an alias the player typed.

### Existing stop mechanisms

| Mechanism | Where |
|---|---|
| A dropped connection stops Autopilot and questbot and cancels droppable delayed commands | `web:features/autoleveling/autoleveling-engine.ts:1293-1298`, `features/plugins/core-plugins/questbot.plugin.ts:1468`, `features/connection/sessionGate.ts:105` |
| questbot `stopBot`, crafting-helper `handleStop` / `resetEngine` | the two plugins, both clients |
| `cancelDoAfterTimers` (web only) | `web:features/userScripts/userScriptRuntime.ts:495-500` |
| AFK mode pauses user timers (web) | `web:features/userScripts/userScriptRuntime.ts:989` |

No stop function was found by name in the other sending plugins.

## Stakeholders

| Who | Why |
|---|---|
| Players (web and mobile) | The people who use it; their scripts and plugins change behaviour when they use it |
| Owner | Decides the behaviour questions below, signs off, handles production deploy and app release |
| Plugin and script authors | A new stop signal or latch changes when their sends go out |
| Copilot (owner-only, local builds) | Gains an external stop |
| Docs readers (players) | Command shortcut guide and in-app help |

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Typed command line | Personal (gameplay input) | Read, Send | Also checked for the binding; no new storage or logging |
| Emergency stop binding | Internal | Read, Write, Store (on the device) | New setting beside the other command keys |
| Plugin and script run state | Internal | Read, Write | Stopped by the new action |

Login passwords pass through the same input line. The work adds no handling for them; see Risks.

## Inputs for sizing

Not sized: that is for a human.

- Repositories: 2 (ShatteredArchive, shatteredarchive-mobile). No server, service or database change found.
- Sources of automated commands, web: Autopilot, Copilot, user scripts, bundled plugin script timers, 12 plugins (search:
  `sendCommand|send-command|executeAlias` under `src`, excluding tests).
- Sources of automated commands, mobile: Autopilot, user scripts, 10 plugins (search: `sendCommand|sendUserInput|sendProgrammatic|setTimeout|setInterval|doAfter`).
- New settings: 1 per client. New storage keys: none required if the setting joins the existing settings objects.
- Plugins with their own stop today: 2 (questbot, crafting-helper).
- Existing tests, web: Autopilot engine and Copilot gate have test files; plugin tests exist for auto-group, crafting-helper,
  level-progress, questbot, respell, roller; no plugin test file found for brew, disarm, enchant, gourd, standup, warlock-alphabet; no
  test file found named for `accessibility-command.ts` or `outbound-queue.ts`.
- Existing tests, mobile: `command-input-test.ts`, `connection-manager-send-test.ts`, `outbound-queue-raw-test.ts`.
- Docs: `docs/command-shortcuts.md` (players), `docs/scripting/plugins.md` (authors), in-app help; mobile `docs/features/`.
- Deploy: game-client web image rebuild; a new mobile app build. No env, secret or nginx change found.
- Unknowns listed below: 7.

## Dependencies and order

- The behaviour decisions below shape the design of the shared stop signal, which each source then connects to.
- No blocker outside the two repositories.
- The working tree has uncommitted work from `2026-11-18_world-map-extensions-round-2`, including `movementTracker.ts`; no uncommitted
  change was found in the areas listed above.

## Risks and unknowns

Risks:

- **Reactions can undo the player's escape.** `standup` sends `~st` by default and `disarm` sends `~wield` / `~get`
  (`web:features/plugins/core-plugins/standup.plugin.ts:44`, `disarm.plugin.ts:197-199`). Their `~` clears the game's queue, so one firing
  after `~~recall` would likely remove the queued `recall`. This rests on DSL treating a leading `~` as clear-then-run.
- **Reactions are also defences.** Stopping everything also stops auto stand-up, re-wield and respell while the player is under attack.
- **Cancelling timers is not enough.** Triggers fire again on the next line of game text, and an async script that is already waiting can
  send afterwards. Staying stopped needs something that holds until released.
- **The web send point carries no source**, so a block placed there would also block the player.
- The client's own queue drains in microtasks, so most of a typed stack is already with the game; clearing it depends on the clear command.
- Calling Autopilot's `stop()` when nothing runs still writes "stopping..." to the terminal (`autoleveling-engine.ts:1273-1279`).
- A line typed at a password prompt that starts with the binding would be taken as a stop (the `~` prefix already behaves this way). The
  check must not log the line.
- A `~~` binding overlaps the `~` key; a player's custom keys could overlap it in other ways.

Unknowns:

1. How DSL treats `~` precisely (alone, and as a prefix) is taken from client comments and plugin usage, not verified in game.
2. Whether user JavaScript scripts can schedule their own timers outside `doAfter`.
3. Whether any bundled plugin script of kind `timer` or `trigger` sends commands.
4. Which in-progress state each sending plugin keeps (enchant, brew, gourd, roller and others were identified by their sends, not read in full).
5. What the movement tracker and map position do with moves the game discards after a clear.
6. Mobile: whether quick buttons, macros or dictation send through `sendUserInput` or another path.
7. Whether Autopilot or any plugin restarts by itself after being stopped (questbot has combat-resume and retry timers that `stopBot` clears).

## Out of scope

- A new on-screen emergency button, keyboard shortcut or gesture (the item asks for an input binding).
- Changing what the `~` key does on its own.
- Server-side changes.
- Detecting an attack and stopping automatically.

## Decisions for the human

Answered by the owner on 2026-11-27:

| # | Question | Decision |
|---|---|---|
| 1 | Defensive reactions: auto stand-up, auto re-wield, auto respell, auto group, the player's own triggers | **Keep them running.** |
| 2 | How long automation stays stopped | **Until the player resumes.** A visible "automation stopped" state holds it; saved plugin and script settings are not changed. |
| 3 | What can set off the emergency stop | **Typed input only.** Not buttons, macros, scripts or triggers. |
| 4 | Local prefixes turned off | **Still works.** Only its own setting affects it. |

What follows from them:

- Decision 1 narrows "all automation" in `item.md`: the reactions named in it are not stopped.
- Accepted risk (decision 1): a reaction that sends a `~` command can clear an escape command the player just queued. The question put to
  the owner said so.
- Still to settle in the tech plan: which side of decision 1 each other source falls on (user timers; `doAfter` started by a trigger that
  keeps running; level-progress; the alias-started gourd and warlock-alphabet; bundled plugin script timers). Delayed commands already
  pending at the moment of the stop are cancelled, as `item.md` says.
- Aliases the player types are the player's own commands and must work while automation is stopped.

Related work: `2026-09-12_autoleveling-mobile-port`, `2026-11-05_copilot-ai-training-sibling-to-autopilot`,
`2026-11-18_autopilot-live-test-findings`; `2026-11-26_class-buff-plugin-with-buff-commands` would add another command-sending plugin that
should honour the stop.
