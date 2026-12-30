/**
 * Educational Keplerian orbital presets (SAMT v1.1 Stage 3).
 * Zero DOM, React, Three.js, or Zustand imports.
 */

import { EARTH_RADIUS_EQ_KM, sanitizeKeplerianElements, type KeplerianPresetId, type KeplerianSatellite } from './kepler';

export interface OrbitalPresetSpec {
  readonly id: KeplerianPresetId;
  readonly nameEn: string;
  readonly nameFa: string;
  readonly summaryEn: string;
  readonly summaryFa: string;
  readonly color: string;
  readonly semiMajorAxisKm: number;
  readonly eccentricity: number;
  readonly inclinationDeg: number;
  readonly raanDeg: number;
  readonly argPeriapsisDeg: number;
  readonly meanAnomalyAtEpochDeg: number;
  readonly j2Precession: boolean;
}

export const ORBITAL_PRESET_PALETTE = [
  '#7e22ce',
  '#0284c7',
  '#d97706',
  '#059669',
  '#e11d48',
  '#4f46e5',
] as const;

export const ORBITAL_PRESETS: readonly OrbitalPresetSpec[] = [
  {
    id: 'iss',
    nameEn: 'ISS (LEO)',
    nameFa: 'ایستگاه فضایی (LEO)',
    summaryEn: 'h = 420 km · e = 0.0005 · i = 51.64°',
    summaryFa: 'h = 420 km · e = 0.0005 · i = 51.64°',
    color: '#7e22ce',
    semiMajorAxisKm: EARTH_RADIUS_EQ_KM + 420,
    eccentricity: 0.0005,
    inclinationDeg: 51.64,
    raanDeg: 40,
    argPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 25,
    j2Precession: false,
  },
  {
    id: 'geo',
    nameEn: 'Geostationary (GEO)',
    nameFa: 'زمین‌ثابت (GEO)',
    summaryEn: 'a = 42164 km · e = 0.00 · i = 0.0°',
    summaryFa: 'a = 42164 km · e = 0.00 · i = 0.0°',
    color: '#0284c7',
    semiMajorAxisKm: 42164,
    eccentricity: 0,
    inclinationDeg: 0,
    raanDeg: 0,
    argPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 45,
    j2Precession: false,
  },
  {
    id: 'molniya',
    nameEn: 'Molniya (HEO)',
    nameFa: 'مولنیا (HEO)',
    summaryEn: 'a = 26560 km · e = 0.74 · i = 63.4° · ω = 270°',
    summaryFa: 'a = 26560 km · e = 0.74 · i = 63.4° · ω = 270°',
    color: '#d97706',
    semiMajorAxisKm: 26560,
    eccentricity: 0.74,
    inclinationDeg: 63.4,
    raanDeg: 60,
    argPeriapsisDeg: 270,
    meanAnomalyAtEpochDeg: 180,
    j2Precession: false,
  },
  {
    id: 'sso',
    nameEn: 'Sun-Synchronous (SSO)',
    nameFa: 'خورشیدهمگام (SSO)',
    summaryEn: 'h = 700 km · e = 0.001 · i = 98.2°',
    summaryFa: 'h = 700 km · e = 0.001 · i = 98.2°',
    color: '#059669',
    semiMajorAxisKm: EARTH_RADIUS_EQ_KM + 700,
    eccentricity: 0.001,
    inclinationDeg: 98.2,
    raanDeg: 110,
    argPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 30,
    j2Precession: false,
  },
  {
    id: 'custom',
    nameEn: 'Custom Orbit',
    nameFa: 'مدار دلخواه',
    summaryEn: 'h = 1200 km · e = 0.25 · i = 45.0°',
    summaryFa: 'h = 1200 km · e = 0.25 · i = 45.0°',
    color: '#e11d48',
    semiMajorAxisKm: EARTH_RADIUS_EQ_KM + 1200,
    eccentricity: 0.25,
    inclinationDeg: 45,
    raanDeg: 30,
    argPeriapsisDeg: 60,
    meanAnomalyAtEpochDeg: 15,
    j2Precession: false,
  },
];

export function getOrbitalPreset(id: KeplerianPresetId): OrbitalPresetSpec {
  return ORBITAL_PRESETS.find((p) => p.id === id) ?? ORBITAL_PRESETS[0]!;
}

export function createSatelliteFromPreset(
  presetId: KeplerianPresetId,
  id: string,
  epochMs: number,
  overrides: Partial<KeplerianSatellite> = {},
): KeplerianSatellite {
  const preset = getOrbitalPreset(presetId);
  const raw: KeplerianSatellite = {
    id,
    name: overrides.name ?? preset.nameEn,
    color: overrides.color ?? preset.color,
    presetId,
    visible: overrides.visible ?? true,
    showMarkers: overrides.showMarkers ?? true,
    showSightline: overrides.showSightline ?? false,
    semiMajorAxisKm: overrides.semiMajorAxisKm ?? preset.semiMajorAxisKm,
    eccentricity: overrides.eccentricity ?? preset.eccentricity,
    inclinationDeg: overrides.inclinationDeg ?? preset.inclinationDeg,
    raanDeg: overrides.raanDeg ?? preset.raanDeg,
    argPeriapsisDeg: overrides.argPeriapsisDeg ?? preset.argPeriapsisDeg,
    meanAnomalyAtEpochDeg: overrides.meanAnomalyAtEpochDeg ?? preset.meanAnomalyAtEpochDeg,
    epochMs: overrides.epochMs ?? epochMs,
    j2Precession: overrides.j2Precession ?? preset.j2Precession,
  };
  return sanitizeKeplerianElements(raw);
}
