# Tech plan: Responsive channel-based chat redesign (mobile app, first release)

Item: item.md · Scope: scope.md · Planned against: ShatteredArchive-Mobile-Apps `main` @ 206e63f (code); Shattered-Archive `release/dev` @ a2d812d
(plan, standards, catalog) · Date: 2026-11-28
Standards: `docs/standards/typescript.md` (section "shatteredarchive-mobile", Naming and layout added 2026-11-28 for this plan) ·
Data classification: Personal (the work handles chat text and character names in memory; nothing Personal is newly stored)
Edge-case catalog: theming-dark-mode, persisted-settings-and-defaults, game-data-privacy, ansi-color-handling, live-stream-views,
connection-lifecycle, mobile-screen-insets, web-to-app-port, test-environments, unread-indicators, pointer-interaction, command-templates,
message-composers · Classifiers added (user-approved 2026-11-28): CMDTPL-02, ANSI-03, POINTER-04, COMPOSE-01 (new file `message-composers.md`); after the sign-off pass: COMPOSE-02, COMPOSE-03, COMPOSE-04, POINTER-05, ANSI-04

Paths without a repository prefix are in `ShatteredArchive-Mobile-Apps/dsl-client/`. `SA:` marks the Shattered-Archive repository; `MOB:` marks the
mobile repository root (`ShatteredArchive-Mobile-Apps/`). Line numbers are as of the commits above; each has an anchor.

## Goal

On the mobile app's Chat screen a player reads one channel or all channels through tabs (phone portrait) or a sidebar (tablet and wide windows),
switches channels by tap or swipe, and sends a message to a chosen channel from a composer without typing the channel command. The text reaches the
game exactly as typed (one line, `;` kept, no alias), a draft never changes destination by itself, and channel identity uses DSL's ANSI colors at a
readable contrast. Proven by unit and component tests and by emulator captures in each layout.

## Out of scope

- The web game client (`SA: apps/game-client`): owner's decision, 2026-11-28 (scope.md).
- Everything about spoken language: incoming language labels, the outgoing language selector, GMCP `language` on mobile, `speak` discovery and the
  `speak` gag. Owner's decision 2026-11-28: a later release (scope.md, Answers 1).
- Persisting chat history, drafts, scroll positions, tell recipients or language lists across a restart. Owner's decision 2026-11-28: memory only
  (scope.md, Answers 3). Only channel visibility settings (Internal) are stored.
- A real background blur. This plan builds the translucent tint and its solid fallback only; a blur needs a native dependency (`expo-blur` is not a
  dependency, `package.json`), which is an Expo native change outside this item.
- Slash-command overrides, prefix detection, automatic correction and a DSL abbreviation parser (item: optional, not settled).
- The Play prompt: `sendUserInput` and the Play terminal stay unchanged.
- Per-channel drafts, grouped private conversations and keyboard shortcuts beyond Enter-to-send (item: agree later).

## Workflows (before and after)

### W1 — A chat line reaches the Chat screen        changed by: Phases 1, 3, 5, 6

Before (`features/scripts/script-engine.ts:139` `classifyChatSubtype(rawLine)`, `:142-143` `appendChatMessage`; `app/(tabs)/chat.tsx:371` `data={messages}`)

```mermaid
flowchart TD
  A["Game line arrives (script-engine.ts:139)"] --> B["classifyChatSubtype gives one of 21 subtypes or none"]
  B --> C{"Strict Chat Format on and no subtype?"}
  C -->|"yes"| D["Line dropped"]
  C -->|"no"| E["appendChatMessage (chat-store.ts:25), newest 500 kept"]
  E --> F["noteChatLine lights the Chat-tab dot"]
  E --> G["useChatMessages in ChatScreen"]
  G --> H["One FlatList of every message, hard-coded badge color per subtype (chat.tsx:24)"]
```

After

```mermaid
flowchart TD
  A["Game line arrives (script-engine.ts:139)"] --> B["CHANGED classifyChatSubtype gives one of 22 subtypes (shout added) or none"]
  B --> C{"Strict Chat Format on and no subtype?"}
  C -->|"yes"| D["Line dropped"]
  C -->|"no"| E["appendChatMessage, newest 500 kept"]
  E --> F["noteChatLine lights the Chat-tab dot (unchanged)"]
  E --> G["NEW chat-view-store notes the subtype as a discovered channel"]
  G --> H["NEW visible channels = discovered plus pinned minus hidden, in registry order"]
  H --> I["NEW tab strip or sidebar with per-channel unread marker"]
  E --> J["CHANGED ChatScreen filters messages by the selected view (All or one channel)"]
  J --> K["CHANGED rows use the ANSI channel color from chat-channels.ts"]
```

### W2 — The player sends a chat message        changed by: Phases 2, 4

Before (only the Play prompt exists: `components/AnsiViewer.tsx:283` `onSend(inputText)`, `components/PlayContainer.tsx:183`
`connectionManager.sendUserInput(cmd)`, `features/connection/connection-manager.ts:324-344`)

```mermaid
sequenceDiagram
  participant P as Player
  participant V as AnsiViewer Play input
  participant C as connectionManager
  participant E as Script engine
  participant S as Socket
  P->>V: types gossip and a message
  V->>C: sendUserInput(raw)
  C->>C: preprocessCommand splits on semicolons, repeat and clear-stack prefixes
  C->>E: processUserInput per piece, aliases may rewrite
  E-->>C: not intercepted
  C->>S: one socket line per piece
```

After (the Play path above is unchanged; the composer path is new)

```mermaid
sequenceDiagram
  participant P as Player
  participant K as NEW ChatComposer
  participant B as NEW buildChatCommand
  participant C as connectionManager
  participant S as Socket
  P->>K: types the message body, destination chip shows the channel
  K->>B: channel, body, recipient for Tell
  B-->>K: one line or a refusal reason (empty, line break, no recipient, channel not sendable)
  K->>C: NEW sendChatLine(line)
  C->>C: refuses only when disconnected or the line holds a line break, semicolons allowed
  C->>S: exactly one line via the raw outbound job, command-sent fires
  K->>K: draft cleared, destination kept
```

### W3 — Choosing the outgoing destination        changed by: Phases 3, 4, 6

Before: does not exist. The Chat screen has no composer and no destination (`app/(tabs)/chat.tsx:341-404` renders header, list and settings sheet only).

```mermaid
stateDiagram-v2
  [*] --> NoComposer
  NoComposer --> NoComposer: chat lines only listed
```

After

```mermaid
stateDiagram-v2
  [*] --> NoDestination
  NoDestination --> Ready: player opens a channel tab or picks a destination
  Ready --> Drafting: player types
  Drafting --> Drafting: tab tap or swipe changes the view only
  Drafting --> Drafting: incoming line changes nothing
  Drafting --> Ready: send succeeds, draft cleared, destination kept
  Drafting --> Drafting: explicit destination pick moves the draft
  Ready --> Ready: tab tap or swipe with an empty draft sets the destination to that channel
  Ready --> Ready: All view keeps the destination
```

## Standards applied

TypeScript/TSX, `docs/standards/typescript.md`, section "shatteredarchive-mobile":
- **Formatting and lint**: the app's own `lint` script (`expo lint`) and ESLint config.
- **Naming and layout** (decided 2026-11-28): components PascalCase in `components/chat/`, hooks `useX.ts` in `hooks/`, logic and stores kebab-case
  in `features/chat/`; the screen stays `app/(tabs)/chat.tsx`.
- **Types and nullability**: no new `any` in production code; stored payloads are narrowed from `unknown` (the `normalize` pattern of
  `features/chat/chat-settings-storage.ts:31`).
- **Errors**: storage reads and writes `try`/`catch` and fall back; a swallowed failure logs one fixed `console.warn` with no user text. A refused
  send is shown to the player, never swallowed.
- **Async and state**: stores keep the load / get / save / subscribe shape; a subscribing hook returns its unsubscribe; view state that must survive
  the frozen tab (`freezeOnBlur`, `app/(tabs)/_layout.tsx:133`) lives in a module store, not in the screen.
- **Testing**: `__tests__/*-test.ts(x)` next to the code; components rendered with `react-test-renderer` and asserted on drawn text and on what
  reaches the socket (pattern: `components/__tests__/ChatScreen-test.tsx`, `features/connection/__tests__/connection-manager-send-test.ts`); every
  added branch and error path covered.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `utils/AnsiParser.ts` | 5 | `const ANSI16 = [` | export `ansi16Color(index)` returning the palette entry (0-15), so the channel registry reads the same palette rows use | 1 |
