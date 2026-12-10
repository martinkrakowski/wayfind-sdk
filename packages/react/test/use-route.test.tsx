// @vitest-environment jsdom
import { createLocalRouter, parseVenue } from '@wayfind-sdk/core';
import type { RouteRequest, RouteResult, RoutingProvider } from '@wayfind-sdk/core';
import { harbourMall, harbourMallIds as ids } from '@wayfind-sdk/fixtures';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { WayfindProvider } from '../src/context.js';
import { useRoute } from '../src/use-route.js';

const venue = parseVenue(harbourMall);
const request: RouteRequest = { origin: ids.westEntrance!, destination: ids.copperKettle! };

function wrapperFor(router?: RoutingProvider) {
  return ({ children }: { children?: ReactNode }) => (
    <WayfindProvider venue={venue} router={router}>
      {children}
    </WayfindProvider>
  );
}

describe('useRoute', () => {
  it('null request is idle', () => {
    const { result } = renderHook(() => useRoute(null), { wrapper: wrapperFor() });
    expect(result.current).toEqual({ status: 'idle' });
  });

  it('resolves success with one manoeuvre array per leg', async () => {
    const { result } = renderHook(() => useRoute({ ...request, via: [ids.eastEntrance!] }), { wrapper: wrapperFor() });
    await waitFor(() => expect(result.current.status).toBe('success'));
    if (result.current.status !== 'success') throw new Error('expected success');
    expect(result.current.route.legs).toHaveLength(2);
    expect(result.current.maneuvers).toHaveLength(2);
    result.current.maneuvers.forEach((leg, index) => {
      expect(leg[0]?.type === 'depart').toBe(index === 0);
      expect(leg.at(-1)?.type).toBe('arrive');
    });
  });

  it('failed route surfaces reason no-accessible-route', async () => {
    const { result } = renderHook(() => useRoute({ origin: ids.westEntrance!, destination: ids.pixelArcade!, accessible: true }), {
      wrapper: wrapperFor(),
    });
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current).toMatchObject({ status: 'error', reason: 'no-accessible-route' });
  });

  it('equal-content request objects do not refetch', async () => {
    const local = createLocalRouter(venue);
    const route = vi.fn((req: RouteRequest, opts?: { signal?: AbortSignal }) => local.route(req, opts));
    const { result, rerender } = renderHook(({ req }) => useRoute(req), {
      wrapper: wrapperFor({ route }),
      initialProps: { req: { ...request } as RouteRequest },
    });
    await waitFor(() => expect(result.current.status).toBe('success'));
    rerender({ req: { destination: request.destination, origin: request.origin } });
    expect(route).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('success');
  });

  it('a stale response is ignored after the request changes', async () => {
    const local = createLocalRouter(venue);
    const pending: Array<(r: RouteResult) => void> = [];
    const router: RoutingProvider = {
      route: (req) => new Promise<RouteResult>((resolve) => pending.push((r) => resolve(r)) && void req),
    };
    const other: RouteRequest = { origin: ids.westEntrance!, destination: ids.pixelArcade! };
    const { result, rerender } = renderHook(({ req }) => useRoute(req), {
      wrapper: wrapperFor(router),
      initialProps: { req: request },
    });
    rerender({ req: other });
    expect(pending).toHaveLength(2);
    await act(async () => {
      pending[1]?.(local.routeSync(other));
    });
    await act(async () => {
      pending[0]?.({ ok: false, reason: 'no-route', message: 'stale' });
    });
    expect(result.current.status).toBe('success');
  });

  it('rejected provider becomes provider-error', async () => {
    const router: RoutingProvider = { route: () => Promise.reject(new Error('boom')) };
    const { result } = renderHook(() => useRoute(request), { wrapper: wrapperFor(router) });
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current).toEqual({ status: 'error', reason: 'provider-error', message: 'boom' });
  });

  it('aborts the in-flight request on unmount', () => {
    let signal: AbortSignal | undefined;
    const router: RoutingProvider = {
      route: (_req, opts) => {
        signal = opts?.signal;
        return new Promise<RouteResult>(() => undefined);
      },
    };
    const { unmount } = renderHook(() => useRoute(request), { wrapper: wrapperFor(router) });
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});
