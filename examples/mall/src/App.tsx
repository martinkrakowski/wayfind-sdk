import { useCallback, useEffect, useMemo, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { formatDistance, formatDuration, parseVenue } from '@wayfind-sdk/core';
import type { LevelId, Maneuver, Venue } from '@wayfind-sdk/core';
import { greenfieldCommons, harbourMall } from '@wayfind-sdk/fixtures';
import { BLANK_STYLE, cartographyMapOptions, fitRoute, focusManeuver } from '@wayfind-sdk/maplibre';
import { basemapMapOptions, basemapTheme } from '@wayfind-sdk/maplibre/basemap';
import { resolveWayfindTheme } from '@wayfind-sdk/maplibre';
import type { MarkerConstructor, ThemeInput, UnitEvent, VenueClickEvent, VenueMapController, WayfindTheme } from '@wayfind-sdk/maplibre';
import { MapControls, MapUnitList, RouteLayer, VenueMapView, WayfindProvider, useRoute, useVenue, useVenueMap } from '@wayfind-sdk/react';
import type { CreatedMap } from '@wayfind-sdk/react';
import { describeSteps, failureMessage, listDestinations, listEntrances, progressForStep } from './app-state.js';
import type { Destination } from './app-state.js';

// `?venue=greenfield` shows the three-level showcase venue; the default is the small Harbour Mall.
const venue: Venue = parseVenue(new URLSearchParams(globalThis.location.search).get('venue') === 'greenfield' ? greenfieldCommons : harbourMall);

// Bundle the worker as a same-origin file, so nothing is fetched from a CDN.
maplibregl.setWorkerUrl(workerUrl);

// `?basemap=1` draws the venue over an OpenFreeMap street map. Off by default, so the demo makes no tile requests.
const basemapOn = new URLSearchParams(globalThis.location.search).get('basemap') === '1';
const darkBasemap = resolveWayfindTheme('auto').scheme === 'dark';

function createMap(container: HTMLElement): CreatedMap {
  const [west, south, east, north] = venue.bounds();
  return new maplibregl.Map({
    container,
    style: BLANK_STYLE as maplibregl.StyleSpecification,
    bounds: [[west, south], [east, north]],
    fitBoundsOptions: { padding: 40 },
    pitch: 45,
    ...cartographyMapOptions(),
    attributionControl: false,
    ...(basemapOn ? (basemapMapOptions({ tone: darkBasemap ? 'dark' : 'light', fade: { fromZoom: 19 } }) as unknown as Partial<maplibregl.MapOptions>) : {}),
    // No tiles, glyphs or sprites are requested; labels are DOM markers.
    fadeDuration: 0,
  });
}

/** Label colours follow the active theme, through CSS variables read by `.wayfind-label`. */
function applyLabelColors(theme: WayfindTheme | null): void {
  if (!theme) return;
  const root = document.documentElement.style;
  root.setProperty('--wf-label-text', theme.color.label.text);
  root.setProperty('--wf-label-halo', theme.color.label.halo);
}

const THEME_CHOICES: ReadonlyArray<{ value: Exclude<ThemeInput, WayfindTheme>; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'high-contrast', label: 'High contrast' },
];

// `?expose=1` hands the controller to browser tests as `window.__wayfindDemo`.
const exposeForTests = new URLSearchParams(globalThis.location.search).has('expose');

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

interface MapExtrasProps {
  entranceId: string | null;
  highlightedSpaceId: string | null;
}

/** Markers and highlights that live inside the map view. */
function MapExtras(props: Readonly<MapExtrasProps>): null {
  const { entranceId, highlightedSpaceId } = props;
  const controller = useVenueMap();
  const venueModel = useVenue();

  useEffect(() => {
    if (!controller || !entranceId) return undefined;
    const at = venueModel.pointOf(entranceId);
    if (!at) return undefined;
    const element = document.createElement('div');
    element.className = 'here-marker';
    const label = document.createElement('span');
    label.textContent = 'You are here';
    element.append(label);
    const handle = controller.addMarker({ at, element, anchor: 'bottom' });
    return () => handle.remove();
  }, [controller, venueModel, entranceId]);

  useEffect(() => {
    if (!controller || !highlightedSpaceId) return undefined;
    controller.setSpaceState(highlightedSpaceId, { selected: true });
    return () => controller.setSpaceState(highlightedSpaceId, null);
  }, [controller, highlightedSpaceId]);

  return null;
}

