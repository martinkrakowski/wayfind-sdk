import { parseVenue } from '@wayfind-sdk/core';
import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { describe, expect, it } from 'vitest';
import { ICON_NAMES } from '../src/icons/paths.js';
import { poleOfInaccessibility } from '../src/labels/pole.js';
import { buildLabelFeatures, labelMinZoom, MIN_TEXT_PX } from '../src/labels/prepare.js';
import { lightTheme } from '../src/theme/index.js';

const venue = parseVenue(greenfieldCommons);
const LAT = 35;

function box(x0: number, y0: number, x1: number, y1: number) {
  const k = 111_320;
  const kx = k * Math.cos((LAT * Math.PI) / 180);
  const pt = (x: number, y: number): [number, number] => [x / kx, LAT + y / k];
  return [pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1), pt(x0, y0)];
}

describe('poleOfInaccessibility', () => {
  it('puts a rectangle at its centre with the inscribed radius', () => {
    const pole = poleOfInaccessibility({ type: 'Polygon', coordinates: [box(0, 0, 20, 10)] });
    expect(pole.radiusM).toBeGreaterThan(4.7);
    expect(pole.radiusM).toBeLessThanOrEqual(5.01);
    expect(pole.widthM).toBeCloseTo(20, 0);
    expect(pole.heightM).toBeCloseTo(10, 0);
    expect(pole.point[1]).toBeCloseTo(LAT + 5 / 111_320, 6);
  });

  it('stays inside an L shape, in the wide arm, where the centroid is not', () => {
    const k = 111_320;
    const kx = k * Math.cos((LAT * Math.PI) / 180);
    const pt = (x: number, y: number): [number, number] => [x / kx, LAT + y / k];
    const ring = [pt(0, 0), pt(40, 0), pt(40, 4), pt(8, 4), pt(8, 30), pt(0, 30), pt(0, 0)];
    const pole = poleOfInaccessibility({ type: 'Polygon', coordinates: [ring] });
    const x = pole.point[0] * kx;
    const y = (pole.point[1] - LAT) * k;
    const inArm = (x <= 8 && y <= 30) || y <= 4;
    expect(inArm).toBe(true);
    expect(pole.radiusM).toBeGreaterThan(2);
  });

  it('avoids a hole', () => {
    const outer = box(0, 0, 30, 30);
    const hole = box(10, 10, 20, 20).reverse();
    const pole = poleOfInaccessibility({ type: 'Polygon', coordinates: [outer, hole] });
    const k = 111_320;
    const kx = k * Math.cos((LAT * Math.PI) / 180);
    const x = pole.point[0] * kx;
    const y = (pole.point[1] - LAT) * k;
    expect(x > 10 && x < 20 && y > 10 && y < 20).toBe(false);
    expect(pole.radiusM).toBeGreaterThan(3);
  });

  it('labels the first part of a multipolygon', () => {
    const pole = poleOfInaccessibility({ type: 'MultiPolygon', coordinates: [[box(50, 0, 80, 20)], [box(0, 0, 4, 4)]] });
    expect(pole.widthM).toBeCloseTo(30, 0);
  });
});

describe('labelMinZoom', () => {
  const zoomFor = (widthM: number, chars: number): number => labelMinZoom(widthM, chars, LAT, lightTheme);

  it('shows a short name earlier than a long one in the same unit', () => {
    expect(zoomFor(8, 5)).toBeLessThan(zoomFor(8, 30));
  });

  it('needs a higher zoom for a small unit than for a large one', () => {
    const small = zoomFor(4, 10);
    const medium = zoomFor(10, 10);
    const large = zoomFor(40, 10);
    expect(small).toBeGreaterThan(medium);
    expect(medium).toBeGreaterThan(large);
  });

  it('is clamped to the block threshold and the maximum zoom', () => {
    expect(zoomFor(5000, 3)).toBe(lightTheme.lod.blockMinZoom);
    expect(zoomFor(0, 5)).toBe(24);
    expect(zoomFor(0.2, 12)).toBeLessThanOrEqual(24);
  });

  it('holds the text at the minimum size: the width needed at the returned zoom is available', () => {
    const widthM = 9;
    const chars = 12;
    const zoom = zoomFor(widthM, chars);
    const metresPerPx = (78_271.517 * Math.cos((LAT * Math.PI) / 180)) / 2 ** zoom;
    expect(widthM / metresPerPx).toBeGreaterThanOrEqual(Math.min(chars * 0.58, lightTheme.type.maxWidthEm) * MIN_TEXT_PX);
  });
});

describe('buildLabelFeatures', () => {
  const textOf = (space: { id: string; category: string }): string | undefined => (space.category === 'unit' || space.category === 'restroom' ? space.id : undefined);
  const features = buildLabelFeatures(venue, textOf as never, lightTheme, ['en']);
  const byKind = (kind: string) => features.filter((f) => f.properties.kind === kind);

  it('places an anchor tenant ahead of a kiosk', () => {
    const units = byKind('unit');
    const anchor = units.find((f) => f.properties.id === 'sp-aldermoor-fenwick');
    const kiosk = units.find((f) => f.properties.id === 'sp-pretzel-post');
    expect(anchor && kiosk).toBeTruthy();
    expect((anchor?.properties.sortKey ?? 0) < (kiosk?.properties.sortKey ?? 0)).toBe(true);
    expect((anchor?.properties.minZoom ?? 99) < (kiosk?.properties.minZoom ?? 0)).toBe(true);
  });

  it('puts an icon on every restroom and leaves its text label out', () => {
    const amenities = byKind('amenity');
    for (const space of venue.spaces.filter((s) => s.category === 'restroom')) {
      expect(amenities.some((f) => f.properties.id === space.id && f.properties.icon === 'restroom')).toBe(true);
      expect(byKind('unit').some((f) => f.properties.id === space.id)).toBe(false);
    }
  });

  it('adds connector icons for elevators, escalators and stairs, and one entrance point per entrance', () => {
    const icons = new Set(byKind('amenity').map((f) => f.properties.icon));
    for (const icon of ['elevator', 'escalator', 'stairs', 'parking', 'information']) expect(icons.has(icon)).toBe(true);
    expect(byKind('entrance')).toHaveLength(venue.openings.filter((o) => o.entrance).length);
    for (const f of features) if (f.properties.icon !== '') expect((ICON_NAMES as readonly string[]).includes(f.properties.icon)).toBe(true);
  });

  it('raises a block label to the roof and leaves an entrance on the floor', () => {
    const unit = byKind('unit')[0];
    expect(unit?.properties.height).toBeCloseTo(lightTheme.elevation.unitHeight + lightTheme.elevation.roofCap, 5);
    expect(byKind('entrance').every((f) => f.properties.height === 0)).toBe(true);
  });

  it('gives every label a level and a unique id within its kind', () => {
    expect(features.every((f) => f.properties.levelId.length > 0)).toBe(true);
    const ids = features.map((f) => f.properties.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
