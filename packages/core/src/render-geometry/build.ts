import type { SpaceCategory, Venue, VenueCollection } from '../types.js';
import { insetGeometry } from './inset.js';
import { RENDER_GEOMETRY_VERSION } from './schema.js';
import type { RenderGeometrySection, RenderLevelSection, RenderUnitSection } from './schema.js';
import { DEFAULT_TOLERANCE_M, simplifyGeometries } from './simplify.js';

/** Categories drawn as blocks; walkways and parking lie flat. */
export const EXTRUDED_CATEGORIES: readonly SpaceCategory[] = ['unit', 'restroom', 'other', 'nonpublic'];
/** Default rim width in metres, the same as the built-in themes' `elevation.rimWidth`. */
export const DEFAULT_RIM_WIDTH_M = 0.2;

export interface BuildRenderGeometryOptions {
  toleranceM?: number;
  rimWidthM?: number;
  extrudedCategories?: readonly SpaceCategory[];
}

function buildLevel(venue: Venue, levelId: string, toleranceM: number, rimWidthM: number, extruded: ReadonlySet<SpaceCategory>): RenderLevelSection {
  const level = venue.level(levelId);
  if (!level) throw new Error(`Unknown level: ${levelId}`);
  const spaces = venue.spacesOnLevel(levelId);
  const [floor, ...shapes] = simplifyGeometries([level.geometry, ...spaces.map((space) => space.geometry)], toleranceM);
  const units = spaces.map((space, index): RenderUnitSection => {
    const geometry = shapes[index] ?? space.geometry;
    return extruded.has(space.category) ? { id: space.id, geometry, roof: insetGeometry(geometry, rimWidthM) } : { id: space.id, geometry };
  });
  return { levelId, floor: (floor?.type === 'Polygon' ? floor : level.geometry), units };
}

/** Compute the render-geometry section of a venue: simplified footprints and rim-inset roofs for every level. */
export function buildRenderGeometry(venue: Venue, options: BuildRenderGeometryOptions = {}): RenderGeometrySection {
  const toleranceM = options.toleranceM ?? DEFAULT_TOLERANCE_M;
  const rimWidthM = options.rimWidthM ?? DEFAULT_RIM_WIDTH_M;
  const extruded = new Set(options.extrudedCategories ?? EXTRUDED_CATEGORIES);
  return {
    version: RENDER_GEOMETRY_VERSION,
    venueId: venue.meta.id,
    toleranceM,
    rimWidthM,
    levels: venue.levels.map((level) => buildLevel(venue, level.id, toleranceM, rimWidthM, extruded)),
  };
}

/** A copy of a venue file that carries the section as its `renderGeometry` member. */
export function withRenderGeometry(source: VenueCollection, section: RenderGeometrySection): VenueCollection & { renderGeometry: RenderGeometrySection } {
  return { ...source, renderGeometry: section };
}
