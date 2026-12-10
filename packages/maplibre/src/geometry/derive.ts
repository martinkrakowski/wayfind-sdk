import type { Feature, MultiPolygon, Polygon } from 'geojson';
import type { LevelId, Space, SpaceCategory, Venue } from '@wayfind-sdk/core';
import { insetGeometry, readRenderGeometry } from '@wayfind-sdk/core/render-geometry';
import type { RenderGeometrySection, RenderUnitSection } from '@wayfind-sdk/core/render-geometry';
import { isExtruded } from '../theme/categories.js';
import type { WayfindTheme } from '../theme/types.js';

export interface UnitProps {
  id: string;
  levelId: LevelId;
  category: SpaceCategory;
  /** Block height in metres. 0 for spaces that lie flat. */
  height: number;
  extruded: boolean;
}
export interface FloorProps { id: LevelId; levelId: LevelId; ordinal: number }
type Geometry = Polygon | MultiPolygon;

/** Everything one level needs to draw, in the three shapes the style reads. */
export interface LevelRenderGeometry {
  readonly levelId: LevelId;
  /** The level footprint, holes included. */
  readonly floor: Feature<Polygon, FloorProps>;
  /** Every space of the level, full footprint. Walls, flat fills, contact shadows and the low-zoom roofs read these. */
  readonly units: ReadonlyArray<Feature<Geometry, UnitProps>>;
  /** Extruded spaces only, footprint inset by the rim width. Falls back to the full footprint where the inset fails. */
  readonly roofs: ReadonlyArray<Feature<Geometry, UnitProps>>;
}

type HeightTokens = Pick<WayfindTheme['elevation'], 'unitHeight' | 'navUnitHeight' | 'rimWidth'>;

/** Service spaces are lower than shop units; a space may carry its own `ext.heightM`. */
export function heightOf(space: Space, elevation: HeightTokens): number {
  if (!isExtruded(space.category)) return 0;
  const own = space.ext?.heightM;
  if (typeof own === 'number' && own > 0) return own;
  return space.category === 'unit' ? elevation.unitHeight : elevation.navUnitHeight;
}

function unitFeature(space: Space, elevation: HeightTokens, geometry: Geometry = space.geometry): Feature<Geometry, UnitProps> {
  const height = heightOf(space, elevation);
  return {
    type: 'Feature',
    geometry,
    properties: { id: space.id, levelId: space.levelId, category: space.category, height, extruded: height > 0 },
  };
}

/** The precomputed shapes of a level when they describe exactly the venue's spaces on it; otherwise nothing. */
function shapesOf(venue: Venue, section: RenderGeometrySection | undefined, levelId: LevelId): { floor?: Polygon; shapes: Map<string, RenderUnitSection>; rimWidthM: number } {
  const level = section?.levels.find((l) => l.levelId === levelId);
  const shapes = new Map((level?.units ?? []).map((unit) => [unit.id, unit]));
  const spaces = venue.spacesOnLevel(levelId);
  const exact = level !== undefined && shapes.size === spaces.length && spaces.every((space) => shapes.has(space.id));
  return exact ? { floor: level.floor, shapes, rimWidthM: section?.rimWidthM ?? 0 } : { shapes: new Map(), rimWidthM: 0 };
}

/**
 * One level's shapes. From the precomputed section where it matches the venue exactly, else derived from the
 * venue's own footprints (the start-up path); a roof is inset again when its rim width differs from the theme's.
 */
function computeLevel(venue: Venue, levelId: LevelId, elevation: HeightTokens, section: RenderGeometrySection | undefined): LevelRenderGeometry {
  const level = venue.level(levelId);
  if (!level) throw new Error(`Unknown level: ${levelId}`);
  const { floor, shapes, rimWidthM } = shapesOf(venue, section, levelId);
  const units = venue.spacesOnLevel(levelId).map((space) => unitFeature(space, elevation, shapes.get(space.id)?.geometry));
  const roofs = units
    .filter((unit) => unit.properties.extruded)
    .map((unit): Feature<Geometry, UnitProps> => {
      const roof = shapes.get(unit.properties.id)?.roof;
      return { ...unit, geometry: roof && rimWidthM === elevation.rimWidth ? roof : insetGeometry(unit.geometry, elevation.rimWidth) };
    });
  return { levelId, floor: { type: 'Feature', geometry: floor ?? level.geometry, properties: { id: level.id, levelId: level.id, ordinal: level.ordinal } }, units, roofs };
}

const memo = new WeakMap<Venue, Map<string, LevelRenderGeometry>>();

/** Render geometry for one level. Memoised per venue, level and the height and rim tokens. */
export function deriveLevelGeometry(venue: Venue, levelId: LevelId, theme: Pick<WayfindTheme, 'elevation'>): LevelRenderGeometry {
  const { unitHeight, navUnitHeight, rimWidth } = theme.elevation;
  const key = `${levelId}|${unitHeight}|${navUnitHeight}|${rimWidth}`;
  let perVenue = memo.get(venue);
  if (!perVenue) {
    perVenue = new Map();
    memo.set(venue, perVenue);
  }
  let found = perVenue.get(key);
  if (!found) {
    found = computeLevel(venue, levelId, theme.elevation, readRenderGeometry(venue.source));
    perVenue.set(key, found);
  }
  return found;
}

/** Render geometry for every level, in ordinal order. */
export function deriveRenderGeometry(venue: Venue, theme: Pick<WayfindTheme, 'elevation'>): LevelRenderGeometry[] {
  return venue.levels.map((level) => deriveLevelGeometry(venue, level.id, theme));
}
