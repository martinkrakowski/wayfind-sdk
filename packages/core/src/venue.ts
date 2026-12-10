import type { Polygon } from 'geojson';
import { boundsOf, centroid, lineLengthM } from './geo.js';
import { validateVenue } from './validate.js';
import type {
  Connector,
  FeatureId,
  GraphEdge,
  GraphNode,
  Level,
  LevelId,
  LngLat,
  Occupant,
  Opening,
  Poi,
  Space,
  ValidationIssue,
  Venue,
  VenueCollection,
  VenueEntity,
  VenueFeature,
  VenueMeta,
  VenuePoint,
} from './types.js';

const DEFAULT_WALKING_SPEED_MPS = 1.2;
const CONNECTOR_COST_S = { stairs: 20, escalator: 15, elevator: 30, ramp: 10 } as const;
const ACCESSIBLE_BY_DEFAULT = { stairs: false, escalator: false, elevator: true, ramp: true } as const;

/** Thrown by `parseVenue` when the input has any error-severity issue. */
export class VenueValidationError extends Error {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    const errors = issues.filter((i) => i.severity === 'error');
    const shown = errors.slice(0, 3).map((i) => i.message).join('; ');
    const more = errors.length > 3 ? ` (and ${errors.length - 3} more)` : '';
    super(`Invalid venue: ${shown}${more}`);
    this.name = 'VenueValidationError';
    this.issues = issues;
  }
}

type Kind = VenueFeature['properties']['kind'];
type OfKind<K extends Kind> = VenueFeature & { properties: { kind: K } };

/** Spreads `{ [key]: value }` only when defined, so absent optionals stay absent. */
function opt<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return value === undefined ? {} : ({ [key]: value } as { [P in K]?: V });
}

const lngLat = (c: readonly number[]): LngLat => [c[0] as number, c[1] as number];
const pointCoords = (f: VenueFeature): LngLat => lngLat((f.geometry as { coordinates: number[] }).coordinates);

function toLevel(f: OfKind<'level'>): Level {
  const p = f.properties as Level & { kind: 'level' };
  return { kind: 'level', id: p.id, ordinal: p.ordinal, name: p.name, shortName: p.shortName, geometry: f.geometry as Polygon, ...opt('ext', p.ext) };
}

function toSpace(f: OfKind<'space'>): Space {
  const p = f.properties as Space;
  const geometry = f.geometry as Space['geometry'];
  return { kind: 'space', id: p.id, levelId: p.levelId, category: p.category, geometry, center: centroid(geometry), ...opt('name', p.name), ...opt('ext', p.ext) };
}

function toOpening(f: OfKind<'opening'>): Opening {
  const p = f.properties as Opening & { entrance?: boolean };
  return { kind: 'opening', id: p.id, levelId: p.levelId, position: pointCoords(f), spaceIds: p.spaceIds, entrance: p.entrance ?? false, ...opt('name', p.name), ...opt('ext', p.ext) };
}

function toOccupant(f: OfKind<'occupant'>): Occupant {
  const p = f.properties as Occupant;
  return { kind: 'occupant', id: p.id, name: p.name, categories: p.categories, spaceIds: p.spaceIds, ...opt('description', p.description), ...opt('ext', p.ext) };
}

function toNode(f: OfKind<'node'>): GraphNode {
  const p = f.properties as GraphNode;
  return { kind: 'node', id: p.id, levelId: p.levelId, position: pointCoords(f), ...opt('spaceId', p.spaceId), ...opt('openingId', p.openingId) };
}

function toEdge(f: OfKind<'edge'>): GraphEdge {
  const p = f.properties as { id: string; from: string; to: string; accessible?: boolean; oneway?: boolean; costFactor?: number };
  const coordinates = (f.geometry as { coordinates: number[][] }).coordinates.map(lngLat);
  return {
    kind: 'edge', id: p.id, from: p.from, to: p.to, coordinates, lengthM: lineLengthM(coordinates),
    accessible: p.accessible ?? true, oneway: p.oneway ?? false, costFactor: p.costFactor ?? 1,
  };
}

function toPoi(f: OfKind<'poi'>): Poi {
  const p = f.properties as Poi;
  return { kind: 'poi', id: p.id, levelId: p.levelId, position: pointCoords(f), name: p.name, categories: p.categories, ...opt('spaceId', p.spaceId), ...opt('ext', p.ext) };
}

function toConnector(f: OfKind<'connector'>, ordinalOfNode: (nodeId: FeatureId) => number): Connector {
  const p = f.properties as Connector & { direction?: Connector['direction']; accessible?: boolean; costS?: number };
  const nodeIds = [...p.nodeIds].sort((a, b) => ordinalOfNode(a) - ordinalOfNode(b));
  return {
    kind: 'connector', id: p.id, type: p.type, nodeIds, direction: p.direction ?? 'both',
    accessible: p.accessible ?? ACCESSIBLE_BY_DEFAULT[p.type], costS: p.costS ?? CONNECTOR_COST_S[p.type],
    ...opt('name', p.name),
  };
}

function featuresOf<K extends Kind>(source: VenueCollection, kind: K): OfKind<K>[] {
  return source.features.filter((f): f is OfKind<K> => f.properties.kind === kind);
}

