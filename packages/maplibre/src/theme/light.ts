import { sharedTokens } from './shared.js';
import type { WayfindTheme } from './types.js';

export const lightTheme: WayfindTheme = {
  name: 'wayfind-light',
  scheme: 'light',
  color: {
    background: '#e4e8ee',
    floor: '#f6f7f9',
    floorEdge: '#9aa4b2',
    void: '#e4e8ee',
    unit: {
      default: '#cebfdd',
      byCategory: {
        unit: '#f5bb90',
        walkway: '#e2e6eb',
        restroom: '#aac8ff',
        parking: '#acaab2',
        nonpublic: '#c9cac1',
        other: '#cebfdd',
      },
      wall: { darken: 0.3 },
      hover: '#ffe08a',
      selected: '#1b4fb8',
      selectedWall: '#123a8c',
      disabled: '#d5d7db',
      focusRing: '#0a3d91',
    },
    label: { text: '#1c2733', halo: '#ffffff', muted: '#46525f', onSelected: '#ffffff' },
    route: { line: '#0b4fd0', casing: '#ffffff', walked: '#7d8794', walkedCasing: '#ffffff', glow: '#7aa7ff', chevron: '#ffffff' },
    connector: { elevator: '#2b6e5a', escalator: '#7a4fb0', stairs: '#8a5a1c', ramp: '#2b6e5a', icon: '#ffffff' },
    marker: { here: '#0b4fd0', hereRing: '#ffffff', step: '#0b4fd0', stepText: '#ffffff', destination: '#c4281c', entrance: '#1c2733' },
    ghost: { fill: '#dde1e8', edge: '#b4bcc7' },
    shadow: '#1c2733',
  },
  ...sharedTokens,
  light: {
    anchor: 'viewport',
    position: [1.15, 210, 30],
    color: '#ffffff',
    intensity: 0.4,
    roofCompensation: 7,
    verticalGradient: false,
  },
  shadow: { contactWidthPx: 4, contactBlurPx: 3, contactOpacity: 0.28, dropOffsetPx: [2, 3], dropOpacity: 0.12 },
};
