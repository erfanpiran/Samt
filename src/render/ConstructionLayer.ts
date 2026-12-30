import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, type Plane, type Scene } from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { Vec3 } from '../core/geometry/vector';
import type { ConstructionRenderModel, RenderPolyline } from './constructionRenderModel';
import { CONSTRUCTION_PALETTE } from './palette';
import { projectToScreen, type PickablePoint, type PickablePolyline, type ViewBasis } from './picking';
import type { TransitionController } from './transitionController';

/** Radial layering hierarchy (Stage P28 §3.2): active constructions & satellites at 1.008, above Sun/Moon paths (1.006). */
const LINE_RADIUS = 1.008;
const FILL_RADIUS = 1.003;
const FILL_SUBDIVISIONS = 16;
const ARC_REVEAL_MS = 380;

interface Options {
  readonly scene: Scene;
  readonly overlayParent: HTMLElement;
  readonly frontPlane: Plane;
  readonly backPlane: Plane;
  readonly satellite?: boolean;
  readonly transitions?: TransitionController;
  readonly getReducedMotion?: () => boolean;
}

/**
 * Draws the user's construction: arcs/circles/triangle outlines as solid front + dashed back lines split exactly at the
 * limb (same clipping planes as the guides), translucent triangle fills on the front, and points/labels as HTML markers
 * with constant pixel size (readable at any zoom). Owns and disposes every resource it creates.
 */
export class ConstructionLayer {
  private readonly group = new Group();
  private readonly overlay: HTMLDivElement;
  private materials: LineMaterial[] = [];
  private model: ConstructionRenderModel = { points: [], polylines: [], fills: [] };
  private markers = new Map<string, HTMLDivElement>();
  private readonly polylineLines = new Map<string, Line2[]>();
  private readonly activeArcTweens = new Set<string>();
  private width = 1;
  private height = 1;
  private showBackSide = true;
  private hoverId: string | null = null;

  constructor(private readonly options: Options) {
    this.group.name = options.satellite ? 'satellites' : 'construction';
    options.scene.add(this.group);
    this.overlay = document.createElement('div');
    this.overlay.className = options.satellite ? 'construction-overlay satellite-overlay' : 'construction-overlay';
    this.overlay.setAttribute('aria-hidden', 'true');
    options.overlayParent.appendChild(this.overlay);
  }

  setModel(model: ConstructionRenderModel, showBackSide: boolean, animatePolylineId: string | null = null): void {
    this.model = model;
    this.showBackSide = showBackSide;
    this.cancelArcTweens();
    this.rebuildScene();
    this.rebuildMarkers();
    if (animatePolylineId) this.animatePolylineReveal(animatePolylineId);
  }

  setShowBackSide(show: boolean): void {
    if (show === this.showBackSide) return;
    this.setModel(this.model, show);
  }

  setHover(id: string | null): void {
    this.hoverId = id;
  }

  setResolution(width: number, height: number): void {
    this.width = width;
    this.height = height;
    for (const material of this.materials) material.resolution.set(width, height);
  }

  pickablePoints(): PickablePoint[] {
    return this.model.points.map((p) => ({ id: p.id, position: p.position }));
  }

  pickablePolylines(): PickablePolyline[] {
    return this.model.polylines.map((p) => ({ id: p.id, points: p.points }));
  }

  get itemCount(): number {
    return this.model.points.length + this.model.polylines.length;
  }

  exportPoints(): ConstructionRenderModel['points'] { return this.model.points; }

  /** Positions the HTML point markers for the current camera (called once per rendered frame). */
  updateOverlay(basis: ViewBasis): void {
    for (const point of this.model.points) {
      const marker = this.markers.get(point.id);
      if (!marker) continue;
      const s = projectToScreen(basis, point.position);
      const back = s.depth < 0;
      marker.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
      marker.classList.toggle('is-back', back);
      marker.classList.toggle('is-hidden', back && !this.showBackSide);
      marker.classList.toggle('is-hover', this.hoverId === point.id);
    }
  }

  dispose(): void {
    this.cancelArcTweens();
    this.clearScene();
    this.overlay.remove();
    this.markers.clear();
    this.options.scene.remove(this.group);
  }

  // ---- internals -------------------------------------------------------------

  private cancelArcTweens(): void {
    const transitions = this.options.transitions;
    if (transitions) {
      for (const id of this.activeArcTweens) transitions.cancel(`arc:${id}`);
    }
    this.activeArcTweens.clear();
  }

  private animatePolylineReveal(id: string): void {
    const transitions = this.options.transitions;
    const lines = this.polylineLines.get(id);
    if (!transitions || !lines || lines.length === 0) return;
    const reduced = this.options.getReducedMotion?.() ?? false;
    const applyProgress = (easedT: number): void => {
      const current = this.polylineLines.get(id);
      if (!current) return;
      for (const line of current) {
        const geo = line.geometry as LineGeometry;
        const total = Number(geo.userData['salTotalInstances'] ?? geo.instanceCount);
        if (total > 0) {
          geo.instanceCount = easedT >= 1 ? total : Math.max(1, Math.round(total * easedT));
        }
      }
    };
    if (reduced) {
      applyProgress(1);
      return;
    }
    this.activeArcTweens.add(id);
    transitions.start(
      `arc:${id}`,
      {
        durationMs: ARC_REVEAL_MS,
        onUpdate: applyProgress,
        onComplete: () => {
          applyProgress(1);
          this.activeArcTweens.delete(id);
        },
      },
      false,
    );
  }

