# Scope: Short video clips for DSL rooms, generated locally

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ b061fee4 (working tree has uncommitted changes) · Date: 2026-12-27
Data classification of this work: personal, for the viewed room and editor identity (rules: docs/standards/data-classification.md, DRAFT)

## What the work is

Make short video clips for DSL rooms with tools that run locally, and let players see them in the web game client, and later in
the mobile viewer. Which rooms, which model, clip length, size, storage and delivery are not decided. Sound is a separate item
(`2026-12-27_room-ambient-sound`).

## Affected areas

Most of what this work would plug into is planned in `2026-12-27_room-image-pipeline-and-viewer` (Phase 1 of 11 done) and does
not exist yet. "Plan" below is that item's `tech-plan.md`.

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `Shattered-AI` ComfyUI service | Generates the clips; new model files, possibly a newer build | change / config | `Shattered-AI/docker-compose.yml:74-137`, `Shattered-AI/comfyui/Dockerfile` |
| `services/room-images-core` | Contract: today's planned kinds are still, pano and views; video is a new kind with duration and a video type | change (not built) | plan "How the pieces fit", A7, Phase 3 |
| `apps/room-image-server` | Store, type check by content, approve, release, serve video files | change (not built) | plan Phase 4, E14, E22 |
| `apps/room-image-pipeline` | Animate a still or generate from text; batch, resume, wait for a free GPU | change (only trial scripts exist) | `apps/room-image-pipeline/trials/`, plan Phases 5-6, A7 |
| `DSL` C# image API and cache | The only route to players; video adds larger files, possibly partial (range) requests, and cache cap pressure | change (not built) | plan Phase 7 (7.1, 7.2, 7.8) |
| `services/room-view` | Playback: loading, loop, pause, fallback to the still | change (not built) | plan Phase 8 |
| `apps/game-client` | Shows the clip in the room viewer | change (viewer not built) | plan 8.2-8.4 |
| `deploy/nginx` content security policy | No `media-src` is set, so it falls back to `default-src 'self'`: a `blob:` video, the way the plan loads pictures, would be refused | config | `deploy/nginx/includes/security-headers-scripting.conf:33`, `security-headers-scripting-dev.conf`, `deploy/nginx/edge-copilot-csp.conf:9` (must be kept in step) |
| `apps/shattered-maps-client` and `-server` (map editor) | Preview, upload or replace, approve clips; upload size limit | change (image routes not built) | plan Phase 9 (9.1-9.3, 9.2 size limit) |
| Publishing | Clips add to what is released and pushed to production | change (not built) | plan Phase 10, A5 |
| `shatteredarchive-mobile` | Named as a later consumer; no video player dependency is declared | later | `shatteredarchive-mobile/dsl-client/package.json` |

## Stakeholders

- **Owner:** picks the model and licences, which rooms, accepts clips, runs the GPU work and production publishing.
- **Players:** see the clips; bandwidth, battery and a way to stop motion matter to them.
- **Map editors:** review and replace clips, if the editor handles video.
- **Other users of the GPU and ComfyUI:** room image batches, Shattered Story and the local models.
- **Ops/deploy:** storage on the production host and the C# cache.
- **Other repos:** `Shattered-AI`, `DSL`; `shatteredarchive-mobile` later.
- **Related items:** the room image item (contract, server, viewer), the ambient sound item (if a model makes sound with the
  picture). Shattered Story has a designed, not built, video step (`Shattered-Story/docs/design/08-custom-models-and-media.md`,
  section 5: Wan 2.1 1.3B first, ComfyUI core nodes only).
- **Documentation:** developer doc `docs/shattered-maps/room-images.md` (planned, not written); player help for the viewer (none yet).

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Room titles, descriptions, exits | Public | Read; sent to the local model | None; stays on the machine |
| Still pictures used as the first frame | Public once published | Read | New use |
| Prompts and generation settings | Internal | Write, store, log | New for video |
| Generated clips | Public once published | Write, store, send | New published asset |
| Current room of a player (clip request) | Personal | Read on the client; the request tells the server which room is viewed | Same kind of request as the planned image lookup; must not be logged with identity |
| Editor identity on clip changes | Personal | Read for permission; written to the audit log | Only if the editor handles clips; same log as planned for images |

No Restricted data is added: the service signing planned for images would carry clips unchanged.

## Inputs for sizing

Not sized: that is for a human.

- Repos: 3 (`ShatteredArchive`, `Shattered-AI`, `DSL`); `shatteredarchive-mobile` when ported.
- Areas in the table above: 11 rows. Six components they touch are not built yet (core, image server, C# API, room-view, game
  viewer, editor panel).
- Video model files under `Shattered-AI/assets/comfyui/models`: none. Video code in the planned pipeline: none (the text search
  for Wan / LTX / image-to-video found no code; it stopped at its time limit, so it is not exhaustive).
- GPU: 16380 MiB (`nvidia-smi`).
- Rooms: 24,358 (counted in the image item's scope). The map schema has no "landmark" field (`Grep landmark` in
  `services/shattered-maps-core/src`: 0 matches).
- Existing video playback in the image plan or the web viewer: none.
- Unknowns listed below: 9.

## Dependencies and order

1. The image item's model and style picks (Phase 2), and its contract, server, API and viewer (Phases 3, 4, 7, 8). Trial clips on
   the GPU do not need these; showing clips to players does.
2. Approved stills, if clips are animated from them.
3. Licences read at source and the model files downloaded with the owner's approval.
4. The contract should allow a video kind before Phase 3 of the image item fixes it (A7 already says `kind` must be able to grow).

## Risks and unknowns

1. **Licences** of Wan 2.2 and LTX-2.5 have not been read at source, including whether clips may be published.
2. **Fit on 16 GB** and time per clip: nothing has been tried.
3. **ComfyUI support:** whether v0.50.0 runs either model with core nodes was not checked.
4. **Quality:** whether an animated still keeps the room's look, loops without a visible jump and holds up over many rooms.
5. **File size** per clip is not measured, so storage, cache cap, push time and player bandwidth are all open.
6. **Delivery:** whether whole-file fetch is enough or range requests are needed, and `blob:` versus a direct URL. The content
   policy depends on this. A direct URL to the C# site from the game client would also be refused without a `media-src` entry.
7. **Which rooms:** "landmarks" has no definition in the map data; someone has to list them or derive a rule.
8. **Accessibility:** reduced-motion settings and a player off switch are not in the item.
9. **Shared GPU:** clip batches compete with the image batch and the local models.

## Out of scope

- Sound and sound effects, including sound a video model makes, unless the owner says otherwise.
- Video of creatures, items or characters; cutscenes or narration.
- Hosted or paid generation.
- The Simulacrum world.
- Building any part of the still image pipeline (its own item).

## Decisions for the human

Answered by the owner on 2026-12-27.

| Question | Decision |
|---|---|
| Which rooms get video | Decide after trials. |
| What the motion is | Trial both: generated clips, and 2.5D parallax on the still (already tried for stills, `docs/shattered-maps/room-images-trials.md`, 2.4; camera movement only, no video files). |
| Sound that comes with a video model | Decide after trials. |

So the trials come first, and the rows above for delivery, contract and viewer changes apply fully only if generated clips are chosen.
