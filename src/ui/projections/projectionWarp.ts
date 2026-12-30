import type { ProjectionId } from '../../core/projections/catalog';
import { inverseProject, type ProjectionOptions } from '../../core/projections/math';
import { svgViewBox, projUnitScale } from '../../core/projections/geometry';

import worldLakes from '../assets/world-lakes.json';
import worldAtlas50m from '../assets/world-atlas-50m.json';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export interface EquirectangularBuffer {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
  readonly name: string;
}

/** Explicit longitude wrap into [-180, 180) for seam-safe equirectangular sampling. */
export function wrapLonDeg180(lonDeg: number): number {
  return ((((lonDeg + 180) % 360) + 360) % 360) - 180;
}

/** Decodes a user-selected local image file into a capped equirectangular pixel buffer (100% offline, CSP-safe). */
export function loadCustomMapFile(file: File, maxWidth = 1024): Promise<EquirectangularBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const w = Math.max(2, Math.min(maxWidth, img.naturalWidth || maxWidth));
        const h = Math.max(1, Math.round((w * (img.naturalHeight || w / 2)) / (img.naturalWidth || w)));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        resolve({ width: w, height: h, data: imageData.data, name: file.name });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function worldPalette(themeMode: 'light' | 'dark' | 'red') {
  if (themeMode === 'red') {
    // Strictly obeys R >= 2*G and R >= 2*B ClearType invariant for night observing.
    return {
      oceanDeep: '#120202',
      oceanMid: '#1a0403',
      oceanShallow: '#240504',
      oceanShelf: 'rgba(130, 28, 20, 0.24)',
      landEq: '#5a130d',
      landArid: '#6e1a12',
      landTemp: '#52110c',
      landPolar: '#7a1f16',
      coast: '#b83526',
      border: 'rgba(202, 72, 54, 0.42)',
      lakeRim: '#992a1e',
    };
  }
  if (themeMode === 'dark') {
    return {
      oceanDeep: '#08182a',
      oceanMid: '#0d2540',
      oceanShallow: '#14385b',
      oceanShelf: 'rgba(72, 138, 186, 0.22)',
      landEq: '#20453c',
      landArid: '#454332',
      landTemp: '#29483e',
      landPolar: '#4c6573',
      coast: '#7ab4c7',
      border: 'rgba(182, 210, 224, 0.32)',
      lakeRim: '#5c93ab',
    };
  }
  return {
    oceanDeep: '#6fa4d0',
    oceanMid: '#88bbe2',
    oceanShallow: '#a9d0ed',
    oceanShelf: 'rgba(220, 240, 252, 0.55)',
    landEq: '#bed8a8',
    landArid: '#e6d9b6',
    landTemp: '#d1e0bf',
    landPolar: '#eef4f7',
    coast: '#3c6a88',
    border: 'rgba(74, 88, 76, 0.34)',
    lakeRim: '#487997',
  };
}

/** Decodes a delta-encoded integer coordinate ring `[x0, y0, dx1, dy1, ...]` into flat `[lon, lat, ...]` degrees. */
export function decodeDeltaRing(encoded: readonly number[], scale: number): number[] {
  const n = Math.floor(encoded.length / 2);
  const out = new Array<number>(n * 2);
  let x = 0;
  let y = 0;
  for (let i = 0; i < n; i += 1) {
    if (i === 0) {
      x = encoded[0]!;
      y = encoded[1]!;
    } else {
      x += encoded[i * 2]!;
      y += encoded[i * 2 + 1]!;
    }
    out[i * 2] = x / scale;
    out[i * 2 + 1] = y / scale;
  }
  return out;
}

interface DecodedAtlas50m {
  readonly land: readonly (readonly (readonly number[])[])[];
  readonly lakes: readonly (readonly (readonly number[])[])[];
  readonly borders: readonly (readonly number[])[];
}

