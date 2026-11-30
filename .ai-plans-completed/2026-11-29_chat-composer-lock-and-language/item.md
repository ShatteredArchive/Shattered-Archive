---
type: proposal
title: Chat composer destination lock and spoken-language support
slug: 2026-11-29_chat-composer-lock-and-language
created: 2026-11-29
state: completed
data-classification: personal
---

# Chat composer destination lock and spoken-language support

The next phase of the mobile Chat tab. One item by the owner's decision (2026-11-29), plus a bug folded in (sending at the main menu): Part A, a destination lock with keyboard channel
commands (from the owner's follow-up proposal after the maintainer's feedback); Part B, the spoken-language support deferred from the
completed chat redesign (`.ai-plans-completed/2026-11-28_responsive-channel-chat-redesign/item.md`, carried over verbatim). Both change the
same composer row and send checks.

## Problem or opportunity

The responsive channel-based chat redesign provides a dedicated message composer with an outgoing channel selector and literal message entry; the GMCP-driven speaking-language controls it proposed are not built yet. That redesign is complete and signed off (2026-11-29); its language support was deferred ("core first, language later") and is Part B of this item. This follow-up addresses feedback from the maintainer about how players select destinations while typing, particularly on mobile devices with software keyboards.

DSL players are accustomed to abbreviated channel commands such as `cg` and `gos`. Requiring a leading slash for every keyboard-driven destination change adds keystrokes on many software keyboards. Conversely, automatically interpreting ordinary leading words as commands makes legitimate messages ambiguous. A player might type `ooc blah` in a tell, or `tell <name> that he's cool` in clan gossip, without intending to change destinations. An invalid slash-prefixed command must not cause potentially private or IC information to be sent to a different channel. Bare-word typos cannot reliably be distinguished from intentional prose; this is an inherent trade-off of supporting native-style abbreviations.

The proposed solution is an explicit, discoverable destination lock that distinguishes literal-only message entry from message entry with optional channel-command recognition, available with either software or hardware keyboards.

## Proposed work

### Bug: the Chat composer sends at the game's main menu (folded in by the owner, 2026-11-29)

Captured first as its own bug item (`2026-11-29_mobile-chat-sends-at-main-menu`) and folded into this phase at the owner's request. It shares
the in-game state (GMCP `login_data`) with the clan and kingdom membership in Part A.

#### What happens / what should happen

**Happens:** connected to the game but still at its main menu (no character logged in), the Chat tab's composer lets a message be sent. The
owner sent a tell: Send was enabled, the draft cleared as if the message had gone out, and nothing arrived.

**Should happen:** Send, and any other send from the Chat composer, works only while a character is in the game. Otherwise Send is
disabled and the line under the box says why, for example "Log in to a character to chat." The draft is kept. The Play input stays
usable, because it is how the player logs in.

#### Steps to reproduce

1. Connect to the game and stay at the main menu: do not log in to a character.
2. Open the Chat tab.
3. Choose Tell on the chip and pick a recipient (or any other channel).
4. Type a message and tap Send.
5. Send is enabled; the draft clears as if sent; the message never arrives.

#### Where

- App: the mobile client (`dsl-client`), Chat tab composer.
- Build: the Chaos edition built from `feature/responsive-channel-chat` (ShatteredArchive-Mobile-Apps @ d332842), on the owner's Android
  phone with an on-screen keyboard, 2026-11-29.

#### Evidence

