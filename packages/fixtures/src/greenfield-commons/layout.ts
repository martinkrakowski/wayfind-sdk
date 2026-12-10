/** Compact layout tables for Greenfield Commons. Grid units are metres (x east, y north). */

export type Rect = readonly [x1: number, y1: number, x2: number, y2: number];
export type LevelKey = 'p1' | 'l1' | 'l2';
export type Traffic = 'high' | 'medium' | 'low';
export type HoursKey = 'retail' | 'food' | 'anchor' | 'closedMon';
export type Localized = string | { readonly en: string; readonly fr: string };

export interface Occ {
  readonly slug: string;
  readonly name: Localized;
  readonly cats: readonly string[];
  readonly traffic: Traffic;
  readonly hours: HoursKey;
}

export interface Door {
  readonly x: number;
  readonly y: number;
  /** The walkway space the door opens onto. */
  readonly front: string;
  /** Node to join; by default the concourse node straight across at y = 45. */
  readonly link?: string;
}

export interface SpaceDef {
  readonly id: string;
  readonly level: LevelKey;
  readonly rect: Rect;
  readonly category: 'unit' | 'walkway' | 'restroom' | 'parking' | 'nonpublic';
  readonly name?: Localized;
  readonly occ?: Occ;
  readonly door?: Door;
}

export interface NodeDef {
  readonly id: string;
  readonly level: LevelKey;
  readonly x: number;
  readonly y: number;
  readonly spaceId?: string;
  readonly openingId?: string;
}

export interface ConnectorDef {
  readonly id: string;
  readonly type: 'stairs' | 'escalator' | 'elevator';
  readonly nodeIds: readonly string[];
  readonly direction: 'both' | 'up' | 'down';
  readonly name: Localized;
}

export const CONCOURSE_Y = 45;
/** Atrium void on L2 (and the walkable court beneath it on L1). */
export const ATRIUM: Rect = [78, 36, 102, 54];

interface RowItem {
  readonly w: number;
  readonly slug: string;
  readonly name: Localized;
  readonly cats: readonly string[];
  readonly traffic: Traffic;
  readonly hours: HoursKey;
  readonly restroom: boolean;
}

interface Row {
  readonly level: 'l1' | 'l2';
  readonly x0: number;
  readonly y0: number;
  readonly y1: number;
  readonly front: number;
  readonly items: readonly RowItem[];
}

/** A shop slot: width, slug, name, group, category, traffic, hours. */
const u = (
  w: number,
  slug: string,
  name: Localized,
  group: string,
  cat: string,
  traffic: Traffic,
  hours: HoursKey = group === 'food' ? 'food' : 'retail',
): RowItem => ({ w, slug, name, cats: [group, cat], traffic, hours, restroom: false });

/** A restroom slot. */
const r = (w: number, slug: string, name: Localized): RowItem => ({
  w,
  slug,
  name,
  cats: [],
  traffic: 'low',
  hours: 'retail',
  restroom: true,
});

