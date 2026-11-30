# Sign-off findings: device pass (11.3)

Found by the owner on the Chaos build of 2026-11-29. Placeholders only; no character names or screenshots with names.

## F1 — The last digit of the timestamp wraps onto a new line (fixed 2026-11-29, confirmed by the owner on the phone 2026-11-30)

- **Seen:** on the Chat screen with timestamps on, the last digit of the seconds sat on a second line.
- **Cause:** amendment A4 gave the time a fixed width, `TIME_WIDTH` 46 px, sized for "HH:MM:SS" at 9 px monospace at 100% font size
  (about 43 px). The phone's system font size is 115% (`settings get system font_scale` = 1.15), which makes the text about 50 px. The tag
  widths (`TAG_COLUMN_WIDTH`, `TAG_SLOT_WIDTH`) had the same flaw.
- **Fix:** `components/chat/ChatRow.tsx` `sideWidths(fontScale)` scales the three side widths by the system font scale (never below the
  100% widths), read from `useWindowDimensions`; `tagExtraWidth` takes the scale too, so the shared text width still holds; the time has
  `numberOfLines={1}`, so at worst it is clipped, never wrapped.
- **Tests:** `components/__tests__/ChatRow-test.tsx` (+2): the widths at 100%, below 100% and at 115% (the time width holds 8 glyphs of
  0.6 em at 9 px), the time on one line in the scaled width, the side column and the tag maxWidth in both layouts, and `tagExtraWidth`
  at 115%. Full suite 197/197 suites, 3325 passed, 3 skipped.
- **Edge case:** classifier INSET-03 added to `docs/standards/edge-cases/mobile-screen-insets.md` (approved by the owner 2026-11-29).

## F2-F9 — Second round on the phone (fixed 2026-11-29, confirmed by the owner on the phone 2026-11-30)

| Id | Seen | Fix | Proof |
|----|------|-----|-------|
| F2 | The language button is hidden on All, which mixes in-character and OOC lines. | Always shown on All, whatever the destination or draft (owner, second decision 2026-11-29; the first fix hid it once OOC was chosen). (`ChatComposer.tsx` `showLanguage`) | `ChatComposer-language-test.tsx`: on All with nothing chosen, with OOC chosen and with an unknown `/word`; hidden on the OOC tab |
| F3 | The language button should be right-aligned. | `marginLeft: 'auto'`: the trailing end of the chip row. In line with HIG and Material: leading controls say where the message goes (chip, lock), a trailing one acts on something else (the character). | same file: the style |
| F4 | The language button should have an icon. | The `translate` icon before the label, dimmed with the button; decorative for screen readers. | same file: icon name and both colours |
| F5 | Chat settings scroll with no sign there is more below. | `persistentScrollbar` and a "More below ▾" row above Done while content is below the fold; it scrolls to the end. | `ChatSettingsSheet-test.tsx`: shown until the end is in view, scrolls on tap, absent when all fits |
| F6 | The preview colours do not match the channel colours. | Preview rows are built with each channel's current colour (`previewMessages`, `getChannelColor`), re-read when the colours change. | same file: SGR of the given colour, plain without one, the observed colour used |
| F7 | The Thaxanos reason should name both groups. | "For Thaxanos and Wargar members." (the code and the web client spell it Thaxanos; the owner wrote Thaxonos, the code spelling is kept). | `chat-membership-test.ts`, `ChatComposer-test.tsx` |
| F8 | "Needs a kingdom" could be clearer. | One pattern for every reason: "For clan members.", "For kingdom members.", as Shalonesti already read. | same tests |
| F9 | Already on Clan, typing `clan` says "Send switches to Clan" although nothing would change. | Send stays off: "Already sending to Clan. Type a message after clan to send it."; another channel, or Tell with another recipient, still switches. | `ChatComposer-test.tsx` (3 cases) |

Checks: typecheck OK · lint clean on the changed files · full suite 197/197 suites, 3335 passed, 3 skipped · coverage 100% statements and
branches for `ChatComposer.tsx`, `LanguageSelector.tsx`, `ChatSettingsSheet.tsx`, `chat-membership.ts`.
The tech plan's W1 After diagram still says "e.g. Needs a clan" (kept as planned); the doc's copy reads "For clan members".

## F10 — The message box placeholder was unclear (fixed 2026-11-29, confirmed by the owner on the phone 2026-11-30)

