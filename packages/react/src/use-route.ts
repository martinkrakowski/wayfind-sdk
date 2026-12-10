import { useEffect, useState } from 'react';
import { buildManeuvers } from '@wayfind-sdk/core';
import type {
  Maneuver,
  ManeuverOptions,
  Route,
  RouteFailureReason,
  RouteRequest,
  RouteResult,
  Venue,
} from '@wayfind-sdk/core';
import { useRouter, useVenue } from './context.js';

export type UseRouteState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; route: Route; maneuvers: Maneuver[][] }
  | { status: 'error'; reason: RouteFailureReason; message: string };

const IDLE: UseRouteState = { status: 'idle' };
const LOADING: UseRouteState = { status: 'loading' };

/** JSON with object keys sorted, so equal content gives an equal string. */
function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return v;
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort((a, b) => a.localeCompare(b))) sorted[k] = (v as Record<string, unknown>)[k];
    return sorted;
  });
}

function toState(result: RouteResult, venue: Venue, options: ManeuverOptions | undefined): UseRouteState {
  if (!result.ok) return { status: 'error', reason: result.reason, message: result.message };
  const maneuvers = result.route.legs.map((leg, index) =>
    buildManeuvers(leg, venue, index === 0 ? options : { ...options, continuation: true }),
  );
  return { status: 'success', route: result.route, maneuvers };
}

function errorState(cause: unknown): UseRouteState {
  const message = cause instanceof Error ? cause.message : String(cause);
  return { status: 'error', reason: 'provider-error', message };
}

/**
 * Compute a route with the provider's router. `null` is idle. A new request object
 * with equal content does not re-run the effect; a stale response is never applied.
 */
export function useRoute(request: RouteRequest | null, options?: ManeuverOptions): UseRouteState {
  const venue = useVenue();
  const router = useRouter();
  const [state, setState] = useState<UseRouteState>(IDLE);
  const key = request === null ? null : stableStringify({ request, options });

  useEffect(() => {
    if (key === null) return undefined;
    const parsed = JSON.parse(key) as { request: RouteRequest; options?: ManeuverOptions };
    const controller = new AbortController();
    const { signal } = controller;
    setState(LOADING);
    const apply = (next: UseRouteState): void => {
      if (!signal.aborted) setState(next);
    };
    router
      .route(parsed.request, { signal })
      .then((result) => apply(toState(result, venue, parsed.options)))
      .catch((cause: unknown) => apply(errorState(cause)));
    return () => controller.abort();
  }, [key, router, venue]);

  return request === null ? IDLE : state;
}
