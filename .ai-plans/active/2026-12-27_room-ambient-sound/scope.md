# Scope: Ambient sound and effects for DSL rooms, generated locally

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ b061fee4 (working tree has uncommitted changes) · Date: 2026-12-27
Data classification of this work: personal, for the current room of a player (rules: docs/standards/data-classification.md, DRAFT)

## What the work is

Generate ambient sound and sound effects for DSL rooms with local tools, and play them alongside the room views in the web game
client, later in the mobile viewer. Short video is a separate item. Which model, how sounds are shared between rooms, and how a
player controls playback are not decided.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Sound generation tool | Turns room or place text into sound files | new | none exists; no audio model files found under `Shattered-AI/assets/comfyui/models` |
| `Shattered-AI` ComfyUI image | Possible runtime for generation | possible change | `Shattered-AI/comfyui/Dockerfile` (ComfyUI 0.50.0, `torchaudio` installed; no route out, so models are placed from the host) |
| `room-images-core` contract | Carries image kinds only today on paper; would need audio files and their fields | change (not yet built) | image `tech-plan.md`, "How the pieces fit": files have `hash, type, width, height` |
| `room-image-server` | Stores, approves and releases files; checks uploads | change (not yet built) | image `tech-plan.md` Phase 4 (accepts images; magic-byte and size checks) |
| `room-image-pipeline` | Batch, queue, resume, waiting for a busy GPU | possible reuse | `apps/room-image-pipeline/` holds only `trials/` |
| `DSL` C# site | The only route a player's client uses; API and cache for files | change (not yet built) | image `tech-plan.md` Phase 7 |
| `apps/game-client` audio | Plays sound, stores the player's settings | change | `src/features/audio/audio-beep.ts`, `audio-settings-store.ts`, `audio-runtime.ts`; no looping in `audio-beep.ts` |
| `apps/game-client` settings window | On/off and volume | change | `src/components/AudioSettingsModal.tsx`, opened from `MainMenuBar.tsx:436` |
| `apps/game-client` current room | Decides what plays | change | `src/features/worldmap/useWorldMap.ts:319`; live room data includes `sector` (`src/features/movement/movementTracker.ts:27`) |
| Text to speech and dictation plugins | Share the speakers and microphone with ambient sound | possible change | `src/features/plugins/core-plugins/text-to-speech.plugin.ts`; `docs/game/voice-dictation.md` |
| Map editor | Hear, replace and approve a room's or place's sound | change (not yet built) | image `tech-plan.md` Phase 9 |
| `shatteredarchive-mobile` | Later | none now | uses `expo-audio` for the iOS keepalive (`docs/features/background-connection.md:97`), which ambient sound would share |
| `deploy/` | Audio hosting; content security policy if files are played from another origin or a `blob:` media element | possible config | `deploy/nginx/includes/security-headers-scripting.conf` |

## Stakeholders

- **Owner:** chooses models and accepts their licences, approves sounds, runs GPU work and production publishing.
- **Players:** hear it; need to turn it off and down. Beeps must stay audible over it. Screen-reader and text-to-speech users are
  affected by anything that plays continuously.
- **Map editors:** hear, replace and approve sounds.
- **Other users of the GPU:** the room image batch, Shattered Story and the local language models.
- **Ops/deploy:** storage and bandwidth for audio files.
- **Other repos:** `Shattered-AI`, `DSL`; `shatteredarchive-mobile` later.
- **Documentation:** developer doc (none exists for room sound); player help for the controls. `docs/game/stored-files.md` covers
  the files a player stores, not served ones.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Room titles, descriptions, sectors (published map) | Public | Read; given to the local model | None; stays on the machine |
| Prompts, generation settings, batch state | Internal | Write, store, log | New |
| Generated sound files | Public once published | Write, store, send | New published asset |
| Player's sound settings (on/off, volume) | Internal | Write, store in the browser | New fields beside the existing audio settings key |
| Current room of a player | Personal | Read on the client; sent only if sound is asked for per room | Per-room lookup is the same kind of request as the image lookup and must not be logged with identity. Sounds chosen on the client by sector need no per-room request |
| Editor identity on approve or replace | Personal | Read; audit log | New writes into an existing kind of log; no wider readers intended |

