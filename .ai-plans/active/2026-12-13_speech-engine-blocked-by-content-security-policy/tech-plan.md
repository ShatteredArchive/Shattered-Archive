# Tech plan: remove the advanced speech engine from Voice Dictation

Item: item.md · Scope: scope.md · Planned against: feature/Autopilot-and-more @ 31d5545d, plus the uncommitted work of
`2026-12-13_remediate-dependabot-findings` · Date: 2026-12-14
Standards: docs/standards/typescript.md, docs/standards/javascript.md ("ShatteredArchive `scripts/`")  ·  Data classification: personal
Edge-case catalog: dependency-remediation, persisted-settings-and-defaults, cloud-synced-user-content, optional-services,
privacy-compliance, local-only-features, test-environments, work-item-folders, public-page-content, theming-dark-mode,
react-component-tests  ·  Classifiers added (user-approved): DEPS-04

## Goal

Voice Dictation uses only the browser's built-in recognizer. The speech library, its stored files, its policy allowance
and every description of it are gone, and the built client runs under the production policy with no violation and no
request to a model or runtime host.

## Out of scope

- The browser recognizer's accuracy, push-to-talk, and trying another in-page model.
- The mobile app and the site service (no change needed, see scope.md).
- The vocabulary correction changing ordinary words (worth its own item).
- Production deployment (the owner's).

## Decisions that bind this plan (owner, 2026-12-14)

1. A saved "Advanced" choice switches to the browser engine **silently**.
2. The download record and the library's browser cache are deleted on the next start.
3. `worker-src blob:` is removed with the engine.
4. The removal is folded into the dependency PR; the library upgrade is never merged.
5. The in-app help, `PRIVACY.md` and `deploy/privacy.html` say that the browser recognizer may send audio to its maker.

## Workflows (before and after)

### W1 — Dictating        changed by: Phase 1

Before (entry `voice-dictation.plugin.ts:446`, `startRecognition`)

```mermaid
flowchart TD
    A["Click a mic button"] --> B{"Already recording?"}
    B -- "yes" --> S["Stop the active recognition"]
    B -- "no" --> C{"Saved engine (line 462)"}
    C -- "browser" --> D["Web Speech API (line 372)"]
    C -- "advanced" --> E["Record the microphone (line 420)"]
    E --> F["Transcribe with wav2vec2 (line 429)"]
    P["Download or update the model (line 336)"] --> F
    F --> G["Model and runtime hosts, refused by the served policy"]
    D --> H["Vocabulary correction and merge into the field (line 111)"]
    F --> H
```

After

```mermaid
flowchart TD
    A["Click a mic button"] --> B{"Already recording?"}
    B -- "yes" --> S["Stop the active recognition"]
    B -- "no" --> N{"CHANGED: does the browser have the Web Speech API?"}
    N -- "no" --> M["Terminal says dictation is not supported"]
    N -- "yes" --> D["CHANGED: Web Speech API, whatever engine was saved"]
    D --> H["Vocabulary correction and merge into the field"]
```

### W2 — Startup storage migrations        changed by: Phase 2

Before (module load of `hooks/usePlugins.ts`)

```mermaid
flowchart TD
    L["Client bundle loads usePlugins"] --> M["migrateLegacyStorage (line 87)"]
    M --> N["migratePluginMerges (line 141)"]
    N --> O["migratePluginConfigOverrides (line 167)"]
```

After

```mermaid
flowchart TD
    L["Client bundle loads usePlugins"] --> M["migrateLegacyStorage"]
    M --> N["migratePluginMerges"]
    N --> O["migratePluginConfigOverrides"]
    O --> R["NEW: removeRetiredSpeechEngineData, not awaited"]
    R --> K["NEW: delete the download record and the transformers-cache"]
```

## Standards applied

- **TypeScript** (`docs/standards/typescript.md`): `pnpm lint` and prettier rules; a new pure helper is its own camelCase
  module; storage and cache failures are caught, never thrown into the UI, and logged once with a fixed message holding no
  values; tests co-located and asserting observable behaviour, every added branch and error path.
- **MJS** (`docs/standards/javascript.md`, "ShatteredArchive `scripts/`"): a `node:test` file in `scripts/`, registered in
  `test:guards`. The browser check in `Shattered-AI` follows the shape of the script it replaces.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/game-client/src/features/plugins/core-plugins/voice-dictation.plugin.ts` | 1-31 | header, `from '../shared/advancedSttEngine'` | drop engine wording and imports | 1 |
| same | 74-77, 137-186 | `ADVANCED_MODEL_OPTIONS`, `class MicRecorder` | remove | 1 |
| same | 190-290 | `manifest`, `configSchema` | remove 2 fields and 2 actions, new texts | 1 |
| same | 302-366 | `syncSettings`, `download-advanced-model` | no engine or model; remove actions and status log | 1 |
| same | 420-466 | `runAdvancedRecognition`, `settings.engine === 'advanced'` | remove; always browser | 1 |
| `.../plugins/shared/advancedSttEngine.ts` | all | `MANIFEST_KEY` | delete | 1 |
| `.../plugins/shared/voiceDictationSettings.ts` | 10-26 | `VoiceDictationEngineKind` | remove type, `engine`, `advancedModel` | 1 |
| `.../plugins/shared/voiceDictationVocabulary.ts` | 5 | `wav2vec2 engine` | comment | 1 |
| `.../plugins/core-plugins/voice-dictation.plugin.test.ts` | new | | plugin tests | 1 |
| `apps/game-client/src/components/ScriptingHelpModal.tsx` | 2267-2310 | `id="plugin-voice-dictation"` | rewrite the section | 1 |
| `apps/game-client/src/components/ScriptingHelpModal.test.tsx` | end | | the section's content | 1 |
| `PRIVACY.md` | 49-53, "Last updated" | `## Third-Party Services` | add the dictation note | 1 |
| `deploy/privacy.html` | 272, 712 | `Last updated`, `Character names and in-game identifiers` | date and one list item | 1 |
| `docs/scripting/plugins.md` | 735-791 | `## Voice Dictation` | browser engine only | 1 |
| `docs/game/voice-dictation.md` | new | | developer doc | 1, 2 |
| `docs/dictation.md` | all | `# Voice Dictation (Client-Side)` | delete (stale, replaced) | 1 |
| `docs/.annotated` | 11-13 | `/dictation.md` | remove the entry | 1 |
| `docs/game/.ai-context` | | | entry for the new doc | 1 |
| `.../plugins/shared/.annotated` | 3-7 | `/advancedSttEngine.ts` | remove, update, add cleanup entry | 1, 2 |
| `.../plugins/core-plugins/.annotated` | 117-118 | `/voice-dictation.plugin.ts` | one engine | 1 |
| `C:\Projects\Shattered-AI\tools\browser-test\voice-dictation-check.mjs` | new | | browser check | 1, 2, 4 |
| `C:\Projects\Shattered-AI\tools\browser-test\speech-engine-upgrade-check.mjs` | all | | delete (untracked) | 1 |
| `C:\Projects\Shattered-AI\tools\browser-test\README.md` | 8-9 | `speech-engine-upgrade-check.mjs` | describe the new check | 1 |
| `.../plugins/shared/retiredSpeechEngineCleanup.ts` and `.test.ts` | new | | cleanup and its tests | 2 |
| `apps/game-client/src/hooks/usePlugins.ts` | 167 | `migratePluginConfigOverrides();` | call the cleanup after it | 2 |
| `apps/game-client/src/hooks/.annotated` | 12-13 | `/usePlugins.ts` | note the cleanup call | 2 |
| `apps/game-client/package.json` | 15 | `"@huggingface/transformers"` | remove | 3 |
| `pnpm-lock.yaml` | | | removals only | 3 |
| `pnpm-workspace.yaml` | 22-27 | `onnxruntime-node: false` | remove the comment and 3 entries | 3 |
| `deploy/nginx/includes/security-headers-scripting.conf` | 10, 26-28, 36 | `worker-src` | remove directive and its comment | 4 |
| `deploy/nginx/includes/security-headers-scripting-dev.conf` | 12, 19 | `worker-src blob:` | same | 4 |
| `deploy/nginx/edge-copilot-csp.conf` | 14 | `worker-src 'self' blob:;` | same | 4 |
| `deploy/nginx/includes/.annotated` | 28 | `worker-src 'self' blob:` | update | 4 |
| `scripts/check-scripting-csp.test.mjs` | new | | policy guard | 4 |
| `package.json` | `test:guards` | `check-local-only.test.mjs` | register the guard | 4 |
| `scripts/.annotated` | | | entry for the guard | 4 |
| `.ai-plans/active/2026-12-13_remediate-dependabot-findings/tech-plan.md`, `test-results.md` | amendments, Phase 2, PR notes | `## Plan amendments` | record the removal | 5 |

Checked, no change: `docs/copilot/server-api.md`, `docs/game/simulacrum-admin.md` (they describe the override's extra
origins only), `docs/game/plugin-config.md`, `docs/game/user-account.md` (nothing about startup cleanup),
`deploy/nginx/.annotated`, `components/.ai-context`, historical review and plan files under `.ai-code-review/` and
`docs/superpowers/`.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| R1 | DEPS-01 | overrides exist and the dependency set changes | no override is stale or inside a flagged range | 3: alert checker |
| R2 | DEPS-02 | `tar`, `sharp`, `protobufjs` findings came through the library | no copy of them stays in the lockfile | 3: `--must-clear`, lockfile search |
| R3 | DEPS-03 | the built bundle changes under a content security policy | the built client runs under the real header with no violation | 1, 4: browser check |
| R4 | DEPS-04 | cache, storage key, build approvals, `worker-src` existed only for the engine | each is removed | 2, 3, 4: tests, browser check, search |
| R5 | SETTINGS-05 | cleanup runs on every start | a second run changes nothing; a failure leaves the app running | 2: unit tests |
| R6 | OPTSVC-01 | a third-party path is removed | no request to any model or runtime host | 1: browser check request list |
| R7 | PRIVACY-01 | the SDK goes and audio may go elsewhere | help, `PRIVACY.md` and `privacy.html` say the same | 1: help test, side-by-side read |
| R8 | PUBPAGE-01 | public wording changes | only the wording the owner approved (below) | 1: help test |
| R9 | LOCAL-02 | a config shared by production and dev changes | the override still equals the dev policy plus its origins | 4: `test:guards`, `check:local-only` |
| R10 | TESTENV-01 | a browser check drives the client | only the loopback origin is served, everything else is cut, no sign-in | 1: check script |
| R11 | TESTENV-03 | the connect dialog is pre-filled with a real host | the check never clicks Connect and closes WebSockets | 1: check script |
| R12 | TESTENV-04 | headless Chromium cannot recognize real speech | the check uses a stub recognizer; a real microphone run is the owner's | 1; Plan sign-off |
| R13 | WORKITEM-02 | the dependency plan has ticked boxes for the upgrade | it records that they were superseded, and by what | 5 |
| E1 | - | saved or cloud-synced settings still say `advanced` | the browser recognizer is used with no message | 1: plugin test, browser check |
| E2 | - | no Cache API (insecure origin) | cleanup resolves and still removes the record | 2: unit test |
| E3 | - | deleting the cache is rejected | one fixed warning, record still removed | 2: unit test |
| E4 | - | `localStorage` throws | one fixed warning, cache still deleted | 2: unit test |
| E5 | - | no recognizer (Firefox) | terminal says not supported; the button does not stay "recording" | 1: plugin test |
| E6 | - | other keys and caches exist | they are untouched | 2: unit test |
| E7 | - | vocabulary and punctuation behaviour | unchanged in both targets | 1: plugin test |
| E8 | - | a `blob:` worker is started after the change | refused, and the client still boots | 4: browser check |

Classifiers not applicable:
- SETTINGS-01, -02, -04: how settings are saved and compared does not change. SETTINGS-03, -06, -07, -08, -09: no live
  merge of removed keys matters (they are unused), and no list, row or editor changes.
- CLOUDSYNC-01 to -04: no record kind, id or field is added; the server stores plugin settings opaquely and the old keys
  are only ignored.
- OPTSVC-02: no build-time address. PRIVACY-02, -03: no native dependency, permission or consent step.
- LOCAL-01, -03, -04, -05: no build flag, new workspace project, local-only feature or machine address.
- TESTENV-02: no fixture is copied from the machine. WORKITEM-01: no folder or plan is moved by this plan.
- TH-01 to TH-12: no styling or colour changes; fields are removed and text reworded.
- RTEST-01, -02: the help test reads text, with no class assertions or shared stubs.

## Approved wording

Manifest description: "Speech-to-text dictation into the play/command input and/or any other focused page text field, using
your browser's built-in speech recognition, with a language choice, custom vocabulary correction, and which of the two
dictation targets are active."

| Where | Text |
|---|---|
| Action `sync-settings` label | Apply speech settings |
| Action `sync-settings` description | Click after changing the language or vocabulary — settings are not applied live otherwise. |
| `language` description | The language the recognizer listens for. |
| `customVocabulary` description | One word per line — MUD-specific names (mobs, spells, items, rooms) that dictation should be corrected toward when it hears something close. The browser recognizer cannot be biased toward them, so this is applied as a fuzzy correction pass on the transcribed text. Single-word matching only. |
| `debug` description | Logs applied settings and dictation starts. |
| In-app help, second paragraph | Your browser does the recognition, and some browsers send the audio to their maker's service. Firefox has no speech recognition, so dictation is not available there. |
| `PRIVACY.md` and `privacy.html` | Voice Dictation in the game client uses your browser's built-in speech recognition. Some browsers send the recorded audio to their maker's service under that maker's privacy policy. |

## Verification toolbox

| What | Command (from the repo root) |
|---|---|
| Build | `pnpm --filter @shatteredarchive/game-client build` (phase 5 also `pnpm -r run build`) |
| Type-check | `pnpm typecheck` |
| Lint | `pnpm lint` |
| One test file | `pnpm test:services:game:client --testPathPatterns <file>` |
| Package tests | `pnpm --filter @shatteredarchive/game-client test` |
| Coverage | `pnpm --filter @shatteredarchive/game-client test --coverage` |
| Guards | `pnpm test:guards` · `pnpm check:local-only` · `pnpm check:manifests` · `pnpm check:private-names` |
| Alerts | `node scripts/check-dependency-alerts.mjs --alerts .ai-plans/active/2026-12-13_remediate-dependabot-findings/alerts-snapshot.json --must-clear tar,sharp,protobufjs` |
| Browser check | `node C:/Projects/Shattered-AI/tools/browser-test/voice-dictation-check.mjs` |
| Doc impact | `node scripts/check-doc-impact.mjs <item folder>` |

No endpoint changes, so there are no API calls.

## Phases

### [x] Phase 1 — Dictation uses the browser recognizer only
Goal:        the plugin, its help, its docs and the privacy notices describe and run one engine.
Depends on:  nothing
Workflow:    W1

Work
- [x] 1.1 `voice-dictation.plugin.ts:1-31`: header without engine or model selection; drop the `advancedSttEngine` and
      `VoiceDictationEngineKind` imports.
- [x] 1.2 `voice-dictation.plugin.ts:74-77, 137-186`: remove `ADVANCED_MODEL_OPTIONS` and `MicRecorder`.
- [x] 1.3 `voice-dictation.plugin.ts:190-290` (`manifest`, `configSchema`): remove the `engine` and `advancedModel` defaults and
      fields and the `download-advanced-model` and `check-for-engine-update` actions; apply "Approved wording".
      The id `voice-dictation`, the version and the action keys `sync-settings`, `sync-targets` stay.
- [x] 1.4 `voice-dictation.plugin.ts:302-366`: `syncSettings` stores `{ language, customVocabulary }` and logs
      `Settings applied: language=… vocabulary=N word(s)` under debug; remove the two action handlers and the initial status log.
- [x] 1.5 `voice-dictation.plugin.ts:420-466`: remove `runAdvancedRecognition`; `startRecognition` always runs the browser
      recognizer and logs `Starting dictation (literal=…) into` under debug.
- [x] 1.6 `voiceDictationSettings.ts:10-26`: remove `VoiceDictationEngineKind`, `engine`, `advancedModel`. Extra keys in
      stored settings keep passing through the spread and are ignored. `voiceDictationVocabulary.ts:5`: comment.
- [x] 1.7 Delete `shared/advancedSttEngine.ts`.
- [x] 1.8 `ScriptingHelpModal.tsx:2267-2310`: intro sentence, the approved audio paragraph, the list without "Recognition
      engine" and "Advanced engine model", "Actions: **Apply speech settings** (click after changing the language or
      vocabulary) and **Apply target settings** …", the existing callout.
- [x] 1.9 `PRIVACY.md` (under `## Third-Party Services`) and `deploy/privacy.html:712` (list item after it): the approved
      sentence. Set both "Last updated" dates (`privacy.html:272`) to the day of the change.
- [x] 1.10 Tests: new `voice-dictation.plugin.test.ts`, a fake host and a fake recognizer class on `window`:
      (a) field keys are exactly `language, customLanguage, customVocabulary, enablePlayArea, enablePageItems, debug`, actions
      exactly `sync-settings, sync-targets`, and no default is `engine` or `advancedModel`;
      (b) E1: config and stored settings holding `engine: 'advanced'` still start the recognizer, with no log or error;
      (c) E5: with no recognizer class, a click reports "Voice dictation is not supported in this browser." and the button is
      not left recording;
      (d) E7: a result "kill gorgot." with vocabulary `gorgoth` is appended to typed text as `kill gorgoth`; page items keep
      punctuation; the floating button refuses when the command input has focus;
      (e) a custom language code reaches the recognizer; a recognizer error and a throwing `start` are reported; a second
      click stops; disabling hides both buttons.
      `ScriptingHelpModal.test.tsx`: the section holds the audio paragraph and "Apply speech settings", and not "Advanced" or
      "wav2vec2".
- [x] 1.11 (amended: see A1) UI check: new `voice-dictation-check.mjs` in `Shattered-AI/tools/browser-test` (delete
      `speech-engine-upgrade-check.mjs`, rewrite its README lines; the old script is untracked, so deleting it is permanent).
      It serves `apps/game-client/dist` by request interception on a loopback origin with the header read from
      `security-headers-scripting.conf`, cuts every other request and WebSocket, never clicks Connect, stubs the recognizer
      to return "go north.", installs and configures Voice Dictation, asserts no engine choice and no download button,
      dictates and asserts the command box reads `go north`, opens Help → Scripting… → Voice Dictation, lists violations and
      requests, and exits non-zero on any failed assertion. Shots `phase-01_config.png`, `phase-01_help.png`, plus
      `saveShowcase` shots (feature `voice-dictation`) because the JSX changed.
- [x] 1.12 Docs and indexes: `docs/scripting/plugins.md:735-791` (one engine; remove the hosts table, the policy note, the
      diagram and the check command); new `docs/game/voice-dictation.md` (wiring, settings key, mount points, vocabulary,
      browser support, where audio goes, W1 After); delete `docs/dictation.md`; `docs/.annotated`, `docs/game/.ai-context`,
      `shared/.annotated`, `core-plugins/.annotated`.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-14): build · typecheck · lint · all game-client tests ·
      coverage of new code · UI check done · doc-impact 0 unresolved for this phase's files · W1 After matches

