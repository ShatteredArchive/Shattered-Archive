---
topic: removing a feature, editor or screen that users kept work in
prefix: RETIRE
applies-when: "removing or replacing an editor, page or route; deleting code that read or wrote a browser storage key; a feature whose work lives in localStorage, IndexedDB or a downloaded file"
---

### RETIRE-01 Retiring a feature strands the work users kept in the browser
- Applies when: the removed code was the only reader of a browser storage key or file format that users filled with their own work.
- Edge case: the storage key is still on the user's device but nothing can open it, so the work is lost in practice (or deleted by a cleanup).
- Required behaviour: the app never deletes the old key; when the key exists it shows a one-time notice with a download of the stored text; the notice can be dismissed and does not return for that key.
- Verify: a test seeds the old key and asserts the notice, the downloaded text equals the stored text byte for byte, and the key is still present afterwards; with no key nothing is shown.
- Origin: 2026-12-25_map-editor-host-with-server-and-permission-gated-writes
