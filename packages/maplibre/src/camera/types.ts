/** The subset of maplibre-gl's Map the camera director uses. A real Map must be assignable to it. */
export interface CameraMapLike {
  easeTo(options: Record<string, unknown>, eventData?: unknown): unknown;
  jumpTo(options: Record<string, unknown>, eventData?: unknown): unknown;
  stop(): unknown;
  getCenter(): { lng: number; lat: number };
  getZoom(): number;
  getBearing(): number;
  getPitch(): number;
  getMaxPitch(): number;
  getContainer(): HTMLElement;
  on(type: string, listener: (event: any) => void): unknown;
  off(type: string, listener: (event: any) => void): unknown;
}
