/// <reference types="node" />
import { readFileSync } from 'node:fs';

/** A fixture file name, a raw reply, or an error to throw. */
export type FakeReply = string | { status: number; body: string } | Error;

export interface FakeCall {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
}

export interface FakeFetch {
  readonly fetch: typeof fetch;
  readonly calls: FakeCall[];
  /** Paths (after `/api/v1/`) of every call, in order. */
  paths(): string[];
}

export const BASE_URL = 'https://maps.example.test';
const API_ROOT = `${BASE_URL}/api/v1/`;

export function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
}

export function fixtureJson(name: string): unknown {
  return JSON.parse(fixture(name)) as unknown;
}

function headersOf(init: RequestInit | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const raw = init?.headers;
  if (raw !== undefined) {
    for (const [key, value] of Object.entries(raw as Record<string, string>)) out[key] = value;
  }
  return out;
}

/**
 * Maps a request URL to a fixture. `routes` keys are paths after `/api/v1/` (or full URLs).
 * An unmapped URL throws, so a test fails instead of the adapter hiding it as a network error.
 */
function urlOf(input: string | URL | Request): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

export function createFakeFetch(routes: Readonly<Record<string, FakeReply>>): FakeFetch {
  const calls: FakeCall[] = [];
  const fakeFetch = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = urlOf(input);
    calls.push({ url, headers: headersOf(init) });
    if (init?.signal?.aborted === true) {
      return Promise.reject(new DOMException('The operation was aborted', 'AbortError'));
    }
    const key = url.startsWith(API_ROOT) ? url.slice(API_ROOT.length) : url;
    const reply = routes[key] ?? routes[url];
    if (reply === undefined) throw new Error(`fake-fetch: no fixture mapped for ${url}`);
    if (reply instanceof Error) return Promise.reject(reply);
    const spec = typeof reply === 'string' ? { status: 200, body: fixture(reply) } : reply;
    return Promise.resolve(new Response(spec.body, { status: spec.status }));
  };
  return {
    fetch: fakeFetch as typeof fetch,
    calls,
    paths: () => calls.map((c) => (c.url.startsWith(API_ROOT) ? c.url.slice(API_ROOT.length) : c.url)),
  };
}

/** The routes `loadVenue` needs for the synthetic Harbour Mall data. */
export const VENUE_ROUTES: Readonly<Record<string, FakeReply>> = {
  'buildings/': 'buildings.json',
  'buildings/1/floors/': 'floors.json',
  'buildings/1/floors/11/spaces/': 'spaces-floor-1.json',
  'buildings/1/floors/12/spaces/': 'spaces-floor-2.json',
  'poi/': 'poi.json',
};
