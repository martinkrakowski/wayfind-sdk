# Production-quality 3D: quality bar, feasibility, verification, briefs (P1–P9)

> **Reconciliation with `mvp.md` (applies throughout).** This document was written before the SDK briefs were final.
> - Package scope: read `@wayfind/*` as `@wayfind-sdk/*`. The workspace tool is npm workspaces, not pnpm. Read `examples/demo` as `examples/mall`.
> - Venue model: use the types in `mvp.md` section 2 (levels, spaces, occupants, openings, connectors). "floors" means levels and "units" means spaces and occupants.
> - The fixture requirements below (three levels, atrium, connectors, 60 units) are met by the flagship venue brief `V1` in `venue.md`, not by the two-level Harbour Mall test fixture.
> - P-briefs start after the MVP's W6, W7 and W10, plus V1.

## 1. Quality bar

Each criterion has an id used by the audit, the tests and the briefs. "Golden" means a screenshot scene in section 3.

### Cartography (C)
- **C1 Depth reads at any pitch.** Units are extruded blocks; corridors and floor are flat. At pitch 0, adjacent units of the same category are still separated by a visible edge (golden at pitch 0 and 45).
- **C2 Roof and wall are distinct.** Sampled roof and camera-facing wall pixels differ by at least 1.25:1 luminance contrast at bearings 0, 90, 180 and 270.
- **C3 Roof colour is controlled.** The sampled roof pixel is within ΔE 3 of the theme token for every category, in both themes.
- **C4 Outlines.** Every unit has a rim edge at least 1 CSS px wide at zoom 19 and above, with at least 1.3:1 against its own roof.
- **C5 Grounding.** Blocks have a soft contact shadow on the floor; no block looks like it floats (golden, manual review).
- **C6 Label contrast.** Label text against the sampled roof under it is at least 4.5:1; halo is the roof or floor colour, at least 1.25 px. Checked from tokens in a unit test and from pixels in a browser test.
- **C7 Non-text contrast.** Route line, markers, focus ring and selected state are at least 3:1 against every surface they can sit on (floor and all category roofs), or carry a casing that is.
- **C8 Category palette.** Category roofs sit in one lightness band (L* within 6 of each other) so one label colour passes on all. Categories never rely on colour alone: icon or label carries the meaning. Any two category colours differ by ΔE at least 10, also under simulated deuteranopia and protanopia.
- **C9 Light and dark.** Both themes pass C2 to C8. Theme switch needs no style reload and completes within 400 ms without a blank frame.
- **C10 Edges are clean.** No stair-stepping on extrusion edges at DPR 2 on the high and balanced quality tiers; no z-fighting shimmer during a slow orbit.

### Multi-floor (F)
- **F1 Floor switch** completes in 350 ms or less; no frame shows both floors at full opacity or neither.
- **F2 Direction cue.** Going up and going down are visually distinguishable in the transition.
- **F3 Ghosting.** The floor below is visible through atrium voids at reduced contrast; ghosted geometry never shows labels and is never clickable.
- **F4 Connectors in 3D.** Elevators, escalators and stairs have distinct 3D forms and icons, identifiable without colour; the pair of connectors on adjacent floors lines up in stacked view.
- **F5 Stacked overview.** A multi-floor route can be shown with floors stacked vertically, the route continuous across floors, and labels sitting on the correct floor.
- **F6 State survives.** Selection, route and camera padding persist across floor changes.

### Route (R)
- **R1 Depth-correct.** A route on the floor is hidden by blocks that are in front of it; it never paints over a roof at full strength.
- **R2 Never lost.** Occluded stretches remain traceable (an x-ray ghost at reduced opacity).
- **R3 Walked vs remaining** differ by colour, by at least 3:1 luminance against each other or by casing, and by a non-colour cue (chevrons only on the remaining part).
- **R4 Progress** animates smoothly to an arbitrary fraction with no geometry rebuild per frame, and the boundary is within 0.5 m of the requested point.
- **R5 Direction chevrons** point along travel, are evenly spaced, and stay legible from zoom 18 to 22.
- **R6 Corners are rounded** (fillet radius 0.5 to 1 m); no spikes at sharp turns; round caps and joins.
- **R7 Floor-change markers** at each connector state the mode and the target level, and switch floor when activated.
- **R8 Multi-leg routes** render as one continuous line with one progress value.

### Camera and motion (M)
- **M1 Named easing.** All camera moves use theme easing curves; no linear camera moves. Duration scales with distance and rotation, clamped to 250 to 1200 ms.
- **M2 Presets.** Overview, step, walking and unit-focus presets reproduce the app's values above.
- **M3 Padding-aware fit.** After any framing call settles, every target point projects inside the padded rectangle, with at least 16 px margin, at any pitch up to 70.
- **M4 Shortest rotation,** bearing rate capped (default 120 degrees per second), no overshoot.
- **M5 Turn anticipation.** In step and walking views the next step's coordinate is inside the padded rectangle and the current step sits in the lower 60% of it.
- **M6 Interruptible.** A new command or a user gesture cancels the running move without a jump.
- **M7 Reduced motion.** With `prefers-reduced-motion: reduce`: camera changes in one frame, no pulse loop, no route sheen, floor switch is an opacity fade of 150 ms or less. Verified with real media emulation.
- **M8 Idle is idle.** With nothing animating, the map issues zero repaints per second.

### Labels and markers (L)
- **L1 Priority.** Destination, origin and selected unit labels are always shown; anchor tenants beat inline stores; amenities icons beat small-store labels.
- **L2 No overlap** between labels, or between labels and always-visible markers.
- **L3 Fit.** A unit label appears only when the unit is wide enough on screen to hold it; labels sit at the visual centre (pole of inaccessibility), on the roof, at every pitch.
- **L4 Icon set.** One original icon family (24 px grid) covering restroom, accessible restroom, elevator, escalator, stairs, entrance, parking, information, ATM, food, first aid, baby care, exit.
- **L5 Depth-aware HTML markers.** Markers nearer the camera stack above farther ones; a marker whose ground point is hidden by a block fades to 40% unless it is ranked always-visible.
- **L6 "You are here".** Floor-aligned pulse ring, 1.8 s period, compositor-only animation; static ring under reduced motion; has an accessible name.
- **L7 Text size.** Minimum 12 CSS px; scales with the root font size.

### Performance (B)
Reference devices: a 2022-class mid-range Android phone and an iPhone SE (3rd generation) class device. Lab proxy: desktop Chrome with 4x CPU throttling.
- **B1 Frame rate.** During the scripted camera tour: median at least 55 fps, 95th-percentile frame time 22 ms or less, no frame over 50 ms. Floor switch: no frame over 34 ms.
- **B2 First render.** From `createIndoorMap()` to first idle with the default floor drawn: 1.2 s or less on the lab proxy, 2.0 s or less on the reference phone, venue already fetched.
- **B3 Bundle.** `@wayfind/maplibre` own code 40 kB gzip or less; `@wayfind/core` 25 kB; `@wayfind/react` 6 kB; MapLibre is a peer dependency and is reported but not gated; three.js is never in the default entry.
- **B4 Geometry.** 80,000 triangles or fewer for the visible floor plus ghosts on the flagship venue; per-floor render GeoJSON 250 kB gzip or less; simplification tolerance 2 cm.
- **B5 LOD.** Three zoom bands with documented content; rims and small labels drop out below their band.
- **B6 Layers.** 60 or fewer visible style layers at any time.
- **B7 Memory and stability.** JS heap under 150 MB after a 5-minute soak; no WebGL context loss; context loss is recovered if it happens.

