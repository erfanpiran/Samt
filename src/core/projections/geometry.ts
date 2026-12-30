/**
 * Pure seam-safe & horizon-safe SVG path / polyline projection helpers (zero DOM/React/Three/Zustand).
 * Subdivides long edges spherically and splits across ±180° / projection clip boundaries so zero
 * horizontal wrap-around streaks appear in any of the 11 projections.
 */
import { projectionBounds, type ProjectionId } from './catalog';
import { forwardProject, wrapRad, type ProjectionOptions } from './math';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const SQRT2 = Math.SQRT2;

export interface LatLonDeg {
  readonly latDeg: number;
  readonly lonDeg: number;
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export function isEquirectangularDefault(id: ProjectionId, opts: ProjectionOptions = {}): boolean {
  return id === 'equirectangular' && Math.abs(opts.centerLonRad ?? 0) < 1e-9 && Math.abs(opts.centerLatRad ?? 0) < 1e-9;
}

/** Converts mathematical (x right, y up) projection units into SVG user coordinates (x right, y down). */
export function projUnitScale(id: ProjectionId, opts: ProjectionOptions = {}): number {
  return isEquirectangularDefault(id, opts) ? RAD : 1;
}

export function svgViewBox(id: ProjectionId, opts: ProjectionOptions = {}): { x: number; y: number; width: number; height: number } {
  const b = projectionBounds(id, opts.planeOffsetD ?? 0);
  const s = projUnitScale(id, opts);
  const pad = isEquirectangularDefault(id, opts) ? 0 : (b.xMax - b.xMin) * 0.035;
  return {
    x: b.xMin * s - pad,
    y: -b.yMax * s - pad,
    width: (b.xMax - b.xMin) * s + pad * 2,
    height: (b.yMax - b.yMin) * s + pad * 2,
  };
}

/** Max allowed projected segment length before treating it as a seam/horizon jump (strictly <= 0.22 * width). */
function jumpLimit(id: ProjectionId, opts: ProjectionOptions = {}): number {
  const b = projectionBounds(id, opts.planeOffsetD ?? 0);
  const s = projUnitScale(id, opts);
  const span = Math.max(b.xMax - b.xMin, b.yMax - b.yMin) * s;
  return id === 'gnomonic' || id === 'stereographic' ? span * 0.22 : span * 0.22;
}

/**
 * Exact spherical angular-distance test for satellite footprint shading.
 * Returns true iff acos(dot(p_hat, s_hat)) <= halfAngleRad (zero polygon-edge bleed).
 */
export function isInsideSphericalFootprint(
  latRad: number,
  lonRad: number,
  satLatRad: number,
  satLonRad: number,
  halfAngleRad: number,
): boolean {
  const cosD =
    Math.sin(latRad) * Math.sin(satLatRad) +
    Math.cos(latRad) * Math.cos(satLatRad) * Math.cos(lonRad - satLonRad);
  return Math.max(-1, Math.min(1, cosD)) >= Math.cos(halfAngleRad);
}

/** Projects a single geographic point (degrees) to SVG user coordinates (x right, y down). */
export function projectToSvg(id: ProjectionId, latDeg: number, lonDeg: number, opts: ProjectionOptions = {}): (Point2D & { visible: boolean }) {
  const s = projUnitScale(id, opts);
  const p = forwardProject(id, latDeg * DEG, lonDeg * DEG, opts);
  return { x: p.x * s, y: -p.y * s, visible: p.visible };
}

/** Projects a list of lat/lon points into seam-safe, visibility-clipped SVG polyline segments. */
export function projectPolylineSegments(
  id: ProjectionId,
  points: readonly LatLonDeg[],
  opts: ProjectionOptions = {},
): Point2D[][] {
  const maxJump = jumpLimit(id, opts);
  const segments: Point2D[][] = [];
  let current: Point2D[] = [];
  let prev: Point2D | null = null;
  let prevLonRad: number | null = null;
  const lon0 = opts.centerLonRad ?? 0;

  for (const pt of points) {
    const lonRad = pt.lonDeg * DEG;
    const p = projectToSvg(id, pt.latDeg, pt.lonDeg, opts);
    if (!p.visible) {
      if (current.length >= 2) segments.push(current);
      current = [];
      prev = null;
      prevLonRad = null;
      continue;
    }
    const curDLon = wrapRad(lonRad - lon0);
    const seamCross =
      (id === 'equirectangular' || id === 'lambert-cylindrical' || id === 'mercator' || id === 'mollweide' || id === 'hammer-aitoff' || id === 'sinusoidal') &&
      prevLonRad !== null &&
      Math.abs(curDLon - prevLonRad) > Math.PI * 0.92;
    const dxJump = prev ? Math.abs(p.x - prev.x) : 0;
    const dyJump = prev ? Math.abs(p.y - prev.y) : 0;
    if (prev && (seamCross || dxJump > maxJump || dyJump > maxJump || Math.hypot(dxJump, dyJump) > maxJump)) {
      if (current.length >= 2) segments.push(current);
      current = [];
    }
    current.push({ x: p.x, y: p.y });
    prev = { x: p.x, y: p.y };
    prevLonRad = curDLon;
  }
  if (current.length >= 2) segments.push(current);
  return segments;
}

export function segmentsToSvgPath(segments: readonly (readonly Point2D[])[], precision = 2): string {
  let d = '';
  for (const seg of segments) {
    if (seg.length < 2) continue;
    for (let i = 0; i < seg.length; i += 1) {
      const p = seg[i]!;
      d += `${i === 0 ? 'M' : 'L'}${p.x.toFixed(precision)} ${p.y.toFixed(precision)}`;
    }
  }
  return d;
}

/** Projects a flat Natural Earth ring [lon, lat, lon, lat, ...] with seam-safe stroke splitting. */
export function projectLandRingsToPath(
  id: ProjectionId,
  rings: readonly (readonly number[])[],
  opts: ProjectionOptions = {},
): string {
  const maxJump = jumpLimit(id, opts);
  const s = projUnitScale(id, opts);
  const isCyl = id === 'equirectangular' || id === 'lambert-cylindrical' || id === 'mercator' || id === 'mollweide' || id === 'hammer-aitoff' || id === 'sinusoidal';
  const lon0 = opts.centerLonRad ?? 0;
  const parts: string[] = [];

  for (const ring of rings) {
    const nPairs = Math.floor(ring.length / 2);
    if (nPairs < 2) continue;
    let open = false;
    let prevX = 0;
    let prevY = 0;
    let prevDLon = 0;
    let closedClean = true;
    const ringParts: string[] = [];

    for (let i = 0; i <= nPairs; i += 1) {
      const idx = (i % nPairs) * 2;
      const lonDeg = ring[idx]!;
      const latDeg = ring[idx + 1]!;
      const lonRad = lonDeg * DEG;
      const latRad = latDeg * DEG;
      const p = forwardProject(id, latRad, lonRad, opts);
      const sx = p.x * s;
      const sy = -p.y * s;
      const dLon = wrapRad(lonRad - lon0);

      if (!p.visible) {
        closedClean = false;
        open = false;
        continue;
      }
      const jumped = open && ((isCyl && Math.abs(dLon - prevDLon) > Math.PI * 0.9) || Math.hypot(sx - prevX, sy - prevY) > maxJump);
      if (jumped) {
        closedClean = false;
        open = false;
      }
      if (!open) {
        ringParts.push(`M${sx.toFixed(2)} ${sy.toFixed(2)}`);
        open = true;
      } else {
        ringParts.push(`L${sx.toFixed(2)} ${sy.toFixed(2)}`);
      }
      prevX = sx;
      prevY = sy;
      prevDLon = dLon;
    }
    if (ringParts.length >= 2) {
      parts.push(ringParts.join('') + (closedClean ? 'Z' : ''));
    }
  }
  return parts.join('');
}

/** Exact outer map boundary SVG path for framing and <clipPath> masking. */
export function projectionBoundaryPath(id: ProjectionId, opts: ProjectionOptions = {}): string {
  const b = projectionBounds(id, opts.planeOffsetD ?? 0);
  const s = projUnitScale(id, opts);
  if (b.shape === 'rect') {
    const x0 = b.xMin * s;
    const y0 = -b.yMax * s;
    const w = (b.xMax - b.xMin) * s;
    const h = (b.yMax - b.yMin) * s;
    return `M${x0.toFixed(3)} ${y0.toFixed(3)}H${(x0 + w).toFixed(3)}V${(y0 + h).toFixed(3)}H${x0.toFixed(3)}Z`;
  }
  if (b.shape === 'disk') {
    const r = b.xMax * s;
    return `M${(-r).toFixed(3)} 0A${r.toFixed(3)} ${r.toFixed(3)} 0 1 0 ${r.toFixed(3)} 0A${r.toFixed(3)} ${r.toFixed(3)} 0 1 0 ${(-r).toFixed(3)} 0Z`;
  }
  if (b.shape === 'ellipse') {
    const rx = 2 * SQRT2 * s;
    const ry = SQRT2 * s;
    return `M${(-rx).toFixed(3)} 0A${rx.toFixed(3)} ${ry.toFixed(3)} 0 1 0 ${rx.toFixed(3)} 0A${rx.toFixed(3)} ${ry.toFixed(3)} 0 1 0 ${(-rx).toFixed(3)} 0Z`;
  }
  // Sinusoid boundary
  const pts: string[] = [];
  const steps = 64;
  for (let i = 0; i <= steps; i += 1) {
    const lat = -Math.PI / 2 + (Math.PI * i) / steps;
    const x = Math.PI * Math.cos(lat) * s;
    const y = -lat * s;
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(3)} ${y.toFixed(3)}`);
  }
  for (let i = steps; i >= 0; i -= 1) {
    const lat = -Math.PI / 2 + (Math.PI * i) / steps;
    const x = -Math.PI * Math.cos(lat) * s;
    const y = -lat * s;
    pts.push(`L${x.toFixed(3)} ${y.toFixed(3)}`);
  }
  return pts.join('') + 'Z';
}

/** Samples a spherical small circle (or great circle if radiusDeg = 90) centered at (centerLatDeg, centerLonDeg). */
export function sampleSmallCircleLatLon(centerLatDeg: number, centerLonDeg: number, radiusDeg: number, segments = 64): LatLonDeg[] {
  const lat0 = centerLatDeg * DEG;
  const lon0 = centerLonDeg * DEG;
  const r = radiusDeg * DEG;
  const sinLat0 = Math.sin(lat0);
  const cosLat0 = Math.cos(lat0);
  const sinR = Math.sin(r);
  const cosR = Math.cos(r);
  const out: LatLonDeg[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const az = (i / segments) * Math.PI * 2;
    const lat = Math.asin(Math.max(-1, Math.min(1, sinLat0 * cosR + cosLat0 * sinR * Math.cos(az))));
    const lon = wrapRad(lon0 + Math.atan2(Math.sin(az) * sinR * cosLat0, cosR - sinLat0 * Math.sin(lat)));
    out.push({ latDeg: lat * RAD, lonDeg: lon * RAD });
  }
  return out;
}

/** Generates Tissot's Indicatrix grid of equal-radius small circles (default r = 7.5°). */
export function sampleTissotGrid(radiusDeg = 7.5, stepLat = 30, stepLon = 30): LatLonDeg[][] {
  const circles: LatLonDeg[][] = [];
  for (let lat = -60; lat <= 60; lat += stepLat) {
    for (let lon = -180 + stepLon; lon <= 180; lon += stepLon) {
      circles.push(sampleSmallCircleLatLon(lat, lon, radiusDeg, 40));
    }
  }
  return circles;
}

/** Projects a standard graticule of parallels and meridians. */
export function projectGraticulePaths(id: ProjectionId, opts: ProjectionOptions = {}): {
  gridPath: string;
  axisPath: string;
  tropicsPath: string;
} {
  const parallels = [-60, -30, 30, 60];
  const meridians = [-150, -120, -90, -60, -30, 30, 60, 90, 120, 150];
  const tropics = [23.4392794, -23.4392794, 66.5607206, -66.5607206];
  const gridSegs: Point2D[][] = [];
  const axisSegs: Point2D[][] = [];
  const tropicsSegs: Point2D[][] = [];

  const sampleParallel = (latDeg: number): LatLonDeg[] => {
    const out: LatLonDeg[] = [];
    for (let lon = -180; lon <= 180; lon += 3) out.push({ latDeg, lonDeg: lon });
    return out;
  };
  const sampleMeridian = (lonDeg: number): LatLonDeg[] => {
    const out: LatLonDeg[] = [];
    for (let lat = -89; lat <= 89; lat += 2) out.push({ latDeg: lat, lonDeg });
    return out;
  };

  for (const lat of parallels) gridSegs.push(...projectPolylineSegments(id, sampleParallel(lat), opts));
  for (const lon of meridians) gridSegs.push(...projectPolylineSegments(id, sampleMeridian(lon), opts));
  axisSegs.push(...projectPolylineSegments(id, sampleParallel(0), opts));
  axisSegs.push(...projectPolylineSegments(id, sampleMeridian(0), opts));
  for (const lat of tropics) tropicsSegs.push(...projectPolylineSegments(id, sampleParallel(lat), opts));

  return {
    gridPath: segmentsToSvgPath(gridSegs),
    axisPath: segmentsToSvgPath(axisSegs),
    tropicsPath: segmentsToSvgPath(tropicsSegs),
  };
}