function pickDefaultLevel(meta: VenueMeta, levels: readonly Level[]): LevelId {
  if (meta.defaultLevelId !== undefined) return meta.defaultLevelId;
  return (levels.find((l) => l.ordinal === 0) ?? (levels[0] as Level)).id;
}

function groupBy<T>(items: readonly T[], keysOf: (item: T) => Iterable<string>): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    for (const key of keysOf(item)) {
      const bucket = out.get(key);
      if (bucket === undefined) out.set(key, [item]);
      else bucket.push(item);
    }
  }
  return out;
}

class ParsedVenue implements Venue {
  readonly meta: VenueMeta;
  readonly walkingSpeedMps: number;
  readonly defaultLevelId: LevelId;
  readonly levels: readonly Level[];
  readonly spaces: readonly Space[];
  readonly openings: readonly Opening[];
  readonly occupants: readonly Occupant[];
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly connectors: readonly Connector[];
  readonly pois: readonly Poi[];
  readonly source: VenueCollection;

  private readonly entities = new Map<FeatureId, VenueEntity>();
  private readonly spacesByLevel: Map<string, Space[]>;
  private readonly occupantsBySpace: Map<string, Occupant[]>;

  constructor(source: VenueCollection) {
    this.source = source;
    this.meta = source.wayfind;
    this.levels = featuresOf(source, 'level').map(toLevel).sort((a, b) => a.ordinal - b.ordinal);
    this.spaces = featuresOf(source, 'space').map(toSpace);
    this.openings = featuresOf(source, 'opening').map(toOpening);
    this.occupants = featuresOf(source, 'occupant').map(toOccupant);
    this.nodes = featuresOf(source, 'node').map(toNode);
    this.edges = featuresOf(source, 'edge').map(toEdge);
    this.pois = featuresOf(source, 'poi').map(toPoi);
    this.walkingSpeedMps = this.meta.walkingSpeedMps ?? DEFAULT_WALKING_SPEED_MPS;
    this.defaultLevelId = pickDefaultLevel(this.meta, this.levels);
    this.index([this.levels, this.spaces, this.openings, this.occupants, this.nodes, this.edges, this.pois]);
    this.connectors = featuresOf(source, 'connector').map((f) => toConnector(f, (id) => this.nodeOrdinal(id)));
    this.index([this.connectors]);
    this.spacesByLevel = groupBy(this.spaces, (s) => [s.levelId]);
    this.occupantsBySpace = groupBy(this.occupants, (o) => new Set(o.spaceIds));
  }

  private index(lists: readonly (readonly VenueEntity[])[]): void {
    for (const list of lists) {
      for (const entity of list) this.entities.set(entity.id, entity);
    }
  }

  private nodeOrdinal(nodeId: FeatureId): number {
    const node = this.entities.get(nodeId);
    const level = node?.kind === 'node' ? this.level(node.levelId) : undefined;
    return level?.ordinal ?? 0;
  }

  get(id: FeatureId): VenueEntity | undefined {
    return this.entities.get(id);
  }

  level(id: LevelId): Level | undefined {
    const entity = this.entities.get(id);
    return entity?.kind === 'level' ? entity : undefined;
  }

  space(id: FeatureId): Space | undefined {
    const entity = this.entities.get(id);
    return entity?.kind === 'space' ? entity : undefined;
  }

  spacesOnLevel(levelId: LevelId): readonly Space[] {
    return this.spacesByLevel.get(levelId) ?? [];
  }

  occupantsOfSpace(spaceId: FeatureId): readonly Occupant[] {
    return this.occupantsBySpace.get(spaceId) ?? [];
  }

  pointOf(id: FeatureId): VenuePoint | undefined {
    const entity = this.entities.get(id);
    if (entity === undefined) return undefined;
    switch (entity.kind) {
      case 'space':
        return { position: entity.center, levelId: entity.levelId };
      case 'opening':
      case 'node':
      case 'poi':
        return { position: entity.position, levelId: entity.levelId };
      case 'level':
        return { position: centroid(entity.geometry), levelId: entity.id };
      case 'occupant':
        return this.firstPoint(entity.spaceIds);
      case 'connector':
        return this.firstPoint(entity.nodeIds);
      case 'edge':
        return this.pointOf(entity.from);
    }
  }

  private firstPoint(ids: readonly FeatureId[]): VenuePoint | undefined {
    for (const id of ids) {
      const point = this.pointOf(id);
      if (point !== undefined) return point;
    }
    return undefined;
  }

  /** Bounds of one level, or of all levels when `levelId` is omitted or unknown. */
  bounds(levelId?: LevelId): readonly [number, number, number, number] {
    const chosen = levelId === undefined ? undefined : this.level(levelId);
    const levels = chosen === undefined ? this.levels : [chosen];
    return boundsOf(levels.flatMap((l) => (l.geometry.coordinates[0] ?? []).map(lngLat)));
  }
}

/**
 * Validates and parses raw venue GeoJSON into a `Venue`. Applies defaults, sorts levels by ordinal and
 * connector nodes by level. Does not mutate `input`; `venue.source` is `input` itself.
 * @throws VenueValidationError when any issue has error severity.
 */
export function parseVenue(input: unknown): Venue {
  const report = validateVenue(input);
  if (!report.ok) throw new VenueValidationError(report.issues);
  return new ParsedVenue(input as VenueCollection);
}