State on exit: dictation works through the browser recognizer. The library is still installed but imported nowhere. Old
files stay in browsers and the policy is unchanged.

### [x] Phase 2 — Old engine data is removed from browsers
Goal:        on the next start, the download record and the library's cache are gone.
Depends on:  Phase 1
Workflow:    W2

Work
- [x] 2.1 New `shared/retiredSpeechEngineCleanup.ts`, exporting `removeRetiredSpeechEngineData(): Promise<void>`: returns at
      once without `window`; `localStorage.removeItem('shatteredArchive.plugins.speechToText.advancedEngine')` (first, before
      any `await`), then `await window.caches?.delete('transformers-cache')`; each in its own `try`; if either failed, one
      `console.warn('[voice-dictation] could not remove the old speech engine data')`. Never rejects. No marker key: removing
      what is absent changes nothing, and it also catches a download that failed part-way.
- [x] 2.2 `hooks/usePlugins.ts:167`: `void removeRetiredSpeechEngineData();` after `migratePluginConfigOverrides();`.
- [x] 2.3 Tests, new `retiredSpeechEngineCleanup.test.ts`: removes the key and asks for that cache name only; E6 another key
      survives; R5 a second run resolves and changes nothing; E2 no `caches`; E3 rejected delete gives one warning and the key
      is still removed; E4 throwing storage gives one warning and the cache is still deleted; loading `usePlugins` in an
      isolated module registry removes a seeded key.
