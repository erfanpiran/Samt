import { EXPERIMENT_RANGE, validSite, type Site } from '../experiments/schema';

export type EclipseType = 'solar' | 'lunar';
export type EclipseKind = 'penumbral' | 'partial' | 'annular' | 'total';
export type ContactId = 'P1' | 'U1' | 'U2' | 'maximum' | 'U3' | 'U4' | 'P4' | 'C1' | 'C2' | 'C3' | 'C4';
export interface EclipseContact {
  readonly id: ContactId; readonly utcMs: number;
  readonly sunAltitudeDeg: number; readonly moonAltitudeDeg: number;
  /** Solar provider contact: normal refraction; lunar check: geometric body centre. */
  readonly visibilityAltitudeDeg: number;
  readonly altitudeConvention: 'provider-refracted-sun-centre' | 'geometric-moon-centre';
  readonly aboveHorizon: boolean;
}
export interface EclipseOccurrence {
  readonly type: EclipseType; readonly kind: EclipseKind; readonly peakUtcMs: number;
  readonly deltaTSeconds: number; readonly obscuration: number | null;
  readonly peakLocation: { latitudeDeg: number; longitudeDeg: number } | null;
  /** Lunar phases inferred only from the provider's nonzero semi-durations. Solar global contacts unavailable. */
  readonly contacts: readonly { id: ContactId; utcMs: number }[];
}
export interface LocalEclipse {
  readonly event: EclipseOccurrence; readonly site: Site;
  readonly status: 'available' | 'no-visible-local-event';
  readonly kind: EclipseKind | null; readonly obscuration: number | null;
  readonly contacts: readonly EclipseContact[];
  readonly visibility: 'above' | 'partly-above' | 'below' | 'not-returned';
}
export interface EclipseSearchRequest { readonly type: EclipseType; readonly startUtcMs: number; readonly endUtcMs: number }
export type EclipseSearchResult = { kind: 'found'; events: readonly EclipseOccurrence[] } | { kind: 'no-event' | 'out-of-range' | 'cancelled' };
export function validEclipseSearch(r: EclipseSearchRequest): boolean {
  return (r.type === 'solar' || r.type === 'lunar') && Number.isFinite(r.startUtcMs) && Number.isFinite(r.endUtcMs) && r.startUtcMs >= EXPERIMENT_RANGE.min && r.endUtcMs <= EXPERIMENT_RANGE.max && r.endUtcMs > r.startUtcMs && r.endUtcMs - r.startUtcMs <= 366 * 86400000;
}
export function validLocalRequest(event: EclipseOccurrence, site: Site): boolean {
  return validSite(site) && (event.type === 'solar' || event.type === 'lunar') && Number.isFinite(event.peakUtcMs) && event.peakUtcMs >= EXPERIMENT_RANGE.min && event.peakUtcMs < EXPERIMENT_RANGE.max;
}
export function contactVisibility(contacts: readonly EclipseContact[]): LocalEclipse['visibility'] {
  if (!contacts.length) return 'not-returned';
  const count = contacts.filter(c => c.aboveHorizon).length;
  return count === contacts.length ? 'above' : count === 0 ? 'below' : 'partly-above';
}