let decodedAtlas50mCache: DecodedAtlas50m | null = null;
function getDecodedAtlas50m(): DecodedAtlas50m {
  if (decodedAtlas50mCache) return decodedAtlas50mCache;
  const s = worldAtlas50m.scale;
  decodedAtlas50mCache = {
    land: worldAtlas50m.land.map((poly) => poly.map((ring) => decodeDeltaRing(ring, s))),
    lakes: worldAtlas50m.lakes.map((poly) => poly.map((ring) => decodeDeltaRing(ring, s))),
    borders: worldAtlas50m.borders.map((line) => decodeDeltaRing(line, s)),
  };
  return decodedAtlas50mCache;
}

/**
 * Renders the high-detail Natural Earth 1:50m atlas (1,420 land polygons, Caspian Sea hole,
 * 412 inland lakes preserving 53 island holes via even-odd fill, 393 country borders, and a
 * subtle bathymetric coastal shelf halo) ONCE per theme onto a 4096×2048 (or 2048×1024) canvas.
 */
export function buildBuiltinWorldAtlas50mCanvas(
  themeMode: 'light' | 'dark' | 'red',
  width = 4096,
  height = 2048,
): HTMLCanvasElement | null {
  const key = `atlas50m|${themeMode}|${width}x${height}|v1`;
  const cached = builtinCanvasCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const pal = worldPalette(themeMode);
  const atlas = getDecodedAtlas50m();
  const lonToX = (lonDeg: number) => ((lonDeg + 180) / 360) * width;
  const latToY = (latDeg: number) => ((90 - latDeg) / 180) * height;

  // Bathymetric ocean gradient (reused verbatim to carve inland seas & lakes).
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0, pal.oceanDeep);
  oceanGrad.addColorStop(0.18, pal.oceanMid);
  oceanGrad.addColorStop(0.5, pal.oceanShallow);
  oceanGrad.addColorStop(0.82, pal.oceanMid);
  oceanGrad.addColorStop(1, pal.oceanDeep);
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle multi-stop latitude terrain palette (clean contrast for vector overlays).
  const landGrad = ctx.createLinearGradient(0, 0, 0, height);
  landGrad.addColorStop(0, pal.landPolar);
  landGrad.addColorStop(0.12, pal.landTemp);
  landGrad.addColorStop(0.24, pal.landTemp);
  landGrad.addColorStop(0.34, pal.landArid);
  landGrad.addColorStop(0.5, pal.landEq);
  landGrad.addColorStop(0.64, pal.landArid);
  landGrad.addColorStop(0.76, pal.landTemp);
  landGrad.addColorStop(0.88, pal.landPolar);
  landGrad.addColorStop(1, pal.landPolar);

  const appendRingSubpath = (ring: readonly number[], shiftLon: number, closeToSouthPole: boolean) => {
    const nPairs = Math.floor(ring.length / 2);
    if (nPairs < 3) return;
    let prevLon = ring[0]!;
    let unwrapped = prevLon + shiftLon;
    ctx.moveTo(lonToX(unwrapped), latToY(ring[1]!));
    for (let i = 1; i < nPairs; i += 1) {
      const lon = ring[i * 2]!;
      const lat = ring[i * 2 + 1]!;
      let delta = lon - prevLon;
      if (delta > 180) delta -= 360;
      else if (delta < -180) delta += 360;
      unwrapped += delta;
      prevLon = lon;
      ctx.lineTo(lonToX(unwrapped), latToY(lat));
    }
    if (closeToSouthPole) {
      ctx.lineTo(lonToX(unwrapped), height);
      ctx.lineTo(lonToX(ring[0]! + shiftLon), height);
    }
    ctx.closePath();
  };

  const ringBounds = (ring: readonly number[]) => {
    const nPairs = Math.floor(ring.length / 2);
    let maxLat = -90;
    let minLon = 180;
    let maxLon = -180;
    let wraps = false;
    let prevLon = ring[0] ?? 0;
    for (let i = 0; i < nPairs; i += 1) {
      const lon = ring[i * 2]!;
      const lat = ring[i * 2 + 1]!;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (i > 0 && Math.abs(lon - prevLon) > 180) wraps = true;
      prevLon = lon;
    }
    return { maxLat, minLon, maxLon, wraps };
  };

  const paintPoly = (
    poly: readonly (readonly number[])[],
    mode: 'fill' | 'stroke' | 'shelf',
    allowAntarctica: boolean,
  ) => {
    const outer = poly[0]!;
    const b = ringBounds(outer);
    const isAntarctica = allowAntarctica && b.maxLat < -60 && b.maxLon - b.minLon > 180;
    const shifts = [0];
    if (b.wraps || b.maxLon > 175) shifts.push(-360);
    if (b.wraps || b.minLon < -175) shifts.push(360);
    for (const sh of shifts) {
      ctx.beginPath();
      appendRingSubpath(outer, sh, isAntarctica);
      for (let h = 1; h < poly.length; h += 1) appendRingSubpath(poly[h]!, sh, false);
      if (mode === 'fill') ctx.fill('evenodd');
      else ctx.stroke();
    }
  };

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Pass 0: Subtle continental coastal shelf halo around landmasses (crisp bathymetric feel).
  ctx.strokeStyle = pal.oceanShelf;
  ctx.lineWidth = Math.max(3, width / 520);
  for (const poly of atlas.land) paintPoly(poly, 'shelf', true);

  // Pass 1: Landmasses (with even-odd cutouts so the Caspian Sea hole stays transparent to ocean!).
  ctx.fillStyle = landGrad;
  for (const poly of atlas.land) paintPoly(poly, 'fill', true);

  // Guarantee Antarctica reaches the southern border cleanly.
  ctx.fillStyle = pal.landPolar;
  ctx.fillRect(0, height - Math.max(4, Math.round(height * 0.01)), width, Math.max(4, Math.round(height * 0.01)));

  // Pass 2: 412 Natural Earth 1:50m inland lakes (with even-odd rule preserving 53 lake islands!).
  ctx.fillStyle = oceanGrad;
  for (const lake of atlas.lakes) paintPoly(lake, 'fill', false);

  // Pass 3: Subtle international country borders inside land.
  ctx.save();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = Math.max(0.75, width / 3200);
  for (const line of atlas.borders) {
    const nPairs = Math.floor(line.length / 2);
    if (nPairs < 2) continue;
    ctx.beginPath();
    let prevLon = line[0]!;
    ctx.moveTo(lonToX(prevLon), latToY(line[1]!));
    for (let i = 1; i < nPairs; i += 1) {
      const lon = line[i * 2]!;
      const lat = line[i * 2 + 1]!;
      if (Math.abs(lon - prevLon) > 180) ctx.moveTo(lonToX(lon), latToY(lat));
      else ctx.lineTo(lonToX(lon), latToY(lat));
      prevLon = lon;
    }
    ctx.stroke();
  }
  ctx.restore();

  // Pass 4: Crisp thin anti-aliased coastlines & lake rims on top.
  ctx.strokeStyle = pal.coast;
  ctx.lineWidth = Math.max(0.9, width / 2600);
  for (const poly of atlas.land) paintPoly(poly, 'stroke', true);

  ctx.strokeStyle = pal.lakeRim;
  ctx.lineWidth = Math.max(0.75, width / 3100);
  for (const lake of atlas.lakes) paintPoly(lake, 'stroke', false);

  builtinCanvasCache.set(key, canvas);
  return canvas;
}

