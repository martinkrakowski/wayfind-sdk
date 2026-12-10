#!/usr/bin/env bash
# Runs the visual suite inside the pinned Playwright image. Goldens are generated and compared only here.
#   npm run test:visual:docker                     compare against the committed goldens
#   npm run test:visual:update                     rewrite goldens, then look at every changed image
# Extra arguments go to `playwright test`, e.g. -g "G02".
set -euo pipefail
cd "$(dirname "$0")/.."
# linux/amd64 always, so a golden made on an Apple-silicon laptop matches one made on a CI runner.
PLATFORM="linux/amd64"
IMAGE="wayfind-visual:1.65.2"
# One named volume holds the container's node_modules; set another name to keep two checkouts apart.
VOLUME="${WAYFIND_VISUAL_VOLUME:-wayfind-visual-node-modules}"
docker build -q --platform "$PLATFORM" -t "$IMAGE" -f tests/visual/Dockerfile tests/visual >/dev/null
# CI sets WAYFIND_VISUAL_NPM_CACHE to a host folder so the container's npm download cache survives between runs.
CACHE_ARGS=()
if [[ -n "${WAYFIND_VISUAL_NPM_CACHE:-}" ]]; then
  mkdir -p "$WAYFIND_VISUAL_NPM_CACHE"
  CACHE_ARGS=(-v "$WAYFIND_VISUAL_NPM_CACHE":/home/pwuser/.npm)
fi
exec docker run --rm --ipc=host --platform "$PLATFORM" \
  ${CACHE_ARGS[@]+"${CACHE_ARGS[@]}"} \
  -v "$PWD":/work \
  -v "$VOLUME":/work/node_modules \
  -e WAYFIND_VISUAL_PORT \
  -w /work \
  "$IMAGE" "$@"
