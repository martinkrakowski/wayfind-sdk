# 2a. SDK briefs (save as `docs/briefs/app-support.md` in wayfind-sdk)

> **Naming rule.** Never name a commercial indoor-maps vendor in code, comments, docs, tests, commit messages or branch names. `npm run check:names` and the CI commit-message scan must pass.

Acceptance for every S-brief: `npm ci && npm run check`.

| Id | Title | Size | Needed by |
|---|---|---|---|
| S1 | Packed packages: build, pack, smoke test | S | The downstream app's first brief (hard) |
| S2 | Map view pass-through and hover filter | S | The downstream app's map brief (soft) |
| S3 | `rank` reports transfer time and level changes | S | Removes a downstream workaround (soft) |

## S1. Packed packages: build, pack, smoke test

**Goal.** A consumer can install `core`, `fixtures`, `maplibre` and `react` from `npm pack` tarballs, with no registry copy, and they work in plain Node and in a bundler. Today every test and the example resolve package names to `src`, so `dist` is unproven.

**Files**
- `scripts/pack.mjs`: runs the build, then `npm pack --pack-destination artifacts/` for the four packages, then writes `artifacts/manifest.json` (`commit`, `dirty`, and per package `name`, `file`, `sha256`).
- `scripts/smoke-dist.mjs`: plain Node ESM, no aliases, imports by package name.
- `scripts/test/pack.test.ts`: unit tests for the manifest and file-list helpers.
- `package.json`: scripts `pack` and `check:dist`; add `check:dist` to `check` after `build`.
- `packages/*/package.json` for the four packages: ensure `LICENSE` ships; `fixtures` also ships `LICENSE-DATA`.
- `.gitignore`: `artifacts/`.
- `docs/getting-started.md`: a short "Install from tarballs before the first release" section.

**Behaviour rules**
- `smoke-dist.mjs` parses `greenfieldCommons`, routes North Entrance to the east anchor with and without `accessible`, builds manoeuvres, and imports `maplibre`, `maplibre/testing` and `react` without error.
- Each tarball must contain `dist/index.js`, `dist/index.d.ts` and `LICENSE`; `fixtures` must contain `dist/greenfield-commons/venue.json`.
- Keep versions at `0.0.0`. Do not stamp prerelease versions: the packages depend on each other with `"*"`, which never matches a prerelease.
- `pack.mjs` exits non-zero on a dirty tree unless `--allow-dirty`, and records `dirty: true` when allowed.
- No new runtime dependencies. Size budgets unchanged.

**Named tests**
- `pack: manifest lists four packages with sha256 and the commit`
- `pack: refuses a dirty tree without --allow-dirty`
- `pack: every tarball contains dist/index.js, dist/index.d.ts and LICENSE`
- `pack: the fixtures tarball contains the Greenfield Commons venue json`

**Acceptance**
```
npm run check
npm run pack && cat artifacts/manifest.json
```

**Out of scope.** Publishing, versioning policy, provenance, the CLI and adapter packages.

## S2. Map view pass-through and hover filter

**Goal.** An app using `VenueMapView` can set every attach option, and can limit hover to the spaces it treats as tappable.

**Files**
- `packages/maplibre/src/types.ts`: `hover?: boolean | ((space: Space) => boolean)`.
- `packages/maplibre/src/controller.ts`: apply the predicate in the move handler; the cursor is `pointer` only over a space that passes.
- `packages/react/src/venue-map-view.tsx`: new prop `attachOptions?: Pick<AttachVenueOptions, 'hover' | 'labelMinZoom' | 'labelLocales'>`, read when the venue is attached.
- `docs/maplibre.md`, `packages/react/README.md`.
- Tests in `packages/maplibre/test` and `packages/react/test`.

**Behaviour rules**
- `hover: true` and `hover: false` behave as today. Omitted means `true`.
- Clicks are unchanged: every space under the pointer is still reported.
- Later changes to `attachOptions` are ignored, as for `theme` and `labels`.

**Named tests**
- `controller: a hover predicate limits hover state and the pointer cursor`
- `controller: hover false registers no move listener`
- `VenueMapView: attachOptions reach attachVenue`
- `VenueMapView: a later attachOptions change does not re-attach`

**Out of scope.** Label collision, keyboard focus, any polish-brief work.

## S3. `rank` reports transfer time and level changes

**Goal.** A consumer can turn a ranked target into walking time at its own pace, and can tell a same-level target from one a floor away.

**Files:** `packages/core/src/types.ts`, `packages/core/src/router.ts`, `docs/routing.md`, `packages/core/test/router*.test.ts`.

**API**
```ts
export interface RankedTarget {
  readonly target: FeatureId; readonly distanceM: number; readonly durationS: number;
  /** Seconds spent on connectors. */ readonly transferS: number;
  /** Connector hops; a connector spanning several levels counts once. */ readonly levelChanges: number;
}
```

**Behaviour rules.** Sort order unchanged. `transferS` is the sum of connector arc costs on the chosen path. Route types are not changed (`exitVia.durationS` already carries this for a route).

**Named tests**
- `rank: a same-level target has transferS 0 and levelChanges 0`
- `rank: a target two levels away by one elevator has levelChanges 1`
- `rank: transferS equals durationS minus walking time when costFactor is 1`

**Out of scope.** Changes to `Route`, `RouteLeg` or the adapter contract.

---

