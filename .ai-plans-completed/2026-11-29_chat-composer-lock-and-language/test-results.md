# Test results: Chat composer destination lock and spoken-language support

## Baseline (2026-11-29)
Repository: ShatteredArchive-Mobile-Apps `feature/responsive-channel-chat` @ d332842 (plus the uncommitted Chaos files, unrelated).
- `pnpm --dir dsl-client test --runInBand` -> 188/188 suites, 3154 passed, 3 skipped, 0 failed.
- `pnpm --dir dsl-client exec tsc --noEmit` -> 0 errors.
- `pnpm --dir dsl-client lint` -> 0 errors (307 warnings).
Green: Phase 1 may start.

## Phase 1 — The in-game flag and the quit-to-menu line (2026-11-29)
Commands: `pnpm --dir dsl-client test --runInBand` · `pnpm --dir dsl-client exec tsc --noEmit` · `pnpm --dir dsl-client lint` ·
`pnpm --dir dsl-client exec eslint features/chat/chat-session.ts features/connection/session-gate.ts features/scripts/script-engine.ts` ·
`pnpm --dir dsl-client exec jest --runInBand --coverage --collectCoverageFrom=features/chat/chat-session.ts --collectCoverageFrom=features/connection/session-gate.ts <the three test files>`
Results: typecheck OK · lint 0 errors (307 warnings, unchanged) · eslint on the changed files 0 errors · full suite 189/189 suites, 3166 passed,
3 skipped (as baseline), 0 failed · coverage `chat-session.ts` 100/100/100/100, `session-gate.ts` 100/100/100/100.
Tests added/updated:
- `features/chat/__tests__/chat-session-test.ts` (new, 4): the line plain, coloured, indented, with CRLF and with a code inside; not when
  quoted in chat or with more text; the per-line pre-test skips stripping for lines without "Alas" (spy proven live); the detector takes
  only the incoming line.
- `features/connection/__tests__/session-gate-test.ts` (+6): false at the menu on the first connect while the gate is live; set by game data,
  cleared by the quit line with the gate still live; cleared by a drop and by a new connection; ignored while down and for a late packet;
  listeners once per change and after unsubscribe; one failing listener does not stop the others.
- `features/scripts/__tests__/script-engine-session-events-test.ts` (+2): the quit line through `processIncomingLine` clears the flag and
  the character, keeps the gate live and returns the line; a quoted sentence does not. Fails with the hook disabled (checked by mutation).
Edge cases covered: R1 (CONNLIFE-04) the flag false at the menu, set by data, cleared by the line; R2 (CONNLIFE-02) cleared on drop and new
connection; R3 (CONNLIFE-01) ignored while down and for a late packet; R19 (ANSI-02) coloured lines via the existing strip; R21 placeholder
names in fixtures; E1 the quoted sentence; E2 the constant pre-test; E12 the detector reads game output only.
Classifiers proposed / approved and added / declined: none in this phase (CONNLIFE-04, COMPOSE-06, CMDTPL-03 added at planning).
API: none in this phase. Incremental screenshots: none (no UI in this phase).
Docs: `MOB: docs/features/scripts-plugins.md` (the in-game flag and the quit line); indexes `MOB: dsl-client/features/connection/.annotated`,
`features/scripts/.annotated`, `features/chat/.annotated` (new entry), `features/connection/__tests__/.annotated`, `features/scripts/__tests__/.annotated`.
No end-user effect: nothing reads the flag until Phase 2.
Doc impact (mobile repo):
- `MOB: docs/features/autopilot.md`, `MOB: docs/features/chat.md`, `MOB: docs/reference/mobile.md` <- `script-engine.ts`: checked, still
  accurate: they describe the raw-data event, chat capture and the engine API, none of which changed; the quit check runs before them and
  only touches the session gate.
