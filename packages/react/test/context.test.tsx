// @vitest-environment jsdom
import { parseVenue } from '@wayfind-sdk/core';
import type { RoutingProvider } from '@wayfind-sdk/core';
import { harbourMall } from '@wayfind-sdk/fixtures';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useRouter, useVenue, WayfindProvider } from '../src/context.js';

const venue = parseVenue(harbourMall);

describe('context', () => {
  it('hooks throw outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => useVenue())).toThrow(/WayfindProvider/);
    expect(() => renderHook(() => useRouter())).toThrow(/WayfindProvider/);
    spy.mockRestore();
  });

  it('default router is created once per venue', () => {
    const wrapper = ({ children }: { children?: ReactNode }) => <WayfindProvider venue={venue}>{children}</WayfindProvider>;
    const { result, rerender } = renderHook(() => ({ venue: useVenue(), router: useRouter() }), { wrapper });
    const first = result.current.router;
    rerender();
    expect(result.current.router).toBe(first);
    expect(result.current.venue).toBe(venue);
    expect(typeof (first as { routeSync?: unknown }).routeSync).toBe('function');
  });

  it('an explicit router is used as given', () => {
    const router: RoutingProvider = { route: () => Promise.reject(new Error('unused')) };
    const wrapper = ({ children }: { children?: ReactNode }) => (
      <WayfindProvider venue={venue} router={router}>
        {children}
      </WayfindProvider>
    );
    const { result } = renderHook(() => useRouter(), { wrapper });
    expect(result.current).toBe(router);
  });
});
