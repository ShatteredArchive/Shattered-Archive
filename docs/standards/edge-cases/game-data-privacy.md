---
topic: "Character names and other personal data inside game text that is exported, summarised or committed"
prefix: PRIVNAME
applies-when: "game logs, chat lines, tells, room text, whoisic, character names, codenames, scrubbing, export to Claude, fixtures, committed docs, copilot, a project moved into this repository"
---

### PRIVNAME-01 Character names inside free text slip past field-level scrubbing
- Applies when: game text leaves its private store (to Claude, a committed document, a fixture, a log).
- Edge case: names appear in tells, room lines ("X is here"), `whoisic` headers and quoted speech; replacing only a `name` field leaves them in the text.
- Required behaviour: the scrubber replaces every registered name, case-insensitively and inside longer words, and every name-shaped token it cannot classify; the output carries codenames only.
- Verify: tests with names in each of those positions, plus a scan of every export folder and committed fixture for any registered name.
- Origin: 2026-11-05_copilot-ai-training-sibling-to-autopilot

### PRIVNAME-02 Real names outlive a fixture swap in comments, test titles, assertions, READMEs and history
- Applies when: code, tests or docs that came from a private or separate repository move into this one, or a fixture of real game text is replaced by invented text.
- Edge case: the fixture files are replaced, but the same real names stay in code comments quoting a log line, test titles and hard-coded assertions, README and doc examples, file names, and in the old commits if history is imported.
- Required behaviour: every file type of the moved folder is scanned (not only fixtures) with the registered names plus the moved project's own names, held in an untracked names file; every hit is replaced by a codename; history is not imported (or is rewritten first); no scan output prints a name.
- Verify: `node scripts/check-private-names.mjs --names <untracked names file>` reports 0 files for the repository, plus a search of test titles and file names for name-shaped tokens; the import is a single commit with no earlier history.
- Origin: 2026-12-16_move-dsl-log-viewer-into-main-repo