- `MOB: CLAUDE.md`, `MOB: docs/development.md`, `MOB: docs/native-customizations.md`, `MOB: docs/playstore/release-prep.md`,
  `MOB: docs/store-submission.md`, and the indexes of `./`, `dsl-client/android/app/`, `dsl-client/features/auth/`, `dsl-client/plugins/`,
  `scripts/`: unrelated change: the uncommitted Chaos edition files (never committed, owner's rule).
Skipped verification: none.
- `MOB:` repo root index: unrelated change: only the Chaos files, `.gitattributes` and the PR notes changed there, none from this item.

## Phase 2 — Chat sends only while a character is in the game (2026-11-29)
Commands: as Phase 1, plus `pnpm --dir dsl-client exec jest --runInBand --coverage --collectCoverageFrom=components/chat/ChatComposer.tsx components/__tests__/ChatComposer components/__tests__/ChatScreen`
Results: typecheck OK · lint 0 errors (309 warnings: +2, both `import/first` on the new session-gate import in the two test files, the same
rule every import after their `jest.mock` calls already hits) · full suite 189/189 suites, 3171 passed, 3 skipped, 0 failed · coverage
`ChatComposer.tsx` 100/100/100/100.
Tests added/updated:
- `components/__tests__/ChatComposer-test.tsx`: `beforeEach` puts a character in the game; new describe "at the main menu of the game"
  (4): Send off with "Log in to a character to chat.", the keyboard's send key refused, the draft kept; sends after `sessionInGame` and stops
  again on `sessionLeftGame`; "Not connected." comes first without a connection; a shortcut still switches at the menu.
- `components/__tests__/ChatScreen-test.tsx`: `beforeEach` puts a character in the game; new test: the screen follows the flag in and out,
  the draft stays.
- Mutation check: with `inGame` removed from `canSend`, the 3 gate-dependent tests fail (the "Not connected" and Switch tests stay green,
  as they should).
Edge cases covered: R1 (CONNLIFE-04) Send off at the menu, on after login, off after the quit line; R9 (COMPOSE-03) the reason line and
its order after "Not connected."; E3 a connection without game data (no GMCP) keeps Send off with the reason (the first test's state);
E4 Switch allowed at the menu.
Classifiers proposed / approved and added / declined: none.
API: none in this phase. Incremental screenshots: none; 2.3 (the phone check) deferred to the single device pass in 11.3.
Docs: `MOB: docs/features/chat.md` (Composer: the in-game rule); end-user: the Help screen's Chat section (`MOB: dsl-client/app/(tabs)/explore.tsx`:
"Chat works only while you are logged in to a character"); indexes `MOB: dsl-client/components/chat/.annotated`,
`MOB: dsl-client/components/__tests__/.annotated`.
Skipped verification: the device check (2.3), deferred to 11.3.

## Phase 3 — Character membership from login_data (2026-11-29)
Commands: as Phase 1, plus `pnpm --dir dsl-client exec jest --runInBand --coverage --collectCoverageFrom=features/chat/chat-membership.ts features/chat/__tests__/chat-membership`
Results: typecheck OK · lint 0 errors (309 warnings, unchanged) · eslint on the changed files 0 errors · full suite 190/190 suites, 3183 passed,
3 skipped, 0 failed · coverage `chat-membership.ts` 100/100/100/100.
Tests added/updated:
- `features/chat/__tests__/chat-membership-test.ts` (new, 12): the two real `login_data` shapes (names replaced) read as clan only and kingdom
  only; a missing name, a false flag, a blank name and bad payloads read as none; unknown until login data; forgotten on the quit line and
  on a drop; a second login replaces the first; listeners only on a change and not after unsubscribe; tracking starts once; every other
  channel open (known or unknown); unknown blocks nothing; Clan/OOC Clan need a clan and Kingdom/OOC Kingdom a kingdom; Shalonesti open to its
  kingdom or the shalonesti clan in any case; Thaxanos open to its kingdom or the Wargar clan.
- `features/connection/__tests__/connection-manager-session-end-test.ts`: `trackMembership` starts at the manager's `init`.
Edge cases covered: R2 (CONNLIFE-02) and R5 (PORT-03) cleared on quit and drop, replaced by the next login; R21, R25 (PRIVNAME-01,
TESTENV-02) the fixtures are the owner's samples with the names replaced; E5 unknown blocks nothing; E6 case and absent fields.
Classifiers proposed / approved and added / declined: none.
API: none in this phase. Incremental screenshots: none (no UI in this phase).
Docs: `MOB: docs/features/chat.md` (Channels: membership); indexes `MOB: dsl-client/features/chat/.annotated` (new entry),
`MOB: dsl-client/features/connection/.annotated`, `MOB: dsl-client/features/connection/__tests__/.annotated`. No end-user effect yet:
nothing uses the store until Phase 4.
Plan deviation: A1 (the rules live in `chat-membership.ts`; tracking starts in `connection-manager.ts` `init`).
Skipped verification: none.
- `MOB: docs/features/background-connection.md` <- `connection-manager.ts`: checked, still accurate: it covers the keepalive, the redundant-connect guard and background behaviour; the new `trackMembership()` call in `init` does not touch them.

## Phase 4 — Unusable channels: disabled with the reason (2026-11-29)
Commands: as Phase 1, plus `pnpm --dir dsl-client exec jest --runInBand --coverage --collectCoverageFrom=components/chat/ChatComposer.tsx --collectCoverageFrom=components/chat/DestinationPicker.tsx components/__tests__/ChatComposer components/__tests__/ChatScreen`
Results: typecheck OK · lint 0 errors (312 warnings: +3, `import/first` on the three new imports in `ChatComposer-test.tsx`, the rule every
import after its `jest.mock` calls hits) · full suite 190/190 suites, 3188 passed, 3 skipped, 0 failed · coverage `ChatComposer.tsx` and
`DestinationPicker.tsx` 100/100/100/100.
Tests added/updated (`components/__tests__/ChatComposer-test.tsx`):
- New describe "channels the character cannot use" (5): the six rows disabled with their reasons in the row and the accessibility label for a
  character with no clan or kingdom, open rows unchanged, the dimmed text 4.5:1 on the sheet; membership unknown blocks nothing and a clan
  login opens Clan but not Kingdom; no send and no switch to an unusable channel from the chip or a shortcut, the draft kept; "Log in to a
  character to chat." comes before the membership reason; a permitted channel sends.
- Updated: the picker's current row now also reports `disabled: false` in its accessibility state.
- Mutation check: with the `!unusable` guard removed from `canSend`, the send-and-switch test fails.
Edge cases covered: E5 unknown blocks nothing; E7 the chip, a shortcut and a switch to an unusable channel, the draft kept; R9 the reason
line and its order; R20 (ANSI-03) the disabled text contrast.
Classifiers proposed / approved and added / declined: none.
API: none in this phase. Incremental screenshots: none; 4.4 (the phone check) deferred to the single device pass in 11.3.
Docs: `MOB: docs/features/chat.md` (picker and composer: unusable targets); end-user: the Help screen's Chat section
(`MOB: dsl-client/app/(tabs)/explore.tsx`: what a greyed-out channel means); index `MOB: dsl-client/components/chat/.annotated`.
Skipped verification: the device check (4.4), deferred to 11.3.

## Phase 5 — Unlocked and Locked parsing, and the remembered mode (2026-11-29)
Commands: as Phase 1, plus `pnpm --dir dsl-client exec jest --runInBand --coverage --collectCoverageFrom=components/chat/ChatComposer.tsx --collectCoverageFrom=features/chat/chat-channels.ts --collectCoverageFrom=features/chat/chat-settings-storage.ts <their tests>`
Results: typecheck OK · lint 0 errors (313 warnings: +1, `import/first` on the new settings import in `ChatComposer-test.tsx`) · full suite
190/190 suites, 3205 passed, 3 skipped, 0 failed · coverage `ChatComposer.tsx` 100/100/100/100 (after making `locked` a required parameter: its
default was never used); `chat-channels.ts` 99/98 (line 148, the shortcut-conflict branch, unchanged since the chat redesign);
`chat-settings-storage.ts` 100/97.8 (line 111, the cache fallback, unchanged).
Tests added/updated:
- `features/chat/__tests__/chat-settings-storage-test.ts`: `composerLocked` default false (also for settings stored before it existed),
  written only when true, read strictly, kept through a fresh load; the full-defaults objects gained the field.
- `features/chat/__tests__/chat-channels-test.ts`: `ct` no longer resolves, `gos` is exact Gossip; `exactShortcut` matches exact words in any
  case and never a prefix, an unknown word or nothing.
- `components/__tests__/ChatComposer-test.tsx`: new describe "the examples of the proposal, row by row" (13): every row of the item's table
  in both modes (Hello everyone, cg, /cg, gos, cx, ooc blah with Tell, tell <name> with Clan Gossip, /cx, /recall, cg with nothing after);
  the bare word previewed before the space and dropped when it stops matching; a leading space and `//` (Unlocked one slash, Locked as typed);
  pasted text read like typed text; the placeholder by mode and width. Updated to the new rules: the placeholders (Unlocked wording by
  default), an unknown `/word` now blocks Send, and the old "never parses text without a slash" test now checks bare-word reading.
- `components/__tests__/ChatScreen-test.tsx`: the W2 send test's text no longer starts with a channel word.
Edge cases covered: R8 (COMPOSE-01) the chosen destination kept, a shortcut's target applied only on Send; R10 (COMPOSE-04) placeholder by
mode and width; R12 (COMPOSE-06) preview before Send, Locked unchanged, unknown `/word` blocked; R15 (SETTINGS-01) and R17 (SETTINGS-04, only
`saveChatSettings` writes chat settings, not cloud-synced: checked by search); R16 (SETTINGS-03) the composer reads the lock from the
settings subscription; E8, E9, E10, E11 as above.
Classifiers proposed / approved and added / declined: none.
API: none. Incremental screenshots: none (the lock control and its UI check are Phase 6).
Docs: `MOB: docs/features/chat.md` (channel words: Unlocked and Locked); end-user: the Help screen's Shortcuts paragraph
(`MOB: dsl-client/app/(tabs)/explore.tsx`: words with or without a slash, unknown /word stops Send, sentences starting with a channel word);
the lock itself is described in Phase 6 when its control exists. Indexes `MOB: dsl-client/features/chat/.annotated`,
`MOB: dsl-client/components/chat/.annotated`.
Skipped verification: none.

## Phase 6 — The lock control and shortcut hints (2026-11-29)
Commands: as Phase 1, plus `pnpm --dir dsl-client exec jest --runInBand --coverage --collectCoverageFrom=components/chat/ChatComposer.tsx --collectCoverageFrom=components/chat/DestinationPicker.tsx --collectCoverageFrom=components/chat/ChannelListSheet.tsx --collectCoverageFrom=features/chat/chat-channels.ts <their tests>`
Results: typecheck OK · lint 0 errors (316 warnings: +3, all `import/first` on new imports in the test files; the changed source files have
none) · full suite 190/190 suites, 3213 passed, 3 skipped, 0 failed · coverage `ChatComposer.tsx`, `DestinationPicker.tsx`,
`ChannelListSheet.tsx` 100/100/100/100; `chat-channels.ts` 99/98.5 (line 148, the conflict branch, unchanged).
Tests added/updated:
- `components/__tests__/ChatComposer-test.tsx`: new describe "the lock control and the hints by mode" (5): Unlocked by default, switch role,
  name, state and action hint, 48 dp target and reserved width, the open padlock; locking saves the choice, changes label, state, hint, icon
  and fill, and recomputes an open draft at once (`cg ready` moves from Clan Gossip to OOC and back, text unchanged); both label colours
  4.5:1; the picker shows `cg`/`gos`, the same words dimmed with "Shortcuts work when unlocked." while Locked and "works when unlocked" in the
  accessibility label, dimmed text at least 3:1 and the note 4.5:1; the chip's accessibility hint by mode. Updated to the new hint wording
  (bare words, no slash) and the picker's row helper excludes the new hint and reason elements.
- `components/__tests__/ChannelListSheet-test.tsx`: new test: bare words, dimmed with the note and "works when unlocked" while Locked; updated
  labels to bare words and the help text to "(cg hello)".
- `features/chat/__tests__/chat-channels-test.ts`: `displayShortcut` words, and every display word is an exact shortcut of its own target.
Edge cases covered: R8 (COMPOSE-01) the draft kept across a lock change; R12 (COMPOSE-06) the preview moves with the mode; R16 (SETTINGS-03)
the composer and the lists follow the settings subscription; R20 (ANSI-03) label, note and dimmed-hint contrast; R27 (TH-03) both states
styled; E17 the mid-draft toggle recomputes without a dialog.
Classifiers proposed / approved and added / declined: none.
API: none. Incremental screenshots: none; 6.5 (the phone check) deferred to the single device pass in 11.3.
Docs: `MOB: docs/features/chat.md` (the lock, the shortcut hints); `MOB: docs/reference/mobile.md` (composer row, settings, `chat:settings`
shape); end-user: the Help screen's Shortcuts paragraph (`MOB: dsl-client/app/(tabs)/explore.tsx`: how to lock, greyed hints, remembered);
indexes `MOB: dsl-client/components/chat/.annotated`, `MOB: dsl-client/features/chat/.annotated`.
Skipped verification: the device check (6.5), deferred to 11.3.

## Phase 7 — Game facts for spoken language (2026-11-29)
Doc-only phase: facts recorded in item.md (Game facts): GMCP `language` values, bare `speak` output, the success, refused and purchase lines, own and other players' tagged lines and the tag order, the language channels, and that GMCP `char_data` follows a successful `speak`. Checked against `SA: apps/game-client/src/features/chat/strict-chat-classifier.ts:52-57` and the mobile classifier. Signed off by the owner. Skipped verification: doc-only.

## Phase 8 — Spoken-language labels on incoming messages (2026-11-29, amended by A3, A4, A5)
Commands: as Phase 1, plus `pnpm --dir dsl-client exec jest --runInBand --coverage --collectCoverageFrom=components/chat/ChatRow.tsx --collectCoverageFrom=components/chat/ChatSettingsSheet.tsx --collectCoverageFrom=features/chat/chat-language.ts --collectCoverageFrom=features/chat/chat-settings-storage.ts <their tests>`
Results: typecheck OK · lint 0 errors (317 warnings; the changed source files have none) · full suite 192/192 suites, 3253 passed,
3 skipped, 0 failed · coverage `ChatRow.tsx`, `ChatSettingsSheet.tsx`, `chat-language.ts` 100/100/100/100; `chat-settings-storage.ts`
100/97.9 (line 119, the cache fallback, unchanged since the chat redesign).
Tests added/updated:
- `features/chat/__tests__/chat-language-test.ts` (new, 23): the owner's line shapes (gossip, clan gossip, clans, yells, says softly,
  shouts, own say, directed say, voice plus target, an apostrophe in the name) read as their language; the exact tag position; a coloured
  line; a parenthesis in the message, a `(to ...)` tag alone, Common, untagged and unknown-language speech give none; only the language
  channels are read; the inline tag drawn in the grey with the line's colour restored after it (palette and true colour); the tag and
  its space removed with escape sequences kept; the colour converter's two forms and its refusal of others; a stray closing bracket.
