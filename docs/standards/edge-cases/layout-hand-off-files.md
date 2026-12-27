---
topic: "A JSON file handed from one package or app to another, each with its own hand-written reader"
prefix: HANDOFF
applies-when: "layout file, hand-off file, export and import JSON between two apps, two validators for one format, Builder and Mapper, shattered-maps-core and mud-builder, a file format described in a doc and read in two places"
---

### HANDOFF-01 A file format with two hand-written readers drifts
- Applies when: one file format is written by one package and read by another (or by two), and each side validates it with its own hand-written code, as when a package may not import the other.
- Edge case: one reader accepts a value (a fraction, a longer list, an unknown field, a newer version) that the other rejects, or the two disagree about a limit. A file works in one tool and fails in the other, and only after a person has carried it across.
- Required behaviour: one document defines the format. The file has a `version` and each reader refuses a higher one with a message that names it. The limits and the number rules (integers or not, ranges, counts) are the same in every reader. One golden fixture, kept as the same text in both packages, is parsed by both readers' tests.
- Verify: each package's tests parse the golden fixture and reject the same malformed variants (wrong format name, higher version, a fraction where an integer is required, a count over the cap); a change to a limit fails a test in the package that did not change.
- Origin: 2026-12-24_mud-builder-add-room-on-map-drag-snap-and-back-button
