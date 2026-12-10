import type { LevelId } from '@wayfind-sdk/core';
import { ICON_PREFIX } from '../icons/register.js';
import type { WayfindTheme } from '../theme/types.js';

export const CONNECTOR_SOURCE_IDS = { forms: 'wf-connectors', icons: 'wf-connector-icons' } as const;
export const CONNECTOR_LAYER_IDS = { form: 'wf-connector', icon: 'wf-connector-icon' } as const;

type Spec = { id: string } & Record<string, unknown>;

const levelIs = (levelId: LevelId): unknown[] => ['==', ['get', 'levelId'], levelId];

/** Colour by connector kind. Kind is also carried by form (shaft, solid steps, floating slabs) and by icon, never by colour alone. */
export function connectorColor(theme: WayfindTheme): unknown {
  const { connector } = theme.color;
  return ['match', ['get', 'kind'], 'elevator', connector.elevator, 'escalator', connector.escalator, 'stairs', connector.stairs, connector.ramp];
}

/** The connector forms of one level as an extrusion; heights come from each feature, so one layer serves every connector. */
export function connectorFormLayer(theme: WayfindTheme, levelId: LevelId, opacity: number): Spec {
  return {
    id: `${CONNECTOR_LAYER_IDS.form}~${levelId}`,
    type: 'fill-extrusion',
    source: CONNECTOR_SOURCE_IDS.forms,
    filter: levelIs(levelId),
    paint: {
      'fill-extrusion-color': connectorColor(theme),
      'fill-extrusion-base': ['get', 'base'],
      'fill-extrusion-height': ['get', 'top'],
      'fill-extrusion-vertical-gradient': theme.light.verticalGradient,
      'fill-extrusion-opacity': opacity,
    },
  };
}

/** The icon of each connector of one level, standing on top of its form. */
export function connectorIconLayer(theme: WayfindTheme, levelId: LevelId, opacity: number): Spec {
  return {
    id: `${CONNECTOR_LAYER_IDS.icon}~${levelId}`,
    type: 'symbol',
    source: CONNECTOR_SOURCE_IDS.icons,
    minzoom: theme.lod.contactMinZoom,
    filter: levelIs(levelId),
    layout: { 'icon-image': ['concat', ICON_PREFIX, ['get', 'icon']], 'icon-size': 1, 'icon-allow-overlap': true, 'symbol-height-offset': ['get', 'top'] },
    paint: { 'icon-opacity': opacity },
  };
}
