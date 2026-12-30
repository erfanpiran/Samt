import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, SphereGeometry, type Plane, type Scene } from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { eqjToScene } from '../core/coordinates/displayAxes';
import type { Matrix3 } from '../core/coordinates/frames';
import { sampleAlmucantarEnu } from '../core/coordinates/almucantar';
import { buildPolarTriangle, frameLatitudeCircle, type PzxElement, type PzxTriangleModel } from '../core/coordinates/olympiadOverlays';
import { NORTH_ECLIPTIC_POLE_EQJ, precessionEpochToEqjFrame, samplePrecessionConeEqj } from '../core/coordinates/precession';
import { sampleSatelliteOrbit3dEqj, type AnalyticalSatelliteParams } from '../core/geometry/satellites';
import { computeGreatCirclePath, sampleGreatCirclePath, type GeoLatLon } from '../core/geodesy/greatCirclePath';
import { DEFAULT_OBLIQUITY_J2000_DEG } from '../core/time/equationOfTime';
import type { Vec3 } from '../core/geometry/vector';
import { projectToScreen, type InspectablePolyline, type ViewBasis } from './picking';
import { frameToSceneMatrix } from './ReferenceLayer';
import type { TransitionController } from './transitionController';

/** Radial layering hierarchy (Stage P28 §3.2): highlights sit cleanly above constructions/satellites (1.008). */
const PZX_RADIUS = 1.0095;
const SUN_PATHS_RADIUS = 1.0062;
const TWILIGHT_RADIUS = 1.005;
const ALMUCANTAR_RADIUS = 1.0055;
const PRECESSION_RADIUS = 1.0075;
const GC_RADIUS = 1.0082;
const SAT_ORBIT_RADIUS = 1.008;
const AREA_FILL_RADIUS = 1.003;
const PZX_BASE_WIDTH = 2.6;
const PZX_BACK_BASE_WIDTH = Math.max(1.2, PZX_BASE_WIDTH * 0.72);
const PZX_PULSE_DELTA = 1.8;
const PZX_PULSE_MS = 220;
const DEG_TO_RAD = Math.PI / 180;

export const OLYMPIAD_PALETTE = {
  pz: 0x1558a8,
  px: 0x7e22ce,
  zx: 0x2e7d32,
  highlight: 0xd97706,
  juneSolstice: 0xb45309,
  equinox: 0x2e7d32,
  decSolstice: 0x2f6fd1,
  twilightCivil: 0x2f6fd1,
  twilightNautical: 0x7e22ce,
  twilightAstro: 0x475569,
  almucantar: 0x2f6fd1,
  precession: 0x7e22ce,
  rateVector: 0xd97706,
  greatCircle: 0x2e7d32,
  parallel: 0xb45309,
  areaFill: 0x2f6fd1,
} as const;

type PzxArcKey = 'pz' | 'px' | 'zx';

const PZX_REVEAL_TIMING: Readonly<Record<PzxArcKey, { delayMs: number; durationMs: number }>> = {
  pz: { delayMs: 0, durationMs: 260 },
  px: { delayMs: 140, durationMs: 280 },
  zx: { delayMs: 280, durationMs: 300 },
};

const PZX_LESSON_REVEAL_TIMING: Readonly<Record<PzxArcKey, { delayMs: number; durationMs: number }>> = {
  pz: { delayMs: 0, durationMs: 850 },
  px: { delayMs: 150, durationMs: 900 },
  zx: { delayMs: 200, durationMs: 950 },
};

export interface Satellite3dModel {
  readonly id: string;
  readonly name: string;
  readonly colorHex: number;
  readonly ringEqj: readonly [number, number, number][];
  readonly bodyEqj: readonly [number, number, number];
  readonly ascendingNodeEqj: readonly [number, number, number];
  readonly descendingNodeEqj: readonly [number, number, number];
  readonly perigeeEqj: readonly [number, number, number];
  readonly apogeeEqj: readonly [number, number, number];
  readonly showMarkers: boolean;
  readonly showSightline: boolean;
  readonly aboveHorizon: boolean;
  readonly sightlineTargetEqj?: readonly [number, number, number];
}

export interface OlympiadRenderModel {
  readonly eqjToHorizontal: Matrix3;
  readonly eqjToEqd: Matrix3;
  readonly pzx: PzxTriangleModel | null;
  readonly highlightedElement: PzxElement | null;
  readonly showTripleSunPaths: boolean;
  readonly showTwilightCircles: boolean;
  readonly showPolarTriangle?: boolean;
  readonly polarSourceVertices?: readonly [Vec3, Vec3, Vec3] | null;
  readonly showSphericalArea?: boolean;
  readonly hasConstructionTriangle?: boolean;
  readonly showRateVectors?: boolean;
  readonly bodyEnu?: Vec3;
  readonly observerLatDeg?: number;
  readonly showAlmucantar?: boolean;
  readonly almucantarAltDeg?: number;
  readonly showPrecessionCone?: boolean;
  readonly precessionEpochYear?: number;
  readonly zenithEqj?: Vec3;
  readonly satellite3d?: AnalyticalSatelliteParams | null;
  readonly satellites3d?: readonly Satellite3dModel[];
  readonly showGreatCirclePath?: boolean;
  readonly gcFrom?: GeoLatLon;
  readonly gcTo?: GeoLatLon;
}

interface Options {
  readonly scene: Scene;
  readonly overlayParent: HTMLElement;
  readonly frontPlane: Plane;
  readonly backPlane: Plane;
  readonly transitions?: TransitionController;
  readonly getReducedMotion?: () => boolean;
}

interface VertexPill {
  readonly id: 'P' | 'Z' | 'X';
  readonly el: HTMLDivElement;
  positionEqj: Vec3 | null;
}

