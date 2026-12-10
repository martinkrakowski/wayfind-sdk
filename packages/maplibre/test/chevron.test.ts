// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { drawChevron } from '../src/route/chevron.js';
import { lightTheme } from '../src/theme/index.js';

describe('drawChevron', () => {
  it('draws on a canvas that is read back in software, so a theme switch never waits on the GPU', () => {
    // A read-back from a GPU-backed canvas blocks until the GPU is idle: 50 to 600 ms per theme switch when the
    // map was drawing (P8 frame-time investigation). `willReadFrequently` keeps the canvas on the CPU.
    const context = { strokeStyle: '', lineWidth: 0, lineCap: '', lineJoin: '', beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), getImageData: vi.fn(() => ({ width: 1, height: 1, data: new Uint8ClampedArray(4) })) };
    const getContext = vi.fn(() => context);
    const doc = { createElement: () => ({ width: 0, height: 0, getContext }) } as unknown as Document;
    expect(drawChevron(lightTheme, doc)).not.toBeNull();
    expect(getContext).toHaveBeenCalledWith('2d', { willReadFrequently: true });
  });

  it('returns null where there is no document or no 2D context', () => {
    expect(drawChevron(lightTheme, undefined)).toBeNull();
    const doc = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) } as unknown as Document;
    expect(drawChevron(lightTheme, doc)).toBeNull();
  });
});