/** Software fallback renderer for the Natural Earth 1:50m atlas when WebGL is unavailable. */
export function renderWarpedBuiltinAtlas50m(
  id: ProjectionId,
  opts: ProjectionOptions,
  themeMode: 'light' | 'dark' | 'red',
  targetWidth = 720,
): string | null {
  const key = `atlas50m|${themeMode}|${id}|${((opts.centerLatRad ?? 0) * RAD).toFixed(1)}|${((opts.centerLonRad ?? 0) * RAD).toFixed(1)}|${(opts.planeOffsetD ?? 0).toFixed(2)}|${targetWidth}`;
  const hit = warpedWorldCache.get(key);
  if (hit) return hit;
  const bufKey = `atlas50m|${themeMode}|2048x1024`;
  let buf = builtinBufferCache.get(bufKey);
  if (!buf) {
    const canvas = buildBuiltinWorldAtlas50mCanvas(themeMode, 2048, 1024);
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return null;
    const imageData = ctx.getImageData(0, 0, 2048, 1024);
    buf = { width: 2048, height: 1024, data: imageData.data, name: `atlas50m-${themeMode}` };
    builtinBufferCache.set(bufKey, buf);
  }
  const url = renderWarpedCustomMap(buf, id, opts, targetWidth);
  if (url) {
    if (warpedWorldCache.size > 36) {
      const oldest = warpedWorldCache.keys().next().value;
      if (oldest) warpedWorldCache.delete(oldest);
    }
    warpedWorldCache.set(key, url);
  }
  return url;
}