interface MarkerPill {
  readonly el: HTMLDivElement;
  scenePos: Vec3 | null;
}

interface PzxArcEntry {
  pointCount: number;
  baseColor: number;
  front: Line2;
  back: Line2;
  frontMat: LineMaterial;
  backMat: LineMaterial;
  lit: boolean;
}

const HIGHLIGHT_ARC_MAP: Readonly<Record<PzxElement, readonly PzxArcKey[]>> = {
  pz: ['pz'],
  px: ['px'],
  zx: ['zx'],
  H: ['pz', 'px'],
  A: ['pz', 'zx'],
  q: ['px', 'zx'],
  P: ['pz', 'px'],
  Z: ['pz', 'zx'],
  X: ['px', 'zx'],
};

function setMaterialColor(material: LineMaterial, hex: number): void {
  material.color.setHex(hex);
  material.userData['salColor'] = `#${hex.toString(16).padStart(6, '0')}`;
  delete material.userData['salTheme'];
}

function latLonToUnit(p: GeoLatLon): Vec3 {
  const lat = p.latDeg * DEG_TO_RAD;
  const lon = p.lonDeg * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  return [cosLat * Math.cos(lon), cosLat * Math.sin(lon), Math.sin(lat)];
}

/**
 * Stage P18/P23/P24 demand-rendered Olympiad & Course Companion visual overlays on the external sphere:
 *   1. P–Z–X astronomical triangle (progressive staggered `LineGeometry.instanceCount` reveal + linewidth pulse)
 *   2. Triple Sun paths (June solstice, Equinox, December solstice in EQD frame)
 *   3. Twilight depression circles (−6°, −12°, −18° in observer ENU frame)
 *   4. P24: Spherical area octant fallback fill, tangent velocity rate arrow, almucantar circle,
 *      long-epoch precession cone & pole marker, and great-circle shortest path vs. parallel.
 *
 * Uses base light hues adapted automatically by `applySceneAppearance()` via `sceneInk()` (ADR-0015).
 * Creates zero geometries/programs while all toggles are off.
 */
export class OlympiadLayer {
  private readonly pzxGroup = new Group();
  private readonly sunPathsGroup = new Group();
  private readonly twilightGroup = new Group();
  private readonly areaGroup = new Group();
  private readonly rateGroup = new Group();
  private readonly almucantarGroup = new Group();
  private readonly precessionGroup = new Group();
  private readonly greatCircleGroup = new Group();
  private readonly polarGroup = new Group();
  private readonly satellite3dGroup = new Group();
  private readonly staticMaterials: LineMaterial[] = [];
  private readonly pzxArcs = new Map<PzxArcKey, PzxArcEntry>();
  private readonly pzxRevealProgress: Record<PzxArcKey, number> = { pz: 1, px: 1, zx: 1 };
  private readonly pills: VertexPill[];
  private readonly polePill: MarkerPill;
  private readonly nepPill: MarkerPill;
  private readonly gammaPill: MarkerPill;
  private readonly satBodyPill: MarkerPill;
  private readonly satAscPill: MarkerPill;
  private readonly satDescPill: MarkerPill;
  private readonly vertexPill: MarkerPill;
  private readonly polarPills: MarkerPill[];
  private dynamicSatPills: MarkerPill[] = [];
  private polarPickables: InspectablePolyline[] = [];
  private model: OlympiadRenderModel | null = null;
  private hadPzx = false;
  private showBackSide = true;
  private width = 1;
  private height = 1;
  private counts = {
    pzxArcs: 0,
    triplePaths: 0,
    twilightCircles: 0,
    almucantar: 0,
    precessionCone: 0,
    rateVector: 0,
    greatCircle: 0,
    areaFill: 0,
  };

  constructor(private readonly options: Options) {
    this.pzxGroup.name = 'olympiad-pzx';
    this.sunPathsGroup.name = 'olympiad-sun-paths';
    this.sunPathsGroup.matrixAutoUpdate = false;
    this.twilightGroup.name = 'olympiad-twilight';
    this.twilightGroup.matrixAutoUpdate = false;
    this.areaGroup.name = 'olympiad-area';
    this.rateGroup.name = 'olympiad-rate-vector';
    this.rateGroup.matrixAutoUpdate = false;
    this.almucantarGroup.name = 'olympiad-almucantar';
    this.almucantarGroup.matrixAutoUpdate = false;
    this.precessionGroup.name = 'olympiad-precession';
    this.greatCircleGroup.name = 'olympiad-great-circle';
    this.polarGroup.name = 'olympiad-polar-triangle';
    this.satellite3dGroup.name = 'olympiad-satellite-3d';

    for (const g of [
      this.pzxGroup,
      this.sunPathsGroup,
      this.twilightGroup,
      this.areaGroup,
      this.rateGroup,
      this.almucantarGroup,
      this.precessionGroup,
      this.greatCircleGroup,
      this.polarGroup,
      this.satellite3dGroup,
    ]) {
      options.scene.add(g);
    }

    this.pills = (['P', 'Z', 'X'] as const).map((id) => {
      const el = document.createElement('div');
      el.className = 'pzx-vertex is-hidden';
      el.textContent = id;
      el.dataset.testid = `pzx-vertex-${id}`;
      el.setAttribute('aria-hidden', 'true');
      el.dir = 'ltr';
      options.overlayParent.appendChild(el);
      return { id, el, positionEqj: null };
    });

    this.polePill = this.makeMarkerPill('precession-pole-marker', 'course-pill course-pill--pole is-hidden');
    this.nepPill = this.makeMarkerPill('precession-nep-marker', 'course-pill course-pill--nep is-hidden');
    this.nepPill.el.textContent = 'NEP';
    this.gammaPill = this.makeMarkerPill('precession-gamma-marker', 'course-pill course-pill--nep is-hidden');
    this.gammaPill.el.textContent = 'γ';
    this.satBodyPill = this.makeMarkerPill('sat3d-legacy-body', 'course-pill course-pill--pole is-hidden');
    this.satBodyPill.el.textContent = 'Sat';
    this.satAscPill = this.makeMarkerPill('sat3d-legacy-asc', 'course-pill is-hidden');
    this.satAscPill.el.textContent = 'Ω';
    this.satDescPill = this.makeMarkerPill('sat3d-legacy-desc', 'course-pill is-hidden');
    this.satDescPill.el.textContent = '☋';
    this.vertexPill = this.makeMarkerPill('gc-vertex-marker', 'course-pill course-pill--vertex is-hidden');
    this.polarPills = (['A', 'B', 'C', 'A′', 'B′', 'C′'] as const).map((label) => {
      const p = this.makeMarkerPill(`polar-vertex-${label}`, label.includes('′') ? 'course-pill course-pill--pole is-hidden' : 'course-pill is-hidden');
      p.el.textContent = label;
      return p;
    });
  }

