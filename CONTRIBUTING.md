# Contributing

## Setup

Node 20 or newer (`.nvmrc` pins 22). Then:

```
npm ci
npm run check
```

`npm run check` runs lint, typecheck, tests, build, the forbidden-names check and the package boundary check. CI runs the same on Node 20 and 22 for every push and pull request.

## Conventions

- Positions are `[lng, lat]` (WGS84). Units are in field names: `distanceM`, `durationS`, `bearingDeg`.
- ESM only. Relative imports end in `.js`.
- `@wayfind-sdk/core` has no runtime dependencies and imports nothing but relative paths and `geojson` types. `npm run check:boundaries` enforces this.
- The design briefs in `docs/briefs/` are the source of truth for package layout and shared types.

## Names

Never name a commercial indoor-maps vendor in code, comments, docs, tests, commit messages or branch names; write "a commercial indoor-maps SDK" if you must refer to one. `npm run check:names` scans every tracked file, and CI scans commit messages. The denylist stores only salted hashes; maintainers add a term with `WAYFIND_FORBIDDEN_TERMS=<comma-separated terms> node scripts/check-forbidden-terms.mjs add`. Never write a term into a file.

## Pull requests

Describe What, Proof, Hard to undo, Assumptions and Challenge this.