### Accessibility of the map (A)
- **A1 Equivalent content.** Every unit, amenity and route step visible on the map is reachable in a DOM list that screen readers can use; selecting in the list selects on the map.
- **A2 Keyboard.** The map is focusable with a visible focus ring; arrows pan, plus and minus zoom, documented keys rotate, pitch and change floor; Escape clears selection; no keyboard trap.
- **A3 Focus on the map.** The focused unit gets a focus ring at least 3:1 against its surroundings and is brought into view.
- **A4 Announcements.** Floor changes, selection and step changes are announced through a polite live region.
- **A5 Pointer alternatives.** Every multi-touch gesture has a single-pointer control (zoom, rotate, pitch, floor).
- **A6 Target size.** Interactive markers are at least 24 by 24 CSS px (44 preferred).
- **A7 Not colour alone,** for selection, progress, categories and connectors.
- **A8 High contrast.** A high-contrast theme exists and is used under `prefers-contrast: more`; `forced-colors` does not break HTML markers.

---

## 2. MapLibre feasibility audit

Status: **Native** (style layers and public API), **Workaround** (native pieces used indirectly), **Custom** (custom layer or three.js), **No** (not achievable; accepted limit).

| Id | How | Status | Honest limit and workaround |
|---|---|---|---|
| C1 | `fill-extrusion` layers with data-driven `-height` and `-base`; flat `fill` for floor and corridors | Native | None |
| C2 | Root `light` via `setLight` (`anchor`, `position`, `color`, `intensity`; all verified). Use `anchor: 'viewport'` so camera-facing walls are lit the same at every bearing | Native | One directional light for the whole map. **No per-face lighting or colour control.** `fill-extrusion-roof-color` is in the spec but not implemented in JS (verified: support field is a tracking issue). Workaround: roof and wall are separate extrusion layers (see C4) so each has its own colour |
| C3 | Roof is its own layer, so its colour is a token; lighting still multiplies it | Workaround | Rendered colour is not the token; it depends on light intensity and colour luminance. Workaround: calibrate. A test samples roof pixels; the theme builder exposes a `roofCompensation` factor tuned until ΔE passes. `fill-extrusion-vertical-gradient` (verified, layer-level boolean) is tuned for tall buildings; decide on or off for 3 m walls by golden image |
| C4 | Fill-extrusions have no outline property. Ground-level `line` layers do not line up with roofs under perspective, even at pitch 0 (a 3 m roof is displaced by tens of pixels at zoom 21) | Workaround | **Rim cap:** wall layer extrudes the full footprint 0 to h in the wall colour; roof layer extrudes the footprint inset by about 0.2 m from h to h+0.05 in the roof colour. The exposed wall top is the outline, and it is real 3D geometry. Needs a polygon inset step (P1, zero-dependency; fallback is no rim for polygons where the inset fails). Rim is under 1 px below about zoom 18, which the LOD accepts. `fill-extrusion-rounded-corner-distance` (verified, 6.2) can soften corners |
| C5 | Ambient occlusion properties exist in the spec but are **not implemented in any SDK** (verified in the spec text). No cast shadows | Workaround | Contact shadow: a `line` layer on unit footprints under the extrusions with `line-blur`, plus an optional `fill` with `fill-translate` as a short drop shadow. Both are flat and cheap. Not physically correct; reads well at pitch up to about 60 |
| C6, C7 | `text-halo-*`; contrast is a token-level calculation plus pixel sampling | Native | Text is SDF: no sub-pixel font hinting, one weight per font stack |
| C8 | `match` expression on a category property | Native | None |
| C9 | Build layers from a theme object; switch with `setPaintProperty` and `setLight` (constant properties transition; verified transition flags) | Native | Data-driven colours (the category `match`) switch instantly, not faded. Acceptable; or fade a full-map overlay for 150 ms |
| C10 | `canvasContextAttributes: { antialias: true }` (verified; default is false; WebGL2 only) | Native | MSAA must be chosen at context creation and costs fill rate on phones. Quality tier decides it; `setPixelRatio` (verified) allows dynamic resolution afterwards |
| F1, F2 | Per-floor layer groups. Animate layer-level uniforms only: `fill-extrusion-opacity`, `fill-layer-opacity` and `line-layer-opacity` (verified, 6.0), `text-opacity`, and `*-translate` (verified, all layer-level) for a small upward or downward slide | Native | Changing a filter or `visibility` triggers worker re-layout and a hitch. Workaround: keep the active floor and its neighbours laid out and drive only opacity and translate. `global-state` (verified, 5.6; `setGlobalStateProperty` verified) can drive `visibility`; whether it avoids re-layout is to confirm |
| F3 | Ghost below as a flat `fill` with `fill-layer-opacity`, visible through holes in the active floor slab | Native | Needs floor footprints with void holes in the venue format. Translucent extrusions do not show internal faces (verified in the spec text: only the nearest surface is drawn), so extruded ghosts are also clean |
| F4 | Connector geometry generated as extrusions: elevator as a taller shaft prism; stairs and escalators as a run of tread slabs with rising `base` and `height` | Workaround | No sloped surfaces in `fill-extrusion` (`fill-extrusion-roof-shape` is in the spec, not implemented in JS). Treads read as stairs. Smooth escalator ramps need a custom layer (P9) |
| F5 | Stacked view: each floor's `base` and `height` offset by level times spacing. Labels use `symbol-height-offset` (verified, 6.6, data-driven, point placement only). Camera looks at the active floor with `setCenterClampedToGround(false)` and `setCenterElevation` or `elevation` in camera options (all verified) | Workaround | **Lines cannot be elevated** (no elevation property on `line` in 6.21, verified). In stacked view the route is drawn as a ribbon of thin extruded polygons, which depth-tests natively but has per-feature colour only (no gradient) and metric width. HTML markers have no altitude option (none in `MarkerOptions`); offset them on screen by `h x pixelsPerMetre x sin(pitch)` |
| R1 | Route `line` layers placed **below** the unit extrusion layers. Extrusions paint over them wherever a block is in front, which is exactly correct for a line lying on the floor | Native | To confirm on 6.x in the P1 spike (behaviour known from earlier versions: 2D layers are ordered by the style, not depth-tested). A route that must rise above floor level needs the ribbon (F5) or a 3D custom layer |
| R2 | Second copy of the line above the extrusions with `line-layer-opacity` about 0.25 | Native | Slight double-draw where not occluded; tune so it is invisible there |
| R3, R4 | `line-gradient` with a `step` on `['line-progress']`, on a GeoJSON source with `lineMetrics: true` (requirements verified). Progress = one `setPaintProperty` per frame | Native | `line-progress` works only inside `line-gradient` (verified). `line-gradient` cannot combine with `line-dasharray` or `line-pattern` (verified). Line width cannot vary along the line, so "walked is thinner" needs separate features. No line-trim property exists in 6.21. One gradient per feature: multi-leg and multi-floor routes map global progress to per-leg progress in code |
| R5 | Depth-correct option: a `line-pattern` layer (chevron image via `addImage`) under the extrusions, on a source holding only the remaining part. Alternative: `symbol-placement: 'line'` | Native | Pattern scale is tied to line width and zoom-dependent values step at integer zooms. Symbol chevrons are never occluded, so they break R1; use them only in top-down view. No native animation: a moving highlight is a second gradient layer updated per frame, which forces continuous repaint (conflicts with M8; opt-in, capped at 30 fps, off on low tier) |
| R6 | Fillet the polyline in code before `setData`; `line-join: round`, `line-cap: round` | Native | None |
| R7 | HTML markers or a symbol layer at connector points | Native | None |
| R8 | One feature per leg and floor, one progress mapper | Native | None |
| M1 | `easeTo({ easing })` with a JS cubic-bezier; `flyTo` for long moves | Native | None |
| M2 | Camera options; `maxPitch` must be raised (default 60, verified; the app uses 68) | Native | None |
| M3 | `cameraForBounds` and `fitBounds` take padding and bearing (verified; note the 6.x `absolutePadding` flag, which becomes the default in version 7) | Workaround | The fit ignores pitch, so tilted fits overflow at the far edge. Workaround: compute the fit in the bearing-rotated frame, scale the far extent for pitch, then verify by projecting the points and correcting zoom once |
| M4 | `easeTo` normalises bearing to the shortest path (to confirm); rate cap is applied by lengthening duration | Native | None |
| M5 | Padding biases the focal point (extra top padding pushes the centre down); bearing blends toward the outgoing heading | Native | Without live positioning this is per-step, not continuous |
| M6 | `map.stop()`, move events with `originalEvent` | Native | None |
| M7 | MapLibre skips animations under reduced motion unless `essential: true` (verified in the type docs); there is also a `reduceMotion` map option for gesture inertia | Native | Do not rely on the implicit behaviour. The SDK always passes `essential: true` and applies its own policy, so behaviour is explicit and testable |
| M8 | Do not animate style properties when idle | Native | Any per-frame style update re-renders the whole map. Pulses must be CSS on HTML markers, not animated circle layers |
| L1, L2 | `symbol-sort-key`, `text-optional`, `icon-optional`, `text-overlap` and `icon-overlap` (verified), `text-variable-anchor-offset` (verified), layer order for priority, a top "pinned" layer for selected and destination | Native | Collision is screen-space and re-evaluated a few times per second with a fade (`fadeDuration`, verified); placement is not perfectly stable while rotating |
| L3 | Per-feature `labelMinZoom` computed from unit size and text length; anchor at pole of inaccessibility; `symbol-height-offset` puts labels on roofs | Native | Offset applies to point placement only |
| L4 | Icons registered at runtime with `addImage` (SDF for tinting) | Native | Fonts: with no `glyphs` URL, 6.x renders from local fonts (verified in the spec text), which is not deterministic across platforms. Root `font-faces` exists in the spec; its JS support is to confirm. Fallback: ship glyph PBFs for one open-licence font in the package |
| L5 | HTML markers sit above the canvas and are never depth-tested. `opacityWhenCovered` applies to terrain only (verified) | Workaround | Sort by projected y for stacking. For occlusion, `queryRenderedFeatures` at the marker's screen point on the extrusion layers: if it hits a block that does not contain the marker's coordinate, the marker is covered. Throttle to move end plus every 100 ms during moves. Binary, not per-pixel |
| L6 | HTML marker with `pitchAlignment: 'map'` (verified) and a CSS transform and opacity animation | Native | None |
| L7 | `text-size` scaled by a renderer option | Native | Browser zoom does not scale canvas text by itself |
| B1 to B7 | `pixelRatio` cap and `setPixelRatio`, MSAA choice, per-floor GeoJSON sources (`tolerance`, `buffer`, `promoteId`, `updateData` diffs; all verified), layer `minzoom` and `maxzoom` | Native | 6.x ships as ESM with a separate worker file (dist: main about 1.12 MB and worker about 0.52 MB minified, before gzip). That is fixed cost; only our own code is budgeted. Indoor geometry is small, so the real costs are fill rate, MSAA and symbol layout, not triangles |
| A1 to A8 | The canvas is opaque to assistive technology. MapLibre provides keyboard pan, zoom and rotate, and custom-element markers leave focus handling to the application (verified in the marker docs) | Workaround | The SDK must build the DOM mirror, live region, focus ring and extra key bindings itself (P6) |
| True 3D extras | `CustomLayerInterface` with `renderingMode: '3d'` shares the depth buffer (verified); render input provides projection matrices | Custom | Needed only for a rounded tube route with a gradient at height, sloped escalators, or real shadows. three.js roughly doubles our shipped code; optional entry point only (P9) |

