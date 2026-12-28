#!/usr/bin/env bash
# Phase 1 listening trial. Needs the image built from Shattered-AI/moss-sound (docker build -t moss-sound:trial).
# Draws only while the GPU is idle; nothing else is stopped. Usage: bash run-audio.sh sa3|moss|finish
set -e
HERE="$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)"
MODEL="${MOSS_MODEL_DIR:-$HERE/../../../../../Shattered-AI/assets/comfyui/models/moss-soundeffect}"

idle() {
  local used busy
  IFS=', ' read -r used busy <<<"$(nvidia-smi --query-gpu=memory.used,utilization.gpu --format=csv,noheader,nounits)"
  echo "GPU: ${used} MiB used, ${busy}% busy"
  [ "$busy" -lt 60 ] && [ "$used" -lt "$1" ]
}

moss() { MSYS_NO_PATHCONV=1 docker run --rm --network none "$@"; }

case "$1" in
  sa3)
    idle 14500 || { echo "GPU is in use: not starting"; exit 3; }
    bash "$HERE/../run.sh" audio/sa3.mjs
    ;;
  moss)
    idle 4000 || { echo "GPU is in use: not starting"; exit 3; }
    moss --gpus all -v "$HERE/..:/trials" -v "$MODEL:/model:ro" moss-sound:trial python /trials/audio/moss.py
    ;;
  finish)
    moss -v "$HERE/..:/trials" moss-sound:trial python /trials/audio/finish.py
    ;;
  *) echo "usage: bash run-audio.sh sa3|moss|finish"; exit 2 ;;
esac