const ROWS: readonly Row[] = [
  {
    level: 'l1', x0: 102, y0: 54, y1: 90, front: 54,
    items: [
      u(8, 'thistle-thread', 'Thistle & Thread', 'shopping', 'apparel', 'medium'),
      u(8, 'oakmere-optical', { en: 'Oakmere Optical', fr: 'Optique Oakmere' }, 'services', 'optician', 'low'),
      u(8, 'bramble-bakehouse', 'Bramble Bakehouse', 'food', 'bakery', 'high', 'closedMon'),
      u(8, 'sundial-watches', 'Sundial Watch Co.', 'shopping', 'accessories', 'low'),
      u(8, 'pinecone-toys', 'Pinecone Toy Emporium', 'shopping', 'toys', 'high'),
      u(8, 'velvet-orchid', 'Velvet Orchid Beauty', 'shopping', 'beauty', 'medium'),
      u(8, 'copperleaf-electronics', 'Copperleaf Electronics', 'shopping', 'electronics', 'medium'),
      u(8, 'hollow-reed-books', 'Hollow Reed Books', 'shopping', 'books', 'medium'),
      u(8, 'marlow-finch-shoes', 'Marlow & Finch Shoes', 'shopping', 'apparel', 'medium'),
      u(6, 'ginger-spoon', 'Ginger & Spoon Creamery', 'food', 'dessert', 'high'),
    ],
  },
  {
    level: 'l1', x0: 0, y0: 0, y1: 36, front: 36,
    items: [
      u(8, 'harvest-lane-market', 'Harvest Lane Market', 'shopping', 'grocery', 'high'),
      u(8, 'quill-ink-stationers', 'Quill & Ink Stationers', 'shopping', 'books', 'low'),
      u(8, 'juniper-pharmacy', { en: 'Juniper Pharmacy', fr: 'Pharmacie Juniper' }, 'services', 'pharmacy', 'high'),
      u(8, 'guest-services', { en: 'Guest Services', fr: 'Service à la clientèle' }, 'services', 'information', 'medium'),
      r(8, 'l1-restroom-west', { en: 'Restrooms', fr: 'Toilettes' }),
      r(6, 'l1-family-west', { en: 'Family Restroom', fr: 'Toilettes familiales' }),
      u(8, 'saltwater-sports', 'Saltwater Sports', 'shopping', 'apparel', 'medium'),
      u(8, 'ember-oak-grill', 'Ember & Oak Grill', 'food', 'restaurant', 'high'),
      u(8, 'noodle-lantern', 'Noodle Lantern', 'food', 'restaurant', 'medium'),
      u(8, 'tidepool-pets', 'Tidepool Pet Supply', 'shopping', 'pets', 'low'),
    ],
  },
  {
    level: 'l1', x0: 102, y0: 0, y1: 36, front: 36,
    items: [
      r(6, 'l1-restroom-east', { en: 'Restrooms', fr: 'Toilettes' }),
      u(8, 'amber-wick', 'Amber Wick Candles', 'shopping', 'home', 'low'),
      u(8, 'lark-stitch-fabrics', 'Lark & Stitch Fabrics', 'shopping', 'home', 'low'),
      u(8, 'fable-kids', 'Fable Kids Clothing', 'shopping', 'apparel', 'medium'),
      u(8, 'brightbyte-phones', 'Brightbyte Phones', 'shopping', 'electronics', 'high'),
      u(8, 'mossgate-gifts', 'Mossgate Gifts', 'shopping', 'home', 'low'),
      u(8, 'wren-nest-jewellers', 'Wren & Nest Jewellers', 'shopping', 'accessories', 'low'),
      u(8, 'tangerine-smoothie-bar', 'Tangerine Smoothie Bar', 'food', 'cafe', 'medium'),
      u(8, 'corner-cobbler', { en: 'Corner Cobbler & Keys', fr: 'Cordonnerie du Coin' }, 'services', 'repair', 'low'),
      r(8, 'l1-family-east', { en: 'Family Restroom', fr: 'Toilettes familiales' }),
    ],
  },
  {
    level: 'l2', x0: 0, y0: 54, y1: 90, front: 54,
    items: [
      r(6, 'l2-restroom-west', { en: 'Restrooms', fr: 'Toilettes' }),
      u(8, 'petal-press', 'Petal & Press Florist', 'shopping', 'home', 'low'),
      u(8, 'northbound-outfitters', 'Northbound Outfitters', 'shopping', 'apparel', 'high'),
      u(8, 'cinder-vinyl', 'Cinder Vinyl Records', 'shopping', 'electronics', 'low'),
      u(8, 'lumen-lighting', 'Lumen Lighting House', 'shopping', 'home', 'medium'),
      u(8, 'glasshouse-plants', 'Glasshouse Plants', 'shopping', 'home', 'low', 'closedMon'),
      u(8, 'tallow-sage', 'Tallow & Sage Soap Works', 'shopping', 'beauty', 'low'),
      u(8, 'paper-kite-toys', 'Paper Kite Toys', 'shopping', 'toys', 'medium'),
      u(8, 'hearthstone-homeware', 'Hearthstone Homeware', 'shopping', 'home', 'medium'),
      u(8, 'almond-tree-cafe', 'Almond Tree Café', 'food', 'cafe', 'high'),
    ],
  },
  {
    level: 'l2', x0: 0, y0: 0, y1: 36, front: 36,
    items: [
      u(8, 'sunbeam-activewear', 'Sunbeam Activewear', 'shopping', 'apparel', 'medium'),
      u(8, 'pageturner-comics', 'Pageturner Comics', 'shopping', 'books', 'low', 'closedMon'),
      u(8, 'gadget-garage', 'Gadget Garage', 'shopping', 'electronics', 'high'),
      u(9, 'ivory-lace-bridal', 'Ivory Lace Bridal', 'shopping', 'apparel', 'low'),
      u(9, 'stitch-in-time', { en: 'Stitch in Time Tailors', fr: 'Retouches Point à Temps' }, 'services', 'alterations', 'low'),
    ],
  },
  {
    level: 'l2', x0: 138, y0: 0, y1: 36, front: 36,
    items: [
      u(9, 'orbit-gaming', 'Orbit Gaming', 'shopping', 'electronics', 'high'),
      u(9, 'honeycomb-beauty', 'Honeycomb Beauty Bar', 'shopping', 'beauty', 'medium'),
      u(8, 'rainbow-block-toys', 'Rainbow Block Toys', 'shopping', 'toys', 'high'),
      u(8, 'ridgeline-travel', { en: 'Ridgeline Travel', fr: 'Voyages Ridgeline' }, 'services', 'travel', 'medium'),
      u(8, 'cobalt-dental', { en: 'Cobalt Dental Clinic', fr: 'Clinique dentaire Cobalt' }, 'services', 'dental', 'low'),
    ],
  },
];