---

## 3. Visual verification method

### 3.1 Deterministic scene harness
- The example app accepts `?harness=1&scene=<id>&theme=<light|dark>`. In harness mode it exposes `window.__wayfind = { ready(): Promise<void>, applyScene(id), map, renderer }`.
- A scene is data: floor, floor mode, camera (centre, zoom, bearing, pitch, padding), selection, hover, focus, route (origin, destination, step-free), progress fraction, active step, markers.
- Determinism settings in harness mode: `fadeDuration: 0`, all SDK motion forced to duration 0, fixed `pixelRatio`, bundled font, no network. `ready()` resolves after the map's `idle` event and `document.fonts.ready`.
- Scenes live in one file so the golden set, the perf tour and the manual checklist all use the same ids.

### 3.2 Golden image set
Playwright `toHaveScreenshot`, viewport 1280x800 at DPR 1 for all scenes, plus 390x844 at DPR 2 for the scenes marked (phone). Both themes. About 30 scenes, about 80 images.

| Id | Scene | Covers |
|---|---|---|
| G01 | Overview, pitch 0, bearing 0 | C1, C4, L1, L2 |
| G02 | Overview, pitch 45, bearing 30 (phone) | C1, C2, C5 |
| G03 to G06 | Same spot, pitch 50, bearings 0, 90, 180, 270 | C2, C10 |
| G07 | Category swatch venue (one block per category) | C3, C8 |
| G08 | Zoom 17, 18.5, 20, 22 strip | B5, L3 |
| G09 | Hover; G10 selected; G11 keyboard focus | C7, A3 |
| G12 | Route overview, progress 0 (phone) | R1, R2, R5, M3 |
| G13 | Route, progress 0.4, step view pitch 40 | R3, R4, M5 |
| G14 | Route, walking view pitch 68, zoom 21.5 (phone) | R1, R2, M2 |
| G15 | Route passing behind a tall anchor block | R1, R2 |
| G16 | Sharp-turn route close-up | R6 |
| G17 | Two-leg route with a via point | R8 |
| G18 | Level 2 single mode over an atrium | F3 |
| G19 | Connectors close-up: elevator, escalator, stairs | F4 |
| G20 | Stacked view with a three-floor route (phone) | F5, R7 |
| G21 | "You are here" plus numbered step dot plus destination | L5, L6 |
| G22 | Dense label area at zoom 19 and 20 | L1, L2 |
| G23 | Desktop panel padding; G24 phone sheet padding at half height (phone) | M3 |
| G25 | High-contrast theme overview | A8 |
| G26 | Low quality tier overview | B5 |

Rules:
- Goldens are generated and compared only inside a pinned Playwright Docker image with software GL, so rasterisation is identical everywhere. Local runs outside the container never update goldens.
- Thresholds: `maxDiffPixelRatio: 0.002`, per-pixel `threshold: 0.2`. Any update needs a reviewer to look at the diff images.
- Size: about 80 PNGs. Decide whether to use Git LFS before the first commit of goldens.

### 3.3 Numeric assertions (less brittle than pixels; run in the same Playwright session)
- **Framing:** project every target point with `map.project`; assert inside the padded rectangle (M3, M5).
- **Colour:** read canvas pixels at projected roof, wall, floor, route and label positions; assert ΔE to token (C3), contrast ratios (C2, C4, C6, C7).
- **Occlusion:** at a known point where the route is behind a block, the sampled pixel is the roof colour blended with at most the x-ray opacity (R1, R2).
- **Labels:** `queryRenderedFeatures` on label layers; pinned and rank-1 labels are all present in G01 and G22; bounding boxes do not intersect (L1, L2).
- **Motion:** sample centre, zoom, bearing and pitch on every `render` event during a move; assert monotonic eased progress, no overshoot, bearing rate cap, duration within 10% (M1, M4). Under `page.emulateMedia({ reducedMotion: 'reduce' })`, assert the camera changes within one frame, the pulse has no running animation, and no repaint occurs 500 ms later (M7, M8).
- **Idle:** count `render` events for 2 s with nothing happening; expect 0 (M8).
- **Theme tokens (unit test, no browser):** `validateTheme()` computes C6, C7, C8 from tokens.

