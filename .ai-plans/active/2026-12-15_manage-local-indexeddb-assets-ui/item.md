---
type: proposal
title: A window to see and manage the assets the client keeps in the browser's IndexedDB
slug: 2026-12-15_manage-local-indexeddb-assets-ui
created: 2026-12-15
state: active
data-classification: personal
---

# A window to see and manage the assets the client keeps in the browser's IndexedDB

## Problem or opportunity

Some features create local storage assets in IndexedDB so they can be referenced later. Today a player has no one place to see what the client
has stored this way, or to manage it. The owner's examples: the sound files a user uploads (the owner called this "accessibility"; the code that
stores them is the Audio settings, `apps/game-client/src/features/audio/audio-asset-store.ts`, used from `AudioSettingsModal.tsx`), and, soon,
the session logs proposed in `2026-12-15_client-side-session-logger-in-settings`.

## Proposed work

Add a UI to help manage these items (the owner's words: "Add a UI to help manage these items"). Kinds of content named so far: user-uploaded
sound files, and the session logs from the logger item.

## Who benefits

Players of the web game client, who can see and clear what their browser holds. The owner, because each new feature that keeps local assets
would not need its own management screen.

## Constraints and known unknowns

Known unknowns (not decided; none are answered by the request):

- Which other features already keep data in IndexedDB, and whether each belongs in this UI. Seen while scoping the logger item and not checked
  further: the Library and equipment rows are kept per connection (`apps/game-client/src/features/connection/connectionIdMigration.ts` touches
  their IndexedDB rows).
- What "manage" means for each kind: list, size, view or play, rename, delete, download, upload again.
- Whether the UI is one window for every kind or each feature keeps its own list and this item only shares the pattern.
- How a feature registers its assets so they appear without the window knowing each feature by name.
- What happens to something that still refers to a deleted asset (a sound a setting points at, a log being recorded).
- Whether the phone app needs the same (it stores such data differently, not in IndexedDB).
- Order against the logger item: the logger plans its own list, delete and download window; whether that window becomes part of this one or is
  replaced by it is not decided.

## Related

- `2026-12-15_client-side-session-logger-in-settings` (the logger, whose stored sessions are one kind of asset).
- `apps/game-client/src/features/audio/audio-asset-store.ts` and `AudioSettingsModal.tsx` (uploaded sounds).
