# Tech plan: Short video clips for DSL rooms, the trials

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ b061fee4 (with uncommitted changes) · Date: 2026-12-27
Standards: docs/standards/javascript.md ("apps/room-image-pipeline/trials", added with this plan)  ·  Data classification: personal
(as scoped; these trials touch only public room text and internal settings)
Edge-case catalog: local-only-features, game-data-privacy  ·  Classifiers added (user-approved): none

## Goal

The owner can compare generated clips with 2.5D parallax on the same rooms, with measured time and file size, and records which
motion to use, which rooms get it and what happens to model sound.

## Out of scope

Product code: the contract, image server, C# API, viewer, editor and publishing changes listed in `scope.md`. Which of those are
needed depends on the decisions of Phase 4; they are planned then, as a plan amendment. Ambient sound. Any change to the still
image item's code.

## Workflows (before and after)

No workflow changes: only trial scripts and a trial document are added.

## Standards applied

- JavaScript, trials folder: ES modules; helpers in a named module; run with `run.sh`; resumable; `node:test` for pure helpers;
  drawing is checked by running it.
- Repo-wide: pinned images, no new package dependency (video is encoded by ComfyUI's own nodes).

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `docs/shattered-maps/room-video-trials.md` | new | - | Licences, model files, methods, measurements, decisions | 1-4 |
| `docs/shattered-maps/.ai-context` | file list | - | Entry for the new doc | 1 |
| `Shattered-AI/assets/comfyui/models/**` | new files | - | Video model files (not in git) | 1 |
| `Shattered-AI/doc/stack-management.md` | models section | - | Which video models are installed, or "checked, no change" | 1 |
| `eslint.config.mjs` | 13 | `const serverGlobs = [` | Add `apps/room-image-pipeline/trials/**/*.mjs` for Node globals | 2 |
| `apps/room-image-pipeline/trials/common.mjs` | 119-135 | `export async function draw(graph, file)` | Time limit as a parameter; take the output file whatever key it is under | 2 |
| `apps/room-image-pipeline/trials/video.mjs` | new | - | Pure: graph builders, graph check, output picker | 2 |
| `apps/room-image-pipeline/trials/video.test.mjs` | new | - | `node:test` | 2 |
| `apps/room-image-pipeline/trials/video-trial.mjs` | new | pattern `trial34.mjs:21-30` (`picture`) | The resumable run | 2 |
| `apps/room-image-pipeline/trials/.ai-context` | new | - | What each video script is for, how they change together | 2 |
| `apps/room-image-pipeline/trials/parallax.mjs` | new | shader at `viewer.mjs:36-51` | The 2.5D shader, shared by both pages | 3 |
| `apps/room-image-pipeline/trials/viewer.mjs` | 36-51 | `gl.FRAGMENT_SHADER` | Import the shared shader | 3 |
| `apps/room-image-pipeline/trials/compare.mjs`, `compare.test.mjs` | new | - | Comparison page and its pure builder | 3 |

`Shattered-AI/docker-compose.yml:89` already mounts the whole models folder, so new model subfolders need no compose change.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | LOCAL-05 | Scripts reach ComfyUI | Container name or `COMFYUI_URL` only; no machine address in a file | 2.S scan |
| E2 | - | A run is stopped or fails while writing | A half-written clip never counts as done | 2: run step, stop and resume |
| E3 | - | A clip takes longer than the 600 s in `common.mjs:126` | Video passes its own limit; a timeout leaves no file and the next run retries | 2: test of the limit |
| E4 | - | ComfyUI reports a video under another output key, or none | The picker finds it; none is an error naming the node | 2: test |
| E5 | - | Out of GPU memory, or another job holds the GPU | The failure and reason are recorded, the run goes on; no container is stopped | 2: test of the run record; 2 live |
| E6 | - | A source still is missing | The run stops before drawing and names the script that makes it | 2: test |
| E7 | - | A licence does not allow publishing generated clips | That model is not downloaded; the reason is written down | 1 |
| E8 | - | A download is cut short or the wrong file | SHA-256 matches the value published at the source | 1 |
| E9 | - | A node or input name differs from what the graph assumes | The graph is checked against `/object_info` before any drawing | 2: test and live check |

Classifiers not applicable: LOCAL-01 (no build flag). LOCAL-02 (no shared production config is touched). LOCAL-03 (no workspace
project: the trials folder has no `package.json`). LOCAL-04 (no local-only product feature). LOCAL-06 (no route). PRIVNAME-01 (only
the published map text is used; nothing leaves a private store). PRIVNAME-02 (nothing is moved in from another repository).

## Verification toolbox

- Tests: `node --test apps/room-image-pipeline/trials/*.test.mjs`
- Lint: `pnpm exec eslint apps/room-image-pipeline/trials eslint.config.mjs`, then `pnpm lint`
- Build and typecheck: none; no package and no TypeScript is touched.
- Coverage: `node --test --experimental-test-coverage apps/room-image-pipeline/trials/*.test.mjs`
- Live: `bash apps/room-image-pipeline/trials/run.sh video-trial.mjs` (owner's go: uses the GPU)
- Docs: `node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-27_room-short-video`. It currently lists docs that only share the
  name `common.mjs` with the trial helper; record those as unrelated.
- UI: Playwright through `C:/Projects/Shattered-AI/tools/browser-test` on the generated page file.

## Phases

### [x] Phase 1 — Licences and models
Goal:        the candidate video models are licensed for this use, approved by the owner and visible to ComfyUI
Depends on:  nothing
Workflow:    none

Work
- [x] 1.1 Read at source the licences of Wan 2.2 and LTX-2.5 and of their text encoders and VAEs; record in
      `room-video-trials.md`: licence, whether generated clips may be published, limits (E7)
- [x] 1.2 (amended: see A1) List for each allowed model the files that fit 16 GB, from its official ComfyUI release: name, folder, source, size,
      SHA-256. Show the list to the owner and wait for approval
- [x] 1.3 (amended: see A1) Download the approved files into `Shattered-AI/assets/comfyui/models/` from the host; check each hash (E8)
- [x] 1.4 Confirm ComfyUI lists them (`/object_info` loader choices, from a container on its network)
- [x] 1.5 Tests: None - downloads and a document; the hash check is the check
- [x] 1.6 Docs: `room-video-trials.md` created; `docs/shattered-maps/.ai-context`; `Shattered-AI/doc/stack-management.md`

Sign-off
- [x] 1.S (2026-12-27) Exit gate recorded: hashes, loader choices, doc-impact check

State on exit: models installed; nothing draws with them yet

### [ ] Phase 2 — Generated clips
Goal:        a resumable run makes clips from existing room stills with each approved model and records what each cost
Depends on:  Phase 1
Workflow:    none

Work
- [x] 2.1 `eslint.config.mjs:13`: add the trials folder to `serverGlobs`. The folder fails lint today (38 `no-undef` errors for
      `process` and `console`), so this has to come first
- [x] 2.2 `common.mjs:119`: `draw(graph, file, { timeoutMs })`, default unchanged at 600 s; the output is picked by the helper
      of 2.3 in place of `outputs.images` (line 130)
- [x] 2.3 (amended: see A1, A2) `video.mjs`: `wanGraph` and `ltxGraph` (image to video, and a loop variant with the same still as first and last frame
      where the model has a node for it), `checkGraph(graph, objectInfo)`, `pickOutput(entry)`. Core nodes only
- [x] 2.4 `video-trial.mjs`: the room stills in `output/flux3/room-*.png` (or another folder given as an argument); about 5 s per
      clip, 640 px wide, one motion prompt built from the room text ("still camera, gentle movement of what the room names");
      written as `.part` then renamed; a `runs.json` record per clip with model, method, seed, seconds, bytes and any error
- [x] 2.5 Tests (`video.test.mjs`): every graph link points at a node; model names match the files of 1.2; frame count and size
      fit each model's steps; the loop variant uses one still twice; a missing node or input is reported (E9); output under
      `images`, under another key, and absent (E4); the time limit is honoured with a fake fetch and clock (E3); a failed clip is
      recorded and the next one still runs (E5); a missing still stops with the script name (E6)
- [ ] 2.6 Live: owner's go; check the graphs against `/object_info`; one room per model first, then the set; stop it once and
      start it again (E2, E5)
- [x] 2.7 Docs and indexes: methods and how to run them in `room-video-trials.md`; trials `.ai-context`

Sign-off
- [ ] 2.S Exit gate recorded: lint · tests · coverage of `video.mjs` · live run · address scan (E1) · doc-impact

State on exit: clips on disk under the git-ignored `output/video/`; not compared yet

### [ ] Phase 3 — Comparison with parallax
Goal:        one page shows, per room, the still, the parallax view and each clip at web and mobile sizes, with cost figures
Depends on:  Phase 2
Workflow:    none

Work
- [ ] 3.1 `parallax.mjs`: the shader of `viewer.mjs:36-51`, exported as a string; `viewer.mjs` imports it
- [ ] 3.2 Encode each clip at 640 and 480 px wide as WebM, MP4 and animated WebP with ComfyUI's save and resize nodes (an
      encoder a node does not offer is recorded as not available); bytes added to `runs.json`
- [ ] 3.3 `compare.mjs`: `output/video/compare.html`; muted looping clips, parallax beside them, a reduced-motion toggle, sound
      unmute where a clip has sound, a table of seconds and bytes, and totals for a given number of rooms
- [ ] 3.4 Tests (`compare.test.mjs`): the table and totals from fixture records, an errored clip shown as failed, room text
      escaped in the page
- [ ] 3.5 UI check: open the page, `screenshots/incremental/phase-03_compare.png`; run `viewer.mjs` again and see the parallax
      still works
- [ ] 3.6 Docs and indexes: measurements table; what delivery would need for each format (the content policy has no `media-src`,
      `deploy/nginx/includes/security-headers-scripting.conf:33`)

Sign-off
- [ ] 3.S Exit gate recorded: lint · tests · coverage · UI check · doc-impact

State on exit: the owner can judge both kinds of motion side by side

### [ ] Phase 4 — Decisions and what follows
Goal:        motion, rooms and sound are decided and the work that follows is written down
Depends on:  Phase 3
Workflow:    none

Work
- [ ] 4.1 Owner looks at the page and picks the motion (clips, parallax, both or neither), model, rooms and sound; recorded in
      `scope.md` and `room-video-trials.md`
- [ ] 4.2 From the picks, a plan amendment with the product phases (`/tech-plan` again), or closure with the reason. What the
      still image item's contract must carry (a video kind, or a depth map) is added to that item's plan as an amendment, with
      the owner's approval
- [ ] 4.3 Tests: None - decisions and documents
- [ ] 4.4 Full checks: tests with coverage, `pnpm lint`, doc-impact at 0 unresolved
- [ ] 4.5 Docs: `room-video-trials.md` final, so the choice can be revisited; end-user doc: no user-visible effect

Sign-off
- [ ] 4.S Exit gate recorded

State on exit: decisions made; product code not started

## Risks and rollback

- **A model may not run or fit:** ComfyUI has the nodes (`WanImageToVideo`, `Wan22ImageToVideoLatent`, `LTXVImgToVideo`,
  `SaveVideo`, `SaveWEBM` seen in the running container), but no video has been made on this machine.
- **Licences** may rule a candidate out in Phase 1.
- **One GPU:** video runs compete with the image trials and the local models.
- **Source stills may change** when the still item settles its model and style; the trials then run again on the new ones.
- **Rollback:** delete the new scripts, revert the `eslint.config.mjs` and `common.mjs` edits, remove the model files.

## Plan amendments

- **A1 (2026-12-27, Phases 1-3, approved by user):** of the download options the owner chose **Wan 2.2 TI2V 5B only**. Wan 14B and
  LTX-2.5 are not downloaded. So 2.3 builds `wanGraph` only (no `ltxGraph`), no clip has sound (3.3 needs no unmute, and the sound
  question of 4.1 passes to the ambient sound item). Either model can be added later from the tables in `room-video-trials.md`.
- **A2 (2026-12-27, Phase 2, minor):** ComfyUI has no first-and-last-frame node for the 5B model (only
  `Wan22ImageToVideoLatent`, one start image), so there is no loop variant. Sizes must be multiples of 32: clips are 640x352.
  `run.sh` now passes arguments on to the script (not in the Edit map).

- **A3 (2026-12-27, Phase 2, asked by user):** add Wan 2.1 T2V 1.3B (text only, 832x480, 16 fps) as a second model on the Market
  Square (`wan21Graph`, `--model 1.3b`), with its two files (Apache-2.0, hashes checked). The 5B default size becomes
  1280x704, since 640x352 came out broken.

- **A4 (2026-12-28, Phase 2, asked by user):** the 1.3B model is removed from the trial ("it's awful"); Wan 2.2 I2V 14B fp8
  is added to try the size up from 5B (`wan14Graph`, `--model 14b`, 832x480, 16 fps). Amends A1 and replaces A3.

## Progress log

- 2026-12-27: plan written.
- 2026-12-27: implementation started (moved to active).
- 2026-12-27: Phase 1 done: Wan 5B files downloaded, hashes match, ComfyUI lists them. Deviation: A1. `Shattered-AI/doc/stack-management.md` has no model list: no change.

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The decisions and measurements are in `docs/shattered-maps/room-video-trials.md`
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
- 2026-12-27: owner likes the Wan 5B clip of the Market Square (1280x704). Owner asked for the same test with Wan 2.1 1.3B and for both as a choice in Shattered Story (plan there: `.ai-plans/20261227-2345-story-video-two-renderers.md`).
