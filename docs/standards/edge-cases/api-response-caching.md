---
topic: "Server-side response caching in front of per-request headers or parameters"
prefix: APICACHE
applies-when: "response caching, UseResponseCaching, fragment cache, IndexedDB cache, cache-control public, CDN, reverse proxy cache, CORS, Access-Control-Allow-Origin, Vary, query parameter, public API endpoint, cross-origin client"
---

### APICACHE-01 A cached response serves one caller's answer, or headers, to another
- Applies when: a response cache sits in a request pipeline or in front of a server, for an endpoint whose answer or headers depend on the caller (origin, encoding, credentials) or on a query parameter.
- Edge case: the cache is keyed or ordered so that a later caller gets what an earlier one needed. Seen twice here: a cache keyed on the path alone returned one query's answer for another; a cache placed before the CORS step served every cached copy without `Access-Control-Allow-Origin`, so a cross-origin client was refused for the whole cache lifetime while the first request, and every direct check, looked fine.
- Required behaviour: per-request headers are applied after (outside) the cache, and every input that changes the answer is part of the cache key.
- Verify: request the same URL at least twice and compare headers and body: with the client's `Origin` after a request without one, with a second origin, and with a second query string. A single request proves nothing.
- Origin: 2026-11-18_world-map-extensions-round-2

### APICACHE-02 A fragment cached in the browser keeps the old markup after the template changes
- Applies when: a page fetches server-rendered fragments (a table, a card list) and keeps them in the browser (IndexedDB, localStorage, the HTTP cache) under a key or version that comes from the data alone.
- Edge case: the template gains a column or control, but the version is a hash of the data, which did not change, so every returning visitor keeps seeing the old fragment until they clear their cache.
- Required behaviour: the version includes a layout number that the change raises, so the first load after deploy fetches the new fragment.
- Verify: a test asserts that two layout numbers give different versions for the same data, and that the shipped layout number differs from the one before the change; a browser check that opens the page with a fragment cached under the old version and shows the new column.
- Origin: 2026-11-18_csharp-items-simulator-and-comparison

### APICACHE-03 A replaced file served under the same URL stays cached
- Applies when: a server, proxy or browser caches a file (image, audio, export) that can later be replaced or withdrawn.
- Edge case: the new file is stored under the old URL, so caches keep serving the old one until they expire, differently for different visitors.
- Required behaviour: a file is named by its content (a hash), so a change gets a new URL and the file can be cached for ever; the short-lived answer that lists the URLs carries an ETag.
- Verify: replace a file and request the listing twice: the URL differs, the listing's ETag changed, and the old URL still returns the old bytes while a cached listing may name it.
- Origin: 2026-12-27_room-image-pipeline-and-viewer