### 3.4 Performance measurement
- `scripts/perf/tour.ts`: Playwright drives the harness through a fixed tour (overview orbit, zoom in, route overview, eight steps, walking view, three floor switches, stacked view). In-page collector records `requestAnimationFrame` intervals; output is JSON with median fps, p95 and p99 frame time, longest frame, per-segment numbers.
- `scripts/perf/first-render.ts`: `performance.mark` at `createIndoorMap` and at first idle; 10 runs; reports median and p90 (B2).
- Modes: lab (headed Chrome with the real GPU and CDP `Emulation.setCPUThrottlingRate` 4); device (Android Chrome through `connectOverCDP` after `adb forward`); iOS Safari (manual: open `?harness=1&perf=1`, which runs the same tour and shows the JSON on screen).
- CI honesty: CI runs on software GL, so absolute fps there is meaningless. CI compares the tour against the stored baseline from the same runner type and warns on a regression over 25%; it does not gate. The B1 and B2 gates are run on devices before a release and recorded in `docs/perf/`.
- Bundle: `size-limit` with one entry per package and a check that the default `@wayfind/maplibre` entry does not import `three`.
- Geometry: a script counts vertices and estimates triangles per floor from the render geometry (B4) and counts visible layers per scene (B6).

### 3.5 Manual review checklist (per release, both themes, one phone and one desktop)
1. Slow full orbit at pitch 55: no shimmer, no popping walls, shading consistent.
2. Pinch from zoom 17 to 22: LOD changes are not abrupt; labels do not flicker.
3. Top-down overview: every store boundary is visible; nothing looks flat or merged.
4. Start a route: line is obviously on the floor, passes behind blocks, and can still be traced.
5. Step through every step: turns appear on the correct side; the next turn is visible; no camera swing over 180 degrees.
6. Walking view: route ahead is visible; labels are readable; no block fills the screen.
7. Floor switch up and down ten times quickly: no stuck half-faded floor, direction cue is clear.
8. Stacked view of a three-floor route: connectors line up; route reads as continuous.
9. Open and drag the phone sheet: route reframes once after it settles; attribution stays visible.
10. OS reduced motion on: no pulse, no camera animation, no sheen.
11. Keyboard only: reach the map, move it, pick a store from the list, start a route, change floor, leave the map.
12. Screen reader (VoiceOver and TalkBack): map has a name; store list is read; floor change is announced.
13. 200% browser zoom and large system text: markers and tags do not clip.
14. Sunlight check on a phone at full brightness: route and labels still legible in the light theme.
15. Side-by-side with the commercial baseline screenshots (kept outside the repo): list anything where ours is weaker.

---

## 4. Briefs

This section is self-contained and is meant to be saved in the public repo as `docs/briefs/polish-3d.md`. Paths are relative to the repo root.

### Assumptions and dependencies on the SDK briefs

| Assumed to exist | Needed for |
|---|---|
| pnpm workspace with `packages/core` (`@wayfind/core`), `packages/maplibre` (`@wayfind/maplibre`), `packages/react` (`@wayfind/react`), vitest, TypeScript | All briefs |
| `examples/demo`: a Vite app that renders the flagship venue | P1 onward |
| Venue model in core: floors with `id`, `ordinal` and a footprint polygon whose holes are atrium voids; units with `id`, `floorId`, `category`, `name`, polygon, optional `height` and `rank`; openings (doors, entrances); connectors with `kind` (`elevator`, `escalator`, `stairs`, `ramp`), footprint, and the floors they join | P1, P4, P5 |
| Route model in core: ordered legs, each with `floorId`, coordinates and length in metres; steps with coordinate, floor and kind; connector transitions between legs | P2, P3, P5 |
| A basic renderer in `@wayfind/maplibre` that creates the map and adds venue sources | P1 extends it |
| `maplibre-gl` pinned at 6.21 or later as a peer dependency | Uses `line-layer-opacity`, `fill-layer-opacity` (6.0), `symbol-height-offset` (6.6), `fill-extrusion-rounded-corner-distance` (6.2) |

**Fixture venue requirements** (ask the fixture brief for these): at least three levels; one atrium void spanning two levels; one elevator, one escalator pair, one stair; at least three category groups and 60 units; two anchor tenants with long names; several kiosks under 10 m2; three named entrances; restrooms on every level; one route that passes behind a large block; one route that changes floor twice.

**Order and size**

| Id | Title | Size | Depends on |
|---|---|---|---|
| P1 | Theme tokens and 3D cartography | L | SDK core, renderer, fixture |
| P2 | Route rendering | M | P1 |
| P3 | Camera and motion director | M | P1 (P2 for route framing tests) |
| P4 | Labels, icons and markers | M | P1 |
| P5 | Multi-floor: ghosting, connectors, transition, stacked view | L | P1, P2, P4 |
| P6 | Interaction states and map accessibility | M | P1, P4 |
| P7 | Verification suite: goldens, motion assertions, perf, size | M | P1 (bootstraps it); grows with each brief |
| P8 | Performance: render-geometry build, LOD, quality tiers | M | P1, P7 |
| P9 | Optional three.js layer (experimental) | M | P2, P5, P7 |

P1, P2 and P3 give the biggest visual jump: the map looks 3D and finished, the route looks right, and the camera feels designed. P3 and P4 can run in parallel after P1. P7's harness is bootstrapped inside P1 so every brief can add goldens as it lands.

**Shared conventions**
- All layer ids start with `wf-`. Layer order is owned by one function, `layerOrder()`, in `packages/maplibre/src/style/order.ts`; every brief adds its layers there and nowhere else.
- No hex colour, duration or height appears outside `theme/`. Everything reads from the theme object.
- Every brief adds its scenes to `examples/demo/src/harness/scenes.ts` and its goldens to `tests/visual/`.
- Do not name any commercial indoor-mapping vendor in code, comments, tests, commit messages or docs. Say "the commercial baseline" if a comparison is needed.

---

### P1. Theme tokens and 3D cartography

**Goal.** The flagship venue renders as a lit, extruded, outlined 3D model with a calibrated category palette in light and dark, and a screenshot harness proves it. Meets C1 to C10.

**Spike first (half a day; record results in `docs/briefs/polish-3d-spike.md`).**
1. A `line` layer below a `fill-extrusion` layer is hidden by blocks in front of it at pitch 60; the same line above is not.
2. Sampled roof colour versus token at light intensities 0.2, 0.4, 0.6 for a light and a dark colour; choose defaults and the compensation rule.
3. `fill-extrusion-vertical-gradient` on versus off at 3 m height.
4. Root `font-faces` with a bundled font file renders text in the JS renderer. If not, use glyph PBFs.
5. Animating `fill-extrusion-opacity` and `fill-extrusion-translate` every frame does not trigger worker re-layout.

