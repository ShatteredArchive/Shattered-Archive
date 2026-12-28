# Test results

## Baseline (2026-12-27)

`pnpm --filter <pkg> test`, one package at a time; `dotnet test Server/Server.Dsl.Tests`. All green.

| Package | Suites | Tests |
|---|---|---|
| shattered-maps-core | 63 | 1278 |
| shattered-maps-server | 33 | 608 |
| shattered-maps-client | 57 | 1205 |
| game-client | 512 | 8822 |
| services-server | 5 | 40 |
| auth-server | 24 | 300 |
| Server.Dsl.Tests (DSL repo) | - | 1884 |

ComfyUI before the upgrade: ComfyUI 0.3.27, Python 3.10, PyTorch 2.6.0+cu124, 292 node types, one custom node (ComfyUI-PuLID-Flux, loads).
One SDXL picture (fixed seed, 1024x1024, 20 steps) succeeded in about 24 s. No FLUX diffusion model is installed, so the FLUX and PuLID
workflows could not run before the upgrade either.

## Phase 1 — A ComfyUI that runs the newer models (in progress, 2026-12-27)

Checked in a temporary offline container with the models mounted read-only and the CUDA compose options
(`--reserve-vram 4 --fast --preview-method taesd`). The running container has not been replaced yet.

| Check | Result |
|---|---|
| Versions | ComfyUI 0.50.0, Python 3.14.11, PyTorch 2.14.1+cu130 |
| Node types | 1171 (was 292); gone: Load3DAnimation, Preview3DAnimation |
| ComfyUI-PuLID-Flux | loads |
| SDXL | success about 33 s, picture looked at: correct |
| Z-Image Turbo (8 steps, 1344x768) | success about 48 s, correct |
| FLUX.2 klein 4B fp8 (4 steps, 1344x768) | success about 24 s; "box art" in the prompt made it draw a title and labels (for Phase 2) |

Times include model loading. Five model files downloaded, each matching the sha256 its host publishes.

Found on the way: the OLD ComfyUI returned a solid black SDXL picture (and reported success) with `--fp16-vae`. So did the new one.
Without the option the picture is correct.

Live container (replaced with the owner's go): `docker compose -f Shattered-AI/docker-compose.cuda.yml up -d --no-deps comfyui`.
SDXL, Z-Image Turbo and FLUX.2 klein succeeded again (SDXL picture looked at); PuLID loads; the MCP container reaches ComfyUI 0.50.0;
story_server is on the same network as before. Not run: a real Shattered Story picture job, and the MCP `generate_image` tool itself.

Commands: compose `config -q` on both files (valid). Tests added: none - container configuration only (E24 covered by the runs above).
No ShatteredArchive code changed, so no package build or test applies.
