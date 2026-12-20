import { create } from 'zustand';
import { ANALYTIC_SUNLIGHT, LENGTH_UNITS, type LengthUnit, type SunlightDemo } from '../core/gnomon/shadow';

export interface GnomonSettings {
  heightM: number;
  unit: LengthUnit;
  radiusM: number;
  demo: SunlightDemo | null;
  date: string | null;
  setDate(date: string): void;
  setHeightM(heightM: number): boolean;
  setUnit(unit: LengthUnit): void;
  setRadiusM(radiusM: number): boolean;
  setDemo(demo: SunlightDemo | null): void;
}

/** Settings never write the observer or camera. Height/scale remain in SI when the displayed unit changes. */
export const useGnomonStore = create<GnomonSettings>()((set) => ({
  heightM: 1, unit: 'm', radiusM: 5, demo: null, date: null,
  setDate: date => set({ date }),
  setHeightM: (heightM) => {
    if (!Number.isFinite(heightM) || heightM < 1e-6 || heightM > 1e6) return false;
    set({ heightM }); return true;
  },
  setUnit: (unit) => { if (unit in LENGTH_UNITS) set({ unit }); },
  setRadiusM: (radiusM) => {
    if (!Number.isFinite(radiusM) || radiusM < 1e-6 || radiusM > 1e9) return false;
    set({ radiusM }); return true;
  },
  setDemo: (demo) => { if (demo === null || demo in ANALYTIC_SUNLIGHT) set({ demo }); },
}));