**Files.**
- `packages/maplibre/src/theme/types.ts`: `WayfindTheme` and token types.
- `packages/maplibre/src/theme/light.ts`, `dark.ts`, `highContrast.ts`: built-in themes.
- `packages/maplibre/src/theme/createTheme.ts`: `createTheme(base, overrides)` deep merge; `themeFromCssVariables(element, map)` to read a host app's CSS custom properties.
- `packages/maplibre/src/theme/validate.ts`: `validateTheme(theme): ThemeViolation[]` (contrast, lightness band, ΔE, colour-vision simulation).
- `packages/maplibre/src/theme/color.ts`: sRGB to Lab, WCAG contrast, ΔE, mix, CVD simulation. No dependencies.
- `packages/maplibre/src/geometry/inset.ts`: `insetPolygon(polygon, metres)`; mitre offset with limit; returns `null` when the result self-intersects or collapses.
- `packages/maplibre/src/geometry/derive.ts`: `deriveRenderGeometry(venue, theme)`; per floor: floor slab, unit walls, unit roofs (inset), contact-shadow outlines. Memoised per floor.
- `packages/maplibre/src/style/buildStyle.ts`: sources and layers from venue plus theme.
- `packages/maplibre/src/style/layers/cartography.ts`: the layer definitions below.
- `packages/maplibre/src/style/order.ts`: `layerOrder()`.
- `packages/maplibre/src/renderer.ts`: options and `setTheme`.
- `packages/maplibre/assets/fonts/`: one open-licence font and its licence file.
- `examples/demo/src/harness/index.ts`, `scenes.ts`: harness and scenes G01 to G08.
- `tests/visual/playwright.config.ts`, `tests/visual/cartography.spec.ts`, `tests/visual/sample.ts` (pixel sampling helpers), `tests/visual/Dockerfile`.

**Layer stack, bottom to top.**
1. `wf-background` (background).
2. `wf-floor` (fill): floor footprint with void holes.
3. `wf-floor-edge` (line): footprint outline.
4. `wf-unit-contact` (line, blurred): contact shadow around unit footprints.
5. `wf-unit-drop` (fill with `fill-translate`): optional short drop shadow.
6. Reserved slot `route-under` (P2).
7. `wf-unit-wall` (fill-extrusion): full footprint, 0 to h, wall colour.
8. `wf-unit-roof` (fill-extrusion): inset footprint, h to h + cap, category colour through `match`, feature-state for hover, selected, focus.
9. Reserved slots `route-over`, `connectors`, `labels`, `pinned` (P2, P4, P5).

**API.**

```ts
export interface WayfindTheme {
  name: string
  scheme: 'light' | 'dark'
  color: {
    background: string; floor: string; floorEdge: string; void: string
    unit: {
      default: string
      byCategory: Record<string, string>
      wall: string | { darken: number }   // fixed colour, or derive from each roof colour
      hover: string; selected: string; selectedWall: string; disabled: string; focusRing: string
    }
    label: { text: string; halo: string; muted: string; onSelected: string }
    route: { line: string; casing: string; walked: string; walkedCasing: string; glow: string; chevron: string }
    connector: { elevator: string; escalator: string; stairs: string; ramp: string; icon: string }
    marker: { here: string; hereRing: string; step: string; stepText: string; destination: string; entrance: string }
    ghost: { fill: string; edge: string }
    shadow: string
  }
  elevation: { unitHeight: number; navUnitHeight: number; rimWidth: number; roofCap: number; connectorHeight: number; floorSpacing: number }
  light: { anchor: 'viewport' | 'map'; position: [number, number, number]; color: string; intensity: number; roofCompensation: number; verticalGradient: boolean }
  shadow: { contactWidthPx: number; contactBlurPx: number; contactOpacity: number; dropOffsetPx: [number, number]; dropOpacity: number }
  opacity: { ghostBelow: number; ghostAbove: number; xray: number; stackedInactive: number }
  route: { widthStops: [number, number][]; casingPx: number; cornerRadiusM: number; chevronSpacingPx: number; sheen: boolean }
  type: { fontStack: string[]; unitSizeStops: [number, number][]; amenitySizePx: number; haloWidthPx: number; maxWidthEm: number; scale: number }
  motion: MotionTokens   // defined in P3
  lod: { rimMinZoom: number; contactMinZoom: number; blockMinZoom: number }
}

export interface IndoorMapOptions {
  venue: Venue
  theme?: WayfindTheme | 'light' | 'dark' | 'auto'   // 'auto' follows prefers-color-scheme and prefers-contrast
  floorId?: string
  quality?: 'auto' | 'high' | 'balanced' | 'low'     // P8; P1 implements 'high' only
  motion?: 'auto' | 'full' | 'reduced'               // P3
  padding?: { top: number; right: number; bottom: number; left: number }
  maxPitch?: number                                   // default 75
  harness?: boolean                                   // deterministic mode for tests
}

interface IndoorMap {
  setTheme(theme: WayfindTheme | 'light' | 'dark' | 'auto'): void
  getTheme(): WayfindTheme
  readonly ready: Promise<void>   // first idle; replaces fixed start-up delays in host apps
}
```

Default tokens to start from (tune in the spike): unit height 3 m; rim 0.2 m; cap 0.05 m; light `viewport` anchor, position `[1.15, 210, 30]`, intensity 0.35; light-theme categories as pale tints in one lightness band; label text dark slate on light, near-white on dark.

**Work order.**
1. Run the spike and write down results.
2. Colour utilities and `validateTheme` with unit tests.
3. Theme types and the three built-in themes; make them pass `validateTheme`.
4. `insetPolygon` and `deriveRenderGeometry` with unit tests (rectangles, L-shapes, polygons with holes, slivers that must return `null`).
5. `buildStyle` and the cartography layers; wire into the renderer; `antialias: true`.
6. `setTheme` using paint-property updates and `setLight`, without reloading the style.
7. Harness, scenes G01 to G08, Playwright in Docker, first goldens.
8. Pixel-sampling tests for C2, C3, C4, C6; adjust `roofCompensation` until they pass.

**Tests.**
- Unit: colour maths against known values; `validateTheme` flags a deliberately bad theme; inset geometry cases; `buildStyle` snapshot of layer ids and order.
- Visual: G01 to G08 in light and dark.
- Numeric in browser: roof ΔE 3 or less per category; roof-to-wall contrast at four bearings; rim width at zoom 19; theme switch finishes within 400 ms and produces no blank frame.

**Acceptance.**
```
pnpm --filter @wayfind/maplibre test
pnpm --filter @wayfind/maplibre exec tsc --noEmit
pnpm test:visual -- cartography
pnpm --filter demo dev    # open /?harness=1&scene=G02&theme=dark and compare with the golden
```

**Out of scope.** Route, labels beyond a plain name label needed for C6, multi-floor, hover and selection behaviour (the feature-state hooks exist; P6 drives them), LOD tiers other than the three `lod` zoom thresholds, build-time geometry (P8), open-top "walls only" unit style, textures and patterns.

---

### P2. Route rendering

**Goal.** A route that lies on the floor, passes behind blocks, stays traceable, shows progress smoothly and shows direction. Meets R1 to R6 and R8.

**Depends on.** P1 (layer slots, theme, harness); core route model.

**Files.**
- `packages/maplibre/src/route/geometry.ts`: `filletPolyline(coords, radiusM)`, `sliceAlong(coords, fromM, toM)`, `progressToLeg(route, fraction)`.
- `packages/maplibre/src/route/layers.ts`: layer definitions.
- `packages/maplibre/src/route/chevron.ts`: draws the chevron image on a canvas from theme colours and registers it.
- `packages/maplibre/src/route/RouteController.ts`: public behaviour.
- `tests/visual/route.spec.ts`; scenes G12 to G17.

**Layers.** In slot `route-under` (below the extrusions): `wf-route-glow` (wide, blurred, low opacity), `wf-route-casing`, `wf-route-line` (`line-gradient` with a step at the progress fraction between walked and remaining colours; source has `lineMetrics: true`), `wf-route-chevrons` (`line-pattern`, on a second source that holds only the remaining part). In slot `route-over` (above the extrusions): `wf-route-xray`, a copy of the line with `line-layer-opacity` from `theme.opacity.xray`.

