import type { MapLike, MarkerConstructorOptions, MarkerLike } from '../types.js';

type Listener = (event: any) => void;
type RenderedFeature = { properties?: Record<string, unknown> | null };

/** A recording stand-in for a maplibre-gl Map, for tests. */
export class FakeMap implements MapLike {
  readonly calls: Array<{ method: string; args: unknown[] }> = [];
  readonly sources = new Map<string, unknown>();
  readonly layers = new Map<string, any>();
  readonly featureState = new Map<string, Record<string, unknown>>();
  readonly listeners = new Map<string, Set<Listener>>();
  readonly canvas: { style: { cursor: string }; parentElement?: HTMLElement | null; setAttribute?(name: string, value: string): void } = { style: { cursor: '' } };
  /** Points the fake viewport contains. Default: all of them. */
  inView: (lngLat: [number, number]) => boolean = () => true;
  bearing = 0;
  zoom = 0;
  private rendered: RenderedFeature[] = [];

  private record(method: string, args: unknown[]): void {
    this.calls.push({ method, args });
  }

  addSource(id: string, source: unknown): unknown {
    this.record('addSource', [id, source]);
    this.sources.set(id, source);
    return this;
  }
  getSource(id: string): unknown {
    return this.sources.get(id);
  }
  removeSource(id: string): unknown {
    this.record('removeSource', [id]);
    this.sources.delete(id);
    return this;
  }
  addLayer(layer: unknown, beforeId?: string): unknown {
    this.record('addLayer', [layer, beforeId]);
    this.layers.set((layer as { id: string }).id, layer);
    return this;
  }
  getLayer(id: string): unknown {
    return this.layers.get(id);
  }
  removeLayer(id: string): unknown {
    this.record('removeLayer', [id]);
    this.layers.delete(id);
    return this;
  }
  setFilter(layerId: string, filter?: unknown): unknown {
    this.record('setFilter', [layerId, filter]);
    const layer = this.layers.get(layerId);
    if (layer) layer.filter = filter;
    return this;
  }
  setFeatureState(target: { source: string; id: string | number }, state: Record<string, unknown>): unknown {
    this.record('setFeatureState', [target, state]);
    const key = `${target.source}/${target.id}`;
    this.featureState.set(key, { ...this.featureState.get(key), ...state });
    return this;
  }
  removeFeatureState(target: { source: string; id?: string | number }, key?: string): unknown {
    this.record('removeFeatureState', [target, key]);
    const stateKey = `${target.source}/${target.id}`;
    if (key === undefined) {
      this.featureState.delete(stateKey);
    } else {
      const { [key]: _removed, ...rest } = this.featureState.get(stateKey) ?? {};
      this.featureState.set(stateKey, rest);
    }
    return this;
  }
  queryRenderedFeatures(point: unknown, options?: { layers?: string[] }): RenderedFeature[] {
    this.record('queryRenderedFeatures', [point, options]);
    return this.rendered;
  }
  setPaintProperty(layerId: string, name: string, value: unknown): unknown {
    this.record('setPaintProperty', [layerId, name, value]);
    const layer = this.layers.get(layerId);
    if (layer) layer.paint = { ...layer.paint, [name]: value };
    return this;
  }
  setLight(light: Record<string, unknown>): unknown {
    this.record('setLight', [light]);
    return this;
  }
  setLayoutProperty(layerId: string, name: string, value: unknown): unknown {
    this.record('setLayoutProperty', [layerId, name, value]);
    const layer = this.layers.get(layerId);
    if (layer) layer.layout = { ...layer.layout, [name]: value };
    return this;
  }
  readonly images = new Map<string, unknown>();
  addImage(id: string, image: unknown): unknown {
    this.record('addImage', [id, image]);
    this.images.set(id, image);
    return this;
  }
  updateImage(id: string, image: unknown): unknown {
    this.record('updateImage', [id, image]);
    this.images.set(id, image);
    return this;
  }
  hasImage(id: string): boolean {
    return this.images.has(id);
  }
  removeImage(id: string): unknown {
    this.record('removeImage', [id]);
    this.images.delete(id);
    return this;
  }
  /** Screen position of a point; tests set `projector` to place markers. Default: x = lng, y = lat. */
  projector: (lngLat: [number, number]) => { x: number; y: number } = ([x, y]) => ({ x, y });
  project(lngLat: [number, number]): { x: number; y: number } {
    return this.projector(lngLat);
  }
  pitch = 0;
  getPitch(): number {
    return this.pitch;
  }
  on(type: string, listener: Listener): unknown {
    this.record('on', [type]);
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
    return this;
  }
  off(type: string, listener: Listener): unknown {
    this.record('off', [type]);
    this.listeners.get(type)?.delete(listener);
    return this;
  }
  fitBounds(bounds: [[number, number], [number, number]], options?: Record<string, unknown>): unknown {
    this.record('fitBounds', [bounds, options]);
    return this;
  }
  easeTo(options: Record<string, unknown>): unknown {
    this.record('easeTo', [options]);
    return this;
  }
  getZoom(): number {
    return this.zoom;
  }
  getMaxPitch(): number {
    return 85;
  }
  getBounds(): { contains(lngLat: [number, number]): boolean } {
    return { contains: (lngLat) => this.inView(lngLat) };
  }
  getBearing(): number {
    return this.bearing;
  }
  getCanvas(): { style: { cursor: string }; parentElement?: HTMLElement | null; setAttribute?(name: string, value: string): void } {
    return this.canvas;
  }

  setPixelRatio(ratio: number): unknown {
    this.record('setPixelRatio', [ratio]);
    return this;
  }
  setLayerZoomRange(layerId: string, minzoom: number, maxzoom: number): unknown {
    this.record('setLayerZoomRange', [layerId, minzoom, maxzoom]);
    const layer = this.layers.get(layerId);
    if (layer) Object.assign(layer, { minzoom, maxzoom });
    return this;
  }
  triggerRepaint(): unknown {
    this.record('triggerRepaint', []);
    return this;
  }

  /** Call every listener registered for `type`. */
  fire(type: string, event: unknown = {}): void {
    for (const listener of Array.from(this.listeners.get(type) ?? [])) listener(event);
  }
  /** What `queryRenderedFeatures` returns from now on. */
  setRendered(features: Array<{ properties: Record<string, unknown> }>): void {
    this.rendered = features;
  }
  /** Number of listeners currently registered, over all event types. */
  listenerCount(): number {
    let n = 0;
    for (const set of this.listeners.values()) n += set.size;
    return n;
  }
}

/** A marker that records what was done to it. Reset between tests with `FakeMarker.reset()`. */
export class FakeMarker implements MarkerLike {
  static instances: FakeMarker[] = [];
  static reset(): void {
    FakeMarker.instances = [];
  }
  added = false;
  lngLat?: [number, number];
  private readonly element: HTMLElement;
  readonly options: MarkerConstructorOptions;
  constructor(options: MarkerConstructorOptions) {
    this.options = options;
    this.element = options.element;
    FakeMarker.instances.push(this);
  }
  setLngLat(lngLat: [number, number]): this {
    this.lngLat = lngLat;
    return this;
  }
  addTo(_map: unknown): this {
    this.added = true;
    return this;
  }
  remove(): this {
    this.added = false;
    return this;
  }
  getElement(): HTMLElement {
    return this.element;
  }
}
