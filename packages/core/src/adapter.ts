import { localize } from './localize.js';
import { createLocalRouter } from './router.js';
import { AdapterError } from './types.js';
import type {
  FeatureId,
  LocalRouter,
  RouteRequest,
  RouteResult,
  SearchOptions,
  SearchResult,
  Venue,
  VenueCollection,
  VenuePoint,
  WayfindAdapter,
} from './types.js';
import { VenueValidationError, parseVenue } from './venue.js';

/** The part of a fetch Response the adapter reads. */
export interface FetchResponseLike { readonly ok: boolean; readonly status: number; json(): Promise<unknown> }
/** A `fetch`-compatible function. Structural, so core needs no DOM lib. */
export type FetchLike = (url: string) => Promise<FetchResponseLike>;
/** Anything with an `href`, such as a WHATWG `URL`. */
export interface UrlLike { readonly href: string }
export type GeoJsonSource = VenueCollection | Venue | string | UrlLike | (() => Promise<unknown>);
export interface GeoJsonAdapterOptions { fetch?: FetchLike }

const DEFAULT_LIMIT = 20;

function abortedError(): AdapterError {
  return new AdapterError('aborted', 'The operation was aborted');
}

function isVenue(value: unknown): value is Venue {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { source?: unknown; get?: unknown };
  return typeof candidate.get === 'function' && typeof candidate.source === 'object';
}

async function fetchJson(url: string, doFetch: FetchLike): Promise<unknown> {
  let response: FetchResponseLike;
  try {
    response = await doFetch(url);
  } catch (error) {
    throw new AdapterError('network', `Could not fetch the venue: ${error instanceof Error ? error.message : 'unknown error'}`);
  }
  if (!response.ok) {
    throw new AdapterError('http', `The venue request failed with status ${response.status}`, response.status);
  }
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new AdapterError('bad-response', 'The venue response is not valid JSON');
  }
}

async function runLoader(loader: () => Promise<unknown>): Promise<unknown> {
  try {
    return await loader();
  } catch (error) {
    if (error instanceof AdapterError || error instanceof VenueValidationError) throw error;
    throw new AdapterError('network', `The venue loader failed: ${error instanceof Error ? error.message : 'unknown error'}`);
  }
}

function isRemote(source: GeoJsonSource): source is string | UrlLike {
  return typeof source === 'string' || (typeof source === 'object' && 'href' in source && typeof source.href === 'string');
}

function defaultFetch(): FetchLike {
  const chosen = (globalThis as { fetch?: (url: string) => Promise<FetchResponseLike> }).fetch;
  if (typeof chosen !== 'function') throw new AdapterError('network', 'No fetch available; pass options.fetch');
  return (url) => chosen(url);
}

async function readSource(source: GeoJsonSource, doFetch: FetchLike): Promise<Venue> {
  if (isVenue(source)) return source;
  if (typeof source === 'function') return parseVenue(await runLoader(source));
  if (isRemote(source)) {
    return parseVenue(await fetchJson(typeof source === 'string' ? source : source.href, doFetch));
  }
  return parseVenue(source);
}

