---
type: proposal
title: Move DslLogViewer into the main ShatteredArchive repository
slug: 2026-12-16_move-dsl-log-viewer-into-main-repo
created: 2026-12-16
state: active
data-classification: personal
---

# Move DslLogViewer into the main ShatteredArchive repository

## Problem or opportunity

DslLogViewer lives in its own repository (`C:\Projects\DslLogViewer`, remote `ShatteredArchive/dsl-log-viewer`) next to the main ShatteredArchive repository. It is not part of the main service, so it is kept in step by hand with the parts of the main repository it mirrors (its damage and defence parsing is matched by the combat-compression plugins of the web and mobile clients). It is one of the pieces the owner wants consolidated as part of the larger C# move work and the wider consolidation effort.

## Proposed work

As the owner stated it: `C:\Projects\DslLogViewer` moves into the main ShatteredArchive repository, becoming owned by the main service. It is a smaller step in the larger C# move work and the consolidation efforts.

## Who benefits

The owner and anyone maintaining the project: one repository to branch, test, review and deploy, with the viewer owned by the main service instead of kept alongside it.

## Constraints and known unknowns

- Where it lands in the main repository (an `apps/` project, a service folder, or inside an existing app) is not decided.
- Whether its git history is kept or the files are imported as they stand is not decided.
- Its build, Docker and nginx files (`Dockerfile`, `docker-compose.yml`, `docker-compose.production.yml`, `nginx.conf`) and how it is deployed today are not yet looked at, nor how the main repository's own packaging rules (pnpm, pinned Docker images, the workspace lists) apply to it.
- What happens to the existing `ShatteredArchive/dsl-log-viewer` repository after the move (archive, redirect, delete) is not decided.
- It is separate from `apps/dsl-log-preview`, the lighter VS Code extension, which has no damage parsing; whether the two stay separate is not decided.
- Which parts of the larger C# move work and consolidation effort this step belongs to, and what it must be ready before or after, is not yet identified.

## Related

- `.ai-plans/active/2026-11-18_csharp-items-simulator-and-comparison` (C# side work, possibly part of the larger move; not confirmed).
- `.ai-plans/proposed/2026-07-28_auth-rollout-phaseH-mapper-logviewer-dashboard` (names the log viewer for a single-sign-on step only; different work).
- Memory note on the viewer's defence tracking: the parser (`damageParser.ts`) and the web and mobile combat-compression plugins have to be changed together, which a move into one repository makes easier.
