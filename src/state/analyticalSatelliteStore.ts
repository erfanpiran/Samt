import { create } from 'zustand';
import {
  sanitizeKeplerianElements,
  wrapDeg360,
  type KeplerianPresetId,
  type KeplerianSatellite,
} from '../core/orbital/kepler';
import { ORBITAL_PRESET_PALETTE, createSatelliteFromPreset, getOrbitalPreset } from '../core/orbital/presets';

const DEFAULT_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);

function makeDefaultSatellite(epochMs = DEFAULT_EPOCH_MS): KeplerianSatellite {
  return createSatelliteFromPreset('iss', 'sat-1', epochMs, {
    name: 'ISS (LEO)',
    semiMajorAxisKm: 7000,
    eccentricity: 0.04,
    inclinationDeg: 51.6,
    raanDeg: 40,
    argPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 30,
    visible: false,
    showMarkers: true,
    showSightline: false,
  });
}

function nextSatId(existing: readonly KeplerianSatellite[]): string {
  const used = new Set(existing.map((s) => s.id));
  for (let i = 1; i < 1000; i += 1) {
    const id = `sat-${i}`;
    if (!used.has(id)) return id;
  }
  return `sat-${Date.now()}`;
}

function deriveLegacyFields(satellites: readonly KeplerianSatellite[], activeId: string | null) {
  const active = satellites.find((s) => s.id === activeId) ?? satellites[0] ?? makeDefaultSatellite();
  return {
    activeId: satellites.some((s) => s.id === active.id) ? active.id : null,
    aKm: active.semiMajorAxisKm,
    e: active.eccentricity,
    iDeg: active.inclinationDeg,
    raanDeg: active.raanDeg,
    argLatDeg: wrapDeg360(active.argPeriapsisDeg + active.meanAnomalyAtEpochDeg),
    showOnSphere: satellites.some((s) => s.visible),
  };
}

/**
 * Unified multi-satellite Keplerian store shared by:
 *  - Main 3D Sphere Construction Tools (`ToolsPanel`, `FocusStudioHud`, `SphereScene` / `OlympiadLayer`)
 *  - Dynamic construction anchors (`constructionStore`)
 *  - Polished `Satellites` workbench (`SatellitesView`)
 *  - `Projections / تسطیح` map view (`MapView`)
 *  - `.sal.json` save/load (`projectScene`)
 *
 * Preserves legacy single-satellite fields (`aKm`, `e`, `iDeg`, `raanDeg`, `argLatDeg`, `playing`, `showOnSphere`,
 * `setParam`, `setPlaying`, `setShowOnSphere`) synchronized to the active satellite for zero regressions.
 */
export interface AnalyticalSatelliteStore {
  satellites: KeplerianSatellite[];
  activeId: string | null;
  // Backward-compatible mirrors of the active satellite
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

  selectSatellite(id: string): void;
  addSatellite(presetId: KeplerianPresetId, epochMs?: number, overrides?: Partial<KeplerianSatellite>): string;
  duplicateSatellite(id: string): string | null;
  removeSatellite(id: string): void;
  updateSatellite(id: string, patch: Partial<KeplerianSatellite>): void;
  loadPreset(presetId: KeplerianPresetId, epochMs?: number): void;
  toggleVisible(id: string): void;
  toggleMarkers(id: string): void;
  toggleSightline(id: string): void;
  replaceAll(items: readonly KeplerianSatellite[], activeId: string | null): void;
  resetAll(): void;
}

const initialSat = makeDefaultSatellite();