/** Rejects when the signal fires before `work` settles. The work itself keeps running and stays shared. */
function withSignal<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (signal === undefined) return work;
  if (signal.aborted) return Promise.reject(abortedError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(abortedError());
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

/**
 * Normalises text for matching: NFD, combining marks and apostrophes removed, lower case, trimmed.
 */
function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replaceAll(/[̀-ͯ'’]/g, '')
    .toLowerCase()
    .trim();
}

function scoreLabel(label: string, query: string): number {
  if (label.startsWith(query)) return 3;
  if (label.split(/\s+/).some((word) => word.startsWith(query))) return 2;
  return label.includes(query) ? 1 : 0;
}

function scoreCategories(categories: readonly string[], query: string): number {
  return categories.some((category) => normalise(category).includes(query)) ? 0.5 : 0;
}

interface Candidate {
  readonly id: FeatureId;
  readonly kind: SearchResult['kind'];
  readonly label: string;
  readonly categories: readonly string[];
  readonly levelId?: string;
}

function candidatesOf(venue: Venue, locales: readonly string[]): Candidate[] {
  const out: Candidate[] = [];
  for (const occupant of venue.occupants) {
    const label = localize(occupant.name, locales);
    if (label === undefined) continue;
    const levelId = venue.pointOf(occupant.id)?.levelId;
    out.push({ id: occupant.id, kind: 'occupant', label, categories: occupant.categories, levelId });
  }
  for (const space of venue.spaces) {
    const label = localize(space.name, locales);
    if (label === undefined) continue;
    out.push({ id: space.id, kind: 'space', label, categories: [space.category], levelId: space.levelId });
  }
  for (const poi of venue.pois) {
    const label = localize(poi.name, locales);
    if (label === undefined) continue;
    out.push({ id: poi.id, kind: 'poi', label, categories: poi.categories, levelId: poi.levelId });
  }
  for (const opening of venue.openings) {
    const label = localize(opening.name, locales);
    if (!opening.entrance || label === undefined) continue;
    out.push({ id: opening.id, kind: 'opening', label, categories: ['entrance'], levelId: opening.levelId });
  }
  return out;
}

function pointFor(venue: Venue, id: FeatureId): VenuePoint | undefined {
  return venue.pointOf(id);
}

/** Substring search over occupants, named spaces, POIs and entrance openings. No fuzzy matching. */
export function searchVenue(venue: Venue, query: string, options?: SearchOptions): SearchResult[] {
  const needle = normalise(query);
  if (needle === '') return [];
  const locales = options?.locales ?? [];
  const results: SearchResult[] = [];
  for (const candidate of candidatesOf(venue, locales)) {
    if (options?.levelId !== undefined && candidate.levelId !== options.levelId) continue;
    const score = Math.max(scoreLabel(normalise(candidate.label), needle), scoreCategories(candidate.categories, needle));
    if (score === 0) continue;
    const point = pointFor(venue, candidate.id);
    results.push({
      id: candidate.id,
      kind: candidate.kind,
      label: candidate.label,
      ...(point === undefined ? {} : { point }),
      score,
    });
  }
  results.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
  return results.slice(0, options?.limit ?? DEFAULT_LIMIT);
}

/** Zero-backend mode: a venue from GeoJSON, routed and searched on the client. */
export function createGeoJsonAdapter(
  source: GeoJsonSource,
  options?: GeoJsonAdapterOptions,
): WayfindAdapter & { search(query: string, options?: SearchOptions): Promise<SearchResult[]> } {
  let venue: Venue | undefined;
  let pending: Promise<Venue> | undefined;
  let router: LocalRouter | undefined;

  const load = (): Promise<Venue> => {
    if (venue !== undefined) return Promise.resolve(venue);
    pending ??= readSource(source, options?.fetch ?? defaultFetch()).then(
      (loaded) => {
        venue = loaded;
        pending = undefined;
        return loaded;
      },
      (error: unknown) => {
        pending = undefined;
        throw error;
      },
    );
    return pending;
  };

  const loadVenue = (loadOptions?: { signal?: AbortSignal }): Promise<Venue> => withSignal(load(), loadOptions?.signal);

  const route = async (request: RouteRequest, routeOptions?: { signal?: AbortSignal }): Promise<RouteResult> => {
    if (routeOptions?.signal?.aborted === true) return { ok: false, reason: 'aborted', message: 'Routing was aborted' };
    try {
      const loaded = await loadVenue(routeOptions);
      router ??= createLocalRouter(loaded);
      return await router.route(request, routeOptions);
    } catch (error) {
      if (error instanceof AdapterError && error.code === 'aborted') {
        return { ok: false, reason: 'aborted', message: error.message };
      }
      return { ok: false, reason: 'provider-error', message: error instanceof Error ? error.message : 'Routing failed' };
    }
  };

  const search = async (query: string, searchOptions?: SearchOptions): Promise<SearchResult[]> =>
    searchVenue(await loadVenue(searchOptions), query, searchOptions);

  return {
    id: 'geojson',
    capabilities: { accessibleRouting: true, via: 'native', avoidConnectorTypes: true, search: true, offline: !isRemote(source) },
    loadVenue,
    route,
    search,
  };
}
