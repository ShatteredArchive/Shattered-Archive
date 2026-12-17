# Scope: remove the advanced speech engine from Voice Dictation

Item: item.md · Type: bug · Scoped against: feature/Autopilot-and-more @ 31d5545d, plus the uncommitted changes of
`2026-12-13_remediate-dependabot-findings` · Date: 2026-12-14
Data classification of this work: personal (rules: docs/standards/data-classification.md, DRAFT)

## What the work is

The item reports that the "Advanced (downloaded)" engine cannot download under the game client's Content-Security-Policy.
The owner decided on 2026-12-14 to close it by **removing the advanced engine** instead of opening the policy. Voice
Dictation stays, with the built-in browser recognizer as its only engine.

## Why remove it (measured 2026-12-14)

The plugin's default model (`wav2vec2-base-960h`, quantized), run over commands in two synthetic Windows voices with faint
noise (40 dB), through the plugin's own vocabulary correction and punctuation stripping:

| Said | Clips | Exact | Exact with every command word in the vocabulary |
|---|---|---|---|
| One-word commands | 32 | 14 | 17 |
| Multi-word commands | 32 | 6 | 12 |
| Chat lines | 10 | 3 | 4 |
| Ordinary English (control) | 10 | 6 | 4 |

- At 20 dB noise, exact commands were 8 of 64. The best case tried (full-precision model of 378 MB, silence trimmed, full
  vocabulary) was 42 of 64.
- Keeping it would also need `connect-src` to allow three third-party hosts **and** `script-src` to allow `blob:` (tested:
  with the hosts alone the `blob:` loader is still refused; with both it downloads and transcribes).
- The "Large" model option names a repository that answers HTTP 401.
- Not measured: people's real voices saying commands, the browser engine, transcription speed, any browser but headless
  Chromium.

Both the engine and the policy arrived in the same commit (`b825d70e`), and that policy's `connect-src` never named the
model host, so no host sending it has been able to download the engine.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Voice Dictation plugin | engine and model settings, download and update actions, recorder, advanced recognition path, descriptions | remove / change | `apps/game-client/src/features/plugins/core-plugins/voice-dictation.plugin.ts:26-31, 74-77, 137-186, 195-284, 317-366, 420-466` |
| Engine wrapper | the only user of the speech library | remove | `apps/game-client/src/features/plugins/shared/advancedSttEngine.ts` |
| Dictation settings store | `engine` and `advancedModel` fields | change | `shared/voiceDictationSettings.ts:10-26` |
| Dependency | `@huggingface/transformers` and what only it brings | remove | `apps/game-client/package.json:15`; `pnpm-lock.yaml`; build-script entries `pnpm-workspace.yaml:22-27` |
| In-app help | describes both engines and the two actions | change | `apps/game-client/src/components/ScriptingHelpModal.tsx:2267-2310` |
| Developer and user docs | engine choice, hosts, policy note, diagram | change | `docs/scripting/plugins.md:735-789`; `docs/dictation.md` |
| Folder indexes | entries naming the engine | change | `features/plugins/shared/.annotated`, `core-plugins/.annotated`, `docs/.annotated` |
| Content-Security-Policy | comment names the engine; `worker-src blob:` was added for it | change: drop `blob:` from `worker-src` (decision 3) | `deploy/nginx/includes/security-headers-scripting.conf:26-28, 36`; `security-headers-scripting-dev.conf:13, 19`; `deploy/nginx/edge-copilot-csp.conf:14`; guard `scripts/check-local-only.test.mjs:262-281` |
| `Shattered-AI` browser check | checks only this engine | remove | `tools/browser-test/speech-engine-upgrade-check.mjs` (untracked) and its README entry |
| Cleanup of stored files | new one-time removal of the download record (`shatteredArchive.plugins.speechToText.advancedEngine`) and the browser cache `transformers-cache` | new | `advancedSttEngine.ts:25`; the library's default cache name, `transformers.web.js:146` |
| Dependency work item | its speech phase, results, sign-off and PR text describe the upgrade | change | `.ai-plans/active/2026-12-13_remediate-dependabot-findings/` |
| Comments | mention the engine or the plugin's two engines | change | `shared/voiceDictationVocabulary.ts:5` |

Looked at, no change needed: the mobile app (its port already dropped the engine choice and uses the OS recognizers,
`dsl-client/features/scripts/plugins/voice-dictation.plugin.ts:11-18`), the site service (stores plugin settings as an
opaque list, `DSL/Server/Server.Web.Public/Controllers/UserContentController.cs:87-100`), the plugin registry entry
(`registry.ts:120`), and the front proxy (`DSL/nginx/shattered_archive.site` adds no policy for the game client).

## Stakeholders

