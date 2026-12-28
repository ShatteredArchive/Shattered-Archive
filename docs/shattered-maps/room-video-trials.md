# Room video: trials

Trials behind the choice of motion for room views: generated clips against 2.5D parallax (plan item
`2026-12-27_room-short-video`). Still pictures are covered by `room-images-trials.md`. No video has been drawn yet.

**Installed (owner, 2026-12-27): the Wan 5B set only.** The 14B and LTX-2.5 tables stay for a later choice. Wan makes no sound.

## Licences (read at source, 2026-12-27)

| Model | Licence | Publishing generated clips | Limits and duties |
|---|---|---|---|
| Wan 2.2 (TI2V 5B, I2V 14B) | Apache-2.0 ([text](https://github.com/Wan-Video/Wan2.2/blob/main/LICENSE.txt)) | Allowed; the model card says "We claim no rights over the your generated contents" | The card forbids content that breaks the law, harms people or spreads misinformation |
| umt5-xxl (Wan's text encoder) | Apache-2.0 | Not affected | None found |
| LTX-2.5 (with sound) | LTX-2.x Community License ([text](https://github.com/Lightricks/LTX-2/blob/main/LICENSE-2_x)), dated 2026-08-11, amended 2026-11-11 | Allowed; "Licensor claims no rights in the Output" except as the licence states | Attachment A item 5: content must be clearly disclaimed as machine generated. Watermarks may not be removed. A paid licence is needed from 10 million US dollars of yearly revenue |

Not read: LTX's separate acceptable use policy, and the licence of the Gemma 4 text encoder LTX-2.5 uses. Read both before
LTX clips are published.

**If LTX-2.5 is used,** every place that shows its clips or plays its sound has to say they are machine generated.

## Model files

Sizes and SHA-256 of the Wan files are from Hugging Face's file API, repository `Comfy-Org/Wan_2.2_ComfyUI_Repackaged`, folder
`split_files/`. Folders are under `Shattered-AI/assets/comfyui/models/`. The three Wan 5B files are downloaded
and match these hashes.

| Set | File | Folder | Bytes | SHA-256 |
|---|---|---|---|---|
| Wan 5B | `wan2.2_ti2v_5B_fp16.safetensors` | `diffusion_models` | 9999658848 | `456f901338bd9eadbded3828b819109a9b68e8a525ca5cf8d0049a69fcfeca1e` |
| Wan 5B and 14B | `umt5_xxl_fp8_e4m3fn_scaled.safetensors` | `text_encoders` | 6735906897 | `c3355d30191f1f066b26d93fba017ae9809dce6c627dda5f6a66eaa651204f68` |
| Wan 5B | `wan2.2_vae.safetensors` | `vae` | 1409400960 | `e40321bd36b9709991dae2530eb4ac303dd168276980d3e9bc4b6e2b75fed156` |
| Wan 14B | `wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors` | `diffusion_models` | 14294742832 | `6122e79d55e0f235698d11d657f3b196c5273c830da00b2b013c5a048d5e6a42` |
| Wan 14B | `wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors` | `diffusion_models` | 14294742832 | `5471a457b6ac404202a5fbe6c11595a3d5641fc766b00f38763f72303fffc21e` |
| Wan 14B | `wan_2.1_vae.safetensors` | `vae` | 253815318 | `2fc39d31359a4b0a64f55876d8ff7fa8d780956ae2cb13463b0223e15148976b` |

LTX-2.5 is **gated**: the download needs a Hugging Face account that has accepted its terms, and its hashes cannot be read
without one. Repository `Lightricks/LTX-2.5`.

| File | Folder | Bytes |
|---|---|---|
| `ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors` | `diffusion_models` | 21504034224 |
| `gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors` | `text_encoders` | 15372969374 |
| `ltx-2.5-video-vae-conv-bf16.safetensors` | `vae` | 1452269922 |
| `ltx-2.5-audio-vae-bf16.safetensors` | `vae` | 364866540 |

Totals: Wan 5B 18.1 GB; Wan 14B adds 28.8 GB; LTX-2.5 38.7 GB.

## Generated clips

`trials/video-trial.mjs` makes a clip from each still of `flux3.mjs` with Wan 2.2 5B (image to video): about 5 seconds at 24
frames a second, 640x352, the camera asked to hold still, saved as WebM (VP9). `trials/output/video/runs.json` records the
seconds and bytes of each clip, or why it failed.

```bash
bash apps/room-image-pipeline/trials/run.sh video-trial.mjs --limit 1
bash apps/room-image-pipeline/trials/run.sh video-trial.mjs
bash apps/room-image-pipeline/trials/run.sh video-trial.mjs --width 1280 --height 704 --limit 1
```

It can be stopped at any moment and continues where it left off. A job that was waiting when it stopped stays in ComfyUI's
queue. The 5B model has no node for a first-and-last-frame loop, so a clip does not join end to start.

### First room (Market Square, 2026-12-27)

| Size | Seconds | Bytes | Result |
|---|---|---|---|
| 640x352 | 112 | 2900688 | Broken: bright coloured stripes over the bottom after the first frame |
| 1280x704 | 508 | 5462751 | Clean in six sampled frames |

Draw at 1280x704 and scale down for the web and mobile copies.

The owner likes the 1280x704 clip.

Wan 2.1 1.3B (text only, `--model 1.3b`, 832x480, 16 fps), same room. **392 s with the card to itself**, 2538397 bytes (two runs
that shared the card took about 955 s). The first prompt gave a flat cartoon look; asking for a dark oil painting with people
and rejecting cartoon styles gave a photographic-looking square with people walking, still unlike the still picture. Files:
`wan2.1_t2v_1.3B_fp16` (SHA-256 `be531024cd9018cb5b48c40cfbb6a6191645b1c792eb8bf4f8c1c6e10f924dc5`) and `wan_2.1_vae`,
Apache-2.0.

**Rejected by the owner (2026-12-28)** and removed from the trial script.

## Fit on a 16 GB card

Nothing is measured yet. ComfyUI's Wan 2.2 guide says the 5B model fits 8 GB with offloading. No source found states that the
14B model fits 16 GB; its two parts are used one after the other. Every LTX-2.5 transformer is larger than 16 GB, so it could
only run with part of it held in system memory.
