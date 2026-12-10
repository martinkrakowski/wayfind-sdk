/**
 * The one place that decides layer order. Every brief adds its layers here and nowhere else.
 * Reserved slots are named gaps that later work fills; a slot has no layer yet.
 */
export const LAYER_ORDER = [
  'wf-background',
  'wf-floor',
  'wf-floor-edge',
  'wf-unit-flat',
  'wf-unit-contact',
  'wf-unit-drop',
  'wf-unit-footprint',
  'slot:route-under',
  'wf-unit-wall',
  'wf-unit-roof-lod',
  'wf-unit-roof',
  'wf-unit-focus',
  'slot:route-over',
  'slot:connectors',
  'wf-label-unit',
  'wf-label-amenity',
  'wf-label-entrance',
  'wf-label-pinned',
  'wf-label-blockers',
] as const;

export type LayerOrderEntry = (typeof LAYER_ORDER)[number];

/** Layer ids bottom to top, slots included. */
export function layerOrder(): readonly LayerOrderEntry[] {
  return LAYER_ORDER;
}

/** The ids of real layers bottom to top. */
export function layerIds(): string[] {
  return LAYER_ORDER.filter((entry) => !entry.startsWith('slot:'));
}

/** The id of the next real layer above `slot`, to pass as `beforeId` when a later brief adds a layer into it. */
export function layerAboveSlot(slot: `slot:${string}`): string | undefined {
  const index = LAYER_ORDER.indexOf(slot as LayerOrderEntry);
  return LAYER_ORDER.slice(index + 1).find((entry) => !entry.startsWith('slot:'));
}

/** Sort layer objects by `layerOrder()`. Throws on an id that has no place in the order. */
export function sortLayers<T extends { id: string }>(layers: readonly T[]): T[] {
  const ranked = layers.map((layer) => {
    const rank = (LAYER_ORDER as readonly string[]).indexOf(layer.id);
    if (rank < 0) throw new Error(`Layer "${layer.id}" is not in layerOrder()`);
    return { layer, rank };
  });
  const sorted = [...ranked];
  sorted.sort((a, b) => a.rank - b.rank);
  return sorted.map((entry) => entry.layer);
}