export const useAnalyticalSatelliteStore = create<AnalyticalSatelliteStore>((set, get) => ({
  satellites: [initialSat],
  activeId: initialSat.id,
  aKm: initialSat.semiMajorAxisKm,
  e: initialSat.eccentricity,
  iDeg: initialSat.inclinationDeg,
  raanDeg: initialSat.raanDeg,
  argLatDeg: wrapDeg360(initialSat.argPeriapsisDeg + initialSat.meanAnomalyAtEpochDeg),
  playing: false,
  showOnSphere: false,

  setParam: (patch) =>
    set((s) => {
      const targetId = s.activeId ?? s.satellites[0]?.id;
      const list = s.satellites.length > 0 ? s.satellites : [makeDefaultSatellite()];
      const next = list.map((sat) => {
        if (sat.id !== targetId) return sat;
        const updated = sanitizeKeplerianElements({
          ...sat,
          semiMajorAxisKm: patch.aKm ?? sat.semiMajorAxisKm,
          eccentricity: patch.e ?? sat.eccentricity,
          inclinationDeg: patch.iDeg ?? sat.inclinationDeg,
          raanDeg: patch.raanDeg ?? sat.raanDeg,
          meanAnomalyAtEpochDeg:
            patch.argLatDeg !== undefined
              ? wrapDeg360(patch.argLatDeg - sat.argPeriapsisDeg)
              : sat.meanAnomalyAtEpochDeg,
          visible: true,
        });
        return updated;
      });
      return { satellites: next, ...deriveLegacyFields(next, targetId ?? next[0]!.id) };
    }),

  setPlaying: (playing) => set({ playing }),

  setShowOnSphere: (show) =>
    set((s) => {
      const targetId = s.activeId ?? s.satellites[0]?.id;
      const next = s.satellites.map((sat) =>
        show
          ? sat.id === targetId
            ? { ...sat, visible: true }
            : sat
          : { ...sat, visible: false },
      );
      return { satellites: next, ...deriveLegacyFields(next, targetId ?? null) };
    }),

  selectSatellite: (id) =>
    set((s) => {
      if (!s.satellites.some((sat) => sat.id === id)) return s;
      return deriveLegacyFields(s.satellites, id);
    }),

  addSatellite: (presetId, epochMs = DEFAULT_EPOCH_MS, overrides = {}) => {
    const s = get();
    const id = nextSatId(s.satellites);
    const preset = getOrbitalPreset(presetId);
    const color = overrides.color ?? ORBITAL_PRESET_PALETTE[s.satellites.length % ORBITAL_PRESET_PALETTE.length]!;
    const countSame = s.satellites.filter((item) => item.presetId === presetId).length;
    const defaultName = countSame === 0 ? preset.nameEn : `${preset.nameEn} #${countSame + 1}`;
    const sat = createSatelliteFromPreset(presetId, id, epochMs, {
      name: defaultName,
      color,
      visible: true,
      showMarkers: true,
      ...overrides,
    });
    const next = [...s.satellites, sat];
    set({ satellites: next, ...deriveLegacyFields(next, sat.id) });
    return sat.id;
  },

  duplicateSatellite: (id) => {
    const s = get();
    const src = s.satellites.find((item) => item.id === id);
    if (!src) return null;
    const newId = nextSatId(s.satellites);
    const color = ORBITAL_PRESET_PALETTE[s.satellites.length % ORBITAL_PRESET_PALETTE.length]!;
    const copy: KeplerianSatellite = {
      ...src,
      id: newId,
      name: `${src.name} (copy)`,
      color,
      raanDeg: wrapDeg360(src.raanDeg + 30),
      visible: true,
    };
    const next = [...s.satellites, copy];
    set({ satellites: next, ...deriveLegacyFields(next, copy.id) });
    return newId;
  },

  removeSatellite: (id) =>
    set((s) => {
      const next = s.satellites.filter((sat) => sat.id !== id);
      if (next.length === 0) {
        const fallback = makeDefaultSatellite();
        return { satellites: [fallback], ...deriveLegacyFields([fallback], fallback.id), playing: false };
      }
      const activeId = s.activeId === id ? next[0]!.id : s.activeId;
      return { satellites: next, ...deriveLegacyFields(next, activeId) };
    }),

  updateSatellite: (id, patch) =>
    set((s) => {
      const next = s.satellites.map((sat) => {
        if (sat.id !== id) return sat;
        return sanitizeKeplerianElements({ ...sat, ...patch, id: sat.id });
      });
      return { satellites: next, ...deriveLegacyFields(next, s.activeId) };
    }),

  loadPreset: (presetId, epochMs = DEFAULT_EPOCH_MS) =>
    set((s) => {
      const targetId = s.activeId ?? s.satellites[0]?.id;
      const preset = getOrbitalPreset(presetId);
      const next = s.satellites.map((sat) => {
        if (sat.id !== targetId) return sat;
        return createSatelliteFromPreset(presetId, sat.id, epochMs, {
          name: preset.nameEn,
          color: preset.color,
          visible: true,
          showMarkers: sat.showMarkers,
          showSightline: sat.showSightline,
        });
      });
      return { satellites: next, ...deriveLegacyFields(next, targetId ?? null) };
    }),

  toggleVisible: (id) =>
    set((s) => {
      const next = s.satellites.map((sat) => (sat.id === id ? { ...sat, visible: !sat.visible } : sat));
      return { satellites: next, ...deriveLegacyFields(next, s.activeId) };
    }),

  toggleMarkers: (id) =>
    set((s) => {
      const next = s.satellites.map((sat) => (sat.id === id ? { ...sat, showMarkers: !sat.showMarkers } : sat));
      return { satellites: next, ...deriveLegacyFields(next, s.activeId) };
    }),

  toggleSightline: (id) =>
    set((s) => {
      const next = s.satellites.map((sat) => (sat.id === id ? { ...sat, showSightline: !sat.showSightline } : sat));
      return { satellites: next, ...deriveLegacyFields(next, s.activeId) };
    }),

  replaceAll: (items, activeId) =>
    set(() => {
      const safe = items.length > 0 ? items.map((s) => sanitizeKeplerianElements(s)) : [makeDefaultSatellite()];
      const validActive = activeId && safe.some((s) => s.id === activeId) ? activeId : safe[0]!.id;
      return { satellites: safe, ...deriveLegacyFields(safe, validActive), playing: false };
    }),

  resetAll: () =>
    set(() => {
      const fresh = makeDefaultSatellite();
      return { satellites: [fresh], ...deriveLegacyFields([fresh], fresh.id), playing: false };
    }),
}));

export function getActiveKeplerianSatellite(state: AnalyticalSatelliteStore): KeplerianSatellite | null {
  return state.satellites.find((s) => s.id === state.activeId) ?? state.satellites[0] ?? null;
}