  private makeMarkerPill(testId: string, className: string): MarkerPill {
    const el = document.createElement('div');
    el.className = className;
    el.dataset.testid = testId;
    el.setAttribute('aria-hidden', 'true');
    el.dir = 'ltr';
    this.options.overlayParent.appendChild(el);
    return { el, scenePos: null };
  }

  setModel(
    model: OlympiadRenderModel | null,
    showBackSide: boolean,
    forcePzxReveal = false,
    revealMode: 'interactive' | 'lesson' = 'interactive',
  ): void {
    this.model = model;
    this.showBackSide = showBackSide;
    this.clearGroup(this.sunPathsGroup);
    this.clearGroup(this.twilightGroup);
    this.clearGroup(this.areaGroup);
    this.clearGroup(this.rateGroup);
    this.clearGroup(this.almucantarGroup);
    this.clearGroup(this.precessionGroup);
    this.clearGroup(this.greatCircleGroup);
    this.clearGroup(this.polarGroup);
    this.polarPickables = [];
    this.clearGroup(this.satellite3dGroup);
    this.staticMaterials.length = 0;
    for (const m of [this.polePill, this.nepPill, this.gammaPill, this.satBodyPill, this.satAscPill, this.satDescPill, this.vertexPill, ...this.polarPills]) {
      m.scenePos = null;
      m.el.classList.add('is-hidden');
    }
    for (const dp of this.dynamicSatPills) dp.el.remove();
    this.dynamicSatPills = [];
    this.counts = {
      pzxArcs: 0,
      triplePaths: 0,
      twilightCircles: 0,
      almucantar: 0,
      precessionCone: 0,
      rateVector: 0,
      greatCircle: 0,
      areaFill: 0,
    };

    if (!model) {
      this.clearPzx();
      this.hidePills();
      return;
    }

    if (model.showTripleSunPaths) {
      this.sunPathsGroup.matrix.copy(frameToSceneMatrix(model.eqjToEqd));
      this.sunPathsGroup.matrixWorldNeedsUpdate = true;
      const paths: readonly [number, number, boolean][] = [
        [DEFAULT_OBLIQUITY_J2000_DEG, OLYMPIAD_PALETTE.juneSolstice, false],
        [0, OLYMPIAD_PALETTE.equinox, false],
        [-DEFAULT_OBLIQUITY_J2000_DEG, OLYMPIAD_PALETTE.decSolstice, true],
      ];
      for (const [decDeg, color, dashed] of paths) {
        this.addCurve(this.sunPathsGroup, frameLatitudeCircle(decDeg, 128), SUN_PATHS_RADIUS, color, 2.0, dashed);
      }
      this.counts.triplePaths = 3;
    }

    if (model.showTwilightCircles) {
      this.twilightGroup.matrix.copy(frameToSceneMatrix(model.eqjToHorizontal));
      this.twilightGroup.matrixWorldNeedsUpdate = true;
      const bands: readonly [number, number][] = [
        [-6, OLYMPIAD_PALETTE.twilightCivil],
        [-12, OLYMPIAD_PALETTE.twilightNautical],
        [-18, OLYMPIAD_PALETTE.twilightAstro],
      ];
      for (const [altDeg, color] of bands) {
        this.addCurve(this.twilightGroup, frameLatitudeCircle(altDeg, 128), TWILIGHT_RADIUS, color, 1.5, true);
      }
      this.counts.twilightCircles = 3;
    }

    if (model.showPolarTriangle) {
      // Uses the Triangle Solver's vertices when supplied; otherwise falls back to a non-degenerate acute triangle.
      const norm = (v: Vec3): Vec3 => {
        const l = Math.hypot(v[0], v[1], v[2]) || 1;
        return [v[0] / l, v[1] / l, v[2] / l];
      };
      const [a, b, c] = model.polarSourceVertices
        ? [norm(model.polarSourceVertices[0]), norm(model.polarSourceVertices[1]), norm(model.polarSourceVertices[2])]
        : [norm([0.85, 0.25, 0.45]), norm([0.2, 0.92, 0.34]), norm([0.28, 0.22, 0.93])];
      const pt = buildPolarTriangle(a, b, c);
      if (pt) {
        for (const seg of [pt.srcArcBC, pt.srcArcCA, pt.srcArcAB]) {
          const pts = seg.map(eqjToScene);
          this.addCurve(this.polarGroup, pts, PZX_RADIUS, OLYMPIAD_PALETTE.juneSolstice, 2.5, false);
          this.polarPickables.push({ id: 'polar-triangle', kind: 'polar-triangle', points: pts });
        }
        for (const seg of [pt.arcBC, pt.arcCA, pt.arcAB]) {
          const pts = seg.map(eqjToScene);
          this.addCurve(this.polarGroup, pts, PZX_RADIUS + 0.001, OLYMPIAD_PALETTE.precession, 2.3, true);
          this.polarPickables.push({ id: 'polar-triangle', kind: 'polar-triangle', points: pts });
        }
        const verts = [a, b, c, pt.aPrime, pt.bPrime, pt.cPrime] as const;
        verts.forEach((v, i) => {
          const pill = this.polarPills[i];
          if (pill) {
            pill.scenePos = eqjToScene(v);
            pill.el.classList.remove('is-hidden');
          }
        });
      }
    }

    if (model.showSphericalArea && !model.hasConstructionTriangle) {
      this.addOctantFill();
      this.counts.areaFill = 1;
    }

    if (model.showAlmucantar && model.almucantarAltDeg !== undefined) {
      this.almucantarGroup.matrix.copy(frameToSceneMatrix(model.eqjToHorizontal));
      this.almucantarGroup.matrixWorldNeedsUpdate = true;
      const pts = sampleAlmucantarEnu(model.almucantarAltDeg, 128);
      this.addCurve(this.almucantarGroup, pts, ALMUCANTAR_RADIUS, OLYMPIAD_PALETTE.almucantar, 2.2, true);
      this.counts.almucantar = 1;
    }

    if (model.showRateVectors && model.bodyEnu && model.observerLatDeg !== undefined) {
      this.rateGroup.matrix.copy(frameToSceneMatrix(model.eqjToHorizontal));
      this.rateGroup.matrixWorldNeedsUpdate = true;
      this.buildRateArrowEnu(model.bodyEnu, model.observerLatDeg);
      this.counts.rateVector = 1;
    }

    if (model.showPrecessionCone) {
      const conePts = samplePrecessionConeEqj(128).map(eqjToScene);
      this.addCurve(this.precessionGroup, conePts, PRECESSION_RADIUS, OLYMPIAD_PALETTE.precession, 2.2, false);
      const epoch = model.precessionEpochYear ?? 2000;
      const frame = precessionEpochToEqjFrame(epoch, model.zenithEqj);
      // Coupled precessed Celestial Equator, Vernal Equinox (γ), and PZ meridian arc
      this.addCurve(this.precessionGroup, frame.equatorCircleEqj.map(eqjToScene), PRECESSION_RADIUS + 0.0005, OLYMPIAD_PALETTE.highlight, 1.9, true);
      if (frame.meridianArcEqj.length > 1) {
        this.addCurve(this.precessionGroup, frame.meridianArcEqj.map(eqjToScene), PRECESSION_RADIUS + 0.001, OLYMPIAD_PALETTE.pz, 2.0, false);
      }
      this.addDot(this.precessionGroup, eqjToScene(frame.eqjVec), PRECESSION_RADIUS + 0.003, OLYMPIAD_PALETTE.precession, 0.022);
      this.polePill.scenePos = eqjToScene(frame.eqjVec);
      this.polePill.el.textContent = `P (${Math.round(frame.epochYear)}) · ${frame.nearestPoleStar}`;
      this.polePill.el.classList.remove('is-hidden');
      this.nepPill.scenePos = eqjToScene(NORTH_ECLIPTIC_POLE_EQJ);
      this.nepPill.el.classList.remove('is-hidden');
      this.gammaPill.scenePos = eqjToScene(frame.vernalEquinoxEqj);
      this.gammaPill.el.classList.remove('is-hidden');
      this.counts.precessionCone = 1;
    }

    if (model.satellites3d && model.satellites3d.length > 0) {
      model.satellites3d.forEach((sat, idx) => {
        const orbitR = SAT_ORBIT_RADIUS + idx * 0.00025;
        this.addCurve(this.satellite3dGroup, sat.ringEqj.map(eqjToScene), orbitR, sat.colorHex, 2.3, false);
        const bodyS = eqjToScene(sat.bodyEqj);
        this.addDot(this.satellite3dGroup, bodyS, orbitR + 0.0022, sat.colorHex, 0.028);
        const bodyPill = this.makeMarkerPill(idx === 0 ? 'sat3d-body-marker' : `sat3d-body-${sat.id}`, 'course-pill course-pill--pole');
        bodyPill.el.textContent = sat.name;
        bodyPill.el.dataset.satId = sat.id;
        bodyPill.scenePos = bodyS;
        this.dynamicSatPills.push(bodyPill);

        if (sat.showMarkers) {
          const markers: readonly [string, Vec3, number, string, string][] = [
            ['Ω', sat.ascendingNodeEqj, OLYMPIAD_PALETTE.equinox, idx === 0 ? 'sat3d-node-asc' : `sat3d-asc-${sat.id}`, 'course-pill'],
            ['☋', sat.descendingNodeEqj, OLYMPIAD_PALETTE.juneSolstice, idx === 0 ? 'sat3d-node-desc' : `sat3d-desc-${sat.id}`, 'course-pill'],
            ['P', sat.perigeeEqj, 0x0284c7, idx === 0 ? 'sat3d-perigee' : `sat3d-p-${sat.id}`, 'course-pill'],
            ['A', sat.apogeeEqj, 0x64748b, idx === 0 ? 'sat3d-apogee' : `sat3d-a-${sat.id}`, 'course-pill'],
          ];
          for (const [label, eqjPt, color, testId, cls] of markers) {
            const sp = eqjToScene(eqjPt);
            this.addDot(this.satellite3dGroup, sp, orbitR + 0.001, color, 0.017);
            const mp = this.makeMarkerPill(testId, cls);
            mp.el.textContent = label;
            mp.el.dataset.satId = sat.id;
            mp.scenePos = sp;
            this.dynamicSatPills.push(mp);
          }
        }

        if (sat.showSightline && model.zenithEqj) {
          const target = sat.sightlineTargetEqj ?? sat.bodyEqj;
          const arcPts = this.sampleGreatCircleArcScene(model.zenithEqj, target, 48);
          this.addCurve(
            this.satellite3dGroup,
            arcPts,
            orbitR + 0.0015,
            sat.aboveHorizon ? sat.colorHex : 0x64748b,
            sat.aboveHorizon ? 2.4 : 1.7,
            !sat.aboveHorizon,
          );
        }
      });
    } else if (model.satellite3d) {
      const orb = sampleSatelliteOrbit3dEqj(model.satellite3d, 128);
      this.addCurve(this.satellite3dGroup, orb.ringEqj.map(eqjToScene), SAT_ORBIT_RADIUS, OLYMPIAD_PALETTE.precession, 2.2, false);
      const ascS = eqjToScene(orb.ascendingNodeEqj);
      const descS = eqjToScene(orb.descendingNodeEqj);
      const bodyS = eqjToScene(orb.bodyEqj);
      this.addDot(this.satellite3dGroup, ascS, SAT_ORBIT_RADIUS + 0.001, OLYMPIAD_PALETTE.equinox, 0.018);
      this.addDot(this.satellite3dGroup, descS, SAT_ORBIT_RADIUS + 0.001, OLYMPIAD_PALETTE.juneSolstice, 0.018);
      this.addDot(this.satellite3dGroup, bodyS, SAT_ORBIT_RADIUS + 0.002, OLYMPIAD_PALETTE.highlight, 0.026);
      this.satAscPill.scenePos = ascS;
      this.satAscPill.el.dataset.testid = 'sat3d-node-asc';
      this.satAscPill.el.classList.remove('is-hidden');
      this.satDescPill.scenePos = descS;
      this.satDescPill.el.dataset.testid = 'sat3d-node-desc';
      this.satDescPill.el.classList.remove('is-hidden');
      this.satBodyPill.scenePos = bodyS;
      this.satBodyPill.el.dataset.testid = 'sat3d-body-marker';
      this.satBodyPill.el.classList.remove('is-hidden');
    }

    if (model.showGreatCirclePath && model.gcFrom && model.gcTo) {
      const path = computeGreatCirclePath(model.gcFrom, model.gcTo);
      const segments = sampleGreatCirclePath(model.gcFrom, model.gcTo, 96);
      for (const seg of segments) {
        if (seg.length < 2) continue;
        this.addCurve(this.greatCircleGroup, seg.map((p) => eqjToScene(latLonToUnit(p))), GC_RADIUS, OLYMPIAD_PALETTE.greatCircle, 3.0, false);
      }
      if (path.parallelKm !== null) {
        const meanLat = (model.gcFrom.latDeg + model.gcTo.latDeg) / 2;
        const delta = ((((model.gcTo.lonDeg - model.gcFrom.lonDeg) + 540) % 360) + 360) % 360 - 180;
        const parallelPts: Vec3[] = [];
        for (let i = 0; i <= 64; i += 1) {
          parallelPts.push(eqjToScene(latLonToUnit({ latDeg: meanLat, lonDeg: model.gcFrom.lonDeg + (delta * i) / 64 })));
        }
        this.addCurve(this.greatCircleGroup, parallelPts, GC_RADIUS - 0.001, OLYMPIAD_PALETTE.parallel, 1.9, true);
      }
      this.vertexPill.scenePos = eqjToScene(latLonToUnit(path.vertex));
      const ns = path.vertexLatDeg >= 0 ? 'N' : 'S';
      this.vertexPill.el.textContent = `Vertex ${Math.abs(path.vertexLatDeg).toFixed(1)}°${ns}`;
      this.vertexPill.el.classList.remove('is-hidden');
      this.counts.greatCircle = 1;
    }

    if (!model.pzx) {
      this.clearPzx();
      this.hidePills();
      return;
    }

    const { pzx, highlightedElement } = model;
    const shouldReveal = forcePzxReveal || !this.hadPzx;
    this.hadPzx = true;

    const lit = highlightedElement ? HIGHLIGHT_ARC_MAP[highlightedElement] : [];
    const arcEntries: readonly [PzxArcKey, readonly Vec3[], number][] = [
      ['pz', pzx.pzArc, OLYMPIAD_PALETTE.pz],
      ['px', pzx.pxArc, OLYMPIAD_PALETTE.px],
      ['zx', pzx.zxArc, OLYMPIAD_PALETTE.zx],
    ];
    for (const [key, pts, baseColor] of arcEntries) {
      if (pts.length < 2) {
        this.removePzxArc(key);
        continue;
      }
      const active = lit.includes(key);
      const scenePts = pts.map(eqjToScene);
      this.upsertPzxArc(key, scenePts, baseColor, active);
      this.counts.pzxArcs += 1;
    }

    if (shouldReveal) {
      this.startPzxReveal(revealMode);
    }

    const positions: Record<'P' | 'Z' | 'X', Vec3> = { P: pzx.pEqj, Z: pzx.zEqj, X: pzx.xEqj };
    for (const pill of this.pills) {
      pill.positionEqj = positions[pill.id];
      pill.el.classList.remove('is-hidden');
      pill.el.classList.toggle('is-highlighted', highlightedElement === pill.id);
    }
  }

