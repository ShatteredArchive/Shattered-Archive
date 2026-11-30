# Test results: Responsive channel-based chat redesign (mobile app)

Repository under test: `ShatteredArchive-Mobile-Apps` (`dsl-client`), `main` @ 206e63f plus this item's working-tree changes.

## Baseline (2026-11-28)

Commands (from `ShatteredArchive-Mobile-Apps/`):
- `pnpm --dir dsl-client exec tsc --noEmit` -> exit 0. The first run synced `dsl-client/node_modules` to the existing lockfile (no lockfile change).
- `pnpm --dir dsl-client lint` -> 0 errors, 254 warnings (all already present).
- `pnpm --dir dsl-client test --runInBand` -> **red**: 1 suite failed, 173 passed; 8 failed, 3 skipped, 2877 passed of 2888.
  Failing: `plugins/__tests__/withFmtConstevalFix-test.js` (sdk52 and sdk58 Podfile cases): the plugin left the Podfile unchanged.
  Cause: the four Podfile fixtures were CRLF in the working copy (`git ls-files --eol`: `i/lf w/crlf`, `core.autocrlf=true`), and the plugin
  matches `post_install do |installer|` followed by `\n`.

## Phase 0 — Green baseline: config-plugin fixtures keep LF on Windows (2026-11-28)

Commands: as Baseline, plus `pnpm --dir dsl-client test --runInBand plugins`.
Results: typecheck OK · lint 0 errors (254 warnings, unchanged) · plugin tests 111/111 · full suite: 174/174 suites, 2885 passed, 3 skipped, 0 failed.
Change: `MOB: .gitattributes` (new) `dsl-client/plugins/__tests__/fixtures/** text eol=lf`; the four Podfile fixtures re-checked out (`i/lf w/lf`).
Tests added/updated: none (existing suite is the proof).
Edge cases covered: none (not part of the chat work).
Classifiers proposed / approved / declined: none.
API: none. Incremental screenshots: none.
Docs: the reason is recorded in the `.gitattributes` comment; no end-user effect (test fixtures only).
Skipped verification: none.

## Phase 1 — Channel registry, ANSI channel colors and shout (2026-11-28, exit gate pending the UI check)

