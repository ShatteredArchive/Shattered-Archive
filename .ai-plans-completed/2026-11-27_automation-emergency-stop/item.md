---
type: proposal
title: Emergency stop that halts all automation and returns manual control (web and mobile)
slug: 2026-11-27_automation-emergency-stop
created: 2026-11-27
state: completed
data-classification: personal
---

# Emergency stop that halts all automation and returns manual control (web and mobile)

## Problem or opportunity

A player needs to stop the automation quickly and take over by hand. This typically happens when another player attacks them, but it is
useful in any case where automation must stop now.

Today, in both clients, a typed line that starts with `~` (the clear-stack key) drops the client's unsent commands and sends the
clear-stack command to the game. The web client also cancels pending `doAfter` timers. Autopilot is not stopped, so it goes on sending
commands. Typing `~~` sends `~` twice.

- Web: `apps/game-client/src/features/accessibility/accessibility-command.ts`, `apps/game-client/src/hooks/useGameCommand.ts`
- Mobile: `shatteredarchive-mobile/dsl-client/features/connection/command-preprocess.ts` and `connection-manager.ts`

## Proposed work

Add an "emergency stop" to the web client and the mobile app.

In the owner's words: "When ~~ is sent as input to the game, autopilot should immediately dump the stack queue commands, stop autopilot,
and return full manual control to the user as quickly as possible. This input should also be emitted to the game so the game will also
cancel the users stack."

- Bound to `~~` by default, with a setting to configure the binding.
- Dumps the queued commands, stops the automation, and returns manual control as quickly as possible.

Owner decisions (2026-11-27):

| Question | Decision |
|---|---|
| What goes to the game | The configured clear-stack command (`~`), once. Not the literal input, and not `~` twice. This holds even if the emergency stop is rebound. |
| Text after the binding | Prefix match, like the `~` key: `~~recall` or `~~flee;n` stops, clears, then sends the rest. |
| What stops | All automation, not only Autopilot: Autopilot, Copilot, and command-sending plugins such as questbot, enchant and brew. Pending delayed commands are cancelled. |
| Delivery | Work item first (scope and tech plan before any code). |

## Who benefits

Players on the web client and the mobile app who run automation, most of all when attacked by another player.

## Constraints and known unknowns

Constraints:

- Speed is the point: control returns to the player as quickly as possible.
- Both the web client and the mobile app.
- The default `~~` begins with the `~` clear-stack key, so the two bindings overlap.

Known unknowns:

- The full list of things that send commands by themselves, in each client. Triggers and plugins have no shared stop signal today as far
  as has been checked; this is not yet researched.
- Whether user scripts, aliases and triggers count as "all automation", and what happens to them after the stop (a trigger can fire again
  on the next line of incoming text).
- Whether stopped automation stays stopped until the player turns it on again, and which parts (a plugin's enabled setting, or only its
  work in progress).
- Whether the emergency stop applies when local prefixes are turned off in the settings.
- Whether it applies only to typed input, or also to buttons, macros and scripts that send the binding.
- Where the setting lives. The clear-stack key setting is a single character, and `~~` is two.

## Related

- `.ai-plans/active/2026-09-12_autoleveling-mobile-port/`
- `.ai-plans/active/2026-11-05_copilot-ai-training-sibling-to-autopilot/`
- `.ai-plans/active/2026-11-18_autopilot-live-test-findings/`
