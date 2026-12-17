# Voice Dictation

Speech-to-text into the game client's command input or any other focused text field. It is the `voice-dictation`
plugin; the player-facing description is in the in-app help (Help, Scripting, Voice Dictation) and in
[docs/scripting/plugins.md](../scripting/plugins.md).

## Recognition

Only the browser's Web Speech API (`SpeechRecognition` or `webkitSpeechRecognition`): one utterance per click,
`continuous` and `interimResults` off. Firefox has no implementation, so a click there prints "Voice dictation is not
supported in this browser." to the terminal. Some browsers send the audio to their maker's service, which
`PRIVACY.md` and `deploy/privacy.html` say.

```mermaid
flowchart TD
    A["Click a mic button"] --> B{"Already recording?"}
    B -- "yes" --> S["Stop the active recognition"]
    B -- "no" --> N{"Does the browser have the Web Speech API?"}
    N -- "no" --> M["Terminal says dictation is not supported"]
    N -- "yes" --> D["Web Speech API"]
    D --> H["Vocabulary correction and merge into the field"]
```

## What reaches the field

The result is appended to what is already typed and is never sent: the player presses Enter. Each word is compared with
the custom vocabulary (`features/plugins/shared/voiceDictationVocabulary.ts`): words of three letters or fewer must match
exactly, up to six letters may differ by one, longer words by two. For the command input, trailing sentence punctuation
is stripped.

## Wiring

| Piece | Where |
|---|---|
| Plugin | `features/plugins/core-plugins/voice-dictation.plugin.ts` |
| Command-input mic | `#voice-dictation-mic-slot` in `components/CommandInput.tsx`, hidden until the plugin shows it. It does not start while the game is asking for a password, stops if the prompt opens while it listens, and drops what it heard (`docs/game/hidden-input.md`) |
| Page-item mic | `#voice-dictation-floating-mic`, added to `document.body` while the setting is on |
| Settings | `localStorage` key `shatteredArchive.plugins.speechToText.engineSettings`: `{ language, customVocabulary }` |
| Tests | `voice-dictation.plugin.test.ts` beside the plugin; browser check `Shattered-AI/tools/browser-test/voice-dictation-check.mjs` |

The mobile app has its own port on the operating system's recognizers.

## Retired engine cleanup

The removed engine left a download record (`shatteredArchive.plugins.speechToText.advancedEngine` in `localStorage`) and
the model files in the `transformers-cache` Cache Storage entry. `hooks/usePlugins.ts` removes both when it loads, after
the storage migrations and without waiting (`features/plugins/shared/retiredSpeechEngineCleanup.ts`). It keeps no
marker: removing what is absent does nothing. A failure warns once in the console and is retried on the next start.

```mermaid
flowchart TD
    L["Client bundle loads usePlugins"] --> M["migrateLegacyStorage"]
    M --> N["migratePluginMerges"]
    N --> O["migratePluginConfigOverrides"]
    O --> R["removeRetiredSpeechEngineData, not awaited"]
    R --> K["Delete the download record and the transformers-cache"]
```

## Why there is no in-page engine

An optional wav2vec2 engine ran the model in the page until December 2026. It was removed rather than allowed through
the content security policy:

- Over MUD commands in two synthetic voices with faint noise, the default model got 20 of 64 commands exactly right, and
  29 with every command word in the vocabulary. "flee" came out as "play" and "kill orc" as "kilork".
- It needed three third-party hosts in `connect-src` and `blob:` in `script-src`, on the page that runs user scripts.

Measure a replacement on spoken commands, not ordinary sentences, before adding one.
