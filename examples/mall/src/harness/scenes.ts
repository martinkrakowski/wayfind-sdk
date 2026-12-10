/** Scenes are data. The golden set, the numeric tests and the manual checklist all use these ids. */
export type SceneVenue = 'greenfield' | 'swatch';

export interface SceneCamera {
  /** Local metres east and north of the shared grid origin. */
  centre: readonly [x: number, y: number];
  zoom: number;
  bearing: number;
  pitch: number;
}

/** A framing call made after the camera jump, so the scene shows what the camera director produces. */
export type SceneFrame =
  | { kind: 'unit'; unitId: string }
  | { kind: 'venue'; padding: { top: number; right: number; bottom: number; left: number } };

export interface Scene {
  id: string;
  venue: SceneVenue;
  levelId?: string;
  camera: SceneCamera;
  frame?: SceneFrame;
  /** Also captured at 390x844, device pixel ratio 2. */
  phone?: boolean;
  /** Quality-bar criteria the scene is evidence for. */
  covers: readonly string[];
}

const ATRIUM_SPOT: SceneCamera['centre'] = [90, 45];
const SHOP_ROW: SceneCamera['centre'] = [58, 62];
const SWATCH_CENTRE: SceneCamera['centre'] = [41, 27];

const band = (id: string, zoom: number): Scene => ({
  id,
  venue: 'greenfield',
  levelId: 'level-l1',
  camera: { centre: SHOP_ROW, zoom, bearing: 20, pitch: 45 },
  covers: ['B5', 'L3'],
});

const ring = (id: string, bearing: number): Scene => ({
  id,
  venue: 'greenfield',
  levelId: 'level-l1',
  camera: { centre: ATRIUM_SPOT, zoom: 19.5, bearing, pitch: 50 },
  covers: ['C2', 'C10'],
});

export const SCENES: readonly Scene[] = [
  { id: 'G01', venue: 'greenfield', levelId: 'level-l1', camera: { centre: ATRIUM_SPOT, zoom: 18.4, bearing: 0, pitch: 0 }, covers: ['C1', 'C4'] },
  { id: 'G02', venue: 'greenfield', levelId: 'level-l1', camera: { centre: ATRIUM_SPOT, zoom: 18.4, bearing: 30, pitch: 45 }, phone: true, covers: ['C1', 'C2', 'C5'] },
  ring('G03', 0),
  ring('G04', 90),
  ring('G05', 180),
  ring('G06', 270),
  { id: 'G07', venue: 'swatch', camera: { centre: SWATCH_CENTRE, zoom: 19.6, bearing: 0, pitch: 0 }, covers: ['C3', 'C8'] },
  band('G08a', 17),
  band('G08b', 18.5),
  band('G08c', 20),
  band('G08d', 22),
  {
    id: 'G23',
    venue: 'greenfield',
    levelId: 'level-l1',
    camera: { centre: SHOP_ROW, zoom: 18, bearing: 20, pitch: 50 },
    frame: { kind: 'unit', unitId: 'sp-oakmere-optical' },
    covers: ['M2', 'M3'],
  },
  {
    id: 'G24',
    venue: 'greenfield',
    levelId: 'level-l1',
    camera: { centre: ATRIUM_SPOT, zoom: 17, bearing: 30, pitch: 45 },
    frame: { kind: 'venue', padding: { top: 40, right: 40, bottom: 260, left: 320 } },
    covers: ['M3'],
  },
];

export function findScene(id: string): Scene {
  const scene = SCENES.find((s) => s.id === id);
  if (!scene) throw new Error(`Unknown scene "${id}". Known: ${SCENES.map((s) => s.id).join(', ')}`);
  return scene;
}