function ringSignedArea(ring: readonly number[]): number {
  const nPairs = Math.floor(ring.length / 2);
  let area = 0;
  for (let i = 0; i < nPairs; i += 1) {
    const j = (i + 1) % nPairs;
    const x1 = ring[i * 2]!;
    const y1 = ring[i * 2 + 1]!;
    const x2 = ring[j * 2]!;
    const y2 = ring[j * 2 + 1]!;
    area += x1 * y2 - x2 * y1;
  }
  return area * 0.5;
}

const builtinBufferCache = new Map<string, EquirectangularBuffer>();
const builtinCanvasCache = new Map<string, HTMLCanvasElement>();

/**
 * Renders the built-in high-res 2048x1024 colored Natural Earth equirectangular map ONCE per theme
 * onto an offscreen canvas (for zero-copy WebGL texture upload + 2D fallback).
 *
 * CRITICAL geographic accuracy fix:
 *  - Natural Earth `world-land-110m.json` stores outer landmasses CW (signedArea < 0) and inland
 *    sea holes (notably the Caspian Sea, ring #113) CCW (signedArea > 0).
 *  - We draw outer land rings FIRST with subtle latitude-based cartographic shading, THEN repaint
 *    every CCW hole ring AND curated major inland lakes (`world-lakes.json`) with the EXACT ocean
 *    bathymetry gradient so the Caspian Sea, Black Sea, Mediterranean, Red Sea, Persian Gulf,
 *    Great Lakes, Aral Sea, Lake Victoria, Baikal, etc. ALWAYS render unmistakably water blue.
 */