  private clearScene(): void {
    for (const child of [...this.group.children]) {
      const mesh = child as Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
      this.group.remove(child);
    }
    this.materials = [];
    this.polylineLines.clear();
  }

  private lineMaterial(color: number, width: number, dashed: boolean, opacity: number, side: 'front' | 'back'): LineMaterial {
    const material = new LineMaterial({
      color,
      linewidth: width,
      transparent: opacity < 1,
      opacity,
      depthWrite: false,
      dashed,
      dashSize: 0.03,
      gapSize: 0.022,
    });
    material.clippingPlanes = [side === 'front' ? this.options.frontPlane : this.options.backPlane];
    material.resolution.set(this.width, this.height);
    this.materials.push(material);
    return material;
  }

  private addPolyline(polyline: RenderPolyline): void {
    if (polyline.points.length < 2) return;
    const style = this.options.satellite ? { front: 0x8b277c, back: 0xaa78a1, width: 1.8 } : CONSTRUCTION_PALETTE[polyline.kind];
    const positions = new Float32Array(polyline.points.length * 3);
    polyline.points.forEach((p, i) => {
      positions[i * 3] = p[0] * LINE_RADIUS;
      positions[i * 3 + 1] = p[1] * LINE_RADIUS;
      positions[i * 3 + 2] = p[2] * LINE_RADIUS;
    });
    const created: Line2[] = [];
    const make = (material: LineMaterial, order: number): Line2 => {
      const geometry = new LineGeometry();
      geometry.setPositions(positions);
      geometry.userData['salTotalInstances'] = geometry.instanceCount;
      const line = new Line2(geometry, material);
      line.computeLineDistances();
      line.renderOrder = order;
      this.group.add(line);
      created.push(line);
      return line;
    };
    if (polyline.selected) make(this.lineMaterial(CONSTRUCTION_PALETTE.selectionHalo, style.width + 3, false, 0.7, 'front'), 7);
    make(this.lineMaterial(style.front, style.width, false, 1, 'front'), 8);
    if (this.showBackSide) {
      const back = this.lineMaterial(style.back, Math.max(1.2, style.width * 0.8), true, polyline.selected ? 1 : 0.9, 'back');
      back.depthTest = false; // seen "through" the sphere, dashed and faint
      make(back, 3);
    }
    this.polylineLines.set(polyline.id, created);
  }

  private addFill(vertices: readonly [Vec3, Vec3, Vec3], selected: boolean): void {
    const [a, b, c] = vertices;
    const n = FILL_SUBDIVISIONS;
    const positions: number[] = [];
    const index: number[] = [];
    const rowStart: number[] = [];
    for (let i = 0; i <= n; i += 1) {
      rowStart.push(positions.length / 3);
      for (let j = 0; j <= n - i; j += 1) {
        const wa = (n - i - j) / n;
        const wb = i / n;
        const wc = j / n;
        const x = wa * a[0] + wb * b[0] + wc * c[0];
        const y = wa * a[1] + wb * b[1] + wc * c[1];
        const z = wa * a[2] + wb * b[2] + wc * c[2];
        const len = Math.hypot(x, y, z) || 1;
        positions.push((x / len) * FILL_RADIUS, (y / len) * FILL_RADIUS, (z / len) * FILL_RADIUS);
      }
    }
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n - i; j += 1) {
        const p = rowStart[i]! + j;
        const q = rowStart[i + 1]! + j;
        index.push(p, q, p + 1);
        if (j < n - i - 1) index.push(p + 1, q, q + 1);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    const material = new MeshBasicMaterial({
      color: CONSTRUCTION_PALETTE.triangle.front,
      transparent: true,
      opacity: selected ? 0.2 : 0.1,
      depthWrite: false,
      // Front-clipped already; skipping the depth test avoids speckles where the tessellated sphere surface and the
      // fill nearly coincide.
      depthTest: false,
      side: DoubleSide,
    });
    material.clippingPlanes = [this.options.frontPlane];
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = 2;
    this.group.add(mesh);
  }

  private rebuildScene(): void {
    this.clearScene();
    for (const fill of this.model.fills) this.addFill(fill.vertices, fill.selected);
    for (const polyline of this.model.polylines) this.addPolyline(polyline);
  }

  private rebuildMarkers(): void {
    const next = new Map<string, HTMLDivElement>();
    for (const point of this.model.points) {
      let marker = this.markers.get(point.id);
      if (!marker) {
        marker = document.createElement('div');
        marker.className = 'cpoint';
        const dot = document.createElement('span');
        dot.className = 'cpoint__dot';
        const label = document.createElement('span');
        label.className = 'cpoint__label';
        marker.append(dot, label);
        marker.dataset['id'] = point.id;
        this.overlay.appendChild(marker);
      }
      (marker.lastChild as HTMLSpanElement).textContent = point.label;
      marker.classList.toggle('is-selected', point.selected);
      marker.classList.toggle('is-picked', point.picked);
      if (point.color && point.color !== 'default') marker.dataset['color'] = point.color;
      else delete marker.dataset['color'];
      next.set(point.id, marker);
    }
    for (const [id, marker] of this.markers) if (!next.has(id)) marker.remove();
    this.markers = next;
  }
}