export function rows(): readonly Row[] {
  return ROWS;
}

const concourse = (level: 'l1' | 'l2', x: number): string => {
  if (level === 'l1') return x < ATRIUM[0] ? 'sp-l1-concourse-west' : x < ATRIUM[2] ? 'sp-l1-atrium-court' : 'sp-l1-concourse-east';
  return x < 90 ? 'sp-l2-gallery-west' : 'sp-l2-gallery-east';
};
export const frontOf = concourse;

const occ = (slug: string, name: Localized, cats: readonly string[], traffic: Traffic, hours: HoursKey): Occ => ({
  slug, name, cats, traffic, hours,
});

/** Kiosks under 10 m², standing in the walkways. */
const K = (
  level: 'l1' | 'l2',
  slug: string,
  name: Localized,
  cats: readonly string[],
  traffic: Traffic,
  rect: Rect,
  doorY: number,
): SpaceDef => {
  const x = (rect[0] + rect[2]) / 2;
  return {
    id: `sp-${slug}`, level, rect, category: 'unit',
    occ: occ(slug, name, cats, traffic, 'retail'),
    door: { x, y: doorY, front: concourse(level, x) },
  };
};

export const KIOSKS: readonly SpaceDef[] = [
  K('l1', 'pretzel-post', 'Pretzel Post', ['food', 'fast-food'], 'high', [80, 37, 83, 40], 40),
  K('l1', 'charge-and-go', 'Charge & Go', ['shopping', 'electronics'], 'medium', [97, 37, 100, 40], 40),
  K('l1', 'lucky-charm-cart', 'Lucky Charm Cart', ['shopping', 'accessories'], 'low', [80, 50, 83, 53], 50),
  K('l1', 'fresh-press-juice', 'Fresh Press Juice', ['food', 'cafe'], 'low', [97, 50, 100, 53], 50),
  K('l2', 'gilded-nib', 'Gilded Nib Pen Cart', ['shopping', 'books'], 'low', [20, 37, 23, 40], 40),
  K('l2', 'snap-and-shine', 'Snap & Shine Phone Cases', ['shopping', 'electronics'], 'low', [150, 50, 153, 53], 50),
  K('l2', 'cocoa-cart', 'Cocoa Cart', ['food', 'dessert'], 'medium', [120, 37, 123, 40], 40),
];

const FOOD: readonly (readonly [string, string, string, Traffic])[] = [
  ['saffron-table', 'Saffron Table', 'restaurant', 'medium'],
  ['barrel-bun-burgers', 'Barrel & Bun Burgers', 'fast-food', 'high'],
  ['steamed-sealed', 'Steamed & Sealed Dumplings', 'fast-food', 'medium'],
  ['knotted-crust-pizza', 'Knotted Crust Pizza', 'fast-food', 'high'],
  ['honey-crumb-waffles', 'Honey Crumb Waffles', 'dessert', 'medium'],
  ['greenbowl-salads', 'Greenbowl Salads', 'fast-food', 'low'],
  ['mango-tide', 'Mango Tide Juice Co.', 'cafe', 'low'],
  ['spice-route-curry', 'Spice Route Curry House', 'restaurant', 'high'],
];