Commands (from `ShatteredArchive-Mobile-Apps/dsl-client/`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test --runInBand` ·
`pnpm test --runInBand --coverage --collectCoverageFrom=<each Phase 1 file> features/chat utils/__tests__/AnsiParser components/__tests__/ChatScreen`.
Results: typecheck OK · lint 0 errors, 255 warnings (baseline 254; the one new warning is `import/first` on the added import in
`components/__tests__/ChatScreen-test.tsx`, which sits after the file's `jest.mock` calls like the file's other imports) · tests 176/176 suites,
2930 passed, 3 skipped (as baseline), 0 failed · coverage: `chat-channels.ts` 100/100/100/100, `chat-channel-colors.ts` 100/100/100/100,
`chat-store.ts` 100/100/100/100, `chat-classifier.ts` 93.5 stmts / 96 branches (uncovered lines 38, 71, 86, 92 are older code), `AnsiParser.ts`
91 / 81.7 (uncovered line 80 is older code), `app/(tabs)/chat.tsx` 92.4 / 69.8 (uncovered lines 39, 102, 112, 146, 234-236 are older code; the
new badge lines 52-56 and 84 are covered).
Note: a direct `pnpm exec eslint` on the changed files also reports `react-hooks/set-state-in-effect` at `features/chat/chat-store.ts:57`
(`useChatMessages`, unchanged by this phase); the project's `lint` script does not report it. Recorded, not changed.
Tests added/updated: `features/chat/__tests__/chat-channels-test.ts` (new, 14), `features/chat/__tests__/chat-channel-colors-test.ts` (new, 13),
`chat-classifier-test.ts` (+7 shout cases), `utils/__tests__/AnsiParser-test.ts` (+8), `components/__tests__/ChatScreen-test.tsx` (+5 badge cases).
Edge cases covered: R4/ANSI-03 (every starting colour and all 16 palette entries reach 4.5:1 through `channelTextColor`; a dark 256-colour
sample is lightened; screen test: blue badge drawn light blue) · R17/PORT-01 (the web's shout lines with placeholder speakers, the taunt line
not shout) · R25/ANSI-01 (colours inside a message kept) · R26/R28 (hand-written fixtures, placeholder speakers) · E14 (colours fed per line
from the store, cleared with the list) · E17 (verb colour wins over speaker colour) · E18 (no colour keeps the last, then the starting colour,
then neutral) · E19 (own lines and unclassified lines ignored) · E20 (256 and true colour resolved).
Classifiers proposed / approved / declined: none.
API: none in this phase.
Incremental screenshots: none yet (1.7 open, see below).
Docs: `MOB: dsl-client/features/chat/.annotated` (chat-classifier, chat-channels, chat-channel-colors, chat-store), `MOB: dsl-client/utils/.annotated`,
`MOB: dsl-client/app/(tabs)/.annotated` (`/chat.tsx`), `MOB: dsl-client/components/__tests__/.annotated` (new `/ChatScreen-test.tsx` entry),
`MOB: dsl-client/utils/__tests__/.annotated`, `MOB: docs/features/play-connection.md` (AnsiParser exports), `MOB: docs/reference/mobile.md`
(`features/chat/` list). End-user: badge colours change to the game's own channel colours; no help text needed (labels unchanged).
Doc impact (`node scripts/check-doc-impact.mjs "" C:/Users/mfkol/Projects/ShatteredArchive-Mobile-Apps`):
- `MOB: CLAUDE.md` — checked, still accurate: it names `utils/AnsiParser.ts` as the game-output parser, which it still is.
- `MOB: docs/reference/game-client.md` — checked, still accurate: its Chat pane row says mobile has no per-channel tabs, still true after Phase 1.
- `MOB: ./` (repo root) index — checked, nothing to add: the only change there is `.gitattributes` (Phase 0), whose comment records the reason; `PR-keyboard-fullscreen.md`
  and `PR-swiftkey-keyboard-gap.md` are unrelated change: the user's own untracked files.
- `MOB: dsl-client/android/` index — unrelated change: `keystore-chaos.properties` is the user's own untracked file.
- `MOB: dsl-client/components/__tests__/`, `MOB: dsl-client/utils/__tests__/` — updated (entries above).
- Shattered-Archive side (`node scripts/check-doc-impact.mjs "" .`): 0 unresolved.
Incident: during this phase a command of mine ran `git stash` in the mobile repository by mistake; the stash was popped at once (`git stash pop`),
all seven modified files were restored and verified, untracked files were never affected, and the stash list is empty again.
Skipped verification: none; the UI check 1.7 is open.

## Phase 2 — One-line chat send path (2026-11-28)

Commands (from `ShatteredArchive-Mobile-Apps/dsl-client/`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test --runInBand` ·
`pnpm test --runInBand --coverage --collectCoverageFrom=features/chat/chat-send.ts --collectCoverageFrom=features/connection/connection-manager.ts features/chat/__tests__/chat-send-test.ts features/connection/__tests__`.
Results: typecheck OK · lint 0 errors, 255 warnings (unchanged from Phase 1) · tests 177/177 suites, 2952 passed, 3 skipped, 0 failed ·
coverage: `chat-send.ts` 100/100/100/100; `connection-manager.ts` 75.5 stmts overall, the new `sendChatLine` lines all executed (uncovered lines
117-120, 141-149, 179-197, 220, 259-260, 268-273, 421-423 are older code).
Tests added/updated: `features/chat/__tests__/chat-send-test.ts` (new, 18: the 7 literal-text rows, spacing/case/`;` kept, every target
expanded, the two-target channels, empty, unknown/none target, line break, Tell recipient rules, recipient ignored elsewhere, send and refusal);
`features/connection/__tests__/connection-manager-send-test.ts` (+5 `sendChatLine`: `;` kept as one line, no alias/prefix, line break refused,
disconnected before and after a connection, `command-sent` once).
Edge cases covered: R1/CMDTPL-02 (one socket line byte for byte with `;`, `~` and `#3`; no `processUserInput`; line break refused) · R2/CMDTPL-01
(every target through `buildChatCommand`) · E1 (blank body) · E2/E3 (no or unknown target refused) · E4 (Tell recipient: missing, two words, `;`,
trimmed) · E5 (disconnected: nothing queued) · E7 (the literal-text table) · E21 (Ask, Answer, Shalonesti, Thaxanos each send their own command).
Classifiers proposed / approved / declined: none.
API: none (no endpoint). Incremental screenshots: none (no UI in this phase).
Docs: new `MOB: docs/features/chat.md` (channels, colours, send path, the W2 After diagram as built); `MOB: docs/features/.ai-context`;
`MOB: docs/features/autopilot.md` (Sending: the third send); `MOB: dsl-client/features/connection/.annotated` (`sendChatLine`);
`MOB: dsl-client/features/connection/__tests__/.annotated` (new `/connection-manager-send-test.ts` entry); `MOB: dsl-client/features/chat/.annotated`
(`/chat-send.ts`). End-user: no user-visible effect yet (nothing in the app calls the send path until Phase 4).
Doc impact:
- `MOB: docs/features/background-connection.md` — checked, still accurate: it names `connection-manager.ts` for the redundant-connect guard and
  the background keepalive, neither of which changed.
Workflow W2: the After diagram matches what was built (`buildChatCommand` refusals, `sendChatLine` refusing only disconnected and line break, one
raw line, `command-sent`); copied into `MOB: docs/features/chat.md`. The composer steps of the diagram arrive in Phase 4.
Skipped verification: none.

## Phase 3 — Channel visibility settings and the chat view store (2026-11-28)

Commands (from `ShatteredArchive-Mobile-Apps/dsl-client/`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test --runInBand` ·
`pnpm test --runInBand --coverage --collectCoverageFrom=features/chat/chat-view-store.ts --collectCoverageFrom=features/chat/chat-settings-storage.ts --collectCoverageFrom=features/chat/chat-store.ts features/chat`.
Results: typecheck OK · lint 0 errors, 255 warnings (unchanged) · tests 178/178 suites, 2976 passed, 3 skipped, 0 failed (before the hook test was
added; the view-store suite then ran 18/18) · coverage: `chat-view-store.ts` 100 stmts / 97.3 branches (line 83: a channel with no send target,
which no registry channel is), `chat-settings-storage.ts` 100 / 97 (line 93: the older `cache ?? DEFAULT` in `notify`, now unreachable because a
save loads first), `chat-store.ts` 100/100.
Tests added/updated: `features/chat/__tests__/chat-settings-storage-test.ts` (2 updated for the new defaults, +7: empty lists not written, strict
read, strict save, round trip of all four fields, early save keeps stored values, fresh lists, unreadable storage);
`features/chat/__tests__/chat-view-store-test.ts` (new, 18).
Edge cases covered: R3/COMPOSE-01 (view change with a draft keeps the destination; incoming lines change nothing; explicit pick moves it) ·
R11/SETTINGS-01, R12/SETTINGS-02 (empty lists not stored) · R14/SETTINGS-04 (strict read on load and save) · R15/SETTINGS-07 (round trip) ·
R16/PORT-02 (save before load keeps the stored `unreadDot`) · R18/PORT-03/CONNLIFE-02 (session end clears only the recipient) · R20/LIVESTRM-01 (no
message copies held; unsubscribed listeners and an unmounted hook get no updates) · E2 (All keeps the destination, none when never set) · E3 (a
target that does not exist is ignored) · E6 (discovery in registry order, never auto-selected, own echo reveals a channel) · E14 (one O(1) update
per line) · E21 (two-target channels not guessed; last used remembered).
Deviation: `resetSessionGate` drops every session listener (test-only helper); the view-store test ends the session with `sessionEnded()` instead,
noted in `features/chat/.annotated`.
Classifiers proposed / approved / declined: none.
API: none. Incremental screenshots: none (no UI in this phase).
Docs: `MOB: docs/features/chat.md` (view state and settings, the W3 After diagram); `MOB: docs/reference/mobile.md` (`features/chat/` list,
`chat:settings` shape); `MOB: dsl-client/features/chat/.annotated` (`/chat-view-store.ts`, settings, store); `MOB: dsl-client/features/chat/.ai-context`.
End-user: no user-visible effect yet (the screen uses the store from Phase 4).
Doc impact: 0 unresolved (against the mobile repo, item folder given).
Workflow W3: the After diagram matches the store's rules as built; copied into `MOB: docs/features/chat.md`. W1's discovery part matches
(`noteChannelSeenInFeed` from `appendChatMessage`, `visibleChannels` in registry order).
Skipped verification: none.

## Phase 4 — Phone portrait: tabs, filtered history and the composer (2026-11-28, exit gate pending the deferred UI check)

Commands (from `ShatteredArchive-Mobile-Apps/dsl-client/`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test --runInBand` ·
`pnpm test --runInBand --coverage --collectCoverageFrom=components/chat/ChannelTabStrip.tsx --collectCoverageFrom=components/chat/ChatComposer.tsx --collectCoverageFrom=components/chat/DestinationPicker.tsx --collectCoverageFrom="app/**/chat.tsx" components/__tests__/ChatComposer components/__tests__/ChannelTabStrip components/__tests__/ChatScreen`.
Results: typecheck OK · lint 0 errors, 268 warnings (Phase 3: 255; the 13 new ones are all in the new or extended test files and are the repo's
existing test pattern: `require()` inside `jest.mock` factories and imports after the `jest.mock` calls; the production files add none) · tests
180/180 suites, 3007 passed, 3 skipped, 0 failed · coverage: `ChannelTabStrip.tsx`, `ChatComposer.tsx`, `DestinationPicker.tsx` 100/100/100/100;
`app/(tabs)/chat.tsx` 93.2 stmts / 70.6 branches (uncovered 51, 114, 124, 179, 267-269: older wrapping, layout-measure and drag code).
Tests added/updated: `components/__tests__/ChatComposer-test.tsx` (new, 19, composer and picker), `components/__tests__/ChannelTabStrip-test.tsx`
(new, 5), `components/__tests__/ChatScreen-test.tsx` (+6 tabs/composer cases; mocks: connection manager, `SafeAreaInsetsContext`; the settings
Modal now found through `ChatSettingsSheet`, the badge lookup restricted to row badges, because the screen now has two Modals and an "OOC" tab).
Edge cases covered: R1/CMDTPL-02 (line break refused in the UI, text kept) · R3/COMPOSE-01 (chip and placeholder follow the draft's destination
after a view change) · R4/ANSI-03 (tab labels and chip text at 4.5:1; dark blue tab drawn light blue) · R7/TH-01 (picker scroll indicator white) ·
R8/TH-02, R10/TH-04 (input colours, placeholder, caret, selection, no Android underline) · R9/TH-03 (selected tab state, Send disabled state) ·
R19/CONNLIFE-02 (Send follows the live connection state; a drop between render and press is reported) · R21/INSET-01 (picker padded by the insets;
composer inside the keyboard-overlap padding) · E1 · E2 · E3 (picker lists all 24 targets) · E4 · E5 · E6 (tab order) · E11 (labels, roles,
selected state) · E14 (no re-filter on an unrelated render) · E16 (narrow placeholder) · E21 ("Choose: Ask or Answer").
Not yet covered: E13 (own echo of a composer send on each channel) needs the game: part of the deferred UI check below.
Classifiers proposed / approved / declined: none.
API: none. Incremental screenshots: none: 4.6 deferred (A7).
Docs: `MOB: docs/features/chat.md` (the screen section); `MOB: docs/reference/mobile.md` (Chat route row, three component rows);
`MOB: dsl-client/components/chat/.annotated` (three components); `MOB: dsl-client/components/__tests__/.annotated` (two new tests, screen test
updated); `MOB: dsl-client/app/(tabs)/.annotated` (`/chat.tsx`). End-user: the in-app empty-state text explains tabs and the composer
("no channel command needed"); the composer placeholder and chip carry the rest (owner's choice: in-app text only).
Doc impact: 0 unresolved.
Workflows: W1 (tabs from discovered channels, filtered history) and W2 (composer to `sendChatLine`) match the After diagrams; W3 matches.
Skipped verification: the UI check 4.6 (deferred, A7).

## Phase 5 — Channel list: inactive channels, hide and pin (2026-11-28, exit gate pending the deferred UI check)

Commands (from `ShatteredArchive-Mobile-Apps/dsl-client/`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test --runInBand` ·
`pnpm test --runInBand --coverage --collectCoverageFrom=components/chat/ChannelListSheet.tsx --collectCoverageFrom=features/chat/chat-view-store.ts --collectCoverageFrom="app/**/chat.tsx" components/__tests__/ChannelListSheet features/chat/__tests__/chat-view-store components/__tests__/ChatScreen`.
Results: typecheck OK · lint 0 errors, 278 warnings (Phase 4: 268; the new ones are in `components/__tests__/ChannelListSheet-test.tsx` and the
extended screen test, the repo's `jest.mock`-before-import pattern; the production files add none) · tests 181/181 suites, 3018 passed, 3 skipped,
0 failed · coverage: `ChannelListSheet.tsx` 100/100/100/100 (after adding a hide with another channel already hidden), `chat-view-store.ts` 100 /
97.7 (line 90: a channel with no send target), `app/(tabs)/chat.tsx` 93.3 / 71.4 (uncovered lines are the older wrap, measure and drag code).
Tests added/updated: `components/__tests__/ChannelListSheet-test.tsx` (new, 6); `features/chat/__tests__/chat-view-store-test.ts` (+3 E8 and
selected-tab cases); `components/__tests__/ChatScreen-test.tsx` (the picker test now opens from the chip; +2: + Channels opens the list and a quiet
channel opened from it shows its empty history and a tab; hiding and pinning in the settings updates the tabs while the hidden channel's line
stays in All).
Edge cases covered: E3 (open a channel with no traffic) · E8 (hide keeps history in All; hiding the view being read moves it to All; the
destination stays) · R13/SETTINGS-03 (the sheet and the screen follow the settings subscription) · R21/INSET-01 (sheet padded by the insets) ·
R7/TH-01 (light scroll indicator on the dark sheet).
Found while testing: a quiet channel opened from the list had no tab, and the empty text said "No chat captured yet"; fixed (the selected channel
has a tab while selected; a channel view always shows its own empty text) and covered by the screen test. Also fixed in the new test: sheets left
mounted kept their settings subscription (act warnings); they are now unmounted after each test.
Classifiers proposed / approved / declined: none.
API: none. Incremental screenshots: none: 5.5 deferred (A8).
Docs: `MOB: docs/features/chat.md` (tabs rule, channel list); `MOB: docs/reference/mobile.md` (`ChannelListSheet` row);
`MOB: dsl-client/components/chat/.annotated`, `MOB: dsl-client/components/__tests__/.annotated`, `MOB: dsl-client/features/chat/.annotated`.
End-user: the sheet's help line ("Hiding only removes its tab: its messages stay in All.").
Doc impact: 0 unresolved.
Workflow W1: visible channels as built (discovered, pinned, the selected one, minus hidden) match the After diagram's "discovered plus pinned
minus hidden", plus the selected-channel rule of A8.
Skipped verification: the UI check 5.5 (deferred, A8).

## Phase 6 — Swipe between channels, per-view scroll and unread markers (2026-11-28, exit gate pending the deferred UI check)

Commands (from `ShatteredArchive-Mobile-Apps/dsl-client/`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test --runInBand` ·
`pnpm test --runInBand --coverage --collectCoverageFrom=hooks/useChannelSwipe.ts --collectCoverageFrom=features/chat/chat-view-store.ts --collectCoverageFrom=components/chat/ChannelTabStrip.tsx --collectCoverageFrom="app/**/chat.tsx" hooks/__tests__/useChannelSwipe features/chat components/__tests__/ChannelTabStrip components/__tests__/ChatScreen`.
Results: typecheck OK · lint 0 errors, 278 warnings (unchanged from Phase 5; a `react-hooks/set-state-in-effect` error from my first version, a
`setShowJump` inside the view-change effect, was fixed by setting it during render) · tests 182/182 suites, 3035 passed, 3 skipped, 0 failed ·
coverage: `useChannelSwipe.ts` 100/100/100/100, `ChannelTabStrip.tsx` 100/100/100/100, `chat-view-store.ts` 100 / 98.4 (line 132: a channel with no
send target), `app/(tabs)/chat.tsx` 96 / 83.6 (uncovered 64, 127, 137, 211: older wrap, measure and drag code).
Tests added/updated: `hooks/__tests__/useChannelSwipe-test.ts` (new, 8); `features/chat/__tests__/chat-view-store-test.ts` (+5 unread);
`components/__tests__/ChannelTabStrip-test.tsx` (+1 unread dot); `components/__tests__/ChatScreen-test.tsx` (+3: swipe handlers on the history,
markers appear and clear, scroll place restored per view and clamped).
Edge cases covered: R5/POINTER-04 (sideways past threshold claimed; vertical, diagonal, at-threshold and edge-zone starts not) · R6/POINTER-02
(release decides from its own dx, state read at gesture time) · R23/UNREAD-01 (baseline: history before the first show is not unread; own lines
never count) · R24/UNREAD-02 (lines added with no screen mounted are counted when read) · E9 (no wrap-around) · E12 (saved place beyond the content
clamped).
R3 at screen level with a real swipe: the swipe changes the view through `selectView` (the same call as a tab tap), and the draft rule is proven
in the store and composer tests; driving a full PanResponder gesture with a grant through the screen was not done (only one real move in the hook
test). Recorded, not a gap in behaviour.
Classifiers proposed / approved / declined: none.
API: none. Incremental screenshots: none: 6.5 deferred (A9).
Docs: `MOB: docs/features/chat.md` (swipe, scroll place, unread markers); `MOB: dsl-client/hooks/.annotated`, `MOB: dsl-client/hooks/__tests__/.annotated`,
`MOB: dsl-client/features/chat/.annotated`, `MOB: dsl-client/components/chat/.annotated`, `MOB: dsl-client/app/(tabs)/.annotated`.
End-user: the markers and swipe explain themselves; the empty-state text still covers tabs and the composer.
Doc impact: 0 unresolved.
Workflows: W1 (per-channel unread marker) and W3 (swipe changes the view only, the draft keeps its destination) match as built.
Line endings: three test files are CRLF; an append wrote LF lines and a wrong fix briefly made two LF; all three are CRLF again.
Skipped verification: the UI check 6.5 (deferred, A9).

## Phase 7 — Responsive layouts and channel tint (2026-11-28, exit gate pending the deferred UI check)

Commands (from `ShatteredArchive-Mobile-Apps/dsl-client/`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test --runInBand` ·
`pnpm test --runInBand --coverage --collectCoverageFrom=hooks/useChatLayout.ts --collectCoverageFrom=components/chat/ChannelSidebar.tsx --collectCoverageFrom=features/chat/chat-channels.ts --collectCoverageFrom=components/chat/ChannelTabStrip.tsx --collectCoverageFrom=components/chat/ChatComposer.tsx --collectCoverageFrom="app/**/chat.tsx" hooks/__tests__/useChatLayout components/__tests__ features/chat/__tests__/chat-channels`.
Results: typecheck OK · lint 0 errors, 286 warnings (Phase 6: 278; the new ones are in the new test files, the existing `jest.mock`-before-import
pattern; `pnpm exec eslint` on the Phase 7 production files reports nothing) · tests 184/184 suites, 3053 passed, 3 skipped, 0 failed (34 in the
screen suite after the last addition) · coverage: `useChatLayout.ts`, `ChannelSidebar.tsx`, `chat-channels.ts`, `ChannelTabStrip.tsx`,
`ChatComposer.tsx` 100/100/100/100; `app/(tabs)/chat.tsx` 96.1 / 86.7 (uncovered 66, 129, 139, 224: older wrap, measure and drag code).
Tests added/updated: `hooks/__tests__/useChatLayout-test.ts` (new, 5); `components/__tests__/ChannelSidebar-test.tsx` (new, 7);
`features/chat/__tests__/chat-channels-test.ts` (+2 tint); `components/__tests__/ChatScreen-test.tsx` (window mocked to phone portrait, which the
existing tests need now that a 750 dp default window gets the sidebar; +5: the three layouts, a resize mid-draft keeps everything, the sidebar's
entries and + Channels, the history tint, the solid tint under Reduce Transparency).
Edge cases covered: R4/ANSI-03 (every channel's label at 4.5:1 on its 12% and 7% tints, all 16 palette entries on their 12% tint; tab, chip and
sidebar text now checked against the tinted colour) · R22/INSET-02 (sidebar scrolls, padded by the left inset, rail on landscape phones) · E10
(layout change mid-draft keeps draft, destination, view, scroll places) · E11 (sidebar entries as tabs with selected state) · E15 (solid tint under
Reduce Transparency; a failed query stays off) · R7/TH-01 (sidebar scroll indicator white).
Not done: a real background blur (needs a native dependency; out of scope per the plan); DeX itself (no device) and the breakpoints' tuning from
captures (deferred with 7.6).
Classifiers proposed / approved / declined: none.
API: none. Incremental screenshots: none: 7.6 deferred (A10).
Docs: `MOB: docs/features/chat.md` (layouts table, tint); `MOB: docs/reference/mobile.md` (`ChannelSidebar` row); `MOB: dsl-client/hooks/.annotated`,
`MOB: dsl-client/hooks/__tests__/.annotated`, `MOB: dsl-client/components/chat/.annotated`, `MOB: dsl-client/components/__tests__/.annotated`,
`MOB: dsl-client/features/chat/.annotated`, `MOB: dsl-client/app/(tabs)/.annotated`. End-user: no new text (the layout explains itself).
Doc impact: 0 unresolved.
Workflow W1: the tabs-or-sidebar step as built matches the After diagram's "tab strip or sidebar".
Skipped verification: the UI check 7.6 (deferred, A10).

## Phase 8 — Full checks, documentation sweep and showcase (2026-11-28, showcase deferred)

Commands (from `ShatteredArchive-Mobile-Apps/dsl-client/`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test --runInBand` ·
`pnpm test --runInBand --coverage --collectCoverageFrom="features/chat/**/*.ts" --collectCoverageFrom="components/chat/**/*.tsx" --collectCoverageFrom=hooks/useChannelSwipe.ts --collectCoverageFrom=hooks/useChatLayout.ts --collectCoverageFrom="app/**/chat.tsx" --collectCoverageFrom=utils/AnsiParser.ts`.
Grep checks (8.2): only `features/chat/chat-send.ts` builds a chat command from a send verb and calls `connectionManager.sendChatLine` (the
crafting helper's `.verb` is its own craft types, unrelated); the new and changed test lines hold no real character names (placeholders only;
older tests keep their existing fixtures).
Docs (8.3): `MOB: docs/features/chat.md` final (intro, layouts, the W1 diagram as built, the W2 and W3 diagrams, tests);
`MOB: docs/reference/game-client.md` (Chat pane row: mobile tabs, markers, composer; shout on both); `SA: docs/game/chat-panes.md` (mobile section,
comparison table, player help); `MOB: dsl-client/app/(tabs)/explore.tsx`: the Help screen's Chat section, the player-facing documentation, now
explains channels (tabs, sidebar, swipe, markers, + Channels: open, hide, pin) and sending (no command, the chip, the draft keeps its channel,
Tell, Ask/Answer and Community). That Help text has no test (player documentation, doc-only change). `MOB: CLAUDE.md` and
`MOB: docs/features/background-connection.md`: checked, still accurate (recorded in Phases 1 and 2).
Doc impact: `node scripts/check-doc-impact.mjs <item> C:/Users/mfkol/Projects/ShatteredArchive-Mobile-Apps` → 0 unresolved;
`node scripts/check-doc-impact.mjs <item> .` (Shattered-Archive) → 0 unresolved.
Showcase (8.4): deferred (A11): no working emulator.
Skipped verification: the Help text (doc-only); the showcase captures (deferred, A11).

## Final state (2026-11-28)

Mobile app (`ShatteredArchive-Mobile-Apps/dsl-client`), after the last change:
- typecheck: `pnpm exec tsc --noEmit` OK
- lint: `pnpm lint` 0 errors, 286 warnings (baseline 254; the added warnings are all in test files: `require()` in `jest.mock` factories and
  imports after `jest.mock`, the pattern the existing tests use; the production files add none)
- tests: `pnpm test --runInBand` 184/184 suites, 3054 passed, 3 skipped (the same 3 as the baseline), 0 failed (baseline after Phase 0:
  174 suites, 2885 passed)
- coverage of the chat code (statements / branches / functions / lines): `ChannelListSheet.tsx`, `ChannelSidebar.tsx`, `ChannelTabStrip.tsx`,
  `ChatComposer.tsx`, `DestinationPicker.tsx`, `chat-channel-colors.ts`, `chat-channels.ts`, `chat-send.ts`, `chat-store.ts`, `useChannelSwipe.ts`,
  `useChatLayout.ts` 100/100/100/100; `chat-view-store.ts` 100/98.4/100/100; `chat-settings-storage.ts` 100/97/100/100; `app/(tabs)/chat.tsx`
  96.1/86.7/90.6/97.9; `chat-classifier.ts` 93.5/96/100/100 and `AnsiParser.ts` 91.1/81.7/100/99.1 (uncovered lines in both are older code);
  all chat files together 93.7/87.9/97.7/97.0.

Files changed in the mobile repo: new `dsl-client/features/chat/{chat-channels,chat-channel-colors,chat-send,chat-view-store}.ts`,
`dsl-client/components/chat/{ChannelTabStrip,ChatComposer,DestinationPicker,ChannelListSheet,ChannelSidebar}.tsx`,
`dsl-client/hooks/{useChannelSwipe,useChatLayout}.ts`, their tests, `docs/features/chat.md`, `.gitattributes` (Phase 0); changed
`dsl-client/app/(tabs)/{chat,explore}.tsx`, `dsl-client/features/chat/{chat-classifier,chat-settings-storage,chat-store}.ts`,
`dsl-client/features/connection/connection-manager.ts`, `dsl-client/utils/AnsiParser.ts`, the existing tests named in the phase blocks, the
folder indexes, `docs/reference/{mobile,game-client}.md`, `docs/features/{autopilot,play-connection}.md`, `docs/features/.ai-context`.
Shattered-Archive: `docs/game/chat-panes.md`, `docs/standards/typescript.md` (mobile naming), `docs/standards/edge-cases/` (CMDTPL-02, ANSI-03,
POINTER-04, new `message-composers.md` COMPOSE-01, index), this item folder.
Not in this change: `PR-keyboard-fullscreen.md`, `PR-swiftkey-keyboard-gap.md`, `dsl-client/android/keystore-chaos.properties` (the user's own
untracked files); `Shattered-AI` was fast-forwarded to `origin/main` (no local changes).

Screenshots:
- Incremental screenshots (progress, git-ignored): none taken (no working emulator, A5).
- Final showcase screenshots (shipped with the PR): none taken (A11). `screenshots/incremental/` and `screenshots/showcase/` are empty.

Waiting on the user's sign-off testing (device): 1.7 (badge colours vs the web client), 4.6 (portrait tabs, composer with the keyboard, picker;
E13: your own sent message lands in the sent channel's tab on each channel; whether DSL treats `;` specially), 5.5 (channel list), 6.5 (swipe and
that a vertical fling still scrolls), 7.6 (landscape rail, tablet or DeX sidebar, tint; tuning the breakpoints), 8.4 (showcase).

## Phase 9 — Sign-off fixes F1-F10 (2026-11-28, exit gate pending the user's retest)

Commands (from `ShatteredArchive-Mobile-Apps/dsl-client/`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test --runInBand` · coverage of the changed
files (`--collectCoverageFrom` each of `chat-channels.ts`, `chat-channel-colors.ts`, `chat-view-store.ts`, `ChatComposer.tsx`, `DestinationPicker.tsx`,
`ChannelListSheet.tsx`, `ChannelTabStrip.tsx`).
Results: typecheck OK · lint 0 errors, 290 warnings (Phase 8: 286; the new ones are in test files, the existing `jest.mock` pattern) · tests
186/186 suites, 3096 passed, 3 skipped, 0 failed · coverage: `ChannelListSheet.tsx`, `ChannelTabStrip.tsx`, `DestinationPicker.tsx`,
`chat-channel-colors.ts` 100/100/100/100; `ChatComposer.tsx` 100 / 98.9 (line 102: a resolved non-Tell shortcut still in the draft, which the
input handler always consumes); `chat-channels.ts` 99.1 / 98.2 (line 146: the shortcut-conflict guard, which the registry test keeps unused);
`chat-view-store.ts` 100 / 98.6 (line 148: a channel with no send target).
Direct `pnpm exec eslint` on the changed files: only the older `react-hooks/set-state-in-effect` in `features/chat/chat-store.ts` (`useChatMessages`).
Findings fixed and how each is proven:
- F1 / COMPOSE-02: one text field (`PlainTextInput` count 1 with Tell chosen); chip "Tell: choose who" / "Tell Someone"; picker "Tell to" field
  with a persistent label, recent tellers, Done (`ChatComposer-test.tsx`, `chat-view-store-test.ts` recent tellers: order, cap, own and other
  lines ignored, cleared on session end).
- F2 / COMPOSE-03: hint text per reason (no channel, no recipient, disconnected), none for an empty message; Send's accessibility hint.
- F3: All with an empty draft clears the destination, with a draft keeps it (`chat-view-store-test.ts`); hiding a tab keeps it (E8, sheet test).
- F4: label "Clan Gossip" (registry test, composer and sheet labels).
- F5 / ANSI-04: every code's terminal colour maps to the game table; starting colours from the table; dark table colours drawn in their light
  code; Whisper, Auction, OOC Kingdom, OOC Clan start `#16a085` (`chat-channels-test.ts`); badge and tint tests updated to the table.
- F6: picker likely-first and "More channels" (and all shown with nothing likely); channel list "In your tabs" / folded "Other channels".
- F7: eye and thumbtack icons by state shape, `switch` role and state, 44 dp targets, help text.
- F8: `SHORTCUT_CONFLICTS` empty; badge, id, command and alias shortcuts; `/ask`, `/answer`, `/shalonesti`, `/thaxanos`; no `/comm`; hints in
  both lists and the chip.
- F3 shortcuts in the composer: `/cgsp ` switches and strips, `/cg hello all`, `/tell ` waits for a name then sets it, `//` sends one slash,
  an unknown `/word` stays with a hint, text without a slash is never parsed.
- F9 / POINTER-05: a tab in view does not scroll the strip; out of view on either side scrolls by the minimum plus `NEIGHBOUR_PEEK`.
- F10 / COMPOSE-04: placeholder by measured width (unmeasured and narrow give the short form, wide the long form).
Docs: `MOB: docs/features/chat.md` (identity colours, tab scroll, composer, shortcuts, picker, channel list, destination rules, recent tellers);
`MOB: docs/reference/mobile.md` (component rows); the Help screen's Chat section (`MOB: dsl-client/app/(tabs)/explore.tsx`: channel list icons,
All, Tell, the Send hint, shortcuts); `MOB: dsl-client/components/chat/.annotated`, `MOB: dsl-client/features/chat/.annotated`,
`MOB: dsl-client/components/__tests__/.annotated`.
Doc impact: Shattered-Archive 0 unresolved. Mobile repo:
- `MOB: docs/development.md`, `MOB: docs/native-customizations.md`, `MOB: docs/playstore/release-prep.md`, `MOB: docs/store-submission.md`,
  `MOB: dsl-client/android/app/`, `MOB: dsl-client/features/auth/` — unrelated change: the Chaos edition tooling (commits `f83fbb7`, `0ac5516`),
  applied uncommitted only to build the test APK and never to be committed (user's decision 2026-11-28).
Skipped verification: the device retest (the user, on the next Chaos build).

## Phase 10 — Second sign-off pass fixes (2026-11-28)
Commands: `pnpm --dir dsl-client test --runInBand` · `pnpm --dir dsl-client exec tsc --noEmit` · `pnpm --dir dsl-client lint` ·
`pnpm --dir dsl-client exec jest --runInBand --coverage --collectCoverageFrom=<Phase 10 files> features/chat components/__tests__/Ch hooks/__tests__/useHardwareKeyboardFocus`
Results: typecheck OK · lint 0 errors (306 warnings, none new as errors) · full suite 188/188 suites, 3137 passed, 3 skipped (as baseline),
0 failed · coverage of the Phase 10 files 98.88% stmts / 97.63% branches / 100% lines: `ChatComposer.tsx`, `ChannelListSheet.tsx`,
`ChannelSidebar.tsx`, `ChannelTabStrip.tsx`, `ChatSettingsSheet.tsx`, `DestinationPicker.tsx`, `chat-unread-store.ts`,
`useHardwareKeyboardFocus.ts` 100/100/100/100; `ChannelActionsSheet.tsx` 100/87.5 (the `if (channel)` guard: the buttons only exist while
a channel is set); `chat-channels.ts` 99/98 (line 146, the shortcut-conflict branch that has never been hit since Phase 9, F8);
`chat-classifier.ts` 94/96 and `chat-settings-storage.ts` 100/97.6 (lines from earlier phases, not changed here).
Tests added/updated:
- `features/chat/__tests__/chat-classifier-test.ts`: F18, own tagged clan gossip / gossip / clan lines, plain and coloured.
- `features/chat/__tests__/chat-channels-test.ts`: `matchShortcut` (prefix, exact wins, ambiguous candidates, unknown/empty); `placeholderName`.
- `features/chat/__tests__/chat-unread-store-test.ts`: the Chat-tab focus signal notifies once per change and stops after unsubscribe.
- `features/chat/__tests__/chat-settings-storage-test.ts`: `sidebarCollapsed` / `showTimestamps` defaults, stored only off-default, strict reading.
- `hooks/__tests__/useHardwareKeyboardFocus-test.ts` (new): no focus with on-screen typing; focus and retries until onFocus; refocus when the
  tab returns, none while away; gated by `enabled`; retries and the subscription cancelled on unmount.
- `components/__tests__/ChannelActionsSheet-test.tsx` (new): closed without a channel; Pin vs Unpin; pin/hide report and close; Cancel and
  backdrop; inset padding.
- `ChannelTabStrip-test.tsx`, `ChannelSidebar-test.tsx`: pin mark and ", pinned"; long press and the "longpress" accessibility action open the
  actions (another action does not), none for All or without a handler; compact sidebar expanded by default, collapsed from the prop, toggle reported.
- `ChatComposer-test.tsx`: shortcuts apply on Send (preview chip dashed, a11y label), Switch with no message (also disconnected), All view,
  prefixes and ambiguity (Send disabled), `/tell <name>` with and without a message, bare `/tell` keeps the chosen recipient, unknown `/word`
  sent as typed; F25 placeholders; the picker's grouping frozen while open and regrouped on the next open (F12).
- `ChannelListSheet-test.tsx`: groups by traffic, no move on hide or pin (F14), frozen while open (F12).
- `ChatSettingsSheet-test.tsx`: Strict switch, unread sub-row disabled with its hint without Strict, timestamps switch, "Applies to new lines."
- `ChatScreen-test.tsx`: long press then Pin saves and shows ", pinned", Unpin from the same menu; Hide removes the tab, moves the view to All, keeps
  the message in All; collapsed sidebar saved in landscape; timestamps hidden when off; the next-frame re-pin, and none once the user drags (F20);
  Jump to Latest not animated (F19).
Edge cases covered: COMPOSE-01..04, POINTER-04/05, ANSI-03/04 as in Phase 9, re-run green; F11-F21, F23-F27 by the tests above.
Classifiers proposed / approved and added / declined: none.
API: none in this phase. Incremental screenshots: none (emulator not bootable, A5; the user's device retest stands in).
Docs: `MOB: docs/features/chat.md` (colour accents, tabs and pin marks, channel actions, composer placeholders, shortcuts on Send and prefixes,
picker and list snapshots, keyboard focus, sidebar memory, timestamps, settings sheet, `chat:settings` fields, state diagram for All, tests);
`MOB: docs/reference/mobile.md` (route, component rows incl. `ChannelActionsSheet`, settings fields and shape); Help screen Chat section
(`MOB: dsl-client/app/(tabs)/explore.tsx`: long press, sidebar collapse, shortcuts on Send and prefixes, Switch, settings sheet, keyboard).
Indexes: `MOB: dsl-client/components/chat/.annotated`, `features/chat/.annotated`, `app/(tabs)/.annotated`, `hooks/.annotated`,
`hooks/__tests__/.annotated`, `components/__tests__/.annotated`.
Doc impact: Shattered-Archive 0 unresolved. Mobile repo, besides the Chaos files recorded in Phase 9 (unrelated change):
- `MOB: .ai-rules.md`, `MOB: docs/features/crafting-helper.md`, `MOB: docs/features/play-layout.md`, `MOB: docs/mac-build-server.md`,
  `MOB: docs/screenshots/README.md` <- `settings.tsx`: checked, still accurate: none of them describes the Strict Chat Format toggle or any chat
  setting (they name other Settings sections or pnpm settings).
Skipped verification: the device retest of every fix (the user, on the next Chaos build); F19/F20 depend on native timing Jest cannot reproduce.
Chaos build: `pnpm build:apk:chaos:release` (repo root) OK; `chaos-release.apk` installed on the user's phone at their request (adb install -r: Success).

### Phase 10, third pass fix F28 (2026-11-28)
Tell placeholder names the chosen recipient (`ChatComposer-test.tsx`: Tell before a recipient, the name after, unchanged by a /tell shortcut draft). Full suite 188/188, 3140 passed, 3 skipped; typecheck OK; eslint 0 errors on the changed files. Docs: `MOB: docs/features/chat.md` (placeholder), `MOB: dsl-client/components/chat/.annotated`. Not yet in a Chaos build.

### Phase 10, third pass fix F29 (2026-11-28)
Swipe claims a clearly sideways move past 16 dp and keeps it; switches only past 48 dp (`hooks/__tests__/useChannelSwipe-test.ts`: early claim, not when diagonal, termination refused, claimed-but-short release does nothing). Full suite 188/188 green; typecheck OK; project lint 0 errors (direct eslint reports `react-hooks/refs` on the hook's existing `latest.current` lines, older code, not changed here). Docs: `MOB: docs/features/chat.md` (swipe), `MOB: dsl-client/hooks/.annotated`. Not yet in a Chaos build; Jest cannot reproduce the Android responder hand-off, so the device retest is the proof.

### Phase 10, F30 composer colour (2026-11-28)
Field outline and enabled Send in the destination colour, label by contrast, neutral while disabled or without a colour, recoloured by a shortcut preview (`ChatComposer-test.tsx`, 2 tests). Full suite 188/188, 3143 passed, 3 skipped; typecheck OK; lint 0 errors. Docs: `MOB: docs/features/chat.md`, `MOB: dsl-client/components/chat/.annotated`. Not yet in a Chaos build.
Chaos build with F28-F30: `pnpm build:apk:chaos:release` OK; installed on the user's phone at their request (Success), 2026-11-28.

### Phase 10, F31 chip border (2026-11-28)
Chip base style states a solid border; the shortcut test asserts dashed while previewing and solid after Send (fails without the fix: the flattened style had no borderStyle). Composer tests 39/39. Not yet in a Chaos build. F29: the user reports swiping still does not work on the F28-F30 build.

### Phase 10, F29 swipe on gesture handler (2026-11-28, A16)
`useChannelSwipe-test.ts` (11): the move rules, channelSwipeEnd (switches from the end event's travel and the latest views; nothing for an inactive, short, diagonal or edge pan), the Pan config (activeOffsetX +-16, failOffsetY +-12, runOnJS), the end callback, one stable gesture across renders. `ChatScreen-test.tsx`: the detector wraps the history inside its own root view, and its end switches the view. Full suite 188/188, 3145 passed, 3 skipped; typecheck OK; project lint 0 errors (direct eslint: `react-hooks/refs` on the hook's existing latest-ref pattern, unchanged). Docs: `MOB: docs/features/chat.md` (swipe), `MOB: dsl-client/hooks/.annotated`. Device retest pending: Jest cannot show the native hand-off.
Chaos build with F31 and the gesture-handler swipe (A16): BUILD SUCCESSFUL; not installed yet.
Installed on the user's phone at their request (Success), 2026-11-28.

### Phase 10, F32 and F33 (2026-11-28, A17)
`chat-view-store-test.ts`: All gets back its own choice, not a tab's or another view's, none after a reset. `useChannelSwipe-test.ts` (16): dragOffset (follows, held back at the ends), the slide both ways (out, switch, in: the timing requests, since the native driver does not move the value under Jest), spring back without a switch, reduced motion switches in place, the Pan's update and end callbacks, one stable gesture and offset. `useChatLayout-test.ts`: useReduceMotion follows the setting, survives a failed query and a late answer. `ChatScreen-test.tsx`: the swipe switches after the slide-out, the history carries the transform. Full suite 188/188, 3150+ passed, 3 skipped; typecheck OK; lint 0 errors. Coverage: `useChannelSwipe.ts` 100/100/100/100, `chat-view-store.ts` 99/97 (line 151, the two-target branch from Phase 7), `useChatLayout.ts` 94/100 (lines 27-28, the layout hook's own body, older). Docs: `MOB: docs/features/chat.md` (destination rule, state diagram, swipe motion), Help Chat section (All keeps its choice), `MOB: dsl-client/features/chat/.annotated`, `MOB: dsl-client/hooks/.annotated`.
Chaos build with F32 and F33: BUILD SUCCESSFUL; not installed yet.
Installed on the user's phone at their request (Success), 2026-11-28.

### Phase 10, F34 landscape keyboard (2026-11-29)
The chat field sets `disableFullscreenUI`; `ChatComposer-test.tsx` asserts it and that the keyboard's send key sends (the test fails with the prop removed, checked by deleting it). Full suite 188/188, 3154 passed, 3 skipped; typecheck OK. Docs: `MOB: docs/features/chat.md` (keyboard), `MOB: dsl-client/components/chat/.annotated`. Device retest pending: Jest cannot open an IME.
Classifier proposed and approved by the user (2026-11-29): COMPOSE-05 (`docs/standards/edge-cases/message-composers.md`), covered by the F34 test.
Chaos build with F34: BUILD SUCCESSFUL; installed on the user's phone at their request (Success), 2026-11-29.
