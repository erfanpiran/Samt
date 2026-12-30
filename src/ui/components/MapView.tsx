import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Compass,
  Grid3X3,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  Orbit,
  RotateCcw,
  Route,
  Sun,
  Sunrise,
  Target,
  Upload,
  X,
} from 'lucide-react';
import { geocentricSubPoint, moonIllumination } from '../../adapters/astronomyEngine';
import { moonWaxingSign } from '../../core/coordinates/moonOrbit';
import { WORLD_CAPITALS, type WorldCapital } from '../../core/data/worldCapitals';
import { formatDms } from '../../core/geodesy/geoInput';
import { computeGreatCirclePath, sampleGreatCirclePath } from '../../core/geodesy/greatCirclePath';
import {
  MECCA_LAT_LON,
  computeBearingToTarget,
  standardTimeZoneForLon,
} from '../../core/geometry/satellites';
import { sampleKeplerGroundTrack } from '../../core/orbital/kepler';
import { seamDuplicates } from '../../core/geodesy/mapProjection';
import {
  PROJECTION_CATEGORIES,
  PROJECTION_MAP,
  PROJECTION_SPECS,
  PROPERTY_LABELS,
  type ProjectionCategory,
  type ProjectionId,
} from '../../core/projections/catalog';
import {
  inverseProject,
  localDistortion,
  stereographicGreatCircleParams,
  stereographicSmallCircleParams,
  type ProjectionOptions,
} from '../../core/projections/math';
import {
  isEquirectangularDefault,
  projectPolylineSegments,
  projectToSvg,
  projUnitScale,
  sampleSmallCircleLatLon,
  sampleTissotGrid,
  svgViewBox,
  type Point2D,
} from '../../core/projections/geometry';
import { ProjectionCanvasGL, type SatelliteFootprintUniform } from '../../render/ProjectionCanvasGL';
import {
  bufferToCanvas,
  buildBuiltinWorldAtlas50mCanvas,
  loadCustomMapFile,
  renderNightShadeDataUrl,
  renderWarpedBuiltinAtlas50m,
  renderWarpedCustomMap,
} from '../projections/projectionWarp';
import { useProjectionsStore } from '../projections/projectionState';
import { useAnalyticalSatelliteStore } from '../../state/analyticalSatelliteStore';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { useObserverStore } from '../../state/observerStore';
import { useLabStore } from '../../state/labStore';
import { isFieldLocked, useLearningStore } from '../../state/learningStore';
import { useI18n } from '../i18n/useI18n';
import { formatCoordinate } from '../format';
import { LocationCard } from './LocationCard';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const TISSOT_GRID = sampleTissotGrid(7.5, 30, 30);
const CIRCLES_DEMO = {
  great: [
    sampleSmallCircleLatLon(45, 0, 90, 128),
    sampleSmallCircleLatLon(25, -50, 90, 128),
  ],
  small: [
    sampleSmallCircleLatLon(35, 30, 25, 96),
    sampleSmallCircleLatLon(-20, -40, 30, 96),
  ],
};

function terminatorCurveLatLon(subSolarLatDeg: number, subSolarLonDeg: number, depressionDeg: number): { latDeg: number; lonDeg: number }[] {
  return sampleSmallCircleLatLon(subSolarLatDeg, subSolarLonDeg, 90 - depressionDeg, 180);
}

function MiniProjGlyph({ id }: { readonly id: ProjectionId }) {
  const shape =
    id === 'equirectangular' || id === 'lambert-cylindrical' || id === 'mercator'
      ? 'rect'
      : id === 'mollweide' || id === 'hammer-aitoff'
        ? 'ellipse'
        : id === 'sinusoidal'
          ? 'sinusoid'
          : 'disk';
  return (
    <svg viewBox="0 0 36 22" className="proj-glyph" aria-hidden="true" direction="ltr">
      {shape === 'rect' && (
        <>
          <rect x="2" y="2" width="32" height="18" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <line x1="2" y1="11" x2="34" y2="11" stroke="currentColor" strokeWidth="0.8" opacity="0.6" />
          <line x1="18" y1="2" x2="18" y2="20" stroke="currentColor" strokeWidth="0.8" opacity="0.6" />
        </>
      )}
      {shape === 'disk' && (
        <>
          <circle cx="18" cy="11" r="9" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <ellipse cx="18" cy="11" rx="9" ry="4" fill="none" stroke="currentColor" strokeWidth="0.7" opacity="0.55" />
          <ellipse cx="18" cy="11" rx="4" ry="9" fill="none" stroke="currentColor" strokeWidth="0.7" opacity="0.55" />
        </>
      )}
      {shape === 'ellipse' && (
        <>
          <ellipse cx="18" cy="11" rx="16" ry="9" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <line x1="2" y1="11" x2="34" y2="11" stroke="currentColor" strokeWidth="0.8" opacity="0.6" />
          <ellipse cx="18" cy="11" rx="8" ry="9" fill="none" stroke="currentColor" strokeWidth="0.7" opacity="0.55" />
        </>
      )}
      {shape === 'sinusoid' && (
        <>
          <path d="M18 2 C26 4 34 8 34 11 C34 14 26 18 18 20 C10 18 2 14 2 11 C2 8 10 4 18 2 Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <line x1="2" y1="11" x2="34" y2="11" stroke="currentColor" strokeWidth="0.8" opacity="0.6" />
          <line x1="18" y1="2" x2="18" y2="20" stroke="currentColor" strokeWidth="0.8" opacity="0.6" />
        </>
      )}
    </svg>
  );
}

interface HoverReadout {
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  readonly x: number;
  readonly y: number;
  readonly areaScale: number | null;
  readonly angleErrorDeg: number | null;
}