- `components/__tests__/ChatRow-test.tsx` (new, 10): In the message keeps the tag in neutral grey and no side tag; untagged and
  non-language lines unchanged; As a tag removes it from the line and puts a static "in <language>" tag above the time (portrait, word
  wrap) or beside it on one line (wide); alone with timestamps off; nothing at the side of untagged rows without timestamps; fixed time
  width; the tag has no outline and no role and reads 4.5:1; `tagExtraWidth` for every arrangement; tagged and untagged rows report the same
  width; a tagged row wraps to the narrower column count.
- `components/__tests__/ChatSettingsSheet-test.tsx` (+5): the Spoken language radio pair (In the message checked by default, 44 dp); choosing
  As a tag saves it and redraws the preview (tags in, the language leaves the line, `(to ...)` stays); the preview follows Show timestamps;
  the scroll indicator; the preview measures its width and ignores jitter.
- `features/chat/__tests__/chat-settings-storage-test.ts` (+2 and the defaults): `spokenLanguage` inline by default (also for older stored
  settings), stored only as `tag`, read strictly.
Edge cases covered: E13 a parenthesis in the message; E14 Common, untagged and unknown-language speech; R20 (ANSI-03) the tag 4.5:1, the
inline grey 8:1; R21 (PRIVNAME-01) placeholder names in fixtures and the preview; TH-01 the sheet's scroll indicator; the shared-width
loop (the badge's lesson) covered by the reported-width test.
Classifiers proposed / approved and added / declined: none.
API: none. Incremental screenshots: none; 8.4 (the phone check) deferred to the single device pass in 11.3.
Docs: `MOB: docs/features/chat.md` (Rows, Spoken language); `MOB: docs/reference/mobile.md` (`ChatRow` row, the sheet row, the setting and
the `chat:settings` shape); end-user: the Help screen's Chat settings paragraph (`MOB: dsl-client/app/(tabs)/explore.tsx`); indexes
`MOB: dsl-client/components/chat/.annotated` (ChatRow new), `MOB: dsl-client/features/chat/.annotated` (chat-language new),
`MOB: dsl-client/app/(tabs)/.annotated`, `MOB: dsl-client/components/__tests__/.annotated`.
- `MOB: docs/reference/game-client.md` <- `ChatSettingsSheet.tsx`: checked, still accurate: it names the sheet only for the unread-dot setting
  and points to `docs/features/chat.md` for the rest.
Plan deviations: A3, A4 (the setting, the tag, the wide arrangement), A5 (the row moved to `components/chat/ChatRow.tsx`; the sheet changed).
Skipped verification: the device check (8.4), deferred to 11.3.

## Phase 9 — The speaking-language store (2026-11-29, amended by A2, A6)
Commands: as Phase 1, plus `pnpm --dir dsl-client exec jest --runInBand --coverage --collectCoverageFrom=features/chat/speaking-language-store.ts --collectCoverageFrom=utils/sha256.ts features/chat/__tests__/speaking-language-store utils/__tests__/sha256`
Results: typecheck OK · lint 0 errors (317 warnings; the new files have none; the three shown for `script-engine.ts` are older lines) · full
suite 194/194 suites, 3288 passed, 3 skipped, 0 failed · coverage `speaking-language-store.ts` 99.4/100/100/100, `sha256.ts` 100/100/100/100.
Tests added/updated:
- `utils/__tests__/sha256-test.ts` (new, 5): the standard vectors, a 1000-character input and UTF-8 text (reference values from Node crypto).
- `features/chat/__tests__/speaking-language-store-test.ts` (new, 30): display names; the `speak` list with two-word names and an unknown word;
  the current language from GMCP (also the engine's lowercase word) and from both game lines; a GMCP update without a language ignored;
  forgotten on quit and on a drop; listeners; a pending change confirmed by the line or by GMCP, the time-out keeping the last confirmed
  language, a newer change replacing a waiting one, dropped with its time-out on a disconnect; the refusal removing a pending language and
  ignoring a typed one, also for a language not on the list; the full list kept with the current language; learning from your own tagged
  speech only (and not twice, and not from a `(to ...)` line without a language); the purchase line only for the logged-in character; the
  per-line pre-test; stored under the hash with no name in key or value, read back on the next login, two characters apart, merged with what
  was learned before the load (and listed once), a damaged or non-list value read as never fetched, a load for a replaced login ignored, a
  refused write or read survived; tracking starts once and a login without a name stores nothing.
- `features/connection/__tests__/connection-manager-session-end-test.ts`: `trackSpeakingLanguage` starts at the manager's `init`.
Bugs the tests caught before shipping: the refusal line ("You don't know that language.") was skipped by the per-line pre-test, so R-b could
never fire (the pre-test now also checks "language"); one confirmation notified listeners twice (now one update).
Edge cases covered: R2 (CONNLIFE-02), R4 (CONNLIFE-03, the key from the login payload), R5 (PORT-03), R6 (PORT-01, the real `char_data`
shape), R7 (PORT-02, load before write), R18 (SETTINGS-06, null versus empty), R21 (PRIVNAME-01, hashed key, no name stored), E15 (the
lowercase engine word shown capitalised), E17 (the time-out), E19 (another player's purchase), E20 (a wrong entry removed on refusal).
Classifiers proposed / approved and added / declined: none.
API: none. Incremental screenshots: none (no UI in this phase).
Docs: `MOB: docs/features/chat.md` (Speaking language); `MOB: docs/reference/mobile.md` (the `chat:languages:<hash>` key); indexes
`MOB: dsl-client/features/chat/.annotated` (new entry), `MOB: dsl-client/utils/.annotated` (new entry), `MOB: dsl-client/utils/__tests__/.annotated`,
`MOB: dsl-client/features/scripts/.annotated`, `MOB: dsl-client/features/connection/.annotated`. No end-user effect yet: the selector is Phase 10.
Plan deviations: A6 (`utils/sha256.ts`; the store started from the manager and fed from the engine).
Skipped verification: none.

## Phase 10 — The language selector and speak (2026-11-29, amended by A7, A9)
Commands: as Phase 1, plus `pnpm --dir dsl-client exec jest --runInBand --coverage --collectCoverageFrom=components/chat/LanguageSelector.tsx
--collectCoverageFrom=components/chat/ChatComposer.tsx --collectCoverageFrom=features/chat/speak-command.ts
--collectCoverageFrom=features/chat/speak-replies.ts components/__tests__/ChatComposer features/chat/__tests__/speak-command`
Results: typecheck OK · lint 0 errors (331 warnings; the new files show only the `import/first` and `require()` warnings every jest.mock test
file has, the three in `script-engine.ts` are older lines) · full suite 196/196 suites, 3315 passed, 3 skipped, 0 failed · coverage
`ChatComposer.tsx` 100/100/100/100, `LanguageSelector.tsx` 100/100/100/100, `speak-command.ts` 100/100/100/100, `speak-replies.ts` 100/100/100/100.
Tests added/updated:
- `features/chat/__tests__/speak-command-test.ts` (new, 10): `speak` and `speak <name>` through `sendProgrammatic` in lowercase, pending set;
  nothing sent for a blank name, a refused line or while disconnected; the two list lines and the one change or refusal line hidden, then
  nothing more; a typed `speak` never hidden; a late reply shown; other lines let through while waiting; the refusal kept and cleared once.
- `components/__tests__/ChatComposer-language-test.tsx` (new, 17): control labels and sheet options; the control on say/gossip and not on OOC
  or with an unknown `/word`; disabled at the main menu; open, Show all (a bare `speak`, busy), pick a two-word language, close, pending
  label; the current language sends nothing; closing by backdrop, Done and back; a language-channel message waits for the change and OOC
  does not, then sends once confirmed; `parseSpeak` / `completeLanguage` (exact word, no bare form, `/spe` untouched, unique prefix,
  ambiguous prefix); `/speak` alone opens the list and sends nothing; `/speak new th` previews and sends `speak new thalosian`, draft
  cleared, destination kept; completion against the known list first; Locked mode; an unknown name sent and its refusal shown until typing;
  not in game / not connected; a refused send keeps the draft.
Edge cases covered: E16 (current language sends nothing), E17 (shown by destination), E18 (waiting send), E21-E24 (`/speak` alone, prefix,
Locked, unknown name), CMDTPL-02 (programmatic path, asserted on the mock), CMDTPL-03 (replies hidden only for app-sent commands), CONNLIFE-04
(disabled at the main menu) — each by the tests named above.
Classifiers proposed / approved and added / declined: none.
API: none in this phase. Incremental screenshots: none (10.6 is the device pass in 11.3; phone shots stay out of the item).
Docs: `MOB: docs/features/chat.md` (selector, sending and hiding `speak`, `/speak`, tests) · `MOB: docs/reference/mobile.md` (`ChatComposer`,
`LanguageSelector`) · Help, `app/(tabs)/explore.tsx` ("Speaking language") · indexes `components/chat/.annotated`, `features/chat/.annotated`,
`features/scripts/.annotated`. Doc impact: 0 unresolved (14 already recorded).
Workflows: W1 unchanged by this phase beyond the waiting send; W4 After amended (A9) for the `/speak` path, now matching the built flow.
Skipped verification: none (10.6 deferred to 11.3, not skipped).

## Phase 12 — Channel keyboard shortcuts (2026-11-29, amended by A10)
Commands: as Phase 1, plus `pnpm --dir dsl-client exec jest --runInBand --coverage --collectCoverageFrom=features/chat/chat-key-shortcuts.ts
features/chat/__tests__/chat-key-shortcuts`; native: `dsl-client/android/gradlew :system-ui:compileReleaseKotlin` (JDK 17).
Results: typecheck OK · lint 0 errors (330 warnings; the changed files show only the `import/first` / `require()` warnings of jest.mock test
files and older lines) · Kotlin compile BUILD SUCCESSFUL · full suite 197/197 suites, 3323 passed, 3 skipped, 0 failed · coverage
`chat-key-shortcuts.ts` 100/100/100/100.
Tests added/updated:
- `features/chat/__tests__/chat-key-shortcuts-test.ts` (new, 7): one step in the swipe order; stops at both ends; the nearest unread channel
  each way, All never counted; nothing with no unread channel that way or for a view not in the order; the listener exists only while
  the Chat tab is focused (added once, removed on blur and on cleanup, present at once when already focused); a key moves the view with
  the latest order and the unread markers and keeps a draft's destination.
- `components/__tests__/ChatScreen-test.tsx` (+1): the screen listens only once the tab is in front, a key moves All to the next view while
  the draft keeps its destination, and unmounting lets go.
Edge cases covered: E25 (JS side: listener only while the Chat tab is in front; native side deferred to 12.6 / 11.3), E26, E27, E28 (COMPOSE-01)
— by the tests above.
Classifiers proposed / approved and added / declined: none.
API: none. Incremental screenshots: none (12.6, the device check, is in 11.3).
Docs: `MOB: docs/features/chat.md` (Channel keys, tests) · Help, `app/(tabs)/explore.tsx` (the Chat keyboard paragraph) · indexes
`features/chat/.annotated` (`chat-key-shortcuts.ts`), `modules/system-ui/.annotated` (new). No player doc of Ctrl+Tab exists to extend.
`MOB: docs/features/play-connection.md` — checked, still accurate: it describes the module's system-bar handling, which this phase did not change.
Doc impact: 0 unresolved after the line above.
Skipped verification: none (12.6 deferred to 11.3, not skipped).

## Phase 11 — Full checks, docs sweep, device pass (2026-11-29, in progress)
11.1: the Phase 12 exit gate ran after the last code change of the plan: typecheck OK · lint 0 errors · 197/197 suites, 3323 passed, 3 skipped ·
coverage 100/100/100/100 for every file this plan added (per-phase records above). Kotlin: `:system-ui:compileReleaseKotlin` OK.
11.2: W1-W4 After diagrams copied to `MOB: docs/features/chat.md` ("Workflows"), W1 and W3 corrected for `/speak` (A11); every backticked
`.ts`/`.tsx`/`.kt` name in the doc exists (the one `apps/game-client/...` path is in the ShatteredArchive repo and exists there).
11.3: Chaos release APK built (`pnpm build:apk:chaos:release`, BUILD SUCCESSFUL); installed on the owner's phone (2026-11-29, adb install -r, Success); owner testing pending.

## Phase 12, extended: Alt+L for the lock (2026-11-30, A12)
Results: typecheck OK, lint 0 errors, Kotlin `:system-ui:compileReleaseKotlin` BUILD SUCCESSFUL, full suite 197/197 suites, 3372 passed, 3 skipped,
coverage `chat-key-shortcuts.ts` 100/100/100/100. Tests: `chat-key-shortcuts-test.ts` (+1): toggles each way and leaves the view, the destination and
the draft alone. The native rules (first press only, no Shift, not the right Alt) have no automated test: device check 12.6, with the next build.

## Conclave (2026-11-30, A13)
Results: typecheck OK, lint 0 errors, full suite 197/197 suites, 3383 passed, 3 skipped. Coverage of the changed code: `chat-membership.ts`,
`chat-display-text.ts`, `ChatComposer.tsx` 100/100/100/100; `chat-channels.ts` line 159 and `chat-classifier.ts` lines 38, 78 and 93 are older.
Tests: `chat-channels-test.ts`, `chat-classifier-test.ts`, `chat-display-text-test.ts`, `chat-language-test.ts`, `chat-membership-test.ts`,
`chat-send-test.ts`, `ChatComposer-test.tsx`. Not verified on a Conclave character.
