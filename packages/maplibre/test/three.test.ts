import { createLocalRouter, parseVenue } from '@wayfind-sdk/core';
import type { Route } from '@wayfind-sdk/core';
import { greenfieldCommons, GREENFIELD_COMMONS_IDS } from '@wayfind-sdk/fixtures';
import { describe, expect, it } from 'vitest';
import { enableThree, ThreeLayer, RouteTube, escalatorRamps, rampGeometry, localFrame, modelMatrix, projectionMatrixOf, toLocal } from '@wayfind-sdk/maplibre/three';
import type { RendererLike, ThreeMapHost } from '@wayfind-sdk/maplibre/three';
import { buildRoutePlan } from '../src/route/geometry.js';
import { routePath } from '../src/three/RouteTube.js';
import { lightTheme } from '../src/theme/index.js';
import { ROUTE_LAYER_IDS } from '../src/route/layers.js';
import { CONNECTOR_LAYER_IDS } from '../src/connectors/layers.js';
import { Vector3 } from 'three';

const venue = parseVenue(greenfieldCommons);
const IDS = GREENFIELD_COMMONS_IDS;
const result = createLocalRouter(venue).routeSync({ origin: IDS.northEntrance, destination: IDS.anchorEast });
const route: Route = result.ok ? result.route : (() => { throw new Error('no route'); })();

function fakeMap(layerIds: string[] = []): ThreeMapHost & { layers: Map<string, unknown>; visibility: Map<string, string>; repaints: number } {
  const layers = new Map<string, unknown>(layerIds.map((id) => [id, {}]));
  const visibility = new Map<string, string>();
  const map = {
    layers,
    visibility,
    repaints: 0,
    getCanvas: () => ({}) as HTMLCanvasElement,
    triggerRepaint() { map.repaints += 1; },
    addLayer(layer: { id: string; onAdd(m: unknown, gl: unknown): void }) { layers.set(layer.id, layer); layer.onAdd(map, {}); },
    removeLayer(id: string) { layers.delete(id); },
    getLayer: (id: string) => layers.get(id),
    setLayoutProperty(id: string, _name: string, value: string) { visibility.set(id, value); },
  };
  return map;
}

const fakeRenderer = (log: string[]): RendererLike => ({
  autoClear: true,
  resetState: () => void log.push('reset'),
  render: () => void log.push('render'),
  dispose: () => void log.push('dispose'),
});

describe('local frame', () => {
  const frame = localFrame([-79.38, 43.65]);

  it('puts the origin at zero and measures metres east and north', () => {
    expect(toLocal(frame, [-79.38, 43.65], 2)).toEqual([0, -0, 2]);
    const [east, north] = toLocal(frame, [-79.38 + 0.0001, 43.65 + 0.0001]);
    // 0.0001 degrees is about 8.05 m east and 11.12 m north at this latitude.
    expect(east).toBeCloseTo(8.05, 1);
    expect(north).toBeCloseTo(11.12, 1);
  });

  it('builds a model matrix whose scale flips north onto mercator y', () => {
    const m = modelMatrix(frame);
    expect(m).toHaveLength(16);
    expect(m[0]).toBeCloseTo(frame.scale, 12);
    expect(m[5]).toBeCloseTo(-frame.scale, 12);
    expect(m[12]).toBe(frame.x);
    expect(m[13]).toBe(frame.y);
  });

  it('reads the projection matrix from each MapLibre calling convention', () => {
    const matrix = Array.from({ length: 16 }, (_, i) => i);
    expect(projectionMatrixOf({ defaultProjectionData: { mainMatrix: matrix } })).toBe(matrix);
    expect(projectionMatrixOf({ modelViewProjectionMatrix: matrix })).toBe(matrix);
    expect(projectionMatrixOf(matrix)).toBe(matrix);
    expect(projectionMatrixOf({})).toBeUndefined();
  });
});

describe('ThreeLayer', () => {
  it('is a 3d custom layer that draws only with a renderer and a matrix, and repaints only on request', () => {
    const log: string[] = [];
    const map = fakeMap();
    const layer = new ThreeLayer(localFrame([0, 0]), () => fakeRenderer(log));
    expect([layer.type, layer.renderingMode]).toEqual(['custom', '3d']);
    layer.render(null, Array.from({ length: 16 }, (_, i) => (i % 5 === 0 ? 1 : 0)));
    expect(log).toEqual([]);
    layer.onAdd(map, {} as WebGLRenderingContext);
    layer.render(null, {});
    expect(log).toEqual([]);
    layer.render(null, Array.from({ length: 16 }, (_, i) => (i % 5 === 0 ? 1 : 0)));
    expect(log).toEqual(['reset', 'render']);
    expect(map.repaints).toBe(0);
    layer.invalidate();
    expect(map.repaints).toBe(1);
    layer.onRemove();
    expect(log.at(-1)).toBe('dispose');
  });
});