  /** Re-runs the staggered `P-Z-X` progressive reveal on demand (e.g. lesson step / Replay Animation). */
  triggerPzxReveal(revealMode: 'interactive' | 'lesson' = 'lesson'): void {
    if (!this.model?.pzx || this.pzxArcs.size === 0) return;
    this.startPzxReveal(revealMode);
  }

  setShowBackSide(show: boolean): void {
    this.showBackSide = show;
    for (const group of [
      this.pzxGroup,
      this.sunPathsGroup,
      this.twilightGroup,
      this.areaGroup,
      this.rateGroup,
      this.almucantarGroup,
      this.precessionGroup,
      this.greatCircleGroup,
      this.polarGroup,
      this.satellite3dGroup,
    ]) {
      for (const child of group.children) {
        if (child.userData.side === 'back') child.visible = show;
      }
    }
  }

  setResolution(width: number, height: number): void {
    this.width = width;
    this.height = height;
    for (const material of this.staticMaterials) material.resolution.set(width, height);
    for (const entry of this.pzxArcs.values()) {
      entry.frontMat.resolution.set(width, height);
      entry.backMat.resolution.set(width, height);
    }
  }

  pickablePolylines(): readonly InspectablePolyline[] {
    return this.polarPickables;
  }

  get debug(): typeof this.counts {
    return { ...this.counts };
  }