- [x] 2.4 UI check: the script seeds the key and a `transformers-cache` entry after the first load, reloads, and asserts both
      are gone (real Cache API).
- [x] 2.5 Docs and indexes: a "Retired engine cleanup" section and W2 After in `docs/game/voice-dictation.md`;
      `shared/.annotated`; `hooks/.annotated`. End user: no visible effect.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-14): build · typecheck · lint · all game-client tests ·
      coverage of new code · browser check · doc-impact 0 unresolved · W2 After matches

State on exit: phase 1 behaviour, plus old files are removed on start.

### [x] Phase 3 — The library leaves the dependency tree
Goal:        `@huggingface/transformers` and everything only it brought are no longer installed or shipped.
Depends on:  Phase 1
Workflow:    none

Work
- [x] 3.1 `pnpm --filter @shatteredarchive/game-client remove @huggingface/transformers` (`package.json:15` and the lockfile).
- [x] 3.2 `pnpm-workspace.yaml:22-27`: remove the comment and `onnxruntime-node`, `protobufjs`, `sharp` under `allowBuilds`.
- [x] 3.3 `pnpm install --frozen-lockfile` succeeds. Lockfile diff holds removals only (55 package snapshots at planning time);
      any changed version of another package is explained in test-results.md or reverted.
- [x] 3.4 Alert checker passes `--must-clear tar,sharp,protobufjs` with no stale override (R1, R2); `pnpm check:manifests`.
- [x] 3.5 `git grep -niE "huggingface|transformers|onnx|wav2vec"` outside `.ai-plans*` and the lockfile finds only the cache
      name in the cleanup module, its test, its doc section and index entry, and the edge-case catalog. The build output
      has no `ort-wasm*` asset and no `transformers*` chunk.
