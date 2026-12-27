---
topic: a server filling a stored copy from an outside source (a published folder, another service's HTTP routes)
prefix: SRCIMP
applies-when: "a server reads files from a mounted folder or fetches from another service to build or replace stored data; import, load from source, replace, reassemble, convert; gunzip, manifests, area lists; withhold or skip lists"
---

### SRCIMP-01 An import from a folder or another service is not all-or-nothing, or is not bounded
- Applies when: a request makes the server read a folder or call another service and then store the result.
- Edge case: one bad file, a timeout or a half-listed source leaves a partial copy stored; a file name from the source is joined into a path; a compressed file inflates past memory; a list has no count cap or a response no size cap; a failure message carries a host path or a URL; two requests start the same import at once.
- Required behaviour: the whole result is built and validated with the same strict reader a normal save uses, and only then stored in one step under the copy's lock; names from the source are plain names checked before use; every read has a count, size, output and time cap shorter than the proxy's; a failure names a short reason (never a path or URL) and stores nothing; the preconditions (permission, same-origin, empty or expected revision) are checked before the source is touched.
- Verify: tests with a missing source, a damaged file, a hostile file name, an over-inflating file, an oversized or slow response, and a list with one errored entry: each stores nothing and answers with the reason; two parallel requests give one success and one conflict; a refused request records zero source calls.
- Origin: 2026-12-25_map-editor-open-dsl-and-simulacrum-worlds
