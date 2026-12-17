# Tech plan: Emergency stop that halts automation and returns manual control (web and mobile)

Item: item.md · Scope: scope.md · Date: 2026-11-27
Planned against: ShatteredArchive `release/dev` @ `a2d812d`; shatteredarchive-mobile `main` @ `206e63f`
Standards: `docs/standards/typescript.md`, `docs/standards/scss.md`  ·  Data classification: personal
Edge-case catalog: automation-run-loops, persisted-settings-and-defaults, connection-lifecycle, shared-event-bus, web-to-app-port,
theming-dark-mode, overlay-layout, mobile-screen-insets, local-only-features, test-environments  ·  Classifiers added (user-approved):
RUNLOOP-06, RUNLOOP-07, RUNLOOP-08

Paths starting `web:` are under `ShatteredArchive/apps/game-client/src/`; `mobile:` under `shatteredarchive-mobile/dsl-client/`.

## Goal

A typed line that starts with the emergency stop binding (`~~` by default) stops every running automation job at once, cancels pending
delayed commands, sends the clear-stack command once and then the rest of the line, and holds automatic senders until the player presses
Resume. It works the same in the web client and the mobile app.

## Behaviour this plan builds

Owner decisions are in `scope.md` and these, taken while planning (2026-11-27):

| Question | Decision |
|---|---|
| User timer scripts while stopped | Keep running (like triggers) |
| The player starts an automation while stopped | Only that one runs. The stop stays on for the rest |
| How to resume | The Resume button only. No typed command |
| Reload or app restart | Clears the stop. A disconnect and reconnect does not |

Rules that follow, stated so they can be tested:

1. The stop is a one-time cancel plus a hold. **Resume lifts the hold and restarts nothing by itself.**
2. A job started by hand while held runs normally. A job start that comes from a script's `doAfter` while held is refused with one line
   (planning rule, not asked of the owner: without it a trigger or timer, which keep running, could restart a job).
3. Pending `doAfter` commands are cancelled at the moment of the stop, whoever scheduled them. Later ones run.

How each sender is treated:

| Sender | Class | On the stop | While held |
|---|---|---|---|
| Autopilot | job | Run ends | Starts only by hand |
| questbot | job | `stopBot` (also restores knockdown triggers) | Starts only by hand |
| crafting-helper | job | `resetEngine`, no "finish the current step" | Starts only by hand |
| enchant (auto) | job | Auto off, active item kept | Starts only by hand |
| gourd scan | job | Scan off, found gourds kept | Starts only by hand |
| Copilot auto-run (web, local builds) | automatic | Nothing to cancel | Suggestions wait for the owner. Manual approve still sends |
| roller (accept or reroll) | automatic | Nothing to cancel | Does not answer the prompt |
| level-progress auto `worth` (web) | automatic | Nothing to cancel | Not sent, retried after resume. Its buttons still work |
| Pending `doAfter` | delayed | Cancelled | New ones run |
| brew, warlock-alphabet, gourd quaff/drop/toss/apply | the player's own command | Nothing | Work normally |
| standup, disarm, respell, auto-group | defensive reaction | Nothing | Keep running |
| User triggers, timers, aliases | player scripts | Nothing | Keep running |

## Out of scope

A new button, shortcut or gesture that triggers the stop; changing `~`; server changes; detecting attacks; triggering from scripts,
buttons or macros; a typed resume command; keeping the stop across a reload.

## Workflows (before and after)

### W1 — Web: a typed line        changed by: Phase 3

Before (`web:hooks/useGameCommand.ts:72`, `features/accessibility/accessibility-command.ts:35`):

```mermaid
flowchart TD
  A["Enter in the command input"] --> B["preprocessOutgoingCommand"]
  B --> C{"Starts with clear-stack key"}
  C -->|"yes"| D["Flush queue and cancel doAfter"]
  D --> E["Queue clear command and rest"]
  C -->|"no"| F["Queue the split commands"]
```

After:

```mermaid
flowchart TD
  A["Enter in the command input"] --> M{"NEW starts with emergency binding"}
  M -->|"yes"| S["NEW stop every registered job and hold"]
  S --> D["NEW flush queue and cancel doAfter"]
  D --> E["NEW queue clear command once, then rest of line"]
  E --> N["NEW notice line and stopped bar"]
  M -->|"no"| B["preprocessOutgoingCommand"]
  B --> C{"Starts with clear-stack key"}
  C -->|"yes"| D2["Flush queue and cancel doAfter"]
  D2 --> E2["Queue clear command and rest"]
  C -->|"no"| F["Queue the split commands"]
```

### W2 — Mobile: a typed line        changed by: Phase 5

Before (`mobile:components/PlayContainer.tsx:178`, `features/connection/connection-manager.ts:324`):

```mermaid
flowchart TD
  A["Typed send, compass tap, autopilot rest command"] --> B["sendUserInput"]
  B --> C["preprocessCommand"]
  C --> D{"Starts with clear-stack key"}
  D -->|"yes"| E["Flush outbound queue"]
  E --> F["Queue lines"]
  D -->|"no"| F
```

After:

```mermaid
flowchart TD
  T["Typed send"] --> G["NEW sendTypedInput"]
  G --> M{"NEW starts with emergency binding"}
  M -->|"yes"| S["NEW stop every registered job and hold"]
  S --> E1["NEW flush outbound queue"]
  E1 --> F1["NEW queue clear command once, then rest of line"]
  M -->|"no"| B["sendUserInput"]
  O["Compass tap, autopilot rest command"] --> B
  B --> C["preprocessCommand and queue as before"]
```

### W3 — The hold        changed by: Phases 1, 3, 4, 5

Before: no state exists. `~` clears queues and automation carries on.

```mermaid
stateDiagram-v2
  Running --> Running: typed clear-stack line
```

