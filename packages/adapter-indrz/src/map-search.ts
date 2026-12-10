import { localize } from '@wayfind-sdk/core';
import type { SearchOptions, SearchResult, Venue, VenueEntity } from '@wayfind-sdk/core';
import { recordsOf } from './http.js';
import type { Rec } from './http.js';
import { firstText, idText } from './map-venue.js';

/**
 * The venue id a search hit points at. The hit shape is an assumption to verify against a live
 * instance: `poi_id` or `space_id`, else `id` with a `type`, `kind` or `src_icon` of "poi" or "space"
 * (the live server sends `src_icon`).
 */
function hitId(hit: Rec): string | undefined {
  const poi = idText(hit.poi_id);
  if (poi !== undefined) return `poi:${poi}`;
  const space = idText(hit.space_id);
  if (space !== undefined) return `space:${space}`;
  const id = idText(hit.id);
  const type = firstText(hit, ['type', 'kind', 'src_icon'])?.toLowerCase();
  return id !== undefined && (type === 'poi' || type === 'space') ? `${type}:${id}` : undefined;
}

type Found = Extract<VenueEntity, { kind: 'space' | 'poi' }>;

function foundIn(venue: Venue, id: string): Found | undefined {
  const entity = venue.get(id);
  return entity?.kind === 'space' || entity?.kind === 'poi' ? entity : undefined;
}

function toResult(venue: Venue, entity: Found, hit: Rec, rank: number, count: number, options: SearchOptions): SearchResult {
  const label = localize(entity.name, options.locales) ?? firstText(hit, ['name', 'long_name', 'short_name']) ?? entity.id;
  const base = { id: entity.id, kind: entity.kind, label, score: 1 - rank / count };
  const point = venue.pointOf(entity.id);
  return point === undefined ? base : { ...base, point };
}

/**
 * Maps a search response to results for entities of the loaded venue. Hits the venue does not
 * hold are dropped. Score is 1 minus the hit's rank over the hit count, so the first hit scores 1.
 */
export function mapSearch(response: unknown, venue: Venue, options: SearchOptions = {}): SearchResult[] {
  const hits = recordsOf(response);
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  hits.forEach((hit, rank) => {
    const id = hitId(hit);
    const entity = id === undefined ? undefined : foundIn(venue, id);
    if (entity === undefined || seen.has(entity.id)) return;
    if (options.levelId !== undefined && entity.levelId !== options.levelId) return;
    seen.add(entity.id);
    out.push(toResult(venue, entity, hit, rank, hits.length, options));
  });
  return options.limit === undefined ? out : out.slice(0, Math.max(0, Math.floor(options.limit)));
}
