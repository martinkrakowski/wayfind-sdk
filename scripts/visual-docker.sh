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
docker build -q --platform "$PLATFORM" -t "$IMAGE" -f tests/visual/Dockerfile tests/visual >/dev/null
exec docker run --rm --ipc=host --platform "$PLATFORM" \
  -v "$PWD":/work \
  -v wayfind-visual-node-modules:/work/node_modules \
  -w /work \
  "$IMAGE" "$@"
