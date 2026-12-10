# Part 3: Implementation briefs (wayfind-sdk MVP)

This part is self-contained and intended to be saved under `docs/briefs/`.

## 0. Ground rules for every brief

- **No backend, no real venue data.** Everything runs in Node and the browser from one GeoJSON object.
- **Forbidden names.** Never write the name of any commercial indoor-maps vendor in code, comments, docs, tests, commit messages or branch names. If you must refer to one, write "a commercial indoor-maps SDK". W1 adds a CI check.
- **File ownership.** Create or replace only the files your brief lists. W1 creates a stub (`export {}`) for every module and the final `index.ts` of every package, so you never edit an `index.ts`.
- **Dependencies.** Only W1 and W10 may change any `package.json` or the lockfile. If you think you need a new dependency, stop and report.
- **Shared types are frozen.** `packages/core/src/types.ts` and `packages/maplibre/src/types.ts` are written by W1 from section 2. If a type is wrong, stop and report; do not work around it locally. One exception: W6 may loosen `MapLike`.
- **Conventions.**
  - Positions are `[lng, lat]` (WGS84), as in GeoJSON. Never `{ lat, lon }`.
  - Units are in field names: `distanceM` (metres), `durationS` (seconds), `bearingDeg` (degrees clockwise from true north, in `[0, 360)`).
  - ESM only. Relative imports end in `.js` (`import { x } from './geo.js'`).
  - Core has zero runtime dependencies and compiles without the DOM lib.
- **Done means** `npm run check` passes at the repo root, plus your brief's acceptance commands.

## 1. Package layout

An **npm workspaces** monorepo. npm is chosen over pnpm because it needs no extra install step for contributors or agents, and the repo is small enough that pnpm's speed is irrelevant.

| Package | Purpose | Runtime dependencies |
|---|---|---|
| `@wayfind-sdk/core` | Types, venue parsing and validation, geometry, local router, manoeuvres, formatting | none |
| `@wayfind-sdk/fixtures` | Synthetic venue "Harbour Mall" (data licensed CC0) | none (types from core) |
| `@wayfind-sdk/maplibre` | Layers, level control, route overlay, camera helpers | core; peer `maplibre-gl` (type-only imports) |
| `@wayfind-sdk/react` | Provider, hooks, map view, route layer | core, maplibre; peers `react`, `react-dom` |
| `@wayfind-sdk/cli` | `wayfind validate`, `wayfind info` | core |
| `examples/mall` | Vite + React demo (private, not published) | all of the above |

Why separate packages:
- Core must run in Node, workers and kiosks with no DOM and no map library. A package boundary enforces that at compile time.
- `maplibre-gl` is large and optional. Server-side users and other renderers must not pay for it.
- React bindings are a thin layer that should not force React on anyone.

The scope `@wayfind-sdk` is a working name. It must be claimed on npm before the first publish; renaming is a find-and-replace. Nothing is published in the MVP.

## 2. Shared contracts

W1 writes these two files verbatim.

### 2.1 `packages/core/src/types.ts`

```ts
import type { LineString, MultiPolygon, Point, Polygon } from 'geojson';

export type LngLat = readonly [lng: number, lat: number];
export type FeatureId = string;
export type LevelId = string;
/** A plain string, or a map of BCP 47 locale tag to string. */
export type LocalizedString = string | { readonly [locale: string]: string };
export interface VenuePoint { readonly position: LngLat; readonly levelId: LevelId }

export type FeatureKind = 'level' | 'space' | 'opening' | 'occupant' | 'node' | 'edge' | 'connector';
export type SpaceCategory = 'unit' | 'walkway' | 'restroom' | 'parking' | 'nonpublic' | 'other';
export type ConnectorType = 'stairs' | 'escalator' | 'elevator' | 'ramp';
export type Ext = { readonly [key: string]: unknown };

// ---- Raw venue GeoJSON, schema 1 ----
export interface VenueMeta {
  schema: 1; id: string; name: LocalizedString;
  defaultLevelId?: LevelId; walkingSpeedMps?: number; attribution?: string;
}
export interface LevelProps { kind: 'level'; id: FeatureId; ordinal: number; name: LocalizedString; shortName: string; ext?: Ext }
export interface SpaceProps { kind: 'space'; id: FeatureId; levelId: LevelId; category: SpaceCategory; name?: LocalizedString; ext?: Ext }
export interface OpeningProps { kind: 'opening'; id: FeatureId; levelId: LevelId; spaceIds: readonly FeatureId[]; entrance?: boolean; name?: LocalizedString; ext?: Ext }
export interface OccupantProps { kind: 'occupant'; id: FeatureId; name: LocalizedString; categories: readonly string[]; spaceIds: readonly FeatureId[]; description?: LocalizedString; ext?: Ext }
export interface NodeProps { kind: 'node'; id: FeatureId; levelId: LevelId; spaceId?: FeatureId; openingId?: FeatureId }
export interface EdgeProps { kind: 'edge'; id: FeatureId; from: FeatureId; to: FeatureId; accessible?: boolean; oneway?: boolean; costFactor?: number }
export interface ConnectorProps { kind: 'connector'; id: FeatureId; type: ConnectorType; nodeIds: readonly FeatureId[]; direction?: 'both' | 'up' | 'down'; accessible?: boolean; costS?: number; name?: LocalizedString }

export interface RawFeature<G, P> { type: 'Feature'; geometry: G; properties: P }
export type VenueFeature =
  | RawFeature<Polygon, LevelProps>
  | RawFeature<Polygon | MultiPolygon, SpaceProps>
  | RawFeature<Point, OpeningProps>
  | RawFeature<null, OccupantProps>
  | RawFeature<Point, NodeProps>
  | RawFeature<LineString, EdgeProps>
  | RawFeature<null, ConnectorProps>;
export interface VenueCollection { type: 'FeatureCollection'; wayfind: VenueMeta; features: VenueFeature[] }

// ---- Parsed model ----
export interface Level { readonly kind: 'level'; readonly id: LevelId; readonly ordinal: number; readonly name: LocalizedString; readonly shortName: string; readonly geometry: Polygon; readonly ext?: Ext }
export interface Space { readonly kind: 'space'; readonly id: FeatureId; readonly levelId: LevelId; readonly category: SpaceCategory; readonly name?: LocalizedString; readonly geometry: Polygon | MultiPolygon; readonly center: LngLat; readonly ext?: Ext }
export interface Opening { readonly kind: 'opening'; readonly id: FeatureId; readonly levelId: LevelId; readonly position: LngLat; readonly spaceIds: readonly FeatureId[]; readonly entrance: boolean; readonly name?: LocalizedString; readonly ext?: Ext }
export interface Occupant { readonly kind: 'occupant'; readonly id: FeatureId; readonly name: LocalizedString; readonly categories: readonly string[]; readonly spaceIds: readonly FeatureId[]; readonly description?: LocalizedString; readonly ext?: Ext }
export interface GraphNode { readonly kind: 'node'; readonly id: FeatureId; readonly levelId: LevelId; readonly position: LngLat; readonly spaceId?: FeatureId; readonly openingId?: FeatureId }
export interface GraphEdge { readonly kind: 'edge'; readonly id: FeatureId; readonly from: FeatureId; readonly to: FeatureId; readonly coordinates: readonly LngLat[]; readonly lengthM: number; readonly accessible: boolean; readonly oneway: boolean; readonly costFactor: number }
export interface Connector { readonly kind: 'connector'; readonly id: FeatureId; readonly type: ConnectorType; readonly nodeIds: readonly FeatureId[]; readonly direction: 'both' | 'up' | 'down'; readonly accessible: boolean; readonly costS: number; readonly name?: LocalizedString }
export type VenueEntity = Level | Space | Opening | Occupant | GraphNode | GraphEdge | Connector;

export interface Venue {
  readonly meta: VenueMeta;
  readonly walkingSpeedMps: number;
  readonly defaultLevelId: LevelId;
  /** Sorted by ordinal ascending. */
  readonly levels: readonly Level[];
  readonly spaces: readonly Space[];
  readonly openings: readonly Opening[];
  readonly occupants: readonly Occupant[];
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly connectors: readonly Connector[];
  readonly source: VenueCollection;
  get(id: FeatureId): VenueEntity | undefined;
  level(id: LevelId): Level | undefined;
  space(id: FeatureId): Space | undefined;
  spacesOnLevel(levelId: LevelId): readonly Space[];
  occupantsOfSpace(spaceId: FeatureId): readonly Occupant[];
  /** Representative point: space centre, opening or node position, an occupant's first space centre. */
  pointOf(id: FeatureId): VenuePoint | undefined;
  /** [west, south, east, north] of one level's polygon, or of all levels. */
  bounds(levelId?: LevelId): readonly [number, number, number, number];
}

// ---- Validation ----
export type IssueCode =
  | 'not-a-feature-collection' | 'missing-meta' | 'unsupported-schema' | 'invalid-feature'
  | 'unknown-kind' | 'missing-property' | 'invalid-property' | 'invalid-geometry'
  | 'duplicate-id' | 'dangling-reference' | 'no-levels' | 'duplicate-ordinal'
  | 'edge-endpoint-mismatch' | 'edge-crosses-levels' | 'connector-levels'
  | 'unknown-property' | 'unreachable-node' | 'space-without-node';
export interface ValidationIssue { severity: 'error' | 'warning'; code: IssueCode; message: string; featureId?: FeatureId }
export interface ValidationReport { ok: boolean; issues: ValidationIssue[] }

// ---- Routing ----
export type RouteEndpoint = FeatureId | VenuePoint;
export interface RouteRequest {
  origin: RouteEndpoint; destination: RouteEndpoint;
  via?: readonly RouteEndpoint[];
  /** Step-free only. Default false. */
  accessible?: boolean;
  avoidConnectorTypes?: readonly ConnectorType[];
}
export interface ResolvedEndpoint { readonly point: VenuePoint; readonly nodeId: FeatureId; readonly featureId?: FeatureId; readonly snapDistanceM: number }
export interface ConnectorHop { readonly connectorId: FeatureId; readonly type: ConnectorType; readonly toLevelId: LevelId; readonly durationS: number }
/** A contiguous run on one level. `coordinates` has at least one point. */
export interface RouteSegment { readonly levelId: LevelId; readonly coordinates: readonly LngLat[]; readonly distanceM: number; readonly exitVia?: ConnectorHop }
export interface RouteLeg { readonly origin: ResolvedEndpoint; readonly destination: ResolvedEndpoint; readonly segments: readonly RouteSegment[]; readonly distanceM: number; readonly durationS: number; readonly stepFree: boolean }
export interface Route { readonly legs: readonly RouteLeg[]; readonly distanceM: number; readonly durationS: number; readonly stepFree: boolean; readonly levelIds: readonly LevelId[] }
export type RouteFailureReason = 'unknown-endpoint' | 'endpoint-not-routable' | 'no-route' | 'no-accessible-route' | 'aborted' | 'provider-error';
export type RouteResult =
  | { ok: true; route: Route }
  | { ok: false; reason: RouteFailureReason; message: string; endpoint?: string };
/** Implemented by the local router and by any future remote adapter. */
export interface RoutingProvider { route(request: RouteRequest, options?: { signal?: AbortSignal }): Promise<RouteResult> }
export interface RankedTarget { readonly target: FeatureId; readonly distanceM: number; readonly durationS: number }
export interface LocalRouter extends RoutingProvider {
  routeSync(request: RouteRequest): RouteResult;
  /** Reachable candidates sorted by durationS ascending, then target id. */
  rank(origin: RouteEndpoint, candidates: readonly FeatureId[], options?: Pick<RouteRequest, 'accessible' | 'avoidConnectorTypes'>): RankedTarget[];
}

// ---- Manoeuvres ----
export type TurnDirection = 'slight-left' | 'left' | 'sharp-left' | 'slight-right' | 'right' | 'sharp-right' | 'u-turn';
export interface LandmarkRef { readonly spaceId: FeatureId; readonly name: LocalizedString; readonly distanceM: number }
interface ManeuverBase {
  readonly at: VenuePoint;
  /** Metres walked from the previous manoeuvre to reach this one. 0 for depart. */
  readonly distanceBeforeM: number;
  /** Metres walked from the start of the leg. */
  readonly offsetM: number;
  readonly bearingBeforeDeg?: number;
  readonly bearingAfterDeg?: number;
}
export type Maneuver =
  | (ManeuverBase & { readonly type: 'depart' })
  | (ManeuverBase & { readonly type: 'turn'; readonly direction: TurnDirection; readonly angleDeg: number; readonly landmark?: LandmarkRef })
  | (ManeuverBase & { readonly type: 'level-change'; readonly connectorId: FeatureId; readonly connectorType: ConnectorType; readonly fromLevelId: LevelId; readonly toLevelId: LevelId; readonly direction: 'up' | 'down' })
  | (ManeuverBase & { readonly type: 'arrive' });
export interface ManeuverOptions { minTurnDeg?: number; minLegM?: number; landmarkRadiusM?: number; excludeLandmarks?: readonly FeatureId[] }
```

