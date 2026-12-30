import { create } from 'zustand';
import type { ProjectionId } from '../../core/projections/catalog';
import type { EquirectangularBuffer } from './projectionWarp';

export interface ProjectionsUiState {
  projectionId: ProjectionId;
  centerLatDeg: number;
  centerLonDeg: number;
  planeOffsetD: number;
  zoom: number;
  showGraticule: boolean;
  showTimeZones: boolean;
  showSunMoon: boolean;
  showObserverPin: boolean;
  showSatellite: boolean;
  showQibla: boolean;
  showTissot: boolean;
  showCirclesDemo: boolean;
  pickerOpen: boolean;
  customMap: EquirectangularBuffer | null;
  setProjectionId(id: ProjectionId): void;
  setCenter(latDeg: number, lonDeg: number): void;
  setPlaneOffsetD(d: number): void;
  setZoom(zoom: number): void;
  resetView(): void;
  setPickerOpen(open: boolean): void;
  setToggle(
    key: 'showGraticule' | 'showTimeZones' | 'showSunMoon' | 'showObserverPin' | 'showSatellite' | 'showQibla' | 'showTissot' | 'showCirclesDemo',
    value: boolean,
  ): void;
  setCustomMap(buffer: EquirectangularBuffer | null): void;
}

export const useProjectionsStore = create<ProjectionsUiState>()((set) => ({
  projectionId: 'equirectangular',
  centerLatDeg: 0,
  centerLonDeg: 0,
  planeOffsetD: 0,
  zoom: 1,
  showGraticule: true,
  showTimeZones: false,
  showSunMoon: true,
  showObserverPin: true,
  showSatellite: false,
  showQibla: false,
  showTissot: false,
  showCirclesDemo: false,
  pickerOpen: false,
  customMap: null,
  setProjectionId: (projectionId) => set({ projectionId, zoom: 1, pickerOpen: false }),
  setCenter: (centerLatDeg, centerLonDeg) =>
    set({
      centerLatDeg: Math.max(-90, Math.min(90, centerLatDeg)),
      centerLonDeg: ((((centerLonDeg + 180) % 360) + 360) % 360) - 180,
    }),
  setPlaneOffsetD: (planeOffsetD) => set({ planeOffsetD: Math.max(-1, Math.min(2, planeOffsetD)) }),
  setZoom: (zoom) => set({ zoom: Math.max(0.6, Math.min(6, zoom)) }),
  resetView: () => set({ centerLatDeg: 0, centerLonDeg: 0, zoom: 1, planeOffsetD: 0 }),
  setPickerOpen: (pickerOpen) => set({ pickerOpen }),
  setToggle: (key, value) => set({ [key]: value } as Pick<ProjectionsUiState, typeof key>),
  setCustomMap: (customMap) => set({ customMap }),
}));
