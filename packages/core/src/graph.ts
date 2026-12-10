import type { FeatureId, Venue } from './types.js';

export interface Arc {
  readonly to: FeatureId;
  readonly costS: number;
  readonly lengthM: number;
  readonly edgeId?: FeatureId;
  readonly reversed?: boolean;
  readonly connectorId?: FeatureId;
  readonly stepFree: boolean;
}
export interface RoutingGraph {
  readonly arcsFrom: ReadonlyMap<FeatureId, readonly Arc[]>;
}

type Adjacency = Map<FeatureId, Arc[]>;

function addArc(adjacency: Adjacency, from: FeatureId, arc: Arc): void {
  const list = adjacency.get(from);
  if (list === undefined) adjacency.set(from, [arc]);
  else list.push(arc);
}

function addEdgeArcs(venue: Venue, adjacency: Adjacency): void {
  for (const edge of venue.edges) {
    const costS = (edge.lengthM / venue.walkingSpeedMps) * edge.costFactor;
    const base = { costS, lengthM: edge.lengthM, edgeId: edge.id, stepFree: edge.accessible };
    addArc(adjacency, edge.from, { to: edge.to, ...base });
    if (!edge.oneway) addArc(adjacency, edge.to, { to: edge.from, ...base, reversed: true });
  }
}

function addConnectorArcs(venue: Venue, adjacency: Adjacency): void {
  for (const connector of venue.connectors) {
    const base = { costS: connector.costS, lengthM: 0, connectorId: connector.id, stepFree: connector.accessible };
    for (let i = 0; i + 1 < connector.nodeIds.length; i++) {
      const lower = connector.nodeIds[i] as FeatureId;
      const upper = connector.nodeIds[i + 1] as FeatureId;
      if (connector.direction !== 'down') addArc(adjacency, lower, { to: upper, ...base });
      if (connector.direction !== 'up') addArc(adjacency, upper, { to: lower, ...base });
    }
  }
}

function compareTo(a: Arc, b: Arc): number {
  if (a.to < b.to) return -1;
  return a.to > b.to ? 1 : 0;
}

/** Builds the directed arc lists. Each list is sorted by `to`, then insertion order, so searches are deterministic. */
export function buildGraph(venue: Venue): RoutingGraph {
  const adjacency: Adjacency = new Map();
  addEdgeArcs(venue, adjacency);
  addConnectorArcs(venue, adjacency);
  for (const list of adjacency.values()) {
    list.sort(compareTo);
  }
  return { arcsFrom: adjacency };
}
