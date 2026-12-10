import { createTheme } from './createTheme.js';
import { lightTheme } from './light.js';

/** Used under `prefers-contrast: more`: white floor, black ink, heavy walls, strong selection. */
export const highContrastTheme = createTheme(lightTheme, {
  name: 'wayfind-high-contrast',
  color: {
    background: '#ffffff',
    floor: '#ffffff',
    floorEdge: '#000000',
    unit: { wall: { darken: 0.55 }, selected: '#0000b3', selectedWall: '#00005c', focusRing: '#000000' },
    label: { text: '#000000', muted: '#000000' },
    route: { line: '#0000b3', walked: '#4d4d4d' },
    shadow: '#000000',
  },
  light: { intensity: 0.4, roofCompensation: 7 },
});
