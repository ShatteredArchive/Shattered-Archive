---
topic: "ANSI escape sequences and DSL {X colour codes: parsing, storing, converting"
prefix: ANSI
applies-when: "ANSI, SGR, escape sequence, OSC, BEL, bell character, colour codes, DSL {R codes, dslToAnsi, whoisic description, log viewer, colour conversion"
---

### ANSI-01 Colour conversion garbles wrapped or non-normalised sequences, or loses the original
- Applies when: converting between ANSI and DSL colour codes, or storing coloured game text.
- Edge case: logs wrap mid-escape (`ESC[1;31<CRLF>m`); the game sends `1;30` (bold black) and `0;37` while the DSL table uses `90`-`97`; only the converted text is kept, so a wrong mapping is permanent.
- Required behaviour: sequences are rejoined before parsing; both SGR styles are normalised; the raw ANSI is always stored beside the converted text; an unmapped colour passes through as plain text with a flag instead of being dropped.
- Verify: round-trip tests against `DSL_ANSI_COLORS` for every code in both SGR styles, a wrapped-escape fixture, and an unmapped 256-colour code.
- Origin: 2026-11-05_copilot-ai-training-sibling-to-autopilot

### ANSI-02 Stripping the BEL character as noise breaks sequences that end with it
- Applies when: code removes `\x07` (BEL) from game text to hide a stray beep glyph, or converts text that may hold OSC sequences (`ESC ] ... BEL`).
- Edge case: BEL also terminates OSC sequences such as a window-title change (`ESC ]0;Title BEL`). Removing every BEL first leaves an unterminated sequence that a converter prints as garbage or uses to swallow the text after it.
- Required behaviour: remove complete OSC sequences first, then the remaining BEL; the raw text stays stored untouched, because the audio "beep on bell" setting and the classifiers read it.
- Verify: a test that `ESC]0;Title BEL Hello` becomes `Hello`, that a BEL before a speaker name is removed, and that the stored raw line still contains the BEL.
- Origin: 2026-11-20_chat-unread-dots-word-wrap-and-bell-cleanup

### ANSI-03 UI colours taken from the ANSI palette are used without a contrast check
- Applies when: labels, chips, tabs or other interface text take their colour from the ANSI 16-colour palette (channel identities, status colours).
- Edge case: the dark palette entries (blue `#3465a4`, black `#2e3436`, dark magenta) fall below 4.5:1 on a dark surface and the label becomes unreadable; a tinted background lowers the contrast further.
- Required behaviour: every palette-derived text colour reaches at least 4.5:1 against the background it is drawn on (tint included), or uses the bright variant, or neutral text with a coloured marker.
- Verify: a test computes the WCAG contrast ratio of every entry's text colour against its actual background and asserts it is at least 4.5.
- Origin: 2026-11-28_responsive-channel-chat-redesign

### ANSI-04 Game colour codes shown as UI identity colours use a generic ANSI palette instead of the game's own table
- Applies when: interface elements (tabs, badges, chips, labels) take their colour from a game colour code or an ANSI code read from game output.
- Edge case: the code is drawn with a generic terminal palette (`36` → `#06989a`), while players know the game's own colour list (the in-game help: `{c` → `#16a085`), so every shade looks slightly wrong next to the web client's colour preview.
- Required behaviour: map the ANSI code back to its game code and draw identity colours from the game's colour table (`apps/game-client/src/features/library/renderDslColorPreviewHtml.ts` `BASE_COLORS` / `EXTENDED_COLORS`); text inside messages may keep the terminal palette, but the choice is stated.
- Verify: a test maps every base and extended code (and its ANSI form) to the table's colour.
- Origin: 2026-11-28_responsive-channel-chat-redesign (user sign-off pass, finding F5)
