# Room images: trial results

Trials behind the choice of model, style, continuity method and 360 method (plan item `2026-12-27_room-image-pipeline-and-viewer`,
Phase 2). The scripts are in `apps/room-image-pipeline/trials/`; their pictures are written to `trials/output/`, which git ignores.

Z-Image Turbo and FLUX.2 klein were removed from the machine on 2026-12-28. The scripts that drew with them (`models.mjs`,
`round2.mjs`, `round3.mjs`, `group*.mjs`, `trial34.mjs`) were deleted and are in git history; where they are named below,
the text records what was seen then.

## Running a trial

ComfyUI publishes no port, and the gateway in front of it wants TLS and an API key, so a trial runs in a throwaway Node container on
ComfyUI's private Docker network. The Shattered-AI stack must be up.

```bash
bash apps/room-image-pipeline/trials/run.sh flux3-rooms.mjs
```

It reads the DSL repository's published map (`WORLD_MAP_DIR` overrides the folder) and writes its pictures under `trials/output/`.

## 2.2 Model and style

Six connected rooms in each of Althainia, Arkane and Verminasia, one shared style paragraph, the
room's title and description, fixed seeds, 1344x768.

| | Z-Image Turbo (8 steps) | FLUX.2 klein 4B fp8 (4 steps) |
|---|---|---|
| Look | Bright, loose brushwork, closer to post-impressionism than to fantasy game art | Detailed, dramatic light, closer to fantasy game art |
| Follows the description | Well | Well |
| Faults seen | Some modern intrusions (road markings, a bus), one picture with white side bars | Lettering on many signs, mostly garbled; some road markings |

Both take "Street" in a title as a modern street unless the prompt says otherwise. A description or title that names a shop invites
lettering. Neither fault can be removed with a negative prompt, because both models run at guidance 1.

### Round 2: darker wording, no lettering

The owner's answer to round 1: no model yet; darker and grittier; no lettering on signs. `trials/round2.mjs` changes the style
paragraph, asks for carved picture signboards, and writes "lane" for "street" in descriptions.

| Asked for | Result |
|---|---|
| Darker, grittier | Yes, in both models. Z-Image is painterly with orange torchlight; klein is muted and detailed under grey cloud |
| No modern roads | Yes |
| No lettering | No. Both models still write on signs, often the room or city name |

The style paragraph also controls too much of the scene: cobbles, hand carts and torches appear in nearly every picture,
including indoor rooms. Naming signboards at all, even unlettered ones, appears to invite them. A further wording should
keep the style to mood, light and paint, and leave the things in the scene to the room's description.

The owner then leaned to FLUX.2 klein and asked for a theme per kingdom and environment (`trials/round3.mjs`, 53 rooms).

| Seen in round 3 | Detail |
|---|---|
| Themes | Each kingdom and environment reads differently, in both models |
| Theme overrides the room | Where the theme names a building, a person or weather, it can replace the room: tower interiors drawn as the tower from outside, a sorceress in most klein jungle rooms, snow in a cavern corridor |
| False signatures | klein often paints a made-up signature or logo in a lower corner; some signs still carry lettering |
| Z-Image | Looser, with speckled paint that reads as noise in foliage and crowds |

A theme should hold only materials, colours and the look of the people. Buildings and weather belong to the room, and weather
only to outdoor rooms.

**Pick: FLUX.2 klein** (owner, 2026-12-27), with a theme per kingdom and environment. Each image is kept full size, with WebP
copies sized for the web client and the mobile viewer.

## Reference pictures (bears on 2.3)

FLUX.2 klein takes reference pictures. With eight character references at once (`trials/group.mjs`), about half the figures kept
their likeness and the rest borrowed hair, beard or clothing from one another. Repairing one figure at a time by handing klein
the finished picture and one reference (`trials/group-fix.mjs`) made it worse: it repainted figures it was told to keep. Expect
a few references at most to stay distinct.

What kept every likeness (`trials/group2.mjs`): draw each character alone, one reference each, with the same wording for the
room and the dress, then join the panels with feathered edges. Asking klein to blend the joined panels into one picture
(`trials/group2-blend.mjs`) swapped faces and duplicated people, so a finished picture cannot be passed through it for polish.

## 2.3 Continuity: exit peeks

`trials/trial34.mjs` (resumable: a picture already on disk is not drawn again) draws five connected city rooms and, for each
exit, the view that way three ways. Each peek is its own picture.

| Method | Same place as the room | Destination recognisable |
|---|---|---|
| A: words only | No: new buildings every time | Yes, strongly |
| B: the room's own picture as reference | Yes | Sometimes (a tree in a square, a flight of steps) |
| C: the room's and the neighbour's pictures | Yes | Rarely: it copies the room and drops the destination |

Peeks into shops failed with all three: the wording assumes a way leading outdoors. Indoor destinations need their own
wording (a doorway seen from outside). No pick yet.