/** Draw anti-aliased polyline segments onto a DPR-scaled 2D canvas, breaking cleanly on jumps. */
function strokeSegments(
  ctx: CanvasRenderingContext2D,
  segments: readonly (readonly Point2D[])[],
  toPx: (p: Point2D) => [number, number],
  maxScreenJumpPx: number,
  strokeStyle: string,
  lineWidth: number,
  dash: readonly number[] = [],
  haloStyle?: string,
): void {
  if (segments.length === 0) return;
  const draw = () => {
    ctx.beginPath();
    for (const seg of segments) {
      if (seg.length < 2) continue;
      let prevX = 0;
      let prevY = 0;
      for (let i = 0; i < seg.length; i += 1) {
        const [sx, sy] = toPx(seg[i]!);
        if (i === 0 || Math.hypot(sx - prevX, sy - prevY) > maxScreenJumpPx) {
          ctx.moveTo(sx, sy);
        } else {
          ctx.lineTo(sx, sy);
        }
        prevX = sx;
        prevY = sy;
      }
    }
    ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(dash as number[]);
  if (haloStyle) {
    ctx.strokeStyle = haloStyle;
    ctx.lineWidth = lineWidth + 1.8;
    draw();
  }
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  draw();
  ctx.restore();
}

function drawBoundaryOutline(
  ctx: CanvasRenderingContext2D,
  id: ProjectionId,
  opts: ProjectionOptions,
  toPx: (p: Point2D) => [number, number],
  strokeStyle: string,
  lineWidth: number,
): void {
  const s = projUnitScale(id, opts);
  ctx.save();
  ctx.beginPath();
  if (id === 'equirectangular' || id === 'lambert-cylindrical' || id === 'mercator') {
    const vb = svgViewBox(id, opts);
    const pad = isEquirectangularDefault(id, opts) ? 0 : (vb.width / 1.07) * 0.035;
    const x0 = vb.x + pad;
    const y0 = vb.y + pad;
    const x1 = vb.x + vb.width - pad;
    const y1 = vb.y + vb.height - pad;
    const [a, b] = toPx({ x: x0, y: y0 });
    const [c, d] = toPx({ x: x1, y: y1 });
    ctx.rect(a, b, c - a, d - b);
  } else if (id === 'mollweide' || id === 'hammer-aitoff') {
    const rx = 2 * Math.SQRT2 * s;
    const ry = Math.SQRT2 * s;
    const steps = 160;
    for (let i = 0; i <= steps; i += 1) {
      const th = (i / steps) * Math.PI * 2;
      const [px, py] = toPx({ x: Math.cos(th) * rx, y: Math.sin(th) * ry });
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else if (id === 'sinusoidal') {
    const steps = 100;
    for (let i = 0; i <= steps; i += 1) {
      const lat = -Math.PI / 2 + (Math.PI * i) / steps;
      const [px, py] = toPx({ x: Math.PI * Math.cos(lat) * s, y: -lat * s });
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let i = steps; i >= 0; i -= 1) {
      const lat = -Math.PI / 2 + (Math.PI * i) / steps;
      const [px, py] = toPx({ x: -Math.PI * Math.cos(lat) * s, y: -lat * s });
      ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else {
    const r =
      id === 'orthographic'
        ? 1
        : id === 'lambert-azimuthal'
          ? 2
          : id === 'azimuthal-equidistant'
            ? Math.PI
            : id === 'gnomonic'
              ? Math.tan(72 * DEG)
              : (2 + Math.max(-1, Math.min(2, opts.planeOffsetD ?? 0))) * Math.tan(75 * DEG);
    const steps = 160;
    for (let i = 0; i <= steps; i += 1) {
      const th = (i / steps) * Math.PI * 2;
      const [px, py] = toPx({ x: Math.cos(th) * r * s, y: Math.sin(th) * r * s });
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.restore();
}

/**
 * SAMT v1.1 Stage 6A — High-DPI GPU WebGL "Projections / تسطیح" Studio:
 * - Native DPR WebGL fragment-shader world map (2048x1024 POT texture + exact inverse projection
 *   + smoothstep domain mask + GPU terminator/twilight + GPU spherical satellite footprint shading).
 * - Synchronized DPR-scaled 2D Canvas vector overlay for razor-sharp anti-aliased graticule,
 *   time zones, curves, SLERP great circles, dense satellite tracks & world capitals.
 * - Transparent SVG hit/CTM bridge preserving exact pointer-to-coordinate fidelity and E2E selectors.
 */
export function MapView() {
  const precision = useLabStore((s) => s.coordinatePrecision);
  const appTheme = useLabStore((s) => s.appTheme);
  const workspaceLayout = useLabStore((s) => s.workspaceLayout);
  const setWorkspaceLayout = useLabStore((s) => s.setWorkspaceLayout);
  const showCapitals = useLabStore((s) => s.showCapitals);
  const toggleShowCapitals = useLabStore((s) => s.toggleShowCapitals);
  const isFocus = workspaceLayout === 'focus';
  const { t, language, dir } = useI18n();
  const fa = language === 'fa';

  const stageRef = useRef<HTMLDivElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const glRef = useRef<ProjectionCanvasGL | null>(null);
  const glSourceKeyRef = useRef<string>('');

  const location = useObserverStore((s) => s.location);
  const bodies = useObserverStore((s) => s.bodies);
  const utcMs = useObserverStore((s) => s.utcMs);
  const frames = useObserverStore((s) => s.frames);

  const showTerminator = useOlympiadOverlayStore((s) => s.showMapTerminator);
  const showTwilight = useOlympiadOverlayStore((s) => s.showMapTwilight);
  const showGreatCirclePath = useOlympiadOverlayStore((s) => s.showGreatCirclePath);
  const gcFrom = useOlympiadOverlayStore((s) => s.gcFrom);
  const gcTo = useOlympiadOverlayStore((s) => s.gcTo);

  const satList = useAnalyticalSatelliteStore((s) => s.satellites);
  const satActiveId = useAnalyticalSatelliteStore((s) => s.activeId);
  const siteLocked = useLearningStore((s) => isFieldLocked(s, 'observer.latDeg') || isFieldLocked(s, 'observer.lonDeg'));

  const proj = useProjectionsStore();
  const {
    projectionId,
    centerLatDeg,
    centerLonDeg,
    planeOffsetD,
    zoom,
    showGraticule,
    showTimeZones,
    showSunMoon,
    showObserverPin,
    showSatellite,
    showQibla,
    showTissot,
    showCirclesDemo,
    pickerOpen,
    customMap,
  } = proj;

  const [glAvailable, setGlAvailable] = useState(true);
  const [viewSize, setViewSize] = useState<{ w: number; h: number }>({ w: 640, h: 360 });
  const [hover, setHover] = useState<HoverReadout | null>(null);
  const [selectedCapital, setSelectedCapital] = useState<WorldCapital | null>(null);
  const [hoveredCapital, setHoveredCapital] = useState<WorldCapital | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [formulaOpen, setFormulaOpen] = useState(false);
  const [pickerCategory, setPickerCategory] = useState<'all' | ProjectionCategory>('all');
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; startLat: number; startLon: number; moved: boolean } | null>(null);
  const justDraggedRef = useRef(false);

  const opts = useMemo<ProjectionOptions>(
    () => ({
      centerLatRad: centerLatDeg * DEG,
      centerLonRad: centerLonDeg * DEG,
      planeOffsetD,
    }),
    [centerLatDeg, centerLonDeg, planeOffsetD],
  );
  const spec = PROJECTION_MAP[projectionId];
  const equirDefault = isEquirectangularDefault(projectionId, opts);
  const unitScale = projUnitScale(projectionId, opts);
  const baseVb = useMemo(() => svgViewBox(projectionId, opts), [projectionId, opts]);
  const vb = useMemo(() => {
    const cx = baseVb.x + baseVb.width / 2;
    const cy = baseVb.y + baseVb.height / 2;
    const w = baseVb.width / zoom;
    const h = baseVb.height / zoom;
    return { x: cx - w / 2, y: cy - h / 2, width: w, height: h };
  }, [baseVb, zoom]);

  // Exact letterboxed math viewBox matching SVG `preserveAspectRatio="xMidYMid meet"` so WebGL,
  // 2D vector canvas, and SVG CTM align to sub-pixel precision at every aspect ratio!
  const fittedVb = useMemo(() => {
    const containerAspect = viewSize.w > 0 && viewSize.h > 0 ? viewSize.w / viewSize.h : 2;
    const vbAspect = vb.width / vb.height;
    let w = vb.width;
    let h = vb.height;
    let x = vb.x;
    let y = vb.y;
    if (containerAspect > vbAspect) {
      const targetW = vb.height * containerAspect;
      x -= (targetW - vb.width) / 2;
      w = targetW;
    } else {
      const targetH = vb.width / containerAspect;
      y -= (targetH - vb.height) / 2;
      h = targetH;
    }
    return { x, y, width: w, height: h, scale: viewSize.w / w };
  }, [vb, viewSize.w, viewSize.h]);

  const toCanvasPx = (p: Point2D): [number, number] => [
    (p.x - fittedVb.x) * fittedVb.scale,
    (p.y - fittedVb.y) * fittedVb.scale,
  ];
  const px = (n: number): number => n / Math.max(0.01, fittedVb.scale);

  // Track exact viewport size via ResizeObserver
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setViewSize({ w: r.width, h: r.height });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Init / dispose WebGL projection shader engine cleanly (freeing context on unmount!)
  useEffect(() => {
    const canvas = glCanvasRef.current;
    if (!canvas) return;
    try {
      const engine = new ProjectionCanvasGL(canvas);
      glRef.current = engine;
      glSourceKeyRef.current = '';
      setGlAvailable(true);
      return () => {
        engine.dispose();
        glRef.current = null;
        glSourceKeyRef.current = '';
      };
    } catch {
      glRef.current = null;
      setGlAvailable(false);
      return undefined;
    }
  }, []);

  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        proj.setPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickerOpen, proj]);

  // Derived astronomy & overlay geometry
  const sun = useMemo(() => geocentricSubPoint(utcMs, bodies.sun.geocentric.direction), [utcMs, bodies]);
  const moon = useMemo(() => geocentricSubPoint(utcMs, bodies.moon.geocentric.direction), [utcMs, bodies]);
  const moonInfo = useMemo(() => moonIllumination(utcMs), [utcMs]);
  const moonWaxing = useMemo(
    () => moonWaxingSign(bodies.sun.geocentric.direction, bodies.moon.geocentric.direction),
    [bodies],
  );

  // FIXED: When showSatellite is false, render ZERO satellite tracks/footprints!
  const satOverlays = useMemo(() => {
    if (!showSatellite) return [];
    const visible = satList.filter((s) => s.visible);
    const active = satList.find((s) => s.id === satActiveId) ?? satList[0];
    const items = visible.length > 0 ? visible : active ? [active] : [];
    const gmstDeg = frames.sidereal.gastHours * 15;
    return items.map((sat) => {
      // Dense 1.75-orbit ground track (360 pts) for smooth unbroken curves.
      const gt = sampleKeplerGroundTrack(sat, utcMs, gmstDeg, 1.75, 360);
      return {
        id: sat.id,
        name: sat.name,
        color: sat.color,
        subLatDeg: gt.subSatellite.latDeg,
        subLonDeg: gt.subSatellite.lonDeg,
        halfAngleDeg: gt.subSatellite.horizonHalfAngleDeg,
        trackSegs: gt.segments.flatMap((seg) => projectPolylineSegments(projectionId, seg, opts)),
        footprintSegs: gt.footprintSegments.flatMap((seg) => projectPolylineSegments(projectionId, seg, opts)),
        subPt: projectToSvg(projectionId, gt.subSatellite.latDeg, gt.subSatellite.lonDeg, opts),
      };
    });
  }, [showSatellite, satList, satActiveId, utcMs, frames.sidereal.gastHours, projectionId, opts]);

  const footprints = useMemo<SatelliteFootprintUniform[]>(
    () =>
      satOverlays.slice(0, 4).map((ov) => ({
        latRad: ov.subLatDeg * DEG,
        lonRad: ov.subLonDeg * DEG,
        halfAngleRad: ov.halfAngleDeg * DEG,
        colorHex: ov.color,
      })),
    [satOverlays],
  );

  // Render GPU WebGL projection texture (0ms CPU warp during drag/pan/zoom!)
  useEffect(() => {
    const engine = glRef.current;
    if (!engine) return;
    const texW = engine.getMaxTextureSize() >= 4096 ? 4096 : 2048;
    const texH = texW / 2;
    const srcKey = customMap ? `custom:${customMap.name}:${customMap.width}x${customMap.height}` : `builtin50m:${appTheme}:${texW}`;
    if (glSourceKeyRef.current !== srcKey) {
      const srcCanvas = customMap
        ? bufferToCanvas(customMap)
        : buildBuiltinWorldAtlas50mCanvas(appTheme, texW, texH);
      if (srcCanvas) {
        engine.setSourceCanvas(srcCanvas);
        glSourceKeyRef.current = srcKey;
      }
    }
    const mathXMin = fittedVb.x / unitScale;
    const mathWidth = fittedVb.width / unitScale;
    const mathYMax = -fittedVb.y / unitScale;
    const mathHeight = fittedVb.height / unitScale;
    const mathYMin = mathYMax - mathHeight;

    engine.render(viewSize.w, viewSize.h, window.devicePixelRatio || 1, {
      projectionId,
      mathXMin,
      mathYMin,
      mathWidth,
      mathHeight,
      centerLatRad: centerLatDeg * DEG,
      centerLonRad: centerLonDeg * DEG,
      planeOffsetD,
      sunLatRad: sun.latitudeDeg * DEG,
      sunLonRad: sun.longitudeDeg * DEG,
      showTerminator,
      showTwilight,
      themeMode: appTheme,
      footprints,
    });
  }, [
    glAvailable,
    customMap,
    appTheme,
    projectionId,
    fittedVb,
    unitScale,
    viewSize,
    centerLatDeg,
    centerLonDeg,
    planeOffsetD,
    sun.latitudeDeg,
    sun.longitudeDeg,
    showTerminator,
    showTwilight,
    footprints,
  ]);

  // Software fallback URL only when WebGL is unavailable
  const fallbackMapUrl = useMemo(() => {
    if (glAvailable) return null;
    return customMap
      ? renderWarpedCustomMap(customMap, projectionId, opts, dragging ? 280 : 680)
      : renderWarpedBuiltinAtlas50m(projectionId, opts, appTheme, dragging ? 300 : 720);
  }, [glAvailable, customMap, projectionId, opts, appTheme, dragging]);

  const fallbackNightUrl = useMemo(() => {
    if (glAvailable) return null;
    return renderNightShadeDataUrl(
      projectionId,
      opts,
      sun.latitudeDeg,
      sun.longitudeDeg,
      showTerminator,
      showTwilight,
      appTheme,
      dragging ? 180 : 320,
    );
  }, [glAvailable, projectionId, opts, sun.latitudeDeg, sun.longitudeDeg, showTerminator, showTwilight, appTheme, dragging]);

  // Memoized vector polylines (dense SLERP great circle + smooth parallels/meridians)
  const gcInfo = useMemo(() => (showGreatCirclePath ? computeGreatCirclePath(gcFrom, gcTo) : null), [showGreatCirclePath, gcFrom, gcTo]);
  const gcSegs = useMemo(() => {
    if (!showGreatCirclePath) return [];
    return sampleGreatCirclePath(gcFrom, gcTo, 200).flatMap((seg) => projectPolylineSegments(projectionId, seg, opts));
  }, [showGreatCirclePath, gcFrom, gcTo, projectionId, opts]);

  const gcParallelSegs = useMemo(() => {
    if (!showGreatCirclePath || !gcInfo || gcInfo.parallelKm === null) return [];
    const meanLat = (gcFrom.latDeg + gcTo.latDeg) / 2;
    const delta = ((((gcTo.lonDeg - gcFrom.lonDeg) + 540) % 360) + 360) % 360 - 180;
    const pts = Array.from({ length: 129 }, (_, i) => ({ latDeg: meanLat, lonDeg: gcFrom.lonDeg + (delta * i) / 128 }));
    return projectPolylineSegments(projectionId, pts, opts);
  }, [showGreatCirclePath, gcInfo, gcFrom, gcTo, projectionId, opts]);

  const qibla = useMemo(() => (showQibla ? computeBearingToTarget(location.latitudeDeg, location.longitudeDeg) : null), [showQibla, location.latitudeDeg, location.longitudeDeg]);
  const qiblaSegs = useMemo(() => {
    if (!showQibla) return [];
    return sampleGreatCirclePath({ latDeg: location.latitudeDeg, lonDeg: location.longitudeDeg }, MECCA_LAT_LON, 128).flatMap((seg) =>
      projectPolylineSegments(projectionId, seg, opts),
    );
  }, [showQibla, location.latitudeDeg, location.longitudeDeg, projectionId, opts]);

  const tissotSegs = useMemo(() => {
    if (!showTissot) return [];
    return TISSOT_GRID.flatMap((c) => projectPolylineSegments(projectionId, c, opts));
  }, [showTissot, projectionId, opts]);

  const circlesDemoSegs = useMemo(() => {
    if (!showCirclesDemo) return { great: [] as Point2D[][], small: [] as Point2D[][] };
    return {
      great: CIRCLES_DEMO.great.flatMap((c) => projectPolylineSegments(projectionId, c, opts)),
      small: CIRCLES_DEMO.small.flatMap((c) => projectPolylineSegments(projectionId, c, opts)),
    };
  }, [showCirclesDemo, projectionId, opts]);

  const tzData = useMemo(() => {
    if (!showTimeZones) return [];
    const out: { key: number; segs: Point2D[][]; labelPt: Point2D & { visible: boolean }; label: string }[] = [];
    for (let h = -12; h <= 12; h += 1) {
      const lon = h * 15;
      const edge = Math.max(-180, lon - 7.5);
      const pts = Array.from({ length: 61 }, (_, i) => ({ latDeg: -86 + (172 * i) / 60, lonDeg: edge }));
      out.push({
        key: h,
        segs: h > -12 ? projectPolylineSegments(projectionId, pts, opts) : [],
        labelPt: projectToSvg(projectionId, equirDefault ? 78 : 0, lon, opts),
        label: h === 0 ? '0' : `${h > 0 ? '+' : ''}${h}`,
      });
    }
    return out;
  }, [showTimeZones, projectionId, equirDefault, opts]);

  // Draw ALL vector overlays crisply on DPR-scaled 2D Canvas
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const pw = Math.max(1, Math.round(viewSize.w * dpr));
    const ph = Math.max(1, Math.round(viewSize.h * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, viewSize.w, viewSize.h);
    const toPx = (p: Point2D): [number, number] => [
      (p.x - fittedVb.x) * fittedVb.scale,
      (p.y - fittedVb.y) * fittedVb.scale,
    ];

    const maxJumpPx = Math.max(80, viewSize.w * 0.24);
    const isRed = appTheme === 'red';
    const isDark = appTheme === 'dark';

    const colGrid = isRed ? 'rgba(215,78,58,0.44)' : isDark ? 'rgba(188,218,242,0.38)' : 'rgba(22,56,92,0.36)';
    const colAxis = isRed ? 'rgba(240,94,70,0.68)' : isDark ? 'rgba(222,236,252,0.66)' : 'rgba(18,46,76,0.62)';
    const colTropics = isRed ? 'rgba(200,72,54,0.46)' : isDark ? 'rgba(170,210,238,0.44)' : 'rgba(36,80,122,0.42)';
    const colTz = isRed ? 'rgba(235,96,64,0.58)' : isDark ? 'rgba(255,214,128,0.58)' : 'rgba(146,84,12,0.56)';
    const colHalo = isRed ? 'rgba(22,2,2,0.72)' : isDark ? 'rgba(8,16,28,0.76)' : 'rgba(255,255,255,0.82)';
    const colTerm = isRed ? 'rgba(248,98,64,0.95)' : isDark ? 'rgba(251,191,36,0.92)' : 'rgba(180,83,9,0.92)';
    const colCivil = isRed ? 'rgba(220,82,60,0.76)' : isDark ? 'rgba(96,165,250,0.82)' : 'rgba(29,78,216,0.76)';
    const colNautical = isRed ? 'rgba(200,68,50,0.70)' : isDark ? 'rgba(129,140,248,0.78)' : 'rgba(67,56,202,0.72)';
    const colAstro = isRed ? 'rgba(185,55,42,0.64)' : isDark ? 'rgba(192,132,252,0.74)' : 'rgba(109,40,217,0.70)';
    const colFrame = isRed ? 'rgba(195,66,50,0.8)' : isDark ? 'rgba(148,163,184,0.66)' : 'rgba(51,65,85,0.62)';
    const colGc = isRed ? '#f05a42' : isDark ? '#38bdf8' : '#0369a1';
    const colSmall = isRed ? '#c94432' : isDark ? '#4ade80' : '#15803d';
    const colTissot = isRed ? 'rgba(245,92,72,0.84)' : isDark ? 'rgba(244,114,182,0.80)' : 'rgba(190,24,93,0.76)';
    const colQibla = isRed ? '#f56a4e' : isDark ? '#fbbf24' : '#b45309';

    // 1. Graticule (parallels, meridians, tropics, equator & prime meridian)
    if (showGraticule) {
      const gridSegs: Point2D[][] = [];
      const axisSegs: Point2D[][] = [];
      const tropicSegs: Point2D[][] = [];
      const samplePar = (lat: number) => Array.from({ length: 121 }, (_, i) => ({ latDeg: lat, lonDeg: -180 + i * 3 }));
      const sampleMer = (lon: number) => Array.from({ length: 91 }, (_, i) => ({ latDeg: -89 + (178 * i) / 90, lonDeg: lon }));
      for (const lat of [-60, -30, 30, 60]) gridSegs.push(...projectPolylineSegments(projectionId, samplePar(lat), opts));
      for (const lon of [-150, -120, -90, -60, -30, 30, 60, 90, 120, 150]) gridSegs.push(...projectPolylineSegments(projectionId, sampleMer(lon), opts));
      axisSegs.push(...projectPolylineSegments(projectionId, samplePar(0), opts));
      axisSegs.push(...projectPolylineSegments(projectionId, sampleMer(0), opts));
      for (const lat of [23.4393, -23.4393, 66.5607, -66.5607]) tropicSegs.push(...projectPolylineSegments(projectionId, samplePar(lat), opts));

      strokeSegments(ctx, gridSegs, toPx, maxJumpPx, colGrid, 0.9);
      strokeSegments(ctx, tropicSegs, toPx, maxJumpPx, colTropics, 0.95, [4, 4]);
      strokeSegments(ctx, axisSegs, toPx, maxJumpPx, colAxis, 1.35);
    }

    // 2. Time zones (15° strips with legible pill labels)
    if (showTimeZones) {
      for (const tz of tzData) {
        if (tz.segs.length > 0) strokeSegments(ctx, tz.segs, toPx, maxJumpPx, colTz, 1.0, [2, 3]);
        if (tz.labelPt.visible) {
          const [lx, ly] = toPx(tz.labelPt);
          if (lx > 8 && lx < viewSize.w - 8 && ly > 8 && ly < viewSize.h - 8) {
            ctx.save();
            ctx.font = '600 9.5px "Inter Variable", system-ui, sans-serif';
            const tw = ctx.measureText(tz.label).width;
            ctx.fillStyle = isRed ? 'rgba(28,4,4,0.82)' : isDark ? 'rgba(10,18,30,0.82)' : 'rgba(255,255,255,0.86)';
            ctx.fillRect(lx - tw / 2 - 2.5, ly - 6.5, tw + 5, 13);
            ctx.fillStyle = isRed ? '#ff7d63' : isDark ? '#fde68a' : '#92400e';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(tz.label, lx, ly + 0.5);
            ctx.restore();
          }
        }
      }
    }

    // 3. Terminator & twilight curves
    if (showTerminator) {
      const segs = projectPolylineSegments(projectionId, terminatorCurveLatLon(sun.latitudeDeg, sun.longitudeDeg, 0), opts);
      strokeSegments(ctx, segs, toPx, maxJumpPx, colTerm, 1.5, [], colHalo);
    }
    if (showTwilight) {
      const civil = projectPolylineSegments(projectionId, terminatorCurveLatLon(sun.latitudeDeg, sun.longitudeDeg, -6), opts);
      const nautical = projectPolylineSegments(projectionId, terminatorCurveLatLon(sun.latitudeDeg, sun.longitudeDeg, -12), opts);
      const astro = projectPolylineSegments(projectionId, terminatorCurveLatLon(sun.latitudeDeg, sun.longitudeDeg, -18), opts);
      strokeSegments(ctx, civil, toPx, maxJumpPx, colCivil, 1.2, [5, 3]);
      strokeSegments(ctx, nautical, toPx, maxJumpPx, colNautical, 1.15, [3, 3]);
      strokeSegments(ctx, astro, toPx, maxJumpPx, colAstro, 1.1, [2, 4]);
    }

    // 4. Tissot's Indicatrix (STROKE ONLY — mathematically impossible to bleed fill!)
    if (showTissot) {
      strokeSegments(ctx, tissotSegs, toPx, maxJumpPx, colTissot, 1.15);
    }

    // 5. Circles demo
    if (showCirclesDemo) {
      strokeSegments(ctx, circlesDemoSegs.great, toPx, maxJumpPx, colGc, 1.8, [], colHalo);
      strokeSegments(ctx, circlesDemoSegs.small, toPx, maxJumpPx, colSmall, 1.6, [5, 3], colHalo);
    }

    // 6. Satellite ground tracks + footprint perimeter strokes (fills are GPU-shaded in ProjectionCanvasGL!)
    for (const ov of satOverlays) {
      const satColor = isRed ? '#f05c44' : ov.color;
      strokeSegments(ctx, ov.trackSegs, toPx, maxJumpPx, satColor, 2.0, [], colHalo);
      strokeSegments(ctx, ov.footprintSegs, toPx, maxJumpPx, satColor, 1.35, [5, 3]);
      if (ov.subPt.visible) {
        const [sx, sy] = toPx(ov.subPt);
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, 4.8, 0, Math.PI * 2);
        ctx.fillStyle = satColor;
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = isRed ? '#1b0303' : isDark ? '#0f172a' : '#ffffff';
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7. Qibla Great Circle
    if (showQibla && qibla) {
      strokeSegments(ctx, qiblaSegs, toPx, maxJumpPx, colQibla, 1.9, [], colHalo);
      const mp = projectToSvg(projectionId, MECCA_LAT_LON.latDeg, MECCA_LAT_LON.lonDeg, opts);
      if (mp.visible) {
        const [mx, my] = toPx(mp);
        ctx.save();
        ctx.beginPath();
        ctx.arc(mx, my, 4, 0, Math.PI * 2);
        ctx.fillStyle = colQibla;
        ctx.fill();
        ctx.strokeStyle = colHalo;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 8. Great Circle shortest path (dense 200-pt 3D unit-vector SLERP)
    if (showGreatCirclePath && gcInfo) {
      if (gcParallelSegs.length > 0) strokeSegments(ctx, gcParallelSegs, toPx, maxJumpPx, colSmall, 1.4, [5, 4]);
      strokeSegments(ctx, gcSegs, toPx, maxJumpPx, colGc, 2.2, [], colHalo);
      for (const ep of [gcFrom, gcTo]) {
        const p = projectToSvg(projectionId, ep.latDeg, ep.lonDeg, opts);
        if (!p.visible) continue;
        const [ex, ey] = toPx(p);
        ctx.save();
        ctx.beginPath();
        ctx.arc(ex, ey, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = colGc;
        ctx.fill();
        ctx.strokeStyle = colHalo;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
      const vp = projectToSvg(projectionId, gcInfo.vertex.latDeg, gcInfo.vertex.lonDeg, opts);
      if (vp.visible) {
        const [vx, vy] = toPx(vp);
        ctx.save();
        ctx.beginPath();
        ctx.arc(vx, vy, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = colQibla;
        ctx.fill();
        ctx.font = '600 10px "Inter Variable", system-ui, sans-serif';
        const lbl = `${Math.abs(gcInfo.vertexLatDeg).toFixed(1)}°${gcInfo.vertexLatDeg >= 0 ? 'N' : 'S'}`;
        ctx.lineWidth = 3;
        ctx.strokeStyle = colHalo;
        ctx.strokeText(lbl, vx + 6, vy - 5);
        ctx.fillStyle = colQibla;
        ctx.fillText(lbl, vx + 6, vy - 5);
        ctx.restore();
      }
    }

    // 9. World Capitals (toggleable crisp pins + halo labels)
    if (showCapitals) {
      for (const cap of WORLD_CAPITALS) {
        const p = projectToSvg(projectionId, cap.latDeg, cap.lonDeg, opts);
        if (!p.visible) continue;
        const [cx, cy] = toPx(p);
        const isSel = selectedCapital?.id === cap.id;
        const isHov = hoveredCapital?.id === cap.id;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, isSel ? 5 : isHov ? 4.2 : 2.6, 0, Math.PI * 2);
        ctx.fillStyle = isSel
          ? (isRed ? '#ff644a' : '#ef4444')
          : (isRed ? '#dd5844' : isDark ? '#f8fafc' : '#0f172a');
        ctx.fill();
        ctx.lineWidth = isSel ? 1.8 : 1.0;
        ctx.strokeStyle = isRed ? '#1f0404' : isDark ? '#0f172a' : '#ffffff';
        ctx.stroke();

        const showMajorLabel = isSel || isHov || ['tehran', 'tokyo', 'london', 'paris', 'washington-dc', 'cairo', 'beijing', 'new-delhi', 'brasilia', 'canberra', 'moscow', 'pretoria'].includes(cap.id);
        if (showMajorLabel) {
          const text = fa ? cap.nameFa : cap.nameEn;
          ctx.font = `${isSel || isHov ? '700' : '500'} ${isSel || isHov ? 10.5 : 9}px "Vazirmatn Variable", "Inter Variable", system-ui, sans-serif`;
          ctx.lineWidth = 2.8;
          ctx.strokeStyle = colHalo;
          ctx.strokeText(text, cx + 5, cy - 3);
          ctx.fillStyle = isRed ? '#ff9d8a' : isDark ? '#f1f5f9' : '#0f172a';
          ctx.fillText(text, cx + 5, cy - 3);
        }
        ctx.restore();
      }
    }

    // 10. Outer boundary crisp frame
    drawBoundaryOutline(ctx, projectionId, opts, toPx, colFrame, 1.3);
  }, [
    viewSize,
    fittedVb,
    appTheme,
    projectionId,
    opts,
    showGraticule,
    showTimeZones,
    tzData,
    showTerminator,
    showTwilight,
    sun.latitudeDeg,
    sun.longitudeDeg,
    showTissot,
    tissotSegs,
    showCirclesDemo,
    circlesDemoSegs,
    showSatellite,
    satOverlays,
    showQibla,
    qibla,
    qiblaSegs,
    showGreatCirclePath,
    gcInfo,
    gcParallelSegs,
    gcSegs,
    gcFrom,
    gcTo,
    showCapitals,
    selectedCapital,
    hoveredCapital,
    fa,
  ]);

  const pointToGeo = (event: { clientX: number; clientY: number }): HoverReadout | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
    let mathX = p.x / unitScale;
    let mathY = -p.y / unitScale;
    if (projectionId === 'equirectangular' && Math.abs(mathX) <= Math.PI + DEG && Math.abs(mathY) <= Math.PI / 2 + DEG) {
      mathX = Math.max(-Math.PI, Math.min(Math.PI, mathX));
      mathY = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, mathY));
    }
    const geo = inverseProject(projectionId, mathX, mathY, opts);
    if (!geo) return null;
    const dist = localDistortion(projectionId, geo.latRad, geo.lonRad, opts);
    return {
      latitudeDeg: Math.round(geo.latRad * RAD * 1e4) / 1e4,
      longitudeDeg: Math.round(geo.lonRad * RAD * 1e4) / 1e4,
      x: mathX,
      y: mathY,
      areaScale: dist ? dist.areaScale : null,
      angleErrorDeg: dist ? dist.angleErrorDeg : null,
    };
  };

  const hitCapitalAt = (clientX: number, clientY: number): WorldCapital | null => {
    if (!showCapitals || !stageRef.current) return null;
    const rect = stageRef.current.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    let best: WorldCapital | null = null;
    let bestDist = 11;
    for (const cap of WORLD_CAPITALS) {
      const p = projectToSvg(projectionId, cap.latDeg, cap.lonDeg, opts);
      if (!p.visible) continue;
      const [cx, cy] = toCanvasPx(p);
      const d = Math.hypot(mx - cx, my - cy);
      if (d < bestDist) {
        bestDist = d;
        best = cap;
      }
    }
    return best;
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>): void => {
    if (e.button !== 0) return;
    justDraggedRef.current = false;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startLat: centerLatDeg,
      startLon: centerLonDeg,
      moved: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>): void => {
    const drag = dragRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      if (dist > 5) {
        if (!drag.moved) {
          drag.moved = true;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore synthetic pointer events
          }
          setDragging(true);
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const degPerPx = 180 / Math.max(120, Math.min(rect.width, rect.height));
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        const nextLon = drag.startLon - dx * degPerPx;
        const nextLat = spec.supportsObliqueCenter ? drag.startLat + dy * degPerPx * 0.75 : drag.startLat;
        useProjectionsStore.getState().setCenter(nextLat, nextLon);
        return;
      }
    }
    setHoveredCapital(hitCapitalAt(e.clientX, e.clientY));
    setHover(pointToGeo(e));
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (drag.moved) {
      justDraggedRef.current = true;
      setDragging(false);
    }
  };

  const onSvgClick = (e: React.MouseEvent<SVGSVGElement>): void => {
    if (justDraggedRef.current) {
      justDraggedRef.current = false;
      return;
    }
    const cap = hitCapitalAt(e.clientX, e.clientY);
    if (cap) {
      setSelectedCapital(cap);
      return;
    }
    setSelectedCapital(null);
    if (siteLocked) return;
    const g = pointToGeo(e);
    if (!g) return;
    useObserverStore.getState().setSite({
      latitudeDeg: g.latitudeDeg,
      longitudeDeg: g.longitudeDeg === -180 ? 180 : g.longitudeDeg,
      heightM: location.elevationM,
    });
  };

  // Attach non-passive wheel listener so preventDefault() never triggers passive-listener console errors.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handleWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const currentZoom = useProjectionsStore.getState().zoom;
      useProjectionsStore.getState().setZoom(currentZoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    };
    svg.addEventListener('wheel', handleWheel, { passive: false });
    return () => svg.removeEventListener('wheel', handleWheel);
  }, []);

  const handleUpload = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    try {
      setUploadError(null);
      const buf = await loadCustomMapFile(file, 2048);
      useProjectionsStore.getState().setCustomMap(buf);
    } catch {
      setUploadError(fa ? 'بارگذاری تصویر ناموفق بود. یک تصویر PNG/JPG/WebP معتبر انتخاب کنید.' : 'Could not load image. Choose a valid PNG, JPG, or WebP file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const tzInfo = useMemo(() => standardTimeZoneForLon(location.longitudeDeg), [location.longitudeDeg]);
  const sunPt = projectToSvg(projectionId, sun.latitudeDeg, sun.longitudeDeg, opts);
  const moonPt = projectToSvg(projectionId, moon.latitudeDeg, moon.longitudeDeg, opts);
  const obsPt = projectToSvg(projectionId, location.latitudeDeg, location.longitudeDeg, opts);

  const stereoExample = useMemo(
    () => ({
      sc: stereographicSmallCircleParams(40 * DEG, 30 * DEG, planeOffsetD),
      gc: stereographicGreatCircleParams(40 * DEG, planeOffsetD),
    }),
    [planeOffsetD],
  );

  const visibleSpecs =
    pickerCategory === 'all' ? PROJECTION_SPECS : PROJECTION_SPECS.filter((s) => s.category === pickerCategory);

  const moonSvgPath = (() => {
    const f = Math.max(0, Math.min(1, moonInfo.fraction));
    if (f <= 0.01) return '';
    if (f >= 0.99) return 'M 0 -5 A 5 5 0 1 1 -0.01 -5 Z';
    const rx = 5 * Math.abs(2 * f - 1);
    const rightLit = moonWaxing === 1;
    const outerSweep = rightLit ? 1 : 0;
    const termSweep = f > 0.5 ? (rightLit ? 1 : 0) : rightLit ? 0 : 1;
    return `M 0 -5 A 5 5 0 0 ${outerSweep} 0 5 A ${rx.toFixed(2)} 5 0 0 ${termSweep} 0 -5 Z`;
  })();

  const layerPills: readonly {
    readonly id: string;
    readonly testId: string;
    readonly active: boolean;
    readonly en: string;
    readonly fa: string;
    readonly Icon: typeof Grid3X3;
    readonly toggle: () => void;
  }[] = [
    { id: 'graticule', testId: 'toggle-map-graticule', active: showGraticule, en: 'Graticule', fa: 'شبکه', Icon: Grid3X3, toggle: () => proj.setToggle('showGraticule', !showGraticule) },
    { id: 'tz', testId: 'toggle-map-tz', active: showTimeZones, en: 'Time zones', fa: 'مناطق زمانی', Icon: Clock, toggle: () => proj.setToggle('showTimeZones', !showTimeZones) },
    { id: 'terminator', testId: 'toggle-map-terminator', active: showTerminator, en: 'Day/Night', fa: 'شب و روز', Icon: Moon, toggle: () => useOlympiadOverlayStore.getState().setShowMapTerminator(!showTerminator) },
    { id: 'twilight', testId: 'toggle-map-twilight', active: showTwilight, en: 'Twilight', fa: 'گرگ‌ومیش', Icon: Sunrise, toggle: () => useOlympiadOverlayStore.getState().setShowMapTwilight(!showTwilight) },
    { id: 'capitals', testId: 'toggle-map-capitals', active: showCapitals, en: 'Capitals', fa: 'پایتخت‌ها', Icon: Building2, toggle: () => toggleShowCapitals() },
    { id: 'sun', testId: 'toggle-map-sun', active: showSunMoon, en: 'Sun & Moon', fa: 'خورشید و ماه', Icon: Sun, toggle: () => proj.setToggle('showSunMoon', !showSunMoon) },
    { id: 'qibla', testId: 'toggle-map-qibla', active: showQibla, en: 'Qibla', fa: 'قبله', Icon: Compass, toggle: () => proj.setToggle('showQibla', !showQibla) },
    { id: 'observer', testId: 'toggle-map-observer', active: showObserverPin, en: 'Observer', fa: 'ناظر', Icon: MapPin, toggle: () => proj.setToggle('showObserverPin', !showObserverPin) },
    { id: 'satellite', testId: 'toggle-map-satellite', active: showSatellite, en: 'Satellite', fa: 'ماهواره', Icon: Orbit, toggle: () => proj.setToggle('showSatellite', !showSatellite) },
    { id: 'gc', testId: 'toggle-map-gc-path', active: showGreatCirclePath, en: 'Great circle', fa: 'دایره عظیمه', Icon: Route, toggle: () => useOlympiadOverlayStore.getState().setShowGreatCirclePath(!showGreatCirclePath) },
    { id: 'tissot', testId: 'toggle-map-tissot', active: showTissot, en: "Tissot's indicatrix", fa: 'دوایر تیسو', Icon: Target, toggle: () => proj.setToggle('showTissot', !showTissot) },
    { id: 'circles', testId: 'toggle-map-circles', active: showCirclesDemo, en: 'Circles demo', fa: 'دوایر آزمایشی', Icon: Circle, toggle: () => proj.setToggle('showCirclesDemo', !showCirclesDemo) },
  ];

  const controlsBar = (
    <div className="projections__bar-wrap">
      <div className="projections__bar" data-testid="projections-bar">
        <div className="projections__group">
          <button
            type="button"
            className={`proj-picker-trigger${pickerOpen ? ' is-active' : ''}`}
            data-testid="projection-select"
            data-value={projectionId}
            aria-expanded={pickerOpen}
            aria-haspopup="listbox"
            onClick={() => proj.setPickerOpen(!pickerOpen)}
          >
            <MiniProjGlyph id={projectionId} />
            <span className="proj-picker-trigger__text">
              <strong>{fa ? spec.nameFa : spec.nameEn}</strong>
              <small>{spec.properties.slice(0, 2).map((p) => (fa ? PROPERTY_LABELS[p].fa : PROPERTY_LABELS[p].en)).join(' · ')}</small>
            </span>
            {pickerOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          </button>

          <div className="projections__presets" role="group" aria-label={fa ? 'زاویه دید نقشه' : 'Aspect presets'}>
            <button type="button" className="button button--small" data-testid="aspect-equatorial" onClick={() => proj.setCenter(0, 0)} title={fa ? 'استوایی (۰°, ۰°)' : 'Equatorial (0°, 0°)'}>
              0°
            </button>
            <button type="button" className="button button--small" data-testid="aspect-observer" onClick={() => proj.setCenter(location.latitudeDeg, location.longitudeDeg)} title={fa ? 'مرکز روی ناظر' : 'Center on Observer'}>
              {fa ? 'ناظر' : 'Obs'}
            </button>
            <button type="button" className="button button--small" data-testid="aspect-north" onClick={() => proj.setCenter(90, 0)} title={fa ? 'قطب شمال (+۹۰°)' : 'North Pole (+90°)'}>
              +90°N
            </button>
            <button type="button" className="button button--small" data-testid="aspect-south" onClick={() => proj.setCenter(-90, 0)} title={fa ? 'قطب جنوب (−۹۰°)' : 'South Pole (−90°)'}>
              −90°S
            </button>
            <button type="button" className="button button--small" data-testid="proj-reset-view" onClick={() => proj.resetView()} title={fa ? 'بازنشانی نما' : 'Reset view'} aria-label={fa ? 'بازنشانی نما' : 'Reset view'}>
              <RotateCcw size={12} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </div>

          {projectionId === 'stereographic' && (
            <label className="projections__stereo-offset" title={fa ? 'فاصلهٔ صفحه از نقطهٔ مماس اسطرلاب (d = 0)' : 'Plane offset d (0 = Astrolabe tangent, −1 = Equatorial)'}>
              <span className="num" dir="ltr">{`d=${planeOffsetD.toFixed(2)}`}</span>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                data-testid="stereo-offset-slider"
                value={planeOffsetD}
                onChange={(e) => proj.setPlaneOffsetD(Number(e.target.value))}
              />
            </label>
          )}
        </div>

        <div className="projections__group">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="visually-hidden"
            data-testid="map-upload-input"
            onChange={(e) => void handleUpload(e.target.files?.[0])}
          />
          <button
            type="button"
            className="button button--small"
            data-testid="map-upload-btn"
            onClick={() => fileInputRef.current?.click()}
            title={fa ? 'بارگذاری نقشه دلخواه' : 'Upload custom equirectangular map'}
            aria-label={fa ? 'بارگذاری نقشه دلخواه' : 'Upload custom map'}
          >
            <Upload size={13} strokeWidth={1.7} aria-hidden="true" />
            <span>{customMap ? (fa ? 'تعویض' : 'Replace') : (fa ? 'نقشه' : 'Upload')}</span>
          </button>
          {customMap && (
            <button
              type="button"
              className="button button--small"
              data-testid="map-upload-reset"
              onClick={() => proj.setCustomMap(null)}
              title={fa ? 'بازگشت به نقشهٔ زمین' : 'Reset to Built-in Earth'}
              aria-label={fa ? 'بازگشت به نقشهٔ زمین' : 'Reset to Built-in Earth'}
            >
              <X size={13} strokeWidth={1.7} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="button button--small"
            data-testid="proj-formula-toggle"
            aria-expanded={formulaOpen}
            onClick={() => setFormulaOpen((v) => !v)}
          >
            <span>{fa ? 'فرمول' : 'Formula'}</span>
            {formulaOpen ? <ChevronUp size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="button button--small"
            data-testid="projections-fullscreen-btn"
            aria-pressed={isFocus}
            title={isFocus ? (fa ? 'خروج از تمام‌صفحه' : 'Exit Full Screen') : (fa ? 'تمام‌صفحه' : 'Full Screen')}
            aria-label={isFocus ? (fa ? 'خروج از تمام‌صفحه' : 'Exit Full Screen') : (fa ? 'تمام‌صفحه' : 'Full Screen')}
            onClick={() => setWorkspaceLayout(isFocus ? 'standard' : 'focus')}
          >
            {isFocus ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {pickerOpen && (
        <div className="proj-picker-panel" dir={dir} role="listbox" aria-label={fa ? 'روش‌های تسطیح' : 'Map projections'} data-testid="projection-picker-panel">
          <div className="proj-picker-panel__head">
            <div className="proj-picker-panel__cats" role="group">
              <button type="button" className={`chip${pickerCategory === 'all' ? ' is-active' : ''}`} aria-pressed={pickerCategory === 'all'} onClick={() => setPickerCategory('all')}>
                {fa ? 'همه (۱۱)' : 'All (11)'}
              </button>
              {PROJECTION_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`chip${pickerCategory === cat.id ? ' is-active' : ''}`}
                  aria-pressed={pickerCategory === cat.id}
                  onClick={() => setPickerCategory(cat.id)}
                >
                  {fa ? cat.nameFa : cat.nameEn}
                </button>
              ))}
            </div>
            <button type="button" className="icon-button" aria-label={fa ? 'بستن' : 'Close'} onClick={() => proj.setPickerOpen(false)}>
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <div className="proj-picker-grid">
            {visibleSpecs.map((item) => {
              const selected = item.id === projectionId;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  data-option-value={item.id}
                  data-testid={`proj-card-${item.id}`}
                  className={`proj-card${selected ? ' is-active' : ''}`}
                  onClick={() => proj.setProjectionId(item.id)}
                >
                  <MiniProjGlyph id={item.id} />
                  <span className="proj-card__body">
                    <strong>{fa ? item.nameFa : item.nameEn}</strong>
                    <small>{item.properties.slice(0, 2).map((p) => (fa ? PROPERTY_LABELS[p].fa : PROPERTY_LABELS[p].en)).join(' · ')}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  const formulaDrawer = formulaOpen ? (
    <div className="projections__drawer" data-testid="proj-formula-drawer">
      <div className="projections__drawer-head">
        <strong>{fa ? spec.nameFa : spec.nameEn}</strong>
        <div className="projections__badges">
          {spec.properties.map((prop) => (
            <span key={prop} className="projections__badge">{fa ? PROPERTY_LABELS[prop].fa : PROPERTY_LABELS[prop].en}</span>
          ))}
          {spec.pdfRef && <span className="projections__badge projections__badge--muted">{`PDF ${spec.pdfRef}`}</span>}
        </div>
      </div>
      <div className="projections__eqs num" dir="ltr">
        <span>{`→ ${spec.formula}`}</span>
        <span>{`← ${spec.inverseFormula}`}</span>
      </div>
      <p className="projections__note">{fa ? spec.noteFa : spec.noteEn}</p>
      {projectionId === 'stereographic' && (
        <p className="projections__note num" dir="ltr" data-testid="stereo-circle-params">
          {`Circle (α₀=40°, γ=30°, d=${planeOffsetD.toFixed(2)}): r₀=${stereoExample.sc.r0.toFixed(3)}, D=${stereoExample.sc.D.toFixed(3)} · Great (α₀=40°): r₀=${stereoExample.gc.r0.toFixed(3)}, D=${stereoExample.gc.D.toFixed(3)}`}
        </p>
      )}
    </div>
  ) : null;

  const layerBar = (
    <div className={`proj-layer-bar${isFocus ? '' : ' proj-layer-bar--side'}`} role="toolbar" aria-label={fa ? 'لایه‌های نقشه' : 'Map layers'} data-testid="projections-layer-bar">
      {layerPills.map(({ id, testId, active, en, fa: faLabel, Icon, toggle }) => {
        const label = fa ? faLabel : en;
        return (
          <button
            key={id}
            type="button"
            className={`proj-layer-pill${active ? ' is-active' : ''}`}
            aria-pressed={active}
            aria-label={label}
            title={label}
            data-testid={testId}
            onClick={toggle}
          >
            <Icon size={13} strokeWidth={1.7} aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );

  const extraReadout =
    showTimeZones || showQibla || (showGreatCirclePath && gcInfo) ? (
      <div className={`earthmap__controls-bar${isFocus ? ' earthmap__controls-bar--floating' : ''}`} data-testid="map-extra-readout">
        {showTimeZones && (
          <span className="num" dir="ltr">{`${tzInfo.label} · Meridian ${tzInfo.centralMeridianDeg}° · LMT−UT: ${tzInfo.lmtMinusUtcHours >= 0 ? '+' : ''}${tzInfo.lmtMinusUtcHours.toFixed(2)}h`}</span>
        )}
        {showQibla && qibla && (
          <span className="num" dir="ltr" data-testid="map-qibla-readout">{`Qibla: ${qibla.bearingDeg.toFixed(2)}° (N→E) · ${qibla.distanceKm.toFixed(0)} km`}</span>
        )}
        {showGreatCirclePath && gcInfo && (
          <span className="num" dir="ltr" data-testid="map-gc-readout">
            {`GC: ${gcInfo.greatCircleKm.toFixed(0)} km`}
            {gcInfo.parallelKm !== null ? ` · Parallel: ${gcInfo.parallelKm.toFixed(0)} km · Saved: ${(gcInfo.savedKm ?? 0).toFixed(0)} km` : ''}
            {` · Vertex: ${Math.abs(gcInfo.vertexLatDeg).toFixed(2)}°${gcInfo.vertexLatDeg >= 0 ? 'N' : 'S'}`}
          </span>
        )}
      </div>
    ) : null;

  return (
    <div className={`earthmap projections${isFocus ? ' is-fullscreen-map' : ''}`} data-testid="earth-map">
      <div className="earthmap__map projections__studio">
        {isFocus && controlsBar}
        {isFocus && uploadError && (
          <p className="tool-message tool-message--error" role="alert" data-testid="map-upload-error">
            {uploadError}
          </p>
        )}
        {isFocus && formulaDrawer}

        {/* Stacked High-DPI GPU WebGL map + crisp 2D Canvas vector overlay + exact CTM SVG bridge */}
        <div
          ref={stageRef}
          className="proj-viewport"
          data-testid="proj-viewport"
          data-proj-engine={glAvailable ? 'webgl' : 'canvas2d'}
        >
          <canvas
            ref={glCanvasRef}
            className="proj-gl-canvas"
            data-testid="projection-gl-canvas"
            aria-hidden="true"
            style={{ display: glAvailable ? 'block' : 'none' }}
          />
          <canvas
            ref={overlayCanvasRef}
            className="proj-overlay-canvas"
            data-testid="earth-map-overlay"
            aria-hidden="true"
          />
          <svg
            ref={svgRef}
            viewBox={`${vb.x} ${vb.y} ${vb.width} ${vb.height}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={t('map.ariaLabel')}
            data-testid="earth-map-svg"
            data-projection={projectionId}
            className={`proj-hit-svg${dragging ? ' is-dragging' : ''}`}
            onClick={onSvgClick}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={() => {
              setHover(null);
              setHoveredCapital(null);
            }}
          >
            {!glAvailable && fallbackMapUrl && (
              <image
                href={fallbackMapUrl}
                x={baseVb.x}
                y={baseVb.y}
                width={baseVb.width}
                height={baseVb.height}
                preserveAspectRatio="none"
                data-testid={customMap ? 'custom-map-image' : 'builtin-map-image'}
              />
            )}
            {!glAvailable && fallbackNightUrl && (
              <image
                href={fallbackNightUrl}
                x={baseVb.x}
                y={baseVb.y}
                width={baseVb.width}
                height={baseVb.height}
                preserveAspectRatio="none"
              />
            )}

            {/* Lightweight presence markers for tests & accessibility (visual lines are crisp DPR Canvas) */}
            {showTerminator && <g data-testid="map-terminator" aria-hidden="true" />}
            {showTwilight && <g data-testid="map-twilight" aria-hidden="true" />}
            {showTimeZones && <g data-testid="map-tz-overlay" aria-hidden="true" />}
            {showTissot && <g data-testid="map-tissot" aria-hidden="true" />}
            {showCirclesDemo && <g data-testid="map-circles-demo" aria-hidden="true" />}
            {satOverlays.length > 0 && <g data-testid="map-sat-overlay" aria-hidden="true" />}
            {showQibla && qibla && <g data-testid="map-qibla-overlay" aria-hidden="true" />}
            {showGreatCirclePath && gcInfo && <g data-testid="map-gc-overlay" aria-hidden="true" />}
            {showCapitals && <g data-testid="map-capitals-overlay" aria-hidden="true" />}

            {/* Refined Solar Corona marker */}
            {showSunMoon && sunPt.visible && (
              <g className="earthmap__subpoint earthmap__subpoint--sun" data-testid="subpoint-sun" transform={`translate(${sunPt.x}, ${sunPt.y})`}>
                <circle r={px(10)} fill={appTheme === 'red' ? 'rgba(220,55,40,0.22)' : 'rgba(245,158,11,0.26)'} stroke="none" />
                <circle r={px(5.2)} fill={appTheme === 'red' ? '#ea4b35' : '#f59e0b'} stroke={appTheme === 'red' ? '#ff937b' : '#fef3c7'} strokeWidth={px(1.2)} />
              </g>
            )}

            {/* Refined Shaded Lunar Phase Disc marker */}
            {showSunMoon && moonPt.visible && (
              <g className="earthmap__subpoint earthmap__subpoint--moon" data-testid="subpoint-moon" transform={`translate(${moonPt.x}, ${moonPt.y})`}>
                <circle r={px(5.4)} fill={appTheme === 'red' ? '#360908' : '#1e293b'} stroke={appTheme === 'red' ? '#cc4d3b' : '#cbd5e1'} strokeWidth={px(0.9)} />
                {moonSvgPath && (
                  <g transform={`scale(${px(1).toFixed(4)})`}>
                    <path d={moonSvgPath} fill={appTheme === 'red' ? '#df5d49' : '#f1f5f9'} />
                  </g>
                )}
              </g>
            )}

            {/* Observer crosshair */}
            {showObserverPin &&
              !siteLocked &&
              (equirDefault ? seamDuplicates(location.longitudeDeg).map((x) => ({ x, y: obsPt.y, visible: true })) : [obsPt])
                .filter((pt) => pt.visible)
                .map((pt) => (
                  <g key={`${pt.x.toFixed(2)},${pt.y.toFixed(2)}`} className="earthmap__observer" data-testid="map-observer" data-x={pt.x} data-y={pt.y}>
                    <line x1={pt.x - px(10)} x2={pt.x + px(10)} y1={pt.y} y2={pt.y} />
                    <line x1={pt.x} x2={pt.x} y1={pt.y - px(10)} y2={pt.y + px(10)} />
                    <circle cx={pt.x} cy={pt.y} r={px(4.8)} />
                  </g>
                ))}
          </svg>

          {/* Clickable World Capital Popover */}
          {selectedCapital && (
            <div className="capital-popover" dir={dir} data-testid="capital-popover" role="dialog" aria-label={fa ? selectedCapital.nameFa : selectedCapital.nameEn}>
              <div className="capital-popover__head">
                <strong>{fa ? selectedCapital.nameFa : selectedCapital.nameEn}</strong>
                <button type="button" className="icon-button" aria-label={fa ? 'بستن' : 'Close'} onClick={() => setSelectedCapital(null)}>
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
              <small>{selectedCapital.countryEn}</small>
              <span className="num" dir="ltr">
                {`${selectedCapital.latDeg.toFixed(3)}°, ${selectedCapital.lonDeg.toFixed(3)}° · ${selectedCapital.elevationM} m`}
              </span>
              <button
                type="button"
                className="button button--small button--primary"
                data-testid="capital-set-observer"
                onClick={() => {
                  useObserverStore.getState().setSite({
                    latitudeDeg: selectedCapital.latDeg,
                    longitudeDeg: selectedCapital.lonDeg,
                    heightM: selectedCapital.elevationM,
                  });
                  setSelectedCapital(null);
                }}
              >
                {fa ? 'تنظیم به‌عنوان مکان ناظر' : 'Set as Observer Location'}
              </button>
            </div>
          )}
          {isFocus && extraReadout}
        </div>

        <p className="earthmap__hover" data-testid="map-hover" aria-live="polite">
          {hover ? (
            <bdi dir="ltr" className="num">
              {`${formatCoordinate(hover.latitudeDeg, precision, 2)}°, ${formatCoordinate(hover.longitudeDeg, precision, 2)}° · ${formatDms(hover.latitudeDeg, 'latitude', precision ?? 0)} ${formatDms(hover.longitudeDeg, 'longitude', precision ?? 0)} · (x=${hover.x.toFixed(2)}, y=${hover.y.toFixed(2)})`}
              {hover.areaScale !== null ? ` · dA′/dA=${hover.areaScale.toFixed(2)}` : ''}
              {hover.angleErrorDeg !== null ? ` · Δθ=${hover.angleErrorDeg.toFixed(2)}°` : ''}
            </bdi>
          ) : (
            fa
              ? `کلیک: مکان ناظر · کشیدن: مرکز (${centerLatDeg.toFixed(1)}°, ${centerLonDeg.toFixed(1)}°) · اسکرول: بزرگ‌نمایی`
              : `Click: observer · Drag: recenter (${centerLatDeg.toFixed(1)}°, ${centerLonDeg.toFixed(1)}°) · Wheel: zoom`
          )}
        </p>

        {isFocus && layerBar}
      </div>

      {!isFocus && (
        <aside className="projections-side-panel" data-testid="projections-side-panel" aria-label={fa ? 'کنترل‌های نقشه' : 'Map controls'}>
          <div className="projections-side-panel__section">
            {controlsBar}
            {uploadError && (
              <p className="tool-message tool-message--error" role="alert" data-testid="map-upload-error">
                {uploadError}
              </p>
            )}
            {formulaDrawer}
          </div>
          <div className="projections-side-panel__section">
            <h4 className="projections-side-panel__heading">{fa ? 'لایه‌های نقشه' : 'Map layers'}</h4>
            {layerBar}
            {extraReadout}
          </div>
          <LocationCard />
        </aside>
      )}
    </div>
  );
}
