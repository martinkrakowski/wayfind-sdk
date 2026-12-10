import type { LngLat, LocalizedString, Space, Venue } from '@wayfind-sdk/core';
import type { WayfindTheme } from '../theme/types.js';
import { heightOf } from '../geometry/derive.js';
import type { IconName } from '../icons/paths.js';
import type { LabelFeature, LabelKind, LabelProps } from './prepare.js';

export function pointFeature(at: LngLat, props: LabelProps): LabelFeature {
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [at[0], at[1]] }, properties: props };
}

/** Occupant and point-of-interest categories that have an icon of the same name. */
const AMENITY_CATEGORIES: readonly string[] = ['information', 'atm', 'first-aid', 'baby-care', 'exit'];

type Localise = (name: LocalizedString | undefined) => string | undefined;

function spaceIcon(space: Space): IconName | undefined {
  if (space.category === 'parking') return 'parking';
  if (space.category !== 'restroom') return undefined;
  return space.ext?.accessible === true ? 'accessible-restroom' : 'restroom';
}

/** Icon features for every amenity the venue describes: restrooms, parking, connectors, entrances and categorised occupants and POIs. */
export function amenityFeatures(venue: Venue, theme: WayfindTheme, name: Localise): LabelFeature[] {
  const out: LabelFeature[] = [];
  const add = (at: LngLat, id: string, levelId: string, icon: IconName, text: LocalizedString | undefined, height = 0, kind: LabelKind = 'amenity'): void => {
    out.push(pointFeature(at, { id, levelId, kind, text: name(text) ?? '', icon, minZoom: 0, sortKey: 0, height }));
  };
  const roofOf = (space: Space): number => heightOf(space, theme.elevation) + theme.elevation.roofCap;
  const iconOf = (categories: readonly string[]): IconName | undefined => categories.find((c) => AMENITY_CATEGORIES.includes(c)) as IconName | undefined;

  for (const space of venue.spaces) {
    const icon = spaceIcon(space);
    if (icon) add(space.center, space.id, space.levelId, icon, space.name, roofOf(space));
  }
  for (const occupant of venue.occupants) {
    const space = venue.space(occupant.spaceIds[0] ?? '');
    const icon = iconOf(occupant.categories);
    if (icon && space) add(space.center, space.id, space.levelId, icon, occupant.name, roofOf(space));
  }
  for (const poi of venue.pois) {
    const icon = iconOf(poi.categories);
    if (icon) add(poi.position, poi.id, poi.levelId, icon, poi.name);
  }
  for (const connector of venue.connectors) {
    if (connector.type === 'ramp') continue;
    for (const node of venue.nodes.filter((n) => connector.nodeIds.includes(n.id))) {
      add(node.position, `${connector.id}:${node.id}`, node.levelId, connector.type, connector.name);
    }
  }
  for (const opening of venue.openings) {
    if (opening.entrance) add(opening.position, opening.id, opening.levelId, 'entrance', opening.name, 0, 'entrance');
  }
  return out;
}
