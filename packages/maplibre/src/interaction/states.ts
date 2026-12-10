import type { FeatureCollection, Polygon } from 'geojson';
import type { FeatureId, Space, Venue } from '@wayfind-sdk/core';
import { heightOf } from '../geometry/derive.js';
import { insetPolygon } from '@wayfind-sdk/core/render-geometry';
import { animate } from '../motion/animate.js';
import { cubicBezier } from '../motion/easing.js';
import type { MotionPolicy } from '../motion/policy.js';
import { defaultMotionTokens } from '../motion/tokens.js';
import type { WayfindTheme } from '../theme/types.js';

type Tokens = Pick<WayfindTheme, 'elevation' | 'interaction'>;

export interface StatesHost {
  /** Write feature state for a space on every source that carries it. */
  setState(id: FeatureId, state: Record<string, unknown>): void;
  /** Replace the focus ring's data. Called only when `ring` is true. */
  setRing(data: FeatureCollection): void;
  readonly policy: MotionPolicy;
  /** The active theme's tokens. Read on every change, so a theme switch applies at once. */
  tokens(): Tokens;
  /** 3D mode: selected units lift and the focus ring is drawn. */
  readonly ring: boolean;
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };
const EASE = cubicBezier(...defaultMotionTokens.easing.standard);

function ringsOf(space: Space, widthM: number): Polygon[] {
  const polygons = space.geometry.type === 'Polygon' ? [space.geometry] : space.geometry.coordinates.map((coordinates): Polygon => ({ type: 'Polygon', coordinates }));
  return polygons.map((polygon) => {
    const hole = insetPolygon(polygon, widthM);
    const outer = polygon.coordinates[0] ?? [];
    return { type: 'Polygon', coordinates: hole ? [outer, hole.coordinates[0] ?? []] : [outer] };
  });
}

/** The thin ring drawn around a focused unit: its footprint minus the footprint inset by the ring width. */
export function focusRingData(space: Space, tokens: Tokens, raiseM = 0): FeatureCollection {
  const height = heightOf(space, tokens.elevation) + raiseM;
  return {
    type: 'FeatureCollection',
    features: ringsOf(space, tokens.interaction.focusRingWidthM).map((geometry) => ({
      type: 'Feature',
      geometry,
      properties: { id: `${space.id}#focus`, levelId: space.levelId, height },
    })),
  };
}

/**
 * Selection, keyboard focus and disabled state of units, written as feature state. A selected unit lifts by a
 * few tenths of a metre; the lift runs on the SDK's frame loop, so reduced motion makes it instant.
 */
export class UnitStates {
  selected: FeatureId | null = null;
  focused: FeatureId | null = null;
  private readonly disabled = new Set<FeatureId>();
  private readonly lifts = new Map<FeatureId, { value: number; cancel: () => void }>();

  constructor(
    private readonly venue: Venue,
    private readonly host: StatesHost,
  ) {}

  isDisabled(id: FeatureId): boolean {
    return this.disabled.has(id);
  }

  select(id: FeatureId | null): void {
    if (id === this.selected) return;
    const previous = this.selected;
    this.selected = id;
    if (previous !== null) this.apply(previous, false);
    if (id !== null) this.apply(id, true);
    this.refreshRing();
  }

  focus(id: FeatureId | null): void {
    this.focused = id;
    this.refreshRing();
  }

  /** Replace the disabled set. Returns true when the selected unit became disabled and was deselected. */
  setDisabled(ids: readonly FeatureId[]): boolean {
    const next = new Set(ids);
    for (const id of this.disabled) if (!next.has(id)) this.host.setState(id, { disabled: false });
    for (const id of next) if (!this.disabled.has(id)) this.host.setState(id, { disabled: true });
    this.disabled.clear();
    for (const id of next) this.disabled.add(id);
    const dropped = this.selected !== null && next.has(this.selected);
    if (dropped) this.select(null);
    return dropped;
  }

  /** Redraw the ring, for example after a theme change. */
  refreshRing(): void {
    if (!this.host.ring) return;
    const space = this.focused === null ? undefined : this.venue.space(this.focused);
    if (!space) {
      this.host.setRing(EMPTY);
      return;
    }
    const tokens = this.host.tokens();
    this.host.setRing(focusRingData(space, tokens, this.selected === space.id ? tokens.interaction.liftM : 0));
  }

  destroy(): void {
    for (const { cancel } of this.lifts.values()) cancel();
    this.lifts.clear();
    this.disabled.clear();
    this.selected = null;
    this.focused = null;
  }

  private apply(id: FeatureId, selected: boolean): void {
    this.host.setState(id, { selected });
    if (this.host.ring) this.liftTo(id, selected ? this.host.tokens().interaction.liftM : 0);
  }

  private liftTo(id: FeatureId, target: number): void {
    const entry = this.lifts.get(id) ?? { value: 0, cancel: () => undefined };
    entry.cancel();
    const from = entry.value;
    const animation = animate({
      durationMs: this.host.tokens().interaction.liftMs,
      easing: EASE,
      policy: this.host.policy,
      onFrame: (_progress, eased) => {
        entry.value = from + (target - from) * eased;
        this.host.setState(id, { lift: entry.value });
      },
    });
    entry.cancel = animation.cancel;
    this.lifts.set(id, entry);
  }
}
