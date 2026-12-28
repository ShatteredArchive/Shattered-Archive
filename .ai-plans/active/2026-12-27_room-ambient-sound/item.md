---
type: proposal
title: Ambient sound and effects for DSL rooms, generated locally
slug: 2026-12-27_room-ambient-sound
created: 2026-12-27
state: active
data-classification: personal
---

# Ambient sound and effects for DSL rooms, generated locally

## Problem or opportunity
Rooms are getting pictures (item `2026-12-27_room-image-pipeline-and-viewer`) but are silent.

## Proposed work
Generate ambient sound and sound effects with local tools, to go with the room views. Owner: "I am also interested in short form
video and ambiant sound effect generation". Video is its own item.

## Who benefits
Players, in the web game client and later the mobile viewer.

## Constraints and known unknowns
- Local tools only.
- Which model: Stable Audio 3 Small SFX and MOSS-SoundEffect 2.0 were named as candidates; licences not yet read at source, and
  neither is downloaded.
- How sounds are shared between rooms (idea: per kind of place rather than per room). Not decided.
- When sound plays, how a player turns it off or down, looping and file sizes. Not decided.
- The owner started a list of other tools ("It can be these: or others") that did not come through.

## Related
- `2026-12-27_room-image-pipeline-and-viewer` (the image server's contract needs to be able to carry audio)
- `2026-12-27_room-short-video`
