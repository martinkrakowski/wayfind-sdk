import { parseVenue } from '@wayfind-sdk/core';
import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { describe, expect, it } from 'vitest';
import { connectorGeometry, runBetween, TREAD_COUNT, treadHeights } from '../src/connectors/geometry.js';
import type { ConnectorContext } from '../src/connectors/geometry.js';
import { connectorColor, connectorFormLayer, connectorIconLayer } from '../src/connectors/layers.js';
import { levelOffsets } from '../src/floors/stacked.js';
import { lightTheme } from '../src/theme/index.js';

const venue = parseVenue(greenfieldCommons);
const { elevation } = lightTheme;

function context(stacked: boolean): ConnectorContext {
  const offsets = levelOffsets(venue, stacked ? 'stacked' : 'single', elevation.floorSpacing);
  return { venue, theme: lightTheme, offsetOf: (id) => offsets.get(id) ?? 0, stacked };
}

const formsOf = (id: string, stacked = false) => connectorGeometry(context(stacked)).forms.filter((f) => f.properties.id === id);

describe('tread geometry', () => {
  it('rises solid steps from the floor for stairs', () => {
    const heights = Array.from({ length: TREAD_COUNT }, (_, i) => treadHeights('stairs', i, 3, 0, 0.3));
    expect(heights.every((h) => h.base === 0)).toBe(true);
    expect(heights.map((h) => h.top)).toEqual(heights.map((_, i) => ((i + 1) * 3) / TREAD_COUNT));
  });

  it('floats thin slabs for an escalator, each one slab thick', () => {
    const slabs = Array.from({ length: TREAD_COUNT }, (_, i) => treadHeights('escalator', i, 3, 0, 0.3));
    for (const slab of slabs) expect(slab.top - slab.base).toBeCloseTo(0.3, 10);
    expect(slabs.at(-1)?.top).toBe(3);
    expect(slabs[0]!.base).toBeLessThan(slabs[1]!.base);
  });

  it('runs east when two nodes stand on the same spot, and towards the other node otherwise', () => {
    expect(runBetween([0, 0], [0, 0]).dir).toEqual([1, 0]);
    expect(runBetween([0, 0], undefined).lengthM).toBeGreaterThan(0);
    const run = runBetween([0, 0], [0, 0.00005]);
    expect(run.dir[1]).toBeCloseTo(1, 5);
    expect(run.lengthM).toBeGreaterThanOrEqual(3);
    expect(run.lengthM).toBeLessThanOrEqual(8);
  });
});

describe('connectorGeometry', () => {
  it('makes one shaft per level of an elevator, each as tall as the connector height', () => {
    const shafts = formsOf('conn-elevator-east');
    expect(shafts).toHaveLength(2);
    for (const shaft of shafts) {
      expect(shaft.properties.top - shaft.properties.base).toBeCloseTo(elevation.connectorHeight, 10);
      expect(shaft.geometry.coordinates[0]).toHaveLength(5);
    }
  });

  it('makes a run of treads on each level of stairs and escalators', () => {
    expect(formsOf('conn-stairs-east')).toHaveLength(2 * TREAD_COUNT);
    expect(formsOf('conn-escalator-up')).toHaveLength(2 * TREAD_COUNT);
    expect(formsOf('conn-stairs-west')).toHaveLength(3 * TREAD_COUNT);
  });

  it('gives the three kinds different forms, so none depends on colour', () => {
    const [shaft] = formsOf('conn-elevator-east');
    const stairs = formsOf('conn-stairs-east').slice(0, TREAD_COUNT);
    const escalator = formsOf('conn-escalator-up').slice(0, TREAD_COUNT);
    expect(stairs.every((t) => t.properties.base === 0)).toBe(true);
    expect(escalator.every((t) => t.properties.top - t.properties.base < elevation.connectorHeight)).toBe(true);
    expect(escalator[0]!.properties.base).toBeGreaterThanOrEqual(0);
    expect(shaft!.properties.base).toBe(0);
    expect(new Set(stairs.map((t) => t.properties.top)).size).toBe(TREAD_COUNT);
  });

  it('reaches up to the next level when stacked, so connectors span between floors', () => {
    const shafts = formsOf('conn-elevator-east', true);
    const lower = shafts.find((s) => s.properties.levelId === 'level-l1');
    const upper = shafts.find((s) => s.properties.levelId === 'level-l2');
    expect(lower?.properties.top).toBe(elevation.floorSpacing * 2);
    expect(lower?.properties.base).toBe(elevation.floorSpacing);
    expect(upper?.properties.base).toBe(elevation.floorSpacing * 2);
    // The lower shaft ends where the upper one starts: one continuous column.
    expect(lower?.properties.top).toBe(upper?.properties.base);
  });

  it('lines up the stairs of adjacent floors when stacked', () => {
    const treads = formsOf('conn-stairs-west', true);
    const byLevel = (id: string) => treads.filter((t) => t.properties.levelId === id);
    const lowerTop = Math.max(...byLevel('level-p1').map((t) => t.properties.top));
    const middleBase = Math.min(...byLevel('level-l1').map((t) => t.properties.base));
    expect(lowerTop).toBeCloseTo(elevation.floorSpacing, 10);
    expect(middleBase).toBeCloseTo(lowerTop, 10);
    expect(byLevel('level-l2')).toHaveLength(1);
  });

  it('puts an icon on every elevator, escalator and stair node, never on a ramp', () => {
    const { icons } = connectorGeometry(context(false));
    const kinds = new Set(icons.map((i) => i.properties.icon));
    expect([...kinds].sort((a, b) => a.localeCompare(b))).toEqual(['elevator', 'escalator', 'stairs']);
    for (const icon of icons) expect(icon.properties.top).toBeGreaterThan(0);
  });
});

describe('connector layers', () => {
  it('draws one extrusion and one icon layer per level from the feature heights', () => {
    const form = connectorFormLayer(lightTheme, 'level-l1', 1);
    expect(form.id).toBe('wf-connector~level-l1');
    expect(form.paint).toMatchObject({ 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-opacity': 1 });
    const icon = connectorIconLayer(lightTheme, 'level-l1', 0);
    expect(icon.layout).toMatchObject({ 'icon-image': ['concat', 'wf-icon-', ['get', 'icon']] });
    expect(icon.paint).toEqual({ 'icon-opacity': 0 });
  });

  it('colours by kind from the theme', () => {
    expect(connectorColor(lightTheme)).toEqual(['match', ['get', 'kind'], 'elevator', lightTheme.color.connector.elevator, 'escalator', lightTheme.color.connector.escalator, 'stairs', lightTheme.color.connector.stairs, lightTheme.color.connector.ramp]);
  });
});
