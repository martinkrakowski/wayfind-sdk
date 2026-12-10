import { AdapterError, parseVenue, VenueValidationError } from '@wayfind-sdk/core';
import type {
  AdapterCapabilities,
  ConnectorType,
  LocalizedString,
  RouteEndpoint,
  RouteFailureReason,
  RouteRequest,
  RouteResult,
  SearchOptions,
  SearchResult,
  Venue,
  WayfindAdapter,
} from '@wayfind-sdk/core';
import { directionsPath, hasDirectForm } from './endpoints.js';
import type { IndrzEndpoint } from './endpoints.js';
import { createHttp } from './http.js';
import type { IndrzHttp } from './http.js';
import { mapRoute } from './map-route.js';
import type { MapRouteContext } from './map-route.js';
import { mapSearch } from './map-search.js';
import { floorIdsOf, floorNumOfLevelId, idText, mapVenue, selectBuilding } from './map-venue.js';
import { lngLatToMercator } from './projection.js';

export interface IndrzAdapterOptions {
  /** Server root, e.g. https://maps.example.org. The adapter appends /api/v1/. */
  baseUrl: string;
  /** Sent as "Authorization: Token <token>". Use a read-only token; anything in a browser is public. */
  token?: string;
  /** Restrict the venue to one building. Required when the server holds several. */
  buildingId?: number;
  venueId?: string;
  venueName?: LocalizedString;
  fetch?: typeof fetch;
  /** INDRZ network_type value to connector type. Unmapped values fall back by request type. */
  networkTypeMap?: Readonly<Record<string, ConnectorType>>;
  walkingSpeedMps?: number;
  /** Default 'EPSG:3857'. */
  routeGeometryCrs?: 'EPSG:3857' | 'EPSG:4326';
}

type Failure = Extract<RouteResult, { ok: false }>;

const VENUE_FETCH_CONCURRENCY = 4;
const DEFAULT_WALKING_SPEED_MPS = 1.2;
const CAPABILITIES: AdapterCapabilities = {
  accessibleRouting: true,
  via: 'chained',
  avoidConnectorTypes: false,
  search: true,
  offline: false,
};

/** One end of a leg: what the server is asked for, and the id the caller used. */
interface Located {
  readonly endpoint: IndrzEndpoint;
  readonly nodeId: string;
  readonly featureId?: string;
}

const failure = (reason: RouteFailureReason, message: string, endpoint?: string): Failure =>
  endpoint === undefined ? { ok: false, reason, message } : { ok: false, reason, message, endpoint };

const isFailure = (value: Located | Failure): value is Failure => 'ok' in value;

// ---- Helpers ----

