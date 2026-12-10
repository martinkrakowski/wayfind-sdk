import { useEffect, useRef } from 'react';
import { createRouteOverlay, fitRoute } from '@wayfind-sdk/maplibre';
import type { CameraOptions, RouteOverlay } from '@wayfind-sdk/maplibre';
import type { Route } from '@wayfind-sdk/core';
import { useVenueMap } from './venue-map-view.js';

export interface RouteLayerProps {
  route: Route | null;
  /** Metres walked along the route; null shows none as walked. */
  progressM?: number | null;
  /** Fit the camera to the route whenever `route` changes. */
  fit?: boolean | CameraOptions;
}

/** Draws a route on the surrounding `VenueMapView`. Renders nothing. */
export function RouteLayer(props: Readonly<RouteLayerProps>): null {
  const { route, progressM = null, fit = false } = props;
  const controller = useVenueMap();
  const overlayRef = useRef<RouteOverlay | null>(null);
  const fitRef = useRef(fit);
  fitRef.current = fit;

  useEffect(() => {
    if (!controller) return undefined;
    const overlay = createRouteOverlay(controller);
    overlayRef.current = overlay;
    return () => {
      overlayRef.current = null;
      overlay.destroy();
    };
  }, [controller]);

  useEffect(() => {
    if (!controller) return;
    overlayRef.current?.setRoute(route);
    const currentFit = fitRef.current;
    if (route && currentFit) fitRoute(controller, route, currentFit === true ? {} : currentFit);
  }, [controller, route]);

  // Declared after the route effect: setRoute clears progress, so progress is re-applied after it.
  useEffect(() => {
    if (controller) overlayRef.current?.setProgress(progressM);
  }, [controller, route, progressM]);

  return null;
}
