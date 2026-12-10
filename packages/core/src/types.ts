import type { LineString, MultiPolygon, Point, Polygon } from 'geojson';

export type LngLat = readonly [lng: number, lat: number];
export type FeatureId = string; // NOSONAR: named ID aliases are part of the public contract
export type LevelId = string; // NOSONAR: named ID aliases are part of the public contract
/** A plain string, or a map of BCP 47 locale tag to string. */
export type LocalizedString = string | { readonly [locale: string]: string };
export interface VenuePoint { readonly position: LngLat; readonly levelId: LevelId }

export type FeatureKind = 'level' | 'space' | 'opening' | 'occupant' | 'node' | 'edge' | 'connector' | 'poi';
export type SpaceCategory = 'unit' | 'walkway' | 'restroom' | 'parking' | 'nonpublic' | 'other';
export type ConnectorType = 'stairs' | 'escalator' | 'elevator' | 'ramp';
export type Ext = { readonly [key: string]: unknown };

// ---- Raw venue GeoJSON, schema 1 ----
export interface VenueMeta {
  schema: 1; id: string; name: LocalizedString;
  defaultLevelId?: LevelId; walkingSpeedMps?: number; attribution?: string;
}
export interface LevelProps { kind: 'level'; id: FeatureId; ordinal: number; name: LocalizedString; shortName: string; ext?: Ext }
export interface SpaceProps { kind: 'space'; id: FeatureId; levelId: LevelId; category: SpaceCategory; name?: LocalizedString; ext?: Ext }
export interface OpeningProps { kind: 'opening'; id: FeatureId; levelId: LevelId; spaceIds: readonly FeatureId[]; entrance?: boolean; name?: LocalizedString; ext?: Ext }
export interface OccupantProps { kind: 'occupant'; id: FeatureId; name: LocalizedString; categories: readonly string[]; spaceIds: readonly FeatureId[]; description?: LocalizedString; ext?: Ext }
export interface NodeProps { kind: 'node'; id: FeatureId; levelId: LevelId; spaceId?: FeatureId; openingId?: FeatureId }
export interface EdgeProps { kind: 'edge'; id: FeatureId; from: FeatureId; to: FeatureId; accessible?: boolean; oneway?: boolean; costFactor?: number }
export interface ConnectorProps { kind: 'connector'; id: FeatureId; type: ConnectorType; nodeIds: readonly FeatureId[]; direction?: 'both' | 'up' | 'down'; accessible?: boolean; costS?: number; name?: LocalizedString }

export interface RawFeature<G, P> { type: 'Feature'; geometry: G; properties: P }
export type VenueFeature =
  | RawFeature<Polygon, LevelProps>
  | RawFeature<Polygon | MultiPolygon, SpaceProps>
  | RawFeature<Point, OpeningProps>
  | RawFeature<null, OccupantProps>
  | RawFeature<Point, NodeProps>
  | RawFeature<LineString, EdgeProps>
  | RawFeature<null, ConnectorProps>
  | RawFeature<Point, PoiProps>;
export interface VenueCollection { type: 'FeatureCollection'; wayfind: VenueMeta; features: VenueFeature[] }

// ---- Parsed model ----
export interface Level { readonly kind: 'level'; readonly id: LevelId; readonly ordinal: number; readonly name: LocalizedString; readonly shortName: string; readonly geometry: Polygon; readonly ext?: Ext }
export interface Space { readonly kind: 'space'; readonly id: FeatureId; readonly levelId: LevelId; readonly category: SpaceCategory; readonly name?: LocalizedString; readonly geometry: Polygon | MultiPolygon; readonly center: LngLat; readonly ext?: Ext }
export interface Opening { readonly kind: 'opening'; readonly id: FeatureId; readonly levelId: LevelId; readonly position: LngLat; readonly spaceIds: readonly FeatureId[]; readonly entrance: boolean; readonly name?: LocalizedString; readonly ext?: Ext }
export interface Occupant { readonly kind: 'occupant'; readonly id: FeatureId; readonly name: LocalizedString; readonly categories: readonly string[]; readonly spaceIds: readonly FeatureId[]; readonly description?: LocalizedString; readonly ext?: Ext }
export interface GraphNode { readonly kind: 'node'; readonly id: FeatureId; readonly levelId: LevelId; readonly position: LngLat; readonly spaceId?: FeatureId; readonly openingId?: FeatureId }
export interface GraphEdge { readonly kind: 'edge'; readonly id: FeatureId; readonly from: FeatureId; readonly to: FeatureId; readonly coordinates: readonly LngLat[]; readonly lengthM: number; readonly accessible: boolean; readonly oneway: boolean; readonly costFactor: number }
export interface Connector { readonly kind: 'connector'; readonly id: FeatureId; readonly type: ConnectorType; readonly nodeIds: readonly FeatureId[]; readonly direction: 'both' | 'up' | 'down'; readonly accessible: boolean; readonly costS: number; readonly name?: LocalizedString }
export type VenueEntity = Level | Space | Opening | Occupant | GraphNode | GraphEdge | Connector | Poi;

