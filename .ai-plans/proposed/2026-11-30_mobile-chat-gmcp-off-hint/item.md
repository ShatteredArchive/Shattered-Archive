---
type: proposal
title: Tell a player whose GMCP is off how to turn it on, where mobile Chat says to log in
slug: 2026-11-30_mobile-chat-gmcp-off-hint
created: 2026-11-30
state: proposed
data-classification: internal
---

# Tell a player whose GMCP is off how to turn it on

## Problem or opportunity

Mobile Chat sends only once GMCP data says a character is in the game (the main-menu fix of `2026-11-29_chat-composer-lock-and-language`). A player who
has turned GMCP off in the game and logs in again sees "Log in to a character to chat." although they are logged in, with nothing saying why.

## Proposed work (the owner asked for a hint; the wording is a suggestion)

- The strip above the message box: "Log in to a character to chat. Already logged in? Type gmcp on the Play tab."
- The empty box keeps its short text ("Log in to a character to chat.", or "Log in to chat" when that does not fit).
- Help, Chat section: Chat needs GMCP to know you are in the game, and `gmcp` turns it on and off.

## Who benefits

Players who turned GMCP off, also by accident.

## Constraints and known unknowns

- Game fact (owner, 2026-11-30): a normal DSL player can turn GMCP off, with `gmcp`. `docs/game/gmcp-parity.md` describes it for immortals on
  merc-mud only.
- The app cannot tell the main menu from a logged-in character with GMCP off (connected, no GMCP data in both), so the text must be true in both.
- Unknown: whether `gmcp` is a toggle or takes `on` / `off`. With a toggle, a player who has it on and follows the hint turns it off.
- Unknown: whether the setting is remembered for the next login.
- Unknown: whether `gmcp` typed at the main menu does anything, since a player there sees the same text.
- Expected from the code, not tried: turning it on enables Chat without a new login, because any character or room data marks the character as in the
  game. Clan and kingdom limits stay unknown until the next login, which blocks nothing.
- It does not bring back the withdrawn fallback for servers without GMCP (A14).

## Related

- `.ai-plans-completed/2026-11-29_chat-composer-lock-and-language/` (CONNLIFE-04, amendments A1 and A14, finding F12 for the strip).
- Mobile: `components/chat/ChatComposer.tsx`, `features/connection/session-gate.ts`, `app/(tabs)/explore.tsx`.