  updateOverlay(basis: ViewBasis): void {
    if (this.model?.pzx) {
      for (const pill of this.pills) {
        if (!pill.positionEqj) continue;
        const s = projectToScreen(basis, eqjToScene(pill.positionEqj));
        pill.el.classList.toggle('is-back', s.depth < 0);
        pill.el.style.visibility = s.depth < 0 && !this.showBackSide ? 'hidden' : 'visible';
        pill.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
      }
    }
    for (const marker of [this.polePill, this.nepPill, this.gammaPill, this.satBodyPill, this.satAscPill, this.satDescPill, this.vertexPill, ...this.polarPills, ...this.dynamicSatPills]) {
      if (!marker.scenePos) continue;
      const s = projectToScreen(basis, marker.scenePos);
      marker.el.classList.toggle('is-back', s.depth < 0);
      marker.el.style.visibility = s.depth < 0 && !this.showBackSide ? 'hidden' : 'visible';
      marker.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
    }
  }

  private sampleGreatCircleArcScene(aEqj: readonly [number, number, number], bEqj: readonly [number, number, number], segments: number): Vec3[] {
    const dot = Math.max(-1, Math.min(1, aEqj[0] * bEqj[0] + aEqj[1] * bEqj[1] + aEqj[2] * bEqj[2]));
    const omega = Math.acos(dot);
    if (omega < 1e-6) return [eqjToScene(aEqj), eqjToScene(bEqj)];
    const sinO = Math.sin(omega);
    const out: Vec3[] = [];
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const w0 = Math.sin((1 - t) * omega) / sinO;
      const w1 = Math.sin(t * omega) / sinO;
      const x = w0 * aEqj[0] + w1 * bEqj[0];
      const y = w0 * aEqj[1] + w1 * bEqj[1];
      const z = w0 * aEqj[2] + w1 * bEqj[2];
      const len = Math.hypot(x, y, z) || 1;
      out.push(eqjToScene([x / len, y / len, z / len]));
    }
    return out;
  }

  dispose(): void {
    this.clearPzx();
    for (const group of [
      this.sunPathsGroup,
      this.twilightGroup,
      this.areaGroup,
      this.rateGroup,
      this.almucantarGroup,
      this.precessionGroup,
      this.greatCircleGroup,
      this.polarGroup,
      this.satellite3dGroup,
    ]) {
      this.clearGroup(group);
      this.options.scene.remove(group);
    }
    this.staticMaterials.length = 0;
    this.options.scene.remove(this.pzxGroup);
    for (const pill of this.pills) pill.el.remove();
    this.polePill.el.remove();
    this.nepPill.el.remove();
    this.gammaPill.el.remove();
    this.satBodyPill.el.remove();
    this.satAscPill.el.remove();
    this.satDescPill.el.remove();
    this.vertexPill.el.remove();
    for (const pill of this.polarPills) pill.el.remove();
    for (const dp of this.dynamicSatPills) dp.el.remove();
    this.dynamicSatPills = [];
  }

  private addDot(group: Group, pos: Vec3, radius: number, color: number, size: number): void {
    const mesh = new Mesh(
      new SphereGeometry(size, 14, 10),
      new MeshBasicMaterial({ color, depthTest: false }),
    );
    mesh.position.set(pos[0] * radius, pos[1] * radius, pos[2] * radius);
    mesh.renderOrder = 13;
    group.add(mesh);
  }

  private addOctantFill(): void {
    const a: Vec3 = eqjToScene([1, 0, 0]);
    const b: Vec3 = eqjToScene([0, 1, 0]);
    const c: Vec3 = eqjToScene([0, 0, 1]);
    const n = 14;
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
        positions.push((x / len) * AREA_FILL_RADIUS, (y / len) * AREA_FILL_RADIUS, (z / len) * AREA_FILL_RADIUS);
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
      color: OLYMPIAD_PALETTE.areaFill,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      depthTest: false,
      side: DoubleSide,
    });
    material.clippingPlanes = [this.options.frontPlane];
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = 2;
    this.areaGroup.add(mesh);
  }

  private buildRateArrowEnu(bodyEnu: Vec3, phiDeg: number): void {
    const phi = phiDeg * DEG_TO_RAD;
    const ox = 0;
    const oy = -Math.cos(phi);
    const oz = -Math.sin(phi);
    // Tangent diurnal velocity v = Ω × s in ENU.
    const vx = oy * bodyEnu[2] - oz * bodyEnu[1];
    const vy = oz * bodyEnu[0] - ox * bodyEnu[2];
    const vz = ox * bodyEnu[1] - oy * bodyEnu[0];
    const vLen = Math.hypot(vx, vy, vz);
    if (vLen < 1e-6) return;
    const tx = vx / vLen;
    const ty = vy / vLen;
    const tz = vz / vLen;
    const arrowLen = 0.28;
    const tip: Vec3 = [bodyEnu[0] + tx * arrowLen, bodyEnu[1] + ty * arrowLen, bodyEnu[2] + tz * arrowLen];
    const tipNorm = Math.hypot(tip[0], tip[1], tip[2]) || 1;
    const tipUnit: Vec3 = [tip[0] / tipNorm, tip[1] / tipNorm, tip[2] / tipNorm];
    // Side vector perpendicular to body and velocity for arrowhead wings.
    const sx = bodyEnu[1] * tz - bodyEnu[2] * ty;
    const sy = bodyEnu[2] * tx - bodyEnu[0] * tz;
    const sz = bodyEnu[0] * ty - bodyEnu[1] * tx;
    const headLen = 0.075;
    const wing = 0.045;
    const left: Vec3 = [tipUnit[0] - tx * headLen + sx * wing, tipUnit[1] - ty * headLen + sy * wing, tipUnit[2] - tz * headLen + sz * wing];
    const right: Vec3 = [tipUnit[0] - tx * headLen - sx * wing, tipUnit[1] - ty * headLen - sy * wing, tipUnit[2] - tz * headLen - sz * wing];
    this.addCurve(this.rateGroup, [bodyEnu, tipUnit], PZX_RADIUS + 0.003, OLYMPIAD_PALETTE.rateVector, 3.0, false);
    this.addCurve(this.rateGroup, [left, tipUnit, right], PZX_RADIUS + 0.003, OLYMPIAD_PALETTE.rateVector, 2.6, false);
  }

  private hidePills(): void {
    for (const pill of this.pills) {
      pill.positionEqj = null;
      pill.el.classList.add('is-hidden');
      pill.el.classList.remove('is-highlighted');
    }
  }

  private cancelPzxTweens(): void {
    const transitions = this.options.transitions;
    if (!transitions) return;
    for (const key of ['pz', 'px', 'zx'] as const) {
      transitions.cancel(`pzx-reveal:${key}`);
      transitions.cancel(`symbol-pulse:${key}`);
    }
  }

  private removePzxArc(key: PzxArcKey): void {
    const entry = this.pzxArcs.get(key);
    if (!entry) return;
    this.options.transitions?.cancel(`pzx-reveal:${key}`);
    this.options.transitions?.cancel(`symbol-pulse:${key}`);
    for (const mesh of [entry.front, entry.back]) {
      mesh.geometry.dispose();
      this.pzxGroup.remove(mesh);
    }
    entry.frontMat.dispose();
    entry.backMat.dispose();
    this.pzxArcs.delete(key);
  }

  private clearPzx(): void {
    this.cancelPzxTweens();
    this.clearGroup(this.pzxGroup);
    this.pzxArcs.clear();
    this.pzxRevealProgress.pz = 1;
    this.pzxRevealProgress.px = 1;
    this.pzxRevealProgress.zx = 1;
    this.hadPzx = false;
  }

  private upsertPzxArc(key: PzxArcKey, points: readonly Vec3[], baseColor: number, active: boolean): void {
    const radius = PZX_RADIUS + (active ? 0.002 : 0);
    const positions = new Float32Array(points.length * 3);
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i]!;
      positions[i * 3] = p[0] * radius;
      positions[i * 3 + 1] = p[1] * radius;
      positions[i * 3 + 2] = p[2] * radius;
    }

    const existing = this.pzxArcs.get(key);
    if (existing && existing.pointCount === points.length) {
      (existing.front.geometry as LineGeometry).setPositions(positions);
      (existing.back.geometry as LineGeometry).setPositions(positions);
      const frontTotal = (existing.front.geometry as LineGeometry).instanceCount;
      const backTotal = (existing.back.geometry as LineGeometry).instanceCount;
      existing.front.geometry.userData['salTotalInstances'] = frontTotal;
      existing.back.geometry.userData['salTotalInstances'] = backTotal;
      existing.front.computeLineDistances();
      existing.back.computeLineDistances();
      this.applyArcProgress(existing, this.pzxRevealProgress[key]);
      existing.back.visible = this.showBackSide;
      existing.front.renderOrder = active ? 12 : 11;
      setMaterialColor(existing.frontMat, active ? OLYMPIAD_PALETTE.highlight : baseColor);
      setMaterialColor(existing.backMat, active ? OLYMPIAD_PALETTE.highlight : baseColor);
      if (existing.lit !== active) {
        existing.lit = active;
        this.startSymbolPulse(key, existing, active);
      }
      return;
    }

    if (existing) this.removePzxArc(key);

    const make = (side: 'front' | 'back'): { line: Line2; mat: LineMaterial } => {
      const geometry = new LineGeometry();
      geometry.setPositions(positions);
      geometry.userData['salTotalInstances'] = geometry.instanceCount;
      const isBack = side === 'back';
      const targetWidth = active
        ? isBack
          ? PZX_BACK_BASE_WIDTH + PZX_PULSE_DELTA * 0.72
          : PZX_BASE_WIDTH + PZX_PULSE_DELTA
        : isBack
          ? PZX_BACK_BASE_WIDTH
          : PZX_BASE_WIDTH;
      const mat = new LineMaterial({
        color: active ? OLYMPIAD_PALETTE.highlight : baseColor,
        linewidth: targetWidth,
        transparent: isBack,
        opacity: isBack ? 0.35 : 1,
        depthWrite: false,
        dashed: isBack,
        dashSize: isBack ? 0.028 : 0.04,
        gapSize: 0.022,
        clippingPlanes: [isBack ? this.options.backPlane : this.options.frontPlane],
      });
      mat.resolution.set(this.width, this.height);
      const line = new Line2(geometry, mat);
      line.computeLineDistances();
      line.renderOrder = isBack ? 4 : active ? 12 : 11;
      line.userData.side = side;
      line.visible = !isBack || this.showBackSide;
      this.pzxGroup.add(line);
      return { line, mat };
    };

    const frontPair = make('front');
    const backPair = make('back');
    const entry: PzxArcEntry = {
      pointCount: points.length,
      baseColor,
      front: frontPair.line,
      back: backPair.line,
      frontMat: frontPair.mat,
      backMat: backPair.mat,
      lit: active,
    };
    this.pzxArcs.set(key, entry);
    this.applyArcProgress(entry, this.pzxRevealProgress[key]);
  }

  private applyArcProgress(entry: PzxArcEntry, easedT: number): void {
    for (const line of [entry.front, entry.back]) {
      const geo = line.geometry as LineGeometry;
      const total = Number(geo.userData['salTotalInstances'] ?? geo.instanceCount);
      if (total > 0) {
        geo.instanceCount = easedT >= 1 ? total : Math.max(1, Math.round(total * easedT));
      }
    }
  }

  private startPzxReveal(revealMode: 'interactive' | 'lesson' = 'interactive'): void {
    const transitions = this.options.transitions;
    const reduced = this.options.getReducedMotion?.() ?? false;
    const timings = revealMode === 'lesson' ? PZX_LESSON_REVEAL_TIMING : PZX_REVEAL_TIMING;
    for (const key of ['pz', 'px', 'zx'] as const) {
      const entry = this.pzxArcs.get(key);
      if (!entry) continue;
      if (!transitions || reduced) {
        this.pzxRevealProgress[key] = 1;
        this.applyArcProgress(entry, 1);
        continue;
      }
      this.pzxRevealProgress[key] = 0;
      const { delayMs, durationMs } = timings[key];
      transitions.start(
        `pzx-reveal:${key}`,
        {
          delayMs,
          durationMs,
          onUpdate: (t) => {
            const current = this.pzxArcs.get(key);
            if (!current) return;
            this.pzxRevealProgress[key] = t;
            this.applyArcProgress(current, t);
          },
          onComplete: () => {
            const current = this.pzxArcs.get(key);
            if (!current) return;
            this.pzxRevealProgress[key] = 1;
            this.applyArcProgress(current, 1);
          },
        },
        false,
      );
    }
  }

  private startSymbolPulse(key: PzxArcKey, entry: PzxArcEntry, active: boolean): void {
    const startFront = entry.frontMat.linewidth;
    const startBack = entry.backMat.linewidth;
    const targetFront = active ? PZX_BASE_WIDTH + PZX_PULSE_DELTA : PZX_BASE_WIDTH;
    const targetBack = active ? PZX_BACK_BASE_WIDTH + PZX_PULSE_DELTA * 0.72 : PZX_BACK_BASE_WIDTH;
    const transitions = this.options.transitions;
    const reduced = this.options.getReducedMotion?.() ?? false;
    if (!transitions || reduced) {
      entry.frontMat.linewidth = targetFront;
      entry.backMat.linewidth = targetBack;
      return;
    }
    transitions.start(
      `symbol-pulse:${key}`,
      {
        durationMs: PZX_PULSE_MS,
        onUpdate: (t) => {
          const current = this.pzxArcs.get(key);
          if (!current) return;
          current.frontMat.linewidth = startFront + (targetFront - startFront) * t;
          current.backMat.linewidth = startBack + (targetBack - startBack) * t;
        },
        onComplete: () => {
          const current = this.pzxArcs.get(key);
          if (!current) return;
          current.frontMat.linewidth = targetFront;
          current.backMat.linewidth = targetBack;
        },
      },
      false,
    );
  }

  private addCurve(group: Group, points: readonly Vec3[], radius: number, color: number, width: number, dashed: boolean): void {
    const positions = new Float32Array(points.length * 3);
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i]!;
      positions[i * 3] = p[0] * radius;
      positions[i * 3 + 1] = p[1] * radius;
      positions[i * 3 + 2] = p[2] * radius;
    }
    const build = (side: 'front' | 'back') => {
      const geometry = new LineGeometry();
      geometry.setPositions(positions);
      geometry.userData['salTotalInstances'] = geometry.instanceCount;
      const isBack = side === 'back';
      const material = new LineMaterial({
        color,
        linewidth: isBack ? Math.max(1.2, width * 0.72) : width,
        transparent: isBack,
        opacity: isBack ? 0.35 : 1,
        depthWrite: false,
        dashed: isBack || dashed,
        dashSize: isBack ? 0.028 : 0.04,
        gapSize: isBack ? 0.022 : 0.022,
        clippingPlanes: [isBack ? this.options.backPlane : this.options.frontPlane],
      });
      material.resolution.set(this.width, this.height);
      this.staticMaterials.push(material);
      const line = new Line2(geometry, material);
      line.computeLineDistances();
      line.renderOrder = isBack ? 4 : 11;
      line.userData.side = side;
      line.visible = !isBack || this.showBackSide;
      group.add(line);
    };
    build('front');
    build('back');
  }

  private clearGroup(group: Group): void {
    for (const child of [...group.children]) {
      const mesh = child as Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
      group.remove(child);
    }
  }
}
