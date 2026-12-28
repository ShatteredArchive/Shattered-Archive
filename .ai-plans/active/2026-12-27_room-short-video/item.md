---
type: proposal
title: Short video clips for DSL rooms, generated locally
slug: 2026-12-27_room-short-video
created: 2026-12-27
state: active
data-classification: personal
---

# Short video clips for DSL rooms, generated locally

## Problem or opportunity
Room views (item `2026-12-27_room-image-pipeline-and-viewer`) are still pictures.

## Proposed work
Generate short video clips with local tools. Owner: "I am also interested in short form video and ambiant sound effect
generation". Sound is its own item.

## Who benefits
Players, in the web game client and later the mobile viewer.

## Constraints and known unknowns
- Local tools only; the GPU has 16 GB.
- Which model: Wan 2.2 (no sound) and LTX-2.5 (with sound) were named as candidates; licences not yet read at source, and
  neither is downloaded.
- Which rooms get video (idea: landmarks only, animated from their still picture). Not decided.
- Clip length, size, storage and delivery to players. Not decided.

## Related
- `2026-12-27_room-image-pipeline-and-viewer` (the image server's contract needs to be able to carry video)
- `2026-12-27_room-ambient-sound`
