# Scope: Room images for the DSL map - generation queue, image viewer and map-editor viewport

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ b061fee4 (working tree has uncommitted changes) · Date: 2026-12-27
Data classification of this work: personal, for editor identity and the viewed room (rules: docs/standards/data-classification.md, DRAFT)

## What the work is

Make images (static and 360) for the rooms of the DSL map: a pipeline that does one room end to end, and a separate process that
runs it over all rooms, zone by zone, starting with the main cities. Show them in a viewer modal that looks the image up by
itself and says when there is none. Give the map editor a viewport panel that renders with the same modules as the game client,
and a way to set and change both kinds of image. All of these are in scope.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| New one-room pipeline | Room in, finished image(s) out: prompt from the room and its exits, generation, storing | new | none exists |
| New batch process | Queue, order by zone and city, resume, retry, progress | new | none exists |
| `Shattered-AI` ComfyUI service | Generates the images | change / config | `Shattered-AI/docker-compose.yml:74-134` |
| `Shattered-Story` image code | Existing queued ComfyUI client and workflows; a pattern to reuse or copy, and another user of the same ComfyUI | possible change | `Shattered-Story/packages/story-engine/src/images.ts:5-150`, `apps/story-server/src/services/image-service.ts` |
| `Shattered-AI` MCP server | Already has ComfyUI tools; affected if the ComfyUI version or graphs change | possible change | `Shattered-AI/mcp-ollama/src/index.ts:605-685` |
| `services/shattered-maps-core` | Room, exit and link model the prompts are built from; image references would belong near it | change | `src/schema.ts:176-291` |
| New shared viewer module(s) | Rendering used by both the game client and the map editor | new | no shared React rendering package between them today; they share `shattered-maps-core` only |
| `apps/game-client` | Viewer modal, image lookup for the current room, "no image" state | new | patterns: `src/components/WorldMapWindow.tsx:59,1326`, `MapRoomModal.tsx:59-90`, `src/features/worldmap/api.ts:526` |
| `apps/shattered-maps-client` (map editor) | Viewport panel; set and change images | change | `src/neutral/NeutralApp.tsx:231,253` (`SliceView`, `RoomPanel`) |
| `apps/shattered-maps-server` | Image upload, replace, permissions, audit, publish | change | `src/world-routes.ts:114-276`, `publisher.ts`, `permissions.ts`, `audit-log.ts` |
| `DSL` C# site | API the clients call for images: fetches from the image service, caches, answers "unchanged" to conditional requests | change | `Server/Server.Dsl/AgentApi/WorldMapApi.cs:755-791` |
| New image service | Holds staged and published images; serves only the C# site; runs as its own container | new | none exists |
| Shared image contract | What the C# site and the image service agree on, maintained across the two repos | new | none exists |
| `shatteredarchive-mobile` | Not part of this work; the viewer is ported later as its own item | none | `dsl-client/components/world-map/WorldMapScreen.tsx` |
| `deploy/` | Image hosting, upload size limits, `img-src` policy, Dockerfile COPY lines for a new package | config | `deploy/nginx/includes/security-headers.conf:43` (`img-src 'self' data: blob:`) |

## Stakeholders

- **Owner:** chooses the style and accepts images, runs the GPU work and production publishing.
- **Players:** see the viewer; need the "no image" state while coverage is partial.
- **Map editors:** set and replace images; their permissions decide who can change what players see.
- **Other users of the GPU and ComfyUI:** Shattered Story and the local models run on the same machine.
- **Ops/deploy:** storage and serving of a large image set.
- **Other repos:** `Shattered-AI`, `DSL`, possibly `Shattered-Story`.
- **Documentation:** developer docs under `docs/shattered-maps/`; editor how-to (one exists for placement); player help for the viewer.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Room titles, descriptions, sectors, exits (published map) | Public | Read; sent to the local image model | None; stays on the machine |
| Image prompts and generation settings | Internal | Write, store, log | New |
| Generated images | Public once published | Write, store, send | New published asset |
| Queue state and progress | Internal | Write, store, log | New |
| Editor identity on image changes | Personal | Read for permission; written to the audit log if image writes are audited like map writes | New writes into an existing kind of log; no wider readers intended |
| Current room of a player (viewer lookup) | Personal | Read on the client; the image request tells the server which room is being viewed | Same kind of request as the existing room lookup; must not be logged with identity |

## Inputs for sizing

Not sized: that is for a human.

