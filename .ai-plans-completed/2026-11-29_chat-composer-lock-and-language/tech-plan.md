# Tech plan: Chat composer destination lock and spoken-language support

Item: item.md · Scope: scope.md · Planned against: ShatteredArchive-Mobile-Apps `feature/responsive-channel-chat` @ d332842 (all code);
Shattered-Archive `feature/responsive-channel-chat` @ 23ef050 (item, docs, catalog) · Date: 2026-11-29
Standards: `docs/standards/typescript.md` (formatting and lint, naming and layout, types, errors, async and state, security-sensitive code,
testing) · Data classification: personal (character names in chat lines and the per-character language list; the `quit master` command
carries a password, Restricted, never touched by this work)
Edge-case catalog: `message-composers.md`, `connection-lifecycle.md`, `persisted-settings-and-defaults.md`, `web-to-app-port.md`,
`command-templates.md`, `ansi-color-handling.md`, `game-data-privacy.md`, `live-stream-views.md`, `mobile-screen-insets.md`,
`test-environments.md`, `theming-dark-mode.md` · Classifiers added (user-approved 2026-11-29): CONNLIFE-04, COMPOSE-06, CMDTPL-03

All code paths are in `ShatteredArchive-Mobile-Apps/dsl-client/` unless marked `MOB:` (the mobile repo root) or `SA:` (this repo).

## Goal

In the mobile Chat tab, a message can be sent only while a character is in the game (not at the main menu), only to a channel the
character can use, and the player chooses between Unlocked (channel words such as `cg hi` and `/gos hi` pick the channel, the default) and
Locked (everything sent as typed). Then incoming in-character messages show their spoken language, and the composer shows and changes the
character's speaking language.

## Out of scope

