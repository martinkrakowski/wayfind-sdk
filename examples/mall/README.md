# Harbour Mall demo

A Vite, React and MapLibre demo of wayfind-sdk on the synthetic Harbour Mall venue (CC0 data).
It makes no network requests: the style is blank, labels are DOM elements, and the MapLibre worker is bundled.

```
npm ci
npm run dev -w examples/mall      # http://localhost:5310, no prior build needed
npm run build -w examples/mall    # typechecks, then writes examples/mall/dist
npx vitest run examples/mall      # tests for src/app-state.ts
```

Try:
- West Parking Entrance to Kelp & Co. Home: an escalator step, and the map switches to Level 2.
- Turn on "Step-free route": the route uses the elevator.
- Pixel Arcade with step-free on: a "no step-free route" message.
- Click a store on the map to select it as the destination.

Add `?venue=greenfield` for the three-level Greenfield Commons showcase. The "Map theme" selector switches light, dark and high contrast without reloading the style.

`/?harness=1&scene=G02&theme=dark` is the deterministic scene harness used by the visual tests (no panel, no animation, fixed pixel ratio). It exposes `window.__wayfind` with `ready()`, `applyScene(id)`, `setTheme()` and `sample(x, y)`. Scenes are data in `src/harness/scenes.ts`.

The Vite config aliases `@wayfind-sdk/*` to the package sources.