After:

```mermaid
stateDiagram-v2
  [*] --> Running
  Running --> Held: NEW typed emergency binding
  Held --> Held: NEW typed binding again
  Held --> Held: NEW disconnect and reconnect
  Held --> Running: NEW Resume button
  Held --> [*]: NEW page reload or app restart
```

### W4 — An automatic send or a job start        changed by: Phases 2, 4

Before (`web:features/copilot/autoApprove.ts:117`, `features/plugins/core-plugins/roller.plugin.ts:290`, job `onAlias` handlers):

```mermaid
flowchart TD
  A["Copilot suggestion, roll prompt or job start command"] --> B["Plugin or gate sends"]
```

After:

```mermaid
flowchart TD
  A["Copilot suggestion or roll prompt"] --> H{"NEW held"}
  H -->|"yes"| W["NEW do not send"]
  H -->|"no"| B["Plugin or gate sends"]
  J["Job start command"] --> K{"NEW held and started by a script"}
  K -->|"yes"| R["NEW refuse with one line"]
  K -->|"no"| B
```

## Standards applied

- TypeScript (`docs/standards/typescript.md`): camelCase modules under `features/<area>/` (web), kebab-case with `__tests__/` (mobile); no
  new `any` in production code; storage writes fail safe; a swallowed failure logs one `console.warn` with a fixed message and no user
  text; subscriptions return their unsubscribe; run state belongs to app-lifetime objects (mobile); co-located tests with concrete asserts.
- SCSS (`docs/standards/scss.md`): one module `styles/EmergencyStopBar.module.scss`, palette variables at the top, `color-scheme: dark`.

## Design

**`web:features/emergencyStop/emergencyStop.ts`** (new, no imports, so plugins, hooks and Copilot can use it without pulling anything in):

```ts
type Stopper = () => string | void;            // returns the name of what it stopped, if anything
onEmergencyStop(key: string, stop: Stopper): () => void   // same key replaces (safe on hot reload)
engageEmergencyStop(): string[]                // runs every stopper in try/catch, sets held, notifies; returns names
releaseEmergencyStop(): void
isEmergencyStopHeld(): boolean
subscribeEmergencyStop(listener: () => void): () => void
runAsScript<T>(fn: () => T): T                 // marks a synchronous call as script-originated
mayStartAutomation(): boolean                  // false only when held AND script-originated
resetEmergencyStopForTests(): void
```

**`web:features/emergencyStop/matchEmergencyStop.ts`** (new, pure):
`matchEmergencyStop(input, binding, clearCommand, splitChar): string[] | null`. Null unless `input.startsWith(binding)`. Otherwise
`[clearCommand, ...rest]`, where `rest` is the text after the binding, with one leading split character removed, split on `splitChar`
(empty segments kept, as the `~` path does), and omitted when empty. It does not read `enableLocalPrefixes`.

**Plugins**: `IPluginModule.onEmergencyStop?: (api) => boolean | void` (true when it stopped something).
`PluginHost.emergencyStop()` calls it on every enabled plugin, each in try/catch.

**Mobile** mirrors the two modules in `mobile:features/emergency-stop/` without `runAsScript` and `mayStartAutomation`: a mobile script's
`doAfter` reaches only script aliases (`features/scripts/script-runtime.ts:207-212`), never a plugin's job start.

Imports and events the mobile side needs (PORT-01):

