# Test results: room short video trials

## Baseline (2026-12-27)

- `node --test "apps/room-image-pipeline/trials/*.test.mjs"`: 0 tests (none exist yet).
- `pnpm exec eslint apps/room-image-pipeline/trials eslint.config.mjs`: 38 errors (`no-undef`), all in the trial folder and
  present before this work. Fixed by step 2.1.

## Phase 1 — Licences and models (2026-12-27)

- Licences read through a web fetch of the sources listed in `docs/shattered-maps/room-video-trials.md`.
- Wan file sizes and SHA-256 re-read from Hugging Face's file API: 6 files match, each hash 64 hex characters.
- LTX-2.5 anonymous file request: 401 (gated).
- Downloads: none yet.

### Phase 1 result (2026-12-27)

- Owner approved the Wan 5B set only (plan amendment A1).
- Downloaded 3 files; SHA-256 and size match for each (E8). Licence allows publishing clips (E7).
- ComfyUI `/object_info` (`UNETLoader`, `CLIPLoader`, `VAELoader`) lists the three files, with no restart.
- Tests: none; downloads and documents. Lint, build and coverage: no code changed.
- Docs: `docs/shattered-maps/room-video-trials.md` created, `docs/shattered-maps/.ai-context` updated.
- `Shattered-AI/doc/stack-management.md`: checked, still accurate: it keeps no list of model files.
- Doc-impact check: its findings come from uncommitted files of other work items (the whole working tree is read), none from
  Phase 1. To be recorded by path at step 4.4.

## Phase 2 — Generated clips (2026-12-27, live run not yet done)

- `node --test --experimental-test-coverage "apps/room-image-pipeline/trials/*.test.mjs"`: 11/11 pass; `video.mjs` 100% lines,
  95.9% branches, 100% functions. `common.mjs`: the changed `draw` is exercised; its still-picture graphs are not under test.
- `pnpm exec eslint apps/room-image-pipeline/trials eslint.config.mjs`: clean (baseline 38 errors).
- Address scan of the trial scripts: none (E1).
- Edge cases by test: E3, E4, E5 (failure recorded, next clip runs), E6, E9 (graph check). E2 and E5 live: pending 2.6.
- Live, one room (owner's go: one clip only): `clip-az1003-640x352`, 112 s, 2,900,688 bytes, 121 frames. The graph passed the
  `/object_info` check and the clip was written. **Picture defect:** from the second sampled frame on, bright coloured stripes
  cover the bottom of the frame; frame 1 is clean. Cause not yet known. 2.6 stays open; no more GPU runs without the owner's go.
  Frames: `screenshots/incremental/phase-02_first-clip-frames.png`.
- Live, same room and seed at 1280x704 (owner's go): 508 s, 5,462,751 bytes, 121 frames; six sampled frames show no stripes
  (`screenshots/incremental/phase-02_clip-1280-frames.png`). The defect goes with the smaller size.
- Live, Wan 2.1 1.3B, Market Square, 832x480 (A3): 955 s, 3,885,772 bytes, 81 frames. The card was shared with other jobs for
  part of the run, so the time is not comparable. Flat cartoon look, unlike the still; signs unreadable
  (`screenshots/incremental/phase-02_wan21-frames.png`). Tests after the change: 14/14, lint clean.
- Wan 2.1 1.3B, take 2 (painted-style prompt and a negative against cartoon styles; 14/14 tests): 957 s, 2,538,397 bytes. **Not a
  clean time:** the Story text model held 8.8 GB of the card from about minute 4 (steps slowed to 47 s). Photographic look with
  people walking (`screenshots/incremental/phase-02_wan21-take2-frames.png`). Requeued for a clean measure.
- Wan 2.1 1.3B, clean measure (attempt 1, card at 878 MiB at start, no other job seen by the 15 s watch): **392 s**, 2,538,397
  bytes, same size in bytes as take 2.
