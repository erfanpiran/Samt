import { resolveTheme, type ResolvedTheme } from '../shared/appearance';
import { applySceneAppearance } from './appearance';
import { BackSide, Color, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, Scene, SphereGeometry, Vector3, WebGLRenderer, type Object3D } from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { ENU_TO_FIRST_PERSON, EQJ_TO_SCENE, sceneToEqj } from '../core/coordinates/displayAxes';
import { anglesToVector, applyMatrix, multiply, transpose, type Matrix3 } from '../core/coordinates/frames';
import type { Vec3 } from '../core/geometry/vector';
import { coneBoundary, projectToViewport, type SkyCamera } from '../core/view/skyCamera';
import type { BodyKey, BodyRenderItem, BodyTraceItem } from './BodyLayer';
import { cappedPixelRatio } from './cameraMath';
import type { ConstructionRenderModel } from './constructionRenderModel';
import { configurePerspective, eqjToFirstPerson, toMatrix4 } from './firstPersonCamera';
import { BODY_PALETTE, CONSTRUCTION_PALETTE, FOV_PALETTE, REFERENCE_PALETTE, SCENE_BACKGROUND } from './palette';

/**
 * First-person view of the observer's sky (P07). The camera sits at the observer (scene origin) and looks along the
 * core sky camera's forward direction; every object is a DIRECTION drawn on a unit sphere around the eye, taken from
 * the same evaluated state as the external sphere (topocentric/geocentric body directions from the adapter, evaluated
 * construction, traces). No eye is placed on the giant render sphere and no parallax is inferred from the camera.
 *
 * World axes = the observer's ENU basis (displayAxes.ENU_TO_FIRST_PERSON). Seen from the centre, a perspective camera
 * is a gnomonic projection: the chord between two sample points projects onto the same image line as the great-circle
 * arc between them, so sampled curves are exact in this view.
 *
 * The ground is the hemisphere below the geometric horizon, drawn translucently OVER the sky lines so that objects
 * below the horizon stay visible but faded (horizon visibility is separate from field-of-view inclusion). The
 * background stays white. Owns one canvas, one render loop and every GPU resource it creates.
 */

export interface FirstPersonLabels {
  readonly north: string;
  readonly east: string;
  readonly south: string;
  readonly west: string;
  readonly zenith: string;
  readonly nadir: string;
  readonly horizon: string;
}

export interface FirstPersonModel {
  readonly eqjToHorizontal: Matrix3;
  readonly bodies: readonly BodyRenderItem[];
  readonly traces: readonly BodyTraceItem[];
  readonly showTrueDisks: boolean;
  /** Construction in external-scene axes (the same render model as the sphere); mapped back with EQJ_TO_SCENEᵀ. */
  readonly construction: ConstructionRenderModel;
  /** Full angle of the optional circular cone (drawn as its small circle), or null. */
  readonly coneDeg: number | null;
}

export interface ObserverSceneOptions {
  readonly container: HTMLElement;
  readonly ariaLabel: string;
  readonly labels: FirstPersonLabels;
  /** Viewport size in CSS pixels (the caller derives the aspect ratio for the shared camera model). */
  readonly onResize?: (width: number, height: number) => void;
  /** Pointer drag in CSS pixels and the viewport size (the caller turns it into a new pointing). */
  readonly onDrag?: (dx: number, dy: number, width: number, height: number) => void;
  readonly onDragStateChange?: (dragging: boolean) => void;
  /** Wheel/keyboard zoom: multiply the governing FOV by `factor`. */
  readonly onZoom?: (factor: number) => void;
  /** Keyboard turn in degrees. */
  readonly onTurn?: (dAzimuthDeg: number, dAltitudeDeg: number) => void;
  readonly onContextLost?: () => void;
  readonly onContextRestored?: () => void;
}

export interface ObserverSceneDebugInfo {
  readonly activeScenes: number;
  readonly frames: number;
  readonly width: number;
  readonly height: number;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  /** What the Three.js camera actually uses (must equal the core camera's vertical FOV and aspect). */
  readonly cameraFovDeg: number;
  readonly cameraAspect: number;
  readonly visibleLabels: readonly string[];
  readonly visibleBodies: readonly BodyKey[];
  readonly belowBodies: readonly BodyKey[];
  readonly constructionLines: number;
}

