import { localize } from '@wayfind-sdk/core';
import type { ConnectorHop, ConnectorType, LevelId, Route, VenuePoint } from '@wayfind-sdk/core';
import type { MarkerHandle, VenueMapController } from '../types.js';

const MODE_NAMES: Record<ConnectorType, string> = { elevator: 'Elevator', escalator: 'Escalator', stairs: 'Stairs', ramp: 'Ramp' };

export interface FloorChangeMarkersOptions {
  /** Called when a marker is activated, with the level it leads to. */
  onActivate(levelId: LevelId): void;
  /** Metres from the ground to the floor of a level, for the stacked view. */
  altitudeOf?(levelId: LevelId): number;
  /** Replace the visible and spoken text. */
  text?(hop: ConnectorHop, direction: 'up' | 'down', levelName: string): { visible: string; spoken: string };
}

/** One floor change on a route: where it leaves its level, and the hop it takes. */
export interface FloorChangePoint {
  readonly at: VenuePoint;
  readonly hop: ConnectorHop;
}

/** Every place the routes leave a level by a connector, in travel order. */
export function floorChangePoints(routes: readonly Route[]): FloorChangePoint[] {
  const points: FloorChangePoint[] = [];
  for (const segment of routes.flatMap((route) => route.legs).flatMap((leg) => leg.segments)) {
    const last = segment.coordinates.at(-1);
    if (segment.exitVia && last) points.push({ at: { position: last, levelId: segment.levelId }, hop: segment.exitVia });
  }
  return points;
}

function defaultText(hop: ConnectorHop, direction: 'up' | 'down', levelName: string): { visible: string; spoken: string } {
  const mode = MODE_NAMES[hop.type];
  return { visible: `${direction === 'up' ? '▲' : '▼'} ${mode} to ${levelName}`, spoken: `${mode} ${direction} to ${levelName}` };
}

/** A marker at each floor change of a route that names the mode and the level it leads to, and goes there when activated. */
export class FloorChangeMarkers {
  private handles: MarkerHandle[] = [];

  constructor(
    private readonly controller: VenueMapController,
    private readonly options: FloorChangeMarkersOptions,
  ) {}

  /** Replace the markers. With `allLevels` they show on every level, as in the stacked view; otherwise on their own level only. */
  update(routes: readonly Route[], allLevels: boolean): void {
    this.clear();
    const { venue } = this.controller;
    for (const { at, hop } of floorChangePoints(routes)) {
      const from = venue.level(at.levelId);
      const to = venue.level(hop.toLevelId);
      if (!from || !to) continue;
      const name = to.shortName || localize(to.name) || to.id;
      const text = (this.options.text ?? defaultText)(hop, to.ordinal > from.ordinal ? 'up' : 'down', name);
      const element = document.createElement('div');
      element.className = 'wf-marker wf-floor-change';
      element.textContent = text.visible;
      this.handles.push(
        this.controller.addMarker({
          at,
          element,
          rank: 'high',
          allLevels,
          altitude: this.options.altitudeOf?.(at.levelId) ?? 'ground',
          label: text.spoken,
          onActivate: () => this.options.onActivate(hop.toLevelId),
        }),
      );
    }
  }

  clear(): void {
    for (const handle of this.handles) handle.remove();
    this.handles = [];
  }
}
