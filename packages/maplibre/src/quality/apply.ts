import { CARTOGRAPHY_LAYER_IDS } from '../style/cartography.js';
import type { MapLike } from '../types.js';
import type { WayfindTheme } from '../theme/types.js';
import type { TierSettings } from './tiers.js';

const MAX_ZOOM = 24;

/**
 * Tiers only ever take effects away. A layer is hidden, never shown again, so this cannot undo the floor controller,
 * which hides the single-level layers when it adopts per-level ones.
 */
function hideUnless(map: MapLike, layerId: string, wanted: boolean): void {
  if (!wanted && map.getLayer(layerId)) map.setLayoutProperty(layerId, 'visibility', 'none');
}

/** The route layers a tier switches. The route controller adds them after the venue, so this runs again when layers appear. */
export function applyRouteEffects(map: MapLike, settings: TierSettings): void {
  hideUnless(map, 'wf-route-glow', settings.routeGlow);
  hideUnless(map, 'wf-route-sheen', settings.routeSheen);
}

/**
 * Turn the effects of a tier on or off. Idempotent. Without rim caps the rimless roofs stand in at every zoom of
 * the detail band, so blocks never lose their top.
 */
export function applyTierEffects(map: MapLike, settings: TierSettings, lod: WayfindTheme['lod']): void {
  const ids = CARTOGRAPHY_LAYER_IDS;
  hideUnless(map, ids.roof, settings.rimCaps);
  hideUnless(map, ids.drop, settings.dropShadow);
  if (!settings.rimCaps && map.getLayer(ids.roofLod)) map.setLayerZoomRange?.(ids.roofLod, lod.blockMinZoom, MAX_ZOOM);
  applyRouteEffects(map, settings);
}
