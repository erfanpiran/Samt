import { Group, Matrix4, Quaternion, Vector3, type Mesh, type Plane, type Scene } from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { EQJ_TO_SCENE, eqjToScene } from '../core/coordinates/displayAxes';
import type { Matrix3 } from '../core/coordinates/frames';
import type { Vec3 } from '../core/geometry/vector';
import { BODY_PALETTE } from './palette';
import { projectToScreen, type ViewBasis } from './picking';
import { frameToSceneMatrix } from './ReferenceLayer';

/** Radial layering hierarchy (Stage P28 §3.2): Moon/Sun paths at 1.006, above Ecliptic (1.004) and below constructions (1.008). */
const RING_RADIUS = 1.0065;
const TRACE_RADIUS = 1.006;
const RING_SEGMENTS = 72;
/** Marker radii in CSS pixels (the symbols are enlarged; the thin ring is the true disk). */
export const MARKER_RADIUS_PX = { sun: 9, moon: 8 } as const;

export type BodyKey = 'sun' | 'moon';

export interface BodyRenderItem {
  readonly id: BodyKey;
  /** EQJ unit direction of the displayed origin (the sphere shows directions only; distance stays in the data). */
  readonly direction: Vec3;
  /** True angular radius (radians) used for the true-disk ring. */
  readonly angularRadius: number;
  readonly label: string;
  /** Below the observer's horizon (topocentric altitude < 0, or apparent altitude with refraction enabled). */
  readonly below: boolean;
  /** Illuminated fraction (0–1) and waxing (+1) / waning (−1) sign for refined Moon disc shading. */
  readonly moonPhase?: { readonly fraction: number; readonly waxing: 1 | -1 };
}

function moonPhaseSvgPath(fraction: number, waxing: 1 | -1): string {
  const f = Math.max(0, Math.min(1, fraction));
  if (f <= 0.01) return '';
  if (f >= 0.99) return 'M 8 1 A 7 7 0 1 1 7.99 1 Z';
  // Exact projected terminator ellipse semi-axis rx = 7 * |2f - 1|
  const rx = 7 * Math.abs(2 * f - 1);
  const rightLit = waxing === 1;
  const outerSweep = rightLit ? 1 : 0;
  const termSweep = f > 0.5 ? (rightLit ? 1 : 0) : rightLit ? 0 : 1;
  return `M 8 1 A 7 7 0 0 ${outerSweep} 8 15 A ${rx.toFixed(2)} 7 0 0 ${termSweep} 8 1 Z`;
}

export interface BodyTraceItem {
  readonly id: BodyKey;
  readonly space: 'eqj' | 'enu';
  readonly points: readonly Vec3[];
  readonly key: string;
}

export interface BodyRenderModel {
  readonly bodies: readonly BodyRenderItem[];
  readonly traces: readonly BodyTraceItem[];
  /** Current EQJ → ENU rotation (draws 'enu' traces against the current horizon). */
  readonly eqjToHorizontal: Matrix3;
  readonly showTrueDisks: boolean;
}

interface Options {
  readonly scene: Scene;
  readonly overlayParent: HTMLElement;
  readonly frontPlane: Plane;
  readonly backPlane: Plane;
}

const Z = new Vector3(0, 0, 1);
const EQJ_MATRIX = (() => {
  const m = EQJ_TO_SCENE;
  return new Matrix4().set(m[0][0], m[0][1], m[0][2], 0, m[1][0], m[1][1], m[1][2], 0, m[2][0], m[2][1], m[2][2], 0, 0, 0, 0, 1);
})();

/**
 * Sun and Moon on the sphere (P05): HTML markers of constant pixel size (clearly enlarged symbols), a thin ring with
 * the TRUE angular radius, and traces. Ring and trace geometry is built once / when the trace data change; per-tick
 * updates only change transforms and marker positions. Owns and disposes every resource it creates.
 */
export class BodyLayer {
  private readonly root = new Group();
  private readonly overlay: HTMLDivElement;
  private readonly markers = new Map<BodyKey, HTMLDivElement>();
  private readonly rings = new Map<BodyKey, Line2>();
  private readonly traceGroups = new Map<BodyKey, { group: Group; key: string }>();
  private materials: LineMaterial[] = [];
  private model: BodyRenderModel | null = null;
  private showBackSide = true;
  private width = 1;
  private height = 1;
  private traceBuilds = 0;

  constructor(private readonly options: Options) {
    this.root.name = 'bodies';
    options.scene.add(this.root);
    this.overlay = document.createElement('div');
    this.overlay.className = 'body-overlay';
    this.overlay.setAttribute('aria-hidden', 'true');
    options.overlayParent.appendChild(this.overlay);
  }

