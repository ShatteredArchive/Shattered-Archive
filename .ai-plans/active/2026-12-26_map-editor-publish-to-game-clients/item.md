---
type: proposal
title: Map editor: publish the saved map so the web game client and mobile client show it
slug: 2026-12-26_map-editor-publish-to-game-clients
created: 2026-12-26
state: active
data-classification: internal
---

# Map editor: publish the saved map so the web game client and mobile client show it

## Problem or opportunity

Owner's words (2026-12-26, third test of the map editor): "There is no apparent way to save the change so that it can be published to the web game client / mobile client." Today **Save to server** keeps the change in the editor's own working copy and publishes nothing; the owner publishes later by running the existing publish scripts (`publish-audited.mjs`) into the DSL site's `wwwroot/data/world-map` folder, which the clients read.

## Proposed work

As stated: a way, from the map editor, to take a saved change to the point where the web game client and the mobile client show it.

## Who benefits

The owner and the map editors, who today have to leave the editor and run scripts to see an edit in the game clients.

## Constraints and known unknowns

- Production deploys are the owner's: whether a publish from the editor may reach production, or only the dev stack, is not decided.
- Who may publish (which tier) is not decided; saving is already permission-gated per account.
- The editor's server does not currently hold a writable path to the DSL world-map folder; how it would reach it in dev and production is unknown.
- DSL map data is private to the DSL repository and must never be committed here.
- Both worlds (DSL and Simulacrum) are involved; what publishing means for the Simulacrum is unknown.

## Related

- `.ai-plans/active/2026-12-25_map-editor-host-with-server-and-permission-gated-writes`
- `.ai-plans/active/2026-12-25_map-editor-open-dsl-and-simulacrum-worlds`
- `docs/shattered-maps/map-editor-server.md`, `docs/shattered-maps/world-map-api.md`
