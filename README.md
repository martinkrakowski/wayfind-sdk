# wayfind-sdk

An open-source TypeScript SDK for indoor wayfinding: venue data, multi-floor and step-free routing, turn-by-turn instructions, and map rendering with MapLibre GL JS. Self-hosted, with no vendor lock-in.

> Status: early development. The design briefs are in `docs/briefs/`.

## Packages

npm workspaces monorepo (Node 20 or newer). Nothing is published yet.

| Package | Purpose |
|---|---|
| `@wayfind-sdk/core` | Types, venue parsing and validation, geometry, local router, manoeuvres, adapter interface. No runtime dependencies. |
| `@wayfind-sdk/fixtures` | Synthetic venues (CC0). |
| `@wayfind-sdk/maplibre` | MapLibre GL JS layers, level control, route overlay, camera. |
| `@wayfind-sdk/react` | React provider, hooks and map view. |
| `@wayfind-sdk/cli` | `wayfind validate` and `wayfind info`. |
| `@wayfind-sdk/adapter-indrz` | An independent adapter for INDRZ servers. |

```
npm ci
npm run check   # lint, typecheck, test, build, forbidden-names and boundary checks
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Backends and related projects

wayfind-sdk is built against **[INDRZ](https://github.com/indrz/indrz-be)** as its reference backend: a self-hosted indoor wayfinding platform (Django, PostGIS and pgRouting) with multi-floor, room-to-room and accessible routing. Its first data and routing adapter targets the INDRZ REST API.

The core is backend-agnostic: venue data and routing sit behind an adapter interface. INDRZ is the reference adapter, not a requirement. The goal is for the SDK to work with any of the open-source tools below, and with a zero-backend mode that routes on the client over the SDK's own GeoJSON venue format.

| Project | License | Key strengths | Notes / maturity |
|---|---|---|---|
| [INDRZ](https://github.com/indrz/indrz-be) | Copyleft (GPL-3.0 per its docs; confirm the backend licence) | Full indoor wayfinding platform; room-to-room routing (including accessibility); multi-floor; search; Django + PostGIS/pgRouting backend, Vue frontend | Mature for campuses and universities. Self-hostable. Repos: `indrz/indrz-be`, `indrz/indrz-fe`. **Reference backend.** |
| [Spatial Map](https://spatialmap.io/open-source) | MIT | Self-hosted indoor maps and 3D digital twins; PDF/DWG floor-plan import; multi-floor; live sensor and RFID overlays; browser-based | Modern option for facilities. Docker Compose deployment. |
| [Anyplace](https://github.com/dmsl/anyplace) | MIT | Indoor localization (Wi-Fi fingerprinting + IMU), navigation and search; server and clients | Established academic project (University of Cyprus). Suited to positioning. |
| [OpenIndoorMaps](https://github.com/openindoormaps/openindoormaps) | Apache-2.0 | Self-hostable web indoor navigation; multi-floor; POI search; OSM/MapLibre-based | Early stage (pre-alpha/demo). Lightweight and customizable. |

Descriptions summarise each project's own materials; check them for current status.

**Licensing.** wayfind-sdk is MIT. It talks to INDRZ only over its HTTP API and includes no INDRZ code, so the copyleft terms of INDRZ apply to an INDRZ server you run, not to applications built with this SDK. If you modify and host INDRZ, its license applies to that work.

## License

MIT