  setModel(model: BodyRenderModel, showBackSide: boolean): void {
    this.model = model;
    this.showBackSide = showBackSide;
    this.syncMarkers(model);
    this.syncRings(model);
    this.syncTraces(model);
  }

  setShowBackSide(show: boolean): void {
    this.showBackSide = show;
    for (const { group } of this.traceGroups.values()) for (const child of group.children) if (child.userData.side === 'back') child.visible = show;
  }

  exportBodies(): readonly BodyRenderItem[] { return this.model?.bodies ?? []; }

  setResolution(width: number, height: number): void {
    this.width = width;
    this.height = height;
    for (const material of this.materials) material.resolution.set(width, height);
  }

  /** Marker enlargement factor at the sphere centre for the current zoom (marker radius / true disk radius in pixels). */
  exaggeration(basis: ViewBasis): Partial<Record<BodyKey, number>> {
    const out: Partial<Record<BodyKey, number>> = {};
    for (const body of this.model?.bodies ?? []) out[body.id] = MARKER_RADIUS_PX[body.id] / Math.max(1e-9, body.angularRadius * basis.pixelsPerUnit);
    return out;
  }

  get debug(): { markers: number; rings: number; traces: Partial<Record<BodyKey, number>>; traceBuilds: number; below: BodyKey[] } {
    const traces: Partial<Record<BodyKey, number>> = {};
    for (const t of this.model?.traces ?? []) traces[t.id] = t.points.length;
    return { markers: this.markers.size, rings: [...this.rings.values()].filter((r) => r.visible).length, traces, traceBuilds: this.traceBuilds, below: (this.model?.bodies ?? []).filter((b) => b.below).map((b) => b.id) };
  }

  updateOverlay(basis: ViewBasis): void {
    for (const body of this.model?.bodies ?? []) {
      const marker = this.markers.get(body.id);
      if (!marker) continue;
      const s = projectToScreen(basis, eqjToScene(body.direction));
      const back = s.depth < 0;
      marker.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
      marker.classList.toggle('is-back', back);
      marker.classList.toggle('is-hidden', back && !this.showBackSide);
      marker.classList.toggle('is-below', body.below);
    }
  }

  dispose(): void {
    for (const ring of this.rings.values()) this.disposeObject(ring);
    for (const { group } of this.traceGroups.values()) for (const child of [...group.children]) this.disposeObject(child as Line2);
    this.rings.clear();
    this.traceGroups.clear();
    this.options.scene.remove(this.root);
    this.overlay.remove();
    this.markers.clear();
    this.materials = [];
  }

  // ---- internals -------------------------------------------------------------

  private material(color: number, width: number, side: 'front' | 'back' | null, dashed = false, frontOpacity = 1): LineMaterial {
    const material = new LineMaterial({ color, linewidth: width, transparent: side === 'back' || frontOpacity < 1, opacity: side === 'back' ? 0.55 : frontOpacity, depthWrite: false, dashed, dashSize: 0.02, gapSize: 0.016 });
    if (side) material.clippingPlanes = [side === 'front' ? this.options.frontPlane : this.options.backPlane];
    if (side === 'back' || side === null) material.depthTest = false;
    material.resolution.set(this.width, this.height);
    this.materials.push(material);
    return material;
  }

  private disposeObject(object: Line2 | Mesh): void {
    object.geometry?.dispose();
    const material = object.material;
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else material?.dispose();
    object.parent?.remove(object);
  }

  private syncMarkers(model: BodyRenderModel): void {
    const wanted = new Set(model.bodies.map((b) => b.id));
    for (const [id, marker] of this.markers) {
      if (!wanted.has(id)) {
        marker.remove();
        this.markers.delete(id);
      }
    }
    for (const body of model.bodies) {
      let marker = this.markers.get(body.id);
      if (!marker) {
        marker = document.createElement('div');
        marker.className = `body-marker body-marker--${body.id}`;
        marker.dataset.body = body.id;
        const dot = document.createElement('span');
        dot.className = 'body-marker__dot';
        if (body.id === 'moon') {
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('viewBox', '0 0 16 16');
          svg.setAttribute('class', 'body-marker__moon-svg');
          const bg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          bg.setAttribute('cx', '8');
          bg.setAttribute('cy', '8');
          bg.setAttribute('r', '7');
          bg.setAttribute('class', 'moon-disc-bg');
          const lit = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          lit.setAttribute('class', 'moon-disc-lit');
          svg.append(bg, lit);
          dot.appendChild(svg);
        }
        const label = document.createElement('span');
        label.className = 'body-marker__label';
        marker.append(dot, label);
        this.overlay.appendChild(marker);
        this.markers.set(body.id, marker);
      }
      if (body.id === 'moon' && body.moonPhase) {
        const lit = marker.querySelector('.moon-disc-lit');
        if (lit) {
          const d = moonPhaseSvgPath(body.moonPhase.fraction, body.moonPhase.waxing);
          if (lit.getAttribute('d') !== d) lit.setAttribute('d', d);
        }
      }
      const label = marker.querySelector('.body-marker__label');
      if (label && label.textContent !== body.label) label.textContent = body.label;
    }
  }

