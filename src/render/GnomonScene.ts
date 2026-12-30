/**
 * Lightweight, physically grounded Mini 3D Wooden Astronomical Gnomon Instrument (SAMT v1.1 Stage 4).
 * Zero external assets: procedural walnut/mahogany wood grain and engraved brushed brass dial textures.
 * Coordinate convention (Three.js right-handed Y-up):
 *   +X = East,  +Y = Up (Zenith),  −Z = North,  +Z = South  (E × N = +X × −Z = +Y = Up).
 */

import {
  AmbientLight,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  altAzToSceneVec,
  computeSolarRayGeometry,
  evaluateGnomon,
  type GnomonEvaluation,
  type GnomonStyleMode,
} from '../core/astronomy/gnomon';
export type GnomonThemeMode = 'light' | 'dark' | 'red';
export type GnomonBaseStyle = 'walnut' | 'marble' | 'slate' | 'astrolabe';
export type GnomonObjectStyle = 'rod' | 'fin' | 'obelisk' | 'ring';

export interface GnomonSceneConfig {
  readonly latitudeDeg: number;
  readonly declinationDeg: number;
  readonly sunAltitudeDeg: number;
  readonly sunAzimuthDeg: number;
  readonly heightM: number;
  readonly dialRadiusM: number;
  readonly styleMode: GnomonStyleMode;
  readonly baseStyle?: GnomonBaseStyle;
  readonly objectStyle?: GnomonObjectStyle;
  readonly customTiltDeg: number;
  readonly customTiltAzDeg: number;
  readonly showBase?: boolean;
  readonly showRod?: boolean;
  readonly showCompass?: boolean;
  readonly showShadow?: boolean;
  readonly showConic: boolean;
  readonly showSolarRay: boolean;
  readonly showHourLines: boolean;
  readonly showMeridianNoon: boolean;
  readonly theme: GnomonThemeMode;
}

const DIAL_WORLD_RADIUS = 2.6;
const SCALE_REF_MAX_M = 5.0; // dialRadiusM maps onto DIAL_WORLD_RADIUS cleanly

const enuToThree = (e: number, n: number, u: number): Vector3 => new Vector3(e, u, -n);

function woodPalette(theme: GnomonThemeMode) {
  if (theme === 'red') {
    return {
      bg: 0x0c0202,
      woodBase: '#2a0705',
      woodGrain: '#1a0302',
      woodHighlight: '#3d0c08',
      brassBase: '#6b150e',
      brassStroke: '#b3321e',
      brassText: '#e65a3e',
      brassRod: 0x992616,
      shadow: 0x090101,
      conic: 0xd9482e,
      ray: 0xc23c24,
      meridian: 0x912918,
      sunColor: 0xd9452a,
      ambient: 0x601410,
      rim: 0x420b08,
    };
  }
  if (theme === 'dark') {
    return {
      bg: 0x101319,
      woodBase: '#452b1c',
      woodGrain: '#2b180e',
      woodHighlight: '#5c3a25',
      brassBase: '#302b22',
      brassStroke: '#c9a45f',
      brassText: '#ebd39e',
      brassRod: 0xd4af63,
      shadow: 0x080a0f,
      conic: 0xf0b559,
      ray: 0xffd27a,
      meridian: 0x7aa2f7,
      sunColor: 0xffdfa0,
      ambient: 0x6e7b91,
      rim: 0x3b4860,
    };
  }
  return {
    bg: 0xeee9df,
    woodBase: '#7c5334',
    woodGrain: '#563720',
    woodHighlight: '#9b6c46',
    brassBase: '#d8c59e',
    brassStroke: '#6d5020',
    brassText: '#3a2910',
    brassRod: 0xb88b3b,
    shadow: 0x1e1914,
    conic: 0xc46b14,
    ray: 0xd98a1a,
    meridian: 0x1e5c9e,
    sunColor: 0xfff0cc,
    ambient: 0xf3ecdf,
    rim: 0xcfd6e0,
  };
}

