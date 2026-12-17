---
type: bug
title: The advanced speech engine cannot download under the game client's Content-Security-Policy
slug: 2026-12-13_speech-engine-blocked-by-content-security-policy
created: 2026-12-13
state: active
data-classification: personal
---

# The advanced speech engine cannot download under the game client's Content-Security-Policy

## What happens / what should happen

Happens: with the policy the game client is served with, "Download advanced model" in the Voice Dictation plugin fails
with `Failed to fetch`. The engine never becomes ready, so dictation with the advanced engine cannot be used.

Should happen: the model and its runtime download, and dictation works, under the policy the site really sends.

## Steps to reproduce

1. Build the game client and serve it with the `Content-Security-Policy` from the scripting headers file.
2. Open Plugins, Manage Plugins, install and enable Voice Dictation.
3. Configure: recognition engine "Advanced (downloaded)", "Apply engine settings", then "Download advanced model".

Scripted form: `node speech-engine-upgrade-check.mjs <label> --only csp` in `Shattered-AI/tools/browser-test`.

## Where

`apps/game-client`, Voice Dictation plugin. Reproduced on a local build of `feature/Autopilot-and-more`, headless
Chromium, with the policy applied by request interception. Seen with `@huggingface/transformers` 3.8.1 and 4.3.2.
The deployed site was not opened.

## Evidence

Browser violation: `connect-src blocked https://huggingface.co/Xenova/wav2vec2-base-960h/resolve/main/config.json`
(the other model metadata files likewise on 3.8.1). Plugin log: `Failed to download advanced model TypeError: Failed to
fetch`. Nothing was removed; the evidence holds no personal data.

Without the policy the same build downloads and transcribes. The hosts it needs then: `huggingface.co`, its download host
under `cdn.hf.co`, and `cdn.jsdelivr.net` for the runtime (`npm/onnxruntime-web@<version>/dist/` on 4.3.2).

Not verified, because the download stops first: whether `script-src` also refuses the runtime loaded from
`cdn.jsdelivr.net`, or the `blob:` copy of the loader that 4.x makes.

## Impact

Anyone who chooses the advanced engine on a host that sends this policy. Workaround: the "Browser (built-in)" engine,
which is the default.

## Suspected area (unverified)

- `deploy/nginx/includes/security-headers-scripting.conf:36` (`connect-src`, `script-src`), and its `-dev` twin.
- `apps/game-client/src/features/plugins/shared/advancedSttEngine.ts:88` (where the library is loaded and could be told
  where to fetch from).
