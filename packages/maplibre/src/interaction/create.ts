import { localize } from '@wayfind-sdk/core';
import type { FeatureId, LevelId, Space } from '@wayfind-sdk/core';
import { Announcer } from '../a11y/Announcer.js';
import { DEFAULT_MESSAGES, describeLevel, describeSelection, describeStep, fill, isListable, spaceName } from '../a11y/describe.js';
import type { A11yMessages } from '../a11y/describe.js';
import { attachKeyboard } from '../a11y/keyboard.js';
import { MotionPolicy } from '../motion/policy.js';
import { CARTOGRAPHY_SOURCE_IDS } from '../style/cartography.js';
import { lightTheme } from '../theme/light.js';
import type { Interaction, InteractionFactory, InteractionHost } from '../types.js';
import { UnitStates } from './states.js';

/** How long the map takes to pan a focused unit into view, before the motion policy shortens it. */
const FOCUS_PAN_MS = 300;

interface GeoJsonSourceLike { setData?(data: unknown): unknown }

function motionMode(reducedMotion: boolean | undefined): 'auto' | 'reduced' | 'full' {
  if (reducedMotion === undefined) return 'auto';
  return reducedMotion ? 'reduced' : 'full';
}

/** Selection, focus, disabled units, the live region and the extra keys of one map. Built by `createInteraction`. */
class MapInteraction implements Interaction {
  private readonly messages: A11yMessages;
  private readonly policy: MotionPolicy;
  private readonly states: UnitStates;
  private readonly announcer: Announcer | null;
  private readonly detachKeyboard: () => void;
  private readonly locales: readonly string[];

  constructor(private readonly host: InteractionHost) {
    const { options, map, venue } = host;
    this.messages = { ...DEFAULT_MESSAGES, ...options.messages };
    this.locales = options.labelLocales ?? [];
    this.policy = new MotionPolicy(motionMode(options.reducedMotion));
    this.states = new UnitStates(venue, {
      setState: (id, state) => host.setState(id, state),
      setRing: (data) => (map.getSource(CARTOGRAPHY_SOURCE_IDS.focus) as GeoJsonSourceLike | undefined)?.setData?.(data),
      policy: this.policy,
      tokens: () => host.theme() ?? lightTheme,
      ring: host.theme() !== null,
    });
    const canvas = map.getCanvas();
    const container = canvas.parentElement ?? null;
    this.announcer = container ? new Announcer(container) : null;
    const name = options.ariaLabel ?? fill(this.messages.mapLabel, { venue: localize(venue.meta.name, this.locales) ?? '' });
    canvas.setAttribute?.('aria-label', name);
    // The map's root element holds the canvas, the markers and any controls mounted in it, so the keys work from all of them.
    const root = container?.parentElement ?? container;
    this.detachKeyboard = root && options.interactive !== false ? this.listenForKeys(root) : () => undefined;
  }

  get selected(): FeatureId | null {
    return this.states.selected;
  }

  get focused(): FeatureId | null {
    return this.states.focused;
  }

  isDisabled(id: FeatureId): boolean {
    return this.states.isDisabled(id);
  }

  select(unitId: FeatureId | null): void {
    if (unitId !== null) this.space(unitId);
    if (unitId === this.states.selected || (unitId !== null && this.states.isDisabled(unitId))) return;
    this.states.select(unitId);
    this.selectionChanged();
  }

  focus(unitId: FeatureId | null): void {
    const space = unitId === null ? undefined : this.space(unitId);
    this.states.focus(unitId);
    if (space && !this.host.map.getBounds().contains([space.center[0], space.center[1]])) {
      this.host.map.easeTo({ center: [space.center[0], space.center[1]], duration: this.policy.duration(FOCUS_PAN_MS) });
    }
  }

  setDisabled(unitIds: readonly FeatureId[]): void {
    for (const id of unitIds) this.space(id);
    if (this.states.setDisabled(unitIds)) this.selectionChanged();
  }

  unitsInView(): Array<{ id: FeatureId; name: string }> {
    const { map, venue } = this.host;
    const bounds = map.getBounds();
    const listed: Array<{ id: FeatureId; name: string }> = [];
    for (const space of venue.spacesOnLevel(this.host.getLevel())) {
      const name = spaceName(venue, space, this.locales);
      if (name !== undefined && isListable(venue, space, this.locales) && bounds.contains([space.center[0], space.center[1]])) listed.push({ id: space.id, name });
    }
    return listed.toSorted((a, b) => a.name.localeCompare(b.name));
  }

  announce(text: string): void {
    this.announcer?.announce(text);
  }

  announceStep(index: number, count: number, text: string): void {
    this.announce(describeStep(this.messages, index, count, text));
  }

  levelChanged(levelId: LevelId): void {
    this.announce(describeLevel(this.messages, this.host.venue, levelId, this.locales));
  }

  themeChanged(): void {
    this.states.refreshRing();
  }

  destroy(): void {
    this.detachKeyboard();
    this.states.destroy();
    this.announcer?.destroy();
    this.policy.dispose();
  }

  private space(id: FeatureId): Space {
    const space = this.host.venue.space(id);
    if (!space) throw new Error(`Unknown space: ${id}`);
    return space;
  }

  private selectionChanged(): void {
    const unitId = this.states.selected;
    const space = unitId === null ? undefined : this.host.venue.space(unitId);
    this.announce(describeSelection(this.messages, space && spaceName(this.host.venue, space, this.locales)));
    this.host.emit('select', { unitId });
  }

  private listenForKeys(container: HTMLElement): () => void {
    return attachKeyboard(container, {
      stepLevel: (delta) => this.stepLevel(delta),
      clearSelection: () => this.select(null),
      activateFocused: () => {
        const { focused } = this.states;
        if (focused !== null) this.select(focused);
        return focused !== null;
      },
    });
  }

  private stepLevel(delta: 1 | -1): void {
    const { venue } = this.host;
    const index = venue.levels.findIndex((level) => level.id === this.host.getLevel());
    const next = venue.levels[index + delta];
    if (next) this.host.setLevel(next.id);
  }
}

/** The interaction module `AttachVenueOptions.interaction` takes. */
export const createInteraction: InteractionFactory = (host) => new MapInteraction(host);