/** Procedural base surface texture supporting walnut, marble, observatory slate, and brass astrolabe. */
function createWoodTexture(theme: GnomonThemeMode, baseStyle: GnomonBaseStyle = 'walnut'): CanvasTexture {
  const pal = woodPalette(theme);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  if (theme === 'red') {
    ctx.fillStyle = baseStyle === 'marble' ? '#3a0c09' : baseStyle === 'slate' ? '#1c0403' : baseStyle === 'astrolabe' ? '#54120c' : pal.woodBase;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 90; i += 1) {
      ctx.strokeStyle = i % 2 === 0 ? '#781c14' : '#180302';
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      ctx.moveTo(0, (i / 90) * 512);
      ctx.lineTo(512, ((i + 4) / 90) * 512);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (baseStyle === 'marble') {
    ctx.fillStyle = theme === 'dark' ? '#3d4149' : '#e8e5de';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 42; i += 1) {
      ctx.strokeStyle = theme === 'dark' ? '#59606d' : '#b8b4aa';
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath();
      const y0 = (i * 19) % 512;
      ctx.moveTo(0, y0);
      ctx.bezierCurveTo(160, y0 + Math.sin(i) * 45, 340, y0 - Math.cos(i) * 38, 512, (y0 + 70) % 512);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (baseStyle === 'slate') {
    ctx.fillStyle = theme === 'dark' ? '#1c2029' : '#3a414d';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 120; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect((i * 37) % 512, (i * 53) % 512, 80, 3);
    }
  } else if (baseStyle === 'astrolabe') {
    ctx.fillStyle = theme === 'dark' ? '#5d4726' : '#c9a65d';
    ctx.fillRect(0, 0, 512, 512);
    for (let r = 10; r < 360; r += 5) {
      ctx.strokeStyle = r % 10 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = pal.woodBase;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 140; i += 1) {
      const y = (i / 140) * 512;
      const wave = Math.sin(i * 0.27) * 5 + Math.cos(i * 0.09) * 8;
      ctx.strokeStyle = i % 3 === 0 ? pal.woodHighlight : pal.woodGrain;
      ctx.globalAlpha = i % 3 === 0 ? 0.16 : 0.24;
      ctx.lineWidth = 1 + (i % 4) * 0.6;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(170, y + wave, 340, y - wave, 512, y + Math.sin(i) * 3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural engraved brushed brass dial plate with compass rose, rings, 15° ticks & optional polar hour lines. */
function createDialTexture(
  theme: GnomonThemeMode,
  dialRadiusM: number,
  showHourLines: boolean,
  showCompass: boolean,
  evalResult: GnomonEvaluation,
  latitudeDeg: number,
): CanvasTexture {
  const pal = woodPalette(theme);
  const size = 512;
  const c = size / 2;
  const maxR = c - 14;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = pal.brassBase;
  ctx.fillRect(0, 0, size, size);

  // Concentric brushed metal shimmer
  for (let r = 8; r < c; r += 3) {
    ctx.strokeStyle = r % 6 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (showCompass) {
    // Outer brass rim border
    ctx.strokeStyle = pal.brassStroke;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(c, c, maxR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(c, c, maxR - 14, 0, Math.PI * 2);
    ctx.stroke();

    // Concentric distance rings (in meters)
    ctx.setLineDash([4, 4]);
    const rings = [0.25, 0.5, 0.75];
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillStyle = pal.brassText;
    for (const frac of rings) {
      const r = maxR * frac;
      ctx.strokeStyle = pal.brassStroke;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.8;
      ctx.fillText(`${(dialRadiusM * frac).toFixed(1)}m`, c + r * 0.72 + 2, c - r * 0.72 + 12);
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // 15° azimuth tick marks (0° = North = top of texture since −Z maps to top!)
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const major = deg % 90 === 0;
      const inner = major ? maxR - 20 : deg % 45 === 0 ? maxR - 14 : maxR - 9;
      ctx.strokeStyle = pal.brassStroke;
      ctx.lineWidth = major ? 2.4 : 1.1;
      ctx.beginPath();
      ctx.moveTo(c + Math.sin(rad) * inner, c - Math.cos(rad) * inner);
      ctx.lineTo(c + Math.sin(rad) * maxR, c - Math.cos(rad) * maxR);
      ctx.stroke();
    }

    // Cardinal axes
    ctx.strokeStyle = pal.brassStroke;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(c, 34);
    ctx.lineTo(c, size - 34);
    ctx.moveTo(34, c);
    ctx.lineTo(size - 34, c);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Engraved polar/horizontal sundial hour lines
  if (showHourLines) {
    ctx.save();
    ctx.strokeStyle = pal.brassText;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const hl of evalResult.polarHourLines) {
      const bearingDeg = latitudeDeg >= 0 ? hl.lineAngleDeg : 180 + hl.lineAngleDeg;
      const rad = (bearingDeg * Math.PI) / 180;
      ctx.globalAlpha = hl.hourOffset === 0 ? 0.9 : 0.58;
      ctx.lineWidth = hl.hourOffset === 0 ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(c + Math.sin(rad) * (maxR - 22), c - Math.cos(rad) * (maxR - 22));
      ctx.stroke();
      const lx = c + Math.sin(rad) * (maxR - 32);
      const ly = c - Math.cos(rad) * (maxR - 32);
      ctx.fillText(hl.hourOffset === 0 ? '12' : `${12 + hl.hourOffset}`, lx, ly);
    }
    ctx.restore();
  }

  if (showCompass) {
    // Compass rose labels (N / E / S / W)
    ctx.font = '700 22px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.brassText;
    ctx.fillText('N', c, 34);
    ctx.fillText('S', c, size - 34);
    ctx.fillText('E', size - 34, c);
    ctx.fillText('W', 34, c);
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class GnomonScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera: PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly resizeObserver: ResizeObserver;
  private readonly sunLight: DirectionalLight;
  private readonly ambientLight: AmbientLight;
  private readonly rimLight: DirectionalLight;
  private readonly dialPlateMat: MeshStandardMaterial;
  private readonly woodMat: MeshStandardMaterial;
  private readonly brassRodMat: MeshStandardMaterial;
  private readonly rodGroup = new Group();
  private readonly overlayGroup = new Group();
  private readonly basePlinthMesh: Mesh;
  private readonly rimMesh: Mesh;
  private readonly dialPlateMesh: Mesh;
  private readonly collarMesh: Mesh;
  private readonly sunOrb: Mesh;
  private readonly sunOrbMat: MeshBasicMaterial;
  private woodTex: CanvasTexture;
  private dialTex: CanvasTexture | null = null;
  private lastDialKey = '';
  private lastTheme: GnomonThemeMode | null = null;
  private lastBaseStyle: GnomonBaseStyle = 'walnut';
  private rafId = 0;
  private active = true;
  private dirty = true;
  private disposed = false;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.domElement.className = 'gnomon-3d-canvas';
    this.renderer.domElement.setAttribute('data-testid', 'gnomon-3d-canvas');
    container.appendChild(this.renderer.domElement);

    this.camera = new PerspectiveCamera(38, 1, 0.1, 80);
    this.camera.position.set(4.2, 3.8, 5.1);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 13;
    this.controls.maxPolarAngle = 1.48; // Prevent clipping below wooden table
    this.controls.target.set(0, 0.35, 0);
    this.controls.addEventListener('change', () => {
      this.dirty = true;
    });

    this.ambientLight = new AmbientLight(0xf3ecdf, 0.58);
    this.scene.add(this.ambientLight);

    this.sunLight = new DirectionalLight(0xfff0cc, 2.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 20;
    const d = 3.8;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.rimLight = new DirectionalLight(0xcfd6e0, 0.45);
    this.rimLight.position.set(-4, 3, -5);
    this.scene.add(this.rimLight);

    this.woodTex = createWoodTexture('light');
    this.woodMat = new MeshStandardMaterial({ map: this.woodTex, roughness: 0.62, metalness: 0.06 });
    this.dialPlateMat = new MeshStandardMaterial({ roughness: 0.38, metalness: 0.48 });
    this.brassRodMat = new MeshStandardMaterial({ color: 0xb88b3b, roughness: 0.25, metalness: 0.78 });

    // Plinth base (rebuilt cleanly when switching round vs. octagonal marble)
    this.basePlinthMesh = new Mesh(new CylinderGeometry(DIAL_WORLD_RADIUS + 0.32, DIAL_WORLD_RADIUS + 0.44, 0.34, 64), this.woodMat);
    this.basePlinthMesh.position.y = -0.17;
    this.basePlinthMesh.receiveShadow = true;
    this.scene.add(this.basePlinthMesh);

    // Subtle brass bevel collar around dial face
    this.rimMesh = new Mesh(new RingGeometry(DIAL_WORLD_RADIUS - 0.02, DIAL_WORLD_RADIUS + 0.08, 64), this.brassRodMat);
    this.rimMesh.rotation.x = -Math.PI / 2;
    this.rimMesh.position.y = 0.003;
    this.scene.add(this.rimMesh);

    // Engraved dial plate
    this.dialPlateMesh = new Mesh(new CylinderGeometry(DIAL_WORLD_RADIUS, DIAL_WORLD_RADIUS, 0.02, 64), this.dialPlateMat);
    this.dialPlateMesh.position.y = -0.009;
    this.dialPlateMesh.receiveShadow = true;
    this.scene.add(this.dialPlateMesh);

    // Brass mounting collar at origin
    this.collarMesh = new Mesh(new CylinderGeometry(0.14, 0.2, 0.08, 24), this.brassRodMat);
    this.collarMesh.position.y = 0.04;
    this.collarMesh.castShadow = true;
    this.scene.add(this.collarMesh);

    // Dynamic gnomon rod + finial group & overlays
    this.scene.add(this.rodGroup);
    this.scene.add(this.overlayGroup);

    // Glowing Sun orb showing topocentric solar direction
    this.sunOrbMat = new MeshBasicMaterial({ color: 0xffd578 });
    this.sunOrb = new Mesh(new SphereGeometry(0.16, 16, 12), this.sunOrbMat);
    this.scene.add(this.sunOrb);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.startLoop();
  }

  private scaleMeters(meters: number, dialRadiusM: number): number {
    const r = Math.max(1, Math.min(SCALE_REF_MAX_M * 4, dialRadiusM));
    return (meters / r) * DIAL_WORLD_RADIUS;
  }

  update(config: GnomonSceneConfig): GnomonEvaluation {
    const pal = woodPalette(config.theme);
    const evalResult = evaluateGnomon({
      latitudeDeg: config.latitudeDeg,
      declinationDeg: config.declinationDeg,
      sunAltitudeDeg: config.sunAltitudeDeg,
      sunAzimuthDeg: config.sunAzimuthDeg,
      heightM: config.heightM,
      styleMode: config.styleMode,
      customTiltDeg: config.customTiltDeg,
      customTiltAzDeg: config.customTiltAzDeg,
      dialRadiusM: config.dialRadiusM,
    });

    const baseStyle: GnomonBaseStyle = config.baseStyle ?? 'walnut';
    const objectStyle: GnomonObjectStyle = config.objectStyle ?? 'rod';
    const showBase = config.showBase ?? true;
    const showRod = config.showRod ?? true;
    const showCompass = config.showCompass ?? true;
    const showShadow = config.showShadow ?? true;

    this.basePlinthMesh.visible = showBase;
    this.rimMesh.visible = showBase;
    this.dialPlateMesh.visible = showBase;
    this.collarMesh.visible = showBase && showRod;
    this.rodGroup.visible = showRod;

    if (this.lastTheme !== config.theme || this.lastBaseStyle !== baseStyle) {
      this.scene.background = new Color(pal.bg);
      this.woodTex.dispose();
      this.woodTex = createWoodTexture(config.theme, baseStyle);
      this.woodMat.map = this.woodTex;
      this.woodMat.roughness = baseStyle === 'marble' ? 0.34 : baseStyle === 'astrolabe' ? 0.28 : baseStyle === 'slate' ? 0.78 : 0.62;
      this.woodMat.metalness = baseStyle === 'astrolabe' ? 0.68 : baseStyle === 'marble' ? 0.08 : 0.06;
      this.woodMat.needsUpdate = true;

      const segs = baseStyle === 'marble' ? 8 : 64;
      this.basePlinthMesh.geometry.dispose();
      this.basePlinthMesh.geometry = new CylinderGeometry(DIAL_WORLD_RADIUS + 0.32, DIAL_WORLD_RADIUS + 0.44, 0.34, segs);
      this.rimMesh.geometry.dispose();
      this.rimMesh.geometry = new RingGeometry(DIAL_WORLD_RADIUS - 0.02, DIAL_WORLD_RADIUS + 0.08, segs);
      this.dialPlateMesh.geometry.dispose();
      this.dialPlateMesh.geometry = new CylinderGeometry(DIAL_WORLD_RADIUS, DIAL_WORLD_RADIUS, 0.02, segs);

      this.brassRodMat.color.setHex(pal.brassRod);
      this.ambientLight.color.setHex(pal.ambient);
      this.rimLight.color.setHex(pal.rim);
      this.lastTheme = config.theme;
      this.lastBaseStyle = baseStyle;
      this.lastDialKey = '';
    }

    const dialKey = `${config.theme}|${baseStyle}|${config.dialRadiusM.toFixed(2)}|${config.showHourLines ? 1 : 0}|${showCompass ? 1 : 0}|${config.latitudeDeg.toFixed(1)}`;
    if (this.lastDialKey !== dialKey) {
      this.dialTex?.dispose();
      this.dialTex = createDialTexture(config.theme, config.dialRadiusM, config.showHourLines, showCompass, evalResult, config.latitudeDeg);
      this.dialPlateMat.map = this.dialTex;
      this.dialPlateMat.needsUpdate = true;
      this.lastDialKey = dialKey;
    }

    // Update gnomon object geometry (rod | triangular fin | stone obelisk | ring/pin) along exact tip vector
    this.clearGroup(this.rodGroup);
    const tip = evalResult.gnomonTipLocalM;
    const tipWorld = enuToThree(
      this.scaleMeters(tip[0], config.dialRadiusM),
      this.scaleMeters(tip[1], config.dialRadiusM),
      this.scaleMeters(tip[2], config.dialRadiusM),
    );
    const rodLen = Math.max(0.25, tipWorld.length());
    const dir = tipWorld.clone().normalize();

    if (objectStyle === 'fin') {
      // Exact triangular style fin whose apex lands strictly at tipWorld for vertical, polar, AND custom tilts.
      const horizLen = Math.hypot(tipWorld.x, tipWorld.z);
      const shape = new Shape();
      if (horizLen > 1e-4) {
        const footBack = Math.min(0.65, rodLen * 0.55);
        shape.moveTo(0, 0);
        shape.lineTo(horizLen, tipWorld.y);
        shape.lineTo(horizLen + footBack * 0.35, 0);
        shape.closePath();
        const finGeo = new ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false });
        finGeo.translate(0, 0, -0.02);
        const fin = new Mesh(finGeo, this.brassRodMat);
        // Local +X points along horizontal tip projection (tipWorld.x, 0, tipWorld.z).
        fin.rotation.y = Math.atan2(-tipWorld.z, tipWorld.x);
        fin.castShadow = true;
        this.rodGroup.add(fin);
      } else {
        shape.moveTo(0, 0);
        shape.lineTo(0, tipWorld.y);
        shape.lineTo(Math.min(0.62, rodLen * 0.55), 0);
        shape.closePath();
        const finGeo = new ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false });
        finGeo.translate(0, 0, -0.02);
        const fin = new Mesh(finGeo, this.brassRodMat);
        fin.rotation.y = -Math.PI / 2;
        fin.castShadow = true;
        this.rodGroup.add(fin);
      }
    } else if (objectStyle === 'obelisk') {
      const mat = baseStyle === 'marble' ? this.woodMat : this.brassRodMat;
      const bodyLen = rodLen * 0.84;
      const capLen = rodLen * 0.16;
      const body = new Mesh(new CylinderGeometry(0.055, 0.135, bodyLen, 4), mat);
      body.position.copy(tipWorld).multiplyScalar(0.42);
      body.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir);
      body.castShadow = true;
      this.rodGroup.add(body);
      const cap = new Mesh(new ConeGeometry(0.075, capLen, 4), this.brassRodMat);
      cap.position.copy(tipWorld).multiplyScalar(0.92);
      cap.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir);
      cap.castShadow = true;
      this.rodGroup.add(cap);
    } else if (objectStyle === 'ring') {
      const pin = new Mesh(new CylinderGeometry(0.02, 0.036, rodLen, 16), this.brassRodMat);
      pin.position.copy(tipWorld).multiplyScalar(0.5);
      pin.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir);
      pin.castShadow = true;
      this.rodGroup.add(pin);
      const halo = new Mesh(new TorusGeometry(0.11, 0.018, 12, 28), this.brassRodMat);
      halo.position.copy(tipWorld);
      halo.castShadow = true;
      this.rodGroup.add(halo);
    } else {
      const capLen = Math.min(0.14, rodLen * 0.35);
      const shaftLen = Math.max(0.08, rodLen - capLen);
      const shaft = new Mesh(new CylinderGeometry(0.032, 0.052, shaftLen, 16), this.brassRodMat);
      shaft.position.copy(dir).multiplyScalar(shaftLen * 0.5);
      shaft.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir);
      shaft.castShadow = true;
      this.rodGroup.add(shaft);

      const finial = new Mesh(new ConeGeometry(0.052, capLen, 16), this.brassRodMat);
      finial.position.copy(tipWorld).addScaledVector(dir, -capLen * 0.5);
      finial.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir);
      finial.castShadow = true;
      this.rodGroup.add(finial);
    }

    // Unified canonical solar direction & exact collinear ray/sun-orb/shadow-tip geometry
    const sunDirArr = altAzToSceneVec(config.sunAltitudeDeg, config.sunAzimuthDeg);
    const sunDir = new Vector3(sunDirArr[0], sunDirArr[1], sunDirArr[2]).normalize();
    const rayGeoData = computeSolarRayGeometry(
      [tipWorld.x, tipWorld.y, tipWorld.z],
      [sunDir.x, sunDir.y, sunDir.z],
      3.9,
    );
    if (config.sunAltitudeDeg > 0 && rayGeoData) {
      this.sunLight.position.set(rayGeoData.sunOrbPos[0] * 2.2, rayGeoData.sunOrbPos[1] * 2.2, rayGeoData.sunOrbPos[2] * 2.2);
      const lowFactor = Math.max(0, Math.min(1, config.sunAltitudeDeg / 25));
      const baseColor = new Color(pal.sunColor);
      if (config.theme === 'light') baseColor.lerp(new Color(0xff9944), (1 - lowFactor) * 0.55);
      this.sunLight.color.copy(baseColor);
      this.sunLight.intensity = 0.8 + 1.6 * lowFactor;
      this.ambientLight.intensity = config.theme === 'red' ? 0.45 : config.theme === 'dark' ? 0.55 : 0.6;
      this.sunOrb.visible = true;
      this.sunOrb.position.set(rayGeoData.sunOrbPos[0], rayGeoData.sunOrbPos[1], rayGeoData.sunOrbPos[2]);
      this.sunOrbMat.color.copy(baseColor);
    } else {
      this.sunLight.intensity = 0.08;
      this.ambientLight.intensity = config.theme === 'red' ? 0.35 : 0.42;
      this.sunOrb.visible = false;
    }

    // Clear and rebuild analytic overlays (zero z-fighting at y = 0.004–0.012)
    this.clearGroup(this.overlayGroup);

    // 1. Exact analytic cast shadow bar + Solar Ray derived strictly from the SAME rayGeoData vectors
    if (rayGeoData && !evalResult.belowHorizon) {
      const shFull = new Vector3(rayGeoData.shadowTipPos[0], 0, rayGeoData.shadowTipPos[2]);
      const fullLen = shFull.length();
      const maxWorldLen = DIAL_WORLD_RADIUS;
      const shDraw = fullLen > maxWorldLen ? shFull.clone().multiplyScalar(maxWorldLen / fullLen) : shFull;
      const shDrawLen = shDraw.length();
      if (shDrawLen > 0.01) {
        if (showShadow) {
          const bar = new Mesh(
            new CylinderGeometry(0.03, 0.048, shDrawLen, 10),
            new MeshBasicMaterial({ color: pal.shadow, transparent: true, opacity: config.theme === 'red' ? 0.72 : 0.65 }),
          );
          bar.position.set(shDraw.x * 0.5, 0.012, shDraw.z * 0.5);
          bar.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), shDraw.clone().normalize());
          this.overlayGroup.add(bar);

          const tipDot = new Mesh(new SphereGeometry(0.068, 12, 10), new MeshBasicMaterial({ color: pal.conic }));
          tipDot.position.set(shDraw.x, 0.02, shDraw.z);
          this.overlayGroup.add(tipDot);
        }

        // 2. Solar Ray Sightline — anchored strictly at sunOrb → exact gnomon tip → exact ground shadow tip
        if (config.showSolarRay) {
          const rayEnd = fullLen <= maxWorldLen
            ? new Vector3(rayGeoData.shadowTipPos[0], 0.004, rayGeoData.shadowTipPos[2])
            : tipWorld.clone().addScaledVector(sunDir, -((tipWorld.y - 0.004) / sunDir.y));
          const rayGeo = new BufferGeometry().setFromPoints([this.sunOrb.position.clone(), tipWorld.clone(), rayEnd]);
          const rayMat = new LineDashedMaterial({ color: pal.ray, dashSize: 0.14, gapSize: 0.08 });
          const rayLine = new Line(rayGeo, rayMat);
          rayLine.computeLineDistances();
          this.overlayGroup.add(rayLine);
        }
      }
    }

    // 3. Daily Shadow-Tip Conic Curve on dial face
    if (config.showConic && evalResult.dailyCurve.length >= 2) {
      const pts: number[] = [];
      for (const pt of evalResult.dailyCurve) {
        const v = enuToThree(this.scaleMeters(pt.eastM, config.dialRadiusM), this.scaleMeters(pt.northM, config.dialRadiusM), 0);
        pts.push(v.x, 0.018, v.z);
      }
      const curveGeo = new BufferGeometry();
      curveGeo.setAttribute('position', new Float32BufferAttribute(pts, 3));
      this.overlayGroup.add(new Line(curveGeo, new LineBasicMaterial({ color: pal.conic, linewidth: 2 })));
    }

    // 4. Meridian Line (N–S) & Noon Shadow Marker (L_min)
    if (config.showMeridianNoon) {
      const merGeo = new BufferGeometry().setFromPoints([
        new Vector3(0, 0.014, -DIAL_WORLD_RADIUS + 0.1),
        new Vector3(0, 0.014, DIAL_WORLD_RADIUS - 0.1),
      ]);
      this.overlayGroup.add(new Line(merGeo, new LineBasicMaterial({ color: pal.meridian })));
      const minLen = evalResult.extrema.minShadowLengthM;
      if (minLen !== null && minLen <= config.dialRadiusM) {
        // Noon shadow points North (−Z) when Sun is South (φ > δ), South (+Z) when φ < δ
        const dirSign = config.latitudeDeg >= config.declinationDeg ? -1 : 1;
        const zNoon = dirSign * this.scaleMeters(minLen, config.dialRadiusM);
        const noonDot = new Mesh(new SphereGeometry(0.06, 12, 10), new MeshBasicMaterial({ color: pal.meridian }));
        noonDot.position.set(0, 0.024, zNoon);
        this.overlayGroup.add(noonDot);
      }
    }

    this.dirty = true;
    return evalResult;
  }

  resetCamera(): void {
    this.camera.position.set(4.2, 3.8, 5.1);
    this.controls.target.set(0, 0.35, 0);
    this.controls.update();
    this.dirty = true;
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) this.dirty = true;
  }

  private resize(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(100, Math.floor(rect.width));
    const h = Math.max(100, Math.floor(rect.height));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.dirty = true;
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);
      if (!this.active) return;
      const moved = this.controls.update();
      if (moved || this.dirty) {
        this.dirty = false;
        this.renderer.render(this.scene, this.camera);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private clearGroup(group: Group): void {
    for (const child of [...group.children]) {
      const m = child as Mesh;
      m.geometry?.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
      group.remove(child);
    }
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.clearGroup(this.rodGroup);
    this.clearGroup(this.overlayGroup);
    this.woodTex.dispose();
    this.dialTex?.dispose();
    this.woodMat.dispose();
    this.dialPlateMat.dispose();
    this.brassRodMat.dispose();
    this.sunOrbMat.dispose();
    this.sunOrb.geometry.dispose();
    this.basePlinthMesh.geometry.dispose();
    this.rimMesh.geometry.dispose();
    this.dialPlateMesh.geometry.dispose();
    this.collarMesh.geometry.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
