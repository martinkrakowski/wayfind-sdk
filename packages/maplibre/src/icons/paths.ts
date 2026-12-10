/**
 * The amenity icon family: thirteen glyphs on a 24 px grid, drawn for this project and released under the
 * package licence (MIT). Nothing is traced from or derived from another icon set. Each glyph is a set of
 * one SVG path of stroked segments (round caps and joins, 1.8 wide) inside a 12 px square at the centre
 * of the grid, so the same data draws on a badge of any colour. A dot is a zero-length segment such as `M12 6.5v.01`.
 */
export type IconName =
  | 'restroom'
  | 'accessible-restroom'
  | 'elevator'
  | 'escalator'
  | 'stairs'
  | 'entrance'
  | 'parking'
  | 'information'
  | 'atm'
  | 'food'
  | 'first-aid'
  | 'baby-care'
  | 'exit';

export const ICON_PATHS: Readonly<Record<IconName, string>> = {
  restroom: 'M8 6.2v.01M16 6.2v.01M8 9.5v3.5M8 13l-1.3 4.8M8 13l1.3 4.8M5.8 10.3h4.4M16 9.5v3.5M16 13l-1.3 4.8M16 13l1.3 4.8M13.8 10.3h4.4M12 6v12',
  'accessible-restroom': 'M11 5.6v.01M11 8.6v5h4.2l2 4.2M11 10.8h3.6M9.4 11.4a4.2 4.2 0 1 0 5.8 6',
  elevator: 'M7 5.5h10v13H7zM10 10.2l2-2.4 2 2.4M10 13.8l2 2.4 2-2.4',
  escalator: 'M5.5 17h3.2l6-6h3.8M14 17h4.5v-4.5M18.5 17l-4-4',
  stairs: 'M5.5 17.5h3.8v-3.8h3.8v-3.8h3.8V6.1',
  entrance: 'M13.5 5.5h4.5v13h-4.5M5.5 12h8M10.5 9l3 3-3 3',
  parking: 'M9 18.5v-13h3.8a3.6 3.6 0 0 1 0 7.2H9',
  information: 'M12 6.4v.01M12 10.5v8',
  atm: 'M5.5 8h13v8h-13zM12 10.4a1.6 1.6 0 1 0 .01 0M7.6 12v.01M16.4 12v.01',
  food: 'M7.5 5.5v3.6a2 2 0 0 0 4 0V5.5M9.5 11.2v7.3M16 18.5v-13c-2 1.4-2.6 4-2.6 6.4H16',
  'first-aid': 'M12 6v12M6 12h12',
  'baby-care': 'M12 5v1.8M9.4 8.2h5.2M10 8.2v10.3h4V8.2M10 12.2h4',
  exit: 'M10.5 5.5H6v13h4.5M10.5 12h8M15.5 9l3 3-3 3',
};

export const ICON_NAMES = Object.keys(ICON_PATHS) as IconName[];
