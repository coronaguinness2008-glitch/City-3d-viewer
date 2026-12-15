#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
binary="$(mktemp "${TMPDIR:-/tmp}/city-test.XXXXXXXX")"
trap 'rm -f "$binary"' EXIT
flags=(-std=c++17 -Wall -Wextra -O3)
if [[ "${SANITIZE:-0}" == 1 ]]; then
  flags+=(-O1 -g -fsanitize=address,undefined -fno-omit-frame-pointer)
fi
"${CXX:-g++}" "${flags[@]}" -Isrc tests/check.cpp src/*.cpp -o "$binary"
"$binary"
