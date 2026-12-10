import { sharedTokens } from './shared.js';
import type { WayfindTheme } from './types.js';

export const darkTheme: WayfindTheme = {
  name: 'wayfind-dark',
  scheme: 'dark',
  color: {
    background: '#0c1118',
    floor: '#1a212b',
    floorEdge: '#56626f',
    void: '#0c1118',
    unit: {
      default: '#503d5f',
      byCategory: {
        unit: '#5d491f',
        walkway: '#3f382e',
        restroom: '#134e83',
        parking: '#5f5c4d',
        nonpublic: '#4d4b4f',
        other: '#503d5f',
      },
      wall: { darken: 0.55 },
      hover: '#8a6d1f',
      selected: '#ffd166',
      selectedWall: '#c9a13a',
      disabled: '#2a313b',
      focusRing: '#ffe9a8',
    },
    label: { text: '#f1f4f8', halo: '#0c1118', muted: '#b9c2cd', onSelected: '#101820' },
    route: { line: '#8ab4ff', casing: '#0c1118', walked: '#6d7783', walkedCasing: '#0c1118', glow: '#3b6fd4', chevron: '#0c1118' },
    connector: { elevator: '#5fc7a6', escalator: '#c3a1f2', stairs: '#e6b567', ramp: '#5fc7a6', icon: '#0c1118' },
    marker: { here: '#8ab4ff', hereRing: '#0c1118', step: '#8ab4ff', stepText: '#0c1118', destination: '#ff7b6b', entrance: '#f1f4f8' },
    ghost: { fill: '#232b36', edge: '#3a4552' },
    shadow: '#000000',
  },
  ...sharedTokens,
  light: {
    anchor: 'viewport',
    position: [1.15, 210, 30],
    color: '#ffffff',
    intensity: 0.3,
    roofCompensation: 12,
    verticalGradient: false,
  },
  shadow: { contactWidthPx: 4, contactBlurPx: 3, contactOpacity: 0.55, dropOffsetPx: [2, 3], dropOpacity: 0.25 },
};
