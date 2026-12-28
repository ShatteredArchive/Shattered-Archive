# Tech plan: Ambient sound and effects for DSL rooms, generated locally

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ b061fee4 · Date: 2026-12-27
Standards: docs/standards/typescript.md, scss.md, csharp.md  ·  Data classification: personal (editor identity only; no player data is sent)
Edge-case catalog: continuous-audio, api-response-caching, service-permission-gates, persisted-settings-and-defaults,
shared-event-bus, connection-lifecycle, game-text-state, ansi-color-handling, world-map-identity, game-data-privacy,
shared-workspace-packages, optional-services, source-imports, local-only-features, theming-dark-mode, overlay-layout,
react-component-tests  ·  Classifiers added (user-approved): AUDIO-01, AUDIO-02, AUDIO-03

## Goal

With room sound switched on, a player in the web game client hears a looping background that fits the place, occasional scene
sounds, rain and night layers, and sounds for moving, blocked doors, fighting and spells. The sounds are made locally, approved
and replaced by map editors, and reach production through the same path as the room images.

## Out of scope

Mobile player. Short video. Music and spoken voice. Changes to beeps or text to speech settings. The Simulacrum world. Hosted or
paid generation. Generating a sound for every room text in bulk (see Phase 1: an amendment adds it if the trials choose it).

## Depends on another item

`2026-12-27_room-image-pipeline-and-viewer` builds the store, API and editor this work extends. Its code does not exist yet, so
rows that point into it name the file it plans and carry no line number.

