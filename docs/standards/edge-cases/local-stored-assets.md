---
topic: "A window that lists, plays, downloads or deletes files a player stored in the browser (IndexedDB)"
prefix: LOCASSET
applies-when: "stored files, uploaded sounds, IndexedDB assets, a list of files the player chose, deleting a stored file, a setting or rule that refers to a stored file by id, a decoded or cached copy of a stored file"
---

### LOCASSET-01 A stored file is deleted while a setting, rule or open draft still points at it
- Applies when: a window lets the player delete a stored file that some setting, rule or draft refers to by id (a sound used as a default beep or by a rule).
- Edge case: the delete only looks at one holder (the saved settings, or the unsaved draft of the open window), so the file disappears while another holder still points at it: the reference silently does nothing, or a Save from the open window brings back a pointer to a file that no longer exists. Settings saved from another tab are a holder too.
- Required behaviour: "in use" is the union of every holder (saved settings read at the moment of the click, the open window's unsaved draft, anything another tab saved). A delete of an in-use file is refused, with a message naming where it is used; the player changes those first. A file nobody refers to (an orphan) can always be deleted.
- Verify: one test per holder (saved only, draft only, both, an orphan) asserting the delete is refused or allowed, that the refusal names the use, and that the file is still stored after a refusal.
- Origin: 2026-12-15_manage-local-indexeddb-assets-ui

### LOCASSET-02 An in-memory copy keeps serving a file after it was deleted
- Applies when: a stored file is decoded, cached or turned into an object URL for playback or download, and the cache is kept for the page's lifetime.
- Edge case: the stored record is deleted but the decoded or cached copy stays, so the file still plays until the page reloads, and the window's "deleted" message is untrue.
- Required behaviour: deleting evicts the cached copy (and revokes any object URL made for it) in the same call that deletes the record, whether or not the record was found.
- Verify: a test that plays the file, deletes it, plays it again and asserts the second play produces no sound and the cache holds no entry for the id.
- Origin: 2026-12-15_manage-local-indexeddb-assets-ui
