#!/usr/bin/env bash
# Runs a trial script in a throwaway Node container on ComfyUI's private network: bash run.sh flux3-rooms.mjs [arguments of the script]
set -e
HERE="$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)"
MAP_DIR="${WORLD_MAP_DIR:-$HERE/../../../../DSL/Server/Server.Web.Public/wwwroot/data/world-map}"
MSYS_NO_PATHCONV=1 exec docker run --rm --network shattered-ai_private -v "$HERE:/trials" -v "$MAP_DIR:/map:ro" -e WORLD_MAP_DIR=/map \
  node:26.12.1-alpine3.24@sha256:40cd011b55415bc894e45b02fdd5a5dfde056921b7d23a64c74f80497af48797 node "/trials/$1" "${@:2}"
