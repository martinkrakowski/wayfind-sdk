# Contributing

## Setup

Node 20 or newer (`.nvmrc` pins 22). Then:

```
npm ci
npm run check
```

`npm run check` runs lint, typecheck, tests, build, the forbidden-names check and the package boundary check. CI runs the same on Node 20 and 22 for every push and pull request.

## Visual tests

`npm run test:visual` runs the numeric colour and geometry assertions on any machine with Chromium (software GL). The golden screenshots in `tests/visual/__screenshots__` are generated and compared only inside the pinned Playwright container, so rasterisation is identical everywhere: `npm run test:visual:docker` compares, `npm run test:visual:update` rewrites. Look at every changed image before committing it. Outside the container the golden tests skip themselves and cannot update anything. The container is `linux/amd64`, so on Apple silicon it runs emulated and takes a couple of minutes. The Docker image tag and the `@playwright/test` version must stay equal (`tests/visual/Dockerfile`).

## Conventions

- Positions are `[lng, lat]` (WGS84). Units are in field names: `distanceM`, `durationS`, `bearingDeg`.
- ESM only. Relative imports end in `.js`.
- `@wayfind-sdk/core` has no runtime dependencies and imports nothing but relative paths and `geojson` types. `npm run check:boundaries` enforces this.
- The design briefs in `docs/briefs/` are the source of truth for package layout and shared types.

## Names

Never name a commercial indoor-maps vendor in code, comments, docs, tests, commit messages or branch names; write "a commercial indoor-maps SDK" if you must refer to one. `npm run check:names` scans every tracked file, and CI scans commit messages. The denylist stores only salted hashes; maintainers add a term with `WAYFIND_FORBIDDEN_TERMS=<comma-separated terms> node scripts/check-forbidden-terms.mjs add`. Never write a term into a file.

## Pull requests

Describe What, Proof, Hard to undo, Assumptions and Challenge this.
