/**
 * Pure coordinate-system guide group logic (Stage P24.5).
 * Groups the 10 reference/grid lines into 4 intuitive systems with standard tri-state checkbox semantics:
 *   - OFF or partial (indeterminate) -> clicking turns the ENTIRE group ON.
 *   - 100% ON -> clicking turns the ENTIRE group OFF.
 */

import type { DisplayOptions } from '../../shared/viewTypes';

export type GuideGroupId = 'equatorial' | 'horizontal' | 'ecliptic' | 'galactic';
export type GuideCheckState = 'off' | 'mixed' | 'on';

export interface GuideGroupDef {
  readonly id: GuideGroupId;
  readonly keys: readonly (keyof DisplayOptions)[];
}

export const GUIDE_GROUPS: readonly GuideGroupDef[] = [
  { id: 'equatorial', keys: ['showGrid', 'showEquator', 'showAxes'] },
  { id: 'horizontal', keys: ['showHorizon', 'showMeridian', 'showHorizonGrid'] },
  { id: 'ecliptic', keys: ['showEcliptic', 'showEclipticGrid'] },
  { id: 'galactic', keys: ['showGalactic', 'showGalacticGrid'] },
];

export const ALL_GUIDE_KEYS: readonly (keyof DisplayOptions)[] = GUIDE_GROUPS.flatMap((g) => g.keys);

export const EXTRA_DISPLAY_KEYS: readonly (keyof DisplayOptions)[] = [
  'showLabels',
  'showBackSide',
  'showSun',
  'showMoon',
  'showBodyTraces',
  'showTrueDisks',
];

export function groupCheckState(display: DisplayOptions, groupId: GuideGroupId): GuideCheckState {
  const def = GUIDE_GROUPS.find((g) => g.id === groupId);
  if (!def) return 'off';
  const onCount = def.keys.filter((k) => display[k]).length;
  if (onCount === 0) return 'off';
  if (onCount === def.keys.length) return 'on';
  return 'mixed';
}

export function toggleGuideGroup(display: DisplayOptions, groupId: GuideGroupId): DisplayOptions {
  const def = GUIDE_GROUPS.find((g) => g.id === groupId);
  if (!def) return display;
  const target = groupCheckState(display, groupId) !== 'on';
  const next: Record<string, boolean> = { ...display };
  for (const key of def.keys) next[key] = target;
  return next as unknown as DisplayOptions;
}

export function clearAllGuides(display: DisplayOptions): DisplayOptions {
  const next: Record<string, boolean> = { ...display };
  for (const key of ALL_GUIDE_KEYS) next[key] = false;
  return next as unknown as DisplayOptions;
}

/** Applies an explicit guide mask: turns ALL coordinate guide lines OFF first, then enables only the masked keys. */
export function applyVisibleGuidesMask(
  current: DisplayOptions,
  mask: Partial<Record<keyof DisplayOptions, boolean>>,
): DisplayOptions {
  const base = clearAllGuides(current);
  return { ...base, ...mask };
}
