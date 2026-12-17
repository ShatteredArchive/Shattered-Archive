---
type: proposal
title: Let web and mobile game client users configure and retrieve their own session logs
slug: 2026-12-15_client-side-session-logger-in-settings
created: 2026-12-15
state: active
data-classification: personal
---

# Let web and mobile game client users configure and retrieve their own session logs

## Problem or opportunity

The self-hosted server can log to a location of the host's choosing. Client end users who are not self-hosting, and instead use the hosted
version, have no way to retrieve logs of their own play.

## Proposed work

Allow users of the web game client and the mobile game client to configure a logger under Settings, with these options:

- turn on logging for the current session;
- always log;
- download the lines of the capture window. On mobile this means the lines currently in the buffer.

Added by the owner on 2026-12-15, while this was being scoped: "Depending on performance and game size, this may best fit in indexdb to
write, and allow users to view and manage, and download logs from the web ui - if we fold in the work to move the dsl log viewer from the
different project in to the main service we can potentially even leverage the log viewers tooling to replay, download, and more."

Owner answers during scoping: the client log includes the commands the player typed as well as the game's output; the web client comes
first, then mobile.

## Who benefits

Players using the hosted version of the game client (web and mobile), who today cannot get their own logs.

## Constraints and known unknowns

Known unknowns (not yet decided; none of these are answered by the request):

- Where the logged lines are kept for "turn on logging for the session" and "always log" on each client, and how a user retrieves them.
- Whether "always log" is stored per device or synced with the user's other settings.
- What counts as a log line (raw game output, with or without ANSI, timestamps, commands sent).
- How the mobile buffer limit affects what "download the capture window lines" can return.
- How the existing self-hosted server logging relates to the new client-side option.
- Limits on log size and how long logs are kept.

## Related

- Existing self-hosted server logging to a configured location: `apps/game-server/src/index.ts`, `docs/game-server.md` (see scope.md).
- "Capture window": not a term either client uses; the owner is describing it another way (see scope.md, Decisions).
- The separate DSL log viewer project (`C:/Projects/DslLogViewer`), currently its own deployed service (see scope.md).
