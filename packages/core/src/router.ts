import { distanceM } from './geo.js';
import { buildGraph, type Arc, type RoutingGraph } from './graph.js';
import { MinHeap } from './heap.js';
import type {
  ConnectorHop,
  ConnectorType,
  FeatureId,
  GraphNode,
  LocalRouter,
  LngLat,
  RankedTarget,
  ResolvedEndpoint,
  Route,
  RouteEndpoint,
  RouteFailureReason,
  RouteLeg,
  RouteRequest,
  RouteResult,
  RouteSegment,
  Venue,
  VenuePoint,
} from './types.js';

const SNAP_LIMIT_M = 50;

type Failure = { ok: false; reason: RouteFailureReason; message: string; endpoint?: string };
type Constraints = Pick<RouteRequest, 'accessible' | 'avoidConnectorTypes'>;
type ArcFilter = (arc: Arc) => boolean;

interface Candidates {
  readonly nodeIds: readonly FeatureId[];
  readonly point: VenuePoint | undefined;
  readonly featureId?: FeatureId;
  readonly snapDistanceM: number;
}
type Resolution = { ok: true; value: Candidates } | { ok: false; reason: RouteFailureReason; message: string };

interface Step {
  readonly from: FeatureId;
  readonly arc: Arc;
}
interface SearchState {
  readonly costS: Map<FeatureId, number>;
  readonly lengthM: Map<FeatureId, number>;
  readonly step: Map<FeatureId, Step>;
  readonly source: Map<FeatureId, FeatureId>;
  /** The first target settled, if any targets were given. */
  reached?: FeatureId;
}
interface Path {
  readonly sourceId: FeatureId;
  readonly targetId: FeatureId;
  readonly arcs: readonly Arc[];
  readonly nodes: readonly FeatureId[];
}

function dijkstra(graph: RoutingGraph, sources: readonly FeatureId[], targets: ReadonlySet<FeatureId> | undefined, allow: ArcFilter): SearchState {
  const state: SearchState = { costS: new Map(), lengthM: new Map(), step: new Map(), source: new Map() };
  const heap = new MinHeap<FeatureId>();
  const settled = new Set<FeatureId>();
  for (const id of sources) {
    if (state.costS.has(id)) continue;
    state.costS.set(id, 0);
    state.lengthM.set(id, 0);
    state.source.set(id, id);
    heap.push(id, 0);
  }
  for (let id = heap.pop(); id !== undefined; id = heap.pop()) {
    if (settled.has(id)) continue;
    settled.add(id);
    if (targets?.has(id)) {
      state.reached = id;
      return state;
    }
    relax(graph, state, heap, id, allow);
  }
  return state;
}

function relax(graph: RoutingGraph, state: SearchState, heap: MinHeap<FeatureId>, id: FeatureId, allow: ArcFilter): void {
  const here = state.costS.get(id) as number;
  for (const arc of graph.arcsFrom.get(id) ?? []) {
    if (!allow(arc)) continue;
    const cost = here + arc.costS;
    const known = state.costS.get(arc.to);
    if (known !== undefined && cost >= known) continue;
    state.costS.set(arc.to, cost);
    state.lengthM.set(arc.to, (state.lengthM.get(id) as number) + arc.lengthM);
    state.step.set(arc.to, { from: id, arc });
    state.source.set(arc.to, state.source.get(id) as FeatureId);
    heap.push(arc.to, cost);
  }
}

function pathTo(state: SearchState, targetId: FeatureId): Path {
  const arcs: Arc[] = [];
  const nodes: FeatureId[] = [targetId];
  for (let step = state.step.get(targetId); step !== undefined; step = state.step.get(step.from)) {
    arcs.push(step.arc);
    nodes.push(step.from);
  }
  arcs.reverse();
  nodes.reverse();
  return { sourceId: state.source.get(targetId) as FeatureId, targetId, arcs, nodes };
}

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

/** Connector time, and connector hops where consecutive arcs of one connector count once. */
function transferOf(arcs: readonly Arc[]): { transferS: number; levelChanges: number } {
  let transferS = 0;
  let levelChanges = 0;
  let previous: FeatureId | undefined;
  for (const arc of arcs) {
    if (arc.connectorId !== undefined) {
      transferS += arc.costS;
      if (arc.connectorId !== previous) levelChanges++;
    }
    previous = arc.connectorId;
  }
  return { transferS, levelChanges };
}

