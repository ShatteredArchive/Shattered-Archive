---
topic: "Text rewritten between the game's output and xterm: wrapping, filtering, anything that sits before the terminal's write call"
prefix: TERMW
applies-when: "xterm, terminal write, shatteredarchive:write-terminal, text rewritten before it reaches the terminal, line wrapping, column count, cursor column, escape sequences in game output"
---

### TERMW-01 A rewrite on the terminal write path changes text that needed no change
- Applies when: code transforms the text between the `shatteredarchive:write-terminal` event and `xterm.write`.
- Edge case: the rewrite is written for the case it fixes and alters the common one: a line that exactly fills the width and is followed by a newline gains a blank line, colour or bell sequences move or vanish, a space at the edge is dropped from a line that fit.
- Required behaviour: text that needs no change comes out byte for byte as it went in, whatever the mode; the rewrite adds or removes only what the fix is about.
- Verify: an identity test over lines that fit (plain, coloured, with a BEL, with an OSC title, exactly as wide as the terminal followed by a newline) asserting the output equals the input; the same input in the mode that turns the rewrite off.
- Origin: 2026-12-23_terminal-words-break-mid-word

### TERMW-02 A cursor column counted from the text alone goes wrong on what it cannot count
- Applies when: code keeps the terminal's cursor column by counting the text it writes (to decide where a line ends).
- Edge case: a cursor-moving sequence, a backspace, a character whose width is not 1, a terminal resize, or a switch of the rewrite on and off moves the real cursor where the count does not follow, so every later decision on that line is wrong and text is mangled until the line ends.
- Required behaviour: colours, bells and other characters that take no cell do not count; anything the counter cannot follow marks the column unknown until the next newline, and while it is unknown the text is passed through unchanged; the counter never guesses.
- Verify: tests for a cursor-position sequence, a backspace, a wide character, a resize and a mode switch in the middle of a line, each asserting the rest of that line is passed through unchanged and the next line is handled normally.
- Origin: 2026-12-23_terminal-words-break-mid-word

### TERMW-03 Text and escape sequences arrive cut at any byte
- Applies when: code works on the game's output chunk by chunk (a word, a line or an escape sequence can span two chunks).
- Edge case: a chunk ends in the middle of a word or of an escape sequence; the rewrite decides on the half it has, prints half a sequence as text, or treats the second half as a new word.
- Required behaviour: the result is the same as when the same text arrives in one chunk; an unfinished escape sequence is held for the next chunk, with a cap so a lone escape character cannot hold text back for ever.
- Verify: a fixture with words, colours, a BEL and an OSC, split at every position (and in three pieces), each asserting the joined output equals the output of the unsplit text; an escape character that never completes is released once the cap is passed.
- Origin: 2026-12-23_terminal-words-break-mid-word

### TERMW-04 A break the client adds leaves text against the right edge
- Applies when: code breaks lines the game did not break (wrapping at a width).
- Edge case: the rule "break when a character would pass the last column" lets a line end with a word exactly in the last column, which reads as a word cut off at the edge; a rule that avoids this by breaking every line one column early would also re-break a line the game wrapped itself at that width.
- Required behaviour: a break the client adds never leaves a word in the last column (the word is moved with the next line, with the spaces it had, up to one free column); a line the game itself ends in the last column, with a newline next, is passed through byte for byte; a word that starts the line, or leaves no room for the space after it once moved, is not moved.
- Verify: tests with a word ending exactly in the last column followed by more text (moved, spaces kept, colours kept) and followed by a newline (unchanged), and the real-terminal check that no row which goes on to the next one ends in the last column.
- Origin: 2026-12-23_terminal-words-break-mid-word