### 2.2 `packages/maplibre/src/types.ts`

```ts
import type { FeatureId, LevelId, Occupant, Space, SpaceCategory, Venue, VenuePoint } from '@wayfind-sdk/core';

/** The subset of maplibre-gl's Map this package uses. A real Map must be assignable to it. */
export interface MapLike {
  addSource(id: string, source: unknown): unknown;
  getSource(id: string): unknown;
  removeSource(id: string): unknown;
  addLayer(layer: unknown, beforeId?: string): unknown;
  getLayer(id: string): unknown;
  removeLayer(id: string): unknown;
  setFilter(layerId: string, filter?: unknown): unknown;
  setFeatureState(target: { source: string; id: string | number }, state: Record<string, unknown>): unknown;
  removeFeatureState(target: { source: string; id?: string | number }, key?: string): unknown;
  queryRenderedFeatures(point: unknown, options?: { layers?: string[] }): Array<{ properties?: Record<string, unknown> | null }>;
  on(type: string, listener: (event: any) => void): unknown;
  off(type: string, listener: (event: any) => void): unknown;
  fitBounds(bounds: [[number, number], [number, number]], options?: Record<string, unknown>): unknown;
  easeTo(options: Record<string, unknown>): unknown;
  getZoom(): number;
  getMaxPitch(): number;
  getCanvas(): { style: { cursor: string } };
}
export interface MarkerLike { setLngLat(lngLat: [number, number]): unknown; addTo(map: any): unknown; remove(): unknown; getElement(): HTMLElement }
export type MarkerConstructor = new (options: { element: HTMLElement; anchor?: string }) => MarkerLike;

export interface VenueTheme {
  levelFill: string;
  spaceFill: Record<SpaceCategory, string>;
  spaceOutline: string;
  selectedFill: string;
  hoverFill: string;
  routeColor: string;
  routeCasingColor: string;
  routeWalkedColor: string;
  routeWidthPx: number;
}
export interface SpaceState { selected?: boolean; hover?: boolean; color?: string | null }
export interface VenueClickEvent { point: VenuePoint; spaces: Space[]; occupants: Occupant[] }
export interface MarkerHandle { setPoint(at: VenuePoint): void; remove(): void }
export interface AttachVenueOptions {
  /** Pass maplibregl.Marker. Required: labels and markers use it. */
  Marker: MarkerConstructor;
  initialLevelId?: LevelId;
  theme?: Partial<VenueTheme>;
  /** true: occupant or space name. false: none. Function: custom text; return undefined to skip. */
  labels?: boolean | ((space: Space, venue: Venue) => string | undefined);
  labelMinZoom?: number;
  labelLocales?: readonly string[];
  hover?: boolean;
}
export interface VenueMapController {
  readonly map: MapLike;
  readonly venue: Venue;
  readonly theme: VenueTheme;
  getLevel(): LevelId;
  setLevel(levelId: LevelId): void;
  setSpaceState(spaceId: FeatureId, state: SpaceState | null): void;
  addMarker(options: { at: VenuePoint; element: HTMLElement; anchor?: string; allLevels?: boolean }): MarkerHandle;
  on(type: 'click', handler: (event: VenueClickEvent) => void): () => void;
  on(type: 'levelchange', handler: (event: { levelId: LevelId; previous: LevelId }) => void): () => void;
  destroy(): void;
}
export interface CameraOptions {
  padding?: number | { top: number; right: number; bottom: number; left: number };
  bearingDeg?: number; pitchDeg?: number; maxZoom?: number; durationMs?: number;
  /** Default: the prefers-reduced-motion media query when available, else false. */
  reducedMotion?: boolean;
}
export interface RouteOverlayOptions { showTransfers?: boolean; showDestination?: boolean }
```

### 2.3 Venue schema rules (schema 1)

- One GeoJSON FeatureCollection with a top-level `wayfind` member (`VenueMeta`). Every feature has `properties.kind` and `properties.id`.
- IDs are non-empty strings, unique across all kinds.
- `level`: Polygon. `ordinal` is an integer, unique; 0 is the ground level; higher is up.
- `space`: Polygon or MultiPolygon on one level.
- `opening`: Point; `spaceIds` lists 0 to 2 spaces it joins. `entrance: true` marks a way into the venue.
- `occupant`: geometry `null`; a tenant occupying one or more spaces.
- `node`: Point. Optional `spaceId` means "route here to reach this space". Optional `openingId` means "this node is that opening".
- `edge`: LineString between two nodes on the same level. The first and last coordinates equal the positions of `from` and `to` to within 0.1 m. Defaults: `accessible` true, `oneway` false (if true, `from`→`to` only), `costFactor` 1.
- `connector`: geometry `null`. `nodeIds` holds at least two nodes, each on a different level. Defaults: `direction` `'both'`; `accessible` true for elevator and ramp, false for stairs and escalator; `costS` per level traversed is stairs 20, escalator 15, elevator 30, ramp 10.
- `ext` is a free-form bag for app data. Any other unknown property is a warning.
- `walkingSpeedMps` defaults to 1.2. `defaultLevelId` defaults to the level with ordinal 0, else the lowest ordinal.