export interface Venue {
  readonly meta: VenueMeta;
  readonly walkingSpeedMps: number;
  readonly defaultLevelId: LevelId;
  /** Sorted by ordinal ascending. */
  readonly levels: readonly Level[];
  readonly spaces: readonly Space[];
  readonly openings: readonly Opening[];
  readonly occupants: readonly Occupant[];
  readonly pois: readonly Poi[];
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly connectors: readonly Connector[];
  readonly source: VenueCollection;
  get(id: FeatureId): VenueEntity | undefined;
  level(id: LevelId): Level | undefined;
  space(id: FeatureId): Space | undefined;
  spacesOnLevel(levelId: LevelId): readonly Space[];
  occupantsOfSpace(spaceId: FeatureId): readonly Occupant[];
  /** Representative point: space centre, opening or node position, an occupant's first space centre. */
  pointOf(id: FeatureId): VenuePoint | undefined;
  /** [west, south, east, north] of one level's polygon, or of all levels. */
  bounds(levelId?: LevelId): readonly [number, number, number, number];
}

// ---- Validation ----
export type IssueCode =
  | 'not-a-feature-collection' | 'missing-meta' | 'unsupported-schema' | 'invalid-feature'
  | 'unknown-kind' | 'missing-property' | 'invalid-property' | 'invalid-geometry'
  | 'duplicate-id' | 'dangling-reference' | 'no-levels' | 'duplicate-ordinal'
  | 'edge-endpoint-mismatch' | 'edge-crosses-levels' | 'connector-levels'
  | 'unknown-property' | 'unreachable-node' | 'space-without-node';
export interface ValidationIssue { severity: 'error' | 'warning'; code: IssueCode; message: string; featureId?: FeatureId }
export interface ValidationReport { ok: boolean; issues: ValidationIssue[] }

// ---- Routing ----
export type RouteEndpoint = FeatureId | VenuePoint;
export interface RouteRequest {
  origin: RouteEndpoint; destination: RouteEndpoint;
  via?: readonly RouteEndpoint[];
  /** Step-free only. Default false. */
  accessible?: boolean;
  avoidConnectorTypes?: readonly ConnectorType[];
}
export interface ResolvedEndpoint { readonly point: VenuePoint; readonly nodeId: FeatureId; readonly featureId?: FeatureId; readonly snapDistanceM: number }
export interface ConnectorHop { readonly connectorId: FeatureId; readonly type: ConnectorType; readonly toLevelId: LevelId; readonly durationS: number }
/** A contiguous run on one level. `coordinates` has at least one point. */
export interface RouteSegment { readonly levelId: LevelId; readonly coordinates: readonly LngLat[]; readonly distanceM: number; readonly exitVia?: ConnectorHop }
export interface RouteLeg { readonly origin: ResolvedEndpoint; readonly destination: ResolvedEndpoint; readonly segments: readonly RouteSegment[]; readonly distanceM: number; readonly durationS: number; readonly stepFree: boolean }
export interface Route { readonly legs: readonly RouteLeg[]; readonly distanceM: number; readonly durationS: number; readonly stepFree: boolean; readonly levelIds: readonly LevelId[] }
export type RouteFailureReason = 'unknown-endpoint' | 'endpoint-not-routable' | 'no-route' | 'no-accessible-route' | 'aborted' | 'provider-error';
export type RouteResult =
  | { ok: true; route: Route }
  | { ok: false; reason: RouteFailureReason; message: string; endpoint?: string };
