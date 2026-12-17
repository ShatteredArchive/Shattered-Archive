---
topic: "Opening, dropping, replacing and reopening a live connection, and the state tied to it"
prefix: CONNLIFE
applies-when: "WebSocket, TCP socket, connect, disconnect, reconnect, replaced socket, close event, connection state, session state, anything gated on being connected"
---

### CONNLIFE-01 A late event from a replaced socket is taken for the current connection's
- Applies when: code owns a socket that can be replaced (reconnect, switching servers) while the old one is still closing.
- Edge case: the old socket's close or error arrives after the new one has opened and flips the state to disconnected, so everything gated on the connection stays off on a live connection.
- Required behaviour: every socket handler first checks that its socket is still the current one; replacing a socket reports the end of the old session once, at the moment of replacement.
- Verify: a test connects, connects again, delivers the old socket's close after the new one has opened, and asserts the state stays connected and no further session end is reported.
- Origin: 2026-11-26_mobile-crafting-helper-port-and-hud-docks

### CONNLIFE-02 A flag learned during a session survives the drop and misleads the next one
- Applies when: a client keeps a flag or value learned from the server (away-from-keyboard, fighting, current room, queued state) and acts on it.
- Edge case: the connection drops while the flag is set; the next session never sends the update that would clear it, so the client stays suspended or acts on the old session's facts.
- Required behaviour: everything learned from a session is reset at its end, to the value used before anything is known.
- Verify: a test sets the flag, ends the session, connects again without sending the flag's data, and asserts the client behaves as before the flag was ever set.
- Origin: 2026-11-26_mobile-crafting-helper-port-and-hud-docks

### CONNLIFE-03 Per-connection data is switched after the connection event, so a listener reads the other connection’s data
- Applies when: code reacts to a connect or a close and reads something stored per connection or server (scripts, settings, variables), and that store is switched by a UI effect or another listener.
- Edge case: a custom server’s script set is swapped in or out just after the open and close events; a notice decided inside the listener read the not-connected set and spoke of timers the server does not have.
- Required behaviour: the listener captures what it needs while it is certainly the session’s own (at the drop), or acts after the switch announces itself.
- Verify: a test that changes the per-connection store between the drop and the reconnect and asserts the message or action follows the session that dropped.
- Origin: 2026-11-26_mobile-crafting-helper-port-and-hud-docks

### CONNLIFE-04 "Connected" is taken for "a character is in the game", at the main menu and after quitting to it
- Applies when: a feature sends commands or shows controls that need a character in the game (chat, scripts that act, anything typed into the game), and the game keeps the connection open at a main menu.
- Edge case: the connection is up, and the session gate is live, at the game's main menu on the first connect of an app run, and after the character quits to the menu (the connection stays; `quit menu`, `quit master`). A command sent there is read as menu input, not as the command it was meant to be. The game sends no GMCP event for leaving, so the only sign is its quit-to-menu line.
- Required behaviour: a separate "character in the game" flag, set only by data that a character in the game receives, and cleared on connect, on a drop and on the game's quit-to-menu line; features that send read it, and a control that is off says why. Listeners are told on every quit line, also when the flag was already off (GMCP can be off in the game), so nothing kept for a character survives to the next login. The quit line is read only from the game's output, never from what the player typed, which may carry a password. Timers keep following the gate's states, not the flag.
- Verify: tests: after the first connect the gate is live and the flag is false; game data turns it on; the quit line turns it off while the gate state stays live; a drop and a new connection clear it; a send at the menu is refused with a visible reason; a chat line that quotes the quit sentence (it starts with a speaker) does not turn it off.
- Origin: 2026-11-29_chat-composer-lock-and-language