Counted from `DSL/Server/Server.Web.Public/wwwroot/data/world-map` (391 map files, manifest excluded; last committed 2026-11-20),
merged-away rooms excluded:

| Fact | Count |
|---|---|
| Areas | 391 |
| Rooms | 24,358 |
| Rooms with a description | 24,033 (325 without) |
| Distinct descriptions | 14,403 |
| Distinct title + description pairs | 15,169 |
| Rooms with a sector | 8,055 |
| Exit slots | 77,288 |
| Althainia / Arkane / Verminasia areas | 262 / 245 / 221 rooms |
| Verminasia Palace | 156 rooms |

- Kingdom areas are flagged by the agent API (`IsKingdom`, `apps/game-client/src/features/worldmap/route/areaMeta.ts:10`), so zone
  order does not have to rest on names. Clan halls were found by name only.
- Repos involved: 3 (`ShatteredArchive`, `Shattered-AI`, `DSL`), up to 4 with `Shattered-Story`.
- Screens: 1 new viewer modal, 1 new editor panel, image set/replace controls.
- Services: 1 new (image service), 1 shared contract between two repos.
- New things: 1 pipeline, 1 batch process, 1 queue store, 1 image store and index, image read and write routes.
- Existing test files nearby: map editor client 57, map editor server 33, `shattered-maps-core` 63, game-client world map 60.
  None cover images.
- Deploy: no image hosting exists for the map today.

## Dependencies and order

1. A newer ComfyUI and model files. The running version is 0.3.27 and the pinned image is from 2025-04
   (`Shattered-AI/docker-compose.yml:75-76`). Its model mounts are read-only and it has no route out, so models are placed
   from the host.
2. Trials on a few rooms, to settle the model, style, continuity method and 360 method. Later pieces depend on the answers.
3. Room-to-image keys and storage layout, before the viewer, the editor panel and the batch process.
4. The one-room pipeline before the batch process.

## Risks and unknowns

- **Continuity between connected rooms is unproven.** No method has been tried. Options include shared prompt elements,
  reference images and editing from the neighbouring image; what each model supports was not tested. Rooms form a graph with
  loops, so a chain that matches one neighbour can contradict another.
- **360 method is unproven.** Whether a local model on 16 GB can produce a seamless panorama, or consistent turned views, was
  not checked. No panorama viewing library is in the repo.
- **Model quality for the wanted style** is untested.
- **Shared GPU and ComfyUI.** A long batch competes with Shattered Story and Ollama. An upgrade can break existing custom nodes,
  Shattered Story's workflows and the MCP ComfyUI tools.
- **Storage and bandwidth.** Image count follows the room count and grows with 360. The images must not go into a git repository
  or a container image without a deliberate decision.
- **Identity over time.** Rooms can be merged (`aliasOf`), renamed and edited. An image keyed by room id has to follow merges,
  and can go stale when the description or exits change.
- **Descriptions are not enough on their own.** 325 rooms have none, most have no sector, and many share text. Descriptions can
  mention time of day, weather or things that move.
- **Player-added rooms** exist only on a player's device and will have no images.
- **Service-to-service access** is Restricted if it uses a credential. The image service must accept the C# site and refuse end
  users, including when the two later run on different machines.
- **Caching and approval.** A replaced or withdrawn image has to reach players past the C# cache and the browser cache. The C#
  response cache has been keyed by path only, so versioning by query string needs care.
- **Unchecked:** upload limits and audit behaviour for binary files in the map editor server; whether the published folder above
  is the newest map; how the map editor sends images to the image service.

## Out of scope

- Images of creatures, items or characters, and animation or video, sound.
- Changing room descriptions or the map's layout.
- The Simulacrum world.
- Hosted or paid image generation.

## Decisions for the human

Answered by the owner on 2026-12-27.

| Question | Decision |
|---|---|
| What the "360" view is | Explore the options during implementation and pick the best result. Document the alternative methods and their usage, in case the decision is revisited. |
| Approval | An image goes live only when approved, through the map publish. In local development, staged images are visible without approval. |
| Hosting | The C# site has the image API and fetches from a new image service, so publishing images needs no C# redeploy. Changes are free as long as the shared contract between the two is kept. The containers share a machine for now; that may change with size. |
| Client access | Clients never reach the image service directly; everything goes through the C# site for caching. Clients send proper request details so the service can quickly answer "cached / no change". |
| Mobile | Web first, mobile later. |
