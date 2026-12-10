import { LOD_TOKENS } from './lod.js';
import type { LodBand } from './lod.js';

export const LOD_BANDS: readonly LodBand[] = ['overview', 'blocks', 'detail'];

const MAX_ZOOM = 24;
const BAND_START: Record<LodBand, number> = { overview: 0, blocks: LOD_TOKENS.blockMinZoom, detail: LOD_TOKENS.rimMinZoom };

/** Which bands each cartography and label layer is drawn in. A layer is drawn from its first band to its last. */
export const LAYER_BANDS: Readonly<Record<string, readonly LodBand[]>> = {
  'wf-background': LOD_BANDS,
  'wf-floor': LOD_BANDS,
  'wf-floor-edge': LOD_BANDS,
  'wf-unit-flat': LOD_BANDS,
  'wf-unit-contact': ['blocks', 'detail'],
  'wf-unit-drop': ['blocks', 'detail'],
  'wf-unit-footprint': ['overview'],
  'wf-unit-wall': ['blocks', 'detail'],
  'wf-unit-roof-lod': ['blocks'],
  'wf-unit-roof': ['detail'],
  'wf-unit-focus': LOD_BANDS,
  'wf-label-unit': ['blocks', 'detail'],
  'wf-label-amenity': ['blocks', 'detail'],
  'wf-label-entrance': ['blocks', 'detail'],
  'wf-label-pinned': LOD_BANDS,
};

/** The zoom range a layer's bands imply, as a style layer's `minzoom` and `maxzoom` (0 and 24 mean no limit). */
export function zoomRangeOf(bands: readonly LodBand[]): { minzoom: number; maxzoom: number } {
  const first = bands[0];
  const last = bands.at(-1);
  if (!first || !last) throw new Error('A layer needs at least one band');
  const next = LOD_BANDS[LOD_BANDS.indexOf(last) + 1];
  return { minzoom: BAND_START[first], maxzoom: next ? BAND_START[next] : MAX_ZOOM };
}