- A screen recording by the owner of the send at the main menu. Not attached: it shows a character name (the tell's recipient). What it
  shows is described in the steps above.

#### Impact

- In the owner's words: "Obviously nothing showed up, but I can see a user being confused." The message looks sent and is lost.
- Possibly worse than lost: at the main menu the game reads a line as menu input, not as chat, so a chat line lands in whatever the menu
  is asking for (a menu choice, a character name, possibly a password prompt). Not verified against the game.
- Workaround: log in to a character before using the Chat tab.

#### Suspected area (unverified)

- The composer enables Send on the connection status only: `dsl-client/components/chat/ChatComposer.tsx:84` (`isConnected`), `:144`
  (`canSend`); the send path refuses only when not connected: `dsl-client/features/connection/connection-manager.ts:387-391`
  (`sendChatLine`).
- A possible in-game signal: GMCP `login_data`, dispatched as `game:character-login`
  (`dsl-client/features/scripts/script-engine.ts:247`) and remembered by `dsl-client/features/autoleveling/character-login.ts`, which only
  starts listening once the autopilot is set up and clears on session end.
- Answered by the owner (2026-11-29): returning to the main menu without disconnecting is done with `quit menu` or `quit master <password>`, and
  the game then prints "Alas, all good things must come to an end." followed by "[Push Enter to Continue]". That line is the signal to clear
  the in-game state (no GMCP message for it is known). Matching game text should be anchored to the whole line and tested with real output;
  the command's password is never logged or stored.
- Related: the completed chat redesign (`.ai-plans-completed/2026-11-28_responsive-channel-chat-redesign/`, COMPOSE-03: Send disabled with a
  reason) and the proposal `2026-11-29_chat-composer-lock-and-language`, which will use the same in-game state for clan and kingdom
  membership.

### Part A: destination lock and keyboard channel commands

#### Two explicit composer modes

**Locked (literal message mode):** The outgoing destination is chosen with the channel selector. The entire entered message is treated literally, including command names, abbreviations and leading slashes. The client supplies the canonical channel command and any separately selected recipient. Do not strip prefixes, interpret commands, or redirect text. This is the recommended default for new users. (Superseded: Unlocked is the default, see Constraints.)

**Unlocked (optional channel-command mode):** Recognize supported bare commands and aliases (e.g. `cg`, `gos`) as well as their slash-prefixed equivalents (e.g. `/cg`, `/gos`) at the beginning of the message. A recognized command overrides the selected destination for that draft. If the first word is not a recognized command and has no leading slash, treat the entire input as literal text addressed to the selected destination. An unrecognized slash-prefixed command must block submission, with inline feedback. Require a valid effective destination and message in either case. The composer is not a general-purpose MUD command prompt.

Both modes should be available regardless of keyboard type. Do not automatically switch modes based on attachment of a hardware keyboard, screen orientation or window size. Consider remembering the explicitly chosen mode across sessions; persistence scope remains a scoping decision.

#### Command recognition and preview

> Owner decision (2026-11-29) that changes the bullets below: slash commands keep the signed-off matching, an exact shortcut or else a unique prefix, previewed on the chip while typing, before the space (F13, F17). Exact-only matching after a separator applies to bare words. An unknown slash word still blocks Send. See Constraints.


- Examine only the first complete whitespace-delimited token, after the user has entered a separator (including pasted text). Do not interpret partial words while the player is still typing. Define handling of leading whitespace, case, paste and IME composition during scoping.
- Match exact supported channel names/aliases against a verified chat-specific allowlist, case-insensitively. Strip an optional single leading slash from the command token only in unlocked mode. Do not guess at arbitrary abbreviated MUD commands or forward arbitrary input as a raw game command.
- Recognize `cg` as clan gossip and `gos` as gossip per the discussion. Do not recognize `ct` as a channel command. Confirm actual canonical sending commands and all other aliases against the client/server. Use existing channel metadata where practical.
- Show the resolved destination in the composer as soon as a complete valid command token has been recognized. Use its channel name and ANSI-derived color; make the target visible while typing. Do not navigate away from the reading tab or send a command merely because a token was recognized.
- Preserve the original draft as entered while deriving the parsed destination and body. Consume the command token and its separating whitespace only when constructing the outgoing chat command. Preserve the remaining message content; do not remove repeated prefixes or change the wording.
- Reevaluate the preview when the leading token is edited or deleted. Distinguish the selected base destination from the draft-specific override. If a recognized prefix is removed or becomes an unrecognized bare word, restore the base destination and treat the entire draft literally. If it becomes an unrecognized slash command, clear the effective destination and block sending; never retain a stale override. An unfinished slash token must not be sent as ordinary text.
- Require a valid effective destination, nonblank body and all channel-specific information (e.g. a Tell recipient) before sending. Use inline validation or a disabled send control with a meaningful explanation for invalid slash commands, missing recipients or missing bodies. Do not reject ordinary prose simply because its first word is not in the allowlist. No modal confirmation for ordinary valid messages is proposed.
- Never execute non-chat commands, including `recall`, via the chat composer. Slash syntax is a client-side channel-selection convenience, not an escape hatch into the terminal.
- Validate the current character's ability to use the resolved channel. Do not substitute another channel if it is unavailable or the server rejects the send. Preserve the draft and expose actionable errors.

#### Example behavior

Assume the selected base destination is OOC in both modes, unless otherwise indicated. Examples use the commands and ambiguous phrases discussed with the maintainer, supplemented by illustrative test cases for invalid commands and missing message bodies. They are not an exhaustive DSL command registry.

| Input | Locked (literal) | Unlocked (command) |
| --- | --- | --- |
| `Hello everyone` | OOC: `Hello everyone` | OOC: `Hello everyone` |
| `cg Hello everyone` | OOC: `cg Hello everyone` | Clan Gossip: `Hello everyone` |
| `/cg Hello everyone` | OOC: `/cg Hello everyone` | Clan Gossip: `Hello everyone` |
| `gos Greetings` | OOC: `gos Greetings` | Gossip: `Greetings` |
| `ooc blah` (Tell locked to an existing recipient) | Tell to existing recipient: `ooc blah` | OOC: `blah` |
| `tell <name> that he's cool` (Clan Gossip locked) | Clan Gossip: `tell <name> that he's cool` | Tell to <name>: `that he's cool` (subject to verified recipient syntax) |
| `/cx Private information` | OOC: literal text | Invalid command; cannot send |
| `cx Private information` | OOC: `cx Private information` | OOC: `cx Private information` (unrecognized bare word; literal text) |
| `/recall` | OOC: literal text | Invalid chat command; cannot send |
| `cg ` | OOC: literal text if otherwise valid | Clan Gossip recognized; no message body; cannot send |

The difference in the `ooc blah` and `tell <name>...` examples is deliberate: unlocked mode recognizes known first-token aliases even when they could be intended as prose. A player who wants the entire sentence sent verbatim should lock the destination before sending. A valid but unintended channel alias remains a risk in command mode. Conversely, a mistyped bare alias such as `cx` may be intentional prose, so it cannot be rejected merely for being unrecognized. It will be sent literally to the selected destination. The persistent preview and explicit mode indication mitigate, but cannot eliminate, these risks. Players who want explicit command validation can use slash syntax; players who want guaranteed literal entry can lock the destination.

#### Lock placement and visual treatment

Place the lock immediately adjacent to the outgoing channel selector, visually grouped with it in the same ANSI-tinted container, but provide two distinct interactive targets. The lock affects destination parsing, not the language, send button or editability of the message field.

- Display a closed padlock with a visible `Locked` label or an open padlock with an `Unlocked` label. The entire icon-and-label area should be tappable, not only the icon. Reserve sufficient width so the control does not shift substantially when its label changes.
- Retain the neutral speaking-language selector as a separate control on the same row where space permits. Do not group it with the lock or imply that locking a channel locks the character's language.
- Give the lock a recognizable selected state in addition to its icon and wording. Do not rely on color alone.
- Keep a persistent accessible name such as `Lock outgoing channel` and expose the current toggle state to assistive technology. Provide action-oriented descriptions: `Unlock channel: enable command recognition` and `Lock channel: send literal messages`. Tooltips on desktop supplement, rather than replace, visible labels and accessible descriptions.
- Target at least 44 x 44 pt on iOS/iPadOS and 48 x 48 dp on Android for each independent touch control; prefer 48 logical units where practical on shared layouts. The icon itself may remain approximately 20-24 logical units. A 14-unit label, 4-6 units of icon/text spacing, and roughly 8 units between independent controls are starting points for visual testing, not fixed requirements. Respect text scaling, focus indicators, contrast and the existing theme.
- Keep the control in a consistent position across channel changes, including when the speaking-language selector disappears for OOC.

Illustrative portrait/wide composer arrangements (not pixel specifications):

```text
Locked, IC destination:
+------------------------------------------------------+
| [ Gossip v | (lock) Locked ]     [ Elvish v ]        |
| Message Gossip (no command needed)             [>]  |
+------------------------------------------------------+

Locked, OOC destination:
+------------------------------------------------------+
| [ OOC v | (lock) Locked ]                            |
| Message OOC (no command needed)                [>]   |
+------------------------------------------------------+

Unlocked, no command entered (OOC selected):
+------------------------------------------------------+
| [ OOC v | (open lock) Unlocked ]                     |
| Message OOC or enter channel command           [>]  |
| e.g. cg Hello or /gos Hello                         |
+------------------------------------------------------+

Unlocked, valid command recognized:
+------------------------------------------------------+
| [ Clan Gossip v | (open lock) Unlocked ] [ Common v ]   |
| cg Hello everyone                            [>]  |
| Sending to Clan Gossip                                 |
+------------------------------------------------------+
```

In unlocked mode the channel chip displays the effective destination: the selected base channel for ordinary text, or the parsed override for a recognized command. An invalid slash command instead displays an unresolved destination and an inline explanation (e.g. `Unknown chat command: /cx`), with Send disabled. Do not display a stale or misleading target.

#### Discoverability and keyboard interaction

- In locked mode, use the existing destination-aware placeholder: `Message OOC (no command needed)` or equivalent. On constrained widths, `Message (no command needed)` is acceptable because the channel chip remains visible.
- In unlocked mode, use `Message OOC or enter channel command` (substituting the selected destination) or equivalent. Consider a brief first-use explanation with examples of both forms: `cg Hello` and `/cg Hello`. Make help available again without requiring repeated prompts on every message.
- A software-keyboard user can type a bare channel abbreviation without reaching the symbols keyboard. A hardware-keyboard user can type either form. Neither path should require switching to the regular game terminal.
- Consider a documented, nonconflicting keyboard shortcut for toggling the lock and normal keyboard focus/navigation for both selectors. Exact shortcut and Enter/Shift+Enter behavior should follow existing client conventions and be scoped separately.
- Keep all controls accessible on phones, tablets and DeX. In landscape or narrow windows, wrap controls or shorten secondary hints before sacrificing touch targets. Preserve the visible lock label where feasible; if an icon-only fallback is unavoidable, retain a clear accessible label, state and discoverable explanation. Test software keyboard resizing and accessible text sizes.

#### Shortcut hints (owner, 2026-11-29)

Today every hint shows the channel badge with a slash (`/cgsp`, `/gosp`, `/whsp`): the destination picker rows, the channel list rows, the
chip's screen-reader hint and the "could be ..." line (`shortcutOf`, `chat-channels.ts:187`). With the lock this would mislead software-keyboard
players: the slash looks required in Unlocked mode, the badge is not the word players type, and in Locked mode no shortcut works at all.

- Unlocked: hints show the bare word players type (`cg`, `gos`, `ooc`, `tell`), from a chosen display shortcut per channel rather than the
  badge. The Help text says the `/` form works too.
- Locked: the same hints stay, dimmed (not hidden, so the shortcuts stay discoverable and rows do not shift when the lock changes), with one
  line at the top of the picker and the channel list: "Shortcuts work when unlocked." Dimmed hints stay legible on the dark sheet.
- Screen readers: a row's hint follows the mode ("shortcut cg" / "shortcut cg, works when unlocked"), so the state is not carried by dimming
  alone. The "could be ..." line lists bare words by the same rule.

#### Channels the character can use (owner, 2026-11-29)

GMCP `login_data` tells whether the character is in a clan or kingdom and which one (`is_clan`, `clan`, `is_kingdom`, `kingdom`; the web
client's schema `SA: apps/game-client/src/features/simulacrumAdmin/dslGmcpSchema.ts:73-82`). Use it to know which of Clan, OOC Clan, Kingdom and
OOC Kingdom the character can send to, so the composer and the channel lists do not offer a send that the game will refuse. This brings the
"automated affiliation retrieval" named as related future work below into this item.

- Shalonesti and Thaxanos (Community) are not in `login_data` as the schema lists it: whether they follow the kingdom or another message is
  unknown and must be checked with the game before it is relied on.
- Real `login_data` samples (owner, 2026-11-29; character names replaced):
  `{"name": "<character-a>", "is_clan": true, "clan": "shalonesti", "is_kingdom": false, "level": <n>, "time": "<game-time>"}`
  `{"name": "<character-b>", "is_clan": false, "is_kingdom": true, "kingdom": "Shalonesti", "level": <n>, "time": "<game-time>"}`
  Each is followed at once by `affect_data`. So the name absent from the schema does appear, as a value: lowercase as a clan, capitalised as a
  kingdom. Values are compared case-insensitively, and a missing `clan`/`kingdom` with `is_clan`/`is_kingdom` false means none.
  Which membership grants the Community targets (owner, 2026-11-29), compared case-insensitively:
  | Target | Granted by kingdom | Granted by clan |
  |---|---|---|
  | Shalonesti | `kingdom` = Shalonesti | `clan` = shalonesti |
  | Thaxanos | `kingdom` = Thaxanos | `clan` = Wargar |
  Either column is enough. A character with neither sees no Community target as sendable.
  No other channel needs membership (owner, 2026-11-29): Clan Gossip, Gossip and the rest are open to every character.
- There is no GMCP event for quitting to the main menu (owner, 2026-11-29); see the Bug section for the text signal.
- How a channel the character cannot use is shown (hidden from the picker, or listed and disabled with a reason), and what happens to its
  history and tab, is for scoping and the plan. Reading stays possible: a line on that channel is still shown.
- A character with no membership data yet (before `login_data`) is treated as unknown, not as "no clan".

#### Destination, draft and navigation interactions

- A deliberate channel selection from the dropdown should select that destination and enter locked mode (recommended), making the change visible. This allows a player to return to ordinary messaging with one action.
- The lock controls parsing, not the ability to browse channels. Reading and sending remain independent. Selecting a reading tab may continue the original empty-draft auto-selection behavior in locked mode; it must not silently redirect an existing draft. In unlocked mode a recognized command overrides the selected base destination; otherwise ordinary text uses that base destination. Browsing tabs must not silently change the effective destination of a nonempty draft.
- All Channels is a reading filter, never a valid sending destination. New traffic must not change the lock, the draft or its destination.
- Toggling the lock with a nonempty draft must not silently remove text, insert a prefix, send the message or hide the change in interpretation. Preserve the raw draft, recompute and display the new interpretation, and consider explicit resolution when switching modes would materially redirect or change an existing draft. Agree the exact mid-draft transition and any warning behavior during scoping.
- After a successful send in command mode, clear the draft and its parsed override; keep the mode and selected base destination. The next message can be ordinary text or specify a new override. An explicit dropdown selection can change the base destination. Confirm this draft-specific override behavior during scoping. Locked mode retains its selected destination per the original composer behavior.
- Do not clear a draft on local validation errors, rejection or disconnection. Follow the original proposal's delivery and echo handling requirements.

#### Interaction with language support and special channels

This follow-up does not replace the original language-selection work. The current language remains GMCP-confirmed global character state. Show the neutral language selector only when the actual outgoing destination is language-sensitive, whether that destination was manually selected or parsed from a command. When an invalid slash command leaves no effective destination, do not imply that a specific language applies. For ordinary text in unlocked mode, use the selected base channel to determine language applicability. Do not change language merely because the destination or lock changes.

Retain on-demand language discovery, Common availability, per-character caching, pending/error handling and contextual gagging of GUI-originated language commands from the original proposal. Prevent language-sensitive submission while a speaking-language change is unresolved. Preserve the draft during language changes.

Support existing Tell and directed-Say functionality and other supported channel types without regressing their recipient/target selection. In locked mode, recipient selection is separate from literal text. In unlocked mode, parse the required recipient only under verified channel-specific syntax; the preview should identify both channel and recipient. Verify availability of Shout, Yell, Radio, clan/kingdom/community and other character-specific channels. Automated affiliation retrieval is related future work rather than a requirement of this follow-up.

### Part B: spoken-language support (carried over from the completed chat redesign)

#### In-character spoken language indicators

DSL can identify the language spoken in an IC communication through a server-supplied marker such as `(Elvish)`. Preserve this information in the redesigned chat interface rather than treating all IC messages as linguistically equivalent.

- Present the reported language as compact, noninteractive message metadata adjacent to the speaker's name, preferably before the message body. A neutral secondary text label or subtle tag is preferred; a parenthetical inline label is a suitable compact alternative for landscape phones and dense views.
- Keep channel identity and spoken language visually distinct. Continue using ANSI-derived channel colors for channel identity; use readable neutral language labels rather than assigning a new color palette to languages. Do not use flags, icons or color alone to identify fictional languages.
- Preserve a language indicator for each message where the server provides one, including in the All Channels view. Do not assume that a character continues speaking the same language across successive messages. DSL does not send a language identifier for Common (as confirmed by the proposer). Leave Common messages unlabelled; do not synthesize a Common tag. More generally, omit the indicator whenever no explicit language marker is present.
- Parse language metadata only from recognized positions in the server's communication format. Do not interpret arbitrary parenthetical text inside a player's message as a language marker. Preserve the original output or a faithful fallback when parsing fails, and retain the message text, ANSI formatting and any server-provided unintelligible or partially understood speech exactly as received. Do not translate, reconstruct or reveal speech the character cannot understand.
- Ensure that the language label is legible (target at least 4.5:1 contrast for normal text), available to screen readers as part of the message's reading order, and does not resemble an actionable selector. Support wrapping and accessible text scaling on narrow screens. Preserve the language information when copying a complete message or exporting a transcript, where those capabilities are supported.

Illustrative presentation (channel names and timestamps may also appear where appropriate):

```text
<character-a>   [Elvish]             10:41
Have you spoken with the Speaker?

<character-b>   [Elvish]             10:42
Not since yesterday.

<character-c>                        10:43
Good morning to you both.
```

The brackets represent a static visual label, not an interactive chip. The last example illustrates ordinary unmarked speech, such as Common. The examples are illustrative, not verified server transcripts. Character names are placeholders.

#### Outgoing spoken-language selector (GMCP)

DSL reports the player's current speaking language through GMCP, as confirmed by the proposer. Surface this server-reported state in the composer for outgoing channels to which the speaking language actually applies.

- Display a persistent, neutral language dropdown near the ANSI-colored outgoing channel selector, preferably in a compact row above the message field. Label it with the GMCP-confirmed language (e.g. `Elvish` or `Common`) and a downward chevron. Keep it visible while typing; do not put the only language indication in placeholder text. Give it an accessible name such as `Character speaking language`. Adapt the arrangement to short or wide layouts without reducing usable input width excessively.
- Show `Common` when GMCP explicitly reports Common. Unlike incoming messages, this is prospective status that helps prevent an unintended language choice. Do not add Common tags to incoming messages.
- Base visibility on the outgoing destination, not the selected reading tab. Hide the status for OOC and any other channels that do not use the character's speaking language. Verify the exact channel applicability rather than assuming every IC channel uses it.
- Update the selector when GMCP reports a language change, including while a draft is open. Do not change the draft text or outgoing destination. Make a language change during composition apparent without stealing focus; consider a restrained accessibility announcement. The language used by the server at send time is authoritative.
- If current language is unavailable or stale after login, reconnect or character switch, do not retain or fabricate a confirmed value. For applicable channels, consider a neutral `Speaking language unknown` state until fresh data arrives.
- Allow a player to change their speaking language through the dropdown. This changes the character's global speaking language, not a preference local to the current channel. Explain that distinction in the menu. Use server-confirmed state rather than optimistic selection.
- Keep the selector visually distinct from the ANSI-colored outgoing channel dropdown, legible at accessible text sizes, and exposed to screen readers with a meaningful label. No new language color scheme is needed.

Illustrative composer (not final visual specifications):

```text
[Gossip v]                      [Elvish v]
Message Gossip (no command needed)   [Send]

[Gossip v]                      [Common v]
Message Gossip (no command needed)   [Send]

[OOC v]
Message OOC (no command needed)      [Send]
```

#### On-demand language discovery and changes

Common is available to every DSL character, as confirmed by the proposer. GMCP supplies the current speaking language. The client therefore does not need to issue `speak` automatically upon connection or merely to open the dropdown.

- Initially offer Common, the current GMCP-confirmed language, and previously observed or retrieved languages belonging to the same character. Retain observed languages when GMCP reports a switch so the character can switch back without fetching the full list.
- Include a clearly labelled `Show all available languages` action that issues bare `speak` on demand, parses the returned language list and updates the selector. Provide loading, retry and refresh behavior. A cached full list can use `Refresh languages` instead.
- Cache available languages per character (and server where applicable); never share another character's list. Persistence across sessions is desirable but subject to scoping. Cached entries may become stale; provide refresh and handle rejected selections without losing the draft.
- Selecting a different language issues the appropriate `speak <language>` command. Selecting the already-confirmed language sends nothing. Confirm actual command tokens against DSL; display names need not equal command arguments.
- Show a pending state such as `Switching to Common...` while waiting for GMCP confirmation. Prevent submission to language-sensitive channels while the language change is unresolved. Keep the draft and outgoing destination intact; do not automatically send the draft on confirmation.
- On confirmed success, update the selector. On rejection or timeout, provide actionable feedback, retain the last reliable state or mark it unknown if necessary, and allow recovery without silently sending in an unintended language. Handle late GMCP updates and disconnects safely.
- Manual language changes through the ordinary terminal update the same global state. Hide the selector on OOC and other channels unaffected by speaking language, including when the user is reading an IC tab but sending OOC.

#### `/speak` in the composer (owner, 2026-11-29; relayed by a side session)

- `/speak <language>` (`/speak elvish`, `/speak new thalosian`) does exactly what picking that language in the selector does: sends
  `speak <language>` through `sendProgrammatic`, shows "Switching to <L>..." while the change is pending (sends to language channels wait),
  hides the game's reply (CMDTPL-03), clears the draft and keeps the destination.
- `/speak` alone opens the language selector; no game command is sent.
- An unknown language is still sent; "You don't know that language." is shown on the hint line and removes it from the known list (R-b).
- The name is matched case-insensitively, with completion against the known list; the hint line previews it (`/speak new th` -> New
  Thalosian). Multi-word names are supported.
- A chat-scoped client action: the composer is still not a command prompt, and every other non-chat `/word` (`/recall`) keeps blocking Send.
- Decisions: (1) exact `/speak` only, never part of `/shortcut` prefix matching (`/s`, `/sp`, `/spe` keep meaning channels or ambiguous);
  (2) works in both Locked and Unlocked, the single exception to Locked being fully literal ("I don't think anyone would use /speak elvish
  in a literal sense"); (3) no bare-word `speak elvish` in Unlocked, since "speak" starts ordinary sentences.
- Listed in the shortcut hints and Help: "/speak <language> changes your speaking language".

#### Channel keyboard shortcuts (owner, 2026-11-29)

With a hardware keyboard, on the Chat tab only (Discord's own channel keys):
- **Alt+Up / Alt+Down:** the previous or next channel, in the swipe order (All, then the tabs), stopping at the ends.
- **Alt+Shift+Up / Alt+Shift+Down:** the previous or next channel with unread messages.
- Ctrl+Tab keeps switching the app's bottom tabs. Alt+Left / Alt+Right are not used: in a text field they move the cursor to the start or
  end of the line, and the chat field usually has the focus with a hardware keyboard.
- A draft keeps its destination when the view changes, as for a tab tap or a swipe (COMPOSE-01).

#### Terminal output for GUI-initiated language commands

Routine commands generated by the graphical language selector should not clutter normal game output. Gag only the command echo and positively identified routine response associated with a GUI-initiated `speak` or language-change request, if the existing parser can reliably isolate them. Parse the response and process GMCP normally before suppressing its visual output.

- Keep manually entered `speak` commands and their responses visible as usual. Do not install an unconditional global gag for language-related output.
- Preserve unrelated chat, combat messages, prompts and errors. If response attribution is uncertain, fail open and display the output rather than risk suppressing gameplay information.
- Surface loading, confirmed changes and failures in the chat interface. Keep game errors visible and retain diagnostic information according to existing logging and privacy conventions.
- Bound any temporary response suppression to the relevant request, with cleanup on completion, timeout, disconnect and character switch. Avoid conflicting simultaneous requests; verify response ordering and boundaries during scoping.

## Who benefits

- Mobile players using software keyboards, who can use native-style abbreviations without extra symbol-keyboard interactions.
- Players using hardware keyboards, including tablet and DeX users, who can select destinations without leaving the composer.
- New players and roleplayers, who can lock their selected channel and type ordinary prose without learning or accidentally invoking command syntax.
- Contributors, who gain an explicit design contract for parser behavior and can coordinate this work with the in-progress chat redesign.
- Players who speak in-character languages, who see the spoken language on each message and can see and change their speaking language from the composer (Part B).

## Constraints and known unknowns

Decisions recorded at capture (owner, 2026-11-29), against the behaviour built and signed off in the chat redesign:
- One combined work item for the lock and language support.
- Unlocked mode keeps today's slash matching: an exact shortcut wins, else a unique prefix (`/gos`, `/wh`), and the chip previews the
  channel while typing, before the space (signed-off findings F13, F17). Bare words (no slash) match exact shortcuts only, so prose such as
  "go home now" is never taken as a command.
- An unknown slash word (`/cx`) blocks Send in Unlocked mode with an inline explanation; today it is sent as typed with a hint. In Locked mode
  it is sent literally.
- `ct` is dropped as a Clan Gossip shortcut; `cg` stays (today both exist, `chat-channels.ts` `GAME_ALIASES`).
- Unlocked is the default for new players, and the chosen mode is remembered on the device. This replaces Part A's "recommended default"
  of Locked (owner, 2026-11-29).
- Locked mode stays fully literal, also when a message starts with the current channel's own shortcut (`gos hello` on Gossip sends
  `gos hello`): no hint and no stripping (owner, 2026-11-29).
- One lock mode for every tab, All included; no per-tab default or memory (owner, 2026-11-29).
- Locked stays fully literal with one exception: `/speak` works in Locked too (owner, 2026-11-29; see "`/speak` in the composer").

- The two modes intentionally supersede the original proposal's optional-slash-command discussion while retaining its literal-message guarantees in locked mode. Reconcile this follow-up with the active chat work item and phase 2 language selector; avoid duplicating completed phase 1 work or creating overlapping implementation plans.
- Locked-by-default, slash recognition only when unlocked, literal fallback for unrecognized bare words, rejection of unrecognized slash commands, draft-specific overrides, and manual dropdown selection returning to locked mode are recommended decisions for review, not claims of maintainer approval. the maintainer proposed first-word recognition and a lock; the exact behavioral contract still needs agreement.
- Verify complete channel aliases, canonical commands, recipient grammar, available channels and existing parser/command transport. A valid unintended alias cannot be distinguished perfectly from prose in command mode, nor can a mistyped bare alias be distinguished from intentional prose. Literal fallback to the selected base destination is intentional for unrecognized bare words, never for unrecognized slash commands. No arbitrary command passthrough is proposed.
- Resolve mid-draft lock toggles, destination overrides, mode persistence (global vs per-character), and invalid-input feedback before implementation. Ensure a visible destination preview and prevent avoidable cross-channel sends; acknowledge that bare aliases remain ambiguous and the preview is not a guarantee against user error.
- Check component fit, touch target separation, keyboard focus, screen-reader state announcements, IME composition, paste, physical-keyboard shortcuts, landscape keyboard resizing, and device/window breakpoints during scoping and testing.
- Confirm which parsed channels use the current speaking language and how pending GMCP changes interact with draft submission. Preserve original language and terminal-gagging requirements.
- The sizing and wireframes are design guidance, not a technical implementation plan. The current codebase, project board, overlap checks and phase artifacts have not been independently audited for this follow-up.

From the original chat proposal (language):
- Verify actual DSL language markers, their placement and channel coverage, existing parsing support and the format of speech the listener cannot understand. Verify the GMCP field, update timing, reconnect/character-switch behavior and which outgoing channels respect the speaking language. The outgoing interactive selector and on-demand language discovery are part of the proposed work. Verify the bare `speak` response format, canonical language command arguments, cache invalidation, GMCP confirmation timing, pending/error handling and safe attribution of GUI-initiated responses for terminal gagging.
- The client already reads a `language` field from GMCP `char_data` and shows a language chip in the HUD when it is not Common. Whether
  that field is the speaking-language source this proposal needs, and how the composer selector relates to the existing chip, is open.

## Related

- Parent proposal: `2026-11-28_responsive-channel-chat-redesign/item.md` (responsive layout, channel discovery, ANSI colors, literal message entry, GMCP speaking-language selector, on-demand language retrieval and terminal gagging).
- Maintainer feedback from the November 29 discussion: recognize first-word bare abbreviations to reduce mobile keyboard friction; provide a lock or equivalent to enable literal chatting to the chosen destination; account for landscape usage.
- Existing chat composer, channel metadata, outgoing command transmission, recipient handling and GMCP language selector (specific code references to be established by `/scope-work`).
- [Apple HIG: Toggles](https://developer.apple.com/design/human-interface-guidelines/toggles), [Apple HIG: Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), [Android accessibility: Touch target size](https://support.google.com/accessibility/android/answer/7101858), and [WCAG 2.2](https://www.w3.org/TR/WCAG22/). These inform the control grouping, explicit state and touch sizing; they do not prescribe the specific MUD composer design.
- Repository workflow: `.claude/skills/propose-work/SKILL.md` and `docs/claude/work-item-workflow.md`. Check active work and the board before registering this follow-up.

From the original chat proposal (language):
- Web client chat: `apps/game-client/src/components/ChatPane.tsx`, `apps/game-client/src/hooks/useChatPane.ts`,
  `apps/game-client/src/features/chat/` (`chat-store.ts`, `strict-chat-classifier.ts` with its channel subtypes and the note on which
  channels carry a language, `chat-settings-store.ts`, `chat-unread-store.ts`, `chat-display-text.ts`, `dsl-to-ansi.ts`).
- Speaking language today: `apps/game-client/src/hooks/useCharData.ts` (GMCP `language`, HUD chip hidden for Common),
  `apps/game-client/src/features/simulacrumAdmin/dslGmcpSchema.ts` (the `language` field DSL sends).
- Interface guidance for language metadata and composer status: [Apple HIG: Design principles](https://developer.apple.com/design/human-interface-guidelines/design-principles), [Apple HIG: Text fields](https://developer.apple.com/design/human-interface-guidelines/text-fields), [Apple HIG: Labels](https://developer.apple.com/design/human-interface-guidelines/labels), [Apple HIG: Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), and [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (use of color and minimum contrast).

## Game facts (Phase 7, collected from the owner)

- 2026-11-29, GMCP `char_data` (real sample, no character name in it): the speaking language arrives as `"language": "Elvish"` (capitalised)
  beside the vitals and stats, with `"stance"`, `"is_afk"`, `"is_quiet"`, `"is_flying"`, `"is_riding"`, `"is_fighting"`; `room_data` follows it.
  Still to collect: tagged incoming lines, garbled speech, `speak` output, which channels use the language, the full list of names.
- 2026-11-29, bare `speak` (owner): two lines,
  `You can speak: common elvish dwarvish goblin ogre kender`
  `You are currently speaking Elvish.`
  The list is lowercase and space-separated; the current language is capitalised (as in GMCP). These two lines are what the app hides after
  its own bare `speak` (CMDTPL-03). Open: how a two-word language (New Thalosian) appears in that list, since spaces also separate names.
- 2026-11-29, `pq buy language` (owner): the languages a character can buy with quest points: Minotaur, Gnomish, Yinnish, Leonine,
  Althainian, Arkanian, New Thalosian, Verminasian. With the six above, 14 language names are known so far (the web schema also lists
  Dragon, and notes `elven`, `dwarven`, `giant` as the engine's own words).
- 2026-11-29, decided (owner): no immortal or Conclave channels in this item (no character to test them). Conclave superseded 2026-11-30 (A13). Their lines stay in All with the
  CHAT badge while Strict Chat Format is off.
- 2026-11-30, Conclave (owner, given after a question about membership): `red_robes`, `white_robes`, `black_robes`. These are the words `who` takes
  (`who red_robes`); `who` prints the clans as `[ Red Robes ]`, `[ White Robes ]`, `[ Black Robes ]`, and `who conclave` lists all three. First
  recorded here as `login_data` values, which was an assumption. Still unknown: the send command and its shortest form, the
  line format (others' and your own), whether lines carry a language tag. Until then `conclave hello` in Unlocked goes to the chosen channel as
  text.
- 2026-11-30, Conclave lines (owner, from a Conclave member's screenshot; names replaced, colours read from the picture, not from raw text):
  - Someone else, Common: `(Conclave) <Name>: 'message'`.
  - Your own, Common: `(Conclave) 'message'` (no name). Your own, another language: `(Conclave) (Elvish) 'message'`.
  - Sent with `conclave <message>`. The message is bright green, the rest and the quotes white.
  - `speak com` is accepted: "You are now speaking Common." (the game takes a shortened language name).
  - Not captured: someone else in another language. The owner expects the same as Shalonesti and Thaxanos.
  - The shortest form the game takes is `conc` (owner).
  - `login_data`: no sample. The owner sees no reason for a Conclave tag there; a member should show one of the three Robe clans. Whether the value
    has an underscore or a space is not known, so a rule must accept both, in any case.
- 2026-11-29, more from the owner:
  - A two-word language appears in the bare `speak` list as two words: `You can speak: common elvish dwarvish goblin ogre kender new thalosian`.
    Spaces do not separate names, so the list is read against the known language names, longest first (`new thalosian` before
    `new`); an unknown word is kept as its own name rather than dropped.
  - `speak new thalosian` succeeds with one line: `You are now speaking New Thalosian.` (the name capitalised per word).
  - Your own tagged speech: `You say (New Thalosian) 'hello'`. A directed say (`> <target> <message>`) carries the target first, then the
    language: `You say (to the high priestess) (New Thalosian) 'hello'`. So the language is the last parenthesised tag before the opening
    quote, and a `(to ...)` tag is not a language.
  - Speech in a language the listener does not know arrives as gibberish with no language tag, so it gets no label (E14).
  - Directed say exists in the game (`>`); the mobile composer has no directed-say target today. Not added by this item unless the owner
    asks; recorded so Part B does not take `(to <target>)` for a language.
  - Dragons have their own language, Dragon (owner, 2026-11-29; also in the web schema). It is not sold with quest points, so it comes with
    the race. Known language names so far: 15 (Common, Elvish, Dwarvish, Goblin, Ogre, Kender, Minotaur, Gnomish, Yinnish, Leonine,
    Althainian, Arkanian, New Thalosian, Verminasian, Dragon).
  - `speak <language>` for a language the character does not know is refused with one line: `You don't know that language.`
    (owner, 2026-11-29, tried with `speak dragon`). The selector shows this as a failed change and keeps the last confirmed language.
  Still to collect: another player's tagged line on a channel other than say;
  which channels use the speaking language.
- 2026-11-29, from the owner (relayed by a side session; names replaced; checked against the code):
  - **Channels that use the speaking language:** say, tell, yell, shout, whisper, gossip, Clan Gossip, clan, Kingdom, Shalonesti, Thaxanos.
    **Never:** Group (gtell), Ask/Answer, pray, radio, quest, grats, newbie, OOC, OOC Clan, OOC Kingdom, auction, Bloodbath. Matches the web
    note at `SA: apps/game-client/src/features/chat/strict-chat-classifier.ts:52-57`.
  - **Other players' tagged lines:** `<name> clans (Elvish) '...'`, `<name> clan gossips (Elvish) '...'`, `<name> gossips (Elvish) '...'`,
    `<name> yells (Elvish) '...'`; the web tests already hold `<name> says softly (Elvish) '...'` and `<name> shouts (Elvish) '...'`. The
    mobile classifier already accepts these (`chat-classifier.ts` `' clans '`, `' clan gossips '`, `' gossips '`, `' yells '`).
  - **Order before the quote:** voice style, then `(to <target>)`, then `(Language)`: `You say in a low toned manner (to the high priestess)
    (Elvish) 'hello'`. The language is the last bracketed tag before the opening quote; a `(to ...)` tag is never a language.
  - **Buying a language** prints an ordinary Say line that everyone in the room sees: `The ancient elven questmaster says 'Ok <name>, you
    should be able to speak New Thalosian fluently now.'`
  - **Rules for the known-languages list** (owner agreed; amendment A2 of the plan):
    - R-a Learn from what the game reports as yours: a language in GMCP `char_data.language`, in "You are now speaking <L>.", or in your own
      tagged speech is added to the current character's list.
    - R-b "You don't know that language." in reply to an app-sent `speak <L>` removes <L> from the list and ends the pending change.
    - R-c On the purchase line, match "you should be able to speak <L> fluently now." and add <L> only when the name after "Ok" equals the
      logged-in character's name (from `login_data`, in memory, compared only, never stored or logged); with no known name this session,
      ignore the line. Reason: another player buying in the same room would otherwise add it to your list. A wrong add corrects itself
      through R-b, and nothing is sent in a wrong language (the game refuses the switch).
  Confirmed by the owner (2026-11-29): a GMCP `char_data` with the new `language` follows a successful `speak`. Earlier note: (the plan confirms a change on either
  that or "You are now speaking <L>.", so it does not depend on the answer). The earlier "Still to collect" notes above are answered.