| Web piece | Mobile counterpart | Action |
|---|---|---|
| `emergencyStop` / `matchEmergencyStop` | none | build (Phase 4) |
| `cancelDoAfterTimers` | none, the cancel handle is discarded | build (Phase 4) |
| `PluginHost.emergencyStop` | none | build (Phase 4) |
| Autopilot hook stopper | `autoleveling-controller.ts` | build (Phase 4) |
| Copilot, level-progress | not in the app | nothing |

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| web:features/emergencyStop/emergencyStop.ts | new | | stop registry, hold, script marking | 1 |
| web:features/emergencyStop/matchEmergencyStop.ts | new | | binding match | 1 |
| web:features/accessibility/accessibility-settings-store.ts | 11, 32, 65, 77 | `clearStackKey` | `emergencyStopKey`, normalise, do not persist the default | 1 |
| web:features/autoleveling/autoleveling-engine.ts | 1273 | `stop() {` | add `emergencyStop()` | 2 |
| web:hooks/useAutoLeveling.ts | 307 | `// Event-bus controls` | register the Autopilot stopper | 2 |
| types/types-client/src/plugins/plugin-base.ts | 215 | `onDisable?:` | add `onEmergencyStop?` | 2 |
| web:features/plugins/pluginHost.ts | 341, 481 | `disable(pluginId`, `export const pluginHost` | `emergencyStop()`, register stopper | 2 |
| web:features/plugins/core-plugins/questbot.plugin.ts | 1445, 1809 | `function stopBot`, `'pq start'` | stopper, refuse script start | 2 |
| web:features/plugins/core-plugins/crafting-helper.plugin.ts | 1097, 1859-1869, 2473 | `resetEngine`, `improveStartMatch`, `onAlias,` | stopper, refuse script start | 2 |
| web:features/plugins/core-plugins/enchant.plugin.ts | 222, 395 | `if (startMatch)`, `onEnable,` | stopper, refuse script start | 2 |
| web:features/plugins/core-plugins/gourd.plugin.ts | 220, 316 | `scan\s+gourds`, `onEnable,` | stopper, refuse script scan | 2 |
| web:features/plugins/core-plugins/roller.plugin.ts | 290 | `api.sendCommand(decision)` | skip while held | 2 |
| web:features/plugins/core-plugins/level-progress.plugin.ts | 301 | `tryAutoFetch` | skip while held without marking attempted | 2 |
| web:features/userScripts/userScriptRuntime.ts | 506 | `scheduleDroppable(` in `scheduleDoAfter` | run the callback in `runAsScript` | 2 |
| web:features/copilot/autoApprove.ts | 25, 39, 117 | `kind: 'ask'`, `focus:`, `=== 'training'` | `held` option, ask with reason `emergency-stop` | 2 |
| web:components/CopilotReview.tsx | 59 | `createAutoApprover({` | pass `held: isEmergencyStopHeld` | 2 |
| web:hooks/useGameCommand.ts | 72, 90 | `const sendCommand`, `flushQueue` | emergency path before preprocessing | 3 |
| web:components/EmergencyStopBar.tsx + styles/EmergencyStopBar.module.scss | new | | stopped bar with Resume | 3 |
| web:components/CommandInput.tsx | 90-91 | `styles.commandInputBar` | render the bar | 3 |
| web:styles/CommandInput.module.scss | 6 | `.commandInputBar` | wrap so the bar takes its own row | 3 |
| web:components/AccessibilitySettingsModal.tsx | 70, 177, 233 | `oneCharOr`, `grid3`, `Examples:` | binding field, overlap warning, example | 3 |
| web:components/ScriptingHelpModal.tsx | 386 | `Tilde / cancel` | help section | 3 |
| docs/command-shortcuts.md | 130 | `## 4. Clear Stack` | player section | 3 |
| docs/game/emergency-stop.md | new | | developer doc with W1, W3, W4 | 3 |
| docs/scripting/plugins.md, ai-template/plugin-authoring.md | | | `onEmergencyStop` and sender classes | 3 |
| docs/game/autopilot.md, docs/game/plugin-config.md, docs/game-client.md, docs/copilot/client.md, docs/copilot/trust-and-approval.md, docs/context.md, docs/dictation.md, docs/game/chat-panes.md, docs/themes/creating-a-theme.md, docs/themes/gotchas.md | | | doc-impact hits: update where behaviour is described (autopilot, copilot), else record "checked, still accurate" | 3 |
| .ai-code-review/**, docs/superpowers/**, docs/standards/** | | | doc-impact hits: historical records and standards, checked, no change | 3 |
| mobile:features/emergency-stop/emergency-stop.ts, match-emergency-stop.ts | new | | registry, hold, match | 4 |
| mobile:features/connection/command-settings-storage.ts | 22, 34, 59-66, 119 | `clearStackCommand`, `normalize`, `saveCommandSettings` | `emergencyStopKey`, do not persist the default | 4 |
| mobile:features/connection/session-gate.ts | 81 | `scheduleDroppable` | return a cancel function | 4 |
| mobile:features/scripts/script-runtime.ts | 207 | `doAfter:` | track and `cancelDoAfterTimers()` | 4 |
| mobile:features/scripts/script-types.ts | 196 | `onAlias?(` | `onEmergencyStop?` | 4 |
| mobile:features/scripts/plugin-host.ts | 207 | `triggerAction(` | `emergencyStop()` | 4 |
| mobile:features/scripts/script-engine.ts | 39 | `constructor()` | register the stopper | 4 |
| mobile:features/autoleveling/autoleveling-engine.ts | 1289 | `stop() {` | `emergencyStop()` | 4 |
| mobile:features/autoleveling/autoleveling-controller.ts | 65, 162, 202 | `stop(): void`, `async start`, `stop() {` | `emergencyStop()` that also cancels a start waiting on `ready` | 4 |
| mobile:features/autoleveling/useAutoLeveling.ts | 36 | `getAutopilot` | register the stopper for an existing controller | 4 |
| mobile:features/scripts/plugins/questbot.plugin.ts | 461, 596 | `stopBot`, `'pq start'` | stopper | 4 |
| mobile:features/scripts/plugins/crafting-helper.plugin.ts | 1160, 2600 | `resetEngine`, `onAlias,` | stopper | 4 |
| mobile:features/scripts/plugins/enchant.plugin.ts | 150, 155 | `onAlias(`, `startMatch` | stopper | 4 |
| mobile:features/scripts/plugins/gourd.plugin.ts | 71, 134 | `startScan`, `onAlias(` | stopper | 4 |
| mobile:features/scripts/plugins/roller.plugin.ts | 138 | `api.sendCommand(decision)` | skip while held | 4 |
| mobile:features/connection/connection-manager.ts | 324 | `sendUserInput(raw` | add `sendTypedInput` | 5 |
| mobile:components/PlayContainer.tsx | 178, 302, 350 | `handleCommand`, `Compass onCommand`, `AnsiViewer ... onSend` | typed handler for the input only, render the bar | 5 |
| mobile:components/hud/EmergencyStopBar.tsx | new | | stopped bar with Resume | 5 |
| mobile:app/(tabs)/settings.tsx | 115, 517 | `function CharRow`, `Clear-stack key` | multi-character row for the binding | 5 |
| mobile:docs/features/emergency-stop.md | new | | developer doc with W2, W3 and a player section | 5 |
| mobile:docs/features/play-connection.md, autopilot.md, scripts-plugins.md | | | link and state the behaviour | 5 |

Indexes (`.ai-context` / `.annotated`) are updated in the phase that touches each folder.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by (phase, test) |
|---|---|---|---|---|
| C1 | RUNLOOP-02 | Stop typed during a lap wait | Run ends within a slice, nothing more sent | P2 engine test |
| C2 | RUNLOOP-05 | Mobile delayed commands gain a cancel handle | A disconnect still drops them | P4 `session-gate-test` |
| C3 | RUNLOOP-06 | Any plugin that sends | Declared as job, automatic, own-command or reaction | P2, P4 sender-class test |
| C4 | RUNLOOP-07 | Reply, restart line, combat end or timer after a stop | No send from questbot, crafting, enchant, gourd, Autopilot | P2, P4 per-job tests |
| C5 | RUNLOOP-08 | Binding passes through a program path or button | Not treated as a stop | P3 (plugin, script, engine send), P5 (compass, rest command) |
| C6 | SETTINGS-01 | Settings saved with the default binding | `emergencyStopKey` not stored | P1, P4 store tests |
| C7 | SETTINGS-02 | "Is default" decision | Strict string comparison after normalising | P1, P4 store tests |
| C8 | SETTINGS-03 | Binding changed while running | Next typed line uses it, no reload | P3, P5 send tests |
| C9 | SETTINGS-04 | Write routes: web modal, mobile settings screen | Both go through the normalising setter | P1, P4 store tests |
| C10 | CONNLIFE-02 | Deliberate exception: the hold is the player's choice, not session data | Survives disconnect and reconnect | P3, P5 test |
| C11 | PORT-01 | Mobile port | Every counterpart in the Design table exists and is exercised | P4 tests, P5 device run |
| C12 | PORT-02 | Binding typed before mobile settings load | Default binding works | P5 test with delayed load |
| C13 | TH-02, TH-04 | New web text input in settings | Matches the other fields, caret and text legible | P3 screenshot |
| C14 | TH-03 | Resume button | Hover, focus and active states styled | P3 screenshot per state |
| C15 | TH-05 | High contrast switched with the bar shown | Bar updates without reload | P3 screenshot |
| C16 | INSET-01 | Mobile bar near screen edges | Visible and tappable with keyboard open, portrait and landscape | P5 emulator captures |
| C17 | TESTENV-01 | Emulator and browser checks | Dev origins only, checked before sign-in | P3, P5 |
| E1 | - | `~~;flee` | No blank line before `flee` | P1 match test |
| E2 | - | Binding alone | Only the clear command | P1 match test |
| E3 | - | Leading space or binding mid-line | Not a stop | P1 match test |
| E4 | - | Binding equals or prefixes another key | Stop wins, settings shows a warning | P1 match test, P3 modal test |
| E5 | - | Empty, blank or over-long binding | Default for empty, trimmed to 16 characters | P1, P4 store tests |
| E6 | - | Local prefixes off | Stop still works, rest still split | P3, P5 tests |
| E7 | - | One stopper throws | Others run, clear still sent, one fixed warning | P1 test |
| E8 | - | Stoppers themselves | Send nothing | P2, P4 per-stopper assert |
| E9 | - | Pending `doAfter`, then a new one from a trigger | Pending cancelled, new one runs | P3, P4 tests |
| E10 | - | Nothing running | No "stopping..." line, one notice, bar shown | P2, P3 tests |
| E11 | - | Typed again while held | Clear sent again, no error | P3, P5 tests |
| E12 | - | Stop between Start and the run beginning | Run does not begin | P2 engine test, P4 controller test |
| E13 | - | Resume | Hold lifted, nothing restarted | P3, P5 tests |
| E14 | - | Script `doAfter` starts a job while held / hand start / gourd quaff | Refused / allowed / allowed | P2 tests |
| E15 | - | Binding-prefixed line at a password prompt | Line never logged | P3, P5 test spying on console |
| E16 | - | Stop while Copilot waits for the server | Suggestion not sent | P2 test |
| E17 | - | Manual Copilot approve while held | Still sends | P2 test |
| E18 | - | Plain `~` lines | Behave as before, no hold | P3, P5 regression test |
| E19 | - | questbot stopped after disabling knockdown triggers | Triggers re-enabled | P2, P4 tests |
| E20 | - | Production web bundle | Still holds no Copilot code | P2, P6 `pnpm check:local-only` |
| E21 | - | Reaction plugins, user triggers and timers while held | Keep sending | P2, P4 tests |

Classifiers not applicable:

| Id | Reason |
|---|---|
| RUNLOOP-01, RUNLOOP-03 | No new timer around a lower layer and no new retry |
| RUNLOOP-04 | Nothing new waits on a timer. Existing background pauses are unchanged |
| SETTINGS-05, SETTINGS-06 | No data migration. The binding cannot be empty |
| SETTINGS-07 | No row is rebuilt from named fields: store and modal spread the object |
| CONNLIFE-01, CONNLIFE-03 | No socket handling and no per-connection store |
| EVENTBUS-01, EVENTBUS-02 | The stop uses its own keyed registry, with no new shared-dispatcher subscription |
| PORT-03 | No character identity is used |
| TH-01, OVERLAY-01, OVERLAY-02 | The bar is one in-flow row that neither scrolls nor overlays |
| INSET-02 | No edge rail |
| LOCAL-01 to LOCAL-05 | No new flag, shared config, project or address. The Copilot bundle guard is covered by E20 |
| TESTENV-02 | No certificate or capture fixtures |

## Verification toolbox

Web (repo root `C:/Projects/ShatteredArchive`):

- `pnpm build:types:client` (needed before type-check after the `IPluginModule` change)
- `pnpm typecheck` · `pnpm lint` · `pnpm --filter game-client test` · `pnpm --filter game-client build`
- `pnpm test:coverage` (final phase) · `pnpm check:local-only`
- `node scripts/check-doc-impact.mjs .ai-plans/<state>/2026-11-27_automation-emergency-stop`
- Screenshots: `Shattered-AI/tools/browser-test` against the local dev stack. Do not background the vite dev server. Rebuilding or
  recreating the game-client container needs the owner's OK.

Mobile (`C:/Projects/shatteredarchive-mobile/dsl-client`):

- `pnpm --dir C:/Projects/shatteredarchive-mobile/dsl-client test` · `... lint` · `... exec tsc --noEmit`
- Device checks: read `docs/claude/emulator-testing.md` first. `emulator-5554` only.
  `node C:/Projects/Shattered-AI/tools/mobile-test/session.mjs up --planned-phase | signin | down --reset`

No server endpoint changes, so no API checks.

## Phases

### [x] Phase 1 — Web: stop registry, binding match and setting (no behaviour change)
Goal:        the web client has a tested stop registry, binding match and stored binding that nothing calls yet.
Depends on:  nothing
Workflow:    W3 (state only)

Work
- [x] 1.1 `web:features/emergencyStop/emergencyStop.ts` (new): the registry in "Design".
- [x] 1.2 `web:features/emergencyStop/matchEmergencyStop.ts` (new).
- [x] 1.3 `web:features/accessibility/accessibility-settings-store.ts:11,32,65,77`: `emergencyStopKey` (default `~~`), trim and cap at 16,
      fall back to default; `setAccessibilitySettings` omits it when equal to the default.
- [x] 1.4 Tests: `emergencyStop.test.ts` (replace by key, order, a throwing stopper (E7), hold and release, `runAsScript` nesting and
      restore on throw, `mayStartAutomation`), `matchEmergencyStop.test.ts` (E1, E2, E3, E4), `accessibility-settings-store.test.ts`
      (C6, C7, C9, E5).
- [x] 1.5 Docs and indexes: `.ai-context` / `.annotated` for `features/emergencyStop/` and `features/accessibility/`. No user-visible
      effect, so no end-user doc in this phase.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-11-29): build · typecheck · lint · all game-client tests · coverage of new
      code · doc-impact 0 unresolved

State on exit: modules and setting exist and are unreachable from the UI.

### [x] Phase 2 — Web: every sender honours the stop
Goal:        engaging the registry from a test stops or holds every web sender in the class table, and reactions keep sending.
Depends on:  Phase 1
Workflow:    W4

Work
- [x] 2.1 `autoleveling-engine.ts:1273`: `emergencyStop()`: `stop()` when running; otherwise set `stopping` silently so a start still
      seeding its cooldowns (`:1482`) never enters the loop.
- [x] 2.2 `useAutoLeveling.ts:307`: register stopper `autopilot`; set run state idle; return `Autopilot` only when it was active.
- [x] 2.3 `plugin-base.ts:215` and `pluginHost.ts:341,481`: `onEmergencyStop?`, `PluginHost.emergencyStop()`, register stopper `plugins`.
- [x] 2.4 `questbot.plugin.ts`: stop only when running or waiting to resume, via `stopBot`; refuse `pq start` when
      `!mayStartAutomation()`.
- [x] 2.5 `crafting-helper.plugin.ts`: `resetEngine(api, 'Emergency stop')` when not idle; refuse both start commands when not allowed.
- [x] 2.6 `enchant.plugin.ts`, `gourd.plugin.ts`: clear `enchanting` / `scanning`; refuse a script start.
- [x] 2.7 `roller.plugin.ts:290`, `level-progress.plugin.ts:301`: skip while held.
- [x] 2.8 `userScriptRuntime.ts:506`: run the `doAfter` callback inside `runAsScript`.
- [x] 2.9 `autoApprove.ts:25,39,117` and `CopilotReview.tsx:59`: `held` option, read after the server answers, reason `emergency-stop`.
- [x] 2.10 Tests: engine and hook (C1, E10, E12); plugin tests for questbot (C4, E19), crafting (C4), enchant and gourd (new test files,
      C4), roller, level-progress; `userScriptRuntime.doAfter.test.ts` (E14); `autoApprove` (E16, E17); every stopper sends nothing (E8);
      reactions and user triggers/timers still send while held (E21); `senderClasses.test.ts`: reads `core-plugins/*.plugin.ts`, fails
      when a file that calls `sendCommand` has no class in its table (C3).
- [x] 2.11 `pnpm check:local-only` on a production build (E20).
- [x] 2.12 Docs and indexes: entries for `features/autoleveling`, `copilot`, `plugins`, `plugins/core-plugins`, `userScripts`, `hooks`,
      `components`, `types/types-client/src/plugins`. No user-visible effect until Phase 3.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-11-29): build · typecheck · lint · all game-client and types-client tests ·
      coverage of new code · check:local-only · doc-impact 0 unresolved · W4 After matches

State on exit: all senders are connected; nothing in the UI can engage the stop yet.

### [x] Phase 3 — Web: the typed binding, the stopped bar and the setting
Goal:        typing `~~` in the web client performs the emergency stop, shows the bar, and the binding is configurable.
Depends on:  Phase 2
Workflow:    W1, W3

Work
- [x] 3.1 `useGameCommand.ts:72`: before `preprocessOutgoingCommand`, match the binding. On a match, in this order:
      `engageEmergencyStop()`, `queue.flushPending()`, `cancelDoAfterTimers()`, enqueue the lines, write one notice naming what stopped
      and that triggers, timers and defensive plugins keep running, then record history and clear the input as usual. No console output
      of the line.
- [x] 3.2 `components/EmergencyStopBar.tsx` and `styles/EmergencyStopBar.module.scss` (new): shown while held
      (`useSyncExternalStore`), "Automation stopped. Triggers and timers still run.", button "Resume automation" that keeps input focus.
- [x] 3.3 `CommandInput.tsx:90` and `CommandInput.module.scss:6`: the bar as its own row above the input.
- [x] 3.4 `AccessibilitySettingsModal.tsx:70,177,233`: "Emergency stop (typed)" field, enabled even with local prefixes off, warning
      when it equals or prefixes another key, example line.
- [x] 3.5 Tests: `useGameCommand.emergencyStop.test.tsx` (send order, C8, E6, E9, E11, E15, E18, C10), `EmergencyStopBar.test.tsx`
      (E10, E13), modal test (save, warning), program paths do not trigger (C5).
- [x] 3.6 UI check (1280x800 and a narrow width, full, compact and narrow shells): `phase-03_stopped-bar.png`,
      `phase-03_settings-field.png`, `phase-03_resume-states.png`, `phase-03_high-contrast.png` (C13, C14, C15, C17). Against the local
      dev stack: type `~~` with Autopilot running and confirm no later command is sent.
      deferred at first (A5), then run against the Simulacrum on 2026-11-29 (see test-results.md).
- [x] 3.7 Docs and indexes: `docs/game/emergency-stop.md`, `docs/command-shortcuts.md`, `ScriptingHelpModal.tsx:386`,
      `docs/scripting/plugins.md`, `ai-template/plugin-authoring.md`, the doc-impact rows of the Edit map, indexes.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-11-29): build · typecheck · lint · all game-client tests · coverage of new
      code · UI checks · doc-impact 0 unresolved · W1 and W3 After match
      the UI checks followed the rest on 2026-11-29 (A5, A12).

State on exit: the web feature is complete. Mobile unchanged.

### [x] Phase 4 — Mobile: stop registry, setting and every sender (not yet reachable)
Goal:        engaging the mobile registry from a test stops or holds every mobile sender, and nothing in the UI engages it yet.
Depends on:  Phase 3
Workflow:    W3, W4

Work
- [x] 4.1 `features/emergency-stop/` (new): registry and match, same cases as the web.
- [x] 4.2 `command-settings-storage.ts`: `emergencyStopKey`, normalise, omit the default when persisting.
- [x] 4.3 `session-gate.ts:81` returns a cancel function; `script-runtime.ts:207` tracks it and adds `cancelDoAfterTimers()`.
- [x] 4.4 `script-types.ts`, `plugin-host.ts`, `script-engine.ts`: plugin hook, `emergencyStop()`, stopper that also cancels `doAfter`.
- [x] 4.5 Autopilot: `autoleveling-engine.ts:1289` and `autoleveling-controller.ts`: `emergencyStop()`, including a start still waiting on
      `ready`; stopper registered in `useAutoLeveling.ts`. The controller outlives screens.
- [x] 4.6 Plugins: questbot, crafting-helper (also clears a paused run), enchant, gourd stoppers; roller skips while held.
- [x] 4.7 Tests: `emergency-stop-test.ts`, `match-emergency-stop-test.ts`, store test (C6, C7, C9, E5), `session-gate-test.ts` (C2),
      script runtime (E9), controller (E12), plugin tests (C4, E8, E19, E21), sender-class test over `features/scripts/plugins` (C3).
- [x] 4.8 Docs and indexes: entries for each touched folder. No user-visible effect until Phase 5.

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all mobile tests · coverage of new code ·
      doc-impact 0 unresolved · W4 After matches

State on exit: mobile senders are connected; the app behaves as before.

### [x] Phase 5 — Mobile: the typed binding, the stopped bar and the setting
Goal:        typing `~~` on the play screen performs the emergency stop, shows the bar, and the binding is configurable.
Depends on:  Phase 4
Workflow:    W2, W3

Work
- [x] 5.1 `connection-manager.ts`: `sendTypedInput(raw)`: on a match engage, flush the outbound queue, enqueue clear and rest, write the
      notice; otherwise `sendUserInput`.
- [x] 5.2 `PlayContainer.tsx:178,302,350`: the terminal input uses a typed handler (keeps `/clear`); Compass keeps `handleCommand`.
- [x] 5.3 `components/hud/EmergencyStopBar.tsx` (new), rendered above the terminal input, inside the safe area.
- [x] 5.4 `app/(tabs)/settings.tsx:115,517`: a text row (16 characters, no auto-capitalise or auto-correct) outside the local-prefix
      block, with the overlap warning.
- [x] 5.5 Tests: `connection-manager-send-test.ts` (order, C8, C10, C12, E6, E11, E15, E18), PlayContainer (compass and the rest command
      do not trigger, C5), bar (E13), settings row.
- [x] 5.6 UI check on `emulator-5554` against the dev stack: `phase-05_stopped-bar_keyboard.png`, `phase-05_stopped-bar_landscape.png`,
      `phase-05_settings-row.png` (C11, C16, C17); type `~~` with Autopilot running and confirm it stops.
      deferred: run on 2026-11-29 except the capture with the on-screen keyboard open (the emulator has a hardware keyboard); that one is
      owned by Phase 7 (amended: see A10).
      closed 2026-12-04: the keyboard-open capture was made (A13), `phase-05_stopped-bar_keyboard.png`.
- [x] 5.7 Docs and indexes: `docs/features/emergency-stop.md`, links from play-connection, autopilot and scripts-plugins, indexes.

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-04): typecheck · lint · all mobile tests · coverage of new code ·
      device checks · doc-impact 0 unresolved · W2 and W3 After match
      deferred: everything but the keyboard-open capture ran and is recorded (2026-11-29); this box waits on Phase 7 (amended: see A10).
      closed 2026-12-04: see 5.6 and A13.

State on exit: the feature is complete on both clients.

### [x] Phase 6 — Full verification and showcase
Goal:        both clients pass their full checks with coverage, and the final screenshots exist.
Depends on:  Phase 5
Workflow:    none

Work
- [x] 6.1 Web: `pnpm build:types:client`, typecheck, lint, build, `pnpm test:coverage`, `pnpm check:local-only`.
      deferred: all ran green except `pnpm test:coverage`, which ran out of memory; the game-client suite and coverage of the changed
      files ran instead. Waits on the owner (amended: see A11).
      closed 2026-12-04: the whole game-client suite ran with coverage by its package script, 4679/4679 (A14).
- [x] 6.2 Mobile: typecheck, lint, all tests with coverage.
- [x] 6.3 Tests: none new, this phase runs the suites.
- [x] 6.4 UI check: `showcase_01_web-stopped.png`, `showcase_02_web-settings.png`, `showcase_03_mobile-stopped.png`,
      `showcase_04_mobile-settings.png`.
      all four taken on 2026-11-29 (the web two in Phase 7).
- [x] 6.5 Docs and indexes: After diagrams confirmed in both developer docs.

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-04): build · typecheck · lint · all tests · coverage · UI checks ·
      doc-impact 0 unresolved
      deferred: waits on 6.1 (2026-11-29).
      closed 2026-12-04: 6.1 closed (A14).

State on exit: ready for the owner's own testing.

### [x] Phase 7 — Deferred web UI verification
Goal:        the web feature is seen working in a real browser, and its screenshots exist.
Depends on:  the owner's go on how the new build reaches the browser (rebuild of the local game-client container, or their own)
Workflow:    W1, W3
Added by A5. Takes over step 3.6, the web half of step 6.4 and the open sign-off of Phase 3.

Work
- [x] 7.1 UI check at 1280x800 and a narrow width (full, compact and narrow shells), with the game connection faked or the Simulacrum,
      never DSL: `phase-03_stopped-bar.png`, `phase-03_settings-field.png`, `phase-03_resume-states.png` (hover, focus, active),
      `phase-03_high-contrast.png` (C13, C14, C15, C17).
- [x] 7.2 Type `~~` with Autopilot running and confirm no later command is sent.
- [x] 7.3 Showcase: `showcase_01_web-stopped.png`, `showcase_02_web-settings.png`.
- [x] 7.4 Mobile: `phase-05_stopped-bar_keyboard.png` on a device or emulator without a hardware keyboard (C16, keyboard half), then tick
      5.6, 5.S and the Phase 5 heading.

Sign-off
- [x] 7.S Verified and recorded in test-results.md (2026-12-04); then tick 3.6, 3.S and the Phase 3 heading.

State on exit: the web feature is verified on screen.

## Risks and rollback

- **A reaction can clear the escape command** (accepted by the owner): `standup` sends `~st` and `disarm` sends `~wield` / `~get`.
- **User timers and triggers keep sending** while stopped, by decision. A timer that walks or attacks is not stopped. The notice and the
  bar say so.
- **How DSL handles `~`** is taken from client comments and plugin use, not verified in game. The owner's live test settles it.
- Moves the game discards after the clear leave the movement tracker waiting until its own timeout; the map position corrects itself on
  the next room data. Checked by observation in Phases 3 and 5.
- A script that schedules its own browser timer, or dispatches app events directly, is outside what the stop can cancel.
- Mobile: saving command settings before they have loaded would write defaults over stored values; this predates the work and is unchanged.
- `movementTracker.ts` and the world map files have uncommitted work from another item. This plan does not edit them.
- Rollback: revert the commits. The stored `emergencyStopKey` is ignored by older code. No data migration, server or secret change.

## Plan amendments

- **A1** (2026-11-29, Phase 1, minor). `engageEmergencyStop` sets the hold **before** it runs the stoppers (Design listed it after), so
  anything a stopper sets off already sees the hold. A state listener that throws is also caught, with one fixed warning.
- **A2** (2026-11-29, all phases, minor). `check-doc-impact.mjs` reads the whole working tree, which holds the uncommitted
  `2026-11-18_world-map-extensions-round-2` work. Per phase it is run with `--files <this item's changed files>`; before sign-off it is run
  on the whole tree and any finding that is not this item's is named as unrelated.

- **A3** (2026-11-29, Phase 2, minor). questbot's stopper also gives back the Knockdown triggers when the bot is already idle: a PK interrupt
  stops it without restoring them, which is exactly when the stop is typed (E19). It reports nothing stopped in that case.
- **A4** (2026-11-29, Phase 2, minor). An engine start that is still seeding now returns without writing `started` / `stopped`, for a normal Stop
  as well as for the emergency stop (E12).

- **A5** (2026-11-29, Phase 3, significant, approved by user 2026-11-29). The local game client runs from a built image, so the new UI was
  not in it. Asked how to check it (rebuild the container, or serve the built files by request interception, or defer), the owner chose
  to defer. Step 3.6, the web showcase shots of step 6.4 and the Phase 3 sign-off move to the new Phase 7. Mobile work goes on.

- **A6** (2026-11-29, all phases, significant, approved by user 2026-11-29). Original: every typed binding holds automation and shows the
  bar, even with nothing running (E10: "one notice, bar shown"). New, on the owner's question and answer: the binding **always** drops
  unsent lines and pending `doAfter`, and sends the clear command once, then the rest (the owner: "~~ still needs to clear our command
  stack"). The **hold, bar and notice happen only when something was running**: Autopilot, a plugin job, or Copilot while it could run a
  suggestion by itself (window open, focus AI agent, a rule on). `roller` and `level-progress` have no job and do not count by themselves.
  A hold already in place stays. A stopper that throws holds too, since it may still be running (`PluginHost` names such a plugin
  "could not be stopped"). An errored crafting run is cleared but does not count. Consequence told to the owner: after an idle `~~`, a
  timer or trigger can still start a job. E10 now reads "clear only: no hold, bar or notice"; E11 "clear sent again, a hold in place
  stays". Corrected After diagrams of W1 and W3:

```mermaid
flowchart TD
  A["Enter in the command input"] --> M{"NEW starts with emergency binding"}
  M -->|"yes"| S["NEW run every registered stopper"]
  S --> D["NEW flush queue and cancel doAfter"]
  D --> E["NEW queue clear command once, then rest of line"]
  E --> R{"NEW was anything running"}
  R -->|"yes"| N["NEW hold, notice line and stopped bar"]
  R -->|"no"| Z["NEW nothing more"]
  M -->|"no"| B["preprocessOutgoingCommand, as before"]
```

```mermaid
stateDiagram-v2
  [*] --> Running
  Running --> Held: NEW typed binding with something running
  Running --> Running: NEW typed binding with nothing running
  Held --> Held: NEW typed binding again, disconnect and reconnect
  Held --> Running: NEW Resume button
  Held --> [*]: NEW page reload or app restart
```

- **A7** (2026-11-29, Phases 2 and 4, minor). Plan: the crafting stopper acts "when not idle". Found while porting: after a normal stop the
  helper is `idle` but still returns materials with timed `put` commands (the `release` timer), which the stop would have left sending
  (RUNLOOP-07). Both clients now cancel it too, count it as running, and say that not every material was returned. New edge case row
  E22: "stop during the put-back after a normal stop" -> no further `put` (crafting stop tests, P2 and P4).
- **A8** (2026-11-29, Phases 4 and 5, minor). Mobile docs live at the repository root, `docs/features/`, not `dsl-client/docs/`. A test
  helper outside the Edit map changed: `components/autoleveling/__helpers__/fake-controller.ts` (the new controller method). E19 does not
  apply on the phone: its questbot disables no triggers.

- **A9** (2026-11-29, Phase 5, significant, approved by user 2026-11-29). Two files outside the Edit map: `components/AnsiViewer.tsx`
  draws the bar next to the command input (the input lives there, not in `PlayContainer.tsx`), and the binding's settings row is its own
  `components/EmergencyStopKeyRow.tsx` so it can be tested. The connection tests are in a new
  `connection-manager-emergency-stop-test.ts`, which uses the real settings store.
- **A10** (2026-11-29, Phase 5, minor). The owner chose to run the emulator check now. The keyboard-open capture cannot be made on this
  emulator (hardware keyboard: the app keeps the on-screen one hidden); it moves to Phase 7 with 5.6 and the Phase 5 sign-off.

- **A11** (2026-11-29, Phase 6). The whole-repository `pnpm test:coverage` ran out of its 8 GB heap before reporting anything. The
  touched package's own suite and coverage of every changed file ran instead. Not established whether it predates this work.

- **A12** (2026-11-29, Phase 7, approved by user 2026-11-29: "test the web game client against simulacrum"). The local `game-client`
  image was rebuilt and that container recreated; the UI checks ran against the Simulacrum, not a faked connection. Previous image tagged
  `shatteredarchive-game-client:pre-emergency-stop`.

- **A13** (2026-12-04, Phase 7 step 7.4, minor, method approved by user 2026-12-04: "I capture it myself"). A10 said the keyboard-open
  capture could not be made because the emulator has a hardware keyboard. It could: `adb shell settings put secure
  show_ime_with_hard_keyboard 1` makes Android show its on-screen keyboard anyway, so the AVD file (`hw.keyboard`) stays unchanged; the
  setting was put back to 0 afterwards. Only `emulator-5554` was used.
- **A14** (2026-12-04, Phase 6 step 6.1, minor, approved by user 2026-12-04: "Re-run per package"). The root `pnpm test:coverage` is no
  longer the way to run web coverage (`CLAUDE.md`: package scripts only). Replaced by `pnpm --filter @shatteredarchive/game-client test
  --coverage --collectCoverageFrom=<changed files>` over the whole package. Whether the root run's heap exhaustion predates this work
  stays not established; no result of this item depends on it.

## Progress log

- 2026-11-27: plan written.
- 2026-11-29: work started; item moved to `active/`. Web baseline green (4330 tests).
- 2026-11-29: Phase 1 done: stop registry, binding match, stored binding. 4359 tests. Deviations: A1, A2.
- 2026-11-29: Phase 2 done: every web sender connected. 4415 tests, check:local-only OK. Deviations: A3, A4. W4 After matches.
- 2026-11-29: Phase 3 code, tests and docs done. 4442 tests. W1 and W3 After match the built code. UI checks deferred (A5).
- 2026-11-29: owner asked about an idle `~~`; hold only when something runs (A6). Web re-verified, 4450 tests.
- 2026-11-29: Phase 4 done: mobile registry, setting and every sender. 3101 mobile tests. Deviations: A6, A7, A8. W4 After matches.
- 2026-11-29: Phase 5 code, tests, docs and emulator check done except the keyboard-open capture. 3125 mobile tests. W2 and W3 After
  (as corrected by A6) match the built code. Deviations: A9, A10.
- 2026-11-29: final verification: web 4451 tests, mobile 3125, every added line and branch covered, doc-impact 0 unresolved in both trees.
  Open: 3.6, 5.6 (keyboard capture), 6.1 (whole-repo coverage), the web showcase shots, Phase 7, the owner's testing and sign-off.
- 2026-11-29: classifiers TESTENV-03 (pre-filled real game host) and TESTENV-04 (device cannot show the state) approved and added.
- 2026-11-29: web client checked against the Simulacrum, 29/29; web showcase shots taken. Phase 3 closed. Open: 6.1, 7.4, 7.S, sign-off.
- 2026-11-29: owner asked for the `~` command in merc-mud; added, deployed to the local Simulacrum and checked end to end (outside this plan's Edit map).
- 2026-12-04: owner reported all implemented items tested. Closed the last open steps: keyboard-open capture on `emulator-5554` (A13) and the
  full game-client run with coverage per package, 4679/4679 (A14). Phases 5, 6 and 7 ticked. Waiting on the sign-off question.

- 2026-12-04: Signed off by the user on 2026-12-04. doc-impact 0 unresolved (ShatteredArchive, shatteredarchive-mobile, merc-mud).

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/game/emergency-stop.md, mobile docs/features/emergency-stop.md) and match the built behaviour
- [x] Owner sign-off recorded: Signed off by the user on 2026-12-04