export function buildBuiltinWorldMapCanvas(
  rings: readonly (readonly number[])[],
  themeMode: 'light' | 'dark' | 'red',
  width = 2048,
  height = 1024,
): HTMLCanvasElement | null {
  const key = `${themeMode}|${width}x${height}|${rings.length}|v2`;
  const cached = builtinCanvasCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const pal = worldPalette(themeMode);

  // Rich bathymetric ocean gradient (also reused verbatim to punch out inland seas/lakes!)
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0, pal.oceanDeep);
  oceanGrad.addColorStop(0.18, pal.oceanMid);
  oceanGrad.addColorStop(0.5, pal.oceanShallow);
  oceanGrad.addColorStop(0.82, pal.oceanMid);
  oceanGrad.addColorStop(1, pal.oceanDeep);
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle latitude-graded terrain fill for outer continents
  const landGrad = ctx.createLinearGradient(0, 0, 0, height);
  landGrad.addColorStop(0, pal.landPolar);
  landGrad.addColorStop(0.14, pal.landTemp);
  landGrad.addColorStop(0.32, pal.landArid);
  landGrad.addColorStop(0.5, pal.landEq);
  landGrad.addColorStop(0.68, pal.landArid);
  landGrad.addColorStop(0.84, pal.landTemp);
  landGrad.addColorStop(1, pal.landPolar);

  const lonToX = (lonDeg: number) => ((lonDeg + 180) / 360) * width;
  const latToY = (latDeg: number) => ((90 - latDeg) / 180) * height;

  const traceRing = (ring: readonly number[], shiftLon: number, isAntarctica: boolean) => {
    const nPairs = Math.floor(ring.length / 2);
    if (nPairs < 3) return;
    ctx.beginPath();
    let prevLon = ring[0]!;
    let unwrapped = prevLon + shiftLon;
    ctx.moveTo(lonToX(unwrapped), latToY(ring[1]!));
    for (let i = 1; i < nPairs; i += 1) {
      const lon = ring[i * 2]!;
      const lat = ring[i * 2 + 1]!;
      let delta = lon - prevLon;
      if (delta > 180) delta -= 360;
      else if (delta < -180) delta += 360;
      unwrapped += delta;
      prevLon = lon;
      ctx.lineTo(lonToX(unwrapped), latToY(lat));
    }
    if (isAntarctica) {
      ctx.lineTo(lonToX(unwrapped), height);
      ctx.lineTo(lonToX(ring[0]! + shiftLon), height);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };

  const paintRingWithWrap = (ring: readonly number[], allowAntarctica: boolean) => {
    const nPairs = Math.floor(ring.length / 2);
    if (nPairs < 3) return;
    let maxLat = -90;
    let minLon = 180;
    let maxLon = -180;
    let wraps = false;
    let prevLon = ring[0]!;
    for (let i = 0; i < nPairs; i += 1) {
      const lon = ring[i * 2]!;
      const lat = ring[i * 2 + 1]!;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (i > 0 && Math.abs(lon - prevLon) > 180) wraps = true;
      prevLon = lon;
    }
    const isAntarctica = allowAntarctica && maxLat < -60 && maxLon - minLon > 180;
    traceRing(ring, 0, isAntarctica);
    if (wraps || maxLon > 175) traceRing(ring, -360, isAntarctica);
    if (wraps || minLon < -175) traceRing(ring, 360, isAntarctica);
  };

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const outerRings: (readonly number[])[] = [];
  const holeRings: (readonly number[])[] = [];
  for (const ring of rings) {
    if (ringSignedArea(ring) > 0) holeRings.push(ring);
    else outerRings.push(ring);
  }

  // Pass 1: Outer land masses
  ctx.fillStyle = landGrad;
  ctx.strokeStyle = pal.coast;
  ctx.lineWidth = Math.max(1.0, width / 1100);
  for (const ring of outerRings) paintRingWithWrap(ring, true);

  if (outerRings.length > 0) {
    ctx.fillStyle = pal.landPolar;
    ctx.fillRect(0, height - Math.max(4, Math.round(height * 0.015)), width, Math.max(4, Math.round(height * 0.015)));
  }

  // Pass 2: Cut out CCW inland sea holes (Caspian Sea!) + curated major inland lakes in water blue
  ctx.fillStyle = oceanGrad;
  ctx.strokeStyle = pal.lakeRim;
  ctx.lineWidth = Math.max(0.8, width / 1500);
  for (const ring of holeRings) paintRingWithWrap(ring, false);
  for (const ring of worldLakes.rings) paintRingWithWrap(ring, false);

  builtinCanvasCache.set(key, canvas);
  return canvas;
}

/** Converts an EquirectangularBuffer to an offscreen canvas for GPU upload. */
export function bufferToCanvas(buf: EquirectangularBuffer): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = buf.width;
  c.height = buf.height;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(buf.data), buf.width, buf.height), 0, 0);
  return c;
}

/**
 * Renders the built-in colored Natural Earth equirectangular raster ONCE per theme onto an offscreen canvas.
 */
export function buildBuiltinWorldMapBuffer(
  rings: readonly (readonly number[])[],
  themeMode: 'light' | 'dark' | 'red',
  width = 1024,
  height = 512,
): EquirectangularBuffer | null {
  const key = `${themeMode}|${width}x${height}|${rings.length}`;
  const cached = builtinBufferCache.get(key);
  if (cached) return cached;
  const canvas = buildBuiltinWorldMapCanvas(rings, themeMode, width, height);
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return null;
  const imageData = ctx.getImageData(0, 0, width, height);
  const buf: EquirectangularBuffer = { width, height, data: imageData.data, name: `builtin-${themeMode}` };
  builtinBufferCache.set(key, buf);
  return buf;
}