/** The food court: eight units in two columns facing the shared seating hall. */
export const FOOD_COURT: readonly SpaceDef[] = FOOD.map(([slug, name, cat, traffic], i): SpaceDef => {
  const west = i < 4;
  const row = i % 4;
  const x1 = west ? 42 : 114;
  const doorX = west ? 66 : 114;
  return {
    id: `sp-${slug}`, level: 'l2', rect: [x1, row * 9, x1 + 24, row * 9 + 9], category: 'unit',
    occ: occ(slug, name, ['food', cat], traffic, 'food'),
    door: { x: doorX, y: row * 9 + 4.5, front: 'sp-l2-food-court-seating', link: `sf-${west ? 'w' : 'e'}-${row}` },
  };
});

const W = (id: string, level: LevelKey, rect: Rect, name: Localized): SpaceDef => ({
  id, level, rect, category: 'walkway', name,
});

export const FIXED_SPACES: readonly SpaceDef[] = [
  { id: 'sp-p1-a', level: 'p1', rect: [0, 0, 45, 90], category: 'parking', name: 'P1-A' },
  { id: 'sp-p1-b', level: 'p1', rect: [45, 0, 90, 28], category: 'parking', name: 'P1-B' },
  W('sp-p1-lobby', 'p1', [45, 28, 90, 62], { en: 'Parking Lifts Lobby', fr: 'Hall des ascenseurs du parking' }),
  {
    id: 'sp-p1-restroom', level: 'p1', rect: [45, 62, 67, 90], category: 'restroom',
    name: { en: 'Restrooms', fr: 'Toilettes' }, door: { x: 56, y: 62, front: 'sp-p1-lobby', link: 'p1-56' },
  },
  { id: 'sp-p1-storage', level: 'p1', rect: [67, 62, 90, 90], category: 'nonpublic', name: 'Plant Room' },
  W('sp-l1-concourse-west', 'l1', [0, 36, 78, 54], 'West Concourse'),
  W('sp-l1-atrium-court', 'l1', ATRIUM, { en: 'Atrium Court', fr: "Cour de l'atrium" }),
  W('sp-l1-concourse-east', 'l1', [102, 36, 180, 54], 'East Concourse'),
  W('sp-l1-north-vestibule', 'l1', [78, 54, 102, 90], 'North Entrance Hall'),
  W('sp-l1-transit-plaza', 'l1', [78, 0, 102, 36], 'Transit Plaza'),
  W('sp-l1-west-hall', 'l1', [0, 54, 18, 84], 'West Hall'),
  W('sp-l1-rear-arcade', 'l1', [0, 84, 78, 90], 'Service Arcade'),
  W('sp-l1-east-link', 'l1', [66, 54, 78, 84], 'Anchor Link'),
  {
    id: 'sp-aldermoor-fenwick', level: 'l1', rect: [18, 54, 66, 84], category: 'unit',
    occ: occ('aldermoor-fenwick', {
      en: 'Aldermoor & Fenwick Department Store and Home Galleries',
      fr: 'Grand magasin Aldermoor & Fenwick et galeries maison',
    }, ['shopping', 'apparel', 'home'], 'high', 'anchor'),
    door: { x: 42, y: 54, front: 'sp-l1-concourse-west' },
  },
  W('sp-l2-gallery-west', 'l2', [0, 36, 78, 54], 'West Gallery'),
  W('sp-l2-gallery-east', 'l2', [102, 36, 180, 54], 'East Gallery'),
  W('sp-l2-promenade', 'l2', [78, 54, 102, 90], 'Atrium Promenade'),
  W('sp-l2-food-court-seating', 'l2', [66, 0, 114, 36], { en: 'Food Court Seating', fr: 'Aire de restauration' }),
  {
    id: 'sp-l2-restroom-east', level: 'l2', rect: [102, 54, 114, 90], category: 'restroom',
    name: { en: 'Restrooms', fr: 'Toilettes' }, door: { x: 108, y: 54, front: 'sp-l2-gallery-east' },
  },
  {
    id: 'sp-larkspur-hale', level: 'l2', rect: [114, 54, 180, 90], category: 'unit',
    occ: occ('larkspur-hale', {
      en: 'Larkspur & Hale Home, Garden and Living Emporium',
      fr: 'Emporium Larkspur & Hale maison, jardin et art de vivre',
    }, ['shopping', 'home'], 'high', 'anchor'),
    door: { x: 147, y: 54, front: 'sp-l2-gallery-east' },
  },
];

/** Extra x positions on each level's concourse centre line (connector landings, links, entrances). */
export const CONCOURSE_STOPS: Readonly<Record<'l1' | 'l2', readonly number[]>> = {
  l1: [9, 60, 72, 80, 84, 90, 100, 132, 150, 180],
  l2: [60, 70, 72, 75, 78, 102, 105, 108, 132, 150],
};