### 2.4 Module map (W1 creates each as a stub; the owner replaces it)

| File | Owner |
|---|---|
| `packages/core/src/{geo,localize,validate,venue}.ts` | W2 |
| `packages/core/src/{heap,graph,router}.ts` | W4 |
| `packages/core/src/{maneuvers,format}.ts`, `packages/core/src/messages/en.ts` | W5 |
| `packages/fixtures/src/{local-grid,harbour-mall}.ts` | W3 |
| `packages/maplibre/src/{theme,venue-layers,controller}.ts`, `packages/maplibre/src/testing/{index,fake-map}.ts` | W6 |
| `packages/maplibre/src/{route-features,route-overlay,camera}.ts` | W7 |
| `packages/cli/src/{cli,bin}.ts` | W8 |
| `packages/react/src/{context,use-route,venue-map-view,route-layer}.tsx` | W9 |

`packages/core/src/index.ts` re-exports every core module except `heap.ts` with `export * from`. The other packages' `index.ts` files re-export all their modules the same way. Exception: `packages/maplibre/src/testing/*` is exposed only through the `./testing` subpath.

## 3. Dependency graph and waves

```
Wave 0:  W1
Wave 1:  W2   W3
Wave 2:  W4   W5   W6   W7   W8
Wave 3:  W9   W11
Wave 4:  W10
```

| Id | Title | Depends on |
|---|---|---|
| W1 | Repo scaffold and guard rails | none |
| W2 | Core: geometry, localisation, venue parse and validate | W1 |
| W3 | Fixture venue: Harbour Mall | W1 |
| W4 | Core: graph and local router | W2, W3 |
| W5 | Core: manoeuvres and instruction text | W2, W3 |
| W6 | MapLibre: venue layers and controller | W2, W3 |
| W7 | MapLibre: route overlay and camera | W2, W3 (types only from W6) |
| W8 | CLI: validate and info | W2, W3 |
| W9 | React bindings | W4, W5, W6, W7 |
| W10 | Example app | W9 |
| W11 | Golden integration tests, docs, size budget | W4, W5, W6, W7 |

Briefs in the same wave touch disjoint files.

---

## W1. Repo scaffold and guard rails

**Depends on:** none.

**Files to create.**
- Root: `package.json`, `package-lock.json`, `tsconfig.base.json`, `vitest.config.ts`, `.oxlintrc.json`, `.editorconfig`, `.gitignore`, `.nvmrc`, `LICENSE` (MIT, holder "wayfind-sdk contributors"), `README.md`, `CONTRIBUTING.md`.
- `.github/workflows/ci.yml`.
- `scripts/check-forbidden-terms.mjs`, `scripts/forbidden-terms.json`, `scripts/check-boundaries.mjs`.
- `scripts/test/check-forbidden-terms.test.ts`, `scripts/test/check-boundaries.test.ts`.
- For each of `core`, `fixtures`, `maplibre`, `react`, `cli` under `packages/`: `package.json`, `tsconfig.json`, `tsconfig.build.json`, `README.md` (one paragraph), `src/index.ts`, and every stub in section 2.4.
- `packages/core/src/types.ts` and `packages/maplibre/src/types.ts`, verbatim from section 2.
- `packages/fixtures/LICENSE-DATA` (CC0-1.0).
- `packages/core/test/smoke.test.ts`.

**Tooling rules.**
- Node 20 or newer. npm workspaces: `packages/*`, `examples/*`.
- TypeScript strict, `module` and `moduleResolution` `NodeNext`, target ES2022. Use current stable versions of all tools and commit the lockfile.
- `tsconfig.base.json` maps each `@wayfind-sdk/*` name (and `@wayfind-sdk/maplibre/testing`) to its `src` entry via `paths`, so type-checking and tests need no build. `vitest.config.ts` has the same aliases, with the `/testing` alias listed before `@wayfind-sdk/maplibre`.
- Each `tsconfig.build.json` sets `paths` to `{}`, emits ESM and `.d.ts` to `dist/`, and includes `src` only. The root `build` script builds in the order core, fixtures, maplibre, react, cli.
- `packages/core/tsconfig.json` uses `lib: ["ES2022"]` with no DOM. `maplibre` and `react` add DOM; `react` sets `jsx: react-jsx`.
- Every package: `"type": "module"`, `"sideEffects": false`, `exports` pointing at `dist`, `files: ["dist"]`. `maplibre` also exports `./testing`. `cli` has `"bin": { "wayfind": "dist/bin.js" }`.
- Declare all dependencies now so later briefs never touch the lockfile:
  - core: `@types/geojson` as a dependency.
  - maplibre: peer and dev `maplibre-gl`; dev `@maplibre/maplibre-gl-style-spec`.
  - react: peers and dev `react`, `react-dom`; dev `@testing-library/react`, `@types/react`, `@types/react-dom`.
  - root dev: `typescript`, `vitest`, `jsdom`, `oxlint`, `esbuild`.
- Tests live in `packages/*/test/**/*.test.{ts,tsx}` and `scripts/test/`. The default environment is node; DOM tests start with `// @vitest-environment jsdom`.
- Root scripts: `build`, `test` (`vitest run`), `lint` (`oxlint`), `typecheck` (runs `tsc --noEmit -p` for each package), `check:names`, `check:boundaries`, and `check` (lint, typecheck, test, build, check:names, check:boundaries).

**Forbidden-terms check (`scripts/check-forbidden-terms.mjs`).**
- The denylist file stores `{ "salt": string, "terms": [{ "length": number, "sha256": string }] }`. It never stores a term in clear text.
- `node scripts/check-forbidden-terms.mjs add` reads a comma-separated list from the env var `WAYFIND_FORBIDDEN_TERMS`, lower-cases each term, and appends `sha256(salt + term)` with its length. The maintainer runs this once; the implementing agent must not write any term to a file.
- The default mode scans every file from `git ls-files`, including the lockfile. For each denylisted length L it slides a window of L characters over the lower-cased content and compares hashes. It prints `path:line` for each hit and exits 1 on any hit.
- `--git-log <range>` scans commit messages in the range the same way.
- If the denylist has zero terms, exit 1 when `CI=true` and print a warning otherwise.
- Export `scanText(text, denylist): number[]` for tests.

**Boundary check (`scripts/check-boundaries.mjs`).**
- Fails if any file under `packages/core/src` imports anything other than relative paths or `geojson` types.
- Fails if `packages/maplibre/src` has a non-type import of `maplibre-gl`.
- Fails if `packages/fixtures/src` or `packages/cli/src` imports `maplibre-gl` or `react`.

**CI.** One workflow on push and pull request, Node 20 and 22: `npm ci`, `npm run check`, then the forbidden-terms check over the commit messages of the pushed range.

**Named tests.**
- `smoke: core index is importable`
- `forbidden terms: finds a term inside a longer word, case-insensitively`
- `forbidden terms: clean text passes`
- `forbidden terms: empty denylist fails under CI=true`
- `boundaries: flags a maplibre-gl import in core`

**Acceptance.**
```
npm ci
npm run check
WAYFIND_FORBIDDEN_TERMS=zzexampleterm node scripts/check-forbidden-terms.mjs add && git checkout scripts/forbidden-terms.json
```

**Out of scope.** Any implementation inside the stubs; publishing; changesets; the example app.

---

## W2. Core: geometry, localisation, venue parse and validate

**Depends on:** W1.

**Files.** `packages/core/src/geo.ts`, `localize.ts`, `validate.ts`, `venue.ts`; tests `packages/core/test/{geo,localize,validate,venue}.test.ts`.

**Public API.**
```ts
// geo.ts
export const EARTH_RADIUS_M = 6371008.8;
export function distanceM(a: LngLat, b: LngLat): number;            // haversine
export function bearingDeg(a: LngLat, b: LngLat): number;           // initial bearing, [0, 360)
export function turnAngleDeg(inDeg: number, outDeg: number): number; // (-180, 180], negative = left
export function lineLengthM(coords: readonly LngLat[]): number;
export function pointAlongLine(coords: readonly LngLat[], offsetM: number): { position: LngLat; segmentIndex: number };
export function centroid(geometry: Polygon | MultiPolygon): LngLat;  // area-weighted, outer rings
export function pointInPolygon(p: LngLat, geometry: Polygon | MultiPolygon): boolean; // honours holes
export function distanceToPolygonM(p: LngLat, geometry: Polygon | MultiPolygon): number; // 0 if inside
export function boundsOf(coords: readonly LngLat[]): [number, number, number, number]; // w, s, e, n

// localize.ts
export function localize(value: LocalizedString | undefined, locales?: readonly string[]): string | undefined;

// validate.ts
export function validateVenue(input: unknown): ValidationReport;

// venue.ts
export class VenueValidationError extends Error { readonly issues: ValidationIssue[] }
export function parseVenue(input: unknown): Venue;   // throws VenueValidationError on any error-severity issue
```

