# P1 spike: MapLibre behaviours marked "to confirm"

Run with `maplibre-gl` 6.21.0 in headless Chromium (software GL, SwiftShader), a blank style, 1000 x 700 CSS px, pixels read back from the canvas. Each result below is a measurement, not a reading of the docs. The decision that follows each one is what P1 implements.

## 1. A line below an extrusion is hidden by blocks in front of it (R1)

Setup: a 20 m x 20 m block extruded to 20 m, a red line (8 px wide) running south to north through and behind it, pitch 60, zoom 19.

| Layer order | In front of the block | Behind the block | Far behind the block |
|---|---|---|---|
| line below the extrusion | red (255,0,0) | block colour (90,90,90) | block colour (90,90,90) |
| line above the extrusion | red | red | red |

Confirmed: 2D layers are ordered by the style and are not depth-tested, so a route layer placed below `wf-unit-wall` is occluded exactly where a block is in front. P1 reserves the slot (`slot:route-under`) in `layerOrder()`; P2 fills it. The route overlay that exists today still draws above the venue layers.

## 2. Roof colour against its token under lighting (C3)

Setup: one 20 m block extruded to 3 m, flat roof sampled at pitch 0, root light `{ anchor: 'viewport', position: [1.15, 210, 30], color: '#ffffff' }`.

| Token | Intensity 0.2 | 0.4 | 0.6 |
|---|---|---|---|
| `#e8d9c0` (232,217,192) | 239,224,199 | 239,224,199 | 239,224,199 |
| `#f4a3a3` (244,163,163) | 251,171,171 | 251,170,170 | 251,170,170 |
| `#2a3140` (42,49,64) | 50,57,72 | 60,68,86 | 70,80,101 |

Finding: the roof is lifted, not multiplied. Light colours gain a constant of about 7 levels per channel whatever the intensity (they saturate), dark colours gain more as intensity rises (+8, +18, +28). Walls go the other way: darker as intensity rises.

Decision: `roofCompensation` is an additive number of levels subtracted from every roof channel before it reaches the paint expression. Light theme: intensity 0.4, compensation 7. Dark theme: intensity 0.3, compensation 12. The browser test asserts dE (CIE76) of 3 or less for every category in both themes, and passes.

## 3. `fill-extrusion-vertical-gradient` at 3 m (C2)

Wall pixel at pitch 55, same light:

| Token | Intensity | gradient on | gradient off |
|---|---|---|---|
| `#e8d9c0` | 0.2 | 199,187,166 | 216,202,180 |
| `#e8d9c0` | 0.4 | 166,156,138 | 192,180,160 |
| `#e8d9c0` | 0.6 | 136,127,113 | 167,157,140 |

Decision: off. At 3 m the gradient only adds an extra darkening that varies with height and makes thin walls muddy; roof-to-wall contrast comes from the light intensity and the wall token. The theme keeps `verticalGradient` as a token.

## 4. Root `font-faces` with a bundled font (L4)

Confirmed: the JS renderer applies root `font-faces`. The accepted form is `"font-faces": { "Family": "url" }` (or an array of urls); the object form `{ "url": ... }` is rejected with "string or array expected". A symbol layer with `text-font: ["Family"]` and no `glyphs` URL drew 1862 dark pixels from a local TTF.

Decision: not used in P1. Unit labels stay the DOM markers the controller already makes (their colours now follow the theme through CSS variables), and the symbol-layer labels with a bundled open-licence font and its licence file land with P4, where the font is actually consumed. Nothing in P1 needs a font in the canvas.

## 5. Per-frame opacity and translate do not re-lay out (F1)

Setup: a GeoJSON source of two squares, one fill-extrusion layer, 30 frames per property, counting `data` events with `dataType: 'source'`.

| Change | Source events |
|---|---|
| `setPaintProperty('fill-extrusion-opacity', ...)` every frame, 30 frames | 0 |
| `setPaintProperty('fill-extrusion-translate', ...)` every frame, 30 frames | 0 |
| `setFilter(...)` 6 times | 24 (re-layout every time) |

Confirmed: layer-level opacity and translate are free of worker work, a filter change is not. Related finding for C9: changing a data-driven colour (the category `match`) is a re-layout too, 4 source events once per `setTheme`, which is acceptable for a one-off switch and means a theme switch must never be animated per frame. `global-state` driving `visibility` (F1) is not exercised in P1 and stays "to confirm" for P5.
