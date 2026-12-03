# Command Shortcuts & Speedwalking Guide

This guide explains the **command shortcuts**, **repeaters**, and
**multi‑command chaining** available in the Shattered Archive client.

These features are designed for MUD players and behave similarly to
classic speedwalks and aliases found in long‑standing MUD clients.

------------------------------------------------------------------------

## Core Ideas

You can:

-   Send **multiple commands on one line**
-   **Repeat commands** or chains of commands
-   **Repeat the previous command chain**
-   **Clear the command stack** safely
-   Remap all special characters to what feels comfortable for you

All processing happens **locally first**, then commands are sent to the
MUD exactly as if you typed them manually.

------------------------------------------------------------------------

## 1. Command Splitter (`;` by default)

The **command split character** lets you type multiple commands on one
line.

### Example

    l;who;wave

### What gets sent to the server

    l
    who
    wave

### Notes

-   Commands are sent **in order**
-   Empty commands are preserved
-   The split character can be changed in **Accessibility → Command
    Input**

------------------------------------------------------------------------

## 2. Repeater (`#` by default)

The **repeater prefix** repeats each command segment independently.

### Example

    #3n;4n;8e

### Expansion

    n
    n
    n
    n
    n
    n
    n
    e
    e
    e
    e
    e
    e
    e
    e

### Example

    #5n;5e;5s;5w;5n

### Expansion

    n x5
    e x5
    s x5
    w x5
    n x5

### Notes

-   Each segment is handled **independently**
-   This is ideal for **speedwalking patterns**
-   Repeats are capped for safety : Limit 100

------------------------------------------------------------------------

## 3. Repeat‑Chain (`&` by default)

The **repeat‑chain prefix** repeats an **entire command sequence**.

### Example

    &10kill squirrel;where

### Expansion

    kill squirrel
    where
    kill squirrel
    where
    (repeated 10 times)

### Use Cases

-   Grinding mobs
-   Patrol routes
-   Combat + scan loops
-   Training repetitions
-   Moving crafting materials

### Key Difference vs Repeater

  Feature           `#` Repeater   `&` Repeat‑Chain
  ----------------- -------------- ------------------
  Scope             Per command    Entire chain
  Order preserved   Yes            Yes
  Typical use       Movement       Command Sequence Loops

------------------------------------------------------------------------

## 4. Clear Stack (`~` by default)

The **clear stack command** always sends a clear instruction to the
server.

### Example

    ~who

### What happens

    ~
    who

### Notes

-   The client **does not** clear local history
-   The server handles clearing its command stack
-   Any queued commands are cancelled immediately

------------------------------------------------------------------------

## 5. Emergency Stop (`~~` by default)

Type `~~` to stop automation and take over by hand, for example when another player attacks you. `~~` always clears the command
stack. When automation is running, it also stops it and holds it.

### Examples

    ~~
    ~~recall
    ~~flee;n

### What always happens

1.  Commands not yet sent, and delayed (`doAfter`) commands still waiting, are dropped.
2.  The clear-stack command (`~`) is sent to the game once, then anything you typed after `~~`.

### What also happens when something is running

Running means Autopilot, a plugin job (Quest Bot, Crafting Helper, Enchant Helper, a gourd scan), or Copilot while it may run
suggestions by itself.

1.  Those jobs end, and Copilot stops running suggestions by itself.
2.  The terminal says what was stopped.
3.  Automation stays stopped. A bar above the command input says so.

With nothing running, `~~` only clears the stack: there is no message and no bar, and nothing is held. A timer or trigger of yours
can still start a job afterwards.

### Resuming

Press **Resume automation** on the bar. Resume starts nothing again by itself: start what you want yourself. Reloading the page
also clears the stop; a dropped connection and reconnect does not.

You can still start one automation by typing its start command while stopped: only that one runs.

### What keeps running

-   Your triggers, timers and aliases
-   Auto Standup, Auto Re-wield, Auto Respell and Auto Group

So a timer that walks or attacks goes on doing it. A reaction that sends a `~` command (Auto Standup sends `~st`) clears the
game's queue, and can drop a command you just queued, such as your `recall`.

### Notes

-   Only a line **you type**, starting with `~~`, sets it off. Scripts, macros and buttons cannot.
-   It works even with local prefixes turned off.
-   Change the binding under **Accessibility → Command input → Emergency stop**. The clear-stack command that is sent stays the one
    you configured.

------------------------------------------------------------------------

## 6. Empty Commands (Intentional)

Pressing **Enter on a blank line** still sends a command.

This preserves compatibility with MUDs that use blank input for:

-   Prompt refresh
-   Prevent voiding

------------------------------------------------------------------------

## 7. Customization (Accessibility Settings)

All special characters can be changed:

  Feature         Default
  --------------- ---------
  Command split   `;`
  Repeater        `#`
  Repeat‑chain    `&`
  Clear stack     `~`
  Emergency stop  `~~`

You can remap these to whatever feels natural.

Examples:

-   Use `-` instead of `;`
-   Use `+` instead of `&`
-   Map `\` to send `~` to the server

------------------------------------------------------------------------

## 8. Safety Limits

To protect your connection:

-   Repeats are capped
-   Commands are queued, not recursive
-   Clearing the stack cancels pending commands immediately

------------------------------------------------------------------------

## Summary

You now have:

-   **Multi‑command lines**
-   **Speedwalking**
-   **Looped command chains**
-   **Safe server stack clearing**
-   **An emergency stop for automation**
-   **Fully customizable input**

All without scripting.

If you've used classic MUD clients before, this system should feel
familiar.

Happy adventuring.
