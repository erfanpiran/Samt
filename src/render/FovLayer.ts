import { Group, type Mesh, type Plane, type Scene } from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { eqjToScene } from '../core/coordinates/displayAxes';
import { applyMatrix, transpose, type Matrix3 } from '../core/coordinates/frames';
import type { Vec3 } from '../core/geometry/vector';
import { FOV_PALETTE } from './palette';
import { projectToScreen, type ViewBasis } from './picking';
import { frameToSceneMatrix } from './ReferenceLayer';

/** Display offset only (just above the construction lines). */
const FOV_RADIUS = 1.009;

export interface FovRenderModel {
  /** Current EQJ → ENU rotation of the observer (the same matrix as the horizon guides). */
  readonly eqjToHorizontal: Matrix3;
  /** Sky trace of the rectangular perspective frustum (ENU, closed), or null when hidden. */
  readonly frustum: readonly Vec3[] | null;
  /** Small circle of the optional circular cone (ENU, closed), or null when off. */
  readonly cone: readonly Vec3[] | null;
  /** View centre (ENU unit vector). */
  readonly forward: Vec3;
}

interface Options {
  readonly scene: Scene;
  readonly overlayParent: HTMLElement;
  readonly frontPlane: Plane;
  readonly backPlane: Plane;
}

/**
 * The first-person camera's field of view drawn on the external sphere (P07): the rectangular frustum's sky trace
 * (four great-circle arcs) and, separately, the optional circular cone (a small circle, dashed). Both curves come
 * from core/view/skyCamera — the same camera model that drives the first-person view. Owns its resources.
 */
export class FovLayer {
  private readonly group = new Group();
  private readonly center: HTMLDivElement;
  private materials: LineMaterial[] = [];
  private model: FovRenderModel | null = null;
  private showBackSide = true;
  private width = 1;
  private height = 1;
  private counts = { frustum: 0, cone: 0 };

  constructor(private readonly options: Options) {
    this.group.name = 'field-of-view';
    this.group.matrixAutoUpdate = false;
    options.scene.add(this.group);
    this.center = document.createElement('div');
    this.center.className = 'fov-center is-hidden';
    this.center.setAttribute('aria-hidden', 'true');
    this.center.dataset.testid = 'fov-center';
    options.overlayParent.appendChild(this.center);
  }

  setModel(model: FovRenderModel | null, showBackSide: boolean): void {
    this.model = model;
    this.showBackSide = showBackSide;
    this.clear();
    if (!model) {
      this.center.classList.add('is-hidden');
      return;
    }
    this.group.matrix.copy(frameToSceneMatrix(model.eqjToHorizontal));
    this.group.matrixWorldNeedsUpdate = true;
    if (model.frustum) this.addCurve(model.frustum, FOV_PALETTE.frustum, FOV_PALETTE.frustumBack, 2.2, false);
    if (model.cone) this.addCurve(model.cone, FOV_PALETTE.cone, FOV_PALETTE.coneBack, 2, true);
    this.counts = { frustum: model.frustum ? model.frustum.length : 0, cone: model.cone ? model.cone.length : 0 };
  }

  setShowBackSide(show: boolean): void {
    this.showBackSide = show;
    for (const child of this.group.children) if (child.userData.side === 'back') child.visible = show;
  }

  setResolution(width: number, height: number): void {
    this.width = width;
    this.height = height;
    for (const material of this.materials) material.resolution.set(width, height);
  }

  get debug(): { frustumPoints: number; conePoints: number } {
    return { frustumPoints: this.counts.frustum, conePoints: this.counts.cone };
  }

  exportCenter(): Vec3 | null {
    return this.model ? eqjToScene(applyMatrix(transpose(this.model.eqjToHorizontal), this.model.forward)) : null;
  }

  updateOverlay(basis: ViewBasis): void {
    const model = this.model;
    if (!model) return;
    const eqj = applyMatrix(transpose(model.eqjToHorizontal), model.forward);
    const s = projectToScreen(basis, eqjToScene(eqj));
    this.center.classList.toggle('is-hidden', false);
    this.center.classList.toggle('is-back', s.depth < 0);
    this.center.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
  }

  dispose(): void {
    this.clear();
    this.options.scene.remove(this.group);
    this.center.remove();
  }

  private clear(): void {
    for (const child of [...this.group.children]) {
      const line = child as Mesh;
      line.geometry?.dispose();
      const material = line.material;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
      this.group.remove(child);
    }
    this.materials = [];
    this.counts = { frustum: 0, cone: 0 };
  }

  private material(color: number, width: number, side: 'front' | 'back', dashed: boolean): LineMaterial {
    const back = side === 'back';
    const material = new LineMaterial({ color, linewidth: back ? Math.max(1, width * 0.8) : width, transparent: back, opacity: back ? 0.9 : 1, depthWrite: false, dashed: dashed || back, dashSize: 0.025, gapSize: 0.018 });
    material.clippingPlanes = [back ? this.options.backPlane : this.options.frontPlane];
    if (back) material.depthTest = false;
    material.resolution.set(this.width, this.height);
    this.materials.push(material);
    return material;
  }

  private addCurve(points: readonly Vec3[], front: number, back: number, width: number, dashed: boolean): void {
    const positions = new Float32Array(points.length * 3);
    points.forEach((v, i) => {
      positions[i * 3] = v[0] * FOV_RADIUS;
      positions[i * 3 + 1] = v[1] * FOV_RADIUS;
      positions[i * 3 + 2] = v[2] * FOV_RADIUS;
    });
    const geometry = new LineGeometry();
    geometry.setPositions(positions);
    const frontLine = new Line2(geometry, this.material(front, width, 'front', dashed));
    frontLine.computeLineDistances();
    frontLine.renderOrder = 7;
    frontLine.userData.side = 'front';
    const backLine = new Line2(geometry, this.material(back, width, 'back', dashed));
    backLine.computeLineDistances();
    backLine.renderOrder = 2;
    backLine.userData.side = 'back';
    backLine.visible = this.showBackSide;
    this.group.add(frontLine, backLine);
  }
}