**Behaviour rules.**
- Planar helpers (`centroid`, `pointInPolygon`, `distanceToPolygonM`) may project to local metres around the first coordinate using an equirectangular approximation. Venue-scale accuracy within 0.1% is enough.
- `pointAlongLine` clamps `offsetM` to `[0, length]`.
- `localize`: a string returns itself. For a map, try each requested locale exactly, then its language part (`fr-CA` → `fr`), then `en`, then the first key in insertion order. `undefined` in gives `undefined` out.
- `validateVenue` never throws. It reports every issue it can find, not just the first, using the codes in `IssueCode` and the rules in section 2.3.
- Errors: structural problems, missing or mistyped properties, bad geometry type for the kind, duplicate IDs, dangling references (`levelId`, `spaceIds`, `spaceId`, `openingId`, `from`, `to`, `nodeIds`, `defaultLevelId`), no levels, duplicate ordinals, edge endpoint mismatch, edge across levels, connector with fewer than two nodes or two nodes on one level.
- Warnings: unknown properties, nodes with no edge or connector (`unreachable-node`), and spaces of category `unit` or `restroom` with no node carrying their `spaceId` (`space-without-node`).
- `ok` is true when there are no error-severity issues.
- `parseVenue` applies all defaults, sorts levels by ordinal, sorts connector `nodeIds` by level ordinal, and computes `Space.center` and `GraphEdge.lengthM`. Lookups are O(1) via maps built once.
- `parseVenue` does not mutate its input, and `venue.source` is the input object.

**Named tests.**
- `geo: distanceM matches a known 100 m offset within 0.1 m`
- `geo: bearingDeg is 0 north, 90 east, 180 south, 270 west`
- `geo: turnAngleDeg wraps across north (350 to 10 is +20)`
- `geo: pointAlongLine clamps and interpolates`
- `geo: distanceToPolygonM is 0 inside and the edge distance outside`
- `geo: pointInPolygon respects holes`
- `localize: exact, language fallback, en fallback, first-key fallback`
- `validate: reports every issue, not just the first`
- `validate: duplicate-id across kinds`
- `validate: dangling-reference for each reference field`
- `validate: edge-endpoint-mismatch beyond 0.1 m`
- `validate: connector-levels when two nodes share a level`
- `validate: unknown property is a warning and ok stays true`
- `venue: parseVenue applies defaults and sorts levels`
- `venue: parseVenue throws VenueValidationError carrying issues`
- `venue: occupantsOfSpace and pointOf resolve`
- `venue: fixture Harbour Mall parses with zero issues` (skip with `it.skipIf` when the fixture export is absent, so W2 can land before W3)

Tests build small inline venues with a helper in the test file.

**Acceptance.**
```
npm run typecheck
npx vitest run packages/core/test/geo.test.ts packages/core/test/localize.test.ts packages/core/test/validate.test.ts packages/core/test/venue.test.ts
npm run check
```

**Out of scope.** Routing; IMDF import; geometry repair; self-intersection checks; any runtime dependency.

---

## W3. Fixture venue: Harbour Mall

**Depends on:** W1 (types only).

**Files.** `packages/fixtures/src/local-grid.ts`, `packages/fixtures/src/harbour-mall.ts`, `packages/fixtures/venues/harbour-mall.venue.geojson` (generated), `packages/fixtures/test/harbour-mall.test.ts`, `packages/fixtures/README.md` (replace).

**Public API.**
```ts
// local-grid.ts
export function localToLngLat(origin: LngLat, xM: number, yM: number): LngLat; // x east, y north, rounded to 7 decimals
// harbour-mall.ts
export const HARBOUR_MALL_ORIGIN: LngLat;           // [-30, 45]
export const harbourMall: VenueCollection;
export const harbourMallIds: { readonly [key: string]: FeatureId }; // named handles used by tests
```

**Conversion.** With R = 6371008.8: `lat = lat0 + (y / R) * 180 / π` and `lng = lng0 + (x / (R * cos(lat0))) * 180 / π`.

**The venue is invented.** The anchor is mid-ocean on purpose. All names are fictional; say so in the README.

**Meta.** `id: 'harbour-mall'`, `name: 'Harbour Mall'`, `schema: 1`, `walkingSpeedMps: 1.2`, `defaultLevelId: 'level-1'`.

**Levels** (rectangles, local metres `(x1,y1)-(x2,y2)`).

| id | ordinal | name | shortName | rectangle |
|---|---|---|---|---|
| `level-1` | 0 | Level 1 | L1 | (0,0)-(120,60) |
| `level-2` | 1 | Level 2 | L2 | (20,0)-(100,60) |

**Spaces.**

| id | level | rectangle | category | door x | occupant id | occupant name | categories |
|---|---|---|---|---|---|---|---|
| `l1-walkway` | 1 | (0,25)-(120,35) | walkway | none | none | (space name "Main Concourse") | |
| `l1-south-hall` | 1 | (56,0)-(64,25) | walkway | none | none | (space name "South Entrance Hall") | |
| `l1-n1` | 1 | (0,35)-(20,60) | unit | 10 | `occ-copper-kettle` | Copper Kettle Café | food, cafe |
| `l1-n2` | 1 | (20,35)-(40,60) | unit | 30 | `occ-lantern-pharmacy` | Lantern Pharmacy | health, pharmacy |
| `l1-n3` | 1 | (40,35)-(60,60) | unit | 50 | `occ-tidewater-books` | Tidewater Books | shopping, books |
| `l1-n4` | 1 | (60,35)-(80,60) | unit | 70 | `occ-gull-anchor` | Gull & Anchor Outfitters | shopping, clothing |
| `l1-n5` | 1 | (80,35)-(100,60) | restroom | 90 | none | (space name "Restrooms") | |
| `l1-n6` | 1 | (100,35)-(120,60) | unit | 110 | `occ-pixel-arcade` | Pixel Arcade | entertainment |
| `l1-s1` | 1 | (0,0)-(20,25) | unit | 10 | `occ-saltline-grocer` | Saltline Grocer | food, grocery |
| `l1-s2` | 1 | (20,0)-(40,25) | unit | 30 | `occ-marigold-florist` | Marigold Florist | shopping, flowers |
| `l1-s3` | 1 | (40,0)-(56,25) | unit | 50 | `occ-northlight-optics` | Northlight Optics | health, eyewear |
| `l1-s4` | 1 | (64,0)-(80,25) | unit | 70 | `occ-guest-services` | `{ en: 'Guest Services', fr: 'Service à la clientèle' }` | services |
| `l1-s5` | 1 | (80,0)-(100,25) | unit | 90 | `occ-foghorn-records` | Foghorn Records | shopping, music |
| `l1-s6` | 1 | (100,0)-(120,25) | nonpublic | none | none | (no name, no door) | |
| `l2-walkway` | 2 | (20,25)-(100,35) | walkway | none | none | (space name "Upper Gallery") | |
| `l2-n1` | 2 | (20,35)-(40,60) | unit | 30 | `occ-driftwood-toys` | Driftwood Toys | shopping, toys |
| `l2-n2` | 2 | (40,35)-(60,60) | unit | 50 | `occ-compass-travel` | Compass Travel | services, travel |
| `l2-n3` | 2 | (60,35)-(80,60) | unit | 70 | `occ-kelp-home` | Kelp & Co. Home | shopping, home |
| `l2-n4` | 2 | (80,35)-(100,60) | restroom | 90 | none | (space name "Restrooms") | |
| `l2-s1` | 2 | (20,0)-(60,25) | unit | 50 | `occ-quayside-food-court` | Quayside Food Court | food |
| `l2-s2` | 2 | (60,0)-(100,25) | unit | 70 | `occ-starboard-cinema` | Starboard Cinema | entertainment, cinema |

**Openings.**
- Entrances on level 1, each with `entrance: true`:
  - `op-west-entrance` at (0,30), `spaceIds: ['l1-walkway']`, "West Parking Entrance".
  - `op-east-entrance` at (120,30), `spaceIds: ['l1-walkway']`, "East Parking Entrance".
  - `op-south-entrance` at (60,0), `spaceIds: ['l1-south-hall']`, "South Parking Entrance".
- One door per space that has a door x: id `op-<spaceId>`, at (doorX, 35) for `-n` spaces and (doorX, 25) for `-s` spaces, `spaceIds: [<spaceId>, <that level's walkway>]`.

**Nodes.**
- Level 1 concourse: `n1-c-<x>` at (x,30) for x in 0, 10, 24, 30, 50, 56, 60, 64, 70, 84, 90, 110, 120. `n1-c-0` has `openingId: 'op-west-entrance'`; `n1-c-120` has `openingId: 'op-east-entrance'`.
- `n1-south-entrance` at (60,0) with `openingId: 'op-south-entrance'`.
- Level 2 gallery: `n2-c-<x>` at (x,30) for x in 24, 30, 50, 56, 64, 70, 84, 90.
- Door nodes: `n-<spaceId>` at the door position, with `spaceId` and `openingId: 'op-<spaceId>'`.

