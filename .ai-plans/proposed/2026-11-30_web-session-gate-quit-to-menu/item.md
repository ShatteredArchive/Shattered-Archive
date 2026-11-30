---
type: proposal
title: Bring the mobile chat and session fixes to the web client: quit to menu, Conclave, your own Community lines
slug: 2026-11-30_web-session-gate-quit-to-menu
created: 2026-11-30
state: proposed
data-classification: internal
---

# Bring the mobile chat and session fixes to the web client

## Problem or opportunity

The mobile item `2026-11-29_chat-composer-lock-and-language` fixed three things whose web copies are unchanged:

1. **Quit to the main menu.** `apps/game-client/src/features/connection/sessionGate.ts` goes `live` on the first connect to a server (no login
   data seen yet) and has no transition when the character quits to the main menu: only a closed connection leaves `live`. The game sends no
   GMCP event for quitting to the menu. The gate's own header says timers and delayed commands ask it so that nothing fires at the login prompt.
2. **Conclave.** `apps/game-client/src/features/chat/strict-chat-classifier.ts` files `(Shalonesti) ` and `(Thaxanos) ` lines under Community, not
   `(Conclave) ` lines. The mobile copy does since 2026-11-30; the two copies are meant to change together.
3. **Your own Community lines.** `apps/game-client/src/features/chat/chat-display-text.ts` (`isOwnChatLine`) knows your own line by "You". Your own
   Conclave line has none, so it counts as someone else's. The mobile copy knows it by the missing name.

## Proposed work

- The web session gate learns that the character left the game from the game's line "Alas, all good things must come to an end.", and does
  not treat the first connect as in the game. Mobile kept the gate's states and added a separate in-game flag beside them.
- The Conclave rule and the own-line rule in the web copies, matching mobile.
- The comments in the two mobile copies that say the rule is not in the web copy yet are removed with it.

## Who benefits

Web players (no message or timer reaching the main menu; Conclave members' lines sorted), and whoever keeps the two copies in step.

## Constraints and known unknowns

- What the web gate guards: timers and delayed commands (`userScriptRuntime.ts`, `pluginScriptRunner.ts`, `respell.plugin.ts`). Mobile left those
  on the existing states; whether the web should change them is open.
- Servers that send no login data must keep working. Mobile withdrew a planned fallback for them (A14): DSL is documented to send GMCP with no
  negotiation, so a telnet announcement cannot be the test.
- Conclave on mobile is not yet tried by a Conclave character. Someone else's Conclave line in another language has not been captured. Your own
  line on Shalonesti and Thaxanos is taken to look like Conclave's, with no sample.
- Whether web chat can send at the main menu was not checked for this proposal.

## Related

- `.ai-plans-completed/2026-11-29_chat-composer-lock-and-language/` (game facts in `item.md`; amendments A13, A14).
- Mobile: `features/chat/chat-session.ts`, `features/connection/session-gate.ts`, `features/chat/chat-classifier.ts`, `features/chat/chat-display-text.ts`.
- Edge cases: CONNLIFE-04 (`docs/standards/edge-cases/connection-lifecycle.md`).
