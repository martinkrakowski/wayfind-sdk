import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { attachVenue } from '@wayfind-sdk/maplibre';
import { createInteraction } from '@wayfind-sdk/maplibre/interaction';
import type {
  AttachVenueOptions,
  MapLike,
  MarkerConstructor,
  VenueClickEvent,
  VenueMapController,
  VenueTheme,
  ThemeInput,
  UnitEvent,
} from '@wayfind-sdk/maplibre';
import type { LevelId } from '@wayfind-sdk/core';
import { useVenue } from './context.js';

export type CreatedMap = MapLike & { remove(): void; loaded?(): boolean };

export interface VenueMapViewProps {
  /** Create the maplibre-gl map in the given container. Called once on mount. */
  createMap: (container: HTMLElement) => CreatedMap;
  Marker: MarkerConstructor;
  /** Controlled level. */
  levelId?: LevelId;
  onLevelChange?: (levelId: LevelId) => void;
  /** Read when the venue is attached; later changes are ignored. */
  theme?: Partial<VenueTheme>;
  /** Draw 3D cartography. Read when the venue is attached; later changes are ignored. Use `cartographyMapOptions()` when creating the map. */
  cartography?: NonNullable<AttachVenueOptions['cartography']>;
  /** The 3D theme. Unlike the other options this may change at any time; it switches without reloading the style. Needs `cartography`. */
  wayfindTheme?: ThemeInput;
  /** Read when the venue is attached; later changes are ignored. */
  labels?: NonNullable<AttachVenueOptions['labels']>;
  /** Hover and label options passed to `attachVenue`. Read when the venue is attached; later changes are ignored. */
  attachOptions?: Pick<AttachVenueOptions, 'hover' | 'labelMinZoom' | 'labelLocales' | 'interactive' | 'selectOnClick' | 'messages' | 'ariaLabel' | 'reducedMotion'>;
  onClick?: (event: VenueClickEvent) => void;
  /** A unit was selected or the selection was cleared (`unitId` null), from the pointer, the keyboard or `MapUnitList`. */
  onSelect?: (event: UnitEvent) => void;
  onReady?: (controller: VenueMapController) => void;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

const VenueMapContext = createContext<VenueMapController | null>(null);

/** The controller of the surrounding `VenueMapView`, or null before it is ready. */
export function useVenueMap(): VenueMapController | null {
  return useContext(VenueMapContext);
}

/** Keep the latest value in a ref without re-running effects. */
function useLatest<T>(value: T): { readonly current: T } {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

function buildOptions(props: Latest): AttachVenueOptions {
  const { Marker, levelId, theme, labels, cartography, wayfindTheme, attachOptions } = props;
  const options: AttachVenueOptions = { interaction: createInteraction, ...attachOptions, Marker };
  if (cartography) options.cartography = cartography === true && wayfindTheme !== undefined ? { theme: wayfindTheme } : cartography;
  if (levelId !== undefined) options.initialLevelId = levelId;
  if (theme !== undefined) options.theme = theme;
  if (labels !== undefined) options.labels = labels;
  return options;
}

type Latest = Pick<VenueMapViewProps, 'Marker' | 'levelId' | 'theme' | 'labels' | 'cartography' | 'wayfindTheme' | 'attachOptions'>;

export function VenueMapView(props: Readonly<VenueMapViewProps>): React.JSX.Element {
  const { levelId, className, style, children } = props;
  const venue = useVenue();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [controller, setController] = useState<VenueMapController | null>(null);
  const latest = useLatest(props);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const map = latest.current.createMap(container);
    let attached: VenueMapController | null = null;
    let disposed = false;

    const attach = (): void => {
      if (disposed || attached) return;
      map.off('load', attach);
      attached = attachVenue(map, venue, buildOptions(latest.current));
      setController(attached);
      latest.current.onReady?.(attached);
    };
    if (map.loaded?.()) attach();
    else map.on('load', attach);

    return () => {
      disposed = true;
      map.off('load', attach);
      attached?.destroy();
      setController(null);
      map.remove();
    };
  }, [venue, latest]);

  useEffect(() => {
    if (controller && levelId !== undefined && controller.getLevel() !== levelId) controller.setLevel(levelId);
  }, [controller, levelId]);

  const { wayfindTheme } = props;
  useEffect(() => {
    if (controller?.getActiveTheme() && wayfindTheme !== undefined) controller.setTheme(wayfindTheme);
  }, [controller, wayfindTheme]);

  useEffect(() => {
    if (!controller) return undefined;
    const offLevel = controller.on('levelchange', (event) => latest.current.onLevelChange?.(event.levelId));
    const offClick = controller.on('click', (event) => latest.current.onClick?.(event));
    const offSelect = controller.on('select', (event) => latest.current.onSelect?.(event));
    return () => {
      offLevel();
      offClick();
      offSelect();
    };
  }, [controller, latest]);

  return (
    <div ref={containerRef} className={className} style={style}>
      <VenueMapContext.Provider value={controller}>{controller ? children : null}</VenueMapContext.Provider>
    </div>
  );
}
