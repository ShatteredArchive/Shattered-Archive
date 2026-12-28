# Room sound trials

Work item `2026-12-27_room-ambient-sound`, Phase 1. No sound has been generated yet.

## Candidate models (licences read at source, 2026-12-27)

| Model | Licence | Download | Runs in our ComfyUI 0.50.0 | Output |
|---|---|---|---|---|
| [Stable Audio 3 small SFX](https://huggingface.co/stabilityai/stable-audio-3-small-sfx) ([ComfyUI copy](https://huggingface.co/Comfy-Org/stable-audio-3)) | [Stability AI Community License](https://huggingface.co/stabilityai/stable-audio-3-small-sfx/blob/main/LICENSE.md) | 2.27 GB checkpoint + 1.19 GB T5Gemma text encoder | yes | sample rate and maximum length not read |
| [MOSS-SoundEffect 2.0](https://huggingface.co/OpenMOSS-Team/MOSS-SoundEffect-v2.0) | Apache 2.0 (stated in the card's metadata) | 11.2 GB | no: needs its own Python 3.12 image (torch 2.9) | 48 kHz, up to 30 s |
| [MiDashengLM-Gen](https://huggingface.co/mispeech/midashenglm-gen) | Apache 2.0, with use restrictions | not read | no | 16 kHz mono |

Stability terms that matter here: free for commercial use below USD 1,000,000 yearly revenue, registration required for
commercial use, a "Powered by Stability AI" notice on a related site or documentation when the model or a derivative is
distributed, and the licence says generated output belongs to the user. The text encoder is under the Gemma Terms of Use.
Not read: the Gemma terms and Stability's acceptable use policy.

MiDashengLM-Gen is left out of the listening trial: 16 kHz mono is too low for ambience.

## Game sentences (counted in the DSL game server logs)

| Use | Sentence | Count |
|---|---|---|
| Day | `The day has begun.` / `The sun rises in the east.` | 1008 / 971 |
| Night | `The sun slowly disappears in the west.` / `The night has begun.` | 1024 / 1022 |
| Rain | `It starts to rain.` / `The rain stopped.` | 2 / 4 |
| Sky | `The sky is getting cloudy.` / `The clouds disappear.` | 2 / 2 |
| Thunder | `Lightning flashes in the sky.` | 76 |
| Blocked door | `The door is closed.` / `The gate is closed.` | 676 / 490 |
| Already open, locked | `It's already open.` / `It's locked.` | 1114 / 54 |
| Spell cast by someone | `... utters the words, '...'` (match on `utters the words, '`) | 79759 |
| Own cast | `You utter the words,` | 22 |

Opening an ordinary door printed no `You open the door.` line in these logs, so an open-door sound has nothing to trigger on.
Containers do print one (`You open a <thing>.`).
