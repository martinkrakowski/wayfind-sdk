import type { VenueCollection } from '@wayfind-sdk/core';
import venue from './venue.json' with { type: 'json' };

export { GREENFIELD_COMMONS_BEARING, GREENFIELD_COMMONS_IDS, GREENFIELD_COMMONS_ORIGIN } from './constants.js';

/** Greenfield Commons: an invented three-level mall (CC0). Regenerate with `npm run build:venue`. */
export const greenfieldCommons = venue as unknown as VenueCollection;