class LocalRouterImpl implements LocalRouter {
  private readonly graph: RoutingGraph;
  private readonly nodeById = new Map<FeatureId, GraphNode>();
  private readonly nodesByOpening = new Map<FeatureId, FeatureId[]>();
  private readonly nodesBySpace = new Map<FeatureId, FeatureId[]>();
  private readonly connectorType = new Map<FeatureId, ConnectorType>();
  private readonly edgeCoordinates = new Map<FeatureId, readonly LngLat[]>();

  constructor(private readonly venue: Venue) {
    this.graph = buildGraph(venue);
    for (const node of venue.nodes) {
      this.nodeById.set(node.id, node);
      if (node.openingId !== undefined) push(this.nodesByOpening, node.openingId, node.id);
      if (node.spaceId !== undefined) push(this.nodesBySpace, node.spaceId, node.id);
    }
    for (const connector of venue.connectors) this.connectorType.set(connector.id, connector.type);
    for (const edge of venue.edges) this.edgeCoordinates.set(edge.id, edge.coordinates);
  }

  routeSync(request: RouteRequest): RouteResult {
    const resolved = this.resolveAll(request);
    if ('reason' in resolved) return resolved;
    const constrained = this.routeLegs(resolved, request);
    if (constrained.ok || request.accessible !== true) return constrained;
    if (constrained.reason !== 'no-route') return constrained;
    const relaxed = this.routeLegs(resolved, { avoidConnectorTypes: request.avoidConnectorTypes });
    if (!relaxed.ok) return relaxed;
    return { ok: false, reason: 'no-accessible-route', message: 'No step-free route exists between these endpoints' };
  }

  route(request: RouteRequest, options?: { signal?: AbortSignal }): Promise<RouteResult> {
    if (options?.signal?.aborted === true) {
      return Promise.resolve({ ok: false, reason: 'aborted', message: 'Routing was aborted' });
    }
    try {
      return Promise.resolve(this.routeSync(request));
    } catch (error) {
      return Promise.resolve({ ok: false, reason: 'provider-error', message: error instanceof Error ? error.message : String(error) });
    }
  }

  rank(origin: RouteEndpoint, candidates: readonly FeatureId[], options?: Constraints): RankedTarget[] {
    const from = this.resolve(origin);
    if (!from.ok) return [];
    const state = dijkstra(this.graph, from.value.nodeIds, undefined, this.filterFor(options ?? {}));
    const ranked: RankedTarget[] = [];
    for (const target of candidates) {
      const entry = this.rankOne(state, target);
      if (entry !== undefined) ranked.push(entry);
    }
    return ranked.sort((a, b) => a.durationS - b.durationS || (a.target < b.target ? -1 : Number(a.target > b.target)));
  }

  private rankOne(state: SearchState, target: FeatureId): RankedTarget | undefined {
    const resolved = this.resolve(target);
    if (!resolved.ok) return undefined;
    let best: FeatureId | undefined;
    for (const id of resolved.value.nodeIds) {
      const cost = state.costS.get(id);
      if (cost !== undefined && (best === undefined || cost < (state.costS.get(best) as number))) best = id;
    }
    if (best === undefined) return undefined;
    const { transferS, levelChanges } = transferOf(pathTo(state, best).arcs);
    return { target, distanceM: state.lengthM.get(best) as number, durationS: state.costS.get(best) as number, transferS, levelChanges };
  }

  // ---- endpoints ----

  private resolveAll(request: RouteRequest): Failure | { endpoints: Candidates[] } {
    const named: [string, RouteEndpoint][] = [
      ['origin', request.origin],
      ...(request.via ?? []).map((v, i): [string, RouteEndpoint] => [`via:${i}`, v]),
      ['destination', request.destination],
    ];
    const endpoints: Candidates[] = [];
    for (const [label, endpoint] of named) {
      const result = this.resolve(endpoint);
      if (!result.ok) return { ok: false, reason: result.reason, message: `${label}: ${result.message}`, endpoint: label };
      endpoints.push(result.value);
    }
    return { endpoints };
  }