describe('RouteTube', () => {
  const frame = localFrame(route.legs[0]?.segments[0]?.coordinates[0] ?? [0, 0]);
  const plan = buildRoutePlan(route, lightTheme.route.cornerRadiusM);
  const path = routePath(plan, frame, () => 0, 0.4);

  it('follows the route at the lifted height with no repeated points', () => {
    expect(path.length).toBeGreaterThan(1);
    expect(path.every((p) => p.z === 0.4)).toBe(true);
    for (let i = 1; i < path.length; i++) expect((path[i] as Vector3).distanceTo(path[i - 1] as Vector3)).toBeGreaterThan(0.01);
  });

  it('carries arc length in uv.x and moves progress with one uniform', () => {
    const tube = new RouteTube(path, { walked: '#888888', remaining: '#ff0000' });
    const uv = tube.mesh.geometry.getAttribute('uv');
    let min = 1;
    let max = 0;
    for (let i = 0; i < uv.count; i++) {
      min = Math.min(min, uv.getX(i));
      max = Math.max(max, uv.getX(i));
    }
    expect([min, max]).toEqual([0, 1]);
    const geometryBefore = tube.mesh.geometry;
    tube.setProgress(0.4);
    expect(tube.progress).toBe(0.4);
    tube.setProgress(7);
    expect(tube.progress).toBe(1);
    tube.setProgress(Number.NaN);
    expect(tube.progress).toBe(0);
    expect(tube.mesh.geometry).toBe(geometryBefore);
    tube.dispose();
  });
});

describe('escalator ramps', () => {
  const options = { venue, frame: localFrame([0, 0]), offsetOf: (id: string) => (id === IDS.levelL2 ? 5 : 0), stacked: true, widthM: 2, thicknessM: 0.3, riseM: 3, colour: '#ccc' };

  it('rises each escalator run to the floor above when stacked', () => {
    const ramps = escalatorRamps({ ...options, frame: localFrame([0, 0]) });
    expect(ramps.length).toBeGreaterThan(0);
    const rises = ramps.map((r) => r.to[2] - r.from[2]);
    expect(rises.some((rise) => Math.abs(rise - 5) < 1e-9)).toBe(true);
    expect(escalatorRamps({ ...options, stacked: false }).every((r) => Math.abs(r.to[2] - r.from[2] - 3) < 1e-9)).toBe(true);
  });

  it('builds a sloped slab of 12 triangles whose top reaches both ends', () => {
    const geometry = rampGeometry({ from: [0, 0, 1], to: [6, 0, 4], widthM: 2, thicknessM: 0.3 });
    const position = geometry.getAttribute('position');
    expect(position.count).toBe(36);
    const zs = Array.from({ length: position.count }, (_, i) => position.getZ(i));
    expect(Math.max(...zs)).toBe(4);
    expect(Math.min(...zs)).toBeCloseTo(0.7, 6);
    expect(geometry.getAttribute('normal').count).toBe(36);
  });
});

describe('enableThree', () => {
  const nativeIds = [...Object.values(ROUTE_LAYER_IDS), CONNECTOR_LAYER_IDS.form];

  it('adds one layer on first use and hides the native route while it draws', () => {
    const map = fakeMap(nativeIds);
    const handle = enableThree(map, { createRenderer: () => fakeRenderer([]) });
    expect(map.layers.has('wf-three')).toBe(false);
    handle.setRoute(route, { progress: 0.3 });
    expect(map.layers.has('wf-three')).toBe(true);
    expect(map.visibility.get(ROUTE_LAYER_IDS.line)).toBe('none');
    expect(map.visibility.has(CONNECTOR_LAYER_IDS.form)).toBe(false);
    handle.setProgress(0.6);
    expect(map.repaints).toBeGreaterThan(0);
  });

  it('hides the native connector forms when it draws ramps, and dispose restores everything', () => {
    const map = fakeMap(nativeIds);
    const handle = enableThree(map, { createRenderer: () => fakeRenderer([]) });
    handle.setRoute(route);
    handle.setConnectors(venue, { stacked: true });
    expect(map.visibility.get(CONNECTOR_LAYER_IDS.form)).toBe('none');
    handle.setTheme({ ...lightTheme });
    handle.dispose();
    expect(map.layers.has('wf-three')).toBe(false);
    expect([...map.visibility.entries()].every(([, v]) => v === 'visible')).toBe(true);
    expect(map.visibility.get(CONNECTOR_LAYER_IDS.form)).toBe('visible');
  });

  it('draws nothing and touches no layer when route and connectors are off', () => {
    const map = fakeMap(nativeIds);
    const handle = enableThree(map, { route: false, connectors: false });
    handle.setRoute(route);
    handle.setConnectors(venue);
    expect(map.layers.has('wf-three')).toBe(false);
    expect(map.visibility.size).toBe(0);
  });

  it('puts the native route back when the route is cleared', () => {
    const map = fakeMap(nativeIds);
    const handle = enableThree(map, { createRenderer: () => fakeRenderer([]) });
    handle.setRoute(route);
    handle.clearRoute();
    expect(map.visibility.get(ROUTE_LAYER_IDS.line)).toBe('visible');
  });
});
