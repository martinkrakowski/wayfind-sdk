/**
 * Level of detail: three zoom bands, applied to every layer the package adds (quality bar B5).
 *
 * | Band       | Zoom             | Content                                                                      |
 * |------------|------------------|------------------------------------------------------------------------------|
 * | `overview` | below 17         | floor footprint, flat fills, block footprints, pinned (anchor) labels         |
 * | `blocks`   | 17 to below 18.5 | blocks without rims, contact shadows, unit labels that fit, amenity icons     |
 * | `detail`   | 18.5 and above   | everything: rim caps too (route chevrons follow their own threshold)         |
 *
 * These numbers live here and nowhere else; the built-in themes read them as their `lod` tokens.
 */
export const LOD_TOKENS = { rimMinZoom: 18.5, contactMinZoom: 17, blockMinZoom: 17 };

/** Route direction chevrons start here; they are small enough to read from this zoom on. */
export const ROUTE_CHEVRON_MIN_ZOOM = 18;

export type LodBand = 'overview' | 'blocks' | 'detail';
