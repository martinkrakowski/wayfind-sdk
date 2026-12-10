# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Nothing has been published yet.

## Unreleased

### Added

- Monorepo scaffold with guard rails: forbidden-names and package-boundary checks, CI.
- `@wayfind-sdk/core`: venue types, validation and parsing, geometry, localisation, a local router with `via`, step-free and `rank`, manoeuvres and English instruction text.
- `@wayfind-sdk/fixtures`: the synthetic Harbour Mall venue (CC0).
- `@wayfind-sdk/maplibre`: venue layers, theme, level controller, route overlay and camera helpers.
- `@wayfind-sdk/cli`: `wayfind validate` and `wayfind info`.
- Golden integration tests for routes and instructions on Harbour Mall.
- A gzip size budget check for the core and maplibre bundles (`npm run check:size`).
- Documentation: venue format, getting started, routing, MapLibre and architecture.
