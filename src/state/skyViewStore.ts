import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  CARDINAL_AZIMUTH_DEG,
  clampConeDeg,
  clampFovDeg,
  normalizePointing,
  pointingFromEnu,
  skyCamera,
  type Cardinal,
  type FovAxis,
  type SkyCamera,
  type SkyPointing,
} from '../core/view/skyCamera';
import type { Vec3 } from '../core/geometry/vector';
import { safeStorage } from './labStore';

/**
 * First-person sky camera (P07): where the observer looks and with which field of view. DISPLAY state only — it
 * never writes to the observer, time or construction stores, and nothing scientific is derived from it except the
 * explicit field-of-view inclusion tests (core/view/skyCamera).
 * `aspect` is the measured width/height of the first-person viewport; the frustum drawn on the external sphere uses
 * the same value, so both views show the same camera model.
 */
export interface SkyViewState {
  pointing: SkyPointing;
  fovAxis: FovAxis;
  /** Full angle of the governing axis, degrees. */
  fovDeg: number;
  aspect: number;
  coneEnabled: boolean;
  /** Full angle θ of the optional circular cone, degrees. */
  coneDeg: number;
  /** Draw the rectangular frustum's sky trace on the external sphere. */
  showFrustumOnSphere: boolean;
  /** Which view fills the observer stage; the other one is the synchronized inset (not persisted). */
  primary: 'observer' | 'sphere';
  setPrimary(primary: 'observer' | 'sphere'): void;
  setPointing(pointing: SkyPointing): void;
  /** Points at a cardinal direction on the horizon (altitude 0). */
  lookCardinal(cardinal: Cardinal): void;
  /** Looks straight up (keeps the heading, which orients the image). */
  lookZenith(): void;
  /** Looks toward an ENU direction; at the zenith/nadir the current heading is kept. */
  lookAtEnu(enu: Vec3): void;
  setFov(deg: number): void;
  setFovAxis(axis: FovAxis): void;
  setAspect(aspect: number): void;
  setConeEnabled(enabled: boolean): void;
  setConeDeg(deg: number): void;
  setShowFrustumOnSphere(show: boolean): void;
  reset(): void;
}

export const DEFAULT_POINTING: SkyPointing = { azimuthDeg: 180, altitudeDeg: 20 };
export const DEFAULT_FOV = { axis: 'horizontal' as FovAxis, degrees: 90 };
export const DEFAULT_ASPECT = 16 / 10;
export const DEFAULT_CONE_DEG = 60;

/** The camera model shared by both views. */
export function currentSkyCamera(state: Pick<SkyViewState, 'pointing' | 'fovAxis' | 'fovDeg' | 'aspect'>): SkyCamera {
  return skyCamera(state.pointing, { axis: state.fovAxis, degrees: state.fovDeg }, state.aspect);
}

interface PersistedSkyView {
  pointing?: { azimuthDeg?: unknown; altitudeDeg?: unknown };
  fovAxis?: unknown;
  fovDeg?: unknown;
  coneEnabled?: unknown;
  coneDeg?: unknown;
  showFrustumOnSphere?: unknown;
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export function mergePersistedSkyView(persisted: unknown, current: SkyViewState): SkyViewState {
  const stored = (persisted && typeof persisted === 'object' ? persisted : {}) as PersistedSkyView;
  const p = stored.pointing;
  return {
    ...current,
    pointing: p && finite(p.azimuthDeg) && finite(p.altitudeDeg) ? normalizePointing({ azimuthDeg: p.azimuthDeg, altitudeDeg: p.altitudeDeg }) : current.pointing,
    fovAxis: stored.fovAxis === 'horizontal' || stored.fovAxis === 'vertical' ? stored.fovAxis : current.fovAxis,
    fovDeg: finite(stored.fovDeg) ? clampFovDeg(stored.fovDeg) : current.fovDeg,
    coneEnabled: typeof stored.coneEnabled === 'boolean' ? stored.coneEnabled : current.coneEnabled,
    coneDeg: finite(stored.coneDeg) ? clampConeDeg(stored.coneDeg) : current.coneDeg,
    showFrustumOnSphere: typeof stored.showFrustumOnSphere === 'boolean' ? stored.showFrustumOnSphere : current.showFrustumOnSphere,
  };
}

export const useSkyViewStore = create<SkyViewState>()(
  persist(
    (set, get) => ({
      pointing: DEFAULT_POINTING,
      fovAxis: DEFAULT_FOV.axis,
      fovDeg: DEFAULT_FOV.degrees,
      aspect: DEFAULT_ASPECT,
      coneEnabled: false,
      coneDeg: DEFAULT_CONE_DEG,
      showFrustumOnSphere: false,
      primary: 'observer',
      setPrimary: (primary) => set({ primary }),
      setPointing: (pointing) => set({ pointing: normalizePointing(pointing) }),
      lookCardinal: (cardinal) => set({ pointing: { azimuthDeg: CARDINAL_AZIMUTH_DEG[cardinal], altitudeDeg: 0 } }),
      lookZenith: () => set({ pointing: normalizePointing({ azimuthDeg: get().pointing.azimuthDeg, altitudeDeg: 90 }) }),
      lookAtEnu: (enu) => set({ pointing: pointingFromEnu(enu, get().pointing.azimuthDeg) }),
      setFov: (deg) => set({ fovDeg: clampFovDeg(deg) }),
      setFovAxis: (axis) => {
        // Keep the visible region: convert the current value to the newly governing axis.
        const camera = currentSkyCamera(get());
        set({ fovAxis: axis, fovDeg: clampFovDeg(axis === 'horizontal' ? camera.fov.horizontalDeg : camera.fov.verticalDeg) });
      },
      setAspect: (aspect) => {
        if (Number.isFinite(aspect) && aspect > 0 && Math.abs(aspect - get().aspect) > 1e-9) set({ aspect });
      },
      setConeEnabled: (coneEnabled) => set({ coneEnabled }),
      setConeDeg: (deg) => set({ coneDeg: clampConeDeg(deg) }),
      setShowFrustumOnSphere: (showFrustumOnSphere) => set({ showFrustumOnSphere }),
      reset: () =>
        set({ pointing: DEFAULT_POINTING, fovAxis: DEFAULT_FOV.axis, fovDeg: DEFAULT_FOV.degrees, coneEnabled: false, coneDeg: DEFAULT_CONE_DEG, showFrustumOnSphere: false }),
    }),
    {
      name: 'sal.skyview.v1',
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({ pointing: s.pointing, fovAxis: s.fovAxis, fovDeg: s.fovDeg, coneEnabled: s.coneEnabled, coneDeg: s.coneDeg, showFrustumOnSphere: s.showFrustumOnSphere }),
      merge: (persisted, current) => mergePersistedSkyView(persisted, current),
    },
  ),
);
