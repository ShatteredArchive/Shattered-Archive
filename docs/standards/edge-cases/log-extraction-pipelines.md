---
topic: "Log jobs that pass lines through more than one stage (extract, parse, summarise, publish)"
prefix: LOGPIPE
applies-when: "log processor, adhoc job, extraction stage, AGL, bloodbath, Server.Jobs, jsonl extract, stub file, cached extract, new line type, parser feature"
---

### LOGPIPE-01 A new line type is parsed correctly but an earlier stage never passes it on
- Applies when: a job reads logs through more than one stage (an extractor that filters lines, a parser, a summariser, a writer) and work adds a line type or a parser rule.
- Edge case: the extraction stage keeps only lines that match its own markers (the AGL day extractor keeps `GO!!!` and arena room names) and skips an extract that already exists, so the new line type is dropped before the parser sees it, or an old extract is served. Unit tests of the parser pass and the output never changes.
- Required behaviour: the plan lists every stage between the log and the output and what each one keeps; a test or a real run proves a line of the new type survives every stage; a stage that caches its output is re-run (or its cache cleared) when its filter changes.
- Verify: an end-to-end test or a real run from a source jsonl file to the output JSON, asserting the new field is present for a line of the new type.
- Origin: 2026-12-05_bbwatch-log-parser-and-agl-defences-and-menu