**API.**
```ts
interface RouteDrawOptions {
  progress?: number                 // 0..1 over the whole route, default 0
  showChevrons?: boolean            // default true
  showWalked?: boolean              // default true; false hides the walked/remaining distinction
  sheen?: boolean                   // default theme.route.sheen; always off under reduced motion
}
interface IndoorMap {
  showRoute(route: Route | Route[], options?: RouteDrawOptions): void   // an array is drawn as one continuous route
  setRouteProgress(fraction: number, options?: { animate?: boolean; durationMs?: number }): void
  setRouteProgressToStep(stepIndex: number, options?: { animate?: boolean }): void
  clearRoute(): void
}
```

**Work order.**
1. Geometry helpers with unit tests (fillet keeps endpoints, never cuts more than half a segment, total length changes by under 2%).
2. Layers and sources; one feature per leg; only legs on the visible floor are drawn (P5 extends this).
3. Progress: map the global fraction to each leg's own `line-progress`; animate by updating `line-gradient` per frame with the theme easing; on animation end, re-slice the chevron source once.
4. X-ray copy; tune opacity so it is not noticeable where the route is not occluded.
5. Navigation height: while a route is shown, unit height animates to `elevation.navUnitHeight` so less of the route is hidden. Restore on `clearRoute`.
6. Optional sheen: a second gradient layer with a moving highlight band, updated at most 30 times per second, stopped when the map is not visible.

**Tests.**
- Unit: geometry helpers; progress mapping across two and three legs; boundary position within 0.5 m.
- Visual: G12 to G17.
- Numeric: at the G15 occlusion point the pixel is roof colour within the x-ray blend; at an open point it is the route colour; walked and remaining both reach 3:1 against floor (with casing); idle render count is 0 when sheen is off.

**Acceptance.**
```
pnpm --filter @wayfind/maplibre test -- route
pnpm test:visual -- route
```

**Out of scope.** Elevated or stacked routes (P5), floor-change markers (P5), origin, destination and step markers (P4), camera framing (P3), live positioning, rerouting.

---

### P3. Camera and motion director

**Goal.** One place owns every camera move and every animation policy. Framing respects padding at any pitch, moves are eased and interruptible, and reduced motion is honoured explicitly. Meets M1 to M8.

**Depends on.** P1. Uses P2 only for route framing scenes.

**Files.**
- `packages/maplibre/src/motion/tokens.ts`: `MotionTokens` and defaults.
- `packages/maplibre/src/motion/easing.ts`: `cubicBezier(x1, y1, x2, y2)`.
- `packages/maplibre/src/motion/policy.ts`: resolves `'auto' | 'full' | 'reduced'`; listens for media-query changes.
- `packages/maplibre/src/motion/animate.ts`: one frame-loop helper used by P2, P5 and P6, which checks the policy.
- `packages/maplibre/src/camera/fit.ts`: `fitPoints(points, { padding, bearing, pitch, maxZoom, minZoom })`, pitch-aware, with one verify-and-correct pass.
- `packages/maplibre/src/camera/CameraDirector.ts`.
- `packages/maplibre/src/camera/bearing.ts`: `bearingBetween`, shortest-arc helpers.
- `tests/visual/camera.spec.ts`; scenes G23, G24.

**API.**
```ts
interface MotionTokens {
  easing: { standard: [number, number, number, number]; emphasized: [number, number, number, number] }
  duration: { zoomStep: number; focus: number; step: number; overview: number; walking: number; floor: number; progress: number; min: number; max: number }
  camera: {
    overview: { pitch: number }
    step: { pitch: number; maxZoom: number }
    walking: { pitch: number; zoom: number }
    unit: { maxZoom: number }
  }
  maxBearingRateDegPerSec: number
  anticipation: number          // 0..1 blend toward the outgoing heading
  paddingDebounceMs: number
  pulsePeriodMs: number
}

type Padding = { top: number; right: number; bottom: number; left: number }

interface IndoorMap {
  setPadding(padding: Padding, options?: { reframe?: boolean }): void    // debounced; moves the attribution control too
  frameVenue(options?: { bearing?: number; animate?: boolean }): Promise<void>
  frameUnit(unitId: string, options?: { animate?: boolean }): Promise<void>
  frameRoute(options?: { bearing?: number; animate?: boolean }): Promise<void>
  frameStep(stepIndex: number, options?: { view?: 'step' | 'walking' | 'top'; animate?: boolean }): Promise<void>
  zoomBy(delta: number): Promise<void>
  recenter(): Promise<void>          // repeats the last framing call
  setMotion(mode: 'auto' | 'full' | 'reduced'): void
}
```

Defaults: standard easing `[0.4, 0, 0.2, 1]`; durations 250 (zoom step), 600 (overview), 700 (step), 900 (walking, focus); step pitch 40, max zoom 20.5; walking pitch 68, zoom 21.5; unit max zoom 19.5; padding debounce 120 ms.

**Work order.**
1. Easing, policy and the shared frame loop.
2. `fitPoints`; test it at pitch 0, 40 and 68 with asymmetric padding.
3. `CameraDirector`: one active move at a time; a new call or a user gesture stops the current one; promises resolve on settle or cancel; always pass `essential: true` and apply the policy ourselves.
4. Step framing: bearing is the heading into the step, blended by `anticipation` toward the heading out; focal point lowered so the next step is inside the padded rectangle.
5. Duration scaling by screen distance and bearing change, with the rate cap.
6. `setPadding` with debounce, and the attribution control following the padding.
7. First-move gating on `ready`.

**Tests.**
- Unit: easing endpoints and monotonicity; bearing shortest arc; fit maths on synthetic points.
- Numeric in browser: M3 projection test for all four framing calls at three paddings; trajectory sampling for M1, M4; interruption leaves no jump over 2 px between consecutive frames; reduced-motion emulation; idle render count.
- Visual: G23, G24.

**Acceptance.**
```
pnpm --filter @wayfind/maplibre test -- camera motion
pnpm test:visual -- camera
```

**Out of scope.** Following a live position, compass heading, gesture customisation, camera for stacked view (P5 adds centre elevation).

---

### P4. Labels, icons and markers

**Goal.** Readable, prioritised labels on roofs; one original icon family; HTML markers that stack and fade sensibly in 3D; a polished "you are here". Meets L1 to L7.

**Depends on.** P1.

**Files.**
- `packages/maplibre/src/labels/prepare.ts`: label points (pole of inaccessibility), `labelMinZoom` from unit size and text length, rank.
- `packages/maplibre/src/labels/layers.ts`: `wf-label-unit`, `wf-label-amenity`, `wf-label-entrance`, `wf-label-pinned`.
- `packages/maplibre/src/icons/svg/*.svg`, `packages/maplibre/src/icons/register.ts`: rasterise to SDF and `addImage`.
- `packages/maplibre/src/markers/MarkerManager.ts`: add, remove, y-sort, occlusion fade, rank collision.
- `packages/maplibre/src/markers/presets.ts`: `hereMarker`, `stepMarker`, `destinationMarker`, `entranceMarker` (DOM elements, never HTML strings).
- `packages/maplibre/src/markers/markers.css`: marker styles driven by CSS variables written from the theme.
- `packages/react/src/Marker.tsx`: `<Marker>` that portals React children into a managed marker.
- `tests/visual/labels.spec.ts`; scenes G21, G22.