interface StepListProps {
  maneuvers: readonly Maneuver[];
  destinationName: string;
  activeIndex: number | null;
  onSelect: (index: number) => void;
}

function StepList(props: Readonly<StepListProps>): React.JSX.Element {
  const { maneuvers, destinationName, activeIndex, onSelect } = props;
  const steps = describeSteps(maneuvers, venue, destinationName);
  return (
    <ol className="steps" aria-label="Directions">
      {steps.map((step, index) => (
        <li key={`${index}-${step.text}`}>
          <button type="button" aria-current={activeIndex === index ? 'step' : undefined} onClick={() => onSelect(index)}>
            <span>{step.text}</span>
            {step.distanceText ? <small>{step.distanceText}</small> : null}
          </button>
        </li>
      ))}
    </ol>
  );
}

function matchesFilter(destination: Destination, filter: string): boolean {
  return destination.label.toLowerCase().includes(filter.trim().toLowerCase());
}

export function App(): React.JSX.Element {
  return (
    <WayfindProvider venue={venue}>
      <Demo />
    </WayfindProvider>
  );
}

function Demo(): React.JSX.Element {
  const destinations = useMemo(() => listDestinations(venue), []);
  const entrances = useMemo(() => listEntrances(venue), []);
  const [entranceId, setEntranceId] = useState<string>('');
  const [destinationId, setDestinationId] = useState<string>('');
  const [filter, setFilter] = useState('');
  const [accessible, setAccessible] = useState(false);
  const [levelId, setLevelId] = useState<LevelId>(venue.defaultLevelId);
  const [stepIndex, setStepIndex] = useState<number | null>(null);
  const [controller, setController] = useState<VenueMapController | null>(null);
  const onReady = useCallback((ready: VenueMapController) => {
    if (exposeForTests) Object.assign(globalThis, { __wayfindDemo: { controller: ready } });
    setController(ready);
  }, []);
  const [themeName, setThemeName] = useState<Exclude<ThemeInput, WayfindTheme>>('auto');
  // The basemap shows through a transparent cartography background; memoised so the theme is not re-applied each render.
  const mapTheme = useMemo<ThemeInput>(() => (basemapOn ? basemapTheme(resolveWayfindTheme(themeName)) : themeName), [themeName]);

  useEffect(() => {
    if (!controller) return undefined;
    applyLabelColors(controller.getActiveTheme());
    return controller.on('themechange', ({ theme }) => applyLabelColors(theme));
  }, [controller]);

  const request = useMemo(
    () => (entranceId && destinationId ? { origin: entranceId, destination: destinationId, accessible } : null),
    [entranceId, destinationId, accessible],
  );
  const state = useRoute(request);
  const destination = destinations.find((d) => d.id === destinationId);
  const maneuvers = state.status === 'success' ? (state.maneuvers[0] ?? []) : [];
  const route = state.status === 'success' ? state.route : null;
  const progressM = stepIndex !== null && maneuvers.length > 0 ? progressForStep(maneuvers, stepIndex) : null;
  const highlighted = destination ? (venue.occupants.find((o) => o.id === destination.id)?.spaceIds[0] ?? destination.id) : null;

  useEffect(() => setStepIndex(null), [request]);

  const selectStep = useCallback(
    (index: number) => {
      setStepIndex(index);
      if (!controller) return;
      focusManeuver(controller, maneuvers, index, { reducedMotion: prefersReducedMotion() });
      // A level-change step is framed where it starts; show the level it leads to.
      const maneuver = maneuvers[index];
      if (maneuver?.type === 'level-change') controller.setLevel(maneuver.toLevelId);
    },
    [controller, maneuvers],
  );

  const overview = useCallback(() => {
    setStepIndex(null);
    if (controller && route) fitRoute(controller, route, { reducedMotion: prefersReducedMotion() });
  }, [controller, route]);

  const onMapClick = useCallback(
    (event: VenueClickEvent) => {
      const occupant = event.occupants[0];
      if (occupant) setDestinationId(occupant.id);
    },
    [],
  );

  // Picking a place from the map's own list (or with Enter on a focused one) chooses it as the destination.
  const onMapSelect = useCallback((event: UnitEvent) => {
    const occupant = event.unitId === null ? undefined : venue.occupantsOfSpace(event.unitId)[0];
    if (occupant) setDestinationId(occupant.id);
  }, []);

  const shown = destinations.filter((d) => matchesFilter(d, filter));

  return (
    <div className="app">
      <aside className="panel" aria-label="Wayfinding controls">
        <h1>{typeof venue.meta.name === 'string' ? venue.meta.name : 'Venue'}</h1>
        <label className="field">
          <span>Start at</span>
          <select value={entranceId} onChange={(e) => setEntranceId(e.target.value)}>
            <option value="">Choose an entrance</option>
            {entrances.map((e) => (
              <option key={e.id} value={e.id}>{e.label}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Find a destination</span>
          <input type="search" value={filter} placeholder="Filter by name" onChange={(e) => setFilter(e.target.value)} />
        </label>
        <ul className="destinations" aria-label="Destinations">
          {shown.map((d) => (
            <li key={d.id}>
              <button type="button" aria-pressed={d.id === destinationId} onClick={() => setDestinationId(d.id)}>
                <span>{d.label}</span>
                <small>{d.group}</small>
              </button>
            </li>
          ))}
          {shown.length === 0 ? <li className="empty">No matches</li> : null}
        </ul>
        <label className="switch">
          <input type="checkbox" role="switch" checked={accessible} onChange={(e) => setAccessible(e.target.checked)} />
          <span>Step-free route</span>
        </label>
        <label className="switch">
          <input
            type="checkbox"
            role="switch"
            checked={basemapOn}
            onChange={(e) => {
              const url = new URL(globalThis.location.href);
              if (e.target.checked) url.searchParams.set('basemap', '1');
              else url.searchParams.delete('basemap');
              globalThis.location.assign(url);
            }}
          />
          <span>Street map underlay</span>
        </label>
        <label className="field">
          <span>Map theme</span>
          <select value={themeName} onChange={(e) => setThemeName(e.target.value as Exclude<ThemeInput, WayfindTheme>)}>
            {THEME_CHOICES.map((choice) => (
              <option key={choice.value} value={choice.value}>{choice.label}</option>
            ))}
          </select>
        </label>
        <div className="levels" role="group" aria-label="Level">
          {venue.levels.map((level) => (
            <button key={level.id} type="button" aria-pressed={level.id === levelId} onClick={() => setLevelId(level.id)}>
              {level.shortName}
            </button>
          ))}
        </div>
        <section aria-live="polite" className="result">
          {state.status === 'error' ? <p className="error" role="alert">{failureMessage(state.reason, state.message)}</p> : null}
          {route && destination ? (
            <>
              <p className="summary">
                {formatDistance(route.distanceM)}, {formatDuration(route.durationS)} walk
                <button type="button" className="link" onClick={overview}>Overview</button>
              </p>
              <StepList maneuvers={maneuvers} destinationName={destination.label} activeIndex={stepIndex} onSelect={selectStep} />
            </>
          ) : null}
          {state.status === 'idle' ? <p className="hint">Choose an entrance and a destination, or click a store on the map.</p> : null}
        </section>
      </aside>
      <main className="map-wrap">
        <VenueMapView
          className="map"
          createMap={createMap}
          Marker={maplibregl.Marker as unknown as MarkerConstructor}
          levelId={levelId}
          onLevelChange={setLevelId}
          labels
          cartography
          wayfindTheme={mapTheme}
          onClick={onMapClick}
          onSelect={onMapSelect}
          onReady={onReady}
        >
          <RouteLayer route={route} progressM={progressM} fit />
          <MapUnitList className="unit-list" />
          <MapControls className="map-controls" />
          <MapExtras entranceId={entranceId || null} highlightedSpaceId={highlighted} />
        </VenueMapView>
      </main>
    </div>
  );
}
