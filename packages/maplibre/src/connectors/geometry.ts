import type { Feature, Point, Polygon } from 'geojson';
import type { Connector, ConnectorType, GraphNode, LevelId, LngLat, Venue } from '@wayfind-sdk/core';
import { metresBetween, offsetBy, square, strip } from '../floors/local.js';
import type { Ring } from '../floors/local.js';
import type { WayfindTheme } from '../theme/types.js';

export interface ConnectorProps {
  id: string;
  kind: ConnectorType;
  levelId: LevelId;
  base: number;
  top: number;
}
export interface ConnectorIconProps {
  id: string;
  levelId: LevelId;
  /** An icon name from the amenity family. */
  icon: string;
  /** Metres from the ground to the top of the form the icon sits on. */
  top: number;
}
export interface ConnectorGeometry {
  readonly forms: ReadonlyArray<Feature<Polygon, ConnectorProps>>;
  readonly icons: ReadonlyArray<Feature<Point, ConnectorIconProps>>;
}
export interface ConnectorContext {
  readonly venue: Venue;
  readonly theme: Pick<WayfindTheme, 'elevation'>;
  /** Metres from the ground to the floor of a level. All 0 in single-floor mode. */
  readonly offsetOf: (levelId: LevelId) => number;
  /** In stacked mode forms reach up to the next level's floor instead of a fixed height. */
  readonly stacked: boolean;
}

/** Treads in one run of stairs, escalator or ramp. */
export const TREAD_COUNT = 8;
const DEFAULT_RUN_M = 6;
const MIN_RUN_M = 3;
const MAX_RUN_M = 8;
/** Nodes closer than this stand on top of each other: the run points east. */
const SAME_SPOT_M = 1;
const ICON_KINDS: ReadonlySet<ConnectorType> = new Set(['elevator', 'escalator', 'stairs']);

export interface Stop {
  readonly node: GraphNode;
  readonly ordinal: number;
}

export function stopsOf(venue: Venue, connector: Connector): Stop[] {
  const stops: Stop[] = [];
  for (const id of connector.nodeIds) {
    const node = venue.get(id);
    const level = node?.kind === 'node' ? venue.level(node.levelId) : undefined;
    if (node?.kind === 'node' && level) stops.push({ node, ordinal: level.ordinal });
  }
  return stops.toSorted((a, b) => a.ordinal - b.ordinal);
}

function formOf(ring: Ring, props: ConnectorProps): Feature<Polygon, ConnectorProps> {
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: props };
}

/** Direction (unit) and length in metres of a run from `from` towards `to`. */
export function runBetween(from: LngLat, to: LngLat | undefined): { dir: readonly [number, number]; lengthM: number } {
  const [dx, dy] = to ? metresBetween(from, to) : [0, 0];
  const distance = Math.hypot(dx, dy);
  if (distance < SAME_SPOT_M) return { dir: [1, 0], lengthM: DEFAULT_RUN_M };
  return { dir: [dx / distance, dy / distance], lengthM: Math.min(MAX_RUN_M, Math.max(MIN_RUN_M, distance)) };
}

/** The base and top of tread `index` of a run that rises `rise` metres from `floor`. */
export function treadHeights(kind: ConnectorType, index: number, rise: number, floor: number, thickness: number): { base: number; top: number } {
  const top = floor + ((index + 1) * rise) / TREAD_COUNT;
  // An escalator tread is a thin slab that floats; stairs and ramps are solid steps.
  return { base: kind === 'escalator' ? top - thickness : floor, top };
}

function treads(connector: Connector, stop: Stop, other: Stop | undefined, rise: number, context: ConnectorContext): Array<Feature<Polygon, ConnectorProps>> {
  const { node } = stop;
  const { elevation } = context.theme;
  const { dir, lengthM } = runBetween(node.position, other?.node.position);
  const floor = context.offsetOf(node.levelId);
  const depth = lengthM / TREAD_COUNT;
  const out: Array<Feature<Polygon, ConnectorProps>> = [];
  for (let i = 0; i < TREAD_COUNT; i++) {
    const from = offsetBy(node.position, dir[0] * depth * i, dir[1] * depth * i);
    const to = offsetBy(node.position, dir[0] * depth * (i + 1), dir[1] * depth * (i + 1));
    const { base, top } = treadHeights(connector.type, i, rise, floor, elevation.slabM);
    out.push(formOf(strip(from, to, elevation.connectorWidthM), { id: connector.id, kind: connector.type, levelId: node.levelId, base, top }));
  }
  return out;
}

function riseOf(stop: Stop, upper: Stop | undefined, context: ConnectorContext): number {
  if (context.stacked && upper) return context.offsetOf(upper.node.levelId) - context.offsetOf(stop.node.levelId);
  return context.theme.elevation.connectorHeight;
}

function formsAt(connector: Connector, stops: readonly Stop[], index: number, context: ConnectorContext): Array<Feature<Polygon, ConnectorProps>> {
  const stop = stops[index] as Stop;
  const upper = stops[index + 1];
  const { node } = stop;
  const { elevation } = context.theme;
  const floor = context.offsetOf(node.levelId);
  const rise = riseOf(stop, upper, context);
  if (connector.type === 'elevator') {
    const props = { id: connector.id, kind: connector.type, levelId: node.levelId, base: floor, top: floor + rise };
    return [formOf(square(node.position, elevation.connectorWidthM), props)];
  }
  if (context.stacked && !upper) {
    // The top of a stacked run: a landing pad, since the treads of the level below reach it.
    const props = { id: connector.id, kind: connector.type, levelId: node.levelId, base: floor, top: floor + elevation.slabM };
    return [formOf(square(node.position, elevation.connectorWidthM), props)];
  }
  return treads(connector, stop, upper ?? stops[index - 1], rise, context);
}

/** The 3D forms of every connector and a point for each icon. An elevator is a shaft; stairs are solid steps; an escalator is floating slabs. */
export function connectorGeometry(context: ConnectorContext): ConnectorGeometry {
  const forms: Array<Feature<Polygon, ConnectorProps>> = [];
  const icons: Array<Feature<Point, ConnectorIconProps>> = [];
  for (const connector of context.venue.connectors) {
    const stops = stopsOf(context.venue, connector);
    stops.forEach((stop, index) => {
      const made = formsAt(connector, stops, index, context);
      forms.push(...made);
      const top = Math.max(...made.map((form) => form.properties.top));
      if (ICON_KINDS.has(connector.type)) {
        icons.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [...stop.node.position] }, properties: { id: connector.id, levelId: stop.node.levelId, icon: connector.type, top } });
      }
    });
  }
  return { forms, icons };
}
