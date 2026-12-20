import { EXPERIMENT_RANGE, SEASON_IDS, validSite, type SeasonId, type Site } from './schema';
export const EVENT_IDS = [...SEASON_IDS, 'new-moon', 'first-quarter', 'full-moon', 'last-quarter', 'sunrise', 'sunset', 'moonrise', 'moonset'] as const;
export type EventId = typeof EVENT_IDS[number];
export interface EventRequest { readonly event: EventId; readonly startUtcMs: number; readonly endUtcMs: number; readonly site: Site }
export interface AstroEvent { readonly event: EventId; readonly utcMs: number; readonly definition: 'apparent-geocentric-solar-longitude-of-date' | 'apparent-geocentric-moon-minus-sun-longitude' | 'upper-limb-standard-refraction'; readonly site: Site | null }
export type EventResult = { kind: 'found'; events: readonly AstroEvent[] } | { kind: 'no-event'; events: readonly [] } | { kind: 'out-of-range' } | { kind: 'cancelled' } | { kind: 'error'; message: string };
export function validEventRequest(r: EventRequest): boolean {
  return EVENT_IDS.includes(r.event) && validSite(r.site) && Number.isFinite(r.startUtcMs) && Number.isFinite(r.endUtcMs) && r.startUtcMs >= EXPERIMENT_RANGE.min && r.endUtcMs <= EXPERIMENT_RANGE.max && r.endUtcMs > r.startUtcMs && r.endUtcMs - r.startUtcMs <= 366 * 86400000;
}
export const isSeason = (event: EventId): event is SeasonId => (SEASON_IDS as readonly string[]).includes(event);
