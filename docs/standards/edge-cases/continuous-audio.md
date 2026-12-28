---
topic: "Sound that keeps playing: ambient loops, scheduled one-off sounds, music, anything audible that is not one short beep"
prefix: AUDIO
applies-when: "looping audio, ambient sound, background music, scheduled or repeated sounds, Web Audio sources that stay alive, sound beside text to speech or dictation"
---

### AUDIO-01 A continuous sound outlives the reason it was started
- Applies when: a loop, a repeating timer or a long sound is started from some state (a connection, a room, a setting, a mounted view).
- Edge case: the connection drops, the player quits to the menu, the feature is switched off or the view unmounts, and the sound or its timer carries on. State learned while connected (rain, night) is still applied on the next connection.
- Required behaviour: each of those exits stops every source, clears every timer and forgets the learned state.
- Verify: one test per exit asserting that no source is playing, no timer fires afterwards and the learned state is back to unknown.
- Origin: 2026-12-27_room-ambient-sound

### AUDIO-02 Several tabs or windows play at once
- Applies when: a page plays sound by itself and a player can have it open more than once.
- Edge case: two tabs play the same or different scenes on top of each other, and turning one down does not quiet the other.
- Required behaviour: one tab at a time plays, the most recently focused one takes over, and another takes over when it closes.
- Verify: two instances sharing one lock, asserting that only one has a playing source before and after a focus change and after the holder is closed.
- Origin: 2026-12-27_room-ambient-sound

### AUDIO-03 Continuous sound competes with speech output and the microphone
- Applies when: the same client can speak text aloud or listen for dictation.
- Edge case: speech cannot be heard over the sound, or the microphone picks the sound up and writes it into the input.
- Required behaviour: the sound drops in level while speech is spoken and is silent while dictation listens, then returns to the set level.
- Verify: assert the gain while speaking, while listening and after each has ended, including when both overlap.
- Origin: 2026-12-27_room-ambient-sound
