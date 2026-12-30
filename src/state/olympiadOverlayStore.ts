import { create } from 'zustand';
import type { PzxElement } from '../core/coordinates/olympiadOverlays';
import { DEFAULT_ROUTE_FROM, DEFAULT_ROUTE_TO, type GeoLatLon } from '../core/geodesy/greatCirclePath';
import { PRECESSION_MAX_EPOCH, PRECESSION_MIN_EPOCH } from '../core/coordinates/precession';

import type { Vec3 } from '../core/geometry/vector';

export interface OlympiadOverlayState {
  showPzxTriangle: boolean;
  showPolarTriangle: boolean;
  polarSourceVertices: readonly [Vec3, Vec3, Vec3] | null;
  pzxTarget: 'sun' | 'moon';
  highlightedElement: PzxElement | null;
  pinnedElement: PzxElement | null;
  showTripleSunPaths: boolean;
  showTwilightCircles: boolean;
  showMapTerminator: boolean;
  showMapTwilight: boolean;
  showSundialLines: boolean;
  showEoTChart: boolean;
  showSphericalArea: boolean;
  showRateVectors: boolean;
  showAlmucantar: boolean;
  almucantarAltDeg: number;
  showPrecessionCone: boolean;
  precessionEpochYear: number;
  showGreatCirclePath: boolean;
  gcFrom: GeoLatLon;
  gcTo: GeoLatLon;
  thresholdDeg: number;
  pzxRevealSeq: number;
  pzxRevealMode: 'interactive' | 'lesson';
  requestPzxReveal(mode?: 'interactive' | 'lesson'): void;
  clearAllOverlays(): void;
  setShowPzxTriangle(show: boolean): void;
  setShowPolarTriangle(show: boolean): void;
  setPolarSourceVertices(vertices: readonly [Vec3, Vec3, Vec3] | null): void;
  setPzxTarget(target: 'sun' | 'moon'): void;
  setHighlightedElement(element: PzxElement | null): void;
  togglePinnedElement(element: PzxElement): void;
  clearHighlight(): void;
  setShowTripleSunPaths(show: boolean): void;
  setShowTwilightCircles(show: boolean): void;
  setShowMapTerminator(show: boolean): void;
  setShowMapTwilight(show: boolean): void;
  setShowSundialLines(show: boolean): void;
  setShowEoTChart(show: boolean): void;
  setShowSphericalArea(show: boolean): void;
  setShowRateVectors(show: boolean): void;
  setShowAlmucantar(show: boolean): void;
  setAlmucantarAltDeg(deg: number): void;
  setShowPrecessionCone(show: boolean): void;
  setPrecessionEpochYear(year: number): void;
  setShowGreatCirclePath(show: boolean): void;
  setGreatCircleRoute(from: GeoLatLon, to: GeoLatLon): void;
  setThresholdDeg(deg: number): void;
}

/** Session-only display state for Stage P18 Olympiad overlays. Never mutates scientific state. */
export const useOlympiadOverlayStore = create<OlympiadOverlayState>((set) => ({
  showPzxTriangle: false,
  showPolarTriangle: false,
  polarSourceVertices: null,
  pzxTarget: 'sun',
  highlightedElement: null,
  pinnedElement: null,
  showTripleSunPaths: false,
  showTwilightCircles: false,
  showMapTerminator: false,
  showMapTwilight: false,
  showSundialLines: false,
  showEoTChart: false,
  showSphericalArea: false,
  showRateVectors: false,
  showAlmucantar: false,
  almucantarAltDeg: 30,
  showPrecessionCone: false,
  precessionEpochYear: 2000,
  showGreatCirclePath: false,
  gcFrom: DEFAULT_ROUTE_FROM,
  gcTo: DEFAULT_ROUTE_TO,
  thresholdDeg: 0,
  pzxRevealSeq: 0,
  pzxRevealMode: 'interactive',
  requestPzxReveal: (mode = 'interactive') =>
    set((state) => ({ showPzxTriangle: true, pzxRevealMode: mode, pzxRevealSeq: state.pzxRevealSeq + 1 })),
  clearAllOverlays: () =>
    set({
      showPzxTriangle: false,
      showPolarTriangle: false,
      polarSourceVertices: null,
      highlightedElement: null,
      pinnedElement: null,
      showTripleSunPaths: false,
      showTwilightCircles: false,
      showMapTerminator: false,
      showMapTwilight: false,
      showSundialLines: false,
      showEoTChart: false,
      showSphericalArea: false,
      showRateVectors: false,
      showAlmucantar: false,
      showPrecessionCone: false,
      showGreatCirclePath: false,
    }),
  setShowPzxTriangle: (showPzxTriangle) => set({ showPzxTriangle }),
  setShowPolarTriangle: (showPolarTriangle) => set({ showPolarTriangle }),
  setPolarSourceVertices: (polarSourceVertices) => set({ polarSourceVertices }),
  setPzxTarget: (pzxTarget) => set({ pzxTarget }),
  setHighlightedElement: (highlightedElement) => set({ highlightedElement }),
  togglePinnedElement: (element) => set((state) => ({
    showPzxTriangle: true,
    pinnedElement: state.pinnedElement === element ? null : element,
  })),
  clearHighlight: () => set({ highlightedElement: null, pinnedElement: null }),
  setShowTripleSunPaths: (showTripleSunPaths) => set({ showTripleSunPaths }),
  setShowTwilightCircles: (showTwilightCircles) => set({ showTwilightCircles }),
  setShowMapTerminator: (showMapTerminator) => set({ showMapTerminator }),
  setShowMapTwilight: (showMapTwilight) => set({ showMapTwilight }),
  setShowSundialLines: (showSundialLines) => set({ showSundialLines }),
  setShowEoTChart: (showEoTChart) => set({ showEoTChart }),
  setShowSphericalArea: (showSphericalArea) => set({ showSphericalArea }),
  setShowRateVectors: (showRateVectors) => set({ showRateVectors }),
  setShowAlmucantar: (showAlmucantar) => set({ showAlmucantar }),
  setAlmucantarAltDeg: (deg) => set({ almucantarAltDeg: Math.max(5, Math.min(85, Number.isFinite(deg) ? deg : 30)) }),
  setShowPrecessionCone: (showPrecessionCone) => set({ showPrecessionCone }),
  setPrecessionEpochYear: (year) => set({ precessionEpochYear: Math.max(PRECESSION_MIN_EPOCH, Math.min(PRECESSION_MAX_EPOCH, Number.isFinite(year) ? Math.round(year) : 2000)) }),
  setShowGreatCirclePath: (showGreatCirclePath) => set({ showGreatCirclePath }),
  setGreatCircleRoute: (gcFrom, gcTo) => set({ gcFrom, gcTo }),
  setThresholdDeg: (thresholdDeg) => set({ thresholdDeg }),
}));
