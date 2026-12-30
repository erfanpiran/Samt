import { isReducedMotionActive, resolveTheme, type ResolvedTheme } from '../shared/appearance';
import { applySceneAppearance } from './appearance';
import { TransitionController } from './transitionController';
import {
  AmbientLight,
  Color,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Plane,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { eqjToScene, eqjVectorToRaDec, sceneToEqj, type Vec3 } from '../core/coordinates/displayAxes';
import { findMagneticSnap, type SnapResult, type SnapTargetCircle, type SnapTargetPoint } from '../core/geometry/snap';
import { axisGuide, equatorGuide, hourCircleGuide, parallelGuide } from '../core/coordinates/guides';
import type { ReferenceSet } from '../core/coordinates/referenceGuides';
import type { CameraSnapshot, DisplayOptions, ReferenceLabel, SphereLabelTexts } from '../shared/viewTypes';
import { BodyLayer, type BodyKey, type BodyRenderModel } from './BodyLayer';
import { ConstructionLayer } from './ConstructionLayer';
import { FovLayer, type FovRenderModel } from './FovLayer';
import { OlympiadLayer, type OlympiadRenderModel } from './OlympiadLayer';
import type { ConstructionRenderModel } from './constructionRenderModel';
import { LabelLayer, type LabelDefinition } from './LabelLayer';
import { hitTest, hitTestInspectables, limbPoint, projectToScreen, screenToSphere, viewBasis, type HitResult, type InspectablePoint, type InspectablePolyline, type SphereSide, type ViewBasis } from './picking';
import {
  DEFAULT_PITCH_DEG,
  DEFAULT_YAW_DEG,
  MAX_PITCH_DEG,
  anglesToQuaternion,
  applyDrag,
  applyWheel,
  cameraDirection,
  cappedPixelRatio,
  clampPitchDeg,
  clampZoom,
  frustumHalfExtents,
  quaternionToCameraState,
  rotateQuaternionTrackball,
  wrapDegrees,
  type Quaternion,
} from './cameraMath';
import { PALETTE, SCENE_BACKGROUND } from './palette';
import { ReferenceLayer, type ReferenceGroupId } from './ReferenceLayer';
import { SceneExportSnapshot, type ExportAnnotation } from './SceneExport';

/** Radial layering hierarchy (Stage P28 §3.2): sphere 0.999, base graticule 1.000, equator/axes 1.002. */
const SPHERE_RADIUS = 0.999;
const GRID_RADIUS = 1.0;
const GUIDE_RADIUS = 1.002;
const AXIS_EXTENT = 1.16;
const LABEL_RADIUS = 1.1;
const CAMERA_DISTANCE = 4;
const KEY_ROTATE_DEG = 5;
/** Pointer travel (CSS px) below which a press-release is a click (place/select) rather than a drag (rotate/move). */
export const CLICK_DRAG_THRESHOLD_PX = 5;

/** A click on the canvas: the EQJ direction under the cursor (null outside the sphere) and what was hit. */
export interface SceneClick {
  readonly direction: Vec3 | null;
  readonly side: SphereSide;
  readonly hit: HitResult;
}

export type InteractionMode = 'idle' | 'orbit' | 'drag-point';
export type ModifierHint = 'trackball' | 'ctrl' | 'shift' | null;

export interface SceneInteraction {
  /** 'select' allows dragging points; 'create' shows a crosshair and never drags points. */
  readonly mode: 'select' | 'create';
  /** Explicit far-side picking: when off, only the visible hemisphere is pickable. */
  readonly farSide: boolean;
}

export type InspectTarget =
  | { readonly kind: 'body'; readonly id: 'sun' | 'moon' }
  | { readonly kind: 'reference'; readonly id: string }
  | { readonly kind: 'construction'; readonly id: string }
  | { readonly kind: 'polar-triangle'; readonly id: 'polar-triangle' }
  | { readonly kind: 'kepler-sat'; readonly id: string; readonly satId: string; readonly marker: 'body' | 'asc' | 'desc' | 'perigee' | 'apogee' };

export interface InspectCandidate {
  readonly id: string;
  readonly kind: 'body' | 'reference';
  readonly eqj: Vec3;
  readonly radiusPx?: number;
}

export interface SphereSceneOptions {
  readonly container: HTMLElement;
  readonly display: DisplayOptions;
  readonly labels: SphereLabelTexts;
  readonly ariaLabel: string;
  readonly onCameraChange?: (snapshot: CameraSnapshot) => void;
  readonly onContextLost?: () => void;
  readonly onContextRestored?: () => void;
  readonly onCanvasClick?: (click: SceneClick) => void;
  readonly onInspectObject?: (target: InspectTarget | null) => void;
  readonly onPointDragStart?: (id: string) => void;
  /** Direction in EQJ (converted with the single scene → EQJ mapping). */
  readonly onPointDrag?: (id: string, eqjDirection: Vec3) => void;
  readonly onPointDragEnd?: (id: string) => void;
  readonly onZenithDrag?: (eqjDirection: Vec3) => void;
  readonly onSnapChange?: (snap: SnapResult | null) => void;
  readonly onInteractionModeChange?: (mode: InteractionMode) => void;
  readonly onModifierHintChange?: (hint: ModifierHint) => void;
  readonly onHoverCoords?: (eqj: Vec3 | null) => void;
}

export interface SceneDebugInfo {
  readonly activeScenes: number;
  readonly frames: number;
  readonly renderLoopActive: boolean;
  readonly geometries: number;
  readonly programs: number;
  readonly pixelRatio: number;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly constructionItems: number;
  readonly referenceLines: Partial<Record<ReferenceGroupId, number>>;
  readonly referenceLabels: number;
  readonly referenceGeometryBuilds: number;
  readonly bodies: BodyLayer['debug'];
  readonly bodyExaggeration: Partial<Record<BodyKey, number>>;
  readonly fov: FovLayer['debug'];
  readonly olympiad: OlympiadLayer['debug'];
  readonly activeTransitions: number;
  readonly overThePoleMode: boolean;
  readonly maxPitchDeg: number;
  readonly pitchDeg: number;
  readonly yawDeg: number;
  readonly up: readonly [number, number, number];
}

interface GuideStyle {
  readonly frontColor: number;
  readonly backColor: number;
  readonly width: number;
  readonly backOpacity: number;
}

interface GuideGroup {
  readonly front: Line2[];
  readonly back: Line2[];
}

const SPHERE_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Orthographic view: the view direction is constant (-z in view space), so rim = 1 - |n.z|.
const SPHERE_FRAGMENT = /* glsl */ `
  varying vec3 vNormal;
  uniform vec3 exportCentre;
  uniform vec3 exportEdge;
  uniform float shellOpacity;
  void main() {
    float facing = clamp(abs(normalize(vNormal).z), 0.0, 1.0);
    float rim = pow(1.0 - facing, 2.2);
    gl_FragColor = vec4(mix(exportCentre, exportEdge, rim), shellOpacity);
  }
`;

/**
 * External view of the celestial sphere: orthographic camera, round silhouette, white background.
 * Owns exactly one render loop, one canvas and every GPU resource it creates; `dispose()` releases all of them.
 * The scene only DRAWS directions it is given; it is never a source of scientific numbers.
 */
export class SphereScene {
  static activeInstances = 0;

  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera: OrthographicCamera;
  private readonly labelLayer: LabelLayer;
  private readonly constructionLayer: ConstructionLayer;
  private readonly satelliteLayer: ConstructionLayer;
  private readonly referenceLayer: ReferenceLayer;
  private readonly bodyLayer: BodyLayer;
  private readonly fovLayer: FovLayer;
  private readonly olympiadLayer: OlympiadLayer;
  private readonly transitions = new TransitionController();
  private reduceMotionPref = false;
  private snapEnabled = true;
  private snapPoints: readonly SnapTargetPoint[] = [];
  private snapCircles: readonly SnapTargetCircle[] = [];
  private activeSnap: SnapResult | null = null;
  private zenithEqj: Vec3 | null = null;
  private snapRing: Line2 | null = null;
  private snapTag: HTMLDivElement | null = null;
  private inspectCandidates: readonly InspectCandidate[] = [];
  private inspectHighlight: { eqj: Vec3; radius: number } | null = null;
  private inspectRing: Line2 | null = null;
  private inspectRingMat: LineMaterial | null = null;
  private referenceLabels: readonly ReferenceLabel[] = [];
  private interaction: SceneInteraction = { mode: 'select', farSide: false };
  private readonly cleanups: (() => void)[] = [];
  private readonly lineMaterials: LineMaterial[] = [];
  private readonly groups = { grid: this.emptyGroup(), equator: this.emptyGroup(), axes: this.emptyGroup() };
  private readonly limbRing: Line2;
  private readonly cameraDir = new Vector3();
  /** Exact front/back split at the limb: front lines keep points with p.c >= 0, back lines p.c <= 0 (c = camera direction). */
  private readonly frontPlane = new Plane(new Vector3(0, 0, 1), 0);
  private readonly backPlane = new Plane(new Vector3(0, 0, -1), 0);

  private yawDeg = DEFAULT_YAW_DEG;
  private pitchDeg = DEFAULT_PITCH_DEG;
  private cameraQuat: Quaternion = anglesToQuaternion(DEFAULT_YAW_DEG, DEFAULT_PITCH_DEG);
  private overThePoleMode = false;
  private trackballActive = false;
  private currentModHint: ModifierHint = null;
  private zoom = 1;
  private width = 1;
  private height = 1;
  private display: DisplayOptions;
  private labels: SphereLabelTexts;
  private rafId = 0;
  private dirty = true;
  private appearance: ResolvedTheme = resolveTheme();
  setAppearance(theme: ResolvedTheme): void { this.appearance=theme; this.dirty=true; }
  private disposed = false;
  private frames = 0;
  private lastEmitted = '';
  private dprQuery: MediaQueryList | null = null;

  constructor(private readonly options: SphereSceneOptions) {
    const { container } = options;
    this.display = options.display;
    this.labels = options.labels;

    // Throws when WebGL is unavailable: the caller shows a readable message.
    this.renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(new Color(SCENE_BACKGROUND), 1);
    this.renderer.localClippingEnabled = true;
    const canvas = this.renderer.domElement;
    canvas.className = 'sphere-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', options.ariaLabel);
    container.appendChild(canvas);

    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, CAMERA_DISTANCE * 2);
    this.scene.background = new Color(SCENE_BACKGROUND);
    this.scene.add(new AmbientLight(0xffffff, 1));

    this.buildSphere();
    this.buildGuides();
    this.limbRing = this.buildLimbRing();
    this.buildCenterMarker();

    this.labelLayer = new LabelLayer(container);
    this.referenceLayer = new ReferenceLayer({ scene: this.scene, frontPlane: this.frontPlane, backPlane: this.backPlane });
    this.bodyLayer = new BodyLayer({ scene: this.scene, overlayParent: container, frontPlane: this.frontPlane, backPlane: this.backPlane });
    this.fovLayer = new FovLayer({ scene: this.scene, overlayParent: container, frontPlane: this.frontPlane, backPlane: this.backPlane });
    this.olympiadLayer = new OlympiadLayer({
      scene: this.scene,
      overlayParent: container,
      frontPlane: this.frontPlane,
      backPlane: this.backPlane,
      transitions: this.transitions,
      getReducedMotion: () => this.isReducedMotion(),
    });
    this.satelliteLayer = new ConstructionLayer({ scene: this.scene, overlayParent: container, frontPlane: this.frontPlane, backPlane: this.backPlane, satellite: true });
    this.constructionLayer = new ConstructionLayer({
      scene: this.scene,
      overlayParent: container,
      frontPlane: this.frontPlane,
      backPlane: this.backPlane,
      transitions: this.transitions,
      getReducedMotion: () => this.isReducedMotion(),
    });
    this.applyLabels();
    this.applyDisplay();

    this.attachInteraction(canvas);
    this.attachResize(container);
    SphereScene.activeInstances += 1;
    this.applySize();
    this.updateCamera();
    this.startLoop();
  }

  // ---- public API ----------------------------------------------------------------

  /** Snapshot the scene and model-based annotations; never reads a DOM overlay or changes the live camera. */
  createExportSnapshot(): SceneExportSnapshot {
    if (this.disposed || this.renderer.getContext().isContextLost()) throw new Error('scene unavailable');
    this.limbRing.quaternion.copy(this.camera.quaternion);
    const facing = (position: readonly [number, number, number]) => new Vector3(...position).dot(this.cameraDir) >= 0;
    const tones = { horizon: '#2e7d32', meridian: '#46525f', ecliptic: '#8a5a00', galactic: '#2459a8' };
    const annotations: ExportAnnotation[] = this.labelLayer.exportDefinitions().map(label => ({
      position: label.direction.map(n => n * LABEL_RADIUS) as [number, number, number], text: label.text,
      color: label.tone ? tones[label.tone] : label.kind === 'pole' ? '#2459a8' : '#3a4a5c',
      opacity: facing(label.direction) ? 1 : 0.35, ...(label.below ? { below: true } : {}),
    }));
    for (const point of [...this.constructionLayer.exportPoints(), ...this.satelliteLayer.exportPoints()]) {
      const front = facing(point.position);
      if (!front && !this.display.showBackSide) continue;
      annotations.push({ position: point.position, text: point.label, color: point.id.startsWith('satellite:') ? '#8b277c' : '#1e3a8a', marker: point.selected ? 'selected' : point.picked ? 'picked' : 'point', hollow: !front, opacity: front ? 1 : 0.5 });
    }
    for (const body of this.bodyLayer.exportBodies()) {
      const position = eqjToScene(body.direction), front = facing(position);
      if (!front && !this.display.showBackSide) continue;
      annotations.push({ position, text: body.label, color: body.id === 'sun' ? '#9a5b00' : '#475569', marker: body.id, hollow: body.below, opacity: front ? 1 : 0.45 });
    }
    const center = this.fovLayer.exportCenter();
    if (center) annotations.push({ position: center, color: '#1f2937', marker: 'view', hollow: true, opacity: facing(center) ? 1 : 0.4 });
    return new SceneExportSnapshot(this.scene, this.camera, annotations, this.appearance);
  }

  setDisplay(display: DisplayOptions): void {
    this.display = display;
    this.applyDisplay();
    this.applyLabels();
    this.requestRender();
  }

  setLabels(labels: SphereLabelTexts, ariaLabel: string): void {
    this.labels = labels;
    this.applyLabels();
    this.renderer.domElement.setAttribute('aria-label', ariaLabel);
    this.requestRender();
  }

  setReducedMotion(reduced: boolean): void {
    this.reduceMotionPref = reduced;
    if (this.isReducedMotion() && this.transitions.hasActive()) {
      this.transitions.cancelAll();
    }
  }

  setConstruction(model: ConstructionRenderModel, animatePolylineId: string | null = null): void {
    this.constructionLayer.setModel(model, this.display.showBackSide, animatePolylineId);
    this.requestRender();
  }

  setSatellites(model: ConstructionRenderModel): void {
    this.satelliteLayer.setModel(model, this.display.showBackSide);
    this.requestRender();
  }

  /** Reference frames (ecliptic, galactic, horizon, meridian) and their marker labels, all given as EQJ directions. */
  setReferences(set: ReferenceSet, labels: readonly ReferenceLabel[]): void {
    this.referenceLayer.setReferences(set);
    this.referenceLabels = labels;
    this.applyDisplay();
    this.applyLabels();
    this.requestRender();
  }

  /** Sun/Moon markers, true-disk rings and traces (P05). */
  setBodies(model: BodyRenderModel): void {
    this.bodyLayer.setModel(model, this.display.showBackSide);
    this.requestRender();
  }

  /** First-person field of view on the sphere (P07): frustum trace and optional cone; null hides it. */
  setFieldOfView(model: FovRenderModel | null): void {
    this.fovLayer.setModel(model, this.display.showBackSide);
    this.requestRender();
  }

  /** Stage P18/P23/P24 Olympiad overlays (P–Z–X triangle, triple Sun paths, twilight circles); null clears. */
  setSnapEnabled(enabled: boolean): void {
    this.snapEnabled = enabled;
    if (!enabled) this.updateActiveSnap(null);
  }

  setOverThePoleMode(enabled: boolean): void {
    if (this.overThePoleMode === enabled) return;
    this.overThePoleMode = enabled;
    if (enabled) {
      this.cameraQuat = anglesToQuaternion(this.yawDeg, this.pitchDeg);
      this.trackballActive = true;
    } else {
      const state = quaternionToCameraState(this.cameraQuat);
      this.yawDeg = state.yawDeg;
      this.pitchDeg = clampPitchDeg(state.pitchDeg);
      this.cameraQuat = anglesToQuaternion(this.yawDeg, this.pitchDeg);
      this.trackballActive = false;
      this.updateCamera();
    }
  }

  private setModifierHint(hint: ModifierHint): void {
    if (this.currentModHint === hint) return;
    this.currentModHint = hint;
    this.options.onModifierHintChange?.(hint);
  }

  setSnapTargets(points: readonly SnapTargetPoint[], circles: readonly SnapTargetCircle[]): void {
    this.snapPoints = points;
    this.snapCircles = circles;
  }

  setZenithEqj(eqj: Vec3 | null): void {
    this.zenithEqj = eqj;
  }

  setInspectTargets(candidates: readonly InspectCandidate[]): void {
    this.inspectCandidates = candidates;
  }

  setInspectHighlight(target: { eqj: Vec3; radius?: number } | null): void {
    this.inspectHighlight = target ? { eqj: target.eqj, radius: target.radius ?? 0.052 } : null;
    if (!target) {
      if (this.inspectRing && this.inspectRing.visible) {
        this.inspectRing.visible = false;
        this.requestRender();
      }
      return;
    }
    if (!this.inspectRing) {
      const segs = 40;
      const pos = new Float32Array((segs + 1) * 3);
      for (let i = 0; i <= segs; i += 1) {
        const a = (i / segs) * Math.PI * 2;
        pos[i * 3] = Math.cos(a);
        pos[i * 3 + 1] = Math.sin(a);
        pos[i * 3 + 2] = 0;
      }
      const geo = new LineGeometry();
      geo.setPositions(pos);
      const mat = new LineMaterial({ color: 0x111111, linewidth: 2.2, transparent: true, opacity: 0.95, depthWrite: false });
      mat.depthTest = false;
      mat.resolution.set(this.width, this.height);
      this.inspectRingMat = mat;
      this.inspectRing = new Line2(geo, mat);
      this.inspectRing.name = 'sal-inspect-ring';
      this.inspectRing.renderOrder = 22;
      this.scene.add(this.inspectRing);
    }
    this.syncInspectRing();
    this.requestRender();
  }

  private syncInspectRing(): void {
    if (!this.inspectRing || !this.inspectHighlight) return;
    const s = eqjToScene(this.inspectHighlight.eqj);
    const r = this.inspectHighlight.radius;
    this.inspectRing.position.set(s[0] * 1.013, s[1] * 1.013, s[2] * 1.013);
    this.inspectRing.scale.set(r, r, 1);
    this.inspectRing.quaternion.copy(this.camera.quaternion);
    this.inspectRing.visible = true;
    if (this.inspectRingMat) {
      this.inspectRingMat.color.set(this.appearance.colors.accent);
      this.inspectRingMat.resolution.set(this.width, this.height);
    }
  }

  private updateActiveSnap(snap: SnapResult | null): void {
    const prevKey = this.activeSnap ? `${this.activeSnap.targetKind}:${this.activeSnap.id}` : '';
    const nextKey = snap ? `${snap.targetKind}:${snap.id}` : '';
    this.activeSnap = snap;
    if (snap) {
      if (!this.snapRing) {
        const segs = 32;
        const pos = new Float32Array((segs + 1) * 3);
        for (let i = 0; i <= segs; i += 1) {
          const a = (i / segs) * Math.PI * 2;
          pos[i * 3] = Math.cos(a) * 0.048;
          pos[i * 3 + 1] = Math.sin(a) * 0.048;
          pos[i * 3 + 2] = 0;
        }
        const geo = new LineGeometry();
        geo.setPositions(pos);
        const mat = this.makeLineMaterial(0x111111, 1.8, false, 0.95, null);
        mat.depthTest = false;
        mat.resolution.set(this.width, this.height);
        this.snapRing = new Line2(geo, mat);
        this.snapRing.name = 'sal-snap-ring';
        this.snapRing.renderOrder = 20;
        this.scene.add(this.snapRing);
      }
      if (!this.snapTag) {
        this.snapTag = document.createElement('div');
        this.snapTag.className = 'snap-ring-tag';
        this.snapTag.dataset.testid = 'snap-ring-tag';
        this.snapTag.setAttribute('aria-hidden', 'true');
        this.options.container.appendChild(this.snapTag);
      }
      const s = eqjToScene(snap.snappedEqj);
      this.snapRing.position.set(s[0] * 1.012, s[1] * 1.012, s[2] * 1.012);
      this.snapRing.quaternion.copy(this.camera.quaternion);
      this.snapRing.visible = true;
      this.snapTag.textContent = snap.label;
      this.snapTag.style.display = 'inline-flex';
      this.positionSnapTag();
      this.requestRender();
    } else {
      if (this.snapRing && this.snapRing.visible) {
        this.snapRing.visible = false;
        this.requestRender();
      }
      if (this.snapTag && this.snapTag.style.display !== 'none') {
        this.snapTag.style.display = 'none';
      }
    }
    if (prevKey !== nextKey) this.options.onSnapChange?.(snap);
  }

  private positionSnapTag(): void {
    if (!this.activeSnap || !this.snapTag) return;
    const p = projectToScreen(this.basis(), eqjToScene(this.activeSnap.snappedEqj));
    this.snapTag.style.transform = `translate(${(p.x + 14).toFixed(1)}px, ${(p.y - 12).toFixed(1)}px)`;
  }

  private resolveSnap(eqj: Vec3, excludeId?: string): { eqj: Vec3; snap: SnapResult | null } {
    if (!this.snapEnabled || (this.snapPoints.length === 0 && this.snapCircles.length === 0)) {
      return { eqj, snap: null };
    }
    const candidates = excludeId ? this.snapPoints.filter((pt) => pt.id !== excludeId) : this.snapPoints;
    const snap = findMagneticSnap(eqj, candidates, this.snapCircles);
    return snap ? { eqj: snap.snappedEqj, snap } : { eqj, snap: null };
  }

  setOlympiadOverlays(model: OlympiadRenderModel | null, forcePzxReveal = false, revealMode: 'interactive' | 'lesson' = 'interactive'): void {
    this.olympiadLayer.setModel(model, this.display.showBackSide, forcePzxReveal, revealMode);
    this.requestRender();
  }

  /** Re-runs the staggered `P-Z-X` reveal animation (e.g. Guided Lessons / Replay Animation). */
  triggerPzxReveal(revealMode: 'interactive' | 'lesson' = 'lesson'): void {
    this.olympiadLayer.triggerPzxReveal(revealMode);
    this.requestRender();
  }

  /** Marker enlargement factors (marker radius / true disk radius in pixels) at the current zoom. */
  getBodyExaggeration(): Partial<Record<BodyKey, number>> {
    return this.bodyLayer.exaggeration(this.basis());
  }

  setInteraction(interaction: SceneInteraction): void {
    this.interaction = interaction;
    const canvas = this.renderer.domElement;
    canvas.classList.toggle('mode-create', interaction.mode === 'create');
    canvas.classList.toggle('mode-select', interaction.mode === 'select');
  }

  /** Test/debug helper: client (CSS) coordinates of an EQJ direction and whether it faces the camera. */
  projectEqj(eqj: Vec3): { x: number; y: number; front: boolean } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const s = projectToScreen(this.basis(), eqjToScene(eqj));
    return { x: rect.left + s.x, y: rect.top + s.y, front: s.depth >= 0 };
  }

  /** Turns the camera so that an EQJ direction faces the viewer (display only; keeps the zoom). */
  lookAtEqj(eqj: Vec3): void {
    this.transitions.cancel('camera');
    const [x, y, z] = eqjToScene(eqj);
    const length = Math.hypot(x, y, z);
    if (!(length > 0)) return;
    this.yawDeg = wrapDegrees((Math.atan2(x, z) * 180) / Math.PI);
    this.pitchDeg = clampPitchDeg((Math.asin(Math.max(-1, Math.min(1, y / length))) * 180) / Math.PI);
    this.cameraQuat = anglesToQuaternion(this.yawDeg, this.pitchDeg);
    this.trackballActive = this.overThePoleMode;
    this.updateCamera();
  }

  /** Smoothly turns the camera so that an EQJ direction faces the viewer along the shortest yaw path. */
  animateLookAtEqj(eqj: Vec3, durationMs = 480): void {
    const [x, y, z] = eqjToScene(eqj);
    const length = Math.hypot(x, y, z);
    if (!(length > 0)) return;
    const targetYaw = wrapDegrees((Math.atan2(x, z) * 180) / Math.PI);
    const targetPitch = clampPitchDeg((Math.asin(Math.max(-1, Math.min(1, y / length))) * 180) / Math.PI);
    this.animateCamera(targetYaw, targetPitch, this.zoom, durationMs);
  }

  resetView(): void {
    this.transitions.cancel('camera');
    this.yawDeg = DEFAULT_YAW_DEG;
    this.pitchDeg = DEFAULT_PITCH_DEG;
    this.cameraQuat = anglesToQuaternion(DEFAULT_YAW_DEG, DEFAULT_PITCH_DEG);
    this.trackballActive = this.overThePoleMode;
    this.zoom = 1;
    this.updateCamera();
  }

  /** Smoothly returns camera to default yaw, pitch, and zoom. */
  animateResetView(durationMs = 420): void {
    this.animateCamera(DEFAULT_YAW_DEG, DEFAULT_PITCH_DEG, 1, durationMs);
  }

  zoomBy(factor: number): void {
    this.transitions.cancel('camera');
    this.zoom = clampZoom(this.zoom * factor);
    this.updateCamera();
  }

  /** Display snapshot restored by the experiment recovery checkpoint, never a scientific input. */
  restoreCamera(snapshot: CameraSnapshot): void {
    this.transitions.cancel('camera');
    this.yawDeg = wrapDegrees(snapshot.yawDeg);
    this.pitchDeg = clampPitchDeg(snapshot.pitchDeg);
    this.cameraQuat = anglesToQuaternion(this.yawDeg, this.pitchDeg);
    this.trackballActive = this.overThePoleMode;
    this.zoom = clampZoom(snapshot.zoom);
    this.updateCamera();
  }

  getDebugInfo(): SceneDebugInfo {
    const canvas = this.renderer.domElement;
    return {
      activeScenes: SphereScene.activeInstances,
      frames: this.frames,
      renderLoopActive: this.rafId !== 0,
      geometries: this.renderer.info.memory.geometries,
      programs: this.renderer.info.programs?.length ?? 0,
      pixelRatio: this.renderer.getPixelRatio(),
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
      constructionItems: this.constructionLayer.itemCount,
      referenceLines: this.referenceLayer.visibleLineCounts(),
      referenceLabels: this.visibleReferenceLabels().length,
      referenceGeometryBuilds: this.referenceLayer.geometryBuilds,
      bodies: this.bodyLayer.debug,
      bodyExaggeration: this.bodyLayer.exaggeration(this.basis()),
      fov: this.fovLayer.debug,
      olympiad: this.olympiadLayer.debug,
      activeTransitions: this.transitions.activeCount,
      overThePoleMode: this.overThePoleMode,
      maxPitchDeg: MAX_PITCH_DEG,
      pitchDeg: this.pitchDeg,
      yawDeg: this.yawDeg,
      up: [this.camera.up.x, this.camera.up.y, this.camera.up.z],
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.transitions.cancelAll();
    SphereScene.activeInstances -= 1;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    this.labelLayer.dispose();
    this.snapTag?.remove();
    this.snapTag = null;
    this.constructionLayer.dispose();
    this.satelliteLayer.dispose();
    this.referenceLayer.dispose();
    this.bodyLayer.dispose();
    this.fovLayer.dispose();
    this.olympiadLayer.dispose();
    this.scene.traverse((object: Object3D) => {
      const renderable = object as Mesh;
      renderable.geometry?.dispose();
      const material = renderable.material;
      if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
      else material?.dispose();
    });
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  // ---- scene construction --------------------------------------------------------

  private emptyGroup(): GuideGroup {
    return { front: [], back: [] };
  }

  private buildSphere(): void {
    const geometry = new SphereGeometry(SPHERE_RADIUS, 96, 64);
    const material = new ShaderMaterial({
      vertexShader: SPHERE_VERTEX,
      fragmentShader: SPHERE_FRAGMENT,
      transparent: true,
      uniforms: {
        exportCentre: { value: new Color(0.972, 0.980, 0.992) },
        exportEdge: { value: new Color(0.780, 0.840, 0.915) },
        shellOpacity: { value: 1.0 },
      },
    });
    const sphere = new Mesh(geometry, material);
    sphere.renderOrder = 0;
    sphere.receiveShadow = false;
    sphere.castShadow = false;
    sphere.userData['salSphereShell'] = true;
    this.scene.add(sphere);
  }

  private makeLineMaterial(color: number, width: number, dashed: boolean, opacity: number, side: 'front' | 'back' | null): LineMaterial {
    const material = new LineMaterial({
      color,
      linewidth: width,
      transparent: opacity < 1,
      opacity,
      depthWrite: false,
      dashed,
      dashSize: 0.025,
      gapSize: 0.02,
    });
    if (side) material.clippingPlanes = [side === 'front' ? this.frontPlane : this.backPlane];
    if (side === 'back') material.userData['salBackLine'] = true;
    this.lineMaterials.push(material);
    return material;
  }

  /** One guide = a solid "front" line (hemisphere facing the camera) + a dashed faint "back" line (far hemisphere), split exactly at the limb. */
  private addGuide(points: readonly Vec3[], style: GuideStyle, group: GuideGroup, radius = GUIDE_RADIUS, frontOrder = 4): void {
    const positions = new Float32Array(points.length * 3);
    points.forEach((point, index) => {
      positions[index * 3] = point[0] * radius;
      positions[index * 3 + 1] = point[1] * radius;
      positions[index * 3 + 2] = point[2] * radius;
    });
    const geometry = new LineGeometry();
    geometry.setPositions(positions);

    const front = new Line2(geometry, this.makeLineMaterial(style.frontColor, style.width, false, 1, 'front'));
    front.computeLineDistances();
    front.receiveShadow = false;
    front.renderOrder = frontOrder;

    const backMaterial = this.makeLineMaterial(style.backColor, Math.max(1, style.width * 0.8), true, style.backOpacity, 'back');
    backMaterial.depthTest = false; // drawn over the translucent-looking surface: the far side is seen "through" the sphere
    const back = new Line2(geometry, backMaterial);
    back.receiveShadow = false;
    back.renderOrder = 2;

    this.scene.add(front, back);
    group.front.push(front);
    group.back.push(back);
  }

  private buildGuides(): void {
    const grid: GuideStyle = { frontColor: PALETTE.gridFront, backColor: PALETTE.gridBack, width: 1, backOpacity: 0.9 };
    // Parallels every 30 degrees of declination except the equator, hour circles every 30 degrees of RA.
    for (const dec of [-60, -30, 30, 60]) this.addGuide(parallelGuide(dec), grid, this.groups.grid, GRID_RADIUS, 3);
    for (let ra = 0; ra < 180; ra += 30) this.addGuide(hourCircleGuide(ra), grid, this.groups.grid, GRID_RADIUS, 3);

    this.addGuide(
      equatorGuide(),
      { frontColor: PALETTE.equatorFront, backColor: PALETTE.equatorBack, width: 2.4, backOpacity: 0.95 },
      this.groups.equator,
      GUIDE_RADIUS,
      4,
    );

    this.addGuide(axisGuide('x', AXIS_EXTENT), { frontColor: PALETTE.axisX, backColor: PALETTE.axisXBack, width: 1.8, backOpacity: 0.95 }, this.groups.axes, GUIDE_RADIUS, 4);
    this.addGuide(axisGuide('y', AXIS_EXTENT), { frontColor: PALETTE.axisY, backColor: PALETTE.axisYBack, width: 1.8, backOpacity: 0.95 }, this.groups.axes, GUIDE_RADIUS, 4);
    this.addGuide(axisGuide('z', AXIS_EXTENT), { frontColor: PALETTE.axisZ, backColor: PALETTE.axisZBack, width: 1.8, backOpacity: 0.95 }, this.groups.axes, GUIDE_RADIUS, 4);
  }

  /** Circular silhouette of the sphere, drawn on top and re-oriented to face the camera each frame. */
  private buildLimbRing(): Line2 {
    const segments = 192;
    const positions = new Float32Array((segments + 1) * 3);
    for (let i = 0; i <= segments; i += 1) {
      const angle = (i / segments) * 2 * Math.PI;
      positions[i * 3] = Math.cos(angle);
      positions[i * 3 + 1] = Math.sin(angle);
      positions[i * 3 + 2] = 0;
    }
    const geometry = new LineGeometry();
    geometry.setPositions(positions);
    const material = this.makeLineMaterial(PALETTE.limb, 1.8, false, 1, null);
    material.depthTest = false;
    const ring = new Line2(geometry, material);
    ring.renderOrder = 10;
    this.scene.add(ring);
    return ring;
  }

  /** Small dot at the sphere centre, drawn through the surface. */
  private buildCenterMarker(): void {
    const material = new MeshBasicMaterial({ color: PALETTE.center, depthTest: false });
    const marker = new Mesh(new SphereGeometry(0.015, 16, 12), material);
    marker.renderOrder = 4;
    this.scene.add(marker);
  }

  private applyLabels(): void {
    const axisLabels: LabelDefinition[] = [
      { direction: this.sceneDirection([1, 0, 0]), text: 'X · 0h', kind: 'axis' },
      { direction: this.sceneDirection([0, 1, 0]), text: 'Y · 6h', kind: 'axis' },
      { direction: this.sceneDirection([-1, 0, 0]), text: '12h', kind: 'axis' },
      { direction: this.sceneDirection([0, -1, 0]), text: '18h', kind: 'axis' },
    ];
    const poleLabels: LabelDefinition[] = [
      { direction: this.sceneDirection([0, 0, 1]), text: this.labels.northPole, kind: 'pole' },
      { direction: this.sceneDirection([0, 0, -1]), text: this.labels.southPole, kind: 'pole' },
    ];
    const referenceLabels: LabelDefinition[] = this.visibleReferenceLabels().map((label) => ({
      direction: this.sceneDirection(label.eqj),
      text: label.text,
      kind: 'ref',
      tone: label.group,
      ...(label.below ? { below: true } : {}),
    }));
    this.labelLayer.setLabels([...axisLabels, ...poleLabels, ...referenceLabels]);
  }

  private visibleReferenceLabels(): readonly ReferenceLabel[] {
    const shown: Record<ReferenceLabel['group'], boolean> = {
      horizon: this.display.showHorizon,
      meridian: this.display.showMeridian,
      ecliptic: this.display.showEcliptic,
      galactic: this.display.showGalactic,
    };
    return this.referenceLabels.filter((label) => shown[label.group]);
  }

  /** EQJ direction -> scene direction through the single mapping in core/coordinates/displayAxes. */
  private sceneDirection(eqj: Vec3): [number, number, number] {
    const [x, y, z] = eqjToScene(eqj);
    return [x, y, z];
  }

  private applyDisplay(): void {
    const { showGrid, showEquator, showAxes, showLabels, showBackSide } = this.display;
    const apply = (group: GuideGroup, visible: boolean): void => {
      group.front.forEach((line) => (line.visible = visible));
      group.back.forEach((line) => (line.visible = visible && showBackSide));
    };
    apply(this.groups.grid, showGrid);
    apply(this.groups.equator, showEquator);
    apply(this.groups.axes, showAxes);
    const d = this.display;
    this.referenceLayer?.setVisibility(
      {
        ecliptic: d.showEcliptic,
        eclipticGrid: d.showEclipticGrid,
        galactic: d.showGalactic,
        galacticGrid: d.showGalacticGrid,
        horizon: d.showHorizon,
        horizonGrid: d.showHorizonGrid,
        meridian: d.showMeridian,
      },
      showBackSide,
    );
    this.labelLayer.setVisible(showLabels);
    this.constructionLayer?.setShowBackSide(showBackSide);
    this.satelliteLayer?.setShowBackSide(showBackSide);
    this.bodyLayer?.setShowBackSide(showBackSide);
    this.fovLayer?.setShowBackSide(showBackSide);
    this.olympiadLayer?.setShowBackSide(showBackSide);
  }

  // ---- size / camera -------------------------------------------------------------

  private applySize(): void {
    const container = this.options.container;
    const rect = container.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(cappedPixelRatio(window.devicePixelRatio));
    this.renderer.setSize(width, height, false);
    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    for (const material of this.lineMaterials) material.resolution.set(width, height);
    this.constructionLayer.setResolution(width, height);
    this.satelliteLayer.setResolution(width, height);
    this.referenceLayer.setResolution(width, height);
    this.bodyLayer.setResolution(width, height);
    this.fovLayer.setResolution(width, height);
    this.olympiadLayer.setResolution(width, height);
    this.inspectRingMat?.resolution.set(width, height);
    this.updateCamera();
  }

  private updateCamera(): void {
    const { halfWidth, halfHeight } = frustumHalfExtents(this.width, this.height);
    this.camera.left = -halfWidth;
    this.camera.right = halfWidth;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.zoom = this.zoom;
    if (this.trackballActive) {
      const state = quaternionToCameraState(this.cameraQuat);
      this.yawDeg = state.yawDeg;
      this.pitchDeg = state.pitchDeg;
      this.cameraDir.set(state.direction[0], state.direction[1], state.direction[2]);
      this.camera.position.set(
        state.direction[0] * CAMERA_DISTANCE,
        state.direction[1] * CAMERA_DISTANCE,
        state.direction[2] * CAMERA_DISTANCE,
      );
      this.camera.up.set(state.up[0], state.up[1], state.up[2]);
    } else {
      const [dx, dy, dz] = cameraDirection(this.yawDeg, this.pitchDeg);
      this.cameraDir.set(dx, dy, dz);
      this.camera.position.set(dx * CAMERA_DISTANCE, dy * CAMERA_DISTANCE, dz * CAMERA_DISTANCE);
      this.camera.up.set(0, 1, 0);
      this.cameraQuat = anglesToQuaternion(this.yawDeg, this.pitchDeg);
    }
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.frontPlane.normal.copy(this.cameraDir);
    this.backPlane.normal.copy(this.cameraDir).negate();
    this.requestRender();
  }

  private basis(): ViewBasis {
    if (this.trackballActive) {
      const forward = new Vector3().copy(this.cameraDir).normalize();
      const right = new Vector3().crossVectors(this.camera.up, forward).normalize();
      const up = new Vector3().crossVectors(forward, right).normalize();
      const { halfWidth, halfHeight } = frustumHalfExtents(this.width, this.height);
      const scale = (Math.max(1, Math.min(this.width, this.height)) / (2 * Math.min(halfWidth, halfHeight))) * this.zoom;
      return {
        right: [right.x, right.y, right.z],
        up: [up.x, up.y, up.z],
        forward: [forward.x, forward.y, forward.z],
        pixelsPerUnit: scale,
        centerX: this.width / 2,
        centerY: this.height / 2,
      };
    }
    return viewBasis(this.yawDeg, this.pitchDeg, this.zoom, this.width, this.height);
  }

  private snapshot(): CameraSnapshot {
    const eqj = sceneToEqj([this.cameraDir.x, this.cameraDir.y, this.cameraDir.z]);
    const { raDeg, decDeg } = eqjVectorToRaDec(eqj);
    return { yawDeg: this.yawDeg, pitchDeg: this.pitchDeg, zoom: this.zoom, centerRaDeg: raDeg, centerDecDeg: decDeg };
  }

  // ---- interaction ---------------------------------------------------------------

  private listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, handler, options);
    this.cleanups.push(() => target.removeEventListener(type, handler, options));
  }

  private attachInteraction(canvas: HTMLCanvasElement): void {
    type Gesture =
      | { kind: 'pending'; pointerId: number; startX: number; startY: number; lastX: number; lastY: number; hit: HitResult; zenithHit?: boolean }
      | { kind: 'orbit'; pointerId: number; startX: number; startY: number; startYaw: number; startPitch: number; lastX: number; lastY: number; forceTrackball?: boolean }
      | { kind: 'drag-point'; pointerId: number; id: string; side: SphereSide }
      | { kind: 'drag-zenith'; pointerId: number; side: SphereSide };
    let gesture: Gesture | null = null;

    const hintFromEvent = (event: { ctrlKey: boolean; shiftKey: boolean }, forceTrackball = false): ModifierHint =>
      forceTrackball ? 'trackball' : event.ctrlKey ? 'ctrl' : event.shiftKey ? 'shift' : null;

    const local = (event: PointerEvent): { x: number; y: number } => {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const hitAt = (x: number, y: number): HitResult =>
      hitTest(this.basis(), x, y, this.constructionLayer.pickablePoints(), this.constructionLayer.pickablePolylines(), this.interaction.farSide);
    const inspectAt = (x: number, y: number) => {
      const pts: InspectablePoint[] = [
        ...this.constructionLayer.pickablePoints().map((p) => ({ ...p, kind: 'construction' as const })),
        ...this.inspectCandidates.map((c) => ({
          id: c.id,
          kind: c.kind,
          position: eqjToScene(c.eqj),
          radiusPx: c.radiusPx ?? (c.kind === 'body' ? 14 : 12),
        })),
      ];
      const polys: InspectablePolyline[] = [
        ...this.constructionLayer.pickablePolylines().map((p) => ({ ...p, kind: 'construction' as const })),
        ...this.olympiadLayer.pickablePolylines(),
      ];
      return hitTestInspectables(this.basis(), x, y, pts, polys, this.interaction.farSide);
    };
    const setMode = (mode: InteractionMode): void => {
      canvas.classList.toggle('is-dragging', mode === 'orbit');
      canvas.classList.toggle('is-dragging-point', mode === 'drag-point');
      this.options.onInteractionModeChange?.(mode);
    };
    const rotate = (
      dx: number,
      dy: number,
      event: PointerEvent,
      origin?: { startX: number; startY: number; startYaw: number; startPitch: number; x: number; y: number },
      forceTrackball = false,
    ): void => {
      const hint = hintFromEvent(event, forceTrackball);
      this.setModifierHint(hint);
      const useTrackball = this.overThePoleMode || forceTrackball;
      const fine = event.ctrlKey && !event.shiftKey;
      if (useTrackball) {
        if (!this.trackballActive) {
          this.cameraQuat = anglesToQuaternion(this.yawDeg, this.pitchDeg);
          this.trackballActive = true;
        }
        this.cameraQuat = rotateQuaternionTrackball(this.cameraQuat, dx, dy, this.width, this.height, this.zoom, fine);
        this.updateCamera();
        return;
      }
      if (this.trackballActive) {
        const st = quaternionToCameraState(this.cameraQuat);
        this.yawDeg = st.yawDeg;
        this.pitchDeg = clampPitchDeg(st.pitchDeg);
        this.trackballActive = false;
      }
      if (event.shiftKey && origin) {
        const total = applyDrag(
          { yawDeg: origin.startYaw, pitchDeg: origin.startPitch },
          origin.x - origin.startX,
          origin.y - origin.startY,
          this.width,
          this.height,
          this.zoom,
          { snap: true },
        );
        this.yawDeg = total.yawDeg;
        this.pitchDeg = total.pitchDeg;
      } else {
        const next = applyDrag(
          { yawDeg: this.yawDeg, pitchDeg: this.pitchDeg },
          dx,
          dy,
          this.width,
          this.height,
          this.zoom,
          { fine },
        );
        this.yawDeg = next.yawDeg;
        this.pitchDeg = next.pitchDeg;
      }
      this.updateCamera();
    };
    const sideForClicks = (): SphereSide => (this.interaction.farSide ? 'back' : 'front');

    const hitZenith = (x: number, y: number): boolean => {
      if (!this.zenithEqj || !this.options.onZenithDrag) return false;
      const p = projectToScreen(this.basis(), eqjToScene(this.zenithEqj));
      if (p.depth < 0 && !this.interaction.farSide) return false;
      return Math.hypot(x - p.x, y - p.y) <= 15;
    };
    this.listen(canvas, 'contextmenu', (event) => {
      event.preventDefault();
    });
    this.listen(canvas, 'pointerdown', (event) => {
      if (gesture !== null) return;
      if (event.button === 1 || event.button === 2) {
        event.preventDefault();
        this.transitions.cancel('camera');
        const { x, y } = local(event);
        gesture = {
          kind: 'orbit',
          pointerId: event.pointerId,
          startX: x,
          startY: y,
          startYaw: this.yawDeg,
          startPitch: this.pitchDeg,
          lastX: x,
          lastY: y,
          forceTrackball: true,
        };
        try {
          canvas.setPointerCapture(event.pointerId);
        } catch {
          // ignore synthetic pointer events
        }
        setMode('orbit');
        this.setModifierHint('trackball');
        return;
      }
      if (event.button !== 0) return;
      this.transitions.cancel('camera');
      const { x, y } = local(event);
      const hit = hitAt(x, y);
      const zenithHit = this.interaction.mode === 'select' && !hit && hitZenith(x, y);
      gesture = { kind: 'pending', pointerId: event.pointerId, startX: x, startY: y, lastX: x, lastY: y, hit, zenithHit };
      canvas.setPointerCapture(event.pointerId);
    });

    this.listen(canvas, 'pointermove', (event) => {
      const { x, y } = local(event);
      if (!gesture) {
        // hover feedback only
        const hit = hitAt(x, y);
        const inspectHit = !hit && this.interaction.mode === 'select' ? inspectAt(x, y) : null;
        const overPoint = hit?.kind === 'point';
        const overZenith = !hit && this.interaction.mode === 'select' && hitZenith(x, y);
        canvas.classList.toggle('is-over-point', (overPoint || overZenith) && this.interaction.mode === 'select');
        canvas.classList.toggle('is-over-object', !!hit || !!inspectHit || overZenith);
        const hoverId = hit ? hit.id : null;
        this.constructionLayer.setHover(hoverId);
        if (this.interaction.mode === 'create' && this.snapEnabled) {
          const onSphere = screenToSphere(this.basis(), x, y, sideForClicks());
          const rawEqj = onSphere ? sceneToEqj(onSphere) : null;
          const snapped = rawEqj ? this.resolveSnap(rawEqj) : null;
          this.updateActiveSnap(snapped?.snap ?? null);
          this.options.onHoverCoords?.(snapped ? snapped.eqj : null);
        } else {
          this.updateActiveSnap(null);
          if (this.options.onHoverCoords) {
            const onSphere = screenToSphere(this.basis(), x, y, sideForClicks());
            this.options.onHoverCoords(onSphere ? sceneToEqj(onSphere) : null);
          }
        }
        this.requestRender();
        return;
      }
      if (event.pointerId !== gesture.pointerId) return;
      if (gesture.kind === 'pending') {
        if (Math.hypot(x - gesture.startX, y - gesture.startY) < CLICK_DRAG_THRESHOLD_PX) return;
        if (this.interaction.mode === 'select' && gesture.hit?.kind === 'point') {
          gesture = { kind: 'drag-point', pointerId: gesture.pointerId, id: gesture.hit.id, side: gesture.hit.side };
          setMode('drag-point');
          this.options.onPointDragStart?.(gesture.id);
        } else if (gesture.zenithHit) {
          gesture = { kind: 'drag-zenith', pointerId: gesture.pointerId, side: sideForClicks() };
          setMode('drag-point');
        } else {
          const dx = x - gesture.lastX;
          const dy = y - gesture.lastY;
          const startYaw = this.yawDeg;
          const startPitch = this.pitchDeg;
          const startX = gesture.startX;
          const startY = gesture.startY;
          gesture = { kind: 'orbit', pointerId: gesture.pointerId, startX, startY, startYaw, startPitch, lastX: x, lastY: y };
          setMode('orbit');
          rotate(dx, dy, event, { startX, startY, startYaw, startPitch, x, y });
          return;
        }
      }
      if (gesture.kind === 'orbit') {
        rotate(x - gesture.lastX, y - gesture.lastY, event, {
          startX: gesture.startX,
          startY: gesture.startY,
          startYaw: gesture.startYaw,
          startPitch: gesture.startPitch,
          x,
          y,
        }, Boolean(gesture.forceTrackball));
        gesture.lastX = x;
        gesture.lastY = y;
      } else if (gesture.kind === 'drag-point') {
        const basis = this.basis();
        const onSphere = screenToSphere(basis, x, y, gesture.side) ?? limbPoint(basis, x, y);
        const { eqj, snap } = this.resolveSnap(sceneToEqj(onSphere), gesture.id);
        this.updateActiveSnap(snap);
        this.options.onPointDrag?.(gesture.id, eqj);
      } else if (gesture.kind === 'drag-zenith') {
        const basis = this.basis();
        const onSphere = screenToSphere(basis, x, y, gesture.side) ?? limbPoint(basis, x, y);
        this.options.onZenithDrag?.(sceneToEqj(onSphere));
      }
    });

    const end = (event: PointerEvent, cancelled: boolean): void => {
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      const finished = gesture;
      gesture = null;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      if (finished.kind === 'drag-point') this.options.onPointDragEnd?.(finished.id);
      this.updateActiveSnap(null);
      if (finished.kind === 'pending' && !cancelled) {
        const { x, y } = local(event);
        const side = finished.hit?.kind === 'point' ? finished.hit.side : sideForClicks();
        const onSphere = screenToSphere(this.basis(), x, y, side);
        const rawDir = onSphere ? sceneToEqj(onSphere) : null;
        if (rawDir && this.interaction.mode === 'create') {
          const snapped = this.resolveSnap(rawDir);
          // Commit the snapped unit vector on click (even if a background polyline happened to be hit nearby).
          const hit = snapped.snap && finished.hit?.kind === 'object' ? null : finished.hit;
          this.options.onCanvasClick?.({ direction: snapped.eqj, side, hit });
        } else {
          const inspected = inspectAt(x, y);
          if (finished.hit) {
            this.options.onCanvasClick?.({ direction: rawDir, side, hit: finished.hit });
            this.options.onInspectObject?.({ kind: 'construction', id: finished.hit.id });
          } else if (inspected && inspected.kind === 'body') {
            this.options.onCanvasClick?.({ direction: rawDir, side, hit: null });
            this.options.onInspectObject?.({ kind: 'body', id: inspected.id as 'sun' | 'moon' });
          } else if (inspected && inspected.kind === 'reference') {
            this.options.onCanvasClick?.({ direction: rawDir, side, hit: null });
            if (inspected.id.startsWith('kepler:')) {
              const parts = inspected.id.split(':');
              const satId = parts[1] ?? '';
              const marker = (parts[2] ?? 'body') as 'body' | 'asc' | 'desc' | 'perigee' | 'apogee';
              this.options.onInspectObject?.({ kind: 'kepler-sat', id: inspected.id, satId, marker });
            } else {
              this.options.onInspectObject?.({ kind: 'reference', id: inspected.id });
            }
          } else if (inspected && inspected.kind === 'polar-triangle') {
            this.options.onCanvasClick?.({ direction: rawDir, side, hit: null });
            this.options.onInspectObject?.({ kind: 'polar-triangle', id: 'polar-triangle' });
          } else {
            this.options.onCanvasClick?.({ direction: rawDir, side, hit: null });
            this.options.onInspectObject?.(null);
          }
        }
      }
      this.setModifierHint(null);
      setMode('idle');
    };
    this.listen(canvas, 'pointerup', (event) => end(event, false));
    this.listen(canvas, 'pointercancel', (event) => end(event, true));
    this.listen(canvas, 'pointerleave', () => {
      this.constructionLayer.setHover(null);
      this.options.onHoverCoords?.(null);
      this.requestRender();
    });
    const isInputTarget = (t: EventTarget | null): boolean =>
      Boolean((t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]'));
    const onGlobalKeyDown = (event: KeyboardEvent) => {
      // Prevent bare Alt from flashing or toggling the browser/Electron menu bar or toolbars.
      if (event.key === 'Alt' && !isInputTarget(event.target)) {
        event.preventDefault();
        return;
      }
      const hint = hintFromEvent(event);
      if (hint) this.setModifierHint(hint);
    };
    const onGlobalKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Alt' && !isInputTarget(event.target)) {
        event.preventDefault();
      }
      this.setModifierHint(hintFromEvent(event));
    };
    const onBlur = () => this.setModifierHint(null);
    window.addEventListener('keydown', onGlobalKeyDown);
    window.addEventListener('keyup', onGlobalKeyUp);
    window.addEventListener('blur', onBlur);
    this.cleanups.push(() => {
      window.removeEventListener('keydown', onGlobalKeyDown);
      window.removeEventListener('keyup', onGlobalKeyUp);
      window.removeEventListener('blur', onBlur);
    });
    this.listen(
      canvas,
      'wheel',
      (event) => {
        event.preventDefault();
        this.transitions.cancel('camera');
        this.zoom = applyWheel(this.zoom, event.deltaY);
        this.updateCamera();
      },
      { passive: false },
    );
    this.listen(canvas, 'keydown', (event) => {
      if (event.key === 'Alt') {
        event.preventDefault();
        return;
      }
      const step = event.shiftKey ? KEY_ROTATE_DEG * 3 : KEY_ROTATE_DEG;
      switch (event.key) {
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown': {
          this.transitions.cancel('camera');
          if (this.overThePoleMode) {
            if (!this.trackballActive) {
              this.cameraQuat = anglesToQuaternion(this.yawDeg, this.pitchDeg);
              this.trackballActive = true;
            }
            const px = (step * Math.PI) / 180 * (this.width * 0.42);
            const dx = event.key === 'ArrowLeft' ? px : event.key === 'ArrowRight' ? -px : 0;
            const dy = event.key === 'ArrowUp' ? px : event.key === 'ArrowDown' ? -px : 0;
            this.cameraQuat = rotateQuaternionTrackball(this.cameraQuat, dx, dy, this.width, this.height, this.zoom, false);
          } else {
            if (event.key === 'ArrowLeft') this.yawDeg = wrapDegrees(this.yawDeg - step);
            if (event.key === 'ArrowRight') this.yawDeg = wrapDegrees(this.yawDeg + step);
            if (event.key === 'ArrowUp') this.pitchDeg = clampPitchDeg(this.pitchDeg + step);
            if (event.key === 'ArrowDown') this.pitchDeg = clampPitchDeg(this.pitchDeg - step);
          }
          break;
        }
        case '+':
        case '=':
          this.transitions.cancel('camera');
          this.zoom = clampZoom(this.zoom * 1.2);
          break;
        case '-':
          this.transitions.cancel('camera');
          this.zoom = clampZoom(this.zoom / 1.2);
          break;
        case '0':
        case 'Home':
          this.resetView();
          break;
        default:
          return;
      }
      event.preventDefault();
      this.updateCamera();
    });

    const onContextLost = (event: Event): void => {
      event.preventDefault();
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      this.options.onContextLost?.();
    };
    const onContextRestored = (): void => this.options.onContextRestored?.();
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);
    this.cleanups.push(() => {
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
    });
  }

  private attachResize(container: HTMLElement): void {
    const observer = new ResizeObserver(() => {
      if (this.disposed) return;
      this.applySize();
      if (this.frames > 0) {
        this.dirty = false;
        this.renderFrame();
      }
    });
    observer.observe(container);
    this.cleanups.push(() => observer.disconnect());

    // Moving the window between monitors or changing display scaling (125%/150%) changes devicePixelRatio.
    const watchPixelRatio = (): void => {
      this.dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      this.dprQuery.addEventListener('change', onPixelRatioChange, { once: true });
    };
    const onPixelRatioChange = (): void => {
      if (this.disposed) return;
      this.applySize();
      watchPixelRatio();
    };
    watchPixelRatio();
    this.cleanups.push(() => this.dprQuery?.removeEventListener('change', onPixelRatioChange));
  }

  // ---- render loop (exactly one) -------------------------------------------------

  private isReducedMotion(): boolean {
    return isReducedMotionActive(this.reduceMotionPref);
  }

  private animateCamera(targetYawDeg: number, targetPitchDeg: number, targetZoom: number, durationMs: number): void {
    const startYaw = this.yawDeg;
    const startPitch = this.pitchDeg;
    const startZoom = this.zoom;
    const deltaYaw = ((((targetYawDeg - startYaw) % 360) + 540) % 360) - 180;
    const deltaPitch = targetPitchDeg - startPitch;
    const deltaZoom = targetZoom - startZoom;
    if (Math.abs(deltaYaw) < 1e-4 && Math.abs(deltaPitch) < 1e-4 && Math.abs(deltaZoom) < 1e-4) {
      this.transitions.cancel('camera');
      return;
    }
    this.transitions.start(
      'camera',
      {
        durationMs,
        onUpdate: (t) => {
          this.yawDeg = wrapDegrees(startYaw + deltaYaw * t);
          this.pitchDeg = clampPitchDeg(startPitch + deltaPitch * t);
          this.zoom = clampZoom(startZoom + deltaZoom * t);
          this.updateCamera();
        },
        onComplete: () => {
          this.yawDeg = wrapDegrees(targetYawDeg);
          this.pitchDeg = clampPitchDeg(targetPitchDeg);
          this.zoom = clampZoom(targetZoom);
          this.updateCamera();
        },
      },
      this.isReducedMotion(),
    );
    this.requestRender();
  }

  private requestRender(): void {
    this.dirty = true;
  }

  private startLoop(): void {
    const tick = (): void => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);
      if (this.transitions.hasActive()) {
        this.transitions.tick(performance.now());
        this.dirty = true;
      }
      if (!this.dirty) return;
      this.dirty = false;
      this.renderFrame();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private renderFrame(): void {
    this.limbRing.quaternion.copy(this.camera.quaternion);
    if (this.snapRing?.visible) {
      this.snapRing.quaternion.copy(this.camera.quaternion);
      this.positionSnapTag();
    }
    if (this.inspectRing?.visible && this.inspectHighlight) {
      this.syncInspectRing();
    }
    this.labelLayer.update(this.camera, this.cameraDir, this.width, this.height, LABEL_RADIUS);
    this.constructionLayer.updateOverlay(this.basis());
    this.satelliteLayer.updateOverlay(this.basis());
    this.bodyLayer.updateOverlay(this.basis());
    this.fovLayer.updateOverlay(this.basis());
    this.olympiadLayer.updateOverlay(this.basis());
    applySceneAppearance(this.scene, this.appearance);
    this.renderer.setClearColor(this.appearance.colors.viewport, 1);
    this.renderer.render(this.scene, this.camera);
    this.frames += 1;

    const snapshot = this.snapshot();
    const key = `${snapshot.yawDeg.toFixed(3)}|${snapshot.pitchDeg.toFixed(3)}|${snapshot.zoom.toFixed(4)}`;
    if (key !== this.lastEmitted) {
      this.lastEmitted = key;
      this.options.onCameraChange?.(snapshot);
    }
  }
}