  private syncRings(model: BodyRenderModel): void {
    for (const body of model.bodies) {
      let ring = this.rings.get(body.id);
      if (!ring) {
        const positions = new Float32Array((RING_SEGMENTS + 1) * 3);
        for (let i = 0; i <= RING_SEGMENTS; i += 1) {
          const a = (i / RING_SEGMENTS) * 2 * Math.PI;
          positions[i * 3] = Math.cos(a);
          positions[i * 3 + 1] = Math.sin(a);
          positions[i * 3 + 2] = 0;
        }
        const geometry = new LineGeometry();
        geometry.setPositions(positions);
        ring = new Line2(geometry, this.material(BODY_PALETTE[body.id].ring, 1.4, 'front'));
        ring.renderOrder = 6;
        this.root.add(ring);
        this.rings.set(body.id, ring);
      }
      // Small circle of angular radius ρ about n: unit circle scaled by sin ρ, lifted by cos ρ, rotated so z → n.
      const [x, y, z] = eqjToScene(body.direction);
      const n = new Vector3(x, y, z).normalize();
      const rho = body.angularRadius;
      ring.quaternion.copy(new Quaternion().setFromUnitVectors(Z, n));
      ring.position.copy(n).multiplyScalar(Math.cos(rho) * RING_RADIUS);
      ring.scale.set(Math.sin(rho) * RING_RADIUS, Math.sin(rho) * RING_RADIUS, 1);
      ring.visible = model.showTrueDisks;
    }
    for (const [id, ring] of this.rings) {
      if (!model.bodies.some((b) => b.id === id)) {
        this.disposeObject(ring);
        this.rings.delete(id);
      }
    }
  }

  private syncTraces(model: BodyRenderModel): void {
    const enuMatrix = frameToSceneMatrix(model.eqjToHorizontal);
    const wanted = new Set(model.traces.map((t) => t.id));
    for (const [id, entry] of this.traceGroups) {
      if (!wanted.has(id)) {
        for (const child of [...entry.group.children]) this.disposeObject(child as Line2);
        this.root.remove(entry.group);
        this.traceGroups.delete(id);
      }
    }
    for (const trace of model.traces) {
      let entry = this.traceGroups.get(trace.id);
      if (!entry) {
        const group = new Group();
        group.matrixAutoUpdate = false;
        this.root.add(group);
        entry = { group, key: '' };
        this.traceGroups.set(trace.id, entry);
      }
      if (entry.key !== trace.key && trace.points.length >= 2) {
        for (const child of [...entry.group.children]) this.disposeObject(child as Line2);
        const positions = new Float32Array(trace.points.length * 3);
        trace.points.forEach((v, i) => {
          positions[i * 3] = v[0] * TRACE_RADIUS;
          positions[i * 3 + 1] = v[1] * TRACE_RADIUS;
          positions[i * 3 + 2] = v[2] * TRACE_RADIUS;
        });
        const geometry = new LineGeometry();
        geometry.setPositions(positions);
        const style = BODY_PALETTE[trace.id];
        const front = new Line2(geometry, this.material(style.trace, trace.id === 'moon' ? 1.55 : 1.75, 'front', false, trace.id === 'moon' ? 0.88 : 0.94));
        front.computeLineDistances();
        front.renderOrder = 6;
        front.userData.side = 'front';
        const back = new Line2(geometry, this.material(style.traceBack, 1.15, 'back', true));
        back.computeLineDistances();
        back.renderOrder = 2;
        back.userData.side = 'back';
        back.visible = this.showBackSide;
        entry.group.add(front, back);
        entry.key = trace.key;
        this.traceBuilds += 1;
      }
      entry.group.matrix.copy(trace.space === 'enu' ? enuMatrix : EQJ_MATRIX);
      entry.group.matrixWorldNeedsUpdate = true;
    }
  }
}
