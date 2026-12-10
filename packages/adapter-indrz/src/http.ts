/// <reference lib="dom" />
import { AdapterError } from '@wayfind-sdk/core';

export type FetchLike = typeof fetch;
export interface IndrzHttpOptions {
  baseUrl: string;
  token?: string;
  fetch: FetchLike;
}
export interface IndrzHttp {
  /** One GET; the body parsed as JSON. */
  getJson(path: string, signal?: AbortSignal): Promise<unknown>;
  /** A list endpoint: every page, flattened. Accepts a bare array, a FeatureCollection or `{ results }`. */
  getList(path: string, signal?: AbortSignal): Promise<unknown[]>;
}

const API_PREFIX = 'api/v1/';
const MAX_PAGES = 100;

export type Rec = { readonly [key: string]: unknown };
export const isRecord = (value: unknown): value is Rec =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function trimSlashes(text: string, side: 'start' | 'end'): string {
  let from = 0;
  let to = text.length;
  while (side === 'start' && from < to && text.codePointAt(from) === 47) from++;
  while (side === 'end' && to > from && text.codePointAt(to - 1) === 47) to--;
  return text.slice(from, to);
}

/** `<baseUrl>/api/v1/<path>` with exactly one slash at each join. */
export function buildUrl(baseUrl: string, path: string): string {
  return `${trimSlashes(baseUrl, 'end')}/${API_PREFIX}${trimSlashes(path, 'start')}`;
}

/** The records of a list body, or `undefined` when the body is not a list. */
export function itemsOf(body: unknown): unknown[] | undefined {
  if (Array.isArray(body)) return body;
  if (!isRecord(body)) return undefined;
  if (Array.isArray(body.results)) return body.results;
  if (isRecord(body.results) && Array.isArray(body.results.features)) return body.results.features;
  return Array.isArray(body.features) ? body.features : undefined;
}

/** A GeoJSON feature becomes its properties plus `geometry`; a plain record is returned as is. */
export function flattenItem(item: unknown): Rec | undefined {
  if (!isRecord(item)) return undefined;
  if (item.type === 'Feature' && isRecord(item.properties)) {
    return { ...item.properties, id: item.properties.id ?? item.id, geometry: item.geometry };
  }
  return item;
}

/** `itemsOf` plus `flattenItem`, dropping anything that is not a record. */
export function recordsOf(body: unknown): Rec[] {
  const out: Rec[] = [];
  for (const item of itemsOf(body) ?? []) {
    const record = flattenItem(item);
    if (record !== undefined) out.push(record);
  }
  return out;
}

function isAbort(error: unknown, signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true || (error instanceof Error && error.name === 'AbortError');
}

function networkFailure(path: string, error: unknown, signal: AbortSignal | undefined): AdapterError {
  if (isAbort(error, signal)) return new AdapterError('aborted', `Request for ${path} was aborted`);
  return new AdapterError('network', `Network failure requesting ${path}`);
}

/** Maps a `next` link onto the configured origin, so a token never travels to another host. */
function nextUrl(body: unknown, baseUrl: string, path: string): string | undefined {
  if (!isRecord(body) || typeof body.next !== 'string' || body.next === '') return undefined;
  try {
    const next = new URL(body.next, baseUrl);
    return `${new URL(baseUrl).origin}${next.pathname}${next.search}`;
  } catch {
    throw new AdapterError('bad-response', `Server sent an unusable next link for ${path}`);
  }
}

export function createHttp(options: IndrzHttpOptions): IndrzHttp {
  const base = new URL(options.baseUrl);
  if (base.protocol !== 'http:' && base.protocol !== 'https:') {
    throw new TypeError('baseUrl must start with http:// or https://');
  }
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.token !== undefined && options.token !== '') headers.Authorization = `Token ${options.token}`;

  async function fetchBody(url: string, label: string, signal?: AbortSignal): Promise<unknown> {
    let text: string;
    let response: Response;
    try {
      response = await options.fetch(url, { headers, signal });
    } catch (error) {
      throw networkFailure(label, error, signal);
    }
    if (response.status === 401 || response.status === 403) {
      throw new AdapterError('unauthorized', `Server refused ${label} (HTTP ${response.status}); check the token`, response.status);
    }
    if (!response.ok) {
      throw new AdapterError('http', `Server answered HTTP ${response.status} for ${label}`, response.status);
    }
    try {
      text = await response.text();
    } catch (error) {
      throw networkFailure(label, error, signal);
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new AdapterError('bad-response', `Server body for ${label} was not valid JSON`);
    }
  }

  return {
    getJson: (path, signal) => fetchBody(buildUrl(options.baseUrl, path), path, signal),
    async getList(path, signal) {
      const items: unknown[] = [];
      const seen = new Set<string>();
      let url: string | undefined = buildUrl(options.baseUrl, path);
      while (url !== undefined) {
        if (seen.size >= MAX_PAGES || seen.has(url)) {
          throw new AdapterError('bad-response', `Pagination of ${path} did not end`);
        }
        seen.add(url);
        // NOSONAR: sequential by design (each page's next link comes from the previous page)
        const body = await fetchBody(url, path, signal);
        const page = itemsOf(body);
        if (page === undefined) throw new AdapterError('bad-response', `Server body for ${path} was not a list`);
        items.push(...page);
        url = nextUrl(body, options.baseUrl, path);
      }
      return items;
    },
  };
}