- **Players using dictation.** Anyone whose saved choice is "Advanced" moves to the browser engine without a message (decision 1). Firefox has no
  built-in recognizer, so dictation is unavailable there; clicking the mic already prints "Voice dictation is not supported
  in this browser." in the terminal (`voice-dictation.plugin.ts:374-377`, `pluginHost.ts:177-181`).
- **Mobile users:** web settings reach them through cloud sync; the extra keys are ignored.
- **Self-hosters and dev-server users:** the only places the engine could download, so the only places with stored model
  files, which are deleted on their next start (decision 2).
- **Owner:** the policy change, the dependency PR that now carries this, and any new wording users see.
- **Authors of user scripts:** a script that starts a worker from a `blob:` URL stops working (decision 3).
- **The `2026-12-13_remediate-dependabot-findings` work:** its Phase 2 upgrades the library this work removes, and the removal goes into its PR (decision 4).
- **Docs audience:** players (in-app help), developers (`docs/scripting/plugins.md`, `docs/dictation.md`).

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Microphone audio | Personal | Read; sent by the browser's recognizer | The in-page path goes away. **For someone who chose "Advanced", audio goes from staying in the page to the browser vendor's recognition service, with no message (owner's decision 1)** |
| Transcribed text | Personal | Read; written to the input box; not sent until the player presses Enter | none |
| Visitor IP to model and runtime hosts | Personal | Sent by the engine's download | no longer sent |
| Saved plugin settings (`engine`, `advancedModel`), local and cloud-synced | Internal | Store | kept but unused (`pluginConfigOverrides.ts:36-43`) |
| Custom vocabulary | Personal (may hold character names) | Store | none |
| Download record and model cache in the browser | Internal | Store | deleted on the next start (decision 2) |

## Inputs for sizing

Not sized: that is for a human.

- Repos with changes: 2 (`ShatteredArchive`, `Shattered-AI`). Mobile and `DSL`: 0.
- Files naming the engine or dictation in code, docs, indexes or deploy files: 12 (`git grep -niE` for `wav2vec`,
  `advanced (speech|engine|model|STT)`, `advancedStt`, `speech-to-text`, `Voice Dictation`), plus `package.json`, the
  lockfile and `pnpm-workspace.yaml`.
- Plugin surface removed: 2 settings fields, 2 actions, 1 source file, 1 recorder class, 1 recognition path.
- Lockfile: 55 of 1107 reachable packages are needed only by the library (walk of `pnpm-lock.yaml`), including
  `onnxruntime-*`, `sharp` and `protobufjs`.
- Build output that goes: a 26.9 MB WebAssembly asset and a 544 kB script chunk.
- Policy files carrying `worker-src blob:`: 3.
- New endpoints, schemas, migrations: 0.
- Existing web tests of the plugin or the engine: 0. The mobile port has its own test, unaffected.

## Dependencies and order

- `apps/game-client/package.json`, `pnpm-lock.yaml`, `docs/scripting/plugins.md` and the `Shattered-AI` check are changed
  by the dependency work and not committed. `release/dev` still has the library at 3.8.1.
- The removal is folded into the dependency PR (decision 4). That item is waiting for sign-off; its plan, test results and PR
  text for the speech library need redoing, and its sign-off now waits for this.
- Nothing outside these repos blocks the work.

## Risks and unknowns

- **Audio destination changes without the player being told** (Data touched, row 1; accepted by the owner). That the browser recognizer sends audio to
  a vendor service is how Chrome is documented to work; it was not tested here.
- `docs/dictation.md` says there is no server audio upload and describes a `useVoiceDictation.ts` hook that is not in this
  repo. It is out of date before this work.
- Removing `worker-src blob:` (decided) will stop any user script that starts a worker from a `blob:` URL. No such use was found in
  the client's own code; users' scripts cannot be inspected.
- How many players have "Advanced" saved is not known.
- The deployed site was not opened.
- Tests that walk every core plugin's settings schema were not looked for; no test names `voice-dictation`.
- The measurements come from synthetic voices.

## Out of scope

- The browser engine's accuracy or behaviour, and push-to-talk.
- Trying another in-page model.
- The mobile app.
- The vocabulary correction changing ordinary words (control row: 6 exact without it, 4 with it, for example "read" became
  "bread"). It also affects the browser engine and is worth its own item.

## Decisions for the human

Answered by the owner on 2026-12-14.

1. **A saved "Advanced" choice:** switch to the browser engine silently. (Not chosen: tell the player once; keep the mic
   off until accepted.)
2. **Model files left in the browser:** delete the download record and the library's cache on next start. (Not chosen:
   leave them.)
3. **`worker-src blob:`:** remove it with the engine. (Not chosen: keep it and correct the comment.)
4. **Order with the dependency work:** fold the removal into that PR; the upgrade is never merged. (Not chosen: land that
   PR first.)
