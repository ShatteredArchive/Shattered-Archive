---
type: proposal
title: Map editor on its own host with a small server and permission-gated writes
slug: 2026-12-25_map-editor-host-with-server-and-permission-gated-writes
created: 2026-12-25
state: active
data-classification: personal
---

# Map editor on its own host with a small server and permission-gated writes

## Problem or opportunity
The map editor (the Mapper, `apps/shattered-maps-client`) is a static page with no server: it is served at `maps.shatteredarchive.dev` by the dev
edge only (private networks, GET and HEAD only) and keeps all its work in the browser (`docs/shattered-maps/app.md`). Nothing is shared between
editors and there is nothing server-side on which a write could be allowed or refused. The owner wants the editor reachable at its own host,
`map-editor.shatteredarchive.dev`, with viewers who only read (anonymous is fine) and writes that depend on who the person is.

## Proposed work
Owner's words: "Can we wire up the map editor to nginx? I have a front proxy for shattered_archive.site and the back nginx for the edge, I want
map-editor.shatteredarchive.dev -- I will add a windows host entry while you are working on the code updates and that should be ready by the time
you get to actually needing that. I want to allow general viewers (no write permission, but can read - anonymous access OK) and write permissions
gated to trusted user for modifying existing, and builder permission (or higher) for creating new - at this time, these permissions are not gated
by world, they apply over the service. There may come a time in the future where that will change."

Decisions the owner made on 2026-12-25:
- **A new small server** (`shattered-maps-server`) sits behind the same host: anonymous GET of the shared map and layout; writes are checked
  against the auth hub's service tiers (trusted = modify existing, builder or higher = create new); the data lives in a host-mounted data folder;
  the editor saves to it and loads from it.
- Permissions apply over the whole service now, not per world; the design should leave room for per-world gating later.
- **Hostnames:** `map-editor.shatteredarchive.dev` is the map editor; `maps.shatteredarchive.dev` stays the normal display (read-only viewer).
- **Reachability:** through the dev edge in this repo, and also through the front proxy (the `shattered_archive.site` server file in the DSL repo,
  under `nginx/`) and the production compose, so it is public.
- The owner adds the Windows hosts entry for the new host themselves.

## Who benefits
The owner and the trusted users and builders who arrange and extend the map together; everyone else who can then view the shared map read-only.

## Constraints and known unknowns
- Publishing to the front proxy and the production compose is public exposure (`deploy/nginx/edge-maps.conf` records the map editor's production
  publishing as the owner's separate decision; this item records that the owner has now decided it). The DSL repo is a separate repository.
- HTTP and HTTPS edge blocks are two hand-mirrored file trees; a new host needs both, and a live check against the real `https://` host.
- A new service must be listed in the auth server's `SERVICE_REGISTRY` or its key is pruned on the next restart.
- Unknown: what "existing" versus "new" mean in the editor's data model (layout overlay entries, audited-map edits, new areas, rooms, continents).
- Unknown: where the shared map lives on disk, and how it reaches the published map and the layout apply step.
- Unknown: how the editor signs in (public client through the hub's SSO hand-off, or a device credential like the MUD Builder).
- Unknown: CORS and content-security-policy for the editor host; the production data-folder location; what `maps.shatteredarchive.dev` reads
  (the published map, or the shared one).

## Related
- `.ai-plans/active/2026-12-24_user-refinable-map-layouts-for-areas-and-subzones` (the layout file the editor saves and the apply step)
- `.ai-plans/active/2026-12-24_mud-builder-add-room-on-map-drag-snap-and-back-button`
- `.ai-plans/proposed/2026-07-28_auth-rollout-phaseH-mapper-logviewer-dashboard` (an older, unscoped plan for Mapper sign-in; not a duplicate)
- `deploy/nginx/edge-maps.conf`, `docs/shattered-maps/app.md`, `docs/ports.md`