## 2.4 360 and 2.5D

`trials/viewer.mjs` writes `output/trial34/viewer.html`, a self-contained page to open in a browser.

| Method | Result |
|---|---|
| 360 as one wide panorama from klein (2048x1024, about 8 s) | Looks like a real turn; the two ends meet in a visible line that needs repair |
| 2.5D: depth map of the still picture (MoGe-2, about 2 s) and a parallax shader | Works on any existing picture; thin edges show around near figures at higher strength |
| 360 as four or six facing views | Not judged: separately drawn views do not join |
| 3D mesh (MoGe point map, or the splat and mesh nodes) | Not tried |

MoGe-2 is `geometry_estimation/moge_2_vitl_normal_fp16.safetensors` (631 MB, from `Comfy-Org/MoGe` on Hugging Face).

## Keeping masters on GitHub (to be agreed before Phase 5)

GitHub recommends a repository stay ideally under 1 GB and strongly under 5 GB (10 GB on disk at most), blocks files over
100 MB and pushes over 2 GB. Release assets have no stated total size limit, so per-area archives attached to releases avoid
both the repository size and the history growth of redraws. The alternative is several repositories, one per group of areas,
each kept under 5 GB, with a manifest saying which holds what.

## FLUX.3 klein against FLUX.2 klein

`trials/flux3.mjs`: the distilled FLUX.3 klein (int8, 16 steps), graph after ComfyUI's official editing template, with the
same prompts, seeds and reference pictures as the FLUX.2 runs. Weights are gated (FLUX Kommunity License).

| | Result against FLUX.2 klein |
|---|---|
| Rooms | No invented signatures or logos in eight rooms; names on shop signs spelled correctly; looks more like oil paint |
| Indoor rooms | Not better: a shop was drawn as a walled courtyard. The wording still needs to say a room is indoors |
| Eight references at once | Much better: one take had all eight distinct and recognisable, the other repeated one person |
| Exit peeks | Better with this room as reference (B); with both rooms (C) it still mostly redraws the current room |
| Prompt rewriter | No gain: adds things the room does not name, and costs time. Leave it off, as ComfyUI's template does |
| Time | About 8 s a room (FLUX.2 4-6 s), 16-28 s with one or two references (8-14 s) |

**Pick: FLUX.3 klein, rewriter off** (owner, 2026-12-27). Replaces the FLUX.2 klein pick above.

### 360 and 2.5D with FLUX.3 klein

`trials/flux3.mjs` also draws two panoramas (2048x1024) and five rooms with depth maps; `viewer.mjs` lists them first.
The join line is still there. One of the two panoramas came out with modern things in it (a bicycle, a man in a modern
coat), so a panorama needs looking at before approval, the same as a still.

### Yellow specks (owner, 2026-12-27)

`trials/flux3-specks.mjs` redraws panorama take 1 with the same seed, one change each; results in `output/flux3/specks/`.
The specks are in the model's own output and come from the style wording. One scene and seed only.

| Change | Specks |
|---|---|
| "blue and gold cloth" to "blue cloth" | No change |
| 32 steps instead of 16 | Slightly fewer, twice the time |
| Without "visible brushwork" and "Gritty" | Fewer |
| "oil painting with smooth blended glazes and clean even surfaces" | Far fewer, still looks painted (suggested) |
| "digital matte painting with smooth, clean, even surfaces" | Gone, but reads as a 3D render |

### Redrawn demo: Might and Magic style, not oil (owner, 2026-12-27; awaiting the owner's look)

`trials/mm.mjs` redraws the whole demo into `output/mm/`; `node viewer.mjs mm` then `node share.mjs mm` build
`output/mm/viewer.html` and `output/share-mm/`. No "oil painting" or "brushwork" wording, so no specks were seen.

The prompt is: style, then the place's look, then the setting with its people, then the room's description. What this
means for `prompt.ts`:

- Each town names its own people, or the squares come out empty.
- Indoor and underground rooms must be said to be so (hand-marked in the trial; the pipeline needs its own way).
- A sentence about shop signs, said outside a town, hangs signs in forests and caves.
- A tower's outdoor look, used for a room inside it, draws the tower into the room.
- Lettering is fine when spelled correctly (owner, 2026-12-27). A name left inside the description came out misspelled
  in several pictures. Quoting the exact sign text and saying there is no other writing mostly fixes it, and a few
  pictures still needed a new seed. So `prompt.ts` needs the sign names of a room as data, and approval must check
  spelling.

## Sharing trial pictures

`trials/share.mjs`, after `viewer.mjs` and the scratchpad resize step, leaves `output/share/` (open `index.html`): web-size
WebP copies (640 px, about 47 KB each; 360 copies 2048 px, 240-280 KB). The resize step is not a committed script; the
pipeline's own web copies (Phase 4) replace it.
