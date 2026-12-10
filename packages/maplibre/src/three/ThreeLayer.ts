import { Group, Matrix4, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Object3D } from 'three';
import { modelMatrix, projectionMatrixOf } from './mercator.js';
import type { LocalFrame } from './mercator.js';

/** What the layer needs of the map. A real `maplibre-gl` Map has both. */
export interface ThreeMapLike {
  getCanvas(): HTMLCanvasElement;
  triggerRepaint(): void;
}

/** The part of a three.js renderer the layer drives; tests replace it. */
export interface RendererLike {
  autoClear: boolean;
  resetState(): void;
  render(scene: Scene, camera: PerspectiveCamera): void;
  dispose(): void;
}

export type RendererFactory = (canvas: HTMLCanvasElement, gl: WebGLRenderingContext | WebGL2RenderingContext) => RendererLike;

const defaultRenderer: RendererFactory = (canvas, gl) => new WebGLRenderer({ canvas, context: gl, antialias: true });

/**
 * A MapLibre custom layer in `3d` mode: it shares the map's depth buffer, so what it draws is hidden by blocks in front of it.
 * It repaints only when asked (`invalidate`), so an idle map stays idle.
 */
export class ThreeLayer {
  readonly id = 'wf-three';
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;
  readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private readonly group = new Group();
  private readonly mapMatrix = new Matrix4();
  private map: ThreeMapLike | null = null;
  private renderer: RendererLike | null = null;

  constructor(
    frame: LocalFrame,
    private readonly createRenderer: RendererFactory = defaultRenderer,
  ) {
    this.group.matrixAutoUpdate = false;
    this.group.matrix.fromArray(modelMatrix(frame));
    this.group.matrixWorldNeedsUpdate = true;
    this.scene.add(this.group);
    this.camera.matrixAutoUpdate = false;
  }

  /** Adds an object positioned in local metres. */
  add(object: Object3D): void {
    this.group.add(object);
    this.invalidate();
  }

  remove(object: Object3D): void {
    this.group.remove(object);
    this.invalidate();
  }

  invalidate(): void {
    this.map?.triggerRepaint();
  }

  onAdd(map: ThreeMapLike, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.map = map;
    const renderer = this.createRenderer(map.getCanvas(), gl);
    renderer.autoClear = false;
    this.renderer = renderer;
  }

  onRemove(): void {
    this.renderer?.dispose();
    this.renderer = null;
    this.map = null;
  }

  render(_gl: unknown, args: unknown): void {
    const matrix = projectionMatrixOf(args);
    if (!this.renderer || !matrix) return;
    this.mapMatrix.fromArray(Array.from(matrix));
    this.camera.projectionMatrix.copy(this.mapMatrix);
    this.camera.projectionMatrixInverse.copy(this.mapMatrix).invert();
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
  }
}
