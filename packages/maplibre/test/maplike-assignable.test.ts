import { describe, it } from 'vitest';
import type { MapLike } from '../src/types.js';

describe('types', () => {
  it('maplibre-gl Map is assignable to MapLike', () => {
    // Compile-time only: `npm run typecheck` fails if the assignment is rejected.
    const assign = (_m: MapLike): void => undefined;
    const check = (m: import('maplibre-gl').Map): void => assign(m);
    void check;
  });
});
