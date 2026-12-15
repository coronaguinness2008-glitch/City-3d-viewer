#!/usr/bin/env bash
set -eo pipefail
cd "$(dirname "$0")"
if ! command -v em++ >/dev/null; then
  for sdk in "${EMSDK:-/opt/emsdk}" /opt/emsdk /workspace/emsdk "$HOME/emsdk"; do
    if [[ -f "$sdk/emsdk_env.sh" ]]; then
      source "$sdk/emsdk_env.sh"
      break
    fi
  done
fi
if ! command -v em++ >/dev/null; then
  echo 'Emscripten is required. Activate emsdk or set EMSDK to its directory.' >&2
  exit 1
fi
out=../web/public/wasm
mkdir -p "$out"
em++ src/*.cpp -std=c++17 -O3 -flto -msimd128 -Wall -Wextra --no-entry \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sALLOW_MEMORY_GROWTH=1 -sENVIRONMENT=web,worker \
  -sEXPORTED_RUNTIME_METHODS="['HEAPF32','HEAPU32','HEAPU8']" \
  -o "$out/city_core.js"
