import type { MultiPolygon, Polygon } from 'geojson';

/** Version of the precomputed section's layout. A reader ignores a section it does not know. */
export const RENDER_GEOMETRY_VERSION = 1;

type AreaGeometry = Polygon | MultiPolygon;

/** One space, simplified. `roof` is the footprint inset by the section's rim width; absent for flat spaces. */
export interface RenderUnitSection { readonly id: string; readonly geometry: AreaGeometry; readonly roof?: AreaGeometry }

export interface RenderLevelSection {
  readonly levelId: string;
  readonly floor: Polygon;
  readonly units: readonly RenderUnitSection[];
}

/** Render geometry computed at build time, stored beside the venue as the `renderGeometry` member. */
export interface RenderGeometrySection {
  readonly version: typeof RENDER_GEOMETRY_VERSION;
  readonly venueId: string;
  /** Simplification tolerance used, in metres. */
  readonly toleranceM: number;
  /** Rim width the `roof` shapes were inset by, in metres. A reader with another rim width insets again. */
  readonly rimWidthM: number;
  readonly levels: readonly RenderLevelSection[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function validRing(ring: unknown): boolean {
  return Array.isArray(ring) && ring.length >= 4 && ring.every((p) => Array.isArray(p) && p.length >= 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n)));
}

function validPolygonCoordinates(coordinates: unknown): boolean {
  return Array.isArray(coordinates) && coordinates.length > 0 && coordinates.every(validRing);
}

function validArea(geometry: unknown): boolean {
  if (!isRecord(geometry)) return false;
  if (geometry.type === 'Polygon') return validPolygonCoordinates(geometry.coordinates);
  return geometry.type === 'MultiPolygon' && Array.isArray(geometry.coordinates) && geometry.coordinates.every(validPolygonCoordinates);
}

function unitProblem(unit: unknown, where: string): string | undefined {
  if (!isRecord(unit) || typeof unit.id !== 'string') return `${where}: unit needs a string id`;
  if (!validArea(unit.geometry)) return `${where}: unit ${unit.id} has no valid geometry`;
  if (unit.roof !== undefined && !validArea(unit.roof)) return `${where}: unit ${unit.id} has an invalid roof`;
  return undefined;
}

function levelProblems(level: unknown, index: number): string[] {
  const where = `levels[${index}]`;
  if (!isRecord(level) || typeof level.levelId !== 'string') return [`${where}: needs a string levelId`];
  const problems: string[] = [];
  if (!validArea(level.floor) || (level.floor as { type: string }).type !== 'Polygon') problems.push(`${where}: floor must be a valid Polygon`);
  if (!Array.isArray(level.units)) return [...problems, `${where}: units must be an array`];
  for (const unit of level.units) {
    const problem = unitProblem(unit, where);
    if (problem) problems.push(problem);
  }
  return problems;
}

/** Problems with a render-geometry section, empty when it is well formed. */
export function validateRenderGeometry(input: unknown): string[] {
  if (!isRecord(input)) return ['render geometry must be an object'];
  const problems: string[] = [];
  if (input.version !== RENDER_GEOMETRY_VERSION) problems.push(`unsupported version ${String(input.version)}`);
  if (typeof input.venueId !== 'string') problems.push('venueId must be a string');
  for (const key of ['toleranceM', 'rimWidthM'] as const) {
    if (typeof input[key] !== 'number' || !Number.isFinite(input[key])) problems.push(`${key} must be a number`);
  }
  if (!Array.isArray(input.levels)) return [...problems, 'levels must be an array'];
  input.levels.forEach((level, index) => problems.push(...levelProblems(level, index)));
  return problems;
}

/** The precomputed section of a venue file, or undefined when absent or malformed (callers then derive at runtime). */
export function readRenderGeometry(source: unknown): RenderGeometrySection | undefined {
  if (!isRecord(source)) return undefined;
  const section = source.renderGeometry;
  return validateRenderGeometry(section).length === 0 ? (section as RenderGeometrySection) : undefined;
}
