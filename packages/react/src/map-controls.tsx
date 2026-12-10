import type { CSSProperties } from 'react';
import { DEFAULT_MESSAGES } from '@wayfind-sdk/maplibre/interaction';
import type { A11yMessages, VenueMapController } from '@wayfind-sdk/maplibre';
import { useVenueMap } from './venue-map-view.js';

export interface MapControlsProps {
  className?: string;
  style?: CSSProperties;
  /** Degrees one press of the rotate button turns the map. Default 45. */
  rotateStepDeg?: number;
}

const MOVE_MS = 250;
const TILTED_PITCH = 45;
const FLAT_MAX_PITCH = 30;
const FIT_PADDING_PX = 40;

function moveMs(): number {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true ? 0 : MOVE_MS;
}

/** One-pointer replacements for pinch, two-finger rotate and two-finger tilt, plus a way back to the whole floor (A5). */
function actions(controller: VenueMapController, rotateStepDeg: number): Array<[label: keyof A11yMessages, run: () => void]> {
  const { map } = controller;
  const duration = moveMs();
  return [
    ['zoomIn', () => map.easeTo({ zoom: map.getZoom() + 1, duration })],
    ['zoomOut', () => map.easeTo({ zoom: map.getZoom() - 1, duration })],
    ['rotate', () => map.easeTo({ bearing: map.getBearing() + rotateStepDeg, duration })],
    ['pitch', () => map.easeTo({ pitch: map.getPitch() >= FLAT_MAX_PITCH ? 0 : Math.min(TILTED_PITCH, map.getMaxPitch()), duration })],
    [
      'recentre',
      () => {
        const [west, south, east, north] = controller.venue.bounds(controller.getLevel());
        map.fitBounds([[west, south], [east, north]], { padding: FIT_PADDING_PX, duration });
      },
    ],
  ];
}

/** Unstyled buttons that zoom, rotate, tilt and recentre the map. Host apps style them; labels come from the controller's `messages`. */
export function MapControls(props: Readonly<MapControlsProps>): React.JSX.Element | null {
  const { className, style, rotateStepDeg = 45 } = props;
  const controller = useVenueMap();
  if (!controller) return null;
  const messages = { ...DEFAULT_MESSAGES, ...controller.messages };
  return (
    <div role="group" aria-label={messages.controls} className={className} style={style}>
      {actions(controller, rotateStepDeg).map(([label, run]) => (
        <button key={label} type="button" onClick={run}>
          {messages[label]}
        </button>
      ))}
    </div>
  );
}
