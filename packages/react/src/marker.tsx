import { useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { MarkerHandle, MarkerOptions } from '@wayfind-sdk/maplibre';
import { useVenueMap } from './venue-map-view.js';

export interface MarkerProps extends Omit<MarkerOptions, 'element'> {
  /** The marker's content. It is rendered into the marker's element with a portal. */
  children?: ReactNode;
}

/**
 * A map marker whose content is React. It is placed, stacked, faded behind blocks and hidden on other levels by
 * the surrounding `VenueMapView`'s controller. Rank, anchor, altitude, flat and label are read when the marker is
 * created; change `key` to re-create it. `at` and `children` update in place.
 */
export function Marker(props: Readonly<MarkerProps>): React.JSX.Element | null {
  const { at, children, rank, anchor, altitude, flat, label, allLevels, onActivate } = props;
  const controller = useVenueMap();
  const element = useMemo(() => document.createElement('div'), []);
  const handleRef = useRef<MarkerHandle | null>(null);
  const atRef = useRef(at);
  atRef.current = at;
  const activateRef = useRef(onActivate);
  activateRef.current = onActivate;
  const interactive = onActivate !== undefined;

  useEffect(() => {
    if (!controller) return undefined;
    const options: MarkerOptions = { at: atRef.current, element };
    if (rank !== undefined) options.rank = rank;
    if (anchor !== undefined) options.anchor = anchor;
    if (altitude !== undefined) options.altitude = altitude;
    if (flat !== undefined) options.flat = flat;
    if (label !== undefined) options.label = label;
    if (allLevels !== undefined) options.allLevels = allLevels;
    if (interactive) options.onActivate = () => activateRef.current?.();
    const handle = controller.addMarker(options);
    handleRef.current = handle;
    return () => {
      handleRef.current = null;
      handle.remove();
    };
  }, [controller, element, rank, anchor, altitude, flat, label, allLevels, interactive]);

  const [lng, lat] = at.position;
  useEffect(() => {
    handleRef.current?.setPoint({ position: [lng, lat], levelId: at.levelId });
  }, [lng, lat, at.levelId]);

  return controller ? createPortal(children, element) : null;
}