**Edges** (id `e-<from>--<to>`, straight two-point LineStrings).
- Consecutive concourse nodes on each level, in ascending x.
- `n1-south-entrance` to `n1-c-60`.
- Each door node to the concourse node with the same x on its level.
- The edge to `n-l1-n6` has `accessible: false` (two steps at the door). All others use defaults.

**Connectors.**

| id | type | nodeIds | direction |
|---|---|---|---|
| `conn-stairs` | stairs | `n1-c-24`, `n2-c-24` | both |
| `conn-escalator-up` | escalator | `n1-c-56`, `n2-c-56` | up |
| `conn-escalator-down` | escalator | `n1-c-64`, `n2-c-64` | down |
| `conn-elevator` | elevator | `n1-c-84`, `n2-c-84` | both |

**Expected counts.** 2 levels, 21 spaces, 15 occupants, 20 openings, 39 nodes, 37 edges, 4 connectors; 138 features in total.

**Behaviour rules.**
- Author the venue in `harbour-mall.ts` from small helper functions over local metres. Do not hand-type longitudes.
- Polygons are closed rings, counter-clockwise.
- Feature order: levels, spaces, openings, occupants, nodes, edges, connectors; each group in the table order above.
- The `.geojson` file is `JSON.stringify(harbourMall, null, 2)` plus a trailing newline. The test rewrites it when the env var `UPDATE_FIXTURE=1` is set, and otherwise asserts that it matches.
- Tests in this brief must not import core functions, only types.

**Named tests.**
- `fixture: has the expected count of each kind`
- `fixture: ids are unique`
- `fixture: every reference resolves`
- `fixture: every edge starts and ends on its nodes' coordinates`
- `fixture: connector nodes are on different levels`
- `fixture: l1-s6 has no node and no opening`
- `fixture: only the edge into l1-n6 is marked inaccessible`
- `fixture: localToLngLat round-trips 100 m east and north within 1 cm`
- `fixture: geojson file on disk matches the module`

**Acceptance.**
```
UPDATE_FIXTURE=1 npx vitest run packages/fixtures
npx vitest run packages/fixtures
npm run check
```

**Out of scope.** Real venue data; more than two levels; curved geometry; a basemap.

---

## W4. Core: graph and local router

**Depends on:** W2, W3.

**Files.** `packages/core/src/heap.ts`, `graph.ts`, `router.ts`; tests `packages/core/test/{heap,graph,router}.test.ts`.

**Public API.**
```ts
// graph.ts
export interface Arc { readonly to: FeatureId; readonly costS: number; readonly lengthM: number; readonly edgeId?: FeatureId; readonly reversed?: boolean; readonly connectorId?: FeatureId; readonly stepFree: boolean }
export interface RoutingGraph { readonly arcsFrom: ReadonlyMap<FeatureId, readonly Arc[]> }
export function buildGraph(venue: Venue): RoutingGraph;
// router.ts
export function createLocalRouter(venue: Venue): LocalRouter;
```
`heap.ts` exports a binary min-heap and is internal (not re-exported from the index).

**Behaviour rules.**
- Edge arcs: `costS = lengthM / venue.walkingSpeedMps * costFactor`. Add both directions unless `oneway`. `stepFree` equals the edge's `accessible`.
- Connector arcs: between consecutive `nodeIds` (already sorted by ordinal). Add the upward arc unless `direction` is `'down'`, and the downward arc unless it is `'up'`. `costS` is the connector's `costS`, `lengthM` is 0, `stepFree` is the connector's `accessible`.
- Arc lists are sorted by `to`, so results are deterministic.
- Endpoint resolution, by ID:
  - node: itself.
  - opening: the node with that `openingId`.
  - space: nodes with that `spaceId`, else nodes of openings that list the space.
  - occupant: the union over its spaces.
  - Unknown ID: `unknown-endpoint`.
  - A level, edge or connector ID, or an entity with no nodes: `endpoint-not-routable`.
  - `endpoint` in the failure is `'origin'`, `'destination'` or `'via:<index>'`.
- Endpoint resolution, by `VenuePoint`: the nearest node on that level by straight-line distance, if within 50 m; otherwise `endpoint-not-routable`. The route starts at the node; `snapDistanceM` records the gap. For ID endpoints `snapDistanceM` is 0.
- Search: Dijkstra over `costS` with multiple sources and multiple targets. Ties break by insertion order.
- `accessible: true` skips arcs that are not `stepFree`. `avoidConnectorTypes` skips those connectors.
- If an accessible search finds nothing, rerun without the accessible constraint (keeping `avoidConnectorTypes`). If that succeeds the reason is `no-accessible-route`; otherwise `no-route`.
- `via` produces one leg per hop. Each leg starts at the node where the previous leg ended.
- Segments: split the node path at connector arcs. Coordinates come from edge geometry, reversed when walked backwards, with duplicate joints removed. `exitVia` is set on every segment except the last in a leg.
- Consecutive arcs of the same connector merge into one hop, with `toLevelId` the final level and `durationS` the sum.
- A leg whose origin and destination resolve to the same node succeeds with one segment of one coordinate and zero distance.
- `Route.levelIds` lists levels in travel order with consecutive duplicates removed. `stepFree` is true only if every arc used was step-free.
- `route()` resolves `routeSync()`. If the signal is already aborted it resolves `{ ok: false, reason: 'aborted' }`. It never rejects.
- `rank` runs one search from the origin and returns reachable candidates only. Unknown candidates are ignored.

**Named tests** (fixture tolerance: 0.2 m, 0.2 s).
- `heap: pops in ascending order with stable ties`
- `graph: oneway edge has one arc; default edge has two`
- `graph: up-only escalator has no downward arc`
- `router: west entrance to Tidewater Books is 55 m, one segment, step-free`
- `router: west entrance to Kelp & Co. Home is 75 m and 77.5 s via conn-escalator-up`
- `router: accessible route to Kelp & Co. Home is 103 m and about 115.8 s via conn-elevator`
- `router: Kelp & Co. Home to west entrance uses conn-escalator-down, 75 m`
- `router: avoiding escalators uses conn-stairs`
- `router: accessible route to Pixel Arcade fails with no-accessible-route`
- `router: non-accessible route to Pixel Arcade is 115 m and stepFree is false`
- `router: l1-s6 fails with endpoint-not-routable on destination`
- `router: unknown id fails with unknown-endpoint`
- `router: via Copper Kettle Café gives two legs totalling 65 m`
- `router: same origin and destination gives a zero-length route`
- `router: VenuePoint origin snaps to the nearest node on its level`
- `router: disconnected inline graph fails with no-route`
- `router: three-level elevator merges into one hop` (inline venue)
- `router: aborted signal resolves aborted`
- `router: rank orders l1-n5 before l2-n4 from the west entrance`
- `router: 50 x 50 grid route equals the Manhattan distance and finishes within 1 s`

**Acceptance.**
```
npx vitest run packages/core/test/heap.test.ts packages/core/test/graph.test.ts packages/core/test/router.test.ts
npm run check
```

**Out of scope.** Manoeuvres; snapping points to edges; A* heuristics; workers; time-dependent closures; remote providers.

---

## W5. Core: manoeuvres and instruction text

**Depends on:** W2, W3. Does not depend on W4; tests build `RouteLeg` literals from fixture coordinates.

**Files.** `packages/core/src/maneuvers.ts`, `format.ts`, `messages/en.ts`; tests `packages/core/test/{maneuvers,format}.test.ts`.

**Public API.**
```ts
// maneuvers.ts
export function buildManeuvers(leg: RouteLeg, venue: Venue, options?: ManeuverOptions): Maneuver[];
// format.ts
export interface MessageCatalog {
  depart(): string;
  turn(ctx: { direction: TurnDirection; landmark?: string }): string;
  levelChange(ctx: { connectorType: ConnectorType; direction: 'up' | 'down'; levelName: string }): string;
  arrive(ctx: { name?: string }): string;
}
export interface FormatOptions { venue?: Venue; locales?: readonly string[]; messages?: MessageCatalog; destinationName?: string }
export function formatManeuver(maneuver: Maneuver, options?: FormatOptions): string;
export function formatDistance(distanceM: number, options?: { units?: 'metric' | 'imperial' }): string;
export function formatDuration(durationS: number): string;
// messages/en.ts
export const messagesEn: MessageCatalog;
```

**Manoeuvre rules.** Defaults: `minTurnDeg` 20, `minLegM` 4, `landmarkRadiusM` 20.
1. Emit `depart` at the first coordinate of the first segment. `bearingAfterDeg` is the first edge's bearing, when one exists.
2. Per segment, clean the polyline: drop points closer than 0.05 m to the previous kept point, then drop interior vertices whose turn angle is under 2° in absolute value.
3. Group the remaining interior vertices in order. A group starts at a vertex and extends to the next interior vertex while the edge between them is shorter than `minLegM`.
4. A group's net angle is `turnAngleDeg(bearing entering its first vertex, bearing leaving its last vertex)`. If its absolute value is at least `minTurnDeg`, emit one `turn` at the group's first vertex.
5. Classify by absolute angle: under 45 is slight, under 135 is plain, under 170 is sharp, otherwise `u-turn`. Negative angles are left.
6. Between segments emit `level-change` at the last coordinate of the earlier segment, using its `exitVia`. `direction` comes from comparing level ordinals.
7. Emit `arrive` at the last coordinate of the last segment.
8. `offsetM` is measured along the original, uncleaned coordinates. `distanceBeforeM` is the difference from the previous manoeuvre's offset. The final `offsetM` equals `leg.distanceM` to within 0.01 m.