const KEY_TURN_DEG = 5;
const ARC_SEGMENTS = 360;

type LabelId = 'north' | 'east' | 'south' | 'west' | 'zenith' | 'nadir' | 'horizon-ne' | 'horizon-se' | 'horizon-sw' | 'horizon-nw';
const LABEL_DIRECTIONS: Readonly<Record<LabelId, readonly [number, number]>> = {
  north: [0, 0],
  east: [90, 0],
  south: [180, 0],
  west: [270, 0],
  zenith: [0, 90],
  nadir: [0, -90],
  'horizon-ne': [45, 0],
  'horizon-se': [135, 0],
  'horizon-sw': [225, 0],
  'horizon-nw': [315, 0],
};

function horizontalCircle(altDeg: number): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i <= ARC_SEGMENTS; i += 1) out.push(anglesToVector('horizontal', (360 * i) / ARC_SEGMENTS, altDeg));
  return out;
}

function verticalCircle(azDeg: number): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i <= ARC_SEGMENTS; i += 1) {
    const t = (i / ARC_SEGMENTS) * 360;
    out.push(t <= 180 ? anglesToVector('horizontal', azDeg, -90 + t) : anglesToVector('horizontal', azDeg + 180, 270 - t));
  }
  return out;
}

export class ObserverScene {
  static activeInstances = 0;

  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera3 = new PerspectiveCamera(60, 1, 0.01, 100);
  private readonly overlay: HTMLDivElement;
  private readonly labelNodes = new Map<LabelId, HTMLDivElement>();
  private readonly bodyMarkers = new Map<BodyKey, HTMLDivElement>();
  private pointMarkers = new Map<string, HTMLDivElement>();
  private readonly materials: LineMaterial[] = [];
  private readonly cleanups: (() => void)[] = [];
  private readonly eqjGroup = new Group();
  private readonly sceneGroup = new Group();
  private readonly enuGroup = new Group();
  private readonly rings = new Map<BodyKey, Line2>();
  private traceKeys = new Map<BodyKey, { key: string; line: Line2 }>();
  private constructionLines: Line2[] = [];
  private constructionModel: ConstructionRenderModel | null = null;
  private cone: Line2 | null = null;
  private coneKey = '';
  private twilightLines: Line2[] = [];
  private showTwilightCircles = false;
  private model: FirstPersonModel | null = null;
  private sky: SkyCamera | null = null;
  private labels: FirstPersonLabels;
  private width = 1;
  private height = 1;
  private rafId = 0;
  private dirty = true;
  private appearance: ResolvedTheme = resolveTheme();
  setAppearance(theme: ResolvedTheme): void { this.appearance=theme; this.dirty=true; }
  private disposed = false;
  private frames = 0;

  constructor(private readonly options: ObserverSceneOptions) {
    this.labels = options.labels;
    this.renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(new Color(SCENE_BACKGROUND), 1);
    const canvas = this.renderer.domElement;
    canvas.className = 'observer-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', options.ariaLabel);
    options.container.appendChild(canvas);
    this.scene.background = new Color(SCENE_BACKGROUND);

    for (const group of [this.eqjGroup, this.sceneGroup, this.enuGroup]) {
      group.matrixAutoUpdate = false;
      this.scene.add(group);
    }
    this.buildHorizonFrame();

    this.overlay = document.createElement('div');
    this.overlay.className = 'observer-overlay';
    this.overlay.setAttribute('aria-hidden', 'true');
    options.container.appendChild(this.overlay);
    this.buildLabels();