  private resolve(endpoint: RouteEndpoint): Resolution {
    if (typeof endpoint !== 'string') return this.snap(endpoint);
    const entity = this.venue.get(endpoint);
    if (entity === undefined) return { ok: false, reason: 'unknown-endpoint', message: `Unknown feature "${endpoint}"` };
    const nodeIds = this.nodesOfEntity(endpoint);
    if (nodeIds.length === 0) {
      return { ok: false, reason: 'endpoint-not-routable', message: `"${endpoint}" (${entity.kind}) has no routable node` };
    }
    return { ok: true, value: { nodeIds, point: this.venue.pointOf(endpoint), featureId: endpoint, snapDistanceM: 0 } };
  }

  private nodesOfEntity(id: FeatureId): readonly FeatureId[] {
    const entity = this.venue.get(id);
    switch (entity?.kind) {
      case 'node':
        return [id];
      case 'opening':
        return this.nodesByOpening.get(id) ?? [];
      case 'space':
        return this.nodesOfSpace(id);
      case 'occupant':
        return unique(entity.spaceIds.flatMap((spaceId) => this.nodesOfSpace(spaceId)));
      case 'poi':
        return this.nodesOfPoi(entity.spaceId, entity.levelId, entity.position);
      default:
        return [];
    }
  }

  private nodesOfSpace(spaceId: FeatureId): readonly FeatureId[] {
    const own = this.nodesBySpace.get(spaceId);
    if (own !== undefined) return own;
    const viaOpenings = this.venue.openings
      .filter((o) => o.spaceIds.includes(spaceId))
      .flatMap((o) => this.nodesByOpening.get(o.id) ?? []);
    return unique(viaOpenings);
  }

  private nodesOfPoi(spaceId: FeatureId | undefined, levelId: string, position: LngLat): readonly FeatureId[] {
    const viaSpace = spaceId === undefined ? [] : this.nodesOfSpace(spaceId);
    if (viaSpace.length > 0) return viaSpace;
    const nearest = this.nearestNode({ position, levelId });
    return nearest === undefined ? [] : [nearest.nodeId];
  }

  private nearestNode(point: VenuePoint): { nodeId: FeatureId; distanceM: number } | undefined {
    let best: { nodeId: FeatureId; distanceM: number } | undefined;
    for (const node of this.venue.nodes) {
      if (node.levelId !== point.levelId) continue;
      const d = distanceM(point.position, node.position);
      if (d <= SNAP_LIMIT_M && (best === undefined || d < best.distanceM)) best = { nodeId: node.id, distanceM: d };
    }
    return best;
  }

  private snap(point: VenuePoint): Resolution {
    const nearest = this.nearestNode(point);
    if (nearest === undefined) {
      return { ok: false, reason: 'endpoint-not-routable', message: `No node within ${SNAP_LIMIT_M} m on level "${point.levelId}"` };
    }
    return { ok: true, value: { nodeIds: [nearest.nodeId], point, snapDistanceM: nearest.distanceM } };
  }

  // ---- search and assembly ----

  private filterFor(constraints: Constraints): ArcFilter {
    const avoid = new Set<ConnectorType>(constraints.avoidConnectorTypes ?? []);
    const stepFreeOnly = constraints.accessible === true;
    return (arc) => {
      if (stepFreeOnly && !arc.stepFree) return false;
      if (arc.connectorId === undefined || avoid.size === 0) return true;
      return !avoid.has(this.connectorType.get(arc.connectorId) as ConnectorType);
    };
  }

  private routeLegs(resolved: { endpoints: Candidates[] }, constraints: Constraints): RouteResult {
    const allow = this.filterFor(constraints);
    const { endpoints } = resolved;
    const legs: RouteLeg[] = [];
    let starts: readonly FeatureId[] = (endpoints[0] as Candidates).nodeIds;
    let origin: ResolvedEndpoint | undefined;
    for (let i = 1; i < endpoints.length; i++) {
      const target = endpoints[i] as Candidates;
      const state = dijkstra(this.graph, starts, new Set(target.nodeIds), allow);
      if (state.reached === undefined) {
        return { ok: false, reason: 'no-route', message: 'No route exists between these endpoints' };
      }
      const path = pathTo(state, state.reached);
      origin ??= this.endpointFor(endpoints[0] as Candidates, path.sourceId);
      const destination = this.endpointFor(target, path.targetId);
      legs.push(this.assembleLeg(path, origin, destination));
      starts = [path.targetId];
      origin = destination;
    }
    return { ok: true, route: this.assembleRoute(legs) };
  }

