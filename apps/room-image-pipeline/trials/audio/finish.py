"""Phase 1 trial (throwaway): loop seam, loudness and encoding of the raw sounds, plus the listening page."""
import html
import json
import pathlib

import numpy as np
import soundfile as sf

HERE = pathlib.Path(__file__).parent
AUDIO = HERE.parent / "output" / "audio"
FADE_S = 2.0
TARGET_RMS = {"bed": 0.06, "layer": 0.04, "shot": 0.09, "event": 0.09}
FORMATS = {"ogg": ("OGG", "OPUS"), "mp3": ("MP3", "MPEG_LAYER_III")}


def seam(x, rate):
    """Folds the last FADE_S into the first, so the end runs into the start."""
    n = min(int(FADE_S * rate), len(x) // 4)
    t = np.linspace(0, np.pi / 2, n)[:, None]
    body = x[n:].copy()
    body[-n:] = body[-n:] * np.cos(t) + x[:n] * np.sin(t)
    return body


def level(x, target):
    rms = float(np.sqrt(np.mean(x**2))) or 1.0
    y = x * (target / rms)
    peak = float(np.max(np.abs(y))) or 1.0
    return y * min(1.0, 0.97 / peak)


spec = json.loads((HERE / "prompts.json").read_text(encoding="utf-8"))
ROOMS = HERE.parent / "output" / "audio" / "room-prompts.json"
if ROOMS.exists():
    spec["sounds"] += json.loads(ROOMS.read_text(encoding="utf-8"))["sounds"]
rows, sizes = [], {}
for sound in spec["sounds"]:
    cells = []
    for model, ext in (("sa3", "flac"), ("moss", "wav")):
        raw = AUDIO / "raw" / model / f"{sound['id']}.{ext}"
        if not raw.exists():
            cells.append("<td>not made</td>")
            continue
        x, rate = sf.read(raw, always_2d=True)
        loops = sound["category"] in ("bed", "layer")
        y = level(seam(x, rate) if loops else x, TARGET_RMS[sound["category"]])
        if rate != 48000:  # Opus takes 48 kHz only
            at = np.arange(0, len(y), rate / 48000)
            y = np.stack([np.interp(at, np.arange(len(y)), y[:, c]) for c in range(y.shape[1])], axis=1)
        players = []
        for suffix, (fmt, subtype) in FORMATS.items():
            out = AUDIO / "done" / model / f"{sound['id']}.{suffix}"
            out.parent.mkdir(parents=True, exist_ok=True)
            sf.write(out, y, 48000, format=fmt, subtype=subtype)
            sizes[f"{model}/{sound['id']}.{suffix}"] = out.stat().st_size
        players.append(f'<audio controls {"loop" if loops else ""} preload="none" src="done/{model}/{sound["id"]}.ogg"></audio>')
        kb = sizes[f"{model}/{sound['id']}.ogg"] // 1024
        players.append(f"<br><small>{rate} Hz source, {len(y) / 48000:.1f} s, {kb} KB Opus</small>")
        cells.append(f"<td>{''.join(players)}</td>")
    rows.append(f"<tr><th>{sound['id']}<br><small>{html.escape(sound['prompt'])}</small></th>{''.join(cells)}</tr>")

page = (
    "<!doctype html><meta charset=utf-8><title>Room sound trials</title>"
    "<style>body{font:14px sans-serif;background:#111;color:#ddd}td,th{border:1px solid #444;padding:6px;vertical-align:top;"
    "text-align:left}th{max-width:22em}audio{width:22em}</style><h1>Room sound trials</h1>"
    "<p>Beds and layers loop: listen across the join.</p><table><tr><th>Sound</th><th>Stable Audio 3 small SFX</th>"
    f"<th>MOSS-SoundEffect 2.0</th></tr>{''.join(rows)}</table>"
)
(AUDIO / "listen.html").write_text(page, encoding="utf-8")
(AUDIO / "sizes.json").write_text(json.dumps(sizes, indent=1), encoding="utf-8")
print(len(sizes), "files;", AUDIO / "listen.html")