| Phase here | Needs that item's phase |
|---|---|
| 1, 3 | none (1 reuses the ComfyUI of its Phase 1, which is done) |
| 2 | 3 (`room-images-core`) |
| 4 | 4 (image server) |
| 5 | 5 and 6 (pipeline, batch) |
| 6 | 7 (C# API and file cache) |
| 7 | none beyond 6 here |
| 8 | 9 (editor panel and image routes) |
| 9 | 10 (release and push) |

## Choices made by this plan, for the owner to overrule

- **The client picks the sounds.** It downloads one released sound list and works out the sounds from the room it already knows.
  No request says which room a player is in.
- **One mechanism for both sharing units.** The list holds sounds by kind of place and may assign others to single rooms, so the
  trials decide how much is generated, not how it is built.
- **Off by default.** Room sound starts switched off, with its own settings beside the beep settings.
- **Rain and night are unknown until the game says so.** Nothing is asked of the game.
- **Spells and doors are matched on whole lines** (equals, starts with, ends with). No patterns from the server are run as
  regular expressions.

## Workflows (before and after)

### W1 — Making and approving sounds        changed by: Phases 1, 4, 5, 8
Before  (no sound is made or served; a player's own beep files stay in the browser, `audio-asset-store.ts`)
```mermaid
flowchart TD
  A["Player picks a beep file"] --> B["Stored in the browser only"]
```
After
```mermaid
flowchart TD
  C["NEW sound catalogue with prompts"] --> P["NEW sounds command of the pipeline"]
  P --> G["NEW local audio model"]
  G --> L["NEW loop seam, loudness and encoding"]
  L --> S["NEW image server: stored as staged"]
  E["NEW map editor: listen, replace, assign"] --> S
  E --> A["NEW builder approves"]
```

### W2 — A player hears a room        changed by: Phases 3, 6, 7
Before  (`audio-runtime.ts:24`, started from `useMainContainer.ts:402`)
```mermaid
flowchart TD
  L["Game output line"] --> D["Beep rules"] --> B["Short beep"]
```
After
```mermaid
sequenceDiagram
  participant P as NEW room sound player
  participant C as NEW C# sound routes
  participant I as NEW image server
  P->>C: released sound list, If-None-Match
  C->>I: signed request on a cache miss
  I-->>C: list or not changed
  C-->>P: 200, 304 or 503
  P->>P: NEW pick sounds from room, sector, weather, events
  P->>C: sound file by hash
```

### W3 — Publishing        changed by: Phase 9
Before  (image item W4: publish marks approved images as released, a push sends them)
```mermaid
flowchart TD
  P["Publish button"] --> R["Approved images released"] --> X["Push command"]
```
After
```mermaid
flowchart TD
  P["CHANGED Publish button"] --> R["CHANGED approved images and sounds released"] --> X["CHANGED push sends both"]
```

## Standards applied

- TypeScript: kebab-case server modules, camelCase client modules, hand-written validators, body caps, strict ids, an
  `AbortSignal` on every fetch, cleanup stops timers and subscriptions, co-located tests.
- SCSS: one module per component, `color-scheme: dark`, palette variables, `var(--sa-ui-*, fallback)` in the game client.
- C#: thin controller, logic in `Server.Dsl/AgentApi`, xunit, fake HTTP handler, "Calling another service".

## Contract

Added to `services/room-images-core` (version 1, mirrored in C#, checked by shared fixtures). The image contract is not changed.

```
GET /v1/sounds            the released list (ETag)
  { contract:1, release,
    sets:   { <setId>: { category:"bed"|"shot"|"layer"|"event", files:[{hash, type, seconds}] } },
    kinds:  { <kind>: { bed?:<setId>, shots:[{set, minGapS, maxGapS}] } },
    rooms:  { <roomId>: { bed?, shots?, textHash } },
    layers: { rain?:<setId>, night?:<setId> },
    events: [ { id, trigger:"move"|"fight-start"|"fight-end"|"line", match?:{how:"equals"|"startsWith"|"endsWith", text}, set, minGapMs } ] }
GET /v1/files/{hash}      bytes, the route images already use
```

`resolveScene(list, room)` is pure: an exact room id with an entry wins, otherwise the kind of place, otherwise the `default`
kind. `kindOf(room)` is the sector when the list has it, else word rules over title and area, else `default`.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/room-image-pipeline/trials/audio/**` | new | pattern `trials/run.sh`, `common.mjs` | Listening trials | 1 |
| `docs/shattered-maps/room-sound-trials.md` | new | - | Results, chosen model and format, categories, verified game lines | 1 |
| `services/room-images-core/src/sound/**` | new | planned by image phase 3 | Types, validators, `kindOf`, `resolveScene`, catalogue, fixtures | 2 |
| `apps/game-client/src/features/audio/audio-beep.ts` | 31 | `function getAudioContext` | Export it, so one `AudioContext` is shared | 3 |
| `apps/game-client/src/features/roomSound/**` | new | - | Signals, scene player, event sounds, settings, tab lock, list client | 3, 7 |
| `apps/game-client/src/features/plugins/core-plugins/voice-dictation.plugin.ts` | 274, 294 | `rec.onend`, `rec.start()` | Announce listening and not listening | 3 |
| `apps/room-image-server/src/sound-*.ts` | new | planned by image phase 4 | Store, staged and released list, writes, checks | 4 |
| `apps/room-image-pipeline/src/sounds*.ts` | new | planned by image phases 5, 6 | `sounds` command | 5 |
| `DSL/Server/Server.Dsl/AgentApi/RoomSounds.cs` | new | pattern `RoomImages.cs` (image phase 7) | Fetch, validate, cache | 6 |
| `DSL/Server/Server.Web.Public/Controllers/WorldMapController.cs` | 18-19 | `[Route("api/world-map")]` | Beside it: `sounds`, `sounds/{hash}` | 6 |
| `apps/game-client/src/components/AudioSettingsModal.tsx` | 20, 183, 224 | `type TabId`, `'files'` | New "Room sound" tab | 7 |
| `apps/game-client/src/components/RoomSoundTab.tsx` | new | pattern `AudioFilesTab.tsx` | On/off, volume, categories | 7 |
| `apps/game-client/src/hooks/useMainContainer.ts` | 402 | `ensureAudioRuntimeAttached()` | Attach the room sound runtime beside it | 7 |
| `apps/shattered-maps-server/src/sound-routes.ts` | new | pattern `world-routes.ts:140` (`whoMay`) | Proxy reads and writes | 8 |
| `apps/shattered-maps-server/src/app.ts` | 77 | `registerWorldRoutes(app` | Register the sound routes | 8 |
| `apps/shattered-maps-server/src/permissions.ts` | 10 | `export type Action` | `sound-edit` (trusted), `sound-approve` (builder) | 8 |
| `apps/shattered-maps-client/src/neutral/NeutralApp.tsx` | 253 | `<RoomPanel` | Add the sound panel | 8 |
| `apps/shattered-maps-client/src/neutral/components/RoomSoundPanel.tsx` | new | - | Listen, replace, assign, approve | 8 |
| `deploy/nginx/edge-subdomains.conf` | image phase 9 location | `location` for image upload size | Same limit block for sound uploads | 8 |
| `apps/shattered-maps-server/src/world-routes.ts` | 276 | `/api/worlds/:world/publish` | The `publish-images` route of image phase 10 releases sounds too | 9 |
| `apps/room-image-pipeline/src/push*.ts` | new | planned by image phase 10 | Push sound files, then the list | 9 |
| `docs/shattered-maps/room-sound.md` | new | - | Pipeline, server, API and editor how-to | 2-9 |
| `docs/game/room-sound.md` | new | - | Player help and client wiring | 3, 7 |
| `docs/game-client.md`, `docs/game/stored-files.md`, `docs/shattered-maps/{app,map-editor-server,finding-and-browsing}.md` | - | - | Update where they describe changed behaviour, else record as checked | 7, 8, 10 |
| `apps/game-client/src/{components,hooks,features}` , `apps/shattered-maps-client/src/neutral`, `apps/shattered-maps-server/src` indexes | - | `.ai-context` / `.annotated` | Entries for constraints the code cannot say | 3, 7, 8 |

Checked, no change expected (they name `permissions.ts` or `useMainContainer.ts` for something else): `CONTRIBUTING.md`,
`docs/github/dependabot-alerts-token.md`, `docs/scrum-poker.md`, `docs/game/user-account.md`, the edge-case files,
`docs/superpowers/plans/2026-09-14-custom-hud-layout.md`. Re-run the check in each phase and record them in `test-results.md`.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | AUDIO-01 | Disconnect, quit to menu, switched off, unmount | All sources and timers stop, weather and night forgotten | 3, 7 |
| E2 | AUDIO-02 | Two tabs | One plays (`navigator.locks`, the focused tab takes it); no lock support: the visible tab | 3 |
| E3 | AUDIO-03 | Text to speech or dictation | Level drops while speaking, silent while listening | 3 |
| E4 | APICACHE-01 | C# caches the list | Origin and `If-None-Match` honoured on repeats | 6 |
| E5 | APICACHE-03 | A sound is replaced | New hash, new URL; old files stay one release longer | 4, 6 |
| E6 | GATE-01, 03 | Editor writes | Server decides by role; same-origin check | 8 |
| E7 | GATE-02 | Two editors | Each set and room entry carries a revision; stale is 409 | 4, 8 |
| E8 | GATE-04 | Hash, set id, room id, kind from a URL or body | Strict pattern before any path | 4 |
| E9 | SETTINGS-01, 03, 04, 07 | Room sound settings | Only what the player changed is stored; all writes go through one normalizer that keeps unknown fields | 3 |
| E10 | EVENTBUS-01, 02 | New listeners on shared events | Own keys; the player adds no second feeder to the movement tracker | 3 |
| E11 | CONNLIFE-02, 04 | Flags from the last connection; main menu | Cleared on close; nothing plays until the session gate says in game | 3 |
| E12 | GAMETEXT-01 | Rain or night inferred from change lines | Unknown until a line is seen; unknown plays no layer | 3 |
| E13 | ANSI-02 | Lines carry colour codes and BEL | Strip a copy for matching; the line shown is untouched | 3 |
| E14 | MAPID-02 | Position not exact | Kind of place only, never a room's own sound | 3 |
| E15 | MAPID-23 | Merged room, changed text | Publish moves entries to the surviving room; a changed text hash marks them stale | 4, 9 |
| E16 | PRIVNAME-01 | Game lines checked against logs, then committed | Only the game's own fixed sentences, counts and placeholders are committed | 1 |
| E17 | WSPKG-01 | Game client and server import the sound module | Builds for Vite and Node; Dockerfiles build it first | 2, 7 |
| E18 | OPTSVC-01 | No image server configured | C# answers 404, the tab says sound is not available, nothing else changes | 6, 7 |
| E19 | SRCIMP-01 | Upload and push | Type by magic bytes, size, length and count caps, hash checked, list written last | 4, 9 |
| E20 | LOCAL-02, 05 | Staged sounds visible in dev only | The image item's `SERVE_STAGED` rule and guard cover sounds | 4 |
| E21 | TH-01, 02, 03 | New tab and panel | Sliders, checkboxes and lists themed in every state | 7, 8 |
| E22 | OVERLAY-01 | Tab and panel in small windows | Every control reachable by scrolling | 7, 8 |
| E23 | RTEST-01, 02 | Component tests | Assert roles and text; stubs reachable | 7, 8 |
| E24 | - | A player's quoted text equals a matched sentence | Whole-line match only; a chat line never triggers | 3 |
| E25 | - | Speedwalk or spell spam | Per-event minimum gap; the loop changes only after the room has settled 750 ms | 3 |
| E26 | - | Browser blocks audio until a gesture | One-off sounds are dropped, never queued; the loop starts at the first click or key | 3 |
| E27 | - | Fetch or decode fails | Silent, one fixed `console.warn`, retried later; beeps unaffected | 3 |
| E28 | - | Decoded audio grows without limit | Least recently used buffers are dropped above a byte cap | 3 |
| E29 | - | Moving between rooms of the same kind | The loop carries on without restarting | 3 |

Classifiers not applicable: APICACHE-02 (no cached fragments). SETTINGS-02, 05, 06, 08-11 (no default comparison, migration,
seeded list, reorderable or layered editor, or per-document draft). CONNLIFE-01, 03 (no socket owned, no per-connection store).
GAMETEXT-02 (no listing parsed). ANSI-01 (no colour conversion). MAPID-17 (nothing is asked about a player's room). MAPID others
(no mapping logic). PRIVNAME-02 (no fixtures moved in). OPTSVC-02 (no build variable). LOCAL-01, 04, 06 (no build flag, no
second local feature, no names in paths). LOCAL-03 (no new workspace project). TH-04 to TH-12 (no theme or token work).
OVERLAY-02 to 04 (nothing portaled, self-opening or taking text).

## Verification toolbox

- TS: `pnpm --filter <pkg> build`, `typecheck` (game-client has none: `pnpm -w exec tsc -p apps/game-client/tsconfig.json --noEmit`),
  `test` (`--runInBand`), coverage with `test -- --coverage`; `pnpm lint`.
- C#: `dotnet build -c Release Server/Server.Web.Public`, `dotnet test Server/Server.Dsl.Tests`; live: `Server/deploy-local.ps1`.
- Docs: `node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-27_room-ambient-sound`.
- UI: Playwright through `C:/Projects/Shattered-AI/tools/browser-test` against the running stack. Playwright cannot hear:
  UI checks read the player's state, and the owner listens at each listening step.

## Phases

### [ ] Phase 1 — Listening trials, categories and game lines
Goal:        the model, file format, looping method, sharing unit and list of sounds are chosen by ear and written down
Depends on:  nothing
Workflow:    W1

Work
- [x] 1.1 Read at source the licences and requirements of Stable Audio 3 Small SFX, MOSS-SoundEffect 2.0 and at least one other
      candidate; check which run in ComfyUI 0.50.0; give the owner the download list, sizes and licences before downloading
- [x] 1.2 `trials/audio/` scripts: the same set of beds (city, forest, inside, underground, ocean), one-off sounds, rain, night,
      footstep, door, fight and spell sounds from each model, fixed seeds (owner's go: uses the GPU)
- [ ] 1.3 Looping: seam crossfade on the raw output, listened to on repeat; loudness levelling deferred: seam and levelling are built, the listening is the owner's (1.S)
- [ ] 1.4 Format: Opus and at least one fallback, decoded with `decodeAudioData` in the browsers Playwright ships; sizes recorded deferred: Chromium decodes both; Firefox and WebKit are not installed, owner to decide
- [ ] 1.5 Sharing unit: kind-of-place beds against beds made from three room texts of the same sector deferred: the sounds are made, the judgement is the owner's (1.S)
- [x] 1.6 Game lines: count in the DSL game logs the exact sentences for weather, night and day, doors and common spells.
      Already counted: "The day has begun.", "The night has begun.", "The sun rises in the east.", "The sun slowly disappears in
      the west.", "It starts to rain.", "The rain stopped.", "Lightning flashes in the sky.", "The sky is getting cloudy.",
      "The clouds disappear." (E16)
- [x] 1.7 Tests: None - trial scripts, not product code
- [ ] 1.8 Docs: `room-sound-trials.md`: each method, its result, how to run it again, the catalogue of sounds and events

Sign-off
- [ ] 1.S The owner has picked model, format, looping, sharing unit and the sound catalogue; picks recorded; a per-room bulk
      choice is added as an amendment

State on exit: decisions made; no product code

### [ ] Phase 2 — The sound contract and how a room picks its sounds
Goal:        tested code says what a sound list is and which sounds a room gets
Depends on:  Phase 1; image item Phase 3
Workflow:    none

Work
- [ ] 2.1 `room-images-core/src/sound/`: types and hand-written validators for the contract above; JSON fixtures C# will read
- [ ] 2.2 `kind-of-place.ts`, `resolve-scene.ts`, and the catalogue (ids, category, prompt, loop, seconds, game sentences)
- [ ] 2.3 Tests: every validator refusal; sector, word rules and default; room entry against kind; unknown set id; empty list
      (E14 inputs, E17)
- [ ] 2.4 Docs and indexes: package `.ai-context`; contract section of `room-sound.md`

Sign-off
- [ ] 2.S Exit gate recorded: build · typecheck · lint · tests · coverage · doc-impact

State on exit: library only

### [ ] Phase 3 — The player in the game client, against fixtures
Goal:        given a sound list, the client plays, layers, ducks and stops correctly, without any server
Depends on:  Phase 2
Workflow:    W2

Work
- [ ] 3.1 `audio-beep.ts:31`: export `getAudioContext`; share `unlockAudio`
- [ ] 3.2 `features/roomSound/signals.ts`: room from `game:room-data` and the position service, fight from `game:char-data`
      (`is_fighting`), steps and blocked doors from the movement events, lines from `shatteredarchive:raw-data`, rain and night state,
      reset on close and by the session gate (`sessionGate.ts:26`)
- [ ] 3.3 `scenePlayer.ts`: looping bed with crossfade, one-off scheduler, layers (rain only outdoors), events with minimum gaps,
      buffer cache with a byte cap; audio context, clock, random and fetch injected
- [ ] 3.4 `ducking.ts` (speech synthesis polled; dictation event) and `tabLock.ts`; `voice-dictation.plugin.ts:274,294` announce
      `shatteredarchive:dictation-listening`
- [ ] 3.5 `settingsStore.ts`, key `shatteredarchive.roomsound.settings.v1`: enabled (false), volume, four category switches
- [ ] 3.6 Tests with a fake audio context and clock: E1-E3, E9-E14, E24-E29, each category switch, the dictation event from
      start, end and error
- [ ] 3.7 Docs and indexes: `docs/game/room-sound.md` (wiring), folder `.ai-context`

Sign-off
- [ ] 3.S Exit gate recorded

State on exit: tested modules, not attached to the app; a player sees and hears nothing new

### [ ] Phase 4 — The server stores sounds
Goal:        sounds and their assignments can be stored, approved and released on the image server
Depends on:  Phase 2; image item Phase 4
Workflow:    W1

Work
- [ ] 4.1 `sound-store.ts`: sets, kind, room, layer and event entries with revisions; staged and released list; atomic writes
- [ ] 4.2 `GET /v1/sounds` with ETag (staged included only when `SERVE_STAGED`), files through `/v1/files/{hash}`
- [ ] 4.3 Writes: add, assign, approve, reject, delete staged, release; same signed-service rules as images
- [ ] 4.4 Upload checks: magic bytes of the chosen format, size, length and count caps, hash
- [ ] 4.5 Tests: each route with good and bad auth, hostile ids, wrong bytes, oversize, stale revision, release keeps previous
      files, merged room, staged hidden in production mode (E5, E7, E8, E15, E19, E20)
- [ ] 4.6 API check: add, approve, release, read the list, repeat with `If-None-Match` gives 304
- [ ] 4.7 Docs and indexes

Sign-off
- [ ] 4.S Exit gate recorded

State on exit: the server can hold sounds; it is empty

### [ ] Phase 5 — Generating the catalogue
Goal:        one command puts every catalogue sound into the server as staged
Depends on:  Phase 4; image item Phases 5 and 6
Workflow:    W1

Work
- [ ] 5.1 `sounds` command: per catalogue entry, generate, seam and level, encode, upload as staged with seed, model, prompt
- [ ] 5.2 Uses the batch journal, backoff and GPU check of the image batch; `--only`, `--room`, `--dry-run`; editor regenerate
      requests first
- [ ] 5.3 Tests with a fake generator and server: resume, failure does not stop the run, approved sounds not replaced, nothing
      stored on error
- [ ] 5.4 Live run of the catalogue (owner's go); the owner listens
- [ ] 5.5 Docs and indexes

Sign-off
- [ ] 5.S Exit gate recorded

State on exit: staged sounds exist locally

### [ ] Phase 6 — The C# sound routes
Goal:        the site serves the released sound list and its files
Depends on:  Phase 4; image item Phase 7
Workflow:    W2

Work
- [ ] 6.1 `RoomSounds.cs`: signed request, 3 s timeout, `CancellationToken`, injected handler, validated against the fixtures,
      files through the image file cache (its size cap, purge and admin page cover sounds)
- [ ] 6.2 `GET api/world-map/sounds` (ETag, `max-age=300`, `Vary: Origin`, 304) and `GET api/world-map/sounds/{hash}`
      (immutable, audio type); 404 when unconfigured, 503 when unreachable and uncached
- [ ] 6.3 `RoomSoundsTests.cs`: hit, miss, 304, two origins, upstream down with and without a copy, bad body, bad hash,
      unconfigured (E4, E5, E18)
- [ ] 6.4 API check after `deploy-local.ps1`: both routes, two origins, repeats, server stopped
- [ ] 6.5 Docs and DSL indexes

Sign-off
- [ ] 6.S Exit gate recorded (dotnet build and test, live check)

State on exit: the local site serves sounds; no client asks

### [ ] Phase 7 — Players can switch it on
Goal:        a player turns room sound on in Audio settings and hears the room they are in
Depends on:  Phases 3, 6
Workflow:    W2

Work
- [ ] 7.1 `features/roomSound/api.ts` (pattern `features/worldmap/api.ts`): the list and files, abortable
- [ ] 7.2 `runtime.ts` joins signals, list and player; `useMainContainer.ts:402` attaches it and detaches on cleanup; while off it
      fetches nothing
- [ ] 7.3 `RoomSoundTab.tsx` and `AudioSettingsModal.tsx:20,183,224`: on/off, volume, categories, "not available" state
- [ ] 7.4 Tests: tab states and saved values, off means no request, attach and detach, unavailable list (E1, E18, E21-E23)
- [ ] 7.5 UI check: the tab at the smallest window size; a scripted session changes rooms and the player state is read;
      `phase-07_room-sound-tab.png`
- [ ] 7.6 Listening check by the owner: move, fight, blocked door, two tabs, speech on
- [ ] 7.7 Docs and indexes: player section of `docs/game/room-sound.md`, `game-client.md`

Sign-off
- [ ] 7.S Exit gate recorded

State on exit: works locally with staged sounds; editors cannot manage them yet

### [ ] Phase 8 — Map editors manage sounds
Goal:        an editor listens to, replaces and assigns sounds, and a builder approves them
Depends on:  Phase 5; image item Phase 9
Workflow:    W1

Work
- [ ] 8.1 `sound-routes.ts`, `app.ts:77`, `permissions.ts:10`: read including staged, upload, assign, approve, reject, delete
      staged, regenerate request; audit line per write; edge upload limit
- [ ] 8.2 `RoomSoundPanel.tsx` under `RoomPanel` (`NeutralApp.tsx:253`): what this room plays and why (room or kind), play
      buttons, upload, assign to this room or to the kind, approve
- [ ] 8.3 Tests: authorisation table, stale revision, hostile input, controls by capability, off state (E6, E7, E21-E23)
- [ ] 8.4 API check: upload and approve as builder, anonymous refused
- [ ] 8.5 UI check: panel with sounds, without, as a viewer only; `phase-08_editor-sounds.png`
- [ ] 8.6 Docs: `map-editor-server.md`, `app.md`, `room-sound.md`, indexes

Sign-off
- [ ] 8.S Exit gate recorded

State on exit: the whole local workflow works

### [ ] Phase 9 — Publishing
Goal:        approved sounds are released by Publish and pushed to production with the images
Depends on:  Phase 8; image item Phase 10
Workflow:    W3

Work
- [ ] 9.1 The publish route releases sounds and moves merged rooms' entries; the dialog shows sound counts
- [ ] 9.2 `push` sends missing sound files by hash, then the list
- [ ] 9.3 Tests: nothing new, partial push resumes, altered file refused, merged room (E15, E19)
- [ ] 9.4 Check: push to a second local instance started like production; staged sounds absent there
- [ ] 9.5 Docs: owner runbook lines and `room-sound.md`

Sign-off
- [ ] 9.S Exit gate recorded; production steps are the owner's and are listed, not run

State on exit: ready for the owner to push

### [ ] Phase 10 — Full checks and showcase
Goal:        everything is green together and shown
Depends on:  Phase 9
Workflow:    none

Work
- [ ] 10.1 Build, typecheck, lint, tests with coverage for every touched package and `Server.Dsl.Tests`
- [ ] 10.2 `showcase_01_settings.png`, `showcase_02_editor.png`, `showcase_03_publish.png`
- [ ] 10.3 After diagrams into `room-sound.md`; player help wording shown to the owner before it goes on a public page
- [ ] 10.4 Doc-impact check at 0 unresolved

Sign-off
- [ ] 10.S Exit gate recorded

State on exit: feature complete

## Risks and rollback

- **No candidate may sound good enough, loop cleanly or be licensed for this.** Phase 1 stops before product code.
- **Image item order.** Only Phases 1 to 3 can go ahead before that item's later phases.
- **Weather is rarely announced** (a handful of rain lines against about a thousand each of the day and night lines), so the rain
  layer will seldom be heard and is unknown after connecting.
- **One GPU** shared with the image batch and local models.
- **Rollback:** a player switches it off; publishing an empty list silences it for everyone; the routes answer 404 without the
  image server.

## Plan amendments

- **A1 (2026-12-27, Phase 1, approved by user):** both Stable Audio 3 small SFX and MOSS-SoundEffect 2.0 are tried. MOSS does
  not run in ComfyUI, so `Shattered-AI/moss-sound/Dockerfile` (new, outside the Edit map) builds a trial image from a pinned
  commit, run for one job with no network. Trial outputs are in `trials/output/audio/`; trials draw only while the GPU is idle.
  MiDashengLM-Gen is left out (16 kHz).

## Progress log

- 2026-12-27: implementation started (moved to active).
- 2026-12-27: plan written. Owner chose all four categories (ambience, one-off sounds, weather and time, movement and game
  events) and approved AUDIO-01 to AUDIO-03.

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagrams are in the developer doc(s) (docs/shattered-maps, docs/game) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
