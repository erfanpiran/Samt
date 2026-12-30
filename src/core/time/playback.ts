/**
 * Simulation-time playback (P05), pure and deterministic. The simulated instant is a function of ELAPSED real time —
 * never of the number of rendered frames:
 *     utc(now) = anchorUtcMs + (now − anchorPerfMs) · speed      (clamped to the timeline window)
 * so a slow or skipped frame changes nothing but the sampling. Changing the speed or the time re-anchors.
 */

export interface TimeWindow {
  readonly startMs: number;
  readonly endMs: number;
}

/**
 * Provisional supported range (SCIENCE_CONVENTIONS §6): playback windows are kept inside it and the UI warns outside.
 * Independent references were measured for 1901–2049 (JPL DE421 covers 1900–2050).
 */
export const SUPPORTED_RANGE: TimeWindow = { startMs: Date.UTC(1900, 0, 1), endMs: Date.UTC(2100, 11, 31, 23, 59, 59) };

/** Simulation speeds (simulated seconds per real second); negative runs backwards. */
export const SPEEDS: readonly number[] = [-86_400, -3_600, -600, -60, 1, 60, 600, 3_600, 86_400];

export const STEP_SIZES_MS = {
  minute: 60_000,
  tenMinutes: 600_000,
  hour: 3_600_000,
  day: 86_400_000,
  /** One mean sidereal day (86164.0905 s): the stars return to the same place. */
  siderealDay: 86_164_090.5,
} as const;
export type StepSize = keyof typeof STEP_SIZES_MS;

/** One mean sidereal month (27.321661 d): the Moon returns to the same inertial longitude. */
export const SIDEREAL_MONTH_MS = 27.321661 * 86_400_000;
/** One mean tropical year (365.2422 d): the Sun returns to the equinox. */
export const TROPICAL_YEAR_MS = 365.2422 * 86_400_000;

export const WINDOW_DURATIONS_MS = {
  day: 86_400_000,
  week: 7 * 86_400_000,
  month: 30 * 86_400_000,
  year: 365 * 86_400_000,
} as const;
export type WindowDuration = keyof typeof WINDOW_DURATIONS_MS;

export interface PlaybackAnchor {
  readonly anchorUtcMs: number;
  readonly anchorPerfMs: number;
  readonly speed: number;
}

export function isInside(utcMs: number, window: TimeWindow): boolean {
  return utcMs >= window.startMs && utcMs <= window.endMs;
}

export function clampToWindow(utcMs: number, window: TimeWindow): number {
  return Math.min(window.endMs, Math.max(window.startMs, utcMs));
}

/** Simulated instant at real time `nowPerfMs`; `atBound` says playback reached the window edge in its direction. */
export function playbackInstant(anchor: PlaybackAnchor, nowPerfMs: number, window: TimeWindow): { utcMs: number; atBound: boolean } {
  const elapsed = Math.max(0, nowPerfMs - anchor.anchorPerfMs);
  const raw = Math.round(anchor.anchorUtcMs + elapsed * anchor.speed);
  const utcMs = clampToWindow(raw, window);
  const atBound = (anchor.speed > 0 && utcMs >= window.endMs) || (anchor.speed < 0 && utcMs <= window.startMs);
  return { utcMs, atBound };
}

/** One manual step forward (+1) or backward (−1), clamped to the window. */
export function stepInstant(utcMs: number, stepMs: number, direction: 1 | -1, window: TimeWindow): number {
  return clampToWindow(Math.round(utcMs + direction * stepMs), window);
}

/** Window of `durationMs` centred on `utcMs`, shifted (not shrunk) to stay inside the supported range. */
export function windowAround(utcMs: number, durationMs: number, range: TimeWindow = SUPPORTED_RANGE): TimeWindow {
  const duration = Math.min(durationMs, range.endMs - range.startMs);
  let start = Math.round(utcMs - duration / 2);
  start = Math.min(Math.max(start, range.startMs), range.endMs - duration);
  return { startMs: start, endMs: start + duration };
}

/** Fraction [0, 1] of `utcMs` within the window (timeline slider position). */
export function windowFraction(utcMs: number, window: TimeWindow): number {
  const span = window.endMs - window.startMs;
  return span > 0 ? (clampToWindow(utcMs, window) - window.startMs) / span : 0;
}

/**
 * Times of a trace: a grid aligned to multiples of `stepMs` since the Unix epoch covering [centre − half, centre + half].
 * Alignment lets successive traces during playback reuse cached samples (decimation + cache-friendliness).
 */
export function traceGrid(centreMs: number, halfSpanMs: number, stepMs: number): number[] {
  const first = Math.ceil((centreMs - halfSpanMs) / stepMs);
  const last = Math.floor((centreMs + halfSpanMs) / stepMs);
  const times: number[] = [];
  for (let k = first; k <= last; k += 1) times.push(k * stepMs);
  return times;
}
