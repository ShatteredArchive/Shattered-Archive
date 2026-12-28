"""Phase 1 trial (throwaway): draws every sound in prompts.json with MOSS-SoundEffect 2.0. Run with run-audio.sh."""
import json
import pathlib
import time

import soundfile as sf
import torch
from moss_soundeffect_v2 import MossSoundEffectPipeline

HERE = pathlib.Path(__file__).parent
OUT = HERE.parent / "output" / "audio" / "raw" / "moss"

spec = json.loads((HERE / "prompts.json").read_text(encoding="utf-8"))
ROOMS = HERE.parent / "output" / "audio" / "room-prompts.json"
if ROOMS.exists():
    spec["sounds"] += json.loads(ROOMS.read_text(encoding="utf-8"))["sounds"]
pipe = MossSoundEffectPipeline.from_pretrained("/model", torch_dtype=torch.bfloat16, device="cuda")
OUT.mkdir(parents=True, exist_ok=True)
for sound in spec["sounds"]:
    if (OUT / f"{sound['id']}.wav").exists():  # a stopped run continues where it was
        continue
    started = time.time()
    torch.manual_seed(spec["seed"])
    audio = pipe(prompt=sound["prompt"], seconds=sound["seconds"], num_inference_steps=100, cfg_scale=4.0)
    wave = audio.detach().float().cpu()
    wave = wave.reshape(-1, wave.shape[-1]).T.numpy()  # frames by channels; save_audio would need FFmpeg
    sf.write(OUT / f"{sound['id']}.wav", wave, pipe.sample_rate if hasattr(pipe, "sample_rate") else 48000)
    print(sound["id"], f"{time.time() - started:.1f}s", f"peak {torch.cuda.max_memory_allocated() / 2**30:.1f} GiB", flush=True)