function sampleBilinear(buf: EquirectangularBuffer, latRad: number, lonRad: number): [number, number, number, number] {
  const { width, height, data } = buf;
  // Exact antimeridian longitude wrapping [-180, 180) -> [0, width)
  const wrappedLonDeg = wrapLonDeg180(lonRad * RAD);
  const u = (wrappedLonDeg + 180) / 360;
  // Latitude [+π/2, -π/2] → [0, height - 1]
  const v = Math.max(0, Math.min(1, 0.5 - latRad / Math.PI));
  const fx = u * width;
  const fy = v * (height - 1);
  const x0 = ((Math.floor(fx) % width) + width) % width;
  const x1 = (x0 + 1) % width;
  const y0 = Math.max(0, Math.min(height - 1, Math.floor(fy)));
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = fx - Math.floor(fx);
  const ty = fy - y0;

  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;
  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;

  return [
    data[i00]! * w00 + data[i10]! * w10 + data[i01]! * w01 + data[i11]! * w11,
    data[i00 + 1]! * w00 + data[i10 + 1]! * w10 + data[i01 + 1]! * w01 + data[i11 + 1]! * w11,
    data[i00 + 2]! * w00 + data[i10 + 2]! * w10 + data[i01 + 2]! * w01 + data[i11 + 2]! * w11,
    data[i00 + 3]! * w00 + data[i10 + 3]! * w10 + data[i01 + 3]! * w01 + data[i11 + 3]! * w11,
  ];
}

let sharedCanvas: HTMLCanvasElement | null = null;
function getScratchCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!sharedCanvas) sharedCanvas = document.createElement('canvas');
  sharedCanvas.width = width;
  sharedCanvas.height = height;
  return sharedCanvas;
}

/**
 * Renders an equirectangular pixel buffer warped into ANY of the 11 projections via
 * exact inverse pixel mapping + bilinear interpolation, explicitly clearing pixels outside the domain (alpha=0).
 */
export function renderWarpedCustomMap(
  buffer: EquirectangularBuffer,
  id: ProjectionId,
  opts: ProjectionOptions,
  targetWidth = 640,
): string | null {
  const vb = svgViewBox(id, opts);
  const s = projUnitScale(id, opts);
  const aspect = vb.height > 0 ? vb.width / vb.height : 2;
  const w = Math.max(64, Math.min(960, Math.round(targetWidth)));
  const h = Math.max(32, Math.min(720, Math.round(w / Math.max(0.4, Math.min(4, aspect)))));
  const canvas = getScratchCanvas(w, h);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const out = ctx.createImageData(w, h);
  const dst = out.data;

  for (let py = 0; py < h; py += 1) {
    const svgY = vb.y + ((py + 0.5) / h) * vb.height;
    const mathY = -svgY / s;
    for (let px = 0; px < w; px += 1) {
      const svgX = vb.x + ((px + 0.5) / w) * vb.width;
      const mathX = svgX / s;
      const geo = inverseProject(id, mathX, mathY, opts);
      if (!geo || !Number.isFinite(geo.latRad) || !Number.isFinite(geo.lonRad)) continue;
      const [r, g, b, a] = sampleBilinear(buffer, geo.latRad, geo.lonRad);
      const off = (py * w + px) * 4;
      dst[off] = r;
      dst[off + 1] = g;
      dst[off + 2] = b;
      dst[off + 3] = a;
    }
  }
  ctx.putImageData(out, 0, 0);
  return canvas.toDataURL('image/png');
}

const warpedWorldCache = new Map<string, string>();

/**
 * Cached inverse-warped built-in world map renderer: produces artifact-free full-color PNG data URLs
 * across all 11 projections and oblique/polar centers with zero inverted land/sea fills.
 */