  private endpointFor(candidates: Candidates, nodeId: FeatureId | undefined): ResolvedEndpoint {
    const id = nodeId ?? (candidates.nodeIds[0] as FeatureId);
    const node = this.nodeById.get(id) as GraphNode;
    const point = candidates.point ?? { position: node.position, levelId: node.levelId };
    return {
      point,
      nodeId: id,
      snapDistanceM: candidates.snapDistanceM,
      ...(candidates.featureId === undefined ? {} : { featureId: candidates.featureId }),
    };
  }

  private assembleRoute(legs: readonly RouteLeg[]): Route {
    const levelIds: string[] = [];
    for (const leg of legs) {
      for (const segment of leg.segments) {
        if (levelIds[levelIds.length - 1] !== segment.levelId) levelIds.push(segment.levelId);
      }
    }
    return {
      legs,
      distanceM: sum(legs.map((l) => l.distanceM)),
      durationS: sum(legs.map((l) => l.durationS)),
      stepFree: legs.every((l) => l.stepFree),
      levelIds,
    };
  }

  private assembleLeg(path: Path, origin: ResolvedEndpoint, destination: ResolvedEndpoint): RouteLeg {
    const segments = this.segmentsOf(path);
    return {
      origin,
      destination,
      segments,
      distanceM: sum(segments.map((s) => s.distanceM)),
      durationS: sum(path.arcs.map((a) => a.costS)),
      stepFree: path.arcs.every((a) => a.stepFree),
    };
  }

  private levelOfNode(id: FeatureId): string {
    return (this.nodeById.get(id) as GraphNode).levelId;
  }

  private positionOfNode(id: FeatureId): LngLat {
    return (this.nodeById.get(id) as GraphNode).position;
  }

  private segmentsOf(path: Path): RouteSegment[] {
    const segments: RouteSegment[] = [];
    let coordinates: LngLat[] = [this.positionOfNode(path.nodes[0] as FeatureId)];
    let levelId = this.levelOfNode(path.nodes[0] as FeatureId);
    let distance = 0;
    let i = 0;
    while (i < path.arcs.length) {
      const arc = path.arcs[i] as Arc;
      if (arc.connectorId === undefined) {
        appendCoordinates(coordinates, this.coordinatesOf(arc).slice(1));
        distance += arc.lengthM;
        i++;
        continue;
      }
      let end = i;
      while (end + 1 < path.arcs.length && path.arcs[end + 1]?.connectorId === arc.connectorId) end++;
      const hop = this.hopOf(arc.connectorId, path.arcs.slice(i, end + 1), this.levelOfNode(path.nodes[end + 1] as FeatureId));
      segments.push({ levelId, coordinates, distanceM: distance, exitVia: hop });
      const arrival = path.nodes[end + 1] as FeatureId;
      coordinates = [this.positionOfNode(arrival)];
      levelId = this.levelOfNode(arrival);
      distance = 0;
      i = end + 1;
    }
    segments.push({ levelId, coordinates, distanceM: distance });
    return segments;
  }

  private hopOf(connectorId: FeatureId, arcs: readonly Arc[], toLevelId: string): ConnectorHop {
    return { connectorId, type: this.connectorType.get(connectorId) as ConnectorType, toLevelId, durationS: sum(arcs.map((a) => a.costS)) };
  }

  private coordinatesOf(arc: Arc): readonly LngLat[] {
    const coords = this.edgeCoordinates.get(arc.edgeId as FeatureId) as readonly LngLat[];
    return arc.reversed === true ? [...coords].reverse() : coords;
  }
}

function appendCoordinates(target: LngLat[], more: readonly LngLat[]): void {
  for (const coord of more) {
    const last = target[target.length - 1];
    if (last !== undefined && last[0] === coord[0] && last[1] === coord[1]) continue;
    target.push(coord);
  }
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}

const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];

/** Creates a router that searches the venue's own graph in-process. */
export function createLocalRouter(venue: Venue): LocalRouter {
  return new LocalRouterImpl(venue);
}