- [x] 3.6 Tests: None - manifest and lockfile only; proven by the install, the build, the suite and 3.3 to 3.5.
- [x] 3.7 Docs and indexes: None - no document describes the dependency beyond what phase 1 removed.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-14): frozen install · build · typecheck · lint · all
      game-client tests · guards · browser check · doc-impact 0 unresolved

State on exit: the engine is gone from code and dependencies. The policy still allows `blob:` workers.

### [x] Phase 4 — The policy stops allowing `blob:` workers
Goal:        the scripting policy differs from the strict one in `script-src` (and its own connect origin) only.
Depends on:  Phase 3
Workflow:    none

Work
- [x] 4.1 `security-headers-scripting.conf`: line 36 remove `worker-src 'self' blob:;` (workers then fall back to
      `script-src`, as under the strict profile); line 10 "except for script-src"; delete lines 26-28.
- [x] 4.2 `security-headers-scripting-dev.conf`: line 19 the same removal; line 12 comment names `'unsafe-eval'` only.
- [x] 4.3 `edge-copilot-csp.conf:14`: the same removal.
- [x] 4.4 Tests, new `scripts/check-scripting-csp.test.mjs`, registered in `test:guards`: none of the three policies has
      `worker-src` or `blob:` in `script-src`; all three keep `'unsafe-eval'`; the production and dev policies are equal
      after swapping the site origin (nothing checks this today).
