import type { MapLike } from '../types.js';

/**
 * Recover from losing the WebGL context (quality bar B7). MapLibre rebuilds its own GPU resources when the
 * context returns, but only if the loss event is cancelled, which lets the browser restore the context. This
 * cancels the event, asks for a repaint on restore and calls `onRestored`. Returns a function that stops listening.
 */
export function watchContextLoss(map: MapLike, onRestored?: () => void): () => void {
  const canvas = map.getCanvas();
  const lost = (event: Event): void => event.preventDefault();
  const restored = (): void => {
    map.triggerRepaint?.();
    onRestored?.();
  };
  canvas.addEventListener?.('webglcontextlost', lost);
  canvas.addEventListener?.('webglcontextrestored', restored);
  return () => {
    canvas.removeEventListener?.('webglcontextlost', lost);
    canvas.removeEventListener?.('webglcontextrestored', restored);
  };
}
