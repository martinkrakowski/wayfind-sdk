import { createContext, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import { createLocalRouter } from '@wayfind-sdk/core';
import type { RoutingProvider, Venue } from '@wayfind-sdk/core';

interface WayfindContextValue {
  readonly venue: Venue;
  readonly router: RoutingProvider;
}

const WayfindContext = createContext<WayfindContextValue | null>(null);

export interface WayfindProviderProps {
  venue: Venue;
  /** Any routing provider, such as a remote adapter. Defaults to a local router over `venue`. */
  router?: RoutingProvider;
  children?: ReactNode;
}

export function WayfindProvider(props: Readonly<WayfindProviderProps>): React.JSX.Element {
  const { venue, router, children } = props;
  const localRouter = useMemo(() => (router ? null : createLocalRouter(venue)), [router, venue]);
  const resolved = router ?? (localRouter as RoutingProvider);
  const value = useMemo<WayfindContextValue>(() => ({ venue, router: resolved }), [venue, resolved]);
  return <WayfindContext.Provider value={value}>{children}</WayfindContext.Provider>;
}

function useWayfind(hook: string): WayfindContextValue {
  const value = useContext(WayfindContext);
  if (!value) throw new Error(`${hook} must be used inside a <WayfindProvider>.`);
  return value;
}

export function useVenue(): Venue {
  return useWayfind('useVenue').venue;
}

export function useRouter(): RoutingProvider {
  return useWayfind('useRouter').router;
}