## Inputs for sizing

Not sized: that is for a human.

Counted from `DSL/Server/Server.Web.Public/wwwroot/data/world-map` (391 `.json.gz` files, merged-away rooms excluded), with a
Node script over `continents[].areas[].subzones[].rooms`:

| Fact | Count |
|---|---|
| Rooms | 24,358 |
| Rooms with a sector | 8,055 |
| Rooms without a sector | 16,303 |
| Distinct sector values | 15 |

Sectors, by rooms: inside 2,200; forest 1,688; ocean 1,192; city 696; field 517; desert 294; mountain 253; underground 203;
underwater 177; tundra 170; ice 151; air 142; hills 133; swim 127; noswim 112.

- Repos: 3 (`ShatteredArchive`, `Shattered-AI`, `DSL`); a 4th when mobile follows.
- Candidate models named: 2; downloaded: 0; licences read at source: 0.
- Existing audio code: 5 test files in `features/audio` plus 2 component test files. They cover beeps and stored files, not
  looping or ambient playback.
- New things: a generation tool, a sound store or a new kind in the image store, a serving route, a player, player controls.
- Image-item phases this would build on that are not done: 2 to 11 (1 of 11 done).

## Dependencies and order

1. Licences read and a model chosen; model files placed from the host after the owner approves the list and sizes.
2. Trials, to hear quality, looping and file sizes, and whether ComfyUI runs the chosen model.
3. The sharing unit (Decisions), before a file key or a contract field is designed.
4. Sound goes through the image service: `2026-12-27_room-image-pipeline-and-viewer` Phase 3 (contract) is not started, so
   audio can be allowed for in it before it is written. Phases 4, 7 and 9 supply the store, the API and the editor panel.

## Risks and unknowns

- **Models:** neither licence, memory need, output length nor quality has been checked; nor whether ComfyUI 0.50.0 runs either.
- **Other tools:** the owner's own list of candidates did not arrive (item.md).
- **Seamless looping** is not proven for either model and may need a separate processing step.
- **Sound matching the room:** two thirds of rooms have no sector, so a by-kind-of-place scheme needs another way to classify
  them (area, title and description), which does not exist.
- **Browser autoplay:** sound cannot start before a click or key press (`audio-beep.ts`, `audio-runtime.ts`).
- **Content security policy:** no `media-src` is set, so `default-src 'self'` applies to media elements. Playing through Web
  Audio from a fetched file is a different path; neither was tried with a served sound.
- **Several game windows or connections** could each play their own ambience at once; not checked how the client would pick one.
- **Dictation** may pick up ambient sound through the microphone.
- **File sizes and bandwidth**, including on mobile data, are unknown.
- **Mobile background audio:** how ambient sound interacts with the silent keepalive session was not checked.
- **Weather and time of day:** whether the game gives the client either one, to vary the sound, was not determined.

## Out of scope

- Short video (`2026-12-27_room-short-video`).
- Music and spoken voice.
- Changing the existing beeps, text to speech or room text.
- The Simulacrum world.
- Hosted or paid generation.
- The mobile player, until the web client has it.

## Decisions for the human

Answered by the owner on 2026-12-27.

| Question | Decision |
|---|---|
| What sound is shared by | Decide after trials. A listening trial comes before the file key or a contract field is designed. |
| What "effects" means | "Categorize and decide": list the categories of sound (ambience loops, one-off sounds in a scene, sounds tied to game events, others found), then the owner picks which are in. |
| Where the files live | Through the image service and the C# API. This item depends on the image item's contract, store and API. |
| Who manages sounds | Map editors too, in the map editor. |

Following from these: the map editor, the image service (upload checks, approval, publish), the C# API and audit of editor
identity are affected, not only possibly. Still open: the sharing unit and the effect categories.
