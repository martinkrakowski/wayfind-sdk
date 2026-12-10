# Quality bar and where each criterion is checked

The criteria are defined, with their thresholds, in `docs/briefs/polish-3d.md` section 1. This page maps each id to the check that guards it, so a failing check can be traced to a criterion and a criterion with no check is visible.

- **Visual** is `npm run test:visual` (`tests/visual/*.spec.ts`). Numeric assertions run anywhere Chromium runs; golden screenshots run only in the pinned container (`npm run test:visual:docker`), because rasterisation must be identical everywhere.
- **A11y** is `npm run test:a11y` (`tests/a11y`).
- **Unit** is `npm test` (vitest).
- **Script** is a command in `package.json`.
- **Manual** is a line in `docs/visual-review-checklist.md`, run per release.

| Id | Check |
|---|---|
| C1 depth at any pitch | Visual: `C1` edge test at pitch 0 and 45; goldens G01 to G06 |
| C2 roof and wall distinct | Visual: `C2` at bearings 0, 90, 180, 270, both themes |
| C3 roof colour controlled | Visual: `C3` dE to token for every category; golden G07; self-test below |
| C4 outlines | Visual: `C4` rim width and contrast at zoom 19 |
| C5 grounding | Manual (checklist 1 and 3); goldens carry the contact shadow |
| C6 label contrast | Unit: `validateTheme`; Visual: label colour tests |
| C7 non-text contrast | Visual: `C7` hover, selection, disabled, focus ring, route casing |
| C8 category palette | Unit: `validateTheme` (lightness band, dE, colour-blind simulation) |
| C9 light and dark | Visual: `C9` theme switch (no style reload, no blank frame, bounded cost, no GPU-backed canvas) |
| C10 clean edges | Manual (checklist 1); high tier uses MSAA, asserted by the tier test |
| F1 to F6 floors | Visual: `floors.spec.ts` (switch time, direction cue, ghosting, connectors, stacked view, state survives) |
| R1, R2 depth and x-ray | Visual: `route.spec.ts` occlusion samples; goldens G12, G13, G15 |
| R3, R4 walked and remaining | Visual: `route.spec.ts`; Unit: ribbon and route controller |
| R5, R6 chevrons, fillets | Unit: `chevron`, `route-geometry`; goldens |
| R7, R8 markers, multi-leg | Unit: route controller; Visual: stacked view test |
| M1, M4 easing, shortest turn | Visual: `camera.spec.ts` trajectory sampling |
| M2 presets, M5 anticipation | Unit: camera director |
| M3 padded framing | Visual: `camera.spec.ts` for desktop and phone paddings, step and walking views |
| M6 interruptible | Visual: new command and user drag |
| M7 reduced motion | Visual: real `reducedMotion` media emulation; floor switch fade |
| M8 idle is idle | Visual: zero repaints for 2 s, also with a route |
| L1 to L7 labels and markers | Visual: `labels.spec.ts` |
| B1 frame rate | Script: `npm run perf:tour` (lab, warns); on-device runs are manual |
| B2 first render | Script: `npm run perf:first-render`; Visual: precomputed data draws the same |
| B3 bundle | Script: `npm run check:size` (budgets in `scripts/size-budget.json`, and no three.js in a default entry) |
| B4 geometry | Script: `npm run perf:geometry` |
| B5 LOD, B6 layers | Visual: `performance.spec.ts` |
| B7 stability | Visual: lost WebGL context is restored and draws the same |
| A1 to A8 | A11y: axe, keyboard script, live region, target size, forced colours; Visual: A3, A7, A8 |

## Self-tests

A suite that cannot fail proves nothing, so two tests break the theme on purpose and require the suite to notice: a shifted roof colour must fail the C3 colour assertion and the golden comparison, and a hover colour that did not change must fail the C7 assertion.

## Continuous integration

`.github/workflows/visual.yml` runs the whole visual suite inside the pinned container on every pull request and every push to `main`. It is advisory: whether it is a required check is a repository setting, not something the workflow decides. On failure it uploads the Playwright report and the expected, actual and diff images as the `visual-diffs` artifact. `npm run check` (the other workflow) holds the size and no-three.js gates.

Goldens change only through `npm run test:visual:update`, and every changed image is looked at before it is committed.