**Landmark rules** (turns only).
- Candidates are spaces on the turn's level with category `unit` or `restroom` that have a name. The name is the first occupant's name, else the space name.
- Exclude `excludeLandmarks`, plus the spaces reached from the leg's origin and destination `featureId` (the space itself, or an occupant's spaces).
- Pick the smallest `distanceToPolygonM` within `landmarkRadiusM`. Ties go to the smaller space ID.

**Text rules** (`messagesEn`, exact strings).
- depart: `Start walking`.
- turn: `Turn left`, `Turn right`, `Bear left`, `Bear right`, `Turn sharp left`, `Turn sharp right`, `Turn around`; with a landmark, append ` at <landmark>`.
- levelChange: `Take the <stairs|escalator|ramp> <up|down> to <levelName>`. For elevators: `Take the elevator to <levelName>`.
- arrive: `Arrive at <name>`, or `You have arrived` without a name.
- `formatManeuver` localises the landmark and level names with `locales`. The level name needs `options.venue`; without it, use the level ID.
- `formatDistance`, metric: under 10 m round to whole metres (minimum `1 m`); under 1000 m round to the nearest 5 (`55 m`); otherwise one decimal (`1.2 km`).
- `formatDistance`, imperial: feet to the nearest 10 (minimum `10 ft`) below 1000 ft, then miles to one decimal.
- `formatDuration`: whole minutes, minimum `1 min`.

**Named tests.**
- `maneuvers: straight leg gives only depart and arrive`
- `maneuvers: west entrance to Tidewater Books gives depart, left turn at 50 m, arrive after 5 m`
- `maneuvers: that left turn names Northlight Optics`
- `maneuvers: destination space is never its own landmark`
- `maneuvers: south entrance to Guest Services gives two right turns; the second names Gull & Anchor Outfitters`
- `maneuvers: level change carries connector type, levels and direction up`
- `maneuvers: a 2 m jog between opposite turns is folded away` (inline)
- `maneuvers: a 2 m jog between same-direction turns becomes one turn` (inline)
- `maneuvers: straight-through nodes under 2 degrees produce nothing`
- `maneuvers: a short final edge keeps its turn`
- `maneuvers: offsets end at leg.distanceM and distanceBeforeM sums to it`
- `maneuvers: single-coordinate leg gives depart and arrive at the same point`
- `format: each English string`
- `format: custom catalogue is used`
- `format: landmark name is localised (fr gives Service à la clientèle)`
- `format: formatDistance metric and imperial boundaries`
- `format: formatDuration minimum is 1 min`

**Acceptance.**
```
npx vitest run packages/core/test/maneuvers.test.ts packages/core/test/format.test.ts
npm run check
```

**Out of scope.** Curve detection across many small bends; "continue for N metres" manoeuvres; locales other than English; speech output.

---

## W6. MapLibre: venue layers and controller

**Depends on:** W2, W3.

**Files.** `packages/maplibre/src/theme.ts`, `venue-layers.ts`, `controller.ts`, `testing/index.ts`, `testing/fake-map.ts`; tests `packages/maplibre/test/{venue-layers,controller}.test.ts` and `packages/maplibre/test/maplike-assignable.test.ts`. May loosen `MapLike` in `types.ts`.

**Public API.**
```ts
// theme.ts
export const defaultTheme: VenueTheme;
export function resolveTheme(partial?: Partial<VenueTheme>): VenueTheme;
// venue-layers.ts
export const SOURCE_IDS: { readonly levels: 'wayfind-levels'; readonly spaces: 'wayfind-spaces' };
export const LAYER_IDS: { readonly levelFill: 'wayfind-level-fill'; readonly spaceFill: 'wayfind-space-fill'; readonly spaceOutline: 'wayfind-space-outline' };
export function buildVenueSources(venue: Venue): Record<string, unknown>;
export function buildVenueLayers(theme: VenueTheme, levelId: LevelId): unknown[];
export function levelFilter(levelId: LevelId): unknown;   // ['==', ['get', 'levelId'], levelId]
export const BLANK_STYLE: unknown;                        // { version: 8, sources: {}, layers: [background] }
// controller.ts
export function attachVenue(map: MapLike, venue: Venue, options: AttachVenueOptions): VenueMapController;
// testing (subpath @wayfind-sdk/maplibre/testing)
export class FakeMap implements MapLike { readonly calls: Array<{ method: string; args: unknown[] }>; fire(type: string, event?: unknown): void; setRendered(features: Array<{ properties: Record<string, unknown> }>): void }
export class FakeMarker implements MarkerLike { static instances: FakeMarker[]; static reset(): void; added: boolean; lngLat?: [number, number] }
```

**Behaviour rules.**
- The caller owns the map and must call `attachVenue` after the map's `load` event. Document this; do not create or destroy the map.
- Sources are GeoJSON with `promoteId: 'id'`. Each feature's properties include `id`, `levelId` (for levels, their own ID) and, for spaces, `category`.
- All layers are filtered to the current level. `setLevel` updates every layer filter, shows only that level's labels and markers, and emits `levelchange`. An unknown level throws; the current level is a no-op.
- Space fill colour precedence: selected, then hover, then a per-space `color` from `setSpaceState`, then the theme colour for the category.
- `setSpaceState(id, null)` clears all state for that space. An unknown space ID throws.
- Labels are DOM markers with class `wayfind-label`, placed at `Space.center`.
  - Text is set with `textContent`, never `innerHTML`.
  - With `labels: true`, label spaces of category `unit` or `restroom`, using the first occupant's name, else the space name, localised with `labelLocales`.
  - Labels are hidden below `labelMinZoom` (default 17); re-evaluate on the map's `zoom` event.
- `addMarker` shows the marker only on its level unless `allLevels` is set. `setPoint` moves it and re-evaluates visibility.
- Click: on the map's `click` event, query the space fill layer at the event point and map the results back to `Space` objects and their occupants. The emitted `point` uses the event's `lngLat` and the current level. A click on no space still emits, with empty arrays.
- Hover (default on): on `mousemove`, set `hover` state on the top space, clear it from the previous one, and set the canvas cursor to `pointer` over a space.
- `on` returns an unsubscribe function.
- `destroy` removes all layers, sources, markers and listeners it added, and is safe to call twice.
- `defaultTheme` colours: text-on-fill contrast is not required, but neighbouring categories must be visibly distinct and the route colour must contrast with every fill.

