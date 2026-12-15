#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
movie=video/output/metropolis_breakdown.mp4
tag=video-latest
test -s "$movie"
title='Procedural Metropolis — 60-second rendering breakdown'
notes="${ASPECT} · ${QUALITY} · ${FPS} fps · H.264

[Download the MP4](https://github.com/${GITHUB_REPOSITORY}/releases/download/$tag/metropolis_breakdown.mp4)

[Source for this render](https://github.com/${GITHUB_REPOSITORY}/tree/${GITHUB_SHA})"
if gh release view "$tag" >/dev/null 2>&1; then
  gh release upload "$tag" "$movie" --clobber
  gh release edit "$tag" --title "$title" --notes "$notes"
else
  gh release create "$tag" "$movie" --target "$GITHUB_SHA" --title "$title" --notes "$notes"
fi
gh release view "$tag" --json url,assets --jq '.url, (.assets[] | select(.name=="metropolis_breakdown.mp4") | .url)' | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