- The web client: unchanged. Its `SA: apps/game-client/src/features/connection/sessionGate.ts` has the same main-menu gap; a follow-up
  proposal is captured in the last phase (owner's decision 2026-11-29).
- Timers, scripts and the autopilot: they keep using the existing session gate states unchanged (the new in-game flag is beside it).
- The Play input: never gated by the new flag (it is how the player logs in).
- Tab reordering (`2026-11-28_mobile-chat-tab-reorder`), translating messages, changing the game or its GMCP fields.

## Decisions binding this plan (item.md and scope.md, owner, 2026-11-29)

- Bug first, then Part A (lock), then Part B (language). Part B starts with a phase in which the owner supplies the game facts.
- Unlocked is the default and the chosen mode is remembered on the device; one mode for every tab, All included.
- Unlocked: bare words match every existing shortcut word exactly (`say hi`, `ask ...` switch channels); `/` words keep exact-or-unique-prefix
  matching with the live chip preview (F13, F17); an unknown `/word` blocks Send. `ct` is dropped; `gos` becomes an exact Gossip shortcut.
- Locked: fully literal, also when the message starts with the current channel's own shortcut (no hint, no stripping).
- Shortcut hints: bare display words in Unlocked mode; the same hints dimmed in Locked mode with one "Shortcuts work when unlocked" line.
- A lock toggle with a draft open recomputes and shows the new meaning at once, no dialog.
- Membership (GMCP `login_data`): Clan and OOC Clan need a clan; Kingdom and OOC Kingdom need a kingdom; Shalonesti needs the Shalonesti
  kingdom or the shalonesti clan; Thaxanos needs the Thaxanos kingdom or the Wargar clan; names compared case-insensitively; unknown
  membership (no `login_data` yet) blocks nothing. An unusable channel stays in the picker, disabled with a reason.
- In game: a new flag beside the session gate, set by `login_data`, `char_data` or `room_data`, cleared by a drop or by the game's line
  "Alas, all good things must come to an end." (no GMCP event exists for quitting to the menu).
- The per-character known-languages list is stored on the device, keyed by a one-way hash of the character's name, never sent off it.

## Workflows (before and after)

### W1 — Sending from the Chat composer        changed by: Phases 2, 4, 5, 10

Before (`components/chat/ChatComposer.tsx:144` `canSend`, `:167` `send`; `features/connection/connection-manager.ts:387` `sendChatLine`)

```mermaid
flowchart TD
  A["Player taps Send"] --> B{"Draft starts with a /shortcut?"}
  B -- "yes, resolved" --> C["Target = shortcut target"]
  B -- "ambiguous" --> X["Send disabled, choices listed"]
  B -- "no, or unknown /word" --> D["Target = chosen destination, text sent as typed"]
  C --> E{"Socket connected?"}
  D --> E
  E -- "no" --> Y["Send disabled: Not connected"]
  E -- "yes" --> F["sendChatLine queues the line"]
```

After

```mermaid
flowchart TD
  A["Player taps Send"] --> S{"NEW (A11): /speak?"}
  S -- "yes" --> S2["Selector opens, or speak language sent by the app"]
  S -- "no" --> L{"NEW: Locked?"}
  L -- "yes" --> D["Target = chosen destination, text sent exactly as typed"]
  L -- "no, Unlocked" --> B{"CHANGED: first word is a bare shortcut or a /shortcut?"}
  B -- "bare exact word or resolved /word" --> C["Target = shortcut target, word removed"]
  B -- "ambiguous /word" --> X["Send disabled, choices listed"]
  B -- "NEW: unknown /word" --> X2["Send disabled: Unknown chat command"]
  B -- "no command word" --> D2["Target = chosen destination, text as typed"]
  C --> G
  D --> G
  D2 --> G
  G{"NEW: character in the game?"} -- "no" --> Y["Send disabled: Log in to a character to chat"]
  G -- "yes" --> M{"NEW: character can use the channel?"}
  M -- "no" --> Z["Send disabled with the reason, e.g. Needs a clan"]
  M -- "yes or unknown" --> P{"NEW: speaking-language change pending on a language channel?"}
  P -- "yes" --> W["Send disabled: Waiting for the language change"]
  P -- "no" --> F["sendChatLine queues the line"]
```

### W2 — Whether a character is in the game        changed by: Phase 1

Before (`features/connection/session-gate.ts` `sessionOpened`, `sessionInGame`, `sessionEnded`; `features/scripts/script-engine.ts:230`)

```mermaid
stateDiagram-v2
  [*] --> down
  down --> live: connect to a server never seen sending login data
  down --> awaiting_login: connect to a server seen sending login data
  awaiting_login --> live: login_data or char_data or room_data
  live --> down: drop or disconnect
  awaiting_login --> down: drop or disconnect
```

After (the gate's states unchanged; a new flag beside them)

```mermaid
stateDiagram-v2
  [*] --> not_in_game
  not_in_game --> in_game: NEW login_data or char_data or room_data while connected
  in_game --> not_in_game: NEW the game line Alas all good things must come to an end
  in_game --> not_in_game: NEW drop or disconnect
  not_in_game --> not_in_game: NEW connect, also the first connect of an app run
```

### W3 — Reading the first word of a draft        changed by: Phases 5, 6

Before (`components/chat/ChatComposer.tsx:66` `SHORTCUT_RE`, `:68` `parseDraftShortcut`; `features/chat/chat-channels.ts:163` `matchShortcut`)

```mermaid
flowchart TD
  A["Draft changes"] --> B{"Starts with // ?"}
  B -- "yes" --> L["Literal, one slash sent"]
  B -- "no" --> C{"Starts with /word ?"}
  C -- "no" --> N["Not a shortcut"]
  C -- "yes" --> D{"matchShortcut: exact, else unique prefix"}
  D -- "one target" --> P["Chip previews it, dashed"]
  D -- "several" --> Q["Hint lists them, Send off"]
  D -- "none" --> R["Hint: sent as typed"]
```

After

```mermaid
flowchart TD
  A["Draft changes"] --> S{"NEW (A11): exactly /speak?"}
  S -- "yes" --> S2["Hint previews the language, in either mode"]
  S -- "no" --> K{"NEW: Locked?"}
  K -- "yes" --> L0["Literal, nothing parsed, hints dimmed"]
  K -- "no" --> B{"Starts with // ?"}
  B -- "yes" --> L["Literal, one slash sent"]
  B -- "no" --> C{"Starts with /word ?"}
  C -- "yes" --> D{"matchShortcut: exact, else unique prefix"}
  D -- "one target" --> P["Chip previews it, dashed"]
  D -- "several" --> Q["Hint lists them, Send off"]
  D -- "none" --> R["CHANGED: Unknown chat command, Send off"]
  C -- "no" --> E{"NEW: first word followed by a space or the end, an exact shortcut word?"}
  E -- "yes" --> P
  E -- "no" --> N["Not a shortcut, text as typed"]
```

### W4 — The character's speaking language        changed by: Phases 9, 10

Before: none. The mobile app does not read GMCP `char_data.language` (search `language` in `features components hooks app utils`: no
GMCP or chat hit) and never sends `speak`.

After

```mermaid
sequenceDiagram
  participant P as Player
  participant C as Composer
  participant S as Language store
  participant G as Game
  G->>S: NEW char_data with language
  S->>C: NEW current language shown on a language channel
  P->>C: NEW opens the selector, picks a language
  C->>G: NEW speak language, sent by the app
  C->>C: NEW pending, language sends wait
  G->>S: NEW char_data with the new language
  S->>C: NEW confirmed, pending cleared
  P->>C: NEW Show all languages
  C->>G: NEW speak, its reply hidden from the terminal
  G->>S: NEW the list, stored per character
  P->>C: NEW types /speak and a language, Locked or Unlocked (A9)
  C->>G: NEW speak language, as from the selector
  G->>C: NEW a refusal, hidden and shown on the hint line (A9)
```

## Standards applied

TypeScript/TSX (`docs/standards/typescript.md`): PascalCase components under `components/chat/`, kebab-case logic and stores under
`features/<area>/`, camelCase hooks in `hooks/`; module stores read with `useSyncExternalStore` (the chat view store's pattern); strict
types, no `any`; errors never thrown into the line path; tests beside the code in `__tests__/`, asserting observable behaviour and every
added branch; security-sensitive: no game text, character names or command lines in logs; the known-languages list is keyed by a hash, not
a name. Lint: the package `lint` script; typecheck `tsc --noEmit`.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `features/connection/session-gate.ts` | after `sessionInGame` | `export function sessionInGame` | in-game flag: `isCharacterInGame`, `subscribeCharacterInGame`, `sessionLeftGame`; set in `sessionInGame`, cleared in `sessionOpened`, `sessionEnded`, `sessionLeftGame`; header notes the web gate lacks the quit transition | 1 |
| `features/scripts/script-engine.ts` | 136-170 | `processIncomingLine` (before `maybeChatFastRange`) | detect the quit-to-menu line (ANSI stripped, whole line) and call `sessionLeftGame` | 1 |
| `features/chat/chat-session.ts` (new) | - | - | `isQuitToMenuLine(rawLine)`: cheap prefix test, then the whole-line compare | 1 |
| `components/chat/ChatComposer.tsx` | 84, 101, 106, 144, 156-160 | `isConnected`, `const connected =`, `enabled: connected`, `const canSend`, `const reason` | gate on the in-game flag; reason "Log in to a character to chat."; focus only in game | 2 |
| `features/chat/chat-membership.ts` (new) | - | - | membership from `game:character-login` (`is_clan`, `clan`, `is_kingdom`, `kingdom`); cleared on drop and quit; `targetAvailability(target)` | 3 |
| `features/chat/chat-channels.ts` | 79-102 | `const ROWS` | per-target membership requirement (clan, kingdom, community name) amended: see A1 | 3 |
| `components/chat/DestinationPicker.tsx` | 71, 75 | `accessibilityLabel={`${t.label}, shortcut`, `styles.shortcut` | disabled unusable rows with the reason; hint text by mode (Phase 6) | 4, 6 |
| `components/chat/ChatComposer.tsx` | 144, 156 | `const canSend`, `const reason` | block a target the character cannot use, with the reason | 4 |
| `features/chat/chat-channels.ts` | 138, 149-157, 163, 188 | `GAME_ALIASES`, shortcut loop, `matchShortcut`, `shortcutOf` | drop `ct`, add `gos`; `exactShortcut(word)` for bare words; `displayShortcut(target)` (bare word players type) | 5, 6 |
| `features/chat/chat-settings-storage.ts` | 13-44, 61-90 | `interface ChatSettings`, `DEFAULT_CHAT_SETTINGS`, `toStored` | `composerLocked: boolean` (default false, stored only when true) | 5 |
| `components/chat/ChatComposer.tsx` | 66-80, 133-165 | `SHORTCUT_RE`, `parseDraftShortcut`, `longPlaceholder`, `shortcutHint` | parse by mode: Locked literal; Unlocked bare exact word or `/word`; unknown `/word` blocks; placeholders by mode | 5 |
| `components/chat/ChatComposer.tsx` | 194-212 | `testID="chat-destination-chip"` | lock toggle beside the chip (own 48 dp target, label Locked/Unlocked, switch state) | 6 |
| `components/chat/ChannelListSheet.tsx` | 65, 80 | `const shortcut = `, `{c.targets.length === 1 ? shortcut` | bare display words; dimmed with one line when Locked | 6 |
| `features/chat/chat-language.ts` (new) | - | - | `chatLanguageOf(rawLine)`: the tag from its recognised position only | 8 |
| `app/(tabs)/chat.tsx` | 104-155 | `const ChatRow` | neutral language label after the speaker, in reading order | 8 |
| `features/chat/speaking-language-store.ts` (new) | - | - | current language from `game:char-data`; pending change; known languages per character (hashed key, AsyncStorage) | 9 |
| `components/chat/LanguageSelector.tsx` (new) | - | - | composer control and sheet: current, Common, known, Show all; pending and unknown states | 10 |
| `features/chat/speak-command.ts` (new) | - | - | send `speak` / `speak <language>` through `sendProgrammatic`; hide only the replies to those (CMDTPL-03) | 10 |
| `features/scripts/script-engine.ts` | 160-165 | `this.pluginHost.shouldOmit(rawLine` | ask `speak-command` whether this line answers an app-sent `speak` | 10 |
| `MOB: docs/features/chat.md` | Keyboard, Composer, shortcuts, View state, Tests | sections | the in-game rule, membership, lock, hints, language; After diagrams | 2, 4, 6, 8, 10, 11 |
| `MOB: docs/features/scripts-plugins.md` | session gate section | `session-gate` | the in-game flag and the quit line | 1 |
| `MOB: docs/reference/mobile.md` | components, `chat:settings` row | `ChatComposer`, `chat:settings` | lock field, new components and stores | 6, 10 |
| `app/(tabs)/explore.tsx` | 44-90 | `<Collapsible title="Chat">` | Help: logged-in rule, lock, shortcuts, languages | 2, 6, 10 |
| `.annotated` / `.ai-context` | `features/connection`, `features/chat`, `components/chat`, `features/scripts`, `app/(tabs)`, test folders | - | context the code cannot tell | each phase |
| `SA: .ai-plans/proposed/<web gate follow-up>/item.md` (new) | - | - | proposal: the web session gate's quit-to-menu gap | 11 |

Docs checked, no change expected: `MOB: docs/features/autopilot.md` and `MOB: docs/reference/game-client.md` (name `script-engine` or the
classifier for other behaviour); `MOB: CLAUDE.md` (names `explore.tsx` as the Help screen only). Re-checked by the doc-impact run in each phase.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| R1 | CONNLIFE-04 | connected at the main menu, first connect of an app run | Chat Send off with "Log in to a character to chat."; on after `login_data` | 1 `session-gate-test.ts`; 2 `ChatComposer-test.tsx` |
| R2 | CONNLIFE-02 | the in-game flag, membership and speaking language after a drop or quit | all cleared; nothing from the old session acts on the next | 1, 3, 9 store tests |
| R3 | CONNLIFE-01 | GMCP from a socket being replaced | `sessionInGame` ignored while down; flag set only for the live session | 1 `session-gate-test.ts` |
| R4 | CONNLIFE-03 | the language list read when a character logs in | the key comes from the login payload itself, not a store switched later | 9 `speaking-language-store-test.ts` |
| R5 | PORT-03 | membership and the known-languages key cached from the once-per-login event | cleared on drop and on the quit line; a new login replaces them | 3, 9 |
| R6 | PORT-01 | the language in `char_data` | read from the payload the mobile bus already emits (`game:char-data`), checked with a real-shaped payload | 9 |
| R7 | PORT-02 | the known-languages list loaded asynchronously | load before any write; a write never replaces an unloaded list | 9 |
| R8 | COMPOSE-01 | a draft open while the view, the lock or the language changes | the draft and its destination are kept; only an explicit pick or the draft's own command changes the target | 5, 6, 10 composer tests |
| R9 | COMPOSE-03 | Send disabled for: not in game, unusable channel, unknown `/word`, language change pending, not connected | each shows its own reason line | 2, 4, 5, 10 |
| R10 | COMPOSE-04 | Unlocked placeholder "Message OOC or enter channel command" | long or short form by the measured field width | 5 |
| R11 | COMPOSE-05 | the composer field | keeps `disableFullscreenUI` (regression test stays) | every phase's suite |
| R12 | COMPOSE-06 | Unlocked bare and `/` words | chip previews before Send; Locked sends unchanged; unknown `/word` blocks | 5, 6 |
| R13 | CMDTPL-02 | `speak` built from a verb and a language | sent with `sendProgrammatic` (no alias, no `;`), chat lines stay on `sendChatLine` | 10 |
| R14 | CMDTPL-03 | hiding replies to app-sent `speak` | only within the pending window and line count, never for a typed `speak` | 10 `speak-command-test.ts` |
| R15 | SETTINGS-01 | storing `composerLocked` | only the off-default value is stored, read strictly | 5 `chat-settings-storage-test.ts` |
| R16 | SETTINGS-03 | the composer's copy of the lock | read from the settings subscription, never a local copy | 5, 6 |
| R17 | SETTINGS-04 | write routes for chat settings | only `saveChatSettings` (chat settings are not cloud-synced: checked in 5.1) | 5 |
| R18 | SETTINGS-06 | known languages "never fetched" versus "none" | distinct states: unfetched offers Show all, an empty fetched list says so | 9, 10 |
| R19 | ANSI-02 | stripping colour from the quit line | the existing ANSI strip; a BEL inside is not treated as noise | 1 |
| R20 | ANSI-03 | lock control states, dimmed hints, the language label, disabled rows | text 4.5:1 on the dark surface (dimmed hints stay legible, disabled exempt but readable) | 4, 6, 8 contrast tests |
| R21 | PRIVNAME-01 | test fixtures and the stored list | placeholder names in fixtures; the stored key is a hash | 1, 3, 9 |
| R22 | LIVESTRM-01 | waiting for a `speak` reply | bounded lines and time; the listener ends with the window | 10 |
| R23 | INSET-01 | the language sheet | pads by the safe-area insets | 10 |
| R24 | TESTENV-01 | device checks of a Chaos build | the owner tests; a build pointed at production is the owner's choice, as in the chat redesign; no agent sign-in | 11 |
| R25 | TESTENV-02 | `login_data` samples in fixtures | names replaced, as in item.md | 3 |
| R26 | TH-01 | the language sheet's scroll indicator | light indicator on the dark sheet | 10 |
| R27 | TH-03 | the lock and selector in pressed, disabled and pending states | every state themed | 6, 10 |
| E1 | - | a player says the quit sentence in chat | not taken as the quit line: the whole stripped line must equal it, and chat lines start with a speaker | 1 |
| E2 | - | per-line cost of the quit check | a constant prefix test before any stripping | 1 |
| E3 | - | a server that does not agree to GMCP (telnet WONT, or no answer) | Chat falls back to connected-means-sendable, as before this item; with GMCP agreed it waits for `login_data` (amended: see A1) | 1, 2 |
| E4 | - | Switch (a shortcut with no message) while not in game | allowed: it only changes the destination on the phone | 2, 5 |
| E5 | - | membership unknown (no `login_data` yet) | nothing blocked | 3, 4 |
| E6 | - | membership names in other cases (`shalonesti`, `Shalonesti`), absent fields | case-insensitive; absent with `is_clan` false means none | 3 |
| E7 | - | a shortcut or chip pick naming an unusable channel | Send blocked with the reason, the draft kept, the row shown disabled | 4 |
| E8 | - | Unlocked bare word then nothing (`cg` alone, or `cg ` with a space) | the chip previews; `cg` alone is still typing; `cg ` is Switch | 5 |
| E9 | - | leading whitespace, `//text`, paste | leading whitespace is not a command; `//` in Unlocked sends one slash, in Locked is sent as typed; a pasted `cg hi` is read like typed | 5 |
| E10 | - | Unlocked `tell <name> hi` and `tell` alone | Tell with that recipient; `tell` alone keeps the chosen one (as `/tell`) | 5 |
| E11 | - | an older build's stored settings without the lock key | Unlocked (the default) | 5 |
| E12 | - | the `quit master <password>` command | the detector reads game output only; the command line never enters chat or session code, logs or storage | 1 (test asserts the detector has no outgoing-command input) |
| E13 | - | a parenthesis in a player's message | never a language tag: only the recognised position between the verb and the opening quote | 8 |
| E14 | - | untagged speech or Common | no label | 8 |
| E15 | - | GMCP language names in other spellings (`common`, `elven`) | normalised for display; the command uses the game's word as verified in Phase 7 | 9, 10 |
| E16 | - | selecting the language already confirmed | nothing sent | 10 |
| E17 | - | a `speak` reply that never comes, or a rejection | pending ends after the window; the state shows the last confirmed language or unknown; language sends allowed again | 10 |
| E21 | - | `/speak` while Locked | acts (the one exception to Locked being literal); every other `/word` stays literal in Locked | 10 `ChatComposer-test.tsx` |
| E22 | - | `/s`, `/sp`, `/spe` | keep their `/shortcut` meaning (channels or ambiguous); only exact `/speak` is the command | 10 `ChatComposer-test.tsx` |
| E23 | - | `speak elvish` without a slash, Unlocked | plain text to the chosen channel (no bare form) | 10 `ChatComposer-test.tsx` |
| E24 | - | `/speak <name>` for a language not on the list | still sent; the refusal shown on the hint line and the name removed (R-b) | 10 `ChatComposer-test.tsx` |
| E25 | - | Alt+Up/Down on another tab, or in another app screen | not taken: the native hook passes them on unless the Chat tab is in front | 12 device check (11.3); JS: the active flag follows the Chat tab |
| E26 | - | Alt+Up on All, Alt+Down on the last tab | nothing happens (no wrap-around), as for a swipe | 12 `chat-key-shortcuts-test.ts` |
| E27 | - | Alt+Shift+Down with no unread channel after the current one | nothing happens | 12 `chat-key-shortcuts-test.ts` |
| E29 | - | Alt+L on another tab, held down, with Shift or with the right Alt (AltGr) | passed on, or toggles once only | 12 `chat-key-shortcuts-test.ts` (listener), device check 12.6 (native) |
| E28 | - | a draft is open when the shortcut changes the view | the draft keeps its destination (COMPOSE-01) | 12 `ChatScreen-test.tsx` |
| E19 | - | another player in the room buys a language (purchase line with their name) | your list does not change (R-c) | 9 `speaking-language-store-test.ts` |
| E20 | - | a language added in error, then refused by the game | removed on "You don't know that language." (R-b) | 10 `speak-command-test.ts` |
| E18 | - | not in game or offline | the selector is disabled with a reason; after login it shows "Speaking language unknown" until GMCP reports | 10 |

Classifiers not applicable: COMPOSE-02 (no second text input is added; the language selector is a menu, not a field); CONNLIFE has none
left out; SETTINGS-02 (a single boolean, compared directly), SETTINGS-05 (no migration of stored data), SETTINGS-07 (no row rebuilt from
named fields); CMDTPL-01 (no stored command template); ANSI-01 (no colour conversion is stored), ANSI-04 (no new identity colour);
INSET-02 (no edge rail); TH-02 (no native form control is added), TH-04 (no new text field), TH-05 (the app has one dark theme).

## Verification toolbox

From `MOB:` (the mobile repo root):
- Tests: `pnpm --dir dsl-client test --runInBand` (filtered: `... test --runInBand <path>`; output filtered with
  `| grep -E "Tests:|Test Suites:|FAIL|●"`)
- Typecheck: `pnpm --dir dsl-client exec tsc --noEmit`
- Lint: `pnpm --dir dsl-client lint` (0 errors required)
- Coverage: `pnpm --dir dsl-client exec jest --runInBand --coverage --coverageReporters=text --collectCoverageFrom=<changed files> <tests>`
- Doc impact: from `SA:`, `node scripts/check-doc-impact.mjs .ai-plans/active/2026-11-29_chat-composer-lock-and-language ../ShatteredArchive-Mobile-Apps`
  and without the second argument for this repo
- Device build (owner's phone, as in the chat redesign): from `MOB:`, with `JAVA_HOME` set to Gradle's Zulu 17 and `ANDROID_HOME` to the SDK,
  `pnpm build:apk:chaos:release`; install only when the owner asks. The emulator does not boot on this machine (completed item A5).
- No API checks: no endpoint changes.

## Phases

### [x] Phase 1 — The in-game flag and the quit-to-menu line
Goal: the app knows whether a character is in the game, including at the main menu on the first connect and after quitting to the menu.
Depends on: nothing
Workflow: W2

Work
- [x] 1.1 `features/chat/chat-session.ts` (new): `isQuitToMenuLine(rawLine)`: false unless the raw line contains "Alas, all good things"
  (constant test); then strip ANSI and the line ending and compare the whole line to "Alas, all good things must come to an end."
- [x] 1.2 `features/connection/session-gate.ts` (after `sessionInGame`): a `characterInGame` flag with `isCharacterInGame()`,
  `subscribeCharacterInGame(fn)` and `sessionLeftGame()`; `sessionInGame()` sets it (still ignored while down); `sessionOpened()`,
  `sessionEnded()` and `sessionLeftGame()` clear it; the gate's own states are unchanged. Header: the web gate has no quit transition (follow-up).
- [x] 1.3 `features/scripts/script-engine.ts` (`processIncomingLine`, before the chat probe): `if (isQuitToMenuLine(rawLine)) sessionLeftGame();`
  and call `clearCharacterLogin()` there too (PORT-03).
- withdrawn, not done (see A14): 1.3a (A1) Verify on the owner's phone or from a capture, before 1.3b: does the game send telnet `WILL GMCP` at connect, before the main
  menu? Answered in part (owner, 2026-11-29): no GMCP message is seen at the main menu. Still to check: when `WILL GMCP` arrives. deferred: the owner. If it does not, raise it before going on.
- withdrawn, not built (see A14): 1.3b (A1) `features/connection/telnet-socket.ts:286-289` (`if (cmd === WILL)`, `option === GMCP`): report the server's answer as an event
  (`gmcp-agreed` on WILL, `gmcp-refused` on WONT); `session-gate.ts` keeps `gmcpAgreed` for the session (reset on connect and drop).
  `isCharacterInGame()` then means: GMCP agreed and in game, or GMCP not agreed and connected (the fallback).
- [x] 1.4 Tests: `features/connection/__tests__/session-gate-test.ts` (connect, first connect of an app run, `login_data`/`char_data`/`room_data`,
  quit, drop, a GMCP event while down, listeners told once per change); `features/chat/__tests__/chat-session-test.ts` (the line plain,
  coloured, with CRLF; the sentence inside a chat line or with extra text is not it; the constant pre-test); a script-engine test that the
  line flips the flag (R1, R2, R3, R19, E1, E2, E12).
- [x] 1.5 Docs and indexes: `MOB: docs/features/scripts-plugins.md` (session gate: the in-game flag and the quit line);
  `features/connection/.annotated`, `features/chat/.annotated`, `features/scripts/.annotated`. No user-visible effect yet: nothing reads the flag.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  the doc-impact check reports 0 unresolved · the After diagram of W2 matches the behaviour as built

State on exit: the flag exists and is tested; Chat does not use it yet.

### [x] Phase 2 — Chat sends only while a character is in the game
Goal: at the main menu the Chat composer cannot send, and says why (the bug).
Depends on: Phase 1
Workflow: W1

Work
- [x] 2.1 `components/chat/ChatComposer.tsx:84,101,106,144,156-160` (`isConnected`, `const connected`, `enabled: connected`, `canSend`,
  `reason`): read `isCharacterInGame` with `useSyncExternalStore`; Send needs connected and in game; the reason order: "Not connected.", then
  "Log in to a character to chat."; Switch stays allowed (E4); hardware-keyboard focus only in game.
- [x] 2.2 Tests: `components/__tests__/ChatComposer-test.tsx` (connected but not in game: Send off with the reason, draft kept, Switch works;
  in game: sends; the quit line disables again); `ChatScreen-test.tsx` (the screen follows the flag) (R1, R9, E3, E4).
- [x] 2.3 UI check: on the owner's phone, at the main menu, the Chat composer shows the reason and Send is off; after logging in it sends.
  deferred: to the single device pass in 11.3 (2026-11-29); covered meanwhile by the composer and screen tests of 2.2.
- [x] 2.4 Docs and indexes: `MOB: docs/features/chat.md` (Composer: the in-game rule); Help (`app/(tabs)/explore.tsx`): "Log in to a
  character before chatting"; `components/chat/.annotated`.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  the doc-impact check reports 0 unresolved · the After diagram of W1 matches the behaviour as built (the in-game step)

State on exit: the main-menu bug is fixed; Parts A and B not started.

### [x] Phase 3 — Character membership from login_data
Goal: the app knows which clan and kingdom the character is in and which channels that allows.
Depends on: Phase 1
Workflow: none

Work
- [x] 3.1 `features/chat/chat-membership.ts` (new): a module store fed by `game:character-login` (`is_clan`, `clan`, `is_kingdom`, `kingdom`);
  unknown until the first payload; cleared on `sessionEnded` and `sessionLeftGame` (via `subscribeSession` and `subscribeCharacterInGame`).
- [x] 3.2 amended: see A1. `features/chat/chat-channels.ts:79-102` (`const ROWS`): a membership requirement per target: a clan for Clan and OOC Clan, a
  kingdom for Kingdom and OOC Kingdom, the community table for Shalonesti and Thaxanos, none for the others unless 3.4 says otherwise; and
  `targetAvailability(target, membership)` returning available, unavailable with a reason ("Needs a clan", "Needs a kingdom", "For
  Shalonesti members", "For Thaxanos members"), or unknown.
- [x] 3.3 Tests: `features/chat/__tests__/chat-membership-test.ts` with the two `login_data` shapes from item.md (names replaced):
  clan only, kingdom only, neither, case differences, absent fields, the community table, cleared on drop and quit, a new login replaces
  (R2, R5, R21, R25, E5, E6).
- [x] 3.4 Verify with the owner which channels need membership besides Clan, OOC Clan, Kingdom, OOC Kingdom and Community (for example
  Clan Gossip); record the answer in the item before 3.2 is ticked. Answered 2026-11-29: only those six targets (item.md).
- [x] 3.5 Docs and indexes: `MOB: docs/features/chat.md` (Channels: membership); `features/chat/.annotated`. No user-visible effect yet.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  the doc-impact check reports 0 unresolved

State on exit: membership is known and tested; nothing uses it yet.

### [x] Phase 4 — Unusable channels: disabled with the reason
Goal: the picker shows channels the character cannot use as disabled with the reason, and the composer will not send to them.
Depends on: Phases 2, 3
Workflow: W1

Work
- [x] 4.1 `components/chat/DestinationPicker.tsx:71,75`: an unusable row is disabled (not hidden) with its reason in the row and in its
  accessibility label; usable and unknown rows unchanged.
- [x] 4.2 `components/chat/ChatComposer.tsx:144,156`: a target that is unusable (chosen or from a shortcut) blocks Send with the reason;
  the draft is kept.
- [x] 4.3 Tests: `ChatComposer-test.tsx` (picker rows disabled with reasons for a character with no clan; usable after a clan login; unknown
  blocks nothing; a shortcut to an unusable channel blocks with the reason; contrast of the disabled row text) (R9, R20, E5, E7).
- [x] 4.4 UI check: on the owner's phone with a character without a clan: Clan rows disabled with "Needs a clan". deferred: to the single device pass in 11.3 (2026-11-29); covered meanwhile by the 4.3 tests.
- [x] 4.5 Docs and indexes: `MOB: docs/features/chat.md` (picker); Help: why a channel is greyed out; `components/chat/.annotated`.

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  the doc-impact check reports 0 unresolved · the After diagram of W1 matches (the membership step)

State on exit: membership limits sending; the lock and languages not started.

### [x] Phase 5 — Unlocked and Locked parsing, and the remembered mode
Goal: the composer reads drafts by mode (Unlocked: bare and `/` words; Locked: literal), with Unlocked the remembered default.
Depends on: Phase 2
Workflow: W1, W3

Work
- [x] 5.1 `features/chat/chat-settings-storage.ts:13-44,61-90` (`ChatSettings`, `DEFAULT_CHAT_SETTINGS`, `toStored`): `composerLocked:
  boolean`, default false, stored only when true, read strictly; confirm chat settings have no other write route (not cloud-synced) (R15, R17, E11).
- [x] 5.2 `features/chat/chat-channels.ts:138,149-157,163` (`GAME_ALIASES`, the shortcut loop, `matchShortcut`): drop `ct`, add `gos`
  (exact Gossip); `exactShortcut(word)` for bare words (no prefixes); `SHORTCUT_CONFLICTS` stays empty.
- [x] 5.3 `components/chat/ChatComposer.tsx:66-80` (`SHORTCUT_RE`, `parseDraftShortcut`): take the mode; Locked returns no shortcut;
  Unlocked reads `/word` as today and, without a slash, the first word followed by a space (or the end of the draft, for the preview) as an
  exact shortcut; leading whitespace is never a command (E8, E9, E10).
- [x] 5.4 `components/chat/ChatComposer.tsx:133-165` (`longPlaceholder`, `body`, `ambiguous`, `canSend`, `shortcutHint`): an unknown `/word`
  in Unlocked blocks Send with "Unknown chat command: /word"; `//` sends one slash in Unlocked and is literal in Locked; Unlocked placeholder
  "Message <name> or enter channel command" with the short form by width (R10, R12).
- [x] 5.5 Tests: `chat-channels-test.ts` (`ct` gone, `gos` exact, `exactShortcut` no prefixes), `chat-settings-storage-test.ts` (the lock
  field), `ChatComposer-test.tsx` (the item's example table, row by row, in both modes; bare word preview; unknown `/word` blocks; `//`;
  leading whitespace; paste; Tell bare) (R8, R12, R15, E8-E11).
- [x] 5.6 Docs and indexes: `MOB: docs/features/chat.md` (shortcuts by mode); `features/chat/.annotated`, `components/chat/.annotated`.
  No control to lock yet: Locked is reachable only from stored settings until Phase 6 (the default Unlocked is the visible behaviour).

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  the doc-impact check reports 0 unresolved · the After diagrams of W1 and W3 match

State on exit: Unlocked behaviour live; the lock control and hints follow in Phase 6.

### [x] Phase 6 — The lock control and shortcut hints
Goal: the player sees and changes the mode beside the chip, and the shortcut hints follow it.
Depends on: Phase 5
Workflow: W3

Work
- [x] 6.1 `components/chat/ChatComposer.tsx:194-212` (`testID="chat-destination-chip"`): a lock toggle grouped with the chip but its own
  48 dp target: padlock icon plus "Locked"/"Unlocked", width reserved so it does not shift; accessibility name "Lock outgoing channel",
  switch state, action descriptions from the item; saves `composerLocked`; a draft is recomputed and shown at once (R8, R16, R27).
- [x] 6.2 `features/chat/chat-channels.ts:188` (`shortcutOf`): `displayShortcut(target)`, the bare word players type (`cg`, `gos`, `ooc`,
  `tell`, ...; one per target, agreed in the test).
- [x] 6.3 `components/chat/DestinationPicker.tsx:71,75`, `components/chat/ChannelListSheet.tsx:65,80`, `ChatComposer.tsx:154,201`
  (the "could be" line and the chip hint): bare display words in Unlocked; in Locked the same hints dimmed and one line "Shortcuts work when
  unlocked."; accessibility hints say the mode (R20).
- [x] 6.4 Tests: `ChatComposer-test.tsx` (toggle saves and recomputes a draft; label and state; target size; hints by mode; dimmed contrast);
  `ChannelListSheet-test.tsx` (hints and the line by mode) (R8, R12, R16, R20, R27).
- [x] 6.5 UI check: on the owner's phone: the lock beside the chip in portrait and landscape, both states, hints in the picker by mode.
  deferred: to the single device pass in 11.3 (2026-11-29); covered meanwhile by the 6.4 tests.
- [x] 6.6 Docs and indexes: `MOB: docs/features/chat.md` (lock, hints); `MOB: docs/reference/mobile.md` (`chat:settings` shape, composer);
  Help (`app/(tabs)/explore.tsx`): Locked and Unlocked, examples `cg hello` and `/cg hello`; `components/chat/.annotated`.

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  the doc-impact check reports 0 unresolved · the After diagram of W3 matches

State on exit: Part A complete; Part B waits on Phase 7.

### [x] Phase 7 — Game facts for spoken language (owner-supplied)
Goal: the game's real output for languages is recorded, so Phases 8-10 parse and send what the game actually does.
Depends on: nothing (can run alongside Phases 1-6)
Workflow: none

Work
- [x] 7.1 Recorded in item.md (names replaced): a tagged incoming line for each channel that carries a language, your own tagged line, and
  speech the character does not understand. deferred: the owner supplies captured lines. Partly in: your own tagged say and directed say,
  and that unknown-language speech has no tag (item.md, Game facts, 2026-11-29).
- [x] 7.2 Recorded: the output of bare `speak`, of `speak <language>` (success and a refused language), and whether a GMCP `char_data`
  follows with the new `language`. deferred: the owner. Partly in: bare `speak`, a successful and a refused `speak <language>` (item.md, Game facts, 2026-11-29); whether a GMCP `char_data` follows a change still to confirm.
- [x] 7.3 Recorded: which channels use the speaking language (so the selector shows only for them). deferred: the owner.
- [x] 7.4 Recorded: the GMCP `language` values seen and the words `speak` accepts, with their display names. deferred: the owner. Partly in: `char_data` reports `"Elvish"`; `speak` lists lowercase words; `pq buy language` lists 8 more (item.md, Game facts, 2026-11-29).
- [x] 7.5 Tests: None - doc-only. Docs: item.md and test-results.md only.

Sign-off
- [x] 7.S Facts recorded and checked against item.md's Part B requirements (2026-11-29, signed off by the owner); any requirement the facts contradict is raised with the
  owner as an amendment before Phase 8.

State on exit: Part B can be built against real output.

### [x] Phase 8 — Spoken-language labels on incoming messages
Goal: each in-character message the game tags with a language shows that language as a neutral label next to the speaker.
Depends on: Phase 7
Workflow: none

Work
- [x] 8.1 `features/chat/chat-language.ts` (new): `chatLanguageOf(rawLine)`: the tag between the verb and the opening quote only, for the
  channels and forms recorded in 7.1; null for untagged speech and Common (E13, E14).
- [x] 8.2 amended: see A3, A4, A5. `app/(tabs)/chat.tsx:104-155` (`const ChatRow`): a neutral label after the speaker, part of the row's reading order, not
  interactive, 4.5:1 contrast, wraps with large text.
- [x] 8.3 Tests: `chat-language-test.ts` with the 7.1 lines (names replaced) and look-alikes (a parenthesis in the message); `ChatScreen-test.tsx`
  (the label shown, read in order, absent for untagged) (R20, E13, E14).
- [x] 8.4 UI check: on the owner's phone, a tagged message shows its label. deferred: to the single device pass in 11.3 (2026-11-29); covered meanwhile by the 8.3 tests.
- [x] 8.5 Docs and indexes: `MOB: docs/features/chat.md`; Help: what the label means; `features/chat/.annotated`.

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  the doc-impact check reports 0 unresolved

State on exit: labels live; the selector follows.

### [x] Phase 9 — The speaking-language store
Goal: the app knows the character's current speaking language and the languages it can switch to.
Depends on: Phases 1, 7
Workflow: W4

Work
- [x] 9.1 `features/chat/speaking-language-store.ts` (new): the current language from `game:char-data` `language` (normalised for display,
  E15); unknown until reported; cleared on drop and quit; a pending change (target, started at) with a time-out.
- [x] 9.2 amended: see A2 (R-a, R-c). Known languages per character: in memory, and stored in AsyncStorage under a key from a one-way hash of the name from the login
  payload (R4, R21); loaded before any write (R7); "never fetched" distinct from "none" (R18); never sent off the device.
- [x] 9.3 Tests: `speaking-language-store-test.ts` (GMCP updates, normalisation, pending and time-out, cleared on drop and quit, the hashed
  key holds no name, load-before-save, two characters kept apart) (R2, R4-R7, R18, R21, E15).
- [x] 9.4 Docs and indexes: `MOB: docs/features/chat.md`; `MOB: docs/reference/mobile.md` (the stored key); `features/chat/.annotated`.
  No user-visible effect yet.

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  the doc-impact check reports 0 unresolved

State on exit: the store is live; nothing shows it yet.

### [x] Phase 10 — The language selector and speak
Goal: on a language channel the composer shows the speaking language and changes it, with the app's `speak` replies kept out of the terminal.
Depends on: Phases 6, 9
Workflow: W1, W4

Work
- [x] 10.1 amended: see A2 (R-b). `features/chat/speak-command.ts` (new): sends bare `speak` and `speak <word>` with `connectionManager.sendProgrammatic`; remembers
  each as pending; `shouldHideSpeakReply(rawLine)` hides only lines matching the 7.2 reply shape while that command is pending, up to the
  expected lines, within the window; a typed `speak` is never hidden (R13, R14, R22).
- [x] 10.2 `features/scripts/script-engine.ts:160-165` (`this.pluginHost.shouldOmit(rawLine`): also omit when `shouldHideSpeakReply` says so;
  the list reply is parsed into the store first.
- [x] 10.3 `components/chat/LanguageSelector.tsx` (new) and `ChatComposer.tsx` (chip row): shown only when the destination (chosen or from
  the draft's command) is a language channel (7.3); a neutral control "<language> ▾"; a sheet with Common, the current language, known ones
  and "Show all languages" (with loading, retry, refresh); pending "Switching to <language>..."; unknown "Speaking language unknown"; disabled
  with a reason when not in game; picking the current language sends nothing; the sheet pads by insets and has a light scroll indicator
  (R8, R9, R23, R26, R27, E16-E18).
- [x] 10.4 `ChatComposer.tsx:144,156`: while a change is pending, a send to a language channel is blocked with "Waiting for the language change.";
  the draft is kept (R9).
- [x] 10.8 `/speak` (A7), in `components/chat/ChatComposer.tsx` (`parseDraftShortcut` / the send path): exact `/speak` before the shortcut
  rules, in Locked and Unlocked; `/speak <name>` completes against the known list (hint line preview, multi-word), sends through the same
  path as the selector (pending, hidden reply, draft cleared, destination kept); `/speak` alone opens the selector; an unknown name is
  sent and its refusal shown on the hint line; no bare `speak` form; shortcut hints and Help list "/speak <language> changes your speaking
  language" (E21-E24).
- [x] 10.5 amended: see A9. Tests: `speak-command-test.ts` (sent through `sendProgrammatic`, pending, replies hidden only for app-sent commands, a late reply
  shown, a typed `speak` shown); `LanguageSelector-test.tsx` (shown by destination, states, sheet actions, insets, contrast);
  `ChatComposer-test.tsx` (pending blocks a language send, not OOC) (R13, R14, R22, R23, R26, R27, E16-E18).
- [x] 10.6 UI check: on the owner's phone: the selector on an in-character channel, hidden on OOC; a change confirmed; Show all. deferred to 11.3.
- [x] 10.7 Docs and indexes: `MOB: docs/features/chat.md` (selector, speak, hidden replies, W4 diagram); `MOB: docs/reference/mobile.md`
  (components); Help: changing language and that it is global for the character; `components/chat/.annotated`, `features/chat/.annotated`,
  `features/scripts/.annotated`.

Sign-off
- [x] 10.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  the doc-impact check reports 0 unresolved · the After diagrams of W1 and W4 match

State on exit: Parts A and B complete in code; the device pass follows.

### [x] Phase 11 — Full checks, docs sweep, device pass and follow-up
Goal: everything is verified together on the owner's phone, documented, and the web follow-up is captured.
Depends on: Phases 1-10 and 12 (A8)
Workflow: W1-W4 (verification only)

Work
- [x] 11.1 Full suite, typecheck, lint and coverage of every file this plan added or changed.
- [x] 11.2 amended: see A11. Docs sweep: the After diagrams W1-W4 in `MOB: docs/features/chat.md`; every backticked name in changed docs exists; Help complete.
- [x] 11.3 Device pass on a new Chaos build, the owner testing (install only when asked): the main menu, membership, both modes and hints,
  labels, the selector, landscape (R24). Findings go to `signoff-findings.md`. Screenshots stay out of the item if they show character names.
- [x] 11.4 `SA: .ai-plans/proposed/<date>_web-session-gate-quit-to-menu/item.md` (new, via /propose-work): the web gate's same gap.
- [x] 11.5 Tests: None - verification phase (all tests run in 11.1).

Sign-off
- [x] 11.S Exit gate verified and recorded in test-results.md (<date>): typecheck · lint · all tests of `dsl-client` · coverage of new code ·
  the doc-impact check reports 0 unresolved (both repositories) · the owner's device pass

State on exit: ready for the owner's sign-off.

### [x] Phase 12 — Channel keyboard shortcuts (added by A8)
Goal: with a hardware keyboard, Alt+Up/Down moves between channels and Alt+Shift+Up/Down between channels with unread messages, on the Chat tab only.
Depends on: nothing in this item (the chat redesign's views and unread markers)
Workflow: none (a new input path into the existing `selectView`)

Work
- [x] 12.1 `dsl-client/modules/system-ui/android/src/main/java/dev/shatteredarchive/systemui/SystemUiModule.kt` (`dispatchKeyEvent`, beside the
  Ctrl+Tab handling): while the Chat tab has said it is in front, Alt+DPAD_UP/DOWN (with or without Shift) is consumed and sent to
  JavaScript as a chat shortcut (`previous`/`next`, `unread`); otherwise it passes on untouched (E25).
- [x] 12.2 amended: see A10. `dsl-client/modules/system-ui/index.ts`: the listener for the chat shortcut and the setter that tells the native side the Chat tab is
  in front (driven by the Chat-tab focus signal in `features/chat/chat-unread-store.ts`).
- [x] 12.3 `dsl-client/features/chat/chat-key-shortcuts.ts` (new): the target view for a shortcut, from the swipe order and the unread markers;
  null at the ends or with no unread channel (E26, E27). The Chat screen applies it with `selectView` (E28).
- [x] 12.4 Tests: `chat-key-shortcuts-test.ts` (order, ends, unread next/previous, none); `ChatScreen-test.tsx` (a shortcut event changes the
  view, a draft keeps its destination, the active flag follows the Chat tab); the module mock in tests. The Kotlin side is checked on the
  device in 11.3.
- [x] 12.6 (A10) Device check of the native hook: Alt+Up/Down and Alt+Shift+Up/Down on the Chat tab with a hardware keyboard; untouched on
  the Play tab (the field keeps them); Ctrl+Tab unchanged. deferred to 11.3 (needs a build on the owner's phone).
- [x] 12.5 Docs and indexes: `MOB: docs/features/chat.md`; the Help screen (keyboard shortcuts on the Chat tab); wherever Ctrl+Tab is
  documented for players; `.annotated` for the module and `features/chat`.

Sign-off
- [x] 12.S amended: see A10. Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all tests of `dsl-client` · coverage of new code · the
  doc-impact check reports 0 unresolved · the device check of the native hook (in 11.3)

State on exit: the shortcuts work on a build with the native change; Phase 11 runs the final device pass.

## Risks and rollback

- **Bare words catch prose** (accepted by the owner): mitigated by the live chip preview and the lock. Rollback: Locked as the default is one
  setting change.
- **The quit line is game text**: a changed wording would leave Chat enabled at the menu. Mitigated by a test with the exact line and the
  doc naming it; a drop still clears the flag.
- **A server without GMCP**: mitigated by A1. Without the telnet GMCP agreement, Chat falls back to connected-means-sendable, so it is never
  stuck disabled; the main-menu risk remains only on such a server. Open: when DSL sends `WILL GMCP` (step 1.3a, checked by logging it).
- **Game facts unknown until Phase 7**: Phases 8-10 depend on them; if the facts contradict the item, an amendment comes before Phase 8.
- **Hidden `speak` replies**: a wrong match would hide a line the player needed; the window, the line cap and the typed-command exception
  bound it (CMDTPL-03).
- Rollback per phase: each phase is a self-contained change behind existing UI; reverting a phase's commit restores the previous behaviour.

## Plan amendments

- **A14 (2026-11-30, approved by the owner).** Withdraws the GMCP fallback of A1 (1.3a, 1.3b): back to the original E3, a server without GMCP keeps Chat
  sending off (reading, and sending from Play, work). Why: `SA: docs/game/gmcp-parity.md` says DSL sends GMCP to every client with no negotiation, so
  the planned test (the telnet `WILL GMCP`) would likely take DSL for a server without GMCP and bring the main-menu bug back; not observed on a
  live connection. The released Chat tab cannot send at all, so nothing released is lost. If such a server matters later: known DSL addresses need GMCP,
  any other server uses the old rule. Wider impact: none, no code changed.

- **A13 (2026-11-30, approved by the owner).** Conclave, left out on 2026-11-29, is added as a third destination of the Community channel: line shapes and
  command from a Conclave member's screenshot, shortest word `conc`, members are the three Robe clans. Also fixes your own Community lines, which
  were not recognised as yours (no "You"); seen for Conclave, taken to be the same for Shalonesti and Thaxanos. Mobile only: the web's
  classifier and display-text copies follow in the web follow-up (11.4). Not verified: a Conclave character, someone else's line in another
  language, the clan value in a real `login_data`.

- **A12 (2026-11-30, Phase 12 extended, approved by the owner).** Alt+L toggles the Locked/Unlocked lock on the Chat tab (item.md "Consider a
  documented, nonconflicting keyboard shortcut for toggling the lock", scoped separately until now). It uses the native hook and listener of Phase 12 and
  goes through `saveChatSettings` like the button. Left Alt only, without Shift, once per press; the right Alt is AltGr on some layouts.
  Edge row E29. Part of the device check 12.6.

- **A11 (2026-11-29, Phase 11, minor).** The docs sweep (11.2) found the W1 and W3 After diagrams without the `/speak` branch of A7, which
  the composer reads before the lock. Original first lines: W1 `A["Player taps Send"] --> L{"NEW: Locked?"}`, W3
  `A["Draft changes"] --> K{"NEW: Locked?"}`; each now starts with the `/speak` decision. The corrected diagrams are in
  `MOB: docs/features/chat.md` ("Workflows").

- **A10 (2026-11-29, Phase 12, minor).** (1) 12.2 planned a setter telling the native side the Chat tab is in front. Built instead: the
  native side takes Alt+Up/Down only while a JS listener for `onChatShortcut` exists (`OnStartObserving`, the pattern Ctrl+Tab already
  uses), and `followChatKeyShortcuts` holds that listener only while `isChatTabFocused()`; the listener is the flag, so the two can
  never disagree. No setter in `index.ts`. (2) 12.S listed "the device check of the native hook (in 11.3)" inside the exit gate; that
  part moved to its own box 12.6 (deferred to 11.3), so 12.S records what ran: the Kotlin compiled (`gradlew :system-ui:compileReleaseKotlin`).
  Wider impact: none; the next build carries the native change.

- **A9 (2026-11-29, Phase 10, minor).** (1) The reply tracking of 10.1 lives in its own `features/chat/speak-replies.ts`; `speak-command.ts`
  keeps the sending. Why: `script-engine` imports the hide check, and importing `speak-command` would close a cycle script-engine ->
  connection-manager -> script-engine. Wider impact: none outside the chat feature. (2) 10.5 named `LanguageSelector-test.tsx` and
  `ChatComposer-test.tsx`; the selector, `/speak` and the waiting send are tested together in `components/__tests__/ChatComposer-language-test.tsx`
  (the selector is driven through the composer that owns its `open` state; the main composer test's connection mock has no
  `sendProgrammatic`). (3) `LanguageSelector` gained `showControl`: the sheet stays mounted when the control is hidden, so `/speak` alone
  opens it on a channel without the control. (4) The W4 After diagram did not show the A7 `/speak` path; original last line "G->>S: NEW the
  list, stored per character", three lines added after it.

- **A8 (2026-11-29, new Phase 12, approved by the owner).** Hardware-keyboard channel shortcuts on the Chat tab (item.md, "Channel keyboard
  shortcuts"): Alt+Up/Down previous/next channel, Alt+Shift+Up/Down previous/next unread channel. This brings a part of "keyboard shortcuts
  beyond Enter-to-send", out of scope until now, into this item. Added as Phase 12 rather than renumbered, so the device-pass notes that
  point at 11.3 stay true; Phase 11 now also depends on Phase 12. Wider impact: a native change in the system-UI module (the key hook
  that already serves Ctrl+Tab), so the next build carries native code; the native side is checked on the device (11.3), the JavaScript side
  by tests. New edge rows E25-E28.

- **A7 (2026-11-29, Phase 10, approved by the owner; relayed by a side session).** Phase 10 gains a `/speak` client command in the composer
  (item.md, "`/speak` in the composer"). It changes two earlier decisions: Locked is fully literal **except** `/speak`, which works in both
  modes; and `/speak` is the one non-chat `/word` the composer acts on, matched exactly and never through the `/shortcut` prefix rules
  (`/s`, `/sp`, `/spe` keep their meaning), with no bare-word form. `/speak <language>` behaves exactly like picking that language in the
  selector (10.1-10.4); `/speak` alone opens the selector; the name completes against the known list, case-insensitively and with
  multi-word names, previewed on the hint line; an unknown name is still sent and the refusal is shown on the hint line (R-b). New step
  10.8; new edge rows E21-E24.

- **A3 (2026-11-29, Phase 8, approved by the owner).** Original 8.2: a neutral label after the speaker in every row. Changed after mockups:
  a Chat setting "Spoken language" with two choices, **In the message** (default: the game's own `(Elvish)` tag where the game puts it,
  drawn in neutral grey; what 20-year players already see in the terminal) and **Beside the time** (a subtle filled tag in the time column,
  stacked above the time, wrapped by word so "New Thalosian" takes two lines and the column grows only to "Verminasian"; the tag is then
  left out of the drawn line). With timestamps off, "Beside the time" falls back to inline, and the setting says so. The tag is static text:
  no chevron, no outline, a flat neutral fill, 4.5:1, announced as "in <language>", never styled like the composer's "<language> ▾"
  selector. The Chat settings sheet gains a live preview of sample rows (placeholder names) drawn with the real row component, updating
  with this setting and Show timestamps. Wider impact: a new `chat:settings` field (stored only when not the default), the settings sheet,
  the row component, docs and Help. A messenger-style row layout (speaker header, message below, tag beside the time) is a separate
  proposal, not this item.
- **A4 (2026-11-29, Phase 8, approved by the owner; supersedes part of A3).** A3's second choice "Beside the time" and its fallback to inline
  when timestamps are off are replaced: the choice is **As a tag**, independent of Show timestamps. Timestamps on: the tag sits above the
  time in the time column. Timestamps off: the tag sits alone at the right of the rows that carry a language; rows without one keep their
  full width, because the wrap width narrows only on tagged rows, by the tag column's fixed width. No note and no fallback: each setting does
  what it says. The tag look, the default (In the message) and the live preview are unchanged from A3.
  Added the same day (owner, from a mockup): in the wide layouts (phone landscape, tablet, DeX: `useChatLayout` not `strip`) the tag sits
  beside the time on one line with the name unwrapped, so a one-line message stays one row tall where height is scarce; portrait keeps the
  tag stacked above the time and wrapped by word, where width is scarce.
- **A5 (2026-11-29, Phase 8, minor).** The message row (badge, formatTime, calcChatCols, ChatRow and its styles) moved unchanged from
  `app/(tabs)/chat.tsx` to the new `components/chat/ChatRow.tsx`, so the Chat settings sheet can preview real rows (A3) without importing the
  screen that imports it. The row now takes `textWidth` instead of `cols` and computes its own column count, because a row with a tag
  wraps against the shared width minus the tag's fixed extra (`tagExtraWidth`) and reports its width plus it: every width beside the text
  is fixed (the time column got a fixed width too), so rows never disagree on the shared width (the badge's re-measure loop). Not in the
  Edit map: `components/chat/ChatRow.tsx` (new), `components/chat/ChatSettingsSheet.tsx` (the choice and the preview).
- **A6 (2026-11-29, Phase 9, minor).** The one-way hash for the per-character key (9.2) is a new dependency-free `utils/sha256.ts` (the
  app had no hashing library; adding one would need the owner's approval), tested against the standard vectors. The store also starts in
  `features/connection/connection-manager.ts` `init` (like A1) and reads every line from `features/scripts/script-engine.ts`
  `processIncomingLine` (`noteSpeakingLanguageLine`, with the chat subtype when the line is chat).

- **A2 (2026-11-29, Phases 7, 9, 10, approved by the owner).** Phase 7's facts are in item.md (Game facts): the language channels, other
  players' tagged lines, the tag order, the refused and the purchase lines. Phases 9 and 10 gain three rules for the known-languages list:
  R-a learn from what the game reports as yours (GMCP `char_data.language`, "You are now speaking <L>.", your own tagged speech); R-b a
  "You don't know that language." reply to an app-sent `speak <L>` removes <L> and ends the pending change; R-c the purchase line adds <L>
  only when the name after "Ok" equals the logged-in character's name, compared in memory only (never stored or logged), and is ignored when
  no name is known. Wider impact: a confirmed change is the success line or the GMCP update, whichever comes first (whether GMCP follows is
  still to confirm, so the design does not depend on it). New edge rows: E19 another player's purchase line never changes your list; E20 a
  wrong add removed on the refused reply. The selector shows itself only for the language channels listed in item.md.

- **A1 (2026-11-29, Phase 3, minor).** Original: the membership requirement per target goes in `features/chat/chat-channels.ts` `ROWS`
  (3.2). Changed: the rules live in the new `features/chat/chat-membership.ts` beside the store, keyed by target id, and
  `targetAvailability` reads them there; the channel registry stays about labels, colours and commands. Also: the store starts listening in
  `features/connection/connection-manager.ts` `init` (beside `trackCharacterLogin`, line 98), so a `login_data` that arrives before Chat is
  opened is not missed. That file was not in the Edit map; the change is the same one-line call. Wider impact: none (nothing reads the store
  until Phase 4).

- **A1 (2026-11-29, before Phase 1, approved by the owner).** Original: E3 accepted that a server without GMCP keeps Chat disabled. Changed:
  the in-game requirement applies only when the server agrees to GMCP at the telnet level; otherwise Chat falls back to the old rule
  (connected means sendable), accepting the main-menu risk only where the server gives no signal. The telnet agreement is the test because it
  comes at connect, whether or not any GMCP message is sent before login (unverified; the owner's earlier note was withdrawn). Wider impact: `features/connection/telnet-socket.ts` joins the Edit map (Phase 1);
  steps 1.3a (verify the game sends WILL GMCP before the menu) and 1.3b added; tests in 1.4 also cover WILL, WONT and no answer.

## Progress log
- 2026-11-29: correction to scope.md: `trackCharacterLogin` already runs from the connection manager's `init` (`features/connection/connection-manager.ts:98`), not only once the autopilot is set up.
- 2026-11-29: plan written against mobile d332842; owner decisions recorded above; classifiers CONNLIFE-04, COMPOSE-06, CMDTPL-03 approved and added.
- 2026-11-29: implementation started: item moved to active/. Work continues uncommitted on the mobile branch feature/responsive-channel-chat (d332842).
- 2026-11-29: Phase 1 done: in-game flag in session-gate.ts, quit line detected in script-engine.ts (chat-session.ts). No deviation from the plan.
- 2026-11-29: Phase 2 done: the composer needs a character in the game (the main-menu bug fixed in code). 2.3 deferred to 11.3, so the Phase 2 heading box stays open until then.
- 2026-11-29: Phase 3 done: membership store and rules (chat-membership.ts), tracked from the manager init (A1). Game facts added: the refused speak reply.
- 2026-11-29: Phase 4 done: unusable channels disabled with the reason in the picker; the composer refuses to send or switch to them. 4.4 deferred to 11.3 (heading box open until then).
- 2026-11-29: Phase 5 done: Unlocked (default) reads bare exact words and /words, an unknown /word blocks Send; Locked parses nothing; composerLocked stored only when true; ct dropped, gos added. Help updated for the visible change.
- 2026-11-29: Phase 6 done: the lock toggle beside the chip, hints show the words players type, dimmed with a note while Locked. Part A complete in code; 2.3, 4.4 and 6.5 wait for the device pass (11.3). Phase 7 waits on game facts from the owner.

- 2026-11-29: Phase 7 facts recorded (relayed from the owner by a side session, checked against the web note and the mobile classifier); 7.1-7.5 ticked; A2 adds the list rules R-a, R-b, R-c to Phases 9 and 10. 7.S waits for the owner's sign-off of the facts.
- 2026-11-29: Phase 7 signed off by the owner; also confirmed: a GMCP char_data with the new language follows a successful speak.
- 2026-11-29: A3: the spoken-language display becomes a Chat setting (In the message, default; Beside the time, a subtle filled tag above the time) with a live preview in the settings sheet. A messenger-style row theme suggested by the owner goes to its own proposal.
- 2026-11-29: A4: the spoken-language choice is "As a tag", independent of timestamps (owner).
- 2026-11-29: A4 extended: tag and time side by side in the wide layouts, stacked in portrait. Phase 8 build started.
- 2026-11-29: Phase 8 done: language tags read from their recognised position, shown In the message (default, neutral grey) or As a tag (above the time in portrait, beside it in wide layouts); the Chat settings sheet has the choice and a live preview of real rows. 8.4 deferred to 11.3.
- 2026-11-29: Phase 9 done: the speaking-language store (current, pending, known per character under a hashed key) with rules R-a, R-b, R-c; two bugs caught by its tests before shipping. A6 records the hash.
- 2026-11-29: A7 adds the `/speak` command to Phase 10 (owner-approved, relayed): works in Locked too, exact only, no bare form.
- 2026-11-29: A8 adds Phase 12, channel keyboard shortcuts (Alt+Up/Down, Alt+Shift+Up/Down for unread), with a native change; Phase 11 now also depends on it.

- 2026-11-29: Phase 10 built: the language selector beside the lock, `/speak` (A7) in both modes, sends waiting for a pending change, the
  app's `speak` replies hidden; A9 records the speak-replies split, the test file, `showControl` and the W4 diagram. 10.6 (device) waits for 11.3.

- 2026-11-29: Phase 12 built: Alt+Up/Down and Alt+Shift+Up/Down on the Chat tab (native hook, listener only while the tab is in front,
  `chat-key-shortcuts.ts`), Help and docs. A10: no setter (the listener is the flag), the device check is box 12.6 for 11.3.

- 2026-11-29: Phase 11 started: 11.1 (the full checks of the Phase 12 gate, after the last code change), 11.2 (W1-W4 in the chat doc, A11 adds
  `/speak` to W1 and W3, backticked file names checked). Chaos release build made for 11.3; waiting for the phone to be connected.

- 2026-11-29: Device pass F1 (signoff-findings.md): the time wrapped its last digit at 115% font size; ChatRow side widths now scale with the font scale (sideWidths). Classifier INSET-03 proposed and approved.

- 2026-11-29: Device pass F2-F9 fixed (signoff-findings.md): language button on All, trailing, with an icon; settings scroll cue; preview in channel colours; membership reasons reworded; no Switch to the channel already chosen.

- 2026-11-29: Device pass F10 (placeholder wording, font-scaled fit) fixed; second Chaos build (F1-F10) installed. Open: the Unlocked Tell report.

- 2026-11-29: Device pass F11 (Chat settings layout loop, from the Phase 8 scroll height and the F5 cue) changed; waits for a check on the phone.

- 2026-11-29: Device pass F12 (help text moves the box): floating strip and placeholder reasons, owner's choice after a mockup; waits for a check on the phone.

- 2026-11-29: F11 (Chat settings jumping) confirmed fixed by the owner on the phone.

- 2026-11-29: Device pass F13 (partial bare channel words, 3+ letters and a space) and F14 (one Send width) built; wait for a check on the phone.

- 2026-11-29: Device pass F15 (SwiftKey send of a partial word said it) changed; waits for a check on the phone.

- 2026-11-29: F15 confirmed by the owner. F16 (steady preview of partial channel words) changed; waits for a check on the phone.

- 2026-11-29: F12 and F14 confirmed by the owner. F13 second round: `kingdom` and `okingdom` added, every channel word walked by a test.

- 2026-11-29: the Unlocked Tell report closed, not reproducible by the owner; no change made.

- 2026-11-30: Alt+L for the lock added to Phase 12 (A12).

- 2026-11-30: Conclave built (A13); no Conclave character to test it on, waits for a member's check.

- 2026-11-30: F13 and F16 confirmed by the owner on the phone.

- 2026-11-30: F1-F10 confirmed by the owner on the phone; F1-F16 are now all confirmed.

- 2026-11-30: the owner confirmed the remaining device checks (given as "F1-F6", read as the six items listed then: F17, the Chat keys and Alt+L, the
  main menu, `/speak`, the language tags and button, the lock) and signed off. 11.4: proposal `2026-11-30_web-session-gate-quit-to-menu`.
- 2026-11-30: open: 1.3a and 1.3b (A1, the fallback for a server without GMCP) were never built; the Phase 1 heading was ticked by mistake and is open
  again. The item stays in active/ until the owner decides. Conclave has not been tried by a member.

- 2026-11-30: 1.3a and 1.3b withdrawn by the owner (A14). Signed off by the user on 2026-11-30. Item moved to completed. Left outside it: a Conclave
  member's check, the web follow-up proposal, a test run without the local Chaos changes.

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (both repositories)
- [x] The After diagrams are in the developer doc (`MOB: docs/features/chat.md`) and match the built behaviour
- [x] Owner sign-off recorded: Signed off by the user on 2026-11-30
