---
type: proposal
title: Room images for the DSL map - generation queue, image viewer and map-editor viewport
slug: 2026-12-27_room-image-pipeline-and-viewer
created: 2026-12-27
state: active
data-classification: personal
---

# Room images for the DSL map - generation queue, image viewer and map-editor viewport

## Problem or opportunity

The rooms defined on the DSL map have no pictures. There is no way to produce them in bulk, to view them while playing, or to
manage them while editing the map.

## Proposed work

All the pieces below are in scope (owner, 2026-12-27).

### 1. Generation: one room, then all rooms

- A mechanism to generate the images, both static and 360.
- A pipeline that handles one room end to end, and only that.
- A separate process that wraps the pipeline and handles the iterations over all rooms: it enqueues the work and goes through
  all the rooms defined on the DSL map.
- Work zone by zone, starting with the main cities that are defined, for example Verminasia, Althianinia and Arkane. There are a
  handful of kingdoms and clans.
- Each generated image matches its room's description.
- Images also take the room's exits into account: the image of one room can "lead into" the image of the next, so that what was
  seen matches thematically and gives a sense of continuity.

### 2. Image viewer

- A viewer modal, similar to the mapper, for displaying the room image.
- It looks up images automatically.
- It states clearly when no images are available.
- It supports a static view (a single image) and a "360" view, where many images are stitched together and the user clicks and
  drags to turn the camera.

### 3. Map-editor viewport

- The map editor has a viewport panel for the room, so that map editors can see the room.
- The panel uses the same shared modules the game client uses to render.
- There is an efficient way to set and change the images, for both static images and the 360 view.

## Who benefits

- Players: they see the rooms they are in.
- Map editors: they see and manage a room's images beside the map.

## Constraints and known unknowns

Constraints from the discussion on 2026-12-27:

- Images in a medieval fantasy, might-and-magic style that suits the DSL world.
- Generation runs locally. Paid or limited hosted image generation is what the owner wants to get away from.
- The dev PC has an RTX 4060 Ti with 16 GB of VRAM. The existing ComfyUI container runs version 0.3.27 with SD1.5 and SDXL
  checkpoints, which has given mixed results. A newer model (Z-Image Turbo was suggested, FLUX.2 klein as second) needs a newer
  ComfyUI. Neither model has been tried yet.

Not decided:

- How continuity through exits is achieved, and how good it must be to count.
- What a "360" view is made of: how many images per room, and whether it is a true panorama or a set of turns.
- Where the images are stored and served from, and how large the whole set is allowed to be.
- Whether a person reviews each image before it is published.
- Whether the viewer is in scope for the mobile app as well as the web game client.
- What happens to an image when a room's description or exits change.
- Whether the Simulacrum world is in scope. The request names DSL.

## Related

- `.ai-plans/proposed/2026-12-24_map-themes-with-2d-2-5d-and-3d-renderers/`
- `.ai-plans/active/2026-12-25_map-editor-host-with-server-and-permission-gated-writes/`
- `.ai-plans/active/2026-12-26_map-editor-publish-to-game-clients/`