export function renderWarpedBuiltinWorldMap(
  rings: readonly (readonly number[])[],
  id: ProjectionId,
  opts: ProjectionOptions,
  themeMode: 'light' | 'dark' | 'red',
  targetWidth = 680,
): string | null {
  const key = `${themeMode}|${id}|${((opts.centerLatRad ?? 0) * RAD).toFixed(1)}|${((opts.centerLonRad ?? 0) * RAD).toFixed(1)}|${(opts.planeOffsetD ?? 0).toFixed(2)}|${targetWidth}`;
  const hit = warpedWorldCache.get(key);
  if (hit) return hit;
  const buf = buildBuiltinWorldMapBuffer(rings, themeMode);
  if (!buf) return null;
  const url = renderWarpedCustomMap(buf, id, opts, targetWidth);
  if (url) {
    if (warpedWorldCache.size > 36) {
      const oldest = warpedWorldCache.keys().next().value;
      if (oldest) warpedWorldCache.delete(oldest);
    }
    warpedWorldCache.set(key, url);
  }
  return url;
}

/**
 * Renders artifact-free day/night shading (and optional civil/astronomical twilight bands)
 * directly in inverse-projected space so every projection (polar, oblique, ellipse, gnomonic)
 * shades accurately without polygon-winding artifacts.
 */
export function renderNightShadeDataUrl(
  id: ProjectionId,
  opts: ProjectionOptions,
  sunLatDeg: number,
  sunLonDeg: number,
  showTerminator: boolean,
  showTwilight: boolean,
  themeMode: 'light' | 'dark' | 'red',
  targetWidth = 360,
): string | null {
  if (!showTerminator && !showTwilight) return null;
  const vb = svgViewBox(id, opts);
  const s = projUnitScale(id, opts);
  const aspect = vb.height > 0 ? vb.width / vb.height : 2;
  const w = Math.max(80, Math.min(480, Math.round(targetWidth)));
  const h = Math.max(40, Math.min(360, Math.round(w / Math.max(0.4, Math.min(4, aspect)))));
  const canvas = getScratchCanvas(w, h);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const out = ctx.createImageData(w, h);
  const dst = out.data;

  const sinSunLat = Math.sin(sunLatDeg * DEG);
  const cosSunLat = Math.cos(sunLatDeg * DEG);
  const sunLonRad = sunLonDeg * DEG;

  const baseR = themeMode === 'red' ? 32 : themeMode === 'dark' ? 4 : 18;
  const baseG = themeMode === 'red' ? 2 : themeMode === 'dark' ? 8 : 28;
  const baseB = themeMode === 'red' ? 2 : themeMode === 'dark' ? 22 : 48;

  for (let py = 0; py < h; py += 1) {
    const svgY = vb.y + ((py + 0.5) / h) * vb.height;
    const mathY = -svgY / s;
    for (let px = 0; px < w; px += 1) {
      const svgX = vb.x + ((px + 0.5) / w) * vb.width;
      const mathX = svgX / s;
      const geo = inverseProject(id, mathX, mathY, opts);
      if (!geo) continue;
      const cosZ = sinSunLat * Math.sin(geo.latRad) + cosSunLat * Math.cos(geo.latRad) * Math.cos(geo.lonRad - sunLonRad);
      const altDeg = Math.asin(Math.max(-1, Math.min(1, cosZ))) * RAD;
      let alpha = 0;
      if (showTwilight && altDeg < 0) {
        if (altDeg < -18) alpha = showTerminator ? 128 : 102;
        else if (altDeg < -12) alpha = 86;
        else if (altDeg < -6) alpha = 54;
        else alpha = 28;
      } else if (showTerminator && altDeg < 0) {
        alpha = 82;
      }
      if (alpha === 0) continue;
      const off = (py * w + px) * 4;
      dst[off] = baseR;
      dst[off + 1] = baseG;
      dst[off + 2] = baseB;
      dst[off + 3] = alpha;
    }
  }
  ctx.putImageData(out, 0, 0);
  return canvas.toDataURL('image/png');
}