- **Seen:** "Message or channel command": jargon, and the short form drops the channel.
- **Fix (owner's wording):** Unlocked "Message <name> or type a channel first", Locked "Message <name>, sent as typed", both "Message <name>"
  when that does not fit (`ChatComposer.tsx`). This replaces the proposal's placeholder wording. `placeholderFits` now counts the system font
  scale (INSET-03): it estimated at 100%, so at 115% the long form could be chosen and clipped.
- **Tests:** `ChatComposer-test.tsx`: both modes, long and short, not measured yet, Tell with and without a name, and 115% font size.

Second build (F1-F10) installed on the owner's phone 2026-11-29 (`adb install -r`, Success); confirmed by the owner on 2026-11-30.
Report: in Unlocked mode the owner could not send a tell to a recipient; not reproduced in code or tests. Closed 2026-11-29: the owner cannot reproduce it either; no cause found, no change made.

## F11 — Chat settings jumps up and down every other frame (fixed 2026-11-29, confirmed by the owner on the phone)

- **Seen:** on the second build (F1-F10) the Chat settings sheet alternated between two heights.
- **Cause (from the code; not reproduced, Jest has no layout engine):** the scroll area had `maxHeight: '80%'` of a sheet whose height comes
  from that scroll area (added in Phase 8), and the F5 "More below" row was inside the same layout: shown from the measured heights, it
  changed them.
- **F5 corrected:** the same 80% rule is the likely reason the sheet scrolled at all; F5 was treated as a missing cue only.
- **Fix:** the sheet is limited to 90% of the window, the scroll area shrinks into it, and the cue is an absolutely positioned overlay.
- **Tests:** `ChatSettingsSheet-test.tsx` (+2), both failing on the old code. They check the styles, not the layout: the owner's phone is
  the proof.

Third build (F1-F11) sent to the owner's phone 2026-11-29 (adb install -r); F11 confirmed fixed by the owner on 2026-11-29.

## F12 — The help text under the message box pushes the box up (fixed 2026-11-29, confirmed by the owner on the phone)

- **Seen:** the box shifts every time the line under it appears, also while typing a channel word.
- **Owner decision:** the floating strip, after a mockup of today, the strip and a reserved line.
- **Fix:** a valid channel word says nothing; an empty box gives its reason as the placeholder; anything else is an absolutely positioned
  strip over the bottom of the history; Jump to Latest is lifted above it. F9 changed with it: a word for the channel already chosen is
  quiet until Send is tapped. A `/word` that can still become valid (`/c`, `/spe`) is quiet until a space; one that cannot (`/zzz`) says so
  at once. Replaces the F21 neutral placeholder and the hint line of COMPOSE-03.
- **Tests:** `ChatComposer-test.tsx` (+9, 6 updated), `ChatScreen-test.tsx` (+1). They check styles and state, not a real layout.

Fourth build (F1-F12) installed on the owner's phone 2026-11-29 (adb install -r, Success); F12 check by the owner pending.

## F13 — Partial channel words without a slash are not recognised (fixed 2026-11-29, confirmed by the owner on the phone 2026-11-30)

- **Seen:** `cg` and `cgossip` work, the words in between do not; the same for other channels. The game matches the start of a command, but
  wants at least `gos` for Gossip and `new` for Newbie.
- **Fix:** a bare word counts with at least 3 letters that only one target starts with, once a space follows. This changes the earlier owner
  decision "bare words match exact shortcuts only". With a slash nothing changed: any unique start works, `/go` and `/ne` included. A first version
  refused those two; the owner pointed out that the slash never reaches the game, so it was taken out again.
- **Not as in the game, by choice (for the owner to confirm):** one and two letters stay text without a slash, because "k thanks" would go to
  Kingdom, "as I said" to Ask, "an apple" to Answer, "r u there" to Radio. At 3 or more letters the ordinary words left are kin, blood and rad.
- **Second round (owner, all channels checked letter by letter):** only `kingdom` and `okingdom` were missing; added as words for Kingdom and OOC
  Kingdom (the app still sends `king` and `oking`). A test now walks every channel word.
- **Tests:** `chat-channels-test.ts` (+7), `ChatComposer-test.tsx` (+4).

## F14 — The Send button changes width between Send and Switch (fixed 2026-11-29, confirmed by the owner on the phone)

- **Fix:** a hidden "Switch" label sizes the button, so it has one width at any font size.
- **Tests:** `ChatComposer-test.tsx` (+1; styles, not a real layout).

Fifth build (F1-F14) installed on the owner's phone 2026-11-29 (adb install -r, Success); F12-F14 check by the owner pending.

## F15 — SwiftKey's send key says a partial channel word instead of switching (fixed 2026-11-29, confirmed by the owner on the phone)

- **Seen:** on Say, `cgos` previews Switch and the Switch button works; SwiftKey's send key said "cgos".
- **Also seen (same build):** typing the space first does not help with SwiftKey's key.
- **Cause (from the code):** F13 read a partial word only when a space followed, and both send paths run the same code, so the draft had no
  space when the key was pressed. Likely SwiftKey removed its own added space; not observed directly.
- **Fix:** a partial word alone switches on Send, with or without the space, and is never sent as a message. Cost: "kin", "blood" or "rad" alone
  also switch; Locked sends them.
- **Tests:** `ChatComposer-test.tsx` (+4); the SwiftKey order of events fails on the old code.

Sixth build (F1-F15) installed on the owner's phone 2026-11-29 (adb install -r, Success); F12-F15 check by the owner pending.

## F16 — The preview of a channel word comes and goes while it is typed (fixed 2026-11-29, confirmed by the owner on the phone 2026-11-30)

- **Seen:** on Say, `cg` and `cgossip` preview, `cgo` to `cgossi` do not; `new` does, `newb` does not.
- **Cause:** F13 previewed a partial word only once a space followed.
- **Fix:** a partial word that goes on from a whole one previews at once; any other (`whi`) after a 300 ms pause and then through more letters.
  Typing on through "that" or "should" shows nothing.
- **Tests:** `chat-channels-test.ts`, `ChatComposer-test.tsx` (+4).

Seventh build (F1-F16) installed on the owner's phone 2026-11-29 (adb install -r, Success); F12 and F14 confirmed by the owner; F13 needs more work (Kingdom, OOC Kingdom); F16 check pending.

Eighth build (F1-F16, with kingdom and okingdom) installed on the owner's phone 2026-11-29 (adb install -r, Success); F13 and F16 check by the owner pending.

## F17 — The disabled language button is cut off ("Speaking langua...") (fixed 2026-11-29, confirmed by the owner on the phone 2026-11-30)

- **Fix:** it says "Language" while the language is not known; the screen-reader label says "Speaking language: unknown".
- **Tests:** `ChatComposer-language-test.tsx` (+1, 3 updated). Widths are not measured in tests.

Ninth build (F1-F17, Alt+L, Conclave) installed on the owner's phone 2026-11-30 (adb install -r, Success); F13 and F16 confirmed by the owner; F17 and Alt+L confirmed by the owner, Conclave needs a member.
