import { Group, Matrix4, type Mesh, type Plane, type Scene } from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { EQJ_TO_SCENE } from '../core/coordinates/displayAxes';
import { multiply, transpose, type Matrix3 } from '../core/coordinates/frames';
import type { ReferenceSet } from '../core/coordinates/referenceGuides';
import type { Vec3 } from '../core/geometry/vector';
import { REFERENCE_PALETTE } from './palette';

/** Radial layering hierarchy (Stage P28 §3.2): base graticule 1.0005, Horizon 1.002, Ecliptic/Galactic/Meridian 1.004. */
const REFERENCE_RADIUS_BY_GROUP: Readonly<Record<ReferenceGroupId, number>> = {
  horizonGrid: 1.0005,
  eclipticGrid: 1.0005,
  galacticGrid: 1.0005,
  horizon: 1.002,
  ecliptic: 1.004,
  galactic: 1.004,
  meridian: 1.004,
};
const REFERENCE_ORDER_BY_GROUP: Readonly<Record<ReferenceGroupId, { front: number; back: number }>> = {
  horizonGrid: { front: 3, back: 2 },
  eclipticGrid: { front: 3, back: 2 },
  galacticGrid: { front: 3, back: 2 },
  horizon: { front: 4, back: 2 },
  ecliptic: { front: 5, back: 2 },
  galactic: { front: 5, back: 2 },
  meridian: { front: 5, back: 2 },
};

export type ReferenceGroupId = keyof typeof REFERENCE_PALETTE;

interface Options {
  readonly scene: Scene;
  readonly frontPlane: Plane;
  readonly backPlane: Plane;
}

/**
 * Lines of the ecliptic, galactic and horizontal frames (planes, grids, meridian). Each group's geometry is the
 * constant source-frame curve set from core/coordinates/referenceGuides; the group's object matrix is
 * EQJ_TO_SCENE · Mᵀ (frame → EQJ → display), so observer/time changes only update a matrix — no geometry is rebuilt
 * during playback. Owns and disposes every resource it creates.
 */
export function frameToSceneMatrix(eqjToFrame: Matrix3): Matrix4 {
  const m = multiply(EQJ_TO_SCENE, transpose(eqjToFrame));
  return new Matrix4().set(m[0][0], m[0][1], m[0][2], 0, m[1][0], m[1][1], m[1][2], 0, m[2][0], m[2][1], m[2][2], 0, 0, 0, 0, 1);
}

export class ReferenceLayer {
  private readonly groups = new Map<ReferenceGroupId, Group>();
  private readonly built = new Set<ReferenceGroupId>();
  private readonly sources = new Map<ReferenceGroupId, Matrix3>();
  private materials = new Map<ReferenceGroupId, LineMaterial[]>();
  private visible: Partial<Record<ReferenceGroupId, boolean>> = {};
  private showBackSide = true;
  private width = 1;
  private height = 1;

  constructor(private readonly options: Options) {
    for (const id of Object.keys(REFERENCE_PALETTE) as ReferenceGroupId[]) {
      const group = new Group();
      group.name = `reference-${id}`;
      group.visible = false;
      group.matrixAutoUpdate = false;
      options.scene.add(group);
      this.groups.set(id, group);
    }
  }

  setReferences(set: ReferenceSet): void {
    const { local, matrices } = set;
    this.update('ecliptic', matrices.ecliptic, [local.ecliptic.plane]);
    this.update('eclipticGrid', matrices.ecliptic, local.ecliptic.grid);
    this.update('galactic', matrices.galactic, [local.galactic.plane]);
    this.update('galacticGrid', matrices.galactic, local.galactic.grid);
    this.update('horizon', matrices.horizon, [local.horizon.plane]);
    this.update('horizonGrid', matrices.horizon, local.horizon.grid);
    this.update('meridian', matrices.horizon, [local.meridian]);
    this.applyVisibility();
  }

  /** Debug/test: how many times group geometry was (re)built since creation. */
  get geometryBuilds(): number {
    return this.builds;
  }

  private builds = 0;

  setVisibility(visible: Partial<Record<ReferenceGroupId, boolean>>, showBackSide: boolean): void {
    this.visible = visible;
    this.showBackSide = showBackSide;
    this.applyVisibility();
  }

  setResolution(width: number, height: number): void {
    this.width = width;
    this.height = height;
    for (const list of this.materials.values()) for (const material of list) material.resolution.set(width, height);
  }

  /** Debug/test: number of line objects per visible group. */
  visibleLineCounts(): Partial<Record<ReferenceGroupId, number>> {
    const counts: Partial<Record<ReferenceGroupId, number>> = {};
    for (const [id, group] of this.groups) if (group.visible) counts[id] = group.children.filter((c) => c.visible).length;
    return counts;
  }

  dispose(): void {
    for (const id of this.groups.keys()) this.clear(id);
    this.built.clear();
    for (const group of this.groups.values()) this.options.scene.remove(group);
    this.groups.clear();
  }

  private applyVisibility(): void {
    for (const [id, group] of this.groups) {
      group.visible = this.visible[id] === true;
      for (const child of group.children) if (child.userData.side === 'back') child.visible = this.showBackSide;
    }
  }

  private clear(id: ReferenceGroupId): void {
    const group = this.groups.get(id);
    if (!group) return;
    for (const child of [...group.children]) {
      const line = child as Mesh;
      // front and back share one geometry: disposing twice is harmless in three.js
      line.geometry?.dispose();
      const material = line.material;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
      group.remove(child);
    }
    this.materials.set(id, []);
  }

  private material(id: ReferenceGroupId, color: number, width: number, side: 'front' | 'back'): LineMaterial {
    const back = side === 'back';
    const material = new LineMaterial({
      color,
      linewidth: back ? Math.max(1, width * 0.8) : width,
      transparent: back,
      opacity: back ? 0.9 : 1,
      depthWrite: false,
      dashed: back,
      dashSize: 0.025,
      gapSize: 0.02,
    });
    material.clippingPlanes = [back ? this.options.backPlane : this.options.frontPlane];
    if (back) material.depthTest = false;
    material.resolution.set(this.width, this.height);
    this.materials.get(id)?.push(material);
    return material;
  }

  private update(id: ReferenceGroupId, source: Matrix3, curves: readonly (readonly Vec3[])[]): void {
    const group = this.groups.get(id);
    if (!group) return;
    if (this.sources.get(id) !== source) {
      this.sources.set(id, source);
      group.matrix.copy(frameToSceneMatrix(source));
      group.matrixWorldNeedsUpdate = true;
    }
    if (this.built.has(id)) return; // constant source-frame geometry: built once
    this.built.add(id);
    this.builds += 1;
    const style = REFERENCE_PALETTE[id];
    const radius = REFERENCE_RADIUS_BY_GROUP[id];
    const orders = REFERENCE_ORDER_BY_GROUP[id];
    for (const curve of curves) {
      const positions = new Float32Array(curve.length * 3);
      curve.forEach((v, index) => {
        positions[index * 3] = v[0] * radius;
        positions[index * 3 + 1] = v[1] * radius;
        positions[index * 3 + 2] = v[2] * radius;
      });
      const geometry = new LineGeometry();
      geometry.setPositions(positions);
      const front = new Line2(geometry, this.material(id, style.front, style.width, 'front'));
      front.computeLineDistances();
      front.renderOrder = orders.front;
      front.userData.side = 'front';
      const back = new Line2(geometry, this.material(id, style.back, style.width, 'back'));
      back.computeLineDistances();
      back.renderOrder = orders.back;
      back.userData.side = 'back';
      group.add(front, back);
    }
  }
}