const N = (id: string, level: LevelKey, x: number, y: number, spaceId?: string, openingId?: string): NodeDef => ({
  id, level, x, y, ...(spaceId === undefined ? {} : { spaceId }), ...(openingId === undefined ? {} : { openingId }),
});

export const EXTRA_NODES: readonly NodeDef[] = [
  N('p1-a', 'p1', 22, 45, 'sp-p1-a'),
  N('p1-56', 'p1', 56, 45),
  N('p1-60', 'p1', 60, 45),
  N('p1-67', 'p1', 67, 45, 'sp-p1-lobby'),
  N('p1-84', 'p1', 84, 45),
  N('p1-b', 'p1', 67, 14, 'sp-p1-b'),
  N('c1-180', 'l1', 180, CONCOURSE_Y, 'sp-l1-concourse-east', 'op-east-entrance'),
  N('n-l1-north-entrance', 'l1', 90, 90, 'sp-l1-north-vestibule', 'op-north-entrance'),
  N('n-l1-transit-plaza', 'l1', 90, 0, 'sp-l1-transit-plaza', 'op-transit-plaza'),
  N('n-l1-west-hall', 'l1', 9, 69, 'sp-l1-west-hall'),
  N('n-l1-arcade-w', 'l1', 9, 87, 'sp-l1-rear-arcade'),
  N('n-l1-arcade-e', 'l1', 72, 87, 'sp-l1-rear-arcade'),
  N('n-l1-east-link', 'l1', 72, 69, 'sp-l1-east-link'),
  N('n-l2-promenade', 'l2', 90, 57, 'sp-l2-promenade'),
  ...[0, 1, 2, 3].flatMap((i) => [
    N(`sf-w-${i}`, 'l2', 72, i * 9 + 4.5, 'sp-l2-food-court-seating'),
    N(`sf-e-${i}`, 'l2', 108, i * 9 + 4.5, 'sp-l2-food-court-seating'),
  ]),
  N('sf-mid', 'l2', 90, 31.5, 'sp-l2-food-court-seating'),
];

/** Explicit chains of node ids joined by consecutive edges. */
export const EDGE_CHAINS: readonly (readonly string[])[] = [
  ['p1-a', 'p1-56', 'p1-60', 'p1-67', 'p1-84'],
  ['p1-67', 'p1-b'],
  ['n-l1-north-entrance', 'c1-90'],
  ['n-l1-transit-plaza', 'c1-90'],
  ['c1-9', 'n-l1-west-hall', 'n-l1-arcade-w', 'n-l1-arcade-e', 'n-l1-east-link', 'c1-72'],
  ['c2-78', 'n-l2-promenade', 'c2-102'],
  ['sf-w-0', 'sf-w-1', 'sf-w-2', 'sf-w-3', 'c2-72'],
  ['sf-e-0', 'sf-e-1', 'sf-e-2', 'sf-e-3', 'c2-108'],
  ['sf-w-3', 'sf-mid', 'sf-e-3'],
];

export const CONNECTORS: readonly ConnectorDef[] = [
  { id: 'conn-elevator-central', type: 'elevator', nodeIds: ['p1-84', 'c1-84', 'c2-70'], direction: 'both', name: { en: 'Atrium Elevator', fr: "Ascenseur de l'atrium" } },
  { id: 'conn-elevator-east', type: 'elevator', nodeIds: ['c1-132', 'c2-132'], direction: 'both', name: { en: 'East Elevator', fr: 'Ascenseur est' } },
  { id: 'conn-escalator-up', type: 'escalator', nodeIds: ['c1-80', 'c2-75'], direction: 'up', name: { en: 'Atrium Escalator (up)', fr: "Escalator de l'atrium (montée)" } },
  { id: 'conn-escalator-down', type: 'escalator', nodeIds: ['c1-100', 'c2-105'], direction: 'down', name: { en: 'Atrium Escalator (down)', fr: "Escalator de l'atrium (descente)" } },
  { id: 'conn-stairs-west', type: 'stairs', nodeIds: ['p1-60', 'c1-60', 'c2-60'], direction: 'both', name: { en: 'West Stairs', fr: 'Escalier ouest' } },
  { id: 'conn-stairs-east', type: 'stairs', nodeIds: ['c1-150', 'c2-150'], direction: 'both', name: { en: 'East Stairs', fr: 'Escalier est' } },
];
