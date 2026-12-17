---
topic: "A project or running service that moves to another repository or folder"
prefix: MOVE
applies-when: "moving, renaming, archiving or consolidating a repository or folder, an app imported from a sibling repo, a service rebuilt from a new source, compose volume mounts, WORKSPACE_DIRS, docs-hub roots, hook path lists, container name or port or network, edge proxy route, cutover, rollback"
---

### MOVE-01 References to the old location outlive the move
- Applies when: a folder or repository moves, is renamed or is archived, and other repositories or tools name its old path or old name.
- Edge case: a sibling stack mounts the vanished folder (the container then starts with an empty directory or fails), a docs index keeps serving pages from the old root, a hook or script lists the old path, a relative link between repos points nowhere, a port or deploy note still says to run from the old folder.
- Required behaviour: before the move is called done, every workspace repository and every tooling config is searched for the old path and the old name. Each hit is updated, or listed as intentional with the reason; the old folder is not deleted until the list is empty or intentional.
- Verify: the same search repeated after the edits returns only the listed intentional hits (recorded in test-results.md), and each sibling stack that mounted the old folder is started or its compose file validated (`docker compose config`) and shows the new path.
- Origin: 2026-12-16_move-dsl-log-viewer-into-main-repo

### MOVE-02 A running service rebuilt from a new source loses its name, port, network or route at the switch
- Applies when: a service that is live is rebuilt and started from a different repository, Dockerfile or compose project.
- Edge case: the new image listens on a different port, uses another container name or network alias, or two containers claim the same name, so the edge proxy answers 502 or the old copy keeps serving; the old project is deleted before the new one is proven, leaving no way back.
- Required behaviour: the new build keeps the container name, internal port, network and edge route the live service has; it is proven under a temporary name through the edge's own host header before the swap; the old project stays available for rollback until the owner confirms; the switch itself is the owner's step.
- Verify: with the new image running under a temporary name, a request carrying the production host name through the edge returns the app page, and its served asset names equal those of the build; the rollback commands are written in the plan and were read against the live container's compose project.
- Origin: 2026-12-16_move-dsl-log-viewer-into-main-repo