/** Implemented by the local router and by any future remote adapter. */
export interface RoutingProvider { route(request: RouteRequest, options?: { signal?: AbortSignal }): Promise<RouteResult> }
export interface RankedTarget {
  readonly target: FeatureId;
  readonly distanceM: number;
  readonly durationS: number;
  /** Seconds spent on connectors. */
  readonly transferS: number;
  /** Connector hops; a connector spanning several levels counts once. */
  readonly levelChanges: number;
}
export interface LocalRouter extends RoutingProvider {
  routeSync(request: RouteRequest): RouteResult;
  /** Reachable candidates sorted by durationS ascending, then target id. */
  rank(origin: RouteEndpoint, candidates: readonly FeatureId[], options?: Pick<RouteRequest, 'accessible' | 'avoidConnectorTypes'>): RankedTarget[];
}

// ---- Manoeuvres ----
export type TurnDirection = 'slight-left' | 'left' | 'sharp-left' | 'slight-right' | 'right' | 'sharp-right' | 'u-turn';
export interface LandmarkRef { readonly spaceId: FeatureId; readonly name: LocalizedString; readonly distanceM: number }
interface ManeuverBase {
  readonly at: VenuePoint;
  /** Metres walked from the previous manoeuvre to reach this one. 0 for depart. */
  readonly distanceBeforeM: number;
  /** Metres walked from the start of the leg. */
  readonly offsetM: number;
  readonly bearingBeforeDeg?: number;
  readonly bearingAfterDeg?: number;
}
export type Maneuver =
  | (ManeuverBase & { readonly type: 'depart' })
  | (ManeuverBase & { readonly type: 'turn'; readonly direction: TurnDirection; readonly angleDeg: number; readonly landmark?: LandmarkRef; readonly followsTurn?: true })
  | (ManeuverBase & { readonly type: 'level-change'; readonly connectorId: FeatureId; readonly connectorType: ConnectorType; readonly fromLevelId: LevelId; readonly toLevelId: LevelId; readonly direction: 'up' | 'down' })
  | (ManeuverBase & { readonly type: 'arrive' });
export interface ManeuverOptions { minTurnDeg?: number; minLegM?: number; landmarkRadiusM?: number; excludeLandmarks?: readonly FeatureId[]; continuation?: boolean }

// ---- Points of interest (added for backends that expose them) ----
export interface PoiProps { kind: 'poi'; id: FeatureId; levelId: LevelId; name: LocalizedString; categories: readonly string[]; spaceId?: FeatureId; ext?: Ext }
export interface Poi { readonly kind: 'poi'; readonly id: FeatureId; readonly levelId: LevelId; readonly position: LngLat; readonly name: LocalizedString; readonly categories: readonly string[]; readonly spaceId?: FeatureId; readonly ext?: Ext }

// ---- Adapter interface ----
export interface AdapterCapabilities {
  readonly accessibleRouting: boolean;
  /** native: the backend takes waypoints. chained: the adapter issues one request per leg. */
  readonly via: 'native' | 'chained' | 'none';
  readonly avoidConnectorTypes: boolean;
  readonly search: boolean;
  /** True when the adapter works with no network after loadVenue. */
  readonly offline: boolean;
}
export interface SearchOptions { limit?: number; levelId?: LevelId; locales?: readonly string[]; signal?: AbortSignal }
export interface SearchResult { readonly id: FeatureId; readonly kind: 'space' | 'occupant' | 'poi' | 'opening'; readonly label: string; readonly point?: VenuePoint; /** Higher is better. */ readonly score: number }
/** One backend: venue data, routing, and optionally search. */
export interface WayfindAdapter extends RoutingProvider {
  readonly id: string;
  readonly capabilities: AdapterCapabilities;
  loadVenue(options?: { signal?: AbortSignal }): Promise<Venue>;
  search?(query: string, options?: SearchOptions): Promise<SearchResult[]>;
}
export type AdapterErrorCode = 'network' | 'http' | 'unauthorized' | 'bad-response' | 'aborted';
export class AdapterError extends Error {
  readonly code: AdapterErrorCode; readonly status?: number;
  constructor(code: AdapterErrorCode, message: string, status?: number) { super(message); this.name = 'AdapterError'; this.code = code; this.status = status; }
}
