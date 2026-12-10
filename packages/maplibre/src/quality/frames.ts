import type { MapLike } from '../types.js';

/**
 * Report the time between drawn frames while the camera is moving, and only then: an idle map draws nothing, so
 * its gaps say nothing about speed. Returns a function that stops watching.
 */
export function watchMoveFrames(map: MapLike, onFrame: (frameMs: number) => void, onMoveEnd: () => void): () => void {
  let last = 0;
  const render = (): void => {
    const at = performance.now();
    onFrame(at - last);
    last = at;
  };
  const start = (): void => {
    last = performance.now();
    map.on('render', render);
  };
  const end = (): void => {
    map.off('render', render);
    onMoveEnd();
  };
  map.on('movestart', start);
  map.on('moveend', end);
  return () => {
    map.off('render', render);
    map.off('movestart', start);
    map.off('moveend', end);
  };
}