async function mapLimit<T, R>(items: readonly T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = Array.from({ length: items.length });
  let next = 0;
  let failed = false;
  async function worker(): Promise<void> {
    while (!failed && next < items.length) {
      const index = next++;
      try {
        // NOSONAR: sequential by design (each worker takes one item at a time; concurrency is the worker count)
        results[index] = await work(items[index] as T);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Rejects with `aborted` when the caller's signal fires, without cancelling a shared promise. */
function raceAbort<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (signal === undefined) return work;
  if (signal.aborted) return Promise.reject(new AdapterError('aborted', 'The request was aborted'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(new AdapterError('aborted', 'The request was aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

function toFailure(error: unknown): Failure {
  if (error instanceof AdapterError) {
    if (error.code === 'aborted') return failure('aborted', 'The request was aborted');
    return failure('provider-error', `INDRZ ${error.code} error: ${error.message}`);
  }
  return failure('provider-error', 'INDRZ adapter failed unexpectedly');
}

function resolveFetch(options: IndrzAdapterOptions): typeof fetch {
  const chosen = options.fetch ?? globalThis.fetch;
  if (typeof chosen !== 'function') throw new TypeError('No fetch available; pass options.fetch');
  return options.fetch ?? chosen.bind(globalThis);
}

// ---- Endpoints ----

function pointEndpoint(point: Extract<RouteEndpoint, object>): Located | Failure {
  const floorNum = floorNumOfLevelId(point.levelId);
  const [lng, lat] = point.position;
  if (floorNum === undefined || !Number.isFinite(lng) || !Number.isFinite(lat)) {
    return failure('unknown-endpoint', 'Point is not on a level of this venue', point.levelId);
  }
  const [x, y] = lngLatToMercator(point.position);
  return { endpoint: { kind: 'xyz', x, y, floorNum }, nodeId: 'indrz:point' };
}

function kindOfId(id: string): 'space' | 'poi' | undefined {
  if (id.startsWith('space:')) return 'space';
  return id.startsWith('poi:') ? 'poi' : undefined;
}

function idEndpoint(id: string): Located | Failure {
  const kind = kindOfId(id);
  const digits = kind === undefined ? undefined : idText(id.slice(kind.length + 1));
  if (kind === undefined || digits === undefined) {
    return failure('unknown-endpoint', `Unknown endpoint id: ${id}`, id);
  }
  return { endpoint: { kind, id: Number(digits) }, nodeId: id, featureId: id };
}

function locate(endpoint: RouteEndpoint): Located | Failure {
  if (typeof endpoint === 'string') return idEndpoint(endpoint);
  const valid = typeof endpoint === 'object' && endpoint !== null && typeof endpoint.levelId === 'string';
  return valid && Array.isArray(endpoint.position) ? pointEndpoint(endpoint) : failure('unknown-endpoint', 'Unusable endpoint');
}

function locateAll(endpoints: readonly RouteEndpoint[]): Located[] | Failure {
  const out: Located[] = [];
  for (const endpoint of endpoints) {
    const located = locate(endpoint);
    if (isFailure(located)) return located;
    out.push(located);
  }
  return out;
}

/** A space has no URL form next to a bare point, so it is asked for as the point `pointOf` gives. */
function spaceAsPoint(venue: Venue, located: Located): Located | Failure {
  const id = located.featureId;
  const place = id === undefined ? undefined : venue.pointOf(id);
  const floorNum = place === undefined ? undefined : floorNumOfLevelId(place.levelId);
  if (place === undefined || floorNum === undefined) {
    return failure('unknown-endpoint', 'The venue does not hold that space', id);
  }
  const [x, y] = lngLatToMercator(place.position);
  return { ...located, endpoint: { kind: 'xyz', x, y, floorNum } };
}

// ---- Adapter ----

export function createIndrzAdapter(
  options: IndrzAdapterOptions,
): WayfindAdapter & { search(query: string, options?: SearchOptions): Promise<SearchResult[]> } {
  const http: IndrzHttp = createHttp({
    baseUrl: options.baseUrl,
    fetch: resolveFetch(options),
    ...(options.token === undefined ? {} : { token: options.token }),
  });
  const walkingSpeedMps = options.walkingSpeedMps ?? DEFAULT_WALKING_SPEED_MPS;
  let venuePromise: Promise<Venue> | undefined;

  async function fetchVenue(): Promise<Venue> {
    const buildings = await http.getList('buildings/');
    const building = selectBuilding(buildings, options);
    const floors = await http.getList(`buildings/${building.id}/floors/`);
    const spaces = await mapLimit(floorIdsOf(floors, building.id), VENUE_FETCH_CONCURRENCY, (floorId) =>
      http.getList(`buildings/${building.id}/floors/${floorId}/spaces/`),
    );
    const pois = await http.getList('poi/');
    const collection = mapVenue({ buildings, floors, spaces, pois }, options);
    try {
      return parseVenue(collection);
    } catch (error) {
      if (error instanceof VenueValidationError) throw new AdapterError('bad-response', error.message);
      throw error;
    }
  }

  /** The load is shared and not tied to one caller's signal; each caller races its own. */
  function loadVenue(loadOptions?: { signal?: AbortSignal }): Promise<Venue> {
    if (venuePromise === undefined) {
      const started = fetchVenue();
      venuePromise = started;
      started.catch(() => {
        if (venuePromise === started) venuePromise = undefined;
      });
    }
    return raceAbort(venuePromise, loadOptions?.signal);
  }

  async function requestLeg(from: Located, to: Located, accessible: boolean, legIndex: number, signal?: AbortSignal): Promise<RouteResult> {
    const body = await http.getJson(directionsPath(from.endpoint, to.endpoint, accessible), signal);
    const context: MapRouteContext = {
      accessible,
      legIndex,
      origin: { nodeId: from.nodeId, ...(from.featureId === undefined ? {} : { featureId: from.featureId }) },
      destination: { nodeId: to.nodeId, ...(to.featureId === undefined ? {} : { featureId: to.featureId }) },
      walkingSpeedMps,
      ...(options.networkTypeMap === undefined ? {} : { networkTypeMap: options.networkTypeMap }),
      routeGeometryCrs: options.routeGeometryCrs ?? 'EPSG:3857',
    };
    return mapRoute(body, context);
  }

  async function routeLeg(from: Located, to: Located, accessible: boolean, legIndex: number, signal?: AbortSignal): Promise<RouteResult> {
    const first = await requestLeg(from, to, accessible, legIndex, signal);
    if (first.ok || !accessible || first.reason !== 'no-route') return first;
    const retry = await requestLeg(from, to, false, legIndex, signal);
    if (!retry.ok) return first;
    return failure('no-accessible-route', 'A route exists, but not a step-free one');
  }

  async function prepare(from: Located, to: Located, signal?: AbortSignal): Promise<readonly [Located, Located] | Failure> {
    if (hasDirectForm(from.endpoint, to.endpoint)) return [from, to];
    const venue = await raceAbort(loadVenue(), signal);
    const a = from.endpoint.kind === 'space' ? spaceAsPoint(venue, from) : from;
    const b = to.endpoint.kind === 'space' ? spaceAsPoint(venue, to) : to;
    if (isFailure(a)) return a;
    return isFailure(b) ? b : [a, b];
  }

  async function routeAll(request: RouteRequest, signal?: AbortSignal): Promise<RouteResult> {
    const stops = locateAll([request.origin, ...(request.via ?? []), request.destination]);
    if (!Array.isArray(stops)) return stops;
    const accessible = request.accessible === true;
    const legs = [];
    for (let i = 1; i < stops.length; i++) {
      // NOSONAR: sequential by design (legs are requested in order and stop at the first failure)
      const pair = await prepare(stops[i - 1] as Located, stops[i] as Located, signal);
      if (!Array.isArray(pair)) return pair as Failure;
      const [from, to] = pair as readonly [Located, Located];
      const result = await routeLeg(from, to, accessible, i - 1, signal);
      if (!result.ok) return result;
      legs.push(...result.route.legs);
    }
    const distanceM = legs.reduce((sum, l) => sum + l.distanceM, 0);
    const durationS = legs.reduce((sum, l) => sum + l.durationS, 0);
    const levelIds = legs.flatMap((l) => l.segments.map((s) => s.levelId)).filter((id, i, all) => all.indexOf(id) === i);
    return { ok: true, route: { legs, distanceM, durationS, stepFree: accessible, levelIds } };
  }

  return {
    id: 'indrz',
    capabilities: CAPABILITIES,
    loadVenue,
    async route(request, routeOptions) {
      const signal = routeOptions?.signal;
      if (signal?.aborted === true) return failure('aborted', 'The request was aborted');
      try {
        return await routeAll(request, signal);
      } catch (error) {
        return toFailure(error);
      }
    },
    async search(query, searchOptions = {}) {
      const term = query.trim();
      if (term === '') return [];
      const venue = await loadVenue(searchOptions.signal === undefined ? undefined : { signal: searchOptions.signal });
      const response = await http.getJson(`search/${encodeURIComponent(term)}/`, searchOptions.signal);
      return mapSearch(response, venue, searchOptions);
    },
  };
}
