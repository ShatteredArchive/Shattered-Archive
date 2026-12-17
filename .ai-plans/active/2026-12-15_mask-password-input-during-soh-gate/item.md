---
type: proposal
title: Mask what the player types while the game's hidden-input (SOH) span is open, with an eye to reveal it
slug: 2026-12-15_mask-password-input-during-soh-gate
created: 2026-12-15
state: active
data-classification: restricted
---

# Mask what the player types while the game's hidden-input (SOH) span is open, with an eye to reveal it

## Problem or opportunity

When the game asks for a password it brackets the prompt with SOH control characters (the span the server's SOH gate treats as hidden input).
Today the client shows what the player types in the input field, so a password can be read by someone looking over their shoulder. The owner
wants to help prevent people from accidentally leaking their password that way.

## Proposed work

In the owner's words: "when the SOH gate is detected I would like to mask the characters entered into the input field with an 'eye' to reveal
it, this eye only exists during the soh gate, and is intended to help prevent people from accidentally leaking their password to over-the-shoulder
viewers."

So: while the SOH gate is open, the characters in the input field are masked, and an eye control lets the player reveal them. The eye exists only
while the gate is open.

## Who benefits

Players who sign in to the game on a screen others can see (web client, and the phone app if it applies).

## Constraints and known unknowns

Known unknowns (not decided; the request does not answer them):

- Which clients: the request says "the input field"; whether it covers the web client, the phone app, or both is not stated.
- How the client detects that the gate is open and closed. Today no client rule exists; the session logger plan adds a shared gate
  (`2026-12-15_client-side-session-logger-in-settings`, Phase 1), and this item may depend on it.
- What happens at the edges of the span: an unpaired SOH, a connection that drops while the gate is open, a gate that was never closed (the
  server's gate heals itself after 5 minutes).
- Whether text already typed before the gate opened is masked, and whether the reveal choice is remembered or resets each time.
- Whether the masking also applies to anything other than the input field (the echo the terminal prints for a sent command, a history list
  of sent commands, autocomplete or suggestions).
- Accessibility: how the eye is reached and announced by a keyboard or a screen reader.
- Whether the gate rule is the same for every game server a player can connect to (the SOH convention was seen on the DSL game only).

## Related

- `2026-12-15_client-side-session-logger-in-settings` (its plan moves the SOH gate into `utils-global` and uses it to keep passwords out of the
  recorded log; edge case CLOGREC-01 in `docs/standards/edge-cases/client-session-recording.md`).
- `apps/game-client/src/components/CommandInput.tsx` (the web input field; not read for this item).
- `docs/game-server.md` ("Logging": the server's SOH gate rules).
