# Performance measurements

Scripts live in `scripts/perf`. Each takes `--gl software` (what CI and the pinned container use) or `--gl native` (the machine's GPU).

| Command | Measures | Gate |
|---|---|---|
| `npm run perf:geometry` | Triangles, render GeoJSON size and visible layers per level (B4, B6) | Fails over budget |
| `npm run perf:first-render` | Median and p90 time from attach to first idle, 10 runs (B2) | Lab proxy limit 1.2 s |
| `npm run perf:tour -- --gl native` | Frame intervals over an orbit, a zoom sweep and a pan (B1) | Warns only |

Software GL runs the tour at about a third of the frame rate of a GPU, so absolute frame rates there say nothing about a device. Compare a tour only against another run on the same kind of machine. The B1 and B2 gates on a reference phone are run by hand with `?harness=1&perf=1` and recorded next to the dated report.

Dated reports (`docs/perf/<date>-<brief>.md`) record what was measured, on what, and what it does not say.