    this.attachInteraction(canvas);
    this.attachResize(options.container);
    ObserverScene.activeInstances += 1;
    this.applySize();
    this.startLoop();
  }

  // ---- public API ----------------------------------------------------------------

  setCamera(sky: SkyCamera): void {
    this.sky = sky;
    configurePerspective(this.camera3, sky);
    this.syncCone();
    this.requestRender();
  }

  /** Stage P18: toggles dashed depression circles at −6° (civil), −12° (nautical), and −18° (astronomical). */
  setShowTwilightCircles(show: boolean): void {
    if (show === this.showTwilightCircles) return;
    this.showTwilightCircles = show;
    for (const line of this.twilightLines) this.disposeObject(line);
    this.twilightLines = [];
    if (show) {
      const specs: readonly [number, number][] = [
        [-6, 0x2f6fd1],
        [-12, 0x7e22ce],
        [-18, 0x475569],
      ];
      for (const [altDeg, color] of specs) {
        const line = this.line(horizontalCircle(altDeg), this.material(color, 1.4, { dashed: true, opacity: 0.78 }), 9);
        line.name = `twilight-${altDeg}`;
        this.enuGroup.add(line);
        this.twilightLines.push(line);
      }
    }
    this.requestRender();
  }

  setModel(model: FirstPersonModel): void {
    this.model = model;
    const m = eqjToFirstPerson(model.eqjToHorizontal);
    this.eqjGroup.matrix.copy(toMatrix4(m));
    this.sceneGroup.matrix.copy(toMatrix4(multiply(m, transpose(EQJ_TO_SCENE))));
    this.eqjGroup.matrixWorldNeedsUpdate = true;
    this.sceneGroup.matrixWorldNeedsUpdate = true;
    this.syncRings(model);
    this.syncTraces(model);
    this.syncConstruction(model.construction);
    this.syncBodyMarkers(model);
    this.syncPointMarkers(model.construction);
    this.syncCone();
    this.requestRender();
  }

  setLabels(labels: FirstPersonLabels, ariaLabel: string): void {
    this.labels = labels;
    this.renderer.domElement.setAttribute('aria-label', ariaLabel);
    for (const [id, node] of this.labelNodes) node.textContent = this.labelText(id);
    this.requestRender();
  }

  /** Client (CSS) coordinates of an ENU direction in this viewport, from the core projection (null behind the eye). */
  projectEnu(enu: Vec3): { x: number; y: number; inFrustum: boolean } | null {
    if (!this.sky) return null;
    const p = projectToViewport(this.sky, enu, this.width, this.height);
    if (!p) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + p.x, y: rect.top + p.y, inFrustum: p.inFrustum };
  }

  getDebugInfo(): ObserverSceneDebugInfo {
    const canvas = this.renderer.domElement;
    const visible = (node: HTMLElement): boolean => !node.classList.contains('is-hidden');
    return {
      activeScenes: ObserverScene.activeInstances,
      frames: this.frames,
      width: this.width,
      height: this.height,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
      cameraFovDeg: this.camera3.fov,
      cameraAspect: this.camera3.aspect,
      visibleLabels: [...this.labelNodes].filter(([, n]) => visible(n)).map(([id]) => id),
      visibleBodies: [...this.bodyMarkers].filter(([, n]) => visible(n)).map(([id]) => id),
      belowBodies: (this.model?.bodies ?? []).filter((b) => b.below).map((b) => b.id),
      constructionLines: this.constructionLines.length,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    ObserverScene.activeInstances -= 1;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    this.scene.traverse((object: Object3D) => {
      const renderable = object as Mesh;
      renderable.geometry?.dispose();
      const material = renderable.material;
      if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
      else material?.dispose();
    });
    this.scene.clear();
    this.overlay.remove();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  // ---- construction --------------------------------------------------------------

  private material(color: number, width: number, opts: { dashed?: boolean; opacity?: number } = {}): LineMaterial {
    const opacity = opts.opacity ?? 1;
    const material = new LineMaterial({ color, linewidth: width, transparent: opacity < 1, opacity, depthTest: false, depthWrite: false, dashed: opts.dashed ?? false, dashSize: 0.02, gapSize: 0.015 });
    material.resolution.set(this.width, this.height);
    this.materials.push(material);
    return material;
  }

  private line(points: readonly Vec3[], material: LineMaterial, renderOrder: number): Line2 {
    const positions = new Float32Array(points.length * 3);
    points.forEach((v, i) => {
      positions[i * 3] = v[0];
      positions[i * 3 + 1] = v[1];
      positions[i * 3 + 2] = v[2];
    });
    const geometry = new LineGeometry();
    geometry.setPositions(positions);
    const line = new Line2(geometry, material);
    line.computeLineDistances();
    line.renderOrder = renderOrder;
    line.frustumCulled = false;
    return line;
  }

  private disposeObject(object: Line2 | Mesh): void {
    object.geometry?.dispose();
    const material = object.material;
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else material?.dispose();
    const index = this.materials.indexOf(material as LineMaterial);
    if (index >= 0) this.materials.splice(index, 1);
    object.parent?.remove(object);
  }

  /** Altitude/azimuth grid, ground hemisphere and horizon, all in ENU (constant). */
  private buildHorizonFrame(): void {
    this.enuGroup.matrix.copy(toMatrix4(ENU_TO_FIRST_PERSON));
    const grid = this.material(REFERENCE_PALETTE.horizonGrid.front, 1, { opacity: 0.9 });
    for (const alt of [-60, -30, 30, 60]) this.enuGroup.add(this.line(horizontalCircle(alt), grid, 1));
    for (let az = 0; az < 180; az += 30) this.enuGroup.add(this.line(verticalCircle(az), grid, 1));

    // Ground: the hemisphere below the geometric horizon (SphereGeometry's pole axis is +Y; rotate it onto Up = +Z).
    const ground = new Mesh(
      new SphereGeometry(2, 96, 24, 0, 2 * Math.PI, Math.PI / 2, Math.PI / 2),
      new MeshBasicMaterial({ color: 0xdfe8d8, transparent: true, opacity: 0.62, side: BackSide, depthTest: false, depthWrite: false }),
    );
    ground.rotation.x = Math.PI / 2;
    ground.renderOrder = 8;
    ground.name = 'ground';
    this.scene.add(ground);

    const horizon = this.line(horizontalCircle(0), this.material(REFERENCE_PALETTE.horizon.front, REFERENCE_PALETTE.horizon.width + 0.6), 9);
    horizon.name = 'horizon';
    this.enuGroup.add(horizon);
  }

  private labelText(id: LabelId): string {
    return id.startsWith('horizon') ? this.labels.horizon : this.labels[id as Exclude<LabelId, `horizon-${string}`>];
  }

  private buildLabels(): void {
    for (const id of Object.keys(LABEL_DIRECTIONS) as LabelId[]) {
      const node = document.createElement('div');
      const cardinal = id === 'north' || id === 'east' || id === 'south' || id === 'west';
      node.className = `fp-label fp-label--${cardinal ? 'cardinal' : id.startsWith('horizon') ? 'horizon' : 'pole'}`;
      node.dataset.label = id;
      node.textContent = this.labelText(id);
      this.overlay.appendChild(node);
      this.labelNodes.set(id, node);
    }
  }

  private syncRings(model: FirstPersonModel): void {
    const Z = new Vector3(0, 0, 1);
    for (const body of model.bodies) {
      let ring = this.rings.get(body.id);
      if (!ring) {
        const unit: Vec3[] = [];
        for (let i = 0; i <= 96; i += 1) unit.push([Math.cos((i / 96) * 2 * Math.PI), Math.sin((i / 96) * 2 * Math.PI), 0]);
        ring = this.line(unit, this.material(BODY_PALETTE[body.id].ring, 1.6), 5);
        ring.matrixAutoUpdate = true;
        this.scene.add(ring);
        this.rings.set(body.id, ring);
      }
      // True angular radius ρ about the ENU direction (same direction as the sphere marker): exact small circle.
      const enu = applyMatrix(eqjToFirstPerson(model.eqjToHorizontal), body.direction);
      const n = new Vector3(enu[0], enu[1], enu[2]).normalize();
      ring.quaternion.copy(new Quaternion().setFromUnitVectors(Z, n));
      ring.position.copy(n).multiplyScalar(Math.cos(body.angularRadius));
      ring.scale.set(Math.sin(body.angularRadius), Math.sin(body.angularRadius), 1);
      ring.visible = model.showTrueDisks;
    }
    for (const [id, ring] of this.rings) {
      if (!model.bodies.some((b) => b.id === id)) {
        this.disposeObject(ring);
        this.rings.delete(id);
      }
    }
  }

  private syncTraces(model: FirstPersonModel): void {
    const wanted = new Set(model.traces.map((t) => t.id));
    for (const [id, entry] of this.traceKeys) {
      if (!wanted.has(id)) {
        this.disposeObject(entry.line);
        this.traceKeys.delete(id);
      }
    }
    for (const trace of model.traces) {
      const entry = this.traceKeys.get(trace.id);
      const key = `${trace.space}|${trace.key}`;
      if (entry?.key === key || trace.points.length < 2) continue;
      if (entry) this.disposeObject(entry.line);
      const line = this.line(trace.points, this.material(BODY_PALETTE[trace.id].trace, 1.8), 2);
      (trace.space === 'enu' ? this.enuGroup : this.eqjGroup).add(line);
      this.traceKeys.set(trace.id, { key, line });
    }
  }

  private syncConstruction(model: ConstructionRenderModel): void {
    if (model === this.constructionModel) return;
    this.constructionModel = model;
    for (const line of this.constructionLines) this.disposeObject(line);
    this.constructionLines = [];
    for (const polyline of model.polylines) {
      if (polyline.points.length < 2) continue;
      const style = CONSTRUCTION_PALETTE[polyline.kind];
      const line = this.line(polyline.points, this.material(polyline.id.startsWith('sat-track:') ? 0x8b277c : polyline.selected ? CONSTRUCTION_PALETTE.selectionHalo : style.front, style.width), 3);
      this.sceneGroup.add(line);
      this.constructionLines.push(line);
    }
  }

  private syncCone(): void {
    const coneDeg = this.model?.coneDeg ?? null;
    const sky = this.sky;
    const key = coneDeg === null || !sky ? '' : `${coneDeg}|${sky.pointing.azimuthDeg}|${sky.pointing.altitudeDeg}`;
    if (key === this.coneKey) return;
    this.coneKey = key;
    if (this.cone) {
      this.disposeObject(this.cone);
      this.cone = null;
    }
    if (coneDeg === null || !sky) return;
    this.cone = this.line(coneBoundary(sky, coneDeg), this.material(FOV_PALETTE.cone, 2, { dashed: true }), 10);
    this.enuGroup.add(this.cone);
  }

  private syncBodyMarkers(model: FirstPersonModel): void {
    for (const [id, marker] of this.bodyMarkers) {
      if (!model.bodies.some((b) => b.id === id)) {
        marker.remove();
        this.bodyMarkers.delete(id);
      }
    }
    for (const body of model.bodies) {
      let marker = this.bodyMarkers.get(body.id);
      if (!marker) {
        marker = document.createElement('div');
        marker.className = `body-marker body-marker--${body.id} fp-body`;
        marker.dataset.body = body.id;
        const dot = document.createElement('span');
        dot.className = 'body-marker__dot';
        const label = document.createElement('span');
        label.className = 'body-marker__label';
        marker.append(dot, label);
        this.overlay.appendChild(marker);
        this.bodyMarkers.set(body.id, marker);
      }
      const label = marker.querySelector('.body-marker__label');
      if (label && label.textContent !== body.label) label.textContent = body.label;
      marker.classList.toggle('is-below', body.below);
    }
  }

  private syncPointMarkers(model: ConstructionRenderModel): void {
    const next = new Map<string, HTMLDivElement>();
    for (const point of model.points) {
      let marker = this.pointMarkers.get(point.id);
      if (!marker) {
        marker = document.createElement('div');
        marker.className = point.id.startsWith('satellite:') ? 'cpoint fp-point satellite-point' : 'cpoint fp-point';
        marker.dataset.id = point.id;
        const dot = document.createElement('span');
        dot.className = 'cpoint__dot';
        const label = document.createElement('span');
        label.className = 'cpoint__label';
        marker.append(dot, label);
        this.overlay.appendChild(marker);
      }
      const label = marker.querySelector('.cpoint__label');
      if (label && label.textContent !== point.label) label.textContent = point.label;
      marker.classList.toggle('is-selected', point.selected);
      next.set(point.id, marker);
    }
    for (const [id, marker] of this.pointMarkers) if (!next.has(id)) marker.remove();
    this.pointMarkers = next;
  }

  // ---- overlay positions (core projection) -------------------------------------------

  private place(node: HTMLElement, enu: Vec3, margin: number): boolean {
    const sky = this.sky;
    const p = sky ? projectToViewport(sky, enu, this.width, this.height) : null;
    const shown = !!p && p.x >= -margin && p.x <= this.width + margin && p.y >= -margin && p.y <= this.height + margin;
    node.classList.toggle('is-hidden', !shown);
    if (shown && p) node.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    return shown;
  }

  private updateOverlay(): void {
    for (const [id, node] of this.labelNodes) {
      const [az, alt] = LABEL_DIRECTIONS[id];
      this.place(node, anglesToVector('horizontal', az, alt), 0);
    }
    const model = this.model;
    if (!model) return;
    const toEnu = eqjToFirstPerson(model.eqjToHorizontal);
    for (const body of model.bodies) {
      const marker = this.bodyMarkers.get(body.id);
      if (marker) this.place(marker, applyMatrix(toEnu, body.direction), 0);
    }
    for (const point of model.construction.points) {
      const marker = this.pointMarkers.get(point.id);
      if (marker) this.place(marker, applyMatrix(toEnu, sceneToEqj(point.position)), 0);
    }
  }

  // ---- size / interaction / loop -----------------------------------------------------

  private applySize(): void {
    const rect = this.options.container.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(cappedPixelRatio(window.devicePixelRatio));
    this.renderer.setSize(width, height, false);
    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    for (const material of this.materials) material.resolution.set(width, height);
    // The caller recomputes the shared camera (aspect = width / height) and calls setCamera synchronously.
    this.options.onResize?.(width, height);
    this.requestRender();
  }

  private listen<K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, handler: (event: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions): void {
    target.addEventListener(type, handler, options);
    this.cleanups.push(() => target.removeEventListener(type, handler, options));
  }

  private attachInteraction(canvas: HTMLCanvasElement): void {
    let drag: { pointerId: number; x: number; y: number } | null = null;
    this.listen(canvas, 'pointerdown', (event) => {
      if (event.button !== 0 || drag) return;
      drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add('is-dragging');
      this.options.onDragStateChange?.(true);
    });
    this.listen(canvas, 'pointermove', (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      drag.x = event.clientX;
      drag.y = event.clientY;
      if (dx !== 0 || dy !== 0) this.options.onDrag?.(dx, dy, this.width, this.height);
    });
    const end = (event: PointerEvent): void => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      drag = null;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      canvas.classList.remove('is-dragging');
      this.options.onDragStateChange?.(false);
    };
    this.listen(canvas, 'pointerup', end);
    this.listen(canvas, 'pointercancel', end);
    this.listen(
      canvas,
      'wheel',
      (event) => {
        event.preventDefault();
        if (event.deltaY !== 0) this.options.onZoom?.(event.deltaY > 0 ? 1.1 : 1 / 1.1);
      },
      { passive: false },
    );
    this.listen(canvas, 'keydown', (event) => {
      const step = event.shiftKey ? KEY_TURN_DEG * 3 : KEY_TURN_DEG;
      switch (event.key) {
        case 'ArrowLeft':
          this.options.onTurn?.(-step, 0);
          break;
        case 'ArrowRight':
          this.options.onTurn?.(step, 0);
          break;
        case 'ArrowUp':
          this.options.onTurn?.(0, step);
          break;
        case 'ArrowDown':
          this.options.onTurn?.(0, -step);
          break;
        case '+':
        case '=':
          this.options.onZoom?.(1 / 1.2);
          break;
        case '-':
          this.options.onZoom?.(1.2);
          break;
        default:
          return;
      }
      event.preventDefault();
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
      if (!this.disposed) this.applySize();
    });
    observer.observe(container);
    this.cleanups.push(() => observer.disconnect());
  }

  private requestRender(): void {
    this.dirty = true;
  }

  private startLoop(): void {
    const tick = (): void => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);
      if (!this.dirty || !this.sky) return;
      this.dirty = false;
      this.updateOverlay();
      applySceneAppearance(this.scene, this.appearance);
    this.renderer.setClearColor(this.appearance.colors.viewport, 1);
    this.renderer.render(this.scene, this.camera3);
      this.frames += 1;
    };
    this.rafId = requestAnimationFrame(tick);
  }
}