- [x] 4.5 UI check: under the new header the client boots with no violation; the script then starts a `blob:` worker and
      asserts it is refused and never answers (E8).
- [x] 4.6 Docs and indexes: `deploy/nginx/includes/.annotated:28`, `scripts/.annotated`. End user: a user script that starts a
      `blob:` worker stops working; no document promises that it can.

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-14): build · typecheck · lint · all game-client tests ·
      `test:guards` · `check:local-only` · browser check · doc-impact 0 unresolved

State on exit: code, dependencies and policy are clean. The running local stack still serves the old build.

### [x] Phase 5 — Record, deploy locally, verify the whole
Goal:        the dependency work's records match the branch, and the local stack serves the result.
Depends on:  Phases 1 to 4
Workflow:    none

Work
- [x] 5.1 (amended: see A2) Dependency `tech-plan.md`: amendment A10 "the library upgrade of Phase 2 is superseded by its removal"; mark boxes
      2.3 to 2.7 `amended: see A10`; replace W1 with a line pointing here; fix its Edit map rows for the library and its
      sign-off line about W1. Its ticked boxes stay as the record of what was run.
- [x] 5.2 Dependency `test-results.md`: mark Phase 2 superseded; in "Final state" list the new files; in "PR notes" replace
      "Filed, not fixed" with this item, how it was closed, and that dictation is not available in Firefox.
