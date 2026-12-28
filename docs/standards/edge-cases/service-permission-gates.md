---
topic: a service that gates writes by the caller's role, with anonymous reads
prefix: GATE
applies-when: "a server that lets anyone read and only some accounts write; role or tier checks on write routes; a whole-document save; a cookie-authenticated browser client; a map, layout or settings document edited by several people"
---

### GATE-01 A write is gated by the client's buttons or a claimed role, not by the server
- Applies when: a write route is reachable from a browser client that hides or disables controls by role.
- Edge case: the controls are the only gate, or the server trusts a role, tier or flag sent in the request; a direct request changes data the account may not change.
- Required behaviour: the server decides every write from its own role store and from what the write changes (for example added versus modified entities), on every request; the client's idea of what is allowed is a hint only.
- Verify: tests send an anonymous write, a write with a garbage credential, a write from a too-low tier, and a write that claims a higher tier in a header or body; each gets 401 or 403 and the stored data is byte-identical to before.
- Origin: 2026-12-25_map-editor-host-with-server-and-permission-gated-writes

### GATE-02 A whole-document save from a stale or never-loaded client overwrites other people's work
- Applies when: a client saves a whole document (a map, a layout, a settings file) that another account may also save.
- Edge case: the second save silently replaces the first, or a client that never loaded the document saves its empty copy over the real one.
- Required behaviour: every save carries the revision it was based on; a missing base is refused (400) and a stale base is refused (409) with the current revision; two writes in flight are serialised; the client keeps its unsaved work as a draft.
- Verify: a missing base gives 400, a stale base gives 409 and the stored copy is unchanged, two awaited concurrent writes give one success and one 409, and a client test shows the draft survives the 409.
- Origin: 2026-12-25_map-editor-host-with-server-and-permission-gated-writes

### GATE-03 A cookie-authenticated state-changing request is accepted from another origin
- Applies when: a browser session is held in a cookie and a route changes state.
- Edge case: a page on another site makes the signed-in browser send a write that the server accepts.
- Required behaviour: the cookie is SameSite and HttpOnly (Secure under https); a state-changing request must carry a custom header the browser will not send cross-site, and an `Origin` that is present must be the service's own; the service sends no CORS headers.
- Verify: a write with a foreign `Origin`, and one without the custom header, are refused with nothing stored; a response to a request with an `Origin` carries no `Access-Control-Allow-*` header.
- Origin: 2026-12-25_map-editor-host-with-server-and-permission-gated-writes

### GATE-04 A world, tenant or document id from the request builds a storage path before it is matched against a closed list
- Applies when: a service keeps one copy per world, tenant or document and the id arrives in a URL, body or header.
- Edge case: the id is joined into a directory or file name (or a lookup key) first and validated afterwards, or validated by a pattern that lets `..`, an encoded slash, a different letter case or an empty value through; a hostile id reads or creates files outside the intended folder, or makes a stray folder per request.
- Required behaviour: the id is compared for exact equality with a closed list of known ids before anything is built from it; an unknown id is a 404 with a fixed reason, creates nothing, and never calls a source.
- Verify: a table of hostile ids (traversal, encoded separators, case variants, empty, very long) sent to every route that takes an id: each gets 404, and the data folder listing is identical before and after.
- Origin: 2026-12-25_map-editor-open-dsl-and-simulacrum-worlds