**API.**
```ts
type MarkerRank = 'always' | 'high' | 'normal'
interface MarkerOptions {
  rank?: MarkerRank                 // 'always' is never hidden or faded
  anchor?: 'center' | 'bottom'
  altitude?: 'ground' | 'roof' | number   // screen offset computed from pitch and zoom
  flat?: boolean                    // lie on the floor plane
  label?: string                    // accessible name
  onActivate?: () => void           // click, Enter or Space; makes the marker a button
}
interface IndoorMap {
  addMarker(position: { coordinate: [number, number]; floorId: string }, element: HTMLElement, options?: MarkerOptions): MarkerHandle
  setHere(position: { coordinate: [number, number]; floorId: string } | null, options?: { label?: string }): void
  setPinnedLabels(unitIds: string[]): void
  setLabelScale(scale: number): void
}
```

**Work order.**
1. Label preparation and the four symbol layers; labels raised to roof height with `symbol-height-offset`; pinned layer on top so it wins placement.
2. Icons: draw the set, register, amenity layer with icon plus optional text.
3. `MarkerManager`: markers only show on their floor; z-index from projected y; occlusion check through `queryRenderedFeatures` on the extrusion layers, throttled.
4. Presets, including the floor-aligned pulse as a CSS animation on transform and opacity; static ring under reduced motion.
5. React `<Marker>`.

**Tests.**
- Unit: `labelMinZoom` for small, medium and large units; rank ordering.
- Numeric in browser: pinned and rank-1 labels present in G22; no intersecting label boxes; marker behind a block has opacity 0.4, an `always` marker has 1; pulse element has no running animation under reduced motion.
- Visual: G21, G22.

**Acceptance.**
```
pnpm --filter @wayfind/maplibre test -- labels markers
pnpm --filter @wayfind/react test -- Marker
pnpm test:visual -- labels
```

**Out of scope.** Curved or along-line labels, right-to-left shaping, per-pixel marker occlusion, clustering, popups and tooltips.

---

### P5. Multi-floor: ghosting, connectors, transition, stacked view

**Goal.** Switching floors is quick and readable; the floor below shows through voids; connectors are 3D objects; a multi-floor route can be seen whole in a stacked view. Meets F1 to F6 and R7.

**Depends on.** P1, P2, P4. Uses the P3 frame loop and policy.

**Files.**
- `packages/maplibre/src/floors/FloorController.ts`: active floor, mode, transition.
- `packages/maplibre/src/floors/layerGroups.ts`: per-floor layer groups built from the P1 definitions.
- `packages/maplibre/src/floors/ghost.ts`: ghost-below and ghost-above layers.
- `packages/maplibre/src/floors/stacked.ts`: base offsets, centre elevation, ribbon route.
- `packages/maplibre/src/connectors/geometry.ts`: shaft prism and tread slabs.
- `packages/maplibre/src/connectors/layers.ts`.
- `packages/maplibre/src/route/ribbon.ts`: buffer a polyline into thin polygons, segmented for per-feature colour.
- `packages/maplibre/src/route/floorChange.ts`: floor-change markers.
- `packages/react/src/FloorPicker.tsx`: unstyled, accessible floor picker.
- `tests/visual/floors.spec.ts`; scenes G18 to G20.

**API.**
```ts
interface IndoorMap {
  setFloor(floorId: string, options?: { animate?: boolean }): Promise<void>
  getFloor(): string
  setFloorMode(mode: 'single' | 'stacked', options?: { animate?: boolean }): Promise<void>
  on(event: 'floorchange', handler: (e: { floorId: string; previous: string }) => void): void
}
interface IndoorMapOptions { floorMode?: 'single' | 'stacked'; ghostFloors?: boolean }
```

**Work order.**
1. Per-floor sources and layer groups; active floor plus neighbours are kept laid out; others hidden.
2. Transition in single mode: animate only layer-level opacity and translate. Incoming floor starts offset by a few pixels (down when going up, up when going down) and settles; outgoing fades. 280 ms full motion; 150 ms fade only under reduced motion.
3. Ghost below as a flat, desaturated fill visible through the active floor's voids; ghost above (outline only) off by default.
4. Connector geometry and layers; icons from P4 on top of each connector.
5. Route across floors: draw only the active floor's legs in single mode; floor-change markers at each transition with mode and target level; activating one calls `setFloor`.
6. Stacked mode: floors offset by `ordinal x floorSpacing`; inactive floors at `opacity.stackedInactive`; labels for the active floor only, raised to its base; camera centre elevation set to the active floor; route as ribbon extrusions with walked and remaining as separate coloured segments; connectors span between floors; HTML markers offset by altitude.
7. Selection, route and padding survive floor and mode changes.

**Tests.**
- Unit: tread geometry counts and heights; ribbon polygons are valid and total width is constant; progress mapping across floors.
- Numeric in browser: during a transition, sample layer opacities every frame and assert F1; ghost features are not returned by click queries; longest frame during ten switches.
- Visual: G18 to G20.

**Acceptance.**
```
pnpm --filter @wayfind/maplibre test -- floors connectors ribbon
pnpm --filter @wayfind/react test -- FloorPicker
pnpm test:visual -- floors
```

**Out of scope.** Sloped escalator surfaces and a gradient on the stacked route (P9), mezzanines and split levels, outdoor context and basemap, automatic floor detection from position.

---

### P6. Interaction states and map accessibility

**Goal.** Hover, selection and keyboard focus look deliberate and never rely on colour alone; the map is usable by keyboard and screen reader. Meets C7 and A1 to A8.

**Depends on.** P1, P4. Uses the P3 frame loop.

**Files.**
- `packages/maplibre/src/interaction/states.ts`: feature-state for `hover`, `selected`, `focus`, `disabled`, and a short lift animation.
- `packages/maplibre/src/interaction/picking.ts`: pointer to unit, with touch tolerance.
- `packages/maplibre/src/a11y/Announcer.ts`: polite live region.
- `packages/maplibre/src/a11y/keyboard.ts`: extra keys (floor up and down, Escape, pitch).
- `packages/maplibre/src/a11y/describe.ts`: text for units, steps and floor changes; messages are overridable for localisation.
- `packages/react/src/MapUnitList.tsx`: visually hidden (or visible) list of the units in view, as buttons, kept in sync with the viewport and floor.
- `packages/react/src/MapControls.tsx`: unstyled zoom, rotate, pitch, recentre buttons.
- `tests/visual/states.spec.ts`, `tests/a11y/map.spec.ts`; scenes G09 to G11, G25.

**API.**
```ts
interface IndoorMap {
  select(unitId: string | null): void
  setFocusedUnit(unitId: string | null): void
  setDisabled(unitIds: string[]): void
  on(event: 'select' | 'hover', handler: (e: { unitId: string | null }) => void): void
}
interface IndoorMapOptions {
  interactive?: boolean
  messages?: Partial<A11yMessages>
  ariaLabel?: string
}
```

**Work order.**
1. States: selected units get the selected roof colour, a distinct wall colour and a 0.6 m lift over 180 ms; hover changes roof colour only and only for fine pointers; focus adds a ring layer around the footprint at roof height (a thin extrusion ring) that meets 3:1.
2. Picking and events.
3. Announcer and message templates; announce selection, floor change and step change.
4. Keyboard additions and a visible focus ring on the map container.
5. `MapUnitList` and `MapControls` in the React package; focusing a list item calls `setFocusedUnit` and brings it into view.
6. High-contrast theme applied under `prefers-contrast: more` when the theme is `'auto'`; check markers under `forced-colors`.

**Tests.**
- Unit: message templates; state transitions.
- Browser: axe run on the demo with the map mounted; keyboard-only script (focus map, pan, open list, select, change floor, Escape, Tab out); live-region text after each action; marker hit areas at least 24 px.
- Visual: G09 to G11, G25.