**Named tests** (controller tests use `// @vitest-environment jsdom`).
- `layers: sources contain every level and space with promoteId id`
- `layers: built style passes MapLibre style-spec validation` (use the style-spec package's style validator on `{ version: 8, sources, layers }`)
- `layers: every layer filters on the given level`
- `types: maplibre-gl Map is assignable to MapLike` (compile-time; `const m: MapLike = {} as import('maplibre-gl').Map`)
- `controller: attach adds two sources and three layers`
- `controller: initial level is the venue default`
- `controller: setLevel updates filters and emits levelchange once`
- `controller: setLevel with an unknown level throws`
- `controller: labels use textContent and only the current level's are added`
- `controller: labels hide below labelMinZoom`
- `controller: setSpaceState sets and clears feature state`
- `controller: click maps rendered features to spaces and occupants`
- `controller: hover sets and clears state and cursor`
- `controller: addMarker respects level and allLevels`
- `controller: destroy removes everything and is idempotent`

**Acceptance.**
```
npx vitest run packages/maplibre/test/venue-layers.test.ts packages/maplibre/test/controller.test.ts packages/maplibre/test/maplike-assignable.test.ts
npm run typecheck
npm run check
```

**Out of scope.** Route drawing and camera (W7); symbol-layer labels and glyphs; `fill-extrusion`; label collision handling; opening or door rendering; a basemap.

---

## W7. MapLibre: route overlay and camera

**Depends on:** W2, W3, and the W6 types in `types.ts` (not W6's code).

**Files.** `packages/maplibre/src/route-features.ts`, `route-overlay.ts`, `camera.ts`; tests `packages/maplibre/test/{route-features,route-overlay,camera}.test.ts`; a private `packages/maplibre/test/route-fakes.ts` with a minimal fake controller and fake map (do not import W6's testing module).

**Public API.**
```ts
// route-features.ts
export function splitLineAt(coords: readonly LngLat[], offsetM: number): { before: LngLat[]; after: LngLat[] };
export function routeToFeatureCollection(route: Route, progressM: number | null): GeoJSON.FeatureCollection;
// route-overlay.ts
export const ROUTE_SOURCE_ID: 'wayfind-route';
export const ROUTE_LAYER_IDS: { readonly casing: 'wayfind-route-casing'; readonly line: 'wayfind-route-line'; readonly walked: 'wayfind-route-walked'; readonly points: 'wayfind-route-points' };
export interface RouteOverlay { setRoute(route: Route | null): void; setProgress(offsetM: number | null): void; destroy(): void }
export function createRouteOverlay(controller: VenueMapController, options?: RouteOverlayOptions): RouteOverlay;
// camera.ts
export function routeBounds(route: Route, levelId?: LevelId): [[number, number], [number, number]] | undefined;
export function fitRoute(controller: VenueMapController, route: Route, options?: CameraOptions & { levelId?: LevelId }): void;
export function fitFeatures(controller: VenueMapController, ids: readonly FeatureId[], options?: CameraOptions): void;
export function focusManeuver(controller: VenueMapController, maneuvers: readonly Maneuver[], index: number, options?: CameraOptions & { mode?: 'heads-up' | 'walking' }): void;
```

**Behaviour rules.**
- `routeToFeatureCollection` emits:
  - one LineString per segment piece, with properties `levelId`, `legIndex` and `state` (`'remaining'` or `'walked'`);
  - Point features with `role: 'transfer'` at each segment's exit point;
  - one Point with `role: 'destination'` at the route's end.
  - Segments with a single coordinate produce no line.
- Progress is metres walked from the route start across all legs. The segment containing the offset is split in two. `null` means nothing is walked. Values clamp to `[0, route.distanceM]`.
- The overlay adds one source and four layers above the venue layers: casing, remaining line, walked line, points. Line layers use round caps and joins and the controller's theme colours and width.
- Every route layer is filtered to the controller's current level. The overlay subscribes to `levelchange` and updates its filters.
- `setRoute(null)` empties the source without removing layers. `setRoute` resets progress.
- `showTransfers` and `showDestination` default to true.
- `destroy` removes layers, source and subscription, and is safe to call twice.
- `routeBounds` covers the segments on `levelId`, or the whole route when omitted. It returns `undefined` if nothing is on that level.
- `fitRoute` uses the controller's current level by default and falls back to the whole route when that level has no segment. It calls `fitBounds` with `padding`, `bearing`, `pitch`, `maxZoom` (default 20) and `duration`.
- `fitFeatures` fits the bounds of `venue.pointOf(id)` for each ID on the current level, using space polygon bounds where the ID is a space. Unknown IDs are ignored; if none resolve, do nothing.
- `focusManeuver`:
  - First call `setLevel` with the manoeuvre's level.
  - `heads-up` (default): fit the previous, current and next manoeuvre points that are on that level, with bearing `bearingBeforeDeg ?? bearingAfterDeg ?? 0` and `maxZoom` 20.5.
  - `walking`: `easeTo` the manoeuvre point at zoom 21.5 with the same bearing and pitch `min(options.pitchDeg ?? 60, map.getMaxPitch())`.
  - An out-of-range index throws `RangeError`.
- Duration defaults to 600 ms. It is 0 when `reducedMotion` is true, or when it is undefined and `globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches`.

**Named tests.**
- `route features: splitLineAt at 0, mid-segment, on a vertex and beyond the end`
- `route features: one line per segment with levelId and legIndex`
- `route features: progress splits exactly one segment and marks earlier ones walked`
- `route features: transfer and destination points are present`
- `route features: single-coordinate segment yields no line`
- `overlay: adds one source and four layers`
- `overlay: layers follow levelchange`
- `overlay: setRoute(null) empties the source and keeps layers`
- `overlay: setRoute resets progress`
- `overlay: destroy is idempotent`
- `camera: routeBounds per level and whole route`
- `camera: fitRoute passes padding, bearing and maxZoom to fitBounds`
- `camera: fitRoute falls back to the whole route`
- `camera: focusManeuver switches level and uses bearingBeforeDeg`
- `camera: walking mode clamps pitch to getMaxPitch`
- `camera: reducedMotion forces duration 0`
- `camera: out-of-range index throws RangeError`

Tests hand-build small `Route` and `Maneuver` literals; they do not call the router.

**Acceptance.**
```
npx vitest run packages/maplibre/test/route-features.test.ts packages/maplibre/test/route-overlay.test.ts packages/maplibre/test/camera.test.ts
npm run check
```

**Out of scope.** Arrows and animated dashes; gradients; other-level ghost lines; animated level transitions; following a live position.

---

## W8. CLI: validate and info

**Depends on:** W2, W3.

**Files.** `packages/cli/src/cli.ts`, `packages/cli/src/bin.ts`, `packages/cli/test/cli.test.ts`, `packages/cli/README.md` (replace).

**Public API.**
```ts
// cli.ts
export interface CliIo { readFile(path: string): Promise<string>; stdout(line: string): void; stderr(line: string): void }
export function run(argv: readonly string[], io: CliIo): Promise<number>;   // resolves the exit code
```
`bin.ts` starts with `#!/usr/bin/env node`, wires real `fs` and `process`, and sets `process.exitCode`.

**Commands.**
- `wayfind validate <file> [--json] [--strict]`
- `wayfind info <file> [--json]`
- `wayfind --help`, `wayfind --version`

**Behaviour rules.**
- Parse arguments with `node:util` `parseArgs`. No dependencies.
- `validate` prints one line per issue as `<severity> <code> [<featureId>] <message>`, then a summary line `N errors, M warnings`. Exit 0 with no errors, 1 with errors. `--strict` treats warnings as errors.
- `validate --json` prints the `ValidationReport` as JSON and nothing else.
- `info` validates first and exits 1 on errors. Otherwise it prints the venue ID and name, each level with its space count, and totals for occupants, openings, nodes, edges and connectors. `--json` prints the same as one object.
- Exit 2 for usage errors, unreadable files and invalid JSON, with a one-line message on stderr.

**Named tests** (inject a fake `CliIo`).
- `cli: validate on Harbour Mall exits 0 with 0 errors`
- `cli: validate on a broken venue exits 1 and lists each issue`
- `cli: --strict turns a warning into exit 1`
- `cli: --json prints only parseable JSON`
- `cli: info prints per-level space counts (14 and 7)`
- `cli: missing file exits 2`
- `cli: invalid JSON exits 2`
- `cli: unknown command exits 2 and prints usage`

**Acceptance.**
```
npx vitest run packages/cli
npm run build
node packages/cli/dist/bin.js validate packages/fixtures/venues/harbour-mall.venue.geojson
node packages/cli/dist/bin.js info packages/fixtures/venues/harbour-mall.venue.geojson
npm run check
```

**Out of scope.** A `route` command; format conversion; watch mode; colour output.

---

## W9. React bindings

**Depends on:** W4, W5, W6, W7.

**Files.** `packages/react/src/context.tsx`, `use-route.ts`, `venue-map-view.tsx`, `route-layer.tsx`; tests `packages/react/test/{context,use-route,venue-map-view,route-layer}.test.tsx`; `packages/react/README.md` (replace).

**Public API.**
```tsx
// context.tsx
export function WayfindProvider(props: { venue: Venue; router?: RoutingProvider; children?: React.ReactNode }): React.JSX.Element;
export function useVenue(): Venue;
export function useRouter(): RoutingProvider;
// use-route.ts
export type UseRouteState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; route: Route; maneuvers: Maneuver[][] }
  | { status: 'error'; reason: RouteFailureReason; message: string };
export function useRoute(request: RouteRequest | null, options?: ManeuverOptions): UseRouteState;
// venue-map-view.tsx
export interface VenueMapViewProps {
  /** Create the maplibre-gl map in the given container. */
  createMap: (container: HTMLElement) => MapLike & { remove(): void; once?(type: string, listener: () => void): unknown; loaded?(): boolean };
  Marker: MarkerConstructor;
  levelId?: LevelId;
  onLevelChange?: (levelId: LevelId) => void;
  theme?: Partial<VenueTheme>;
  labels?: AttachVenueOptions['labels'];
  onClick?: (event: VenueClickEvent) => void;
  onReady?: (controller: VenueMapController) => void;
  className?: string; style?: React.CSSProperties; children?: React.ReactNode;
}
export function VenueMapView(props: VenueMapViewProps): React.JSX.Element;
export function useVenueMap(): VenueMapController | null;
// route-layer.tsx
export function RouteLayer(props: { route: Route | null; progressM?: number | null; fit?: boolean | CameraOptions }): null;
```

**Behaviour rules.**
- `WayfindProvider` memoises `createLocalRouter(venue)` when no `router` is given. `useVenue` and `useRouter` throw a clear error outside the provider.
- `useRoute`:
  - `null` gives `idle`.
  - It calls `router.route` with an `AbortSignal` and aborts on change or unmount. A stale result never overwrites a newer one.
  - The effect is keyed on a stable serialisation of the request, so a new object with equal content does not re-run it.
  - `maneuvers` holds one array per leg, from `buildManeuvers`.
  - A failed result becomes `error` with its reason and message. A thrown or rejected provider becomes `error` with reason `provider-error`.
- `VenueMapView`:
  - Renders one `div`, calls `createMap` once on mount, waits for the map's `load` (or uses `loaded()` when already true), then calls `attachVenue`.
  - Children render only once the controller exists and receive it through `useVenueMap`.
  - `levelId` is controlled when provided; `onLevelChange` fires on `levelchange`.
  - `onClick` is subscribed through the controller. The latest callback is always used without re-attaching.
  - On unmount it destroys the controller, then calls `map.remove()`.
  - It works under React Strict Mode's double mount without leaking a map.
- `RouteLayer` must be inside `VenueMapView`. It creates one overlay, calls `setRoute` and `setProgress` when props change, and destroys the overlay on unmount. When `fit` is truthy it calls `fitRoute` each time `route` changes.
- No component touches `window` or `document` during render, so server rendering does not crash.

**Named tests** (`// @vitest-environment jsdom`, using `FakeMap` and `FakeMarker` from `@wayfind-sdk/maplibre/testing`).
- `context: hooks throw outside the provider`
- `context: default router is created once per venue`
- `useRoute: null request is idle`
- `useRoute: resolves success with one manoeuvre array per leg`
- `useRoute: failed route surfaces reason no-accessible-route`
- `useRoute: equal-content request objects do not refetch`
- `useRoute: a stale response is ignored after the request changes`
- `useRoute: rejected provider becomes provider-error`
- `VenueMapView: attaches after load and calls onReady once`
- `VenueMapView: children render only after the controller exists`
- `VenueMapView: controlled levelId calls setLevel`
- `VenueMapView: unmount destroys the controller and removes the map`
- `VenueMapView: strict mode leaves exactly one live map`
- `RouteLayer: sets route and progress and cleans up on unmount`
- `RouteLayer: fit calls fitBounds when the route changes`

**Acceptance.**
```
npx vitest run packages/react
npm run typecheck
npm run check
```

**Out of scope.** Prebuilt UI (search, step list, level picker); state management; Suspense data fetching; React Native.

---

## W10. Example app: Harbour Mall demo

**Depends on:** W9 (and so everything else).

**Files.** `examples/mall/package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`, `src/main.tsx`, `src/App.tsx`, `src/app-state.ts`, `src/styles.css`, `src/app-state.test.ts`, `README.md`. This brief may add dependencies to `examples/mall/package.json` and update the lockfile (`vite`, `@vitejs/plugin-react`, `maplibre-gl`, `react`, `react-dom`).

**Public API (internal to the example).**
```ts
// app-state.ts
export interface Destination { id: FeatureId; label: string; levelId: LevelId; group: string }
export function listEntrances(venue: Venue, locales?: readonly string[]): Array<{ id: FeatureId; label: string }>;
export function listDestinations(venue: Venue, locales?: readonly string[]): Destination[];   // occupants, then named restrooms; sorted by label
export function describeSteps(maneuvers: readonly Maneuver[], venue: Venue, destinationName: string): Array<{ text: string; distanceText: string }>;
export function progressForStep(maneuvers: readonly Maneuver[], index: number): number;   // offsetM of that manoeuvre
```

**Behaviour rules.**
- The app imports the fixture, calls `parseVenue`, and renders with `BLANK_STYLE`. It makes no network requests at runtime: no tiles, glyphs, sprites, fonts or analytics.
- Layout: a side panel (a bottom sheet under 720 px wide) and the map.
- Panel controls:
  - an entrance picker (three entrances);
  - a destination list with a text filter;
  - a "step-free route" switch;
  - a level switcher showing each level's `shortName`.
- With an entrance and a destination chosen, the panel shows total distance and walking time, then a numbered step list. Selecting a step calls `focusManeuver` and sets progress to that step's offset. "Overview" calls `fitRoute` and clears progress.
- A failed route shows a message per reason. `no-accessible-route` suggests turning off step-free.
- Clicking a store on the map selects it as the destination. The selected store is highlighted with `setSpaceState`.
- The level switcher follows the route: selecting a step on another level switches level.
- The step list is a real ordered list, and every control is keyboard reachable with a visible focus ring. Camera moves honour reduced motion.
- A "you are here" marker sits at the chosen entrance. It is built with DOM APIs, not HTML strings.
- The Vite config aliases the `@wayfind-sdk/*` packages to their sources, so `npm run dev` needs no prior build.

**Named tests.**
- `example: listEntrances returns the three entrances`
- `example: listDestinations includes occupants and restrooms, sorted`
- `example: describeSteps for west entrance to Tidewater Books reads Start walking / Turn left at Northlight Optics / Arrive at Tidewater Books`
- `example: progressForStep returns that manoeuvre's offset`

**Acceptance.**
```
npx vitest run examples/mall
npm run build -w examples/mall
npm run check
```
Manual check with `npm run dev -w examples/mall`:
- West Parking Entrance to Kelp & Co. Home shows an escalator step, and the map switches to Level 2 at that step.
- Turning on step-free changes the route to the elevator.
- Pixel Arcade with step-free on shows the "no step-free route" message.
- The browser network panel shows requests only to the dev server.

**Out of scope.** Search ranking; opening hours; persistence; deployment; visual regression tests; a basemap.

---

## W11. Golden integration tests, docs and size budget

**Depends on:** W4, W5, W6, W7.

**Files.**
- `packages/core/test/integration/golden-routes.test.ts`
- `packages/core/test/integration/__golden__/routes.json`
- `scripts/check-size.mjs`, `scripts/size-budget.json`, `scripts/test/check-size.test.ts`
- `docs/venue-format.md`, `docs/getting-started.md`, `docs/routing.md`, `docs/maplibre.md`, `docs/architecture.md`
- `README.md` (replace the root README)
- `CHANGELOG.md`
- Edit the root `package.json` only to add the script `"check:size": "node scripts/check-size.mjs"` and append it to `check`.

**Behaviour rules.**
- Golden tests run the real router and `buildManeuvers` on Harbour Mall for a fixed list of requests and compare a compact summary to `routes.json`. The summary per route is: distance rounded to 0.1 m, duration rounded to 0.1 s, level IDs, connector IDs used, and the formatted English step strings.
- The request list:
  - west entrance to Tidewater Books;
  - west entrance to Kelp & Co. Home, default and accessible;
  - Kelp & Co. Home to west entrance;
  - south entrance to Guest Services;
  - east entrance to Starboard Cinema;
  - west entrance via Copper Kettle Café to Tidewater Books;
  - west entrance to Pixel Arcade, accessible (expect failure `no-accessible-route`).
- The golden file is rewritten only when the env var `UPDATE_GOLDEN=1` is set. Review the generated strings by hand before committing, and note in the PR any that read badly.
- `check-size.mjs` bundles each of core and maplibre with esbuild (ESM, minified, `maplibre-gl` external, core external for the maplibre bundle), gzips the result, and fails if it exceeds the budget file. Starting budgets: core 15 kB, maplibre 10 kB. It prints a table of actual sizes. Export `measure(entry, externals): Promise<number>` for the test.
- Docs content:
  - `venue-format.md`: every kind, every property, defaults, each validation code with a one-line fix, and a minimal three-space example.
  - `getting-started.md`: install, parse a venue, compute a route, print steps (Node only, about 30 lines of code), then the map in about 30 more.
  - `routing.md`: cost model, step-free rules, connectors, `via`, `rank`, failure reasons, and the `RoutingProvider` contract for writing a remote adapter.
  - `maplibre.md`: who owns the map, layer and source IDs, theming, levels, markers, route overlay, camera helpers, and the fact that labels are DOM elements.
  - `architecture.md`: the package diagram, the boundary rules, and the known limits of the MVP.
- Every code sample in the docs is copied from a test that runs, or is itself exercised by a test in this brief.
- The root README states what the project is in two sentences, shows the Node quick start, links the docs, and states the licences (code MIT, fixture data CC0).

**Named tests.**
- `golden: each route summary matches routes.json`
- `golden: the accessible Pixel Arcade request fails with no-accessible-route`
- `golden: every successful route's manoeuvre offsets end at the leg distance`
- `docs: the getting-started Node sample runs and prints three steps`
- `size: measure returns a positive byte count for core`
- `size: an over-budget entry fails the check`

**Acceptance.**
```
UPDATE_GOLDEN=1 npx vitest run packages/core/test/integration
npx vitest run packages/core/test/integration scripts/test/check-size.test.ts
npm run check:size
npm run check
```

**Out of scope.** A docs website; generated API reference; publishing and release automation; React docs (W9 owns its README); translations.

---

## 4. Known limits of the MVP (state these in `docs/architecture.md`)

- The navigation graph is authored by hand. Nothing generates it from polygons.
- A point endpoint snaps to the nearest node, not the nearest edge.
- Labels are DOM markers with no collision handling.
- No arrows on the route line, no extruded walls, no basemap.
- English instructions only; the catalogue interface is the extension point.
- No remote routing adapter is shipped; `RoutingProvider` is the contract for one.
- Nothing is published to npm, and the package scope is a working name.

