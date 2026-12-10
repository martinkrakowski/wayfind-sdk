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
/** A route to draw in a scene, asked of the venue's own router. Progress is a fraction of the whole route. */
export interface SceneRoute {
  origin: string;
  destination: string;
  via?: readonly string[];
  stepFree?: boolean;
  progress?: number;
}

export interface Scene {
  id: string;
  venue: SceneVenue;
  levelId?: string;
  camera: SceneCamera;
  frame?: SceneFrame;
  route?: SceneRoute;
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

const ENTRANCE_RUN: Pick<SceneRoute, 'origin' | 'destination'> = { origin: 'op-north-entrance', destination: 'op-east-entrance' };
/** West Hall to the Anchor Link along the service arcade, which runs behind the west anchor block. */
const BEHIND_ANCHOR: Pick<SceneRoute, 'origin' | 'destination'> = { origin: 'sp-l1-west-hall', destination: 'sp-l1-east-link' };

const routed = (id: string, camera: SceneCamera, route: SceneRoute, covers: readonly string[], phone = false): Scene => ({
  id,
  venue: 'greenfield',
  levelId: 'level-l1',
  camera,
  route,
  covers,
  ...(phone ? { phone } : {}),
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
  routed('G12', { centre: [135, 66], zoom: 18.1, bearing: 0, pitch: 0 }, { ...ENTRANCE_RUN, progress: 0 }, ['R1', 'R2', 'R5', 'M3'], true),
  routed('G13', { centre: [100, 50], zoom: 19.6, bearing: 0, pitch: 40 }, { ...ENTRANCE_RUN, progress: 0.4 }, ['R3', 'R4', 'M5']),
  routed('G14', { centre: [90, 66], zoom: 21.5, bearing: 180, pitch: 68 }, { ...ENTRANCE_RUN, progress: 0.15 }, ['R1', 'R2', 'M2'], true),
  routed('G15', { centre: [40, 80], zoom: 19.6, bearing: 0, pitch: 68 }, { ...BEHIND_ANCHOR, progress: 0 }, ['R1', 'R2']),
  routed('G16', { centre: [12, 84], zoom: 21.8, bearing: 20, pitch: 30 }, { ...BEHIND_ANCHOR, progress: 0.1 }, ['R6']),
  routed('G17', { centre: [40, 78], zoom: 18.9, bearing: 0, pitch: 40 }, { ...BEHIND_ANCHOR, via: ['sp-l1-rear-arcade'], progress: 0.3 }, ['R8']),
];

export function findScene(id: string): Scene {
  const scene = SCENES.find((s) => s.id === id);
  if (!scene) throw new Error(`Unknown scene "${id}". Known: ${SCENES.map((s) => s.id).join(', ')}`);
  return scene;
}