**Acceptance.**
```
pnpm --filter @wayfind/maplibre test -- interaction a11y
pnpm --filter @wayfind/react test -- MapUnitList MapControls
pnpm test:a11y
pnpm test:visual -- states
```

**Out of scope.** Voice guidance, haptics, full localisation catalogue (only the override mechanism), search UI, a styled control set (host apps style the unstyled components).

---

### P7. Verification suite: goldens, motion assertions, perf, size

**Goal.** Every criterion in the quality bar has an automated check or a line in the manual checklist, and CI runs the automated ones. P1 bootstraps the harness; this brief completes and hardens it.

**Depends on.** P1. Grows as P2 to P6 land.

**Files.**
- `tests/visual/*.spec.ts`: consolidate; shared fixtures in `tests/visual/fixtures.ts`.
- `tests/visual/assert/`: `framing.ts`, `colour.ts`, `labels.ts`, `motion.ts`, `idle.ts`.
- `scripts/perf/tour.ts`, `scripts/perf/first-render.ts`, `scripts/perf/collect.ts`, `scripts/perf/geometry-stats.ts`.
- `examples/demo/src/harness/perfHud.ts`: on-device tour runner and result display.
- `.size-limit.json`.
- `.github/workflows/visual.yml`, `perf.yml`, `size.yml`.
- `scripts/check-banned-terms.mjs`: fails if any term from the `BANNED_TERMS` environment variable (a repository secret, never committed) appears in tracked files.
- `docs/quality-bar.md` (the criteria with ids), `docs/visual-review-checklist.md`, `docs/perf/README.md` and `docs/perf/baselines.json`.

**Work order.**
1. Move pixel and projection helpers into `tests/visual/assert/` and document each against its criterion id.
2. Complete the golden set to G26; add the phone viewport for the marked scenes.
3. Motion assertions (trajectory sampling, reduced motion, idle count) as reusable helpers.
4. Perf tour and first-render scripts with the three modes (lab, Android device, on-device HUD).
5. Size limits per package and the "no three in default entry" check.
6. CI: visual and size gate pull requests; perf runs on a schedule and comments the comparison against `baselines.json` without failing the build.
7. Banned-terms check in CI.
8. Write the quality-bar and checklist docs; record first baselines.

**Tests.** The suite is the tests. Add a self-test: a deliberately broken theme (roof colour shifted) must fail the colour assertion and the golden.

**Acceptance.**
```
pnpm test:visual
pnpm test:visual:update      # runs only inside the pinned container
pnpm perf:tour -- --mode lab
pnpm perf:first-render
pnpm size
pnpm check:terms
```

**Out of scope.** Cross-browser goldens (Chromium only; Firefox and WebKit get a smoke run with no pixel comparison), a device farm, comparison images from the commercial baseline in the repo.

---

### P8. Performance: render-geometry build, LOD, quality tiers

**Goal.** Hit B1 to B7 on the reference devices and keep them. Move derived geometry out of the start-up path.

**Depends on.** P1, P7 (measurements). Touches P4 and P5 layers for LOD.

**Files.**
- `packages/core/src/render-geometry/`: `simplify.ts` (2 cm tolerance, collinear removal, shared-edge snapping), `build.ts` (moves `deriveRenderGeometry` here so it can run at build time), `schema.ts` (the precomputed render-geometry section of a venue bundle).
- `packages/core/bin/wayfind-build.ts`: CLI `wayfind build-venue <in> <out>`.
- `packages/maplibre/src/quality/tiers.ts`: what each tier turns on.
- `packages/maplibre/src/quality/detect.ts`: initial tier from device hints.
- `packages/maplibre/src/quality/governor.ts`: watches frame times during moves; lowers `pixelRatio` step by step, then drops effects.
- `packages/maplibre/src/style/lod.ts`: zoom bands applied to every layer.
- `packages/maplibre/src/renderer.ts`: context-loss handling.

**Tiers.**

| | high | balanced | low |
|---|---|---|---|
| MSAA | on | on | off |
| Pixel ratio cap | 2 | 1.5 | 1 |
| Rim caps, contact shadow | on | on | contact only |
| Ghost floors | on | on | off |
| Route glow, sheen | on | glow only | off |
| Marker occlusion checks | on | on | off |

**LOD bands.** Below zoom 17: floor footprint and anchor labels only. Zoom 17 to 18.5: blocks without rims, rank 1 and 2 labels, amenity icons. Above 18.5: everything.

**Work order.**
1. Simplification and the build CLI; renderer uses precomputed render geometry when present and derives at runtime otherwise.
2. LOD bands across all layers; goldens G08 updated.
3. Tiers and detection; `quality: 'auto'`.
4. Governor with hysteresis so resolution does not oscillate.
5. Context-loss recovery.
6. Measure on devices; record in `docs/perf/`; adjust tokens and tiers until B1 and B2 pass.

**Tests.**
- Unit: simplification keeps topology (shared edges stay shared; no sliver gaps); build output validates against the schema; governor state machine.
- Browser: first-render with precomputed versus runtime geometry; layer count per scene; forced context loss recovers.
- Visual: G08, G26.

**Acceptance.**
```
pnpm --filter @wayfind/core test -- render-geometry
pnpm wayfind build-venue fixtures/mall.venue.json /tmp/mall.built.json
pnpm perf:tour -- --mode lab --quality balanced
pnpm perf:first-render
pnpm perf:geometry
```

**Out of scope.** Vector tile output, server-side tiling, venues larger than a single building complex, WebGPU.

---

### P9. Optional three.js layer (experimental)

**Goal.** For hosts that accept the bundle cost: a true 3D route (rounded tube with a gradient and progress, at any height), sloped escalators, and soft shadows in stacked view. Never part of the default entry.

**Depends on.** P2, P5, P7.

**Files.**
- `packages/maplibre/src/three/index.ts`: separate package entry `@wayfind/maplibre/three`.
- `packages/maplibre/src/three/ThreeLayer.ts`: custom layer with `renderingMode: '3d'`, sharing the map's depth buffer and camera matrices.
- `packages/maplibre/src/three/RouteTube.ts`, `EscalatorMesh.ts`.
- `tests/visual/three.spec.ts`.

**API.**
```ts
import { enableThree } from '@wayfind/maplibre/three'
enableThree(map, { route: true, connectors: true })   // replaces the ribbon route and tread escalators while enabled
```

**Work order.**
1. Custom layer that draws one test box correctly registered against extrusions at several pitches.
2. Route tube with gradient and progress uniform; depth-tested against blocks.
3. Escalator ramps.
4. Size and frame-time comparison against the native path, recorded in `docs/perf/`.

**Tests.** Visual goldens for the stacked route and escalator; size check that the default entry is unchanged; perf tour with the layer on.

**Acceptance.**
```
pnpm test:visual -- three
pnpm size
pnpm perf:tour -- --mode lab --three
```

**Out of scope.** Loading 3D models, physically based materials, replacing fill-extrusion cartography, post-processing effects. If the measured gain does not justify the size, close this brief as "not shipped" and keep the native path.

---

### Consumer migration notes (for the app that adopts the SDK; not a brief)
- Map its CSS tokens to a theme with `themeFromCssVariables`: route colour, brand colour for destination and step markers, the three category colours, label colour.
- Its selected colour needs a non-colour cue and a route casing (measured: route on the selected fill is 2.28:1; walked grey on category fills is about 1.7:1). P2 and P6 supply both.
- Replace its 750 ms start-up delay with `map.ready`, its inset object with `setPadding`, and its three camera branches with `frameRoute`, `frameStep({ view })` and `frameUnit`.
- Its walking view uses pitch 68, so `maxPitch` must stay at 70 or above.
- Its markers are built from HTML strings; move to the DOM presets or `<Marker>`.

---