- [x] 5.3 Ask the owner, then tag the running images as rollback, build `game-client` and `nginx` from
      `deploy/docker-compose.shattered-archive-experimental.yml` (`--profile copilot`) and recreate them. Prove it: the header
      served for `game-client.shatteredarchive.dev` has no `worker-src`, the help shows the new paragraph, `/privacy` shows
      the new item.
- [x] 5.4 Copy the final shots to `screenshots/showcase/`: `showcase_01_config.png`, `showcase_02_help.png`,
      `showcase_03_dictated.png`.
- [x] 5.5 (amended: see A3) Tests: `pnpm -r run build`, `pnpm typecheck`, `pnpm lint`, game-client tests with coverage, `test:guards`,
      `check:local-only`, `check:manifests`, `check:private-names`.
- [x] 5.6 Docs and indexes: `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved, "checked, no change"
      entries recorded by path.

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-14): build · typecheck · lint · all game-client tests ·
      coverage of new code · guards · local deploy proven · doc-impact 0 unresolved · both After diagrams match

State on exit: ready for the owner's testing, then one PR with the dependency work.

## Risks and rollback

- Everything in the repo is reverted by undoing the edits; the deployed local images by re-tagging the rollback images.
- Not reversible: the deleted untracked check script, and the model files removed from a browser.
- A user script that starts a `blob:` worker stops working, and nobody can list which scripts do.
- The dependency work was verified with the upgrade in place; its speech evidence no longer describes the branch.
- The browser recognizer is not exercised by any automated check against real speech.

## Plan amendments

- A1 (2026-12-14, Phase 1, minor): the showcase shots are saved under this item's slug, not the feature name
  `voice-dictation` (the implement-plan skill's form), with a third shot and `phase-01_dictated.png` for the dictated
  command. `deploy/.annotated`, not in the Edit map, gained one sentence: the notice's new item and `PRIVACY.md` change
  together.
- A2 (2026-12-14, Phase 5, minor): the dependency plan's W1 diagrams are kept under a "Superseded" line that points here,
  not replaced by it, so its record stays whole.
- A3 (2026-12-14, Phase 5, minor): game-client tests with coverage over the whole suite run out of heap at 8 GB. The
  suite ran whole without coverage, and coverage over the suites that exercise the changed files.

## Progress log

- 2026-12-14: plan written.
- 2026-12-14: implementation started; item moved to `.ai-plans/active/`.
- 2026-12-14: Phase 1 done and green (see test-results.md); one minor amendment, A1.
- 2026-12-14: Phase 2 done and green. The first form of the browser removal check could not fail and was rewritten.
- 2026-12-14: Phase 3 done and green; 55 packages gone from the lockfile, nothing added.
- 2026-12-14: Phase 4 done and green. The plan said nothing compared the policy copies; `check-local-only.test.mjs` already compares the override with the dev file, and the new guard adds the production-to-dev comparison.
- 2026-12-14: Phase 5 done; local stack rebuilt and checked. Awaiting the owner's testing.

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in `docs/game/voice-dictation.md` and match the built behaviour
- [ ] Owner check: dictation with a real microphone in Chrome or Edge puts the words in the command box
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