| `features/chat/chat-classifier.ts` | 2-5 | `export type ChatSubtype =` | add `'shout'` | 1 |
| `features/chat/chat-classifier.ts` | 63 | `if (s.includes(' yells ')` | after the yell rule, port the web shout rule (`SA: apps/game-client/src/features/chat/strict-chat-classifier.ts:98-103`, anchored `You shout` / `shouts` with the verb phrase ending at the quote) | 1 |
| `features/chat/chat-channel-colors.ts` | new | - | (A2) `readChannelColor`, `noteChannelLine`, `getChannelColor`, `subscribeChannelColors`: each channel's color from its lines, in memory | 1 |
| `features/chat/chat-store.ts` | 25 | `export function appendChatMessage` | (A2) after `notify()`, `noteChannelLine(subtype, rawText)`; `clearChatMessages` forgets observed colors | 1 |
| `features/chat/__tests__/chat-channel-colors-test.ts` | new | - | (A2) E17-E20 | 1 |
| `features/chat/chat-channels.ts` | new | - | channel registry (amended: see A2, `ansi` becomes `startColor`): ordered list of every subtype with label, badge, ANSI index (the color the game sends for the channel, as the web client shows it, step 1.1), send verb (null until the owner confirms), recipient flag; `channelTextColor`, `channelTint`, `isSendable`, `CHANNEL_ORDER` | 1 |
| `app/(tabs)/chat.tsx` | 24-48, 78-80, 131 | `const BADGE`, `function badge(`, `styles.badge` | remove `BADGE`/`FALLBACK_BADGE`; rows take label and color from `chat-channels.ts` | 1 |
| `features/connection/connection-manager.ts` | 374-379 | `sendProgrammatic(line: string): boolean` | add `sendChatLine(line)` next to it: raw outbound job like `sendProgrammatic`, but `;` allowed; refuses only when not connected or the line holds `\r`/`\n`; returns `'queued' \| 'disconnected' \| 'line-break'` | 2 |
| `features/chat/chat-send.ts` | new | - | `buildChatCommand(channelId, body, recipient?)` (the one expansion point of the send verb) and `sendChatMessage(...)` calling `connectionManager.sendChatLine` | 2 |
| `features/chat/chat-settings-storage.ts` | 11-28 | `export interface ChatSettings`, `DEFAULT_CHAT_SETTINGS` | add `hiddenChannels: string[]` and `pinnedChannels: string[]` (default empty) | 3 |
| `features/chat/chat-settings-storage.ts` | 31-46 | `function normalize(`, `function toStored(` | read both lists strictly (known channel ids only, deduplicated); store each only when non-empty | 3 |
| `features/chat/chat-settings-storage.ts` | 82-88 | `export async function saveChatSettings` | await `loadChatSettings()` before merging a patch, so an early save cannot overwrite unloaded stored values | 3 |
| `features/chat/chat-view-store.ts` | new | - | memory store: discovered channels, selected view, destination, draft (text, destination, recipient), per-view last-seen id and scroll offset; `useSyncExternalStore` hooks; clears the recipient on session end (`features/connection/session-gate.ts:73` `subscribeSession`) | 3 |
| `features/chat/chat-store.ts` | 25 | `export function appendChatMessage` | after `notify()`, call `noteChannelSeenInFeed(subtype, id)` of the view store (O(1) per line) | 3 |
| `components/chat/ChannelTabStrip.tsx` | new | - | horizontal scrollable tabs: All plus visible channels, selected tab kept in view, unread marker, a "+ Channels" entry | 4 |
| `components/chat/ChatComposer.tsx` | new | - | `PlainTextInput` with persistent `accessibilityLabel`, destination chip with chevron, destination-aware placeholder, Tell recipient field, Send button, refusal line | 4 |
| `components/chat/DestinationPicker.tsx` | new | - | `Modal` list of every sendable channel (active and inactive), safe-area padded | 4 |
| `app/(tabs)/chat.tsx` | 146-152, 341-404 | `export default function ChatScreen()`, `<SafeAreaView` | filter `messages` by the selected view; tab strip under the header; composer under the list; keyboard overlap via `useKeyboardOverlap` (`hooks/useKeyboardOverlap.ts:35`) | 4 |
| `components/chat/ChannelListSheet.tsx` | new | - | all channels with show/hide and pin switches, opened from "+ Channels"; selecting an inactive channel opens it | 5 |
| `hooks/useChannelSwipe.ts` | new | - | `PanResponder` (pattern `components/hud/FloatingPanel.tsx:106`) that claims only a clearly horizontal move past a threshold outside the edge zone; next / previous in visible order, stopping at the ends | 6 |
| `app/(tabs)/chat.tsx` | 186-310 | `const listHeightRef`, `const handleJumpToLive` | save the scroll offset and at-bottom state per view on switch and restore it; incoming lines do not pin a view that is not at the bottom | 6 |
| `hooks/useChatLayout.ts` | new | - | layout from `useWindowDimensions`: `strip`, `compact-sidebar`, `sidebar` with named breakpoint constants | 7 |
| `components/chat/ChannelSidebar.tsx` | new | - | vertical channel list with the same entries and markers as the strip; collapsible in `compact-sidebar` | 7 |
| `components/chat/ChannelTabStrip.tsx`, `ChannelSidebar.tsx`, `ChatComposer.tsx`, `app/(tabs)/chat.tsx` | new / 410 | `safe: { flex: 1, backgroundColor: '#1E1E1E' }` | channel tint (selected tab and chip about 12%, history about 7%) over the neutral dark surface; solid fallback when reduced transparency is on (`AccessibilityInfo.isReduceTransparencyEnabled`, iOS) | 7 |
| `features/chat/__tests__/chat-classifier-test.ts` | existing | - | shout cases | 1 |
| `features/chat/__tests__/chat-channels-test.ts` | new | - | registry and contrast | 1 |
| `features/connection/__tests__/connection-manager-send-test.ts` | existing | - | `sendChatLine` cases | 2 |
| `features/chat/__tests__/chat-send-test.ts` | new | - | literal-text and refusal cases | 2 |
| `features/chat/__tests__/chat-settings-storage-test.ts` | existing | - | lists, strict read, early save | 3 |
| `features/chat/__tests__/chat-view-store-test.ts` | new | - | destination, draft, discovery, unread, session end | 3 |
| `components/__tests__/ChatComposer-test.tsx`, `ChannelTabStrip-test.tsx`, `ChannelListSheet-test.tsx`, `ChannelSidebar-test.tsx` | new | - | component behaviour | 4, 5, 7 |
| `components/__tests__/ChatScreen-test.tsx` | existing | `describe('the Chat screen'` | filtering, composer wiring, scroll per view, layouts | 4, 6, 7 |
| `hooks/__tests__/useChannelSwipe-test.ts`, `useChatLayout-test.ts` | new | - | gesture and layout rules | 6, 7 |
| `features/chat/.annotated`, `features/chat/.ai-context` | - | - | entries for `chat-channels.ts`, `chat-send.ts`, `chat-view-store.ts`; settings lists | 1, 2, 3 |
| `components/chat/.annotated`, `components/.annotated` | - | `/ChatSettingsSheet.tsx` | entries for the new components | 4, 5, 7 |
| `app/(tabs)/.annotated` | 6-7 | `/chat.tsx` | the screen's new structure and why view state lives in a store | 4, 6 |
| `hooks/.annotated` | - | - | `useChannelSwipe`, `useChatLayout` | 6, 7 |
| `utils/.annotated` | - | - | `ansi16Color` export | 1 |
| `features/connection/.annotated` | - | - | `sendChatLine` versus `sendProgrammatic` | 2 |
| `MOB: docs/features/chat.md` | new | - | developer doc: registry, send path, view store, layouts; the After diagrams W1-W3 | 2, 8 |
| `MOB: docs/reference/mobile.md` | 13, 55-58, 76-82, 152-168 | `/(tabs)/chat`, `### Chat`, `### \`features/chat/\``, `### AsyncStorage Keys (known)` | new components and modules, the `chat:settings` shape with the two lists | 4, 5, 8 |
| `MOB: docs/features/play-connection.md` | 178-192 | `### AnsiParser (\`utils/AnsiParser.ts\`)` | list the `ansi16Color` export | 1 |
| `MOB: docs/features/autopilot.md` | 108 | `**Sending.** A program (the engine) sends` | one sentence: chat composer messages use `sendChatLine`, which allows `;` | 2 |
| `MOB: docs/reference/game-client.md` | 123 | `**Chat pane**` | mobile now has channel tabs and a composer; shout classified on both | 8 |
| `SA: docs/game/chat-panes.md` | 110-125 | `## The mobile app (` | mobile has tabs, composer and per-channel markers; the comparison table | 8 |
| `MOB: CLAUDE.md`, `MOB: docs/features/background-connection.md` | 53, 136 / 7, 36 | `AnsiParser`, `connection-manager.ts` | checked, no change expected (named by the doc-impact check; neither describes what changes) | 8 |

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| R1 | CMDTPL-02 | composer body holds `;`, starts with `~` or a repeat prefix, or contains a line break | exactly one socket line equal to the built command for `;` and prefixes, no `processUserInput` call; a line break refused with `'line-break'`, draft kept, refusal shown | Phase 2: `connection-manager-send-test.ts`, `chat-send-test.ts`; Phase 4: `ChatComposer-test.tsx` (refusal line shown, text kept) |
| R2 | CMDTPL-01 | the send verb and the Tell recipient are filled into one command | one expansion function (`buildChatCommand`) used by every send; no other code builds a channel command | Phase 2: `chat-send-test.ts` (every channel), Phase 8 grep check that no other module concatenates a send verb |
| R3 | COMPOSE-01 | draft open, then tab tap, swipe, sidebar tap or an incoming line on another channel | the draft keeps its destination; only an explicit pick moves it | Phase 3: `chat-view-store-test.ts`; Phase 6: `ChatScreen-test.tsx` (swipe with a draft, then send, asserts original channel) |
| R4 | ANSI-03 | label, chip and tab text take an ANSI palette color, with and without the tint behind | every channel's text color is at least 4.5:1 on its actual background; a dark entry uses its bright variant | Phase 1: `chat-channels-test.ts` (every channel, plain surface); Phase 7: same test against the tinted surfaces |
| R5 | POINTER-04 | horizontal swipe over the vertically scrolling history | claims only `abs(dx) > threshold` with `abs(dx) > 2 * abs(dy)`, starting outside the edge zone; vertical moves stay with the list | Phase 6: `useChannelSwipe-test.ts`; Phase 6 UI check (vertical fling on the emulator still scrolls) |
| R6 | POINTER-02 | the swipe reads the drag distance | decide from `gestureState.dx`/`dy` of the release event, never from state updated during the move | Phase 6: `useChannelSwipe-test.ts` (release decides from the event's values) |
| R7 | TH-01 | the picker, channel list and sidebar can overflow | dark scroll indicator (`indicatorStyle="white"` on iOS) and no light flash on the dark sheet | Phase 4 and 5 UI checks (picker and list scrolled, indicator visible on dark); Phase 7 sidebar capture |
| R8 | TH-02 | composer input and recipient field | input background, text color and Android underline (`underlineColorAndroid="transparent"`) match the dark chat surface | Phase 4: `ChatComposer-test.tsx` (style props asserted), Phase 4 UI capture |
| R9 | TH-03 | tabs, chip, Send, switches have pressed, disabled and selected states | each state styled: selected tab tinted and marked, Send disabled when nothing can be sent | Phase 4: `ChannelTabStrip-test.tsx` (`accessibilityState.selected`), `ChatComposer-test.tsx` (disabled state); UI captures |
| R10 | TH-04 | placeholder, caret, selection colors of the composer | `placeholderTextColor`, `selectionColor`, `cursorColor` set from the chat palette | Phase 4: `ChatComposer-test.tsx` (props asserted) |
| R11 | SETTINGS-01 | saving `hiddenChannels` / `pinnedChannels` after a merge with defaults | an empty list is not written, so an untouched default follows future defaults | Phase 3: `chat-settings-storage-test.ts` (stored JSON has no empty list) |
| R12 | SETTINGS-02 | deciding a list equals its default | empty list means default; order of stored ids is not compared for equality | Phase 3: `chat-settings-storage-test.ts` |
| R13 | SETTINGS-03 | the Chat screen and the sheet hold settings | both subscribe (`subscribeChatSettings`); neither keeps a patched copy | Phase 5: `ChannelListSheet-test.tsx` and `ChatScreen-test.tsx` (toggle in the sheet, screen tabs update) |
| R14 | SETTINGS-04 | settings written from the Settings tab, the gear sheet and the channel list | every write goes through `saveChatSettings` and its `normalize` | Phase 3: `chat-settings-storage-test.ts` (unknown ids and non-arrays dropped on read and save) |
| R15 | SETTINGS-07 | `toStored` rebuilds the stored object | the new lists survive `toStored`/`normalize` round trips together with `strictChatFormat` and `unreadDot` | Phase 3: `chat-settings-storage-test.ts` (round trip with all four fields) |
| R16 | PORT-02 | a save before `loadChatSettings` finished | the save waits for the load and merges onto the stored values | Phase 3: `chat-settings-storage-test.ts` (stored `unreadDot: true` survives a `hiddenChannels` save issued before load) |
| R17 | PORT-01 | the shout rule is ported from the web classifier | the mobile copy matches the web rule; the web's shout test lines (`SA: .../strict-chat-classifier.test.ts:246-251`, names replaced by placeholders) pass on mobile, and the quote-less taunt line is not shout | Phase 1: `chat-classifier-test.ts` |
| R18 | PORT-03, CONNLIFE-02 | the Tell recipient is a character name typed in this session | the recipient is cleared when the session ends (`subscribeSession` reports ended); destination and draft text stay | Phase 3: `chat-view-store-test.ts` (session end clears recipient only) |
| R19 | CONNLIFE-02 | composer shows send as possible after a drop | Send enabled only while `connectionManager.getState().status` is connected, read live through `subscribeState` | Phase 4: `ChatComposer-test.tsx` (status change disables Send, draft kept) |
| R20 | LIVESTRM-01 | the view store follows the live chat feed | no second message copy: the store keeps ids and offsets only (bounded by the 22 channels plus All); its listener is module-level and the screen's subscriptions return their unsubscribe | Phase 3: `chat-view-store-test.ts` (no message arrays held, unsubscribe after unmount stops updates) |
| R21 | INSET-01 | composer at the bottom, picker and channel list as Modals | composer above the keyboard (keyboard overlap) and above the tab bar; Modals read their own insets and pad every side (pattern `components/chat/ChatSettingsSheet.tsx`) | Phase 4 and 5: component tests with insets; UI captures with the keyboard open and in landscape |
| R22 | INSET-02 | the sidebar is a column of controls on the left edge | scrolls on short windows, respects the left safe-area inset, and its swipe area ignores the edge zone | Phase 7: `ChannelSidebar-test.tsx` (scrolls, inset padding); Phase 7 landscape capture |
| R23 | UNREAD-01 | per-channel unread markers from a last-seen id | the baseline per channel is the newest id when the Chat screen first shows it, so history present before is not unread; own lines never count (`isOwnChatLine`) | Phase 6: `chat-view-store-test.ts` (baseline), `ChannelTabStrip-test.tsx` |
| R24 | UNREAD-02 | the Chat screen is frozen while another tab is open | markers derive from the store, so they are correct on focus; the bottom-tab dot keeps its existing store (`chat-unread-store.ts`) | Phase 6: `chat-view-store-test.ts` (lines added with no screen mounted, markers correct on mount) |
| R25 | ANSI-01 | rows draw coloured game text | in-band ANSI in the message is kept (rows still parse `stripChatDisplayText(rawText)`); only the badge and surfaces take the channel color | Phase 1: `ChatScreen-test.tsx` (a coloured line keeps its segment colors) |
| R26 | PRIVNAME-01 | fixtures and captures | test lines use placeholder speakers; emulator captures use throwaway characters on the local simulacrum only | every phase's tests; UI checks per `SA: docs/claude/emulator-testing.md` |
| R27 | TESTENV-01 | emulator UI checks | preflight before the app talks to anything; game connection to the local simulacrum only; no sign-in needed for Chat | every UI check (preflight output recorded in test-results.md) |
| R28 | TESTENV-02 | fixtures from real output | no captured game line or log is committed; all fixtures are written by hand with placeholders | every phase's tests (review of fixtures in Phase 8) |
| E1 | - | body empty or only whitespace | Send disabled; Enter does nothing; nothing reaches the socket | Phase 2: `chat-send-test.ts` (`'empty'`), Phase 4: `ChatComposer-test.tsx` |
| E2 | - | All view selected | All is never a destination; entering All keeps the last destination; with none set, the chip reads "Choose channel" and Send is disabled | Phase 3: `chat-view-store-test.ts`; Phase 4: `ChatComposer-test.tsx` |
| E3 | - | a channel whose send verb is not confirmed | not offered in the picker and not set as destination by a tab tap (the tab still shows its history) | Phase 2: `chat-send-test.ts` (`'not-sendable'`), Phase 4: `DestinationPicker` cases in `ChatComposer-test.tsx` |
| E4 | - | Tell destination | recipient field shown; Send disabled until the recipient is one word without spaces, `;` or line breaks; the body is still sent untouched | Phase 2: `chat-send-test.ts`; Phase 4: `ChatComposer-test.tsx` |
| E5 | - | send while disconnected | `'disconnected'`: refusal line, draft and destination kept, no queue entry | Phase 2: `connection-manager-send-test.ts`; Phase 4: `ChatComposer-test.tsx` |
| E6 | - | a channel's first message (incoming or own echo) | it appears in the tabs in registry order, never selected automatically, existing tabs not reordered | Phase 3: `chat-view-store-test.ts`; Phase 4: `ChannelTabStrip-test.tsx` |
| E7 | - | the literal-text table of item.md (`ooc Hello everyone`, `OOC rules have changed.`, `CG has been inactive lately.`, `CT isn't working for me.`, `Say what you want.`, `cg Ready for battle` on OOC) | each body is sent unchanged after the selected channel's verb; none is redirected | Phase 2: `chat-send-test.ts` (one case per row) |
| E8 | - | hiding a channel | its history stays in All and in the store; hiding the selected view moves the view to All; hiding the destination keeps the destination until the player picks another | Phase 5: `ChannelListSheet-test.tsx`, `chat-view-store-test.ts` |
| E9 | - | swipe at the first or last visible view | stops, no wrap-around | Phase 6: `useChannelSwipe-test.ts`, `ChatScreen-test.tsx` |
| E10 | - | rotation, split screen, DeX window resize | layout changes without losing draft, destination, selected view or scroll offset | Phase 7: `ChatScreen-test.tsx` (dimensions changed mid-draft), Phase 7 UI captures |
| E11 | - | screen readers | the input keeps an `accessibilityLabel` naming the destination when the placeholder is gone; tabs have `accessibilityRole="tab"` and selected state; the chip reads "Destination: <channel>"; markers have hidden text | Phase 4: `ChatComposer-test.tsx`, `ChannelTabStrip-test.tsx`; Phase 7: `ChannelSidebar-test.tsx` |
| E12 | - | the 500-message cap drops the oldest line of a filtered view | the filtered list stays anchored (`maintainVisibleContentPosition`), a saved offset beyond the content is clamped | Phase 6: `ChatScreen-test.tsx` (501st line with a saved offset) |
| E13 | - | own echo of a composer send | the echoed line (`You gossip '...'` and the other own forms the classifier knows) files into the sent channel; a channel whose echo is not recognised still sends, and the gap is recorded | Phase 4 UI check on the local simulacrum (send on each confirmed channel, echo seen in its tab), results in test-results.md |
| E14 | - | per-line cost while Chat is open | filtering is memoised on the messages array identity and the view; the view store does O(1) work per line | Phase 3: `chat-view-store-test.ts` (one call per line, no scan); Phase 4: `ChatScreen-test.tsx` (filter not recomputed for an unrelated render) |
| E15 | - | reduced transparency (iOS) | tints replaced by solid surfaces with the same contrast | Phase 7: `ChatScreen-test.tsx` with `isReduceTransparencyEnabled` mocked true |
| E17 | - | (A2) a channel's color is read from its line | the color is the foreground in effect at the channel verb, not the speaker's color when the two differ | Phase 1: `chat-channel-colors-test.ts` |
| E18 | - | (A2) a line carries no color at the read point, or the channel has had no line yet | the tab keeps the last observed color, else the starting color (OOC, C Gossip), else neutral | Phase 1: `chat-channel-colors-test.ts` |
| E19 | - | (A2) the player's own echo or an unclassified line | does not change the channel's color, so the tab does not flip between your echo color and other players' color | Phase 1: `chat-channel-colors-test.ts` |
| E20 | - | (A2) the game uses a 256-color or true-color code | the resolved color is used and passes the contrast rule (R4) | Phase 1: `chat-channel-colors-test.ts`, `chat-channels-test.ts` |
| E21 | - | (A3) a channel with two send targets (Ask/Answer, Community) | opening its tab with an empty draft does not guess a target: it keeps the target last used for that channel this session, else none and the chip asks to choose; each target sends its own command | Phase 2: `chat-send-test.ts` (each target's line); Phase 3: `chat-view-store-test.ts`; Phase 4: `ChatComposer-test.tsx` |
| E16 | - | narrow width (under 360 dp) | placeholder falls back to `Message (no command needed)`; chip stays visible | Phase 4: `ChatComposer-test.tsx` |

Classifiers not applicable:
- TH-05: the Chat screen uses a fixed dark palette (`app/(tabs)/chat.tsx:410`) and follows no live theme switch; this plan adds none.
- SETTINGS-05: no stored data is rewritten on load; the new lists are read with defaults, no migration.
- SETTINGS-06: no default is seeded into the new lists; empty is the only default.
- ANSI-02: no new BEL or OSC stripping; rows keep using `stripChatDisplayText` unchanged.
- CONNLIFE-01: the plan owns no socket; `sendChatLine` enqueues on the existing queue, whose dispatch re-checks the status (`connection-manager.ts:347-349`).
- CONNLIFE-03: chat settings and the view store are device-wide, not per connection or server.
- POINTER-01: message rows have no press targets; the tab strip and sidebar sit outside the swipe area.
- POINTER-03: no wheel handler is added; on DeX the list's own wheel scrolling is untouched.

## Verification toolbox

All commands from `MOB:` (`ShatteredArchive-Mobile-Apps/`), pnpm only (`SA: CLAUDE.md`):
- Typecheck: `pnpm --dir dsl-client exec tsc --noEmit` (the package has no `typecheck` script; `typescript ~6.0.3` is a dependency, `dsl-client/package.json:79`).
- Lint: `pnpm --dir dsl-client lint`.
- Tests: `pnpm --dir dsl-client test --runInBand` (the hook requires `--runInBand`); one area: `pnpm --dir dsl-client test --runInBand features/chat components/__tests__/Chat hooks/__tests__/useChannel`.
  Filter output: `... 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"`.
- Coverage of new code: `pnpm --dir dsl-client test --runInBand --coverage --collectCoverageFrom="features/chat/**/*.ts" --collectCoverageFrom="components/chat/**/*.tsx" --collectCoverageFrom="hooks/useChannelSwipe.ts" --collectCoverageFrom="hooks/useChatLayout.ts" --collectCoverageFrom="app/(tabs)/chat.tsx"`.
- Build: no separate JS build; the Android dev build served by Metro is the UI check's build. No native change, so no `expo prebuild`.
- API check: none (no endpoint changes).
- UI checks: per `SA: docs/claude/emulator-testing.md` on `emulator-5554` only, with the session tool it names (`node C:/Projects/Shattered-AI/tools/mobile-test/session.mjs up --planned-phase`, then `down --reset`). On 2026-11-28 `session.mjs` was not found in `C:/Projects/Shattered-AI/tools/mobile-test/` (it holds `smoke-test.mjs`, `verify-smoke.mjs`, `flows/`, `lib/`); `/implement-plan` confirms the tool before the first UI check and asks the owner if it is still missing. Connect to the local simulacrum with a throwaway character (no sign-in needed for Chat). Captures: `adb -s emulator-5554 exec-out screencap -p > <item>/screenshots/incremental/phase-NN_<name>.png`; landscape: `adb -s emulator-5554 shell settings put system accelerometer_rotation 0` then `user_rotation 1`, restored to `0` afterwards; a wide window: `adb -s emulator-5554 shell wm size 1600x2560` and `wm density 320`, restored with `wm size reset` and `wm density reset`. Open every capture before relying on it.
- Doc impact: `node SA:scripts/check-doc-impact.mjs <item folder> C:/Users/mfkol/Projects/ShatteredArchive-Mobile-Apps` (and once with the SA repo root for `SA: docs/game/chat-panes.md`).

## Phases

### [x] Phase 0 — Green baseline: config-plugin fixtures keep LF on Windows (added by A1)
Goal: the `dsl-client` test suite is green before Phase 1 starts.
Depends on: nothing
Workflow: none

Work
- [x] 0.1 `MOB: .gitattributes` (new): `dsl-client/plugins/__tests__/fixtures/** text eol=lf`, with a comment saying why; the four Podfile fixtures
  restored from the index as LF (they were CRLF in the Windows working copy under `core.autocrlf=true`, and `plugins/withFmtConstevalFix.js` matches
  `post_install do |installer|` followed by `\n`, so it patched nothing).
- [x] 0.2 Tests: None - the existing `plugins/__tests__/withFmtConstevalFix-test.js` (8 failing cases) is the proof; it passes with LF fixtures.
- [x] 0.3 Docs and indexes: the `.gitattributes` comment records the reason; no feature or user-visible effect.

Sign-off
- [x] 0.S Exit gate verified and recorded in test-results.md (2026-11-28): typecheck · lint (0 errors) · all `dsl-client` tests (174 suites, 2885
  passed, 3 skipped as before)

State on exit: baseline green; no app code changed.

### [ ] Phase 1 — Channel registry, ANSI channel colors and shout

Goal: every chat subtype, including the new `shout`, has one registry entry with an ANSI color that passes contrast, and today's list draws its badges from it.
Depends on: nothing
Workflow: W1

Work
- [x] 1.1 (amended: see A2 — colors now come from the incoming lines; this step only collects the send verbs and confirms the two starting
  colors. Original text kept below.) Channel colors and send verbs, matching the web client (owner's requirement, 2026-11-28: "match the web client's channel color").
  The web client has no per-channel color table: its pills are neutral (`SA: apps/game-client/src/styles/ChatPane.module.scss:83-115`) and each
  message shows the colors the game sends in the line, through the same 16-color palette the app uses
  (`SA: utils/utils-client/src/ansi-to-html.ts:35-51` equals `utils/AnsiParser.ts:5-10`). So a channel's color is **the ANSI foreground the game
  sends for that channel's lines**, as the web client shows it. Fill the table below from lines of each channel on the local simulacrum (the SGR
  code that colors the channel text, read from the raw line; not a name colored by the highlighter or People plugin), then have the owner confirm
  it (AskUserQuestion). A channel no line was seen for is asked of the owner. Ask the owner for each destination channel's send verb (the command
  DSL takes before the message) and whether it needs a recipient. Record everything in this plan (A-entry). A channel without a confirmed verb keeps
  `sendVerb: null`; one without a confirmed color uses the neutral fallback, never a guessed color.

  | Channel | Label | ANSI index (source: the game's own line color, as in the web client) | Send verb |
  |---|---|---|---|
  | `ooc` | OOC | expected 14 light cyan (item.md), confirm from a line | owner |
  | `cgossip` | C Gossip | expected 9 bright red (item.md), confirm from a line | owner |
  | `gossip`, `say`, `yell`, `shout`, `radio` | Gossip, Say, Yell, Shout, Radio | from a line, confirmed | owner |
  | `tell` | Tell | from a line, confirmed | owner, needs recipient |
  | `gtell`, `clan`, `oclan`, `king`, `oking`, `askanswer`, `whisper`, `pray`, `newbie`, `quest`, `bb`, `auction`, `grats`, `community` | today's labels | from a line, confirmed | none in this release (read-only tabs) unless the owner names one |
- [x] 1.1a (A2) Send verbs: ask the user for the command of each destination channel (OOC, Gossip, C Gossip, Say, Yell, Shout, Tell with
  recipient, Radio); every other channel stays read-only. Starting colors (used until a channel's first line from another player arrives): OOC light
  cyan (palette 14) and C Gossip bright red (palette 9) from item.md; every other channel neutral (`#D0D0D0`).
  Starting colors supplied by the user 2026-11-28 (as seen in the web client; they replace the two above), with the palette entry or DSL code
  each maps to (`SA: apps/game-client/src/features/chat/dsl-to-ansi.ts:4-31`):

  | Channel | User's color | Palette / code |
  |---|---|---|
  | `gossip` | white | 15 (`{W`), confirmed |
  | `cgossip` | lt red | 9 (`{R`) |
  | `bb` | magenta | 5 (`{m`) |
  | `ooc` | Lt Cyan | 14 (`{C`) |
  | `auction` | cyan | 6 (`{c`) |
  | `askanswer` | Lt yellow | 11 (`{Y`) |
  | `quest` | lt magenta | 13 (`{M`) |
  | `grats` | lt cyan | 14 (`{C`) |
  | `radio` | brown | 256-color 130 (`{n`) |
  | `newbie` | Lt Yellow | 11 (`{Y`) |
  | `clan` | Lt Green | 10 (`{G`) |
  | `oclan` | cyan | 6 (`{c`) |
  | `community` | Lt Green | 10 (`{G`) |
  | `shout` | Lt Yellow | 11 (`{Y`) |
  | `tell` | white | 15 (`{W`), confirmed |
  | `say` | `{g` | 2 |
  | `gtell` | `{C` | 14 |
  | `king` | `{R` | 9 |
  | `oking` | `{c` | 6 |
  | `whisper` | `{c` | 6 |
  | `pray` | `{G` | 10 |
  | `yell` | `{Y` | 11 |

  Send verbs supplied by the user 2026-11-28: Tell is `tell <recipient> <message>` (recipient first, one word). `askanswer` has two commands, `ask
  <question>` and `answer <answer>` (DSL help "ASK ANSWER"), and `community` covers two kingdom channels (Shalonesti and Thaxanos), because the
  classifier files both commands of each under one subtype on web and mobile alike (`SA: .../strict-chat-classifier.ts:133-137`, `:175`). How a
  tab with several send commands works: see A3.

  Send commands supplied by the user 2026-11-28 (every channel is sendable; `<message>` follows the command):

  | Channel | Send command(s) |
  |---|---|
  | `say` `gtell` `yell` `shout` `cgossip` `gossip` `oking` `king` `oclan` `clan` `ooc` `whisper` `pray` `radio` `newbie` `quest` `auction` `grats` | the channel id itself (`say <message>`, `gtell <message>`, ...) |
  | `tell` | `tell <recipient> <message>` |
  | `askanswer` | two destinations: Ask `ask <message>`, Answer `answer <message>` |
  | `bb` | `bloodbath <message>` |
  | `community` | two destinations: Shalonesti `shalonesti <message>`, Thaxanos `thaxanos <message>` |

  Contrast (R4) still applies: magenta (5), cyan (6) and brown (130) are checked against the dark surface and shown brightened if below 4.5:1.
- [x] 1.2 `utils/AnsiParser.ts:5` (`const ANSI16 = [`): export `ansi16Color(index: number): string` (0-15, out of range returns the default foreground
  `#D0D0D0` of `:84`) and `ansiColorAt(rawLine: string, rawIndex: number): string | null` (the foreground in effect at that offset of the raw line,
  16-color, 256-color and true-color SGR alike, as `parseAnsi` resolves them; null when none is set). (amended: see A2)
- [x] 1.2a (A2) New `features/chat/chat-channel-colors.ts`: `readChannelColor(rawLine)` returns the foreground in effect at the channel verb
  (`probeChatRange(...).verbStart`, a raw-line offset, `features/chat/chat-probe.ts:9`), else the first
  foreground of the line, else null. `noteChannelLine(subtype, rawLine)` keeps the latest non-null color per channel in memory, skipping own lines
  (`isOwnChatLine`, `features/chat/chat-display-text.ts`) and lines without a subtype; `getChannelColor(id)` returns the observed color, else the
  starting color of 1.1a, else neutral; `subscribeChannelColors`. Called from `features/chat/chat-store.ts:25` (`appendChatMessage`) after
  `notify()`; `clearChatMessages` forgets the observed colors. A message row uses its own line's color (`readChannelColor(item.rawText)`), so a
  row always shows the color the game sent with it.
- [x] 1.3 `features/chat/chat-classifier.ts:2-5` and `:63`: add `'shout'` to `ChatSubtype`; after the yell rule add the web's two anchored shout
  rules (`SA: apps/game-client/src/features/chat/strict-chat-classifier.ts:102-103`).
- [x] 1.4 New `features/chat/chat-channels.ts`: `ChannelInfo { id, label, badge, ansi, sendVerb: string | null, needsRecipient }`, `CHANNELS`
  (registry order = the table order above), `channelInfo(id)` (fallback entry for an unknown or missing subtype), `channelTextColor(id, background)`
  (palette color, or its bright variant `index | 8` when below 4.5:1), `channelTint(id, alpha)` (rgba of the palette color), `isSendable(id)`.
  (amended: see A2 — `ansi` becomes `startColor: string | null`; `channelTextColor(color, background)` and `channelTint(color, alpha)` take the
  color from `getChannelColor` or the row's own line; below 4.5:1 a palette color uses its bright variant and any other color is lightened toward
  `#D0D0D0` until it passes)
- [x] 1.5 `app/(tabs)/chat.tsx:24-48`, `:78-80`, `:131`: remove `BADGE`, `FALLBACK_BADGE` and `badge()`; `ChatRow` uses `channelInfo(item.subtype).badge`
  and `channelTextColor`.
- [x] 1.6a (A2) Tests: new `features/chat/__tests__/chat-channel-colors-test.ts`: a line colored light cyan at the verb gives that color for its
  channel (E17); the speaker in one color and the verb in another gives the verb's color (E17); a line with no color keeps the last observed color,
  then the starting color, then neutral (E18); own lines and lines without a subtype change nothing (E19); 256-color and true-color codes give their
  resolved color (E20); `clearChatMessages` forgets observed colors; one O(1) update per line (E14). `utils/__tests__` (AnsiParser):
  `ansiColorAt` across reset, bright, 256 and true-color codes. `chat-channels-test.ts`: contrast of every palette entry, and of a dark 256-color
  sample, after `channelTextColor` (R4). Fixtures are written by hand with placeholder speakers (R26, R28).
- [x] 1.6 Tests: `features/chat/__tests__/chat-classifier-test.ts`: `You shout 'Over here!'`, `You shout (Elvish) 'Over here!'`,
  `<Speaker> shouts 'Over here!'`, `<Speaker> shouts (Elvish) 'Over here!'` are `shout`; `<Speaker> shouts a harsh string of insults at you!` is not;
  `yell` lines unchanged (R17). New `features/chat/__tests__/chat-channels-test.ts`: every `ChatSubtype` value has exactly one entry; order matches
  `CHANNELS`; unknown id returns the fallback; every entry's `channelTextColor` reaches 4.5:1 on `#1E1E1E` (WCAG formula in the test) (R4);
  `isSendable` false for a null verb; `ansi16Color` bounds. `components/__tests__/ChatScreen-test.tsx`: a `gossip` row's badge has the registry color;
  a line with its own ANSI colors keeps them (R25).
- [ ] 1.7 UI check: Chat screen with a few channels on the emulator (portrait), `phase-01_ansi-badges.png`; badges readable on the dark surface. not done: superseded by the owner's device passes, see A18
  deferred: the emulator does not boot on this machine (`mke2fs failed` while provisioning the AVD disks, also from Android Studio) and no `Pixel8`
  AVD exists; the user deferred it on 2026-11-28 to their own sign-off testing (badge colours compared with the web client). Owned by A5.
- [x] 1.8 Docs and indexes: `features/chat/.annotated` (`/chat-channels.ts`: the one place a channel's label, color and verb live; why text colors
  use the bright variant), `features/chat/.annotated` `/chat-classifier.ts` (shout ported from the web rule, change both), `utils/.annotated`
  (`ansi16Color`); `MOB: docs/features/play-connection.md:178` (export listed). End-user: the badge colors change; no help text needed (labels unchanged).

Sign-off
- [ ] 1.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests of `dsl-client` (a failing test is fixed
  now, even if this phase did not write it) · coverage of new code · UI check done · the doc-impact check reports 0 unresolved · the After diagram of
  W1 matches the classification and badge part as built

State on exit: badges use ANSI colors and shout lines are classified; no tabs, no composer yet. Nothing is sendable from Chat yet.

### [x] Phase 2 — One-line chat send path

Goal: code can send a chat message to a confirmed channel as exactly one raw line, with `;` kept and every refusal reported, without any UI.
Depends on: Phase 1
Workflow: W2

Work
- [x] 2.1 `features/connection/connection-manager.ts:374-379` (`sendProgrammatic`): add `sendChatLine(line: string): 'queued' | 'disconnected' |
  'line-break'` below it: `'disconnected'` unless connected, `'line-break'` for `\r` or `\n`, otherwise `this.outbound.enqueue({ kind: 'sendRaw', line })`.
  Doc comment: why `;` is allowed here and refused in `sendProgrammatic`.
- [x] 2.2 New `features/chat/chat-send.ts`: `buildChatCommand(channelId, body, recipient?)` returns `{ ok: true, line }` or `{ ok: false, reason:
  'empty' | 'not-sendable' | 'no-recipient' | 'bad-recipient' | 'line-break' }`; the line is `<verb> <body>` or `<verb> <recipient> <body>`, the body
  copied unchanged (no trim, no case change, no prefix check). `sendChatMessage(...)` builds and calls `connectionManager.sendChatLine`, returning the
  combined result.
- [x] 2.3 Tests: `features/connection/__tests__/connection-manager-send-test.ts`: `sendChatLine("gossip a; b")` sends exactly one socket line
  `gossip a; b` and `processUserInput` is not called; `~` and a repeat prefix go through unchanged; `\n` returns `'line-break'` and sends nothing;
  disconnected returns `'disconnected'` and enqueues nothing; `shatteredarchive:command-sent` fires once (R1, E5). New
  `features/chat/__tests__/chat-send-test.ts`: every row of the literal-text table (E7), empty and whitespace body (E1), null verb (E3), Tell with no,
  spaced, `;` or multi-line recipient (E4), body with `;` (R1), one expansion function used for every channel (R2). Uses a test registry with
  placeholder verbs so the tests do not depend on 1.1's answers.
- [x] 2.4 Docs and indexes: `features/connection/.annotated` (`sendChatLine` beside `sendProgrammatic`: same raw job, different refusal rule, and
  why); `features/chat/.annotated` (`/chat-send.ts`); `MOB: docs/features/autopilot.md:108` (one sentence on `sendChatLine`); new
  `MOB: docs/features/chat.md` with the send path and the W2 After diagram. End-user: no user-visible effect yet (no UI in this phase).

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-11-28): build · typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  the doc-impact check reports 0 unresolved · the After diagram of W2 matches `sendChatLine` and `buildChatCommand` as built

State on exit: the send path exists and is tested; nothing in the app calls it yet.

### [x] Phase 3 — Channel visibility settings and the chat view store

Goal: the app knows, in memory, which channels are discovered, which view is selected, where the draft goes and what is unread, and stores only
which channels are hidden or pinned.
Depends on: Phase 1
Workflow: W1, W3

Work
- [x] 3.1 `features/chat/chat-settings-storage.ts:11-28`: add `hiddenChannels: string[]` and `pinnedChannels: string[]` to `ChatSettings` and
  `DEFAULT_CHAT_SETTINGS` (both `[]`).
- [x] 3.2 `features/chat/chat-settings-storage.ts:31-46` (`normalize`, `toStored`): read each list strictly (an array of known channel ids,
  deduplicated, anything else dropped); store a list only when non-empty, keeping the `...rest` spread so all fields survive.
- [x] 3.3 `features/chat/chat-settings-storage.ts:82-88` (`saveChatSettings`): `await loadChatSettings()` before merging the patch.
- [x] 3.4 New `features/chat/chat-view-store.ts`: state `{ discovered: Set<ChatSubtype>, view: 'all' | ChatSubtype, destination: ChatSubtype | null,
  draft: { text, destination, recipient }, lastSeen: Map<view, id>, scroll: Map<view, { offset, atBottom }> }`. Actions: `noteChannelSeenInFeed`,
  `selectView` (sets the destination to the view only when it is a sendable channel and the draft text is empty), `setDestination` (explicit, moves
  the draft), `setDraftText`, `setRecipient`, `afterSend` (clears text, keeps destination and recipient), `markViewSeen`, `saveScroll`.
  Selectors: `visibleChannels(settings)` (discovered plus pinned minus hidden, registry order), `unreadViews()`. Session end
  (`features/connection/session-gate.ts:73` `subscribeSession`, state ended) clears the recipient only. `useChatView()` via `useSyncExternalStore`.
- [x] 3.5 `features/chat/chat-store.ts:25` (`appendChatMessage`): after `notify()`, `noteChannelSeenInFeed(subtype, msg.id)`; `clearChatMessages`
  resets discovery and last-seen.
- [x] 3.6 Tests: `features/chat/__tests__/chat-settings-storage-test.ts`: lists default empty and are not stored empty (R11, R12); a stored string,
  number, unknown id or duplicate is dropped (R14); round trip with all four fields (R15); a `hiddenChannels` save before load keeps a stored
  `unreadDot: true` (R16). New `features/chat/__tests__/chat-view-store-test.ts`: discovery in registry order without auto-select (E6); `selectView`
  with an empty draft sets the destination, with a draft does not (R3); an incoming line never changes destination or draft (R3); All keeps the
  destination and with none set the destination stays null (E2); a non-sendable view does not become the destination (E3); session end clears only
  the recipient (R18); the store holds ids, never message arrays, and an unsubscribed listener gets no update (R20); one O(1) call per line (E14);
  unread baseline and frozen-screen cases are Phase 6.
- [x] 3.7 Docs and indexes: `features/chat/.annotated` (`/chat-view-store.ts`: why a module store, the destination rules, memory only by owner's
  decision; `/chat-settings-storage.ts`: the two lists, load-before-save); `features/chat/.ai-context` (the view store's place in the folder);
  `MOB: docs/features/chat.md` (view store, settings shape, the W3 After diagram). End-user: no user-visible effect yet.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-11-28): build · typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  the doc-impact check reports 0 unresolved · the After diagrams of W1 (discovery part) and W3 match the store as built

State on exit: settings and view state exist and are tested; the Chat screen does not use them yet.

### [ ] Phase 4 — Phone portrait: tabs, filtered history and the composer

Goal: in phone portrait the player picks All or a channel from the tab strip, reads that history, and sends from the composer to the shown destination.
Depends on: Phases 2, 3
Workflow: W1, W2, W3

Work
- [x] 4.1 New `components/chat/ChannelTabStrip.tsx`: horizontal `ScrollView` of All plus `visibleChannels`, the selected tab scrolled into view,
  `accessibilityRole="tab"` and `accessibilityState.selected`, a "+ Channels" entry (opens the Phase 5 sheet; in this phase it opens the
  destination picker), selected tab tinted with `channelTint`.
- [x] 4.2 New `components/chat/ChatComposer.tsx`: destination chip (channel label, chevron, `accessibilityLabel` "Destination: <channel>" or "Choose
  channel"); `PlainTextInput` with `accessibilityLabel` "Message to <channel>", placeholder `Message <channel> (no command needed)` or, under 360 dp
  width, `Message (no command needed)`; `placeholderTextColor`, `selectionColor`, `cursorColor`, `underlineColorAndroid="transparent"`; Tell
  recipient field; Send button and `onSubmitEditing` both call `sendChatMessage`; refusal line with a fixed text per reason; Send disabled while
  disconnected (live via `connectionManager.subscribeState`), with no destination, an empty body or a missing recipient.
- [x] 4.3 New `components/chat/DestinationPicker.tsx`: `Modal` listing every `isSendable` channel, active or not, the current one marked; reads its
  own safe-area insets and pads every side (pattern `components/chat/ChatSettingsSheet.tsx`); dark scroll indicator.
- [x] 4.4 `app/(tabs)/chat.tsx:146-152` and `:341-404`: tab strip under the header; `data` = messages filtered by the view (memoised); composer under
  the list inside the keyboard-overlap padding (`hooks/useKeyboardOverlap.ts:35`); the empty-state text explains tabs and the composer (end-user text).
- [x] 4.5 Tests: new `components/__tests__/ChannelTabStrip-test.tsx` (All first, registry order, selected state, a new channel appended without
  reordering, E6, R9, E11). New `components/__tests__/ChatComposer-test.tsx` (placeholder follows the destination not the view; narrow fallback,
  E16; label stays when typing, E11; theme props, R8, R10; disabled states, R9; refusal line and kept text for line break and disconnect, R1, E5,
  R19; All with no destination, E2; picker lists only sendable channels including inactive, E3; Tell recipient rules, E4; insets on the picker, R21).
  `components/__tests__/ChatScreen-test.tsx`: tab tap filters the list; a send from the composer reaches a mocked `sendChatLine` with the built line;
  filter not recomputed for an unrelated render (E14).
- [ ] 4.6 UI check (emulator, portrait, local simulacrum): `phase-04_tabs-all.png`, `phase-04_channel-view.png`, `phase-04_composer-keyboard.png` not done: superseded by the owner's device passes, see A18
  (keyboard open, composer above it), `phase-04_picker.png`; send one message on each confirmed channel and confirm the echo lands in that tab (E13),
  recorded in test-results.md.
  deferred: the emulator does not boot on this machine (A5); the user chose on 2026-11-28 to build Phase 4 with its screenshots and the on-game
  echo check (E13) deferred to their own sign-off testing. Owned by A7.
- [x] 4.7 Docs and indexes: `components/chat/.annotated` (the three components), `app/(tabs)/.annotated` `/chat.tsx` (structure, filtering, why
  view state is in the store); `MOB: docs/reference/mobile.md:13` and `:55-58` (screen and components); end-user: the empty-state text and the
  composer placeholder (in-app text, owner's choice 2026-11-28).

Sign-off
- [ ] 4.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  UI check done · the doc-impact check reports 0 unresolved · the After diagrams of W1, W2 and W3 match the screen as built

State on exit: phone portrait works end to end for confirmed channels. No channel list, swipe, per-view scroll memory or wide layouts yet; "+
Channels" opens the destination picker.

### [ ] Phase 5 — Channel list: inactive channels, hide and pin

Goal: the player can open any channel (including one with no traffic), hide a channel from the tabs without losing its history, and pin one.
Depends on: Phase 4
Workflow: W1

Work
- [x] 5.1 New `components/chat/ChannelListSheet.tsx`: `Modal` with every registry channel, its state (active, inactive, hidden), Show/Hide and Pin
  switches writing through `saveChatSettings`, and "Open" which selects the view (and, by the store's rule, the destination when the draft is
  empty); one help line explaining hide versus delete (end-user text); safe-area insets.
- [x] 5.2 `components/chat/ChannelTabStrip.tsx`: "+ Channels" opens the sheet instead of the picker.
- [x] 5.3 `features/chat/chat-view-store.ts`: hiding the selected view moves the view to All; hiding the destination keeps it (E8).
- [x] 5.4 Tests: new `components/__tests__/ChannelListSheet-test.tsx` (inactive channel opens and shows an empty history; hide removes the tab but
  All still lists its lines; pin shows a tab with no traffic; settings changes reach the open screen through the subscription, R13; insets, R21).
  `chat-view-store-test.ts`: E8 cases.
- [ ] 5.5 UI check: `phase-05_channel-list.png` (sheet scrolled, dark indicator, R7), `phase-05_hidden-channel.png`. not done: superseded by the owner's device passes, see A18
  deferred: no working emulator (A5); deferred to the user's sign-off testing with the other UI checks. Owned by A8.
- [x] 5.6 Docs and indexes: `components/chat/.annotated` (`/ChannelListSheet.tsx`); `MOB: docs/reference/mobile.md` (`### Chat` row,
  `chat:settings` shape at `:152-168`); end-user: the sheet's help line.

Sign-off
- [ ] 5.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  UI check done · the doc-impact check reports 0 unresolved · the After diagram of W1 (visible channels) matches as built

State on exit: channel discovery and visibility are complete for phone portrait.

### [ ] Phase 6 — Swipe between channels, per-view scroll and unread markers

Goal: a horizontal swipe on the history moves to the next or previous visible view, each view keeps its scroll place, and tabs mark views with unread lines.
Depends on: Phase 5
Workflow: W1, W3

Work
- [x] 6.1 New `hooks/useChannelSwipe.ts`: `PanResponder` whose move handler claims only when `abs(dx) > 48` and `abs(dx) > 2 * abs(dy)` and the touch
  started more than 24 dp from either screen edge; the release decides from the release event's `dx` (left = next, right = previous); stops at the
  ends. Constants exported for the test.
- [x] 6.2 `app/(tabs)/chat.tsx:186-310`: on a view switch save `{ offset, atBottom }` for the old view and restore the new one's (bottom when none);
  `followIfAtBottom` uses the restored at-bottom state, so a view being read is not pinned by incoming lines; apply `useChannelSwipe` to the list wrapper.
- [x] 6.3 `features/chat/chat-view-store.ts` and `components/chat/ChannelTabStrip.tsx`: per-view unread marker from `lastSeen` with the baseline rule
  (R23); `markViewSeen` when a view is shown; own lines ignored (`isOwnChatLine`).
- [x] 6.4 Tests: new `hooks/__tests__/useChannelSwipe-test.ts` (vertical move not claimed, horizontal past threshold switches, edge-zone start
  ignored, release decides from the event, ends stop, R5, R6, E9). `chat-view-store-test.ts`: baseline (history before first show is not unread),
  lines added with no screen mounted are correct on mount (R23, R24). `ChatScreen-test.tsx`: swipe with an open draft then send sends to the draft's
  channel (R3); scroll offset restored per view; a saved offset beyond the content after the 500 cap is clamped (E12).
- [ ] 6.5 UI check: `phase-06_swipe-next.png` (after a swipe), a vertical fling still scrolls (recorded), `phase-06_unread-markers.png`. not done: superseded by the owner's device passes, see A18
  deferred: no working emulator (A5); deferred to the user's sign-off testing with the other UI checks. Owned by A9.
- [x] 6.6 Docs and indexes: `hooks/.annotated` (`/useChannelSwipe.ts`: thresholds and why); `app/(tabs)/.annotated` `/chat.tsx` (per-view scroll);
  `MOB: docs/features/chat.md` (gestures, unread markers); end-user: the empty-state text mentions swiping.

Sign-off
- [ ] 6.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  UI check done · the doc-impact check reports 0 unresolved · the After diagrams of W1 (markers) and W3 (swipe keeps the draft) match as built

State on exit: phone portrait has the complete first-release behaviour.

### [ ] Phase 7 — Responsive layouts and channel tint

Goal: the Chat screen picks a strip, compact sidebar or sidebar layout from the window size, keeps all state across a change, and tints the selected channel at a readable contrast with a solid fallback.
Depends on: Phase 6
Workflow: W1

Work
- [x] 7.1 New `hooks/useChatLayout.ts`: from `useWindowDimensions`: `sidebar` when width >= 720 dp and height >= 480 dp; `compact-sidebar` when
  width >= 640 dp and height < 480 dp (landscape phone); otherwise `strip`. The three numbers are named constants (initial values, to be tuned
  from the captures with the owner).
- [x] 7.2 New `components/chat/ChannelSidebar.tsx`: vertical scrolling list with the same entries, markers and "+ Channels" as the strip; left
  safe-area inset; collapsible to a rail in `compact-sidebar`; `accessibilityRole="tab"` entries.
- [x] 7.3 `app/(tabs)/chat.tsx`: switch between strip and sidebar from `useChatLayout`; in `sidebar` the composer sits under the conversation
  column; the header shrinks in `compact-sidebar`.
- [x] 7.4 Tint: selected tab and chip about 12%, history surface about 7% of the channel color over `#1E1E1E`; the composer chip follows the
  destination, the history follows the view; `AccessibilityInfo.isReduceTransparencyEnabled` (iOS) true gives solid surfaces of the same contrast.
- [x] 7.5 Tests: new `hooks/__tests__/useChatLayout-test.ts` (each breakpoint edge). New `components/__tests__/ChannelSidebar-test.tsx` (entries,
  markers, scroll, inset padding, R22, E11). `ChatScreen-test.tsx`: dimensions changed mid-draft keep draft, destination, view and offset (E10);
  reduced transparency gives solid surfaces (E15). `chat-channels-test.ts`: contrast of every channel's text on its tinted backgrounds (R4).
- [ ] 7.6 UI check: `phase-07_landscape.png` (compact sidebar, keyboard open), `phase-07_wide-sidebar.png` (`wm size 1600x2560`), not done: superseded by the owner's device passes, see A18
  `phase-07_tint.png`; window sizes restored afterwards. DeX itself is not available on the emulator: recorded as not verified on a DeX device.
  deferred: no working emulator or DeX device (A5); deferred to the user's sign-off testing, where the breakpoints are also tuned. Owned by A10.
- [x] 7.7 Docs and indexes: `hooks/.annotated` (`/useChatLayout.ts`), `components/chat/.annotated` (`/ChannelSidebar.tsx`); `MOB:
  docs/features/chat.md` (layouts and breakpoints, tint and fallback); end-user: no new text (the layout explains itself).

Sign-off
- [ ] 7.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  UI check done · the doc-impact check reports 0 unresolved · the After diagram of W1 matches the layouts as built

State on exit: every layout of the first release works; only the final sweep remains.

### [ ] Phase 8 — Full checks, documentation sweep and showcase

Goal: the whole first release is verified in one run, every document that names a changed file is current, and the final captures exist.
Depends on: Phase 7
Workflow: W1, W2, W3 (verification only)

Work
- [x] 8.1 Full run: typecheck, lint, every `dsl-client` test, coverage of all new code (every added branch and error path executed).
- [x] 8.2 Grep check: no module other than `features/chat/chat-send.ts` builds a channel command from a send verb (R2); fixtures hold no captured
  game line or real character name (R26, R28).
- [x] 8.3 Docs: `MOB: docs/features/chat.md` final, with the After diagrams W1-W3 as built; `MOB: docs/reference/mobile.md` (all Chat rows,
  `features/chat/` list, storage key); `MOB: docs/reference/game-client.md:123` (mobile has tabs and a composer, shout on both); `SA:
  docs/game/chat-panes.md:110-125` (mobile section and comparison table); `MOB: CLAUDE.md` and `MOB: docs/features/background-connection.md` recorded
  as checked; doc-impact check against both repository roots reports 0 unresolved.
- [ ] 8.4 Showcase captures (`saveShowcase` where the tool supports it, copied to `screenshots/showcase/`): `showcase_01_portrait-channel.png`, not done: superseded by the owner's device passes, see A18
  `showcase_02_composer-keyboard.png`, `showcase_03_channel-list.png`, `showcase_04_landscape.png`, `showcase_05_wide-sidebar.png`; throwaway
  characters only, no Personal data visible.
  deferred: no working emulator (A5); the showcase is taken at or after the user's sign-off testing. Owned by A11.
- [x] 8.5 Tests: None - verification-only phase (8.1 runs every test).

Sign-off
- [ ] 8.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  UI check done · the doc-impact check reports 0 unresolved · the After diagrams of W1, W2 and W3 match the behaviour as built

State on exit: first release complete and documented; the language features remain for a later item.

### [x] Phase 9 — Sign-off fixes (findings F1-F10, added by A12)
Goal: every finding of the user's sign-off pass (`signoff-findings.md`) is fixed as decided there and proven by tests.
Depends on: Phases 1-8
Workflow: W2, W3 (the composer's destination and recipient), W1 (channel colours)

Work
- [x] 9.1 F4: `features/chat/chat-channels.ts` label of `cgossip` "Clan Gossip" (one registry label: tabs, sidebar, lists, chip, placeholder).
- [x] 9.2 F5 (ANSI-04): identity colours from the game's colour table: `chat-channels.ts` gets `DSL_COLORS` (the in-game help table,
  `SA: apps/game-client/src/features/library/renderDslColorPreviewHtml.ts:154-179`) and `toIdentityColor(color)` (an ANSI-resolved colour mapped
  back to its DSL code and drawn from the table; other colours unchanged); starting colours written as DSL codes; `readChannelColor` returns
  identity colours; `channelTextColor` brightens a dark table colour to its light code (`{c`→`{C`, ...) before mixing. Message text keeps the
  terminal palette (user's choice).
- [x] 9.3 F1 (COMPOSE-02): the Tell recipient moves onto the chip: no recipient field in the composer; the chip reads "Tell ▾ <name>" or
  "Tell: choose who"; the destination picker shows, while Tell is the destination, a labelled "Tell to" field and the recent tellers
  (`chat-view-store.ts` `recentTellers`, the speakers of incoming tells this session, at most 5, memory only, cleared on session end).
- [x] 9.4 F2 (COMPOSE-03): a hint under the field while Send is disabled for a reason other than an empty message (no destination, no Tell
  recipient, disconnected).
- [x] 9.5 F3: entering All with an empty draft clears the destination (chip "Choose channel ▾"); `/channel` shortcuts: a message starting
  `/<shortcut> ` switches the destination and the prefix is removed from the draft as soon as the space is typed; `/tell <name> ` also sets the
  recipient; `//` at the start sends one literal `/`; an unknown `/word` stays as typed with a hint. Text without a leading `/` is never parsed.
- [x] 9.6 F8: shortcuts: the badge label (`/cgsp`, `/gosp`, `/whsp`, `/auct`, ...), the channel id, the send commands and the game aliases
  (`/cg`, `/ct` for Clan Gossip, item.md); two-target channels one per target (`/ask`, `/answer`, `/shalonesti`, `/thaxanos`); a test proves no
  shortcut maps to two targets. Both lists show the badge shortcut as a hint.
- [x] 9.7 F6 + F7: the destination picker lists the channels with messages and the current destination first, the rest under a folded "More
  channels" row; the channel list groups "In your tabs" and "Other channels" (folded), one row per channel with eye (Show) and thumbtack (Pin)
  icon toggles (state by shape, spoken label with state, 44 pt targets, help line explains the icons).
- [x] 9.8 F9 (POINTER-05): `ChannelTabStrip` scrolls only when the selected tab is out of view, just far enough to show it and about half its
  neighbour.
- [x] 9.9 F10 (COMPOSE-04): the placeholder form is chosen by the field's measured width.
- [x] 9.10 Tests: every item above, the new classifiers' Verify lines included (COMPOSE-02, -03, -04, POINTER-05, ANSI-04); existing tests updated
  for the label, colours, picker and composer changes.
- [x] 9.11 Docs and indexes: `MOB: docs/features/chat.md`, the Help screen's Chat section (`app/(tabs)/explore.tsx`), `MOB: docs/reference/mobile.md`,
  the folder indexes; `signoff-findings.md` statuses.
- [x] 9.12 New Chaos build for the user's retest (`pnpm build:apk:chaos:release`, with the JDK and SDK of the progress log), installed on the phone
  only if the user asks.

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md (2026-11-29, the user's retests on the Phase 10 builds): typecheck · lint · all tests of `dsl-client` · coverage of new code · the
  doc-impact check reports 0 unresolved · the user's retest of the findings

State on exit: every sign-off finding fixed; the user retests on the Chaos build.

### [x] Phase 10 — Second sign-off pass fixes (findings F11-F21, F23-F27, added by A13)
Goal: every decided finding of the second device pass (`signoff-findings.md`, "Second pass") is fixed and proven by tests.
Depends on: Phase 9
Workflow: W2, W3 (shortcuts now apply on Send), W1 (own lines with a language tag reach their channel)

Work
- [x] 10.1 F18 (PORT-01): `features/chat/chat-classifier.ts` accepts the web's optional "(Language)" tag on your own clan gossip, gossip and clan
  lines (`youSaid`, `SA: apps/game-client/src/features/chat/strict-chat-classifier.ts:60-62`); tests with "You clan gossip (Elvish) '...'".
- [x] 10.2 F13 + F17: `/` shortcuts apply on Send. The draft keeps the text as typed; the chip previews the shortcut's channel while the draft starts
  with a resolvable `/word` (with or without a following space); Send sends the rest to that channel and makes it the destination; a shortcut
  with no message switches the destination and sends nothing; `/tell <name> <message>` sets the recipient on Send. Prefix matching
  (`resolveShortcut`): an exact shortcut wins; otherwise a prefix of exactly one channel's shortcuts names it (`/gos`, `/wh`); a prefix of
  several picks none and the hint lists them. The message field turns off autocorrect and auto-capitalisation while the draft starts with "/".
- [x] 10.3 F16 + F21: with no destination the field keeps a neutral placeholder ("Message"); one hint line, "Choose a channel on the chip".
- [x] 10.4 F12 + F14: the destination picker and the channel list fix their grouping and order when they open (a snapshot of the channels with
  messages), so a message arriving or a toggle never moves or folds rows; the channel list groups "With messages" and "No messages yet" (folded).
- [x] 10.5 F15: a small thumbtack on pinned tabs and sidebar entries; a long-press on a tab or sidebar entry opens Pin/Unpin and Hide (a small menu
  sheet, accessible actions on the tab too).
- [x] 10.6 F11: the compact sidebar starts expanded; the collapse choice is saved in `chat:settings` (`sidebarCollapsed`, Internal, stored only
  when true).
- [x] 10.7 F19: Jump to Latest reaches the bottom in one move (no stops at intermediate heights while rows render).
- [x] 10.8 F20: a view at the bottom follows every new line (find and fix the missed-line case; a test reproduces it first). amended: see A14
- [x] 10.9 F23: "Show timestamps" in the Chat settings sheet (`chat:settings` `showTimestamps`, default on, stored only when off); rows drop the
  time column when off.
- [x] 10.13 F24: the chat field gets the Play input's keyboard handling (`components/AnsiViewer.tsx:76-120`): with a hardware keyboard it takes
  focus when the Chat tab comes to the front, when a keyboard is plugged in and when the connection comes up, retrying until native focus is
  confirmed; with on-screen typing it never focuses unasked. Needs a subscribable Chat-tab focus signal (`chat-unread-store.ts` keeps only a
  flag; the Play tab uses `features/navigation/play-tab-focus`). The focus code is shared with the Play input rather than copied, if that keeps
  the Play behaviour unchanged (its tests stay green). amended: see A14
- [x] 10.14 F25: the placeholder of a two-target channel names the channel for Ask/Answer ("Message Ask/Answer (no command needed)"), the target
  for Community (Shalonesti, Thaxanos), as decided; the chip keeps showing the target.
- [x] 10.15 F26 (ANSI-03): borders, tints, the selected outline and markers use the channel's true colour; only label text is lightened to 4.5:1
  (tab strip, sidebar, row badges, chip, lists). Bloodbath's accents are dark magenta `{m`.
- [x] 10.16 F27: Strict Chat Format moves into the Chat gear sheet (`components/chat/ChatSettingsSheet.tsx`) with the unread dot indented under
  it and disabled while Strict is off; the Settings screen's Strict switch (`app/(tabs)/settings.tsx`) becomes a "Chat settings" row that opens the
  same sheet (one stored value, one control). The sheet says that the setting applies to new lines. Timestamps (F23) also live in this sheet.
- [x] 10.10 Tests for every item above (the classifier lines, every shortcut case and the prefix rule, the snapshot grouping under a new
  message and a toggle, the pin mark and long-press actions, the saved sidebar choice, jump and follow, the timestamp setting).
- [x] 10.11 Docs and indexes: `MOB: docs/features/chat.md`, the Help screen's Chat section, `MOB: docs/reference/mobile.md` (`chat:settings`
  shape), the folder indexes; `signoff-findings.md` statuses.
- [x] 10.12 New Chaos build for the user's retest; installed on the phone only if the user asks. (built and installed at the user's request, 2026-11-28)
- [x] 10.17 F28 (A15): the Tell placeholder names the chosen recipient (`ChatComposer.tsx` `longPlaceholder`); test in `ChatComposer-test.tsx`.
- [x] 10.18 F29 (A15): the history swipe claims early (`SWIPE_CLAIM_DX` 16 dp) and keeps the touch (`onPanResponderTerminationRequest` false); switching still needs 48 dp (`hooks/useChannelSwipe.ts`, tests in `useChannelSwipe-test.ts`).
- [x] 10.19 F30 (A15): the message field's outline and an enabled Send take the destination's colour, the Send label by contrast (`ChatComposer.tsx` `sendLabelColor`); tests in `ChatComposer-test.tsx`.
- [x] 10.20 F31 (A15): the destination chip turns solid again after a shortcut preview (`ChatComposer.tsx` chip style `borderStyle: 'solid'`); test in `ChatComposer-test.tsx`.
- [x] 10.21 F29 again (A16): the history swipe is a react-native-gesture-handler Pan in a `GestureDetector`, inside the history's own `GestureHandlerRootView` (`hooks/useChannelSwipe.ts`, `app/(tabs)/chat.tsx`); `jest.config.js` loads gesture handler's jestSetup; tests in `useChannelSwipe-test.ts` and `ChatScreen-test.tsx`.
- [x] 10.22 F32 (A17): All remembers the destination chosen on All (`chat-view-store.ts` `allDestination`); test in `chat-view-store-test.ts`.
- [x] 10.23 F33 (A17): the history follows the finger and slides between views (`hooks/useChannelSwipe.ts` `channelSwipeMotion`, `app/(tabs)/chat.tsx` `Animated.View`), instant with reduced motion (`hooks/useChatLayout.ts` `useReduceMotion`); tests in `useChannelSwipe-test.ts`, `useChatLayout-test.ts`, `ChatScreen-test.tsx`.
- [x] 10.24 F34 (A17): the chat field sets `disableFullscreenUI` (`ChatComposer.tsx`), so landscape keyboards do not open their extract editor; test in `ChatComposer-test.tsx`.

Sign-off
- [x] 10.S Exit gate verified and recorded in test-results.md (2026-11-29, the user's retests and sign-off): typecheck · lint · all tests of `dsl-client` · coverage of new code · the
  doc-impact check reports 0 unresolved · the user's retest

State on exit: the second pass's findings fixed; the user retests. Tab reordering (F22) is a separate proposal (`2026-11-28_mobile-chat-tab-reorder`).

## Risks and rollback

- **Send verbs unconfirmed** (scope risk 1): until 1.1 is answered no channel is sendable; tabs and colors still work. A wrong verb sends to the
  wrong channel, so 1.1 takes verbs only from the owner, and 4.6 checks the echo of every confirmed channel on the local simulacrum.
- **Own-echo forms** (scope risk 2): a channel whose echo the classifier does not recognise still sends, but its tab does not appear from your own
  message alone; recorded in 4.6 for the owner.
- **Rejected sends** (scope risk 3): the composer reports only what the client knows (disconnected, line break, missing recipient); a game-side
  rejection appears as the game's own line in the history. Matching it to a send is not in this release.
- **DSL handling of `;`**: if DSL itself splits on `;`, a message with `;` arrives as two lines on the server; checked in 4.6 on the simulacrum and
  reported to the owner before sign-off.
- **Breakpoints** are initial values; the captures in 7.6 are where the owner tunes them.
- (Superseded by A2, original kept.) **Channel colors are fixed per channel** (owner's choice 2026-11-28, over reading them live from each line), taken once from the game's default
  line colors (1.1).
- **Channel colors come from the lines** (A2). The read point (the channel verb) is chosen from the documented line shapes
  (`SA: @reference-data/CapturedPatterns_Reference.txt`, CHATS), not from real colored captures, which this machine does not have; the Phase 4 UI
  check on the user's own game view confirms each tab matches the web client, and a mismatch is an amendment to the read point. If DSL lets a player change a channel's color, the
  tabs keep the default while the messages show the player's choice (the web shows only the message colors, so it has no such mismatch). Reading the
  color from each incoming line instead was not chosen: a highlighted speaker name can be the first color in a line, and a channel with no traffic
  yet would have no color.
- **The emulator session tool** named in `SA: CLAUDE.md` was not found on 2026-11-28; UI checks wait on it or on the owner's alternative.
- Rollback: every phase is additive except 1.5 (badge colors) and 4.4 (screen structure); reverting the phase's commit restores the previous
  screen. Stored data: the two new lists are optional fields; an older build reads `chat:settings` with them present and ignores them
  (`normalize` copies known fields only, `chat-settings-storage.ts:31`).

## Plan amendments

- **A1 (2026-11-28, Phase 0 added, approved by user 2026-11-28).** Original plan: start at Phase 1. What changed: the baseline run had 8 failing
  tests in `dsl-client/plugins/__tests__/withFmtConstevalFix-test.js`, unrelated to chat: the Podfile fixtures were CRLF in the Windows working copy.
  Fix: `MOB: .gitattributes` keeps `dsl-client/plugins/__tests__/fixtures/**` LF. Wider impact: a file outside the Edit map (`MOB: .gitattributes`,
  new); no app code, no other fixture changes content (the index already held LF). Not done: making the plugin itself accept a CRLF Podfile (out of
  this item's scope; real Podfiles are written by prebuild on macOS).
- **A2 (2026-11-28, Phase 1, approved by user 2026-11-28: "Yes, switch").** Original plan: a fixed ANSI index per channel, read once from the
  game's lines and confirmed by the owner (step 1.1, user's earlier choice "Fixed, from game defaults"). What changed: the web client has no
  channel colors of its own (its pills are neutral, `SA: apps/game-client/src/styles/ChatPane.module.scss:83-115`; messages show the game's own
  codes), and no colored captures exist here, so each channel's color is now read from its incoming lines: the foreground at the channel verb,
  latest per channel, in memory, ignoring own lines, with starting colors for OOC and C Gossip and neutral otherwise. Mobile stores the raw line
  before any plugin recolors it (`features/scripts/script-engine.ts:134-143`), so a plugin cannot change the result. Wider impact: new
  `features/chat/chat-channel-colors.ts` and its test; `utils/AnsiParser.ts` also exports `ansiColorAt`; `features/chat/chat-store.ts:25` changes in
  Phase 1 (it was Phase 3 only); the registry's `ansi` field becomes `startColor`; edge cases E17-E20 added; step 1.1 now asks for send verbs only
  (1.1a). Storage: none (memory only, consistent with scope Answers 3).
- **A3 (2026-11-28, Phases 1-4, approved by the user's command table of 2026-11-28, which lists Ask, Answer, Shalonesti and Thaxanos as
  separate commands after the separate-destinations proposal).** Original plan: one send verb per channel (`ChannelInfo.sendVerb`). What changed:
  `askanswer` and `community` each hold two send commands, and every channel is sendable (the plan expected most to be read-only). The
  destination becomes a **send target** `{ id, channel, label, verb, needsRecipient }`: one per command, so `askanswer` gives targets `ask` and
  `answer`, `community` gives `shalonesti` and `thaxanos`, every other channel one target with the same id. `ChannelInfo` gets `targets:
  SendTarget[]` instead of `sendVerb`; `buildChatCommand(targetId, body, recipient?)` takes a target; the view store's `destination` and the
  draft's destination hold a target id. `selectView` with an empty draft sets the destination only when the channel has exactly one target; for
  two it keeps the last target used for that channel this session, else none (the chip reads "Choose: Ask or Answer"). The picker lists targets.
  Wider impact: Phase 2 (`chat-send.ts`), Phase 3 (view store), Phase 4 (picker and chip); new edge case E21; no storage change.
- **A4 (2026-11-28, Phase 1, minor).** As built: the palette export is `ansiPaletteColor(index)` for 0-255 (the plan's `ansi16Color` covered
  0-15 only; radio's brown is 256-colour 130), plus `ansiFirstForeground(text)` for the "first foreground of the line" fallback of 1.2a. Registry
  order is the web client's `KNOWN_CHAT_SUBTYPES` (`SA: apps/game-client/src/features/chat/chat-settings-store.ts`), not the 1.1 table order, so
  tabs list channels as the web's pills do. The fallback entry has `id: null`. `ChannelInfo.targets` was built in Phase 1 (A3) since the commands
  were known. `utils/AnsiParser.ts` keeps NUL separators in its style-cache key (`:107`), so it was edited by a byte-preserving script; noted in
  `utils/.annotated` and `MOB: docs/features/play-connection.md`. No behaviour beyond the plan.
- **A5 (2026-11-28, Phase 1, approved by user 2026-11-28: "Defer the phase 1 screenshot").** Original plan: 1.7 captures the badges on
  `emulator-5554`. What changed: the only AVD here (`Medium_Phone_API_37.0`, a Play Store image) fails to boot (`mke2fs failed with exit code 1` in
  `WhpxEmulatorBridge.provisionAvdDisksAndInitrd`), from the session and from Android Studio alike, and the documented `Pixel8` AVD does not exist.
  1.7 stays unticked, owned by the user's sign-off testing (Plan sign-off); Phase 1's sign-off box 1.S stays unticked until then. Later phases with
  UI checks (4-8) face the same blocker and are decided when they are reached. Setup done on the way: Shattered-AI fast-forwarded to `origin/main`
  (`bd42225`), which brought `session.mjs`; `adb` is not on the PATH (it is in `%LOCALAPPDATA%\Android\Sdk\platform-tools`), and the docs'
  `C:/Projects/Shattered-AI` path is `C:/Users/mfkol/Projects/Shattered-AI` on this machine.
- **A6 (2026-11-28, Phase 3, minor).** As built: `noteChannelSeenInFeed(subtype)` takes the channel only; the per-view last-seen ids and
  `markViewSeen` of 3.4 are built in Phase 6 with the unread markers they serve (6.3), so Phase 3 holds no unread state. The store also offers
  `getScroll`, `resetChatFeedState` (called by `clearChatMessages`) and `resetChatViewStoreForTests`. No behaviour beyond the plan.
- **A7 (2026-11-28, Phase 4, approved by user 2026-11-28: "Yes, defer and build").** 4.6 (emulator captures and the on-game echo check E13)
  is deferred to the user's sign-off testing for the reason of A5; 4.S stays unticked until then. As built, minor: "+ Channels" opens the destination
  picker until Phase 5 (as planned); the screen test now mocks the connection manager and the safe-area context, and finds the settings Modal
  through `ChatSettingsSheet`; the composer's refusal texts are fixed strings in `ChatComposer.tsx` (`REFUSAL_TEXT`).
- **A8 (2026-11-28, Phase 5).** 5.5 (captures) deferred to the user's sign-off testing for the reason of A5 (same decision as A7); 5.S stays
  unticked until then. Behaviour added while testing: `visibleChannels(discovered, settings, selected)` also lists the channel being read while it
  is selected, so a quiet channel opened from the channel list has a tab, and a channel view with no lines always shows its own empty text
  ("No <channel> messages yet"). Without it the player could open a channel and see no tab for it. Hiding is applied to the view through
  `applyHiddenChannels`, called by the sheet after the save.
- **A9 (2026-11-28, Phase 6).** 6.5 (captures, and the on-device check that a vertical fling still scrolls) deferred to the user's sign-off
  testing (A5); 6.S stays unticked until then. As built: the swipe uses `PanResponder` capture (pattern `components/hud/FloatingPanel.tsx`);
  `channelSwipeCallbacks(get)` reads views, width and `onSelect` at gesture time. Unread markers: `noteChannelSeenInFeed(subtype, id, own)`,
  `markChatScreenShown` (one-time baseline), `markViewSeen`, `unreadChannels`; only `markViewSeen` notifies (`seenVersion`). The Jump button for a
  restored place is set during render (`jumpView`) to satisfy the hooks lint rule.
- **A10 (2026-11-28, Phase 7).** 7.6 (captures in landscape and a wide window, DeX) deferred to the user's sign-off testing (A5); 7.S stays
  unticked until then. As built, minor: `useReduceTransparency` lives in `hooks/useChatLayout.ts`; `channelTintSolid(color, alpha, base)` in
  `chat-channels.ts` gives the opaque fallback and the background for contrast checks; tab, chip and sidebar text is checked against the tinted
  colour. `ChannelSidebar` has a fixed width (168 dp, rail 64 dp). The screen test now mocks the window size (phone portrait by default).
- **A11 (2026-11-28, Phase 8).** 8.4 (showcase captures) deferred for the reason of A5; 8.S stays unticked until the deferred UI checks of
  Phases 1 and 4-8 are done in the user's sign-off testing. Added in 8.3: the Help screen's Chat section (`app/(tabs)/explore.tsx`) is the
  player-facing text and now explains channels and sending (it was found while sweeping `docs/game/chat-panes.md`, which names it).
- **A12 (2026-11-28, Phase 9 added, approved by user 2026-11-28).** The user's device pass found F1-F10 (`signoff-findings.md`). Decisions:
  F1 recipient on the chip; F2 a reason hint; F3 explicit pick on All plus `/channel`; F4 "Clan Gossip"; F5 the game's colour table for channel
  identity only; F6 likely-first lists with the rest folded; F7 eye and thumbtack icons; F8 badge-label shortcuts; F9 minimal tab scroll; F10
  placeholder by measured width. Classifiers approved and added: COMPOSE-02, COMPOSE-03, COMPOSE-04 (`message-composers.md`), POINTER-05, ANSI-04.
  Wider impact: `chat-channels.ts`, `chat-channel-colors.ts`, `chat-view-store.ts`, `ChatComposer.tsx`, `DestinationPicker.tsx`,
  `ChannelListSheet.tsx`, `ChannelTabStrip.tsx`, the Help screen; storage unchanged. Also offered, not decided: mid-word wrapping in chat rows is
  older behaviour and belongs to `2026-11-20_play-area-word-boundary-wrapping`.
- **A13 (2026-11-28, Phase 10 added, approved by user 2026-11-28).** The user's second device pass found F11-F23 (`signoff-findings.md`,
  "Second pass"). Decisions: F11 sidebar expanded by default, the choice saved; F13/F17 shortcuts apply on Send, plus prefix matching; F14 groups by
  traffic, stable while open (with F12); F15 thumbtack on pinned tabs and long-press for Pin/Hide; F16/F21 neutral field, one hint; F18 port the
  web's language-tag rule for own lines; F19/F20 jump and follow bugs; F23 a timestamps switch. Not in this item: F22 tab reordering, captured as
  `2026-11-28_mobile-chat-tab-reorder` (proposed). Changes Phase 9's F3 shortcut behaviour (switch while typing) to apply on Send.
- **A14 (2026-11-28, Phase 10, minor).** (1) 10.13: the focus rule is a new hook, `hooks/useHardwareKeyboardFocus.ts`, used by the chat
  composer; `components/AnsiViewer.tsx` keeps its own copy, so the Play input is untouched in this item (sharing it would change Play's focus
  code; the hook's index entry says to change both together). (2) 10.7/10.8: the missed line could not be reproduced in Jest (it depends on
  native row-height timing). The fix pins again on the next frame while the view is still at the bottom and not being dragged, and Jump to
  Latest is no longer animated. The tests prove that behaviour; the device retest proves the fix. (3) A dead branch in the switch hint
  (`ChatComposer.tsx`) was removed for coverage; no behaviour changes.
- **A15 (2026-11-28, Phase 10, minor).** The user's third pass found F28 (Tell placeholder without the recipient's name), added as 10.17, and F29 (the history swipe did not work on the device), added as 10.18, and the user's F30 decision (composer outline and Send in the channel colour), added as 10.19. POINTER-04 still holds: the claim needs a clearly horizontal move past a threshold.
- **A16 (2026-11-28, Phase 10, approved by user 2026-11-28).** Original plan (6.1): the swipe is a `PanResponder` (pattern `components/hud/FloatingPanel.tsx`). Changed: after two device builds the PanResponder still lost every swipe to the native list on Android (F29), so the swipe is now a react-native-gesture-handler Pan (already a dependency, named for this in scope.md). Wider impact: a `GestureHandlerRootView` around the chat history only (none was in the app; a root-level one was not added, to keep other screens' touch handling unchanged); `jest.config.js` gains gesture handler's jestSetup in `setupFiles` (all 188 suites still pass). POINTER-04 still holds: the pan needs 16 dp clearly sideways, and the switch needs 48 dp, twice the vertical travel, outside the edge zones.
- **A17 (2026-11-28, Phase 10, approved by user 2026-11-28).** (1) F32 changes the F3 rule: All with an empty draft no longer always clears the destination; it gets back the target last chosen while on All, else none. Tabs passed through still never set it. (2) F33: the swipe animates (the history follows the finger, slides out and in) with React Native's `Animated` on the native driver, chosen over reanimated so the gesture callbacks stay on JS; reduced motion switches in place. The user chose this over a full pager (three live lists) from a mockup.
- **A18 (2026-11-29, closing).** The emulator UI checks and showcase screenshots (1.7, 4.6, 5.5, 6.5, 7.6, 8.4) were never taken: the emulator would not boot (A5), and device screenshots show character names, so they stay out of the item. The owner tested every phase on a Chaos build on the phone instead, across four passes (findings F1-F34), and signed off. Those boxes and the exit gates of Phases 1 and 4-8 stay unticked with this note; a PR has no showcase screenshots unless they are taken later.

## Progress log

- 2026-11-28: item moved to `.ai-plans/active/` (`state: active`); started `/implement-plan`.
- 2026-11-28: baseline red (8 config-plugin fixture tests), fixed as Phase 0 with the user's approval (A1); baseline green. Note: the first
  `pnpm --dir dsl-client exec` synced `dsl-client/node_modules` to the existing lockfile (packages added and removed); the lockfile was unchanged.
- 2026-11-28: A2 approved: channel colors come from the incoming lines instead of a fixed table; Phase 1 waits on the send verbs (1.1a).
- 2026-11-28: Phase 1 built (registry, line colours, shout, badges; A3 send targets, A4 minor); 1.7 screenshot deferred to sign-off testing (A5),
  so 1.S stays open. An accidental `git stash` in the mobile repo was popped at once, nothing lost.
- 2026-11-28: Phase 2 done: `sendChatLine` and `chat-send.ts`; exit gate green; `docs/features/chat.md` created.
- 2026-11-28: Phase 3 done: hidden/pinned settings (load before save) and `chat-view-store.ts`; exit gate green; A6 minor.
- 2026-11-28: Phase 4 built: tab strip, filtered history, composer, destination picker; all tests green; screenshots deferred (A7), 4.S open.
- 2026-11-28: Phase 5 built: channel list (open, show, pin), hide moves the view to All, the selected channel keeps a tab (A8); tests green;
  screenshots deferred (A8), 5.S open.
- 2026-11-28: Phase 6 built: swipe between views, scroll place per view, unread markers on tabs; tests green; screenshots deferred (A9), 6.S open.
- 2026-11-28: Phase 7 built: strip / compact rail / sidebar by window size, channel tint with a solid fallback; tests green; screenshots
  deferred (A10), 7.S open.
- 2026-11-28: Phase 8: full checks green, single command builder and fixtures checked, docs swept (Help screen Chat section added), doc
  impact 0 in both repos; showcase deferred (A11). Every remaining open box waits on the user's device testing.
- 2026-11-28: for the user's device testing: mobile work moved to branch `feature/responsive-channel-chat` (uncommitted); Chaos tooling
  (`f83fbb7`, `0ac5516`) applied there uncommitted and never to be committed; release Chaos APK built (`chaos-release.apk`, package
  `...shattered_client.chaos`, version `1.0.0-g206e63f-dirty`; JDK: Gradle's Zulu 17 ARM64, because the bundled JBR has no jlink).
- 2026-11-28: the user's device pass found F1-F10 (`signoff-findings.md`); all decided; Phase 9 added (A12) and built: tests green (186
  suites, 3096 passed); five classifiers added (COMPOSE-02, -03, -04, POINTER-05, ANSI-04). Next: a new Chaos build for the retest.
- 2026-11-28: Chaos APK with the Phase 9 fixes built (17:18, 100.9 MB; bundle checked for the new texts). Not installed: waiting for the user.
- 2026-11-28: the user installed it and did a second pass: F11-F23 recorded and decided; Phase 10 added (A13); F22 captured as a new proposal.
- 2026-11-28: Phase 10 built: 10.1-10.11 and 10.13-10.16 done and tested (A14). Full suite green. Waiting on 10.12 (Chaos build) and the user's retest for 10.S.
- 2026-11-28: third pass on the Phase 10 build: F28 fixed (10.17); the Say pin was an old pin (not a bug); F29 swipe fixed (10.18); F30 composer colour built (10.19); F31 chip border fixed (10.20); the swipe rebuilt on gesture handler (10.21, A16). F32 All remembers its channel (10.22) and F33 sliding swipe (10.23), A17. 2026-11-29: F34 landscape SwiftKey could not send: the field now disables the keyboard's full-screen editor (10.24). Classifier COMPOSE-05 proposed and approved.
- 2026-11-29: Signed off by the user on 2026-11-29. Item completed and moved to .ai-plans-completed/ (A18 records the screenshots that were not taken).

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes): not met, the emulator UI checks and showcase shots of Phases 1 and 4-8 were never taken (A18)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (against both repository roots) (2026-11-28)
- [x] The After diagrams are in the developer doc(s) (`MOB: docs/features/chat.md`) and match the built behaviour (2026-11-28)
- [x] Owner sign-off recorded: Signed off by the user on 2026-11-29
