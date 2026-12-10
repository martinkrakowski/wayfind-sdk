import type { Feature, MultiPolygon, Polygon } from 'geojson';
import type { LevelId, Space, SpaceCategory, Venue } from '@wayfind-sdk/core';
import { isExtruded } from '../theme/categories.js';
import type { WayfindTheme } from '../theme/types.js';
import { insetPolygon } from './inset.js';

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

function insetGeometry(geometry: Geometry, metres: number): Geometry {
  if (geometry.type === 'Polygon') return insetPolygon(geometry, metres) ?? geometry;
  return { type: 'MultiPolygon', coordinates: geometry.coordinates.map((coordinates) => (insetPolygon({ type: 'Polygon', coordinates }, metres) ?? { coordinates }).coordinates) };
}

function unitFeature(space: Space, elevation: HeightTokens): Feature<Geometry, UnitProps> {
  const height = heightOf(space, elevation);
  return {
    type: 'Feature',
    geometry: space.geometry,
    properties: { id: space.id, levelId: space.levelId, category: space.category, height, extruded: height > 0 },
  };
}

function computeLevel(venue: Venue, levelId: LevelId, elevation: HeightTokens): LevelRenderGeometry {
  const level = venue.level(levelId);
  if (!level) throw new Error(`Unknown level: ${levelId}`);
  const units = venue.spacesOnLevel(levelId).map((space) => unitFeature(space, elevation));
  const roofs = units
    .filter((unit) => unit.properties.extruded)
    .map((unit): Feature<Geometry, UnitProps> => ({ ...unit, geometry: insetGeometry(unit.geometry, elevation.rimWidth) }));
  return {
    levelId,
    floor: { type: 'Feature', geometry: level.geometry, properties: { id: level.id, levelId: level.id, ordinal: level.ordinal } },
    units,
    roofs,
  };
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
    found = computeLevel(venue, levelId, theme.elevation);
    perVenue.set(key, found);
  }
  return found;
}

/** Render geometry for every level, in ordinal order. */
export function deriveRenderGeometry(venue: Venue, theme: Pick<WayfindTheme, 'elevation'>): LevelRenderGeometry[] {
  return venue.levels.map((level) => deriveLevelGeometry(venue, level.id, theme));
}
