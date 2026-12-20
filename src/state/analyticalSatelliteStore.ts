import { create } from 'zustand';

/** Session-only analytical Keplerian satellite state shared by SatellitesView, MapView, and 3D SphereScene (Stage P25/P27). */
export interface AnalyticalSatelliteStore {
  aKm: number;
  e: number;
  iDeg: number;
  raanDeg: number;
  argLatDeg: number;
  playing: boolean;
  showOnSphere: boolean;
  setParam(patch: Partial<Pick<AnalyticalSatelliteStore, 'aKm' | 'e' | 'iDeg' | 'raanDeg' | 'argLatDeg'>>): void;
  setPlaying(playing: boolean): void;
  setShowOnSphere(show: boolean): void;
}

export const useAnalyticalSatelliteStore = create<AnalyticalSatelliteStore>((set) => ({
  aKm: 7000,
  e: 0.04,
  iDeg: 51.6,
  raanDeg: 40,
  argLatDeg: 30,
  playing: false,
  showOnSphere: false,
  setParam: (patch) => set((s) => ({ ...s, ...patch, showOnSphere: true })),
  setPlaying: (playing) => set({ playing }),
  setShowOnSphere: (showOnSphere) => set({ showOnSphere }),
}));
