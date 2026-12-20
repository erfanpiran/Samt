import { describe, expect, it } from 'vitest';
import {
  SPEEDS,
  STEP_SIZES_MS,
  SUPPORTED_RANGE,
  clampToWindow,
  playbackInstant,
  stepInstant,
  traceGrid,
  windowAround,
  windowFraction,
} from '../../../src/core/time/playback';

const T0 = Date.UTC(2025, 2, 20, 18, 30);
const WINDOW = { startMs: T0 - 43_200_000, endMs: T0 + 43_200_000 };

describe('playback uses elapsed time, not frames', () => {
  it('the instant depends only on elapsed real time and speed', () => {
    const anchor = { anchorUtcMs: T0, anchorPerfMs: 1000, speed: 3600 };
    // 2 s of real time at 1 h/s = 2 h, whether reached in 1 frame or 120
    expect(playbackInstant(anchor, 3000, WINDOW).utcMs).toBe(T0 + 7_200_000);
    let last = 0;
    for (let frame = 0; frame <= 120; frame += 1) last = playbackInstant(anchor, 1000 + (2000 * frame) / 120, WINDOW).utcMs;
    expect(last).toBe(T0 + 7_200_000);
  });

  it('runs backwards with negative speeds and stops exactly at the window bounds', () => {
    const forward = playbackInstant({ anchorUtcMs: T0, anchorPerfMs: 0, speed: 86_400 }, 10_000, WINDOW);
    expect(forward).toEqual({ utcMs: WINDOW.endMs, atBound: true });
    const backward = playbackInstant({ anchorUtcMs: T0, anchorPerfMs: 0, speed: -3600 }, 1000, WINDOW);
    expect(backward).toEqual({ utcMs: T0 - 3_600_000, atBound: false });
    expect(playbackInstant({ anchorUtcMs: T0, anchorPerfMs: 0, speed: -86_400 }, 1e6, WINDOW)).toEqual({ utcMs: WINDOW.startMs, atBound: true });
  });

  it('a clock that goes backwards (or a stale anchor) never moves time the wrong way', () => {
    expect(playbackInstant({ anchorUtcMs: T0, anchorPerfMs: 5000, speed: 60 }, 4000, WINDOW).utcMs).toBe(T0);
  });

  it('offers real time and fast speeds in both directions', () => {
    expect(SPEEDS).toContain(1);
    expect(SPEEDS).toContain(86_400);
    expect(SPEEDS).toContain(-3600);
  });
});

describe('steps, windows and the supported range', () => {
  it('single steps are clamped to the window', () => {
    expect(stepInstant(T0, STEP_SIZES_MS.hour, 1, WINDOW)).toBe(T0 + 3_600_000);
    expect(stepInstant(T0, STEP_SIZES_MS.day, 1, WINDOW)).toBe(WINDOW.endMs);
    expect(stepInstant(T0, STEP_SIZES_MS.day, -1, WINDOW)).toBe(WINDOW.startMs);
    expect(STEP_SIZES_MS.siderealDay).toBeCloseTo(86_164_090.5, 1);
  });

  it('windows are centred and shifted to stay inside 1900–2100', () => {
    expect(windowAround(T0, 86_400_000)).toEqual({ startMs: T0 - 43_200_000, endMs: T0 + 43_200_000 });
    const early = windowAround(Date.UTC(1900, 0, 1, 1), 86_400_000);
    expect(early.startMs).toBe(SUPPORTED_RANGE.startMs);
    expect(early.endMs - early.startMs).toBe(86_400_000);
    const late = windowAround(Date.UTC(2100, 11, 31, 23), 7 * 86_400_000);
    expect(late.endMs).toBe(SUPPORTED_RANGE.endMs);
  });

  it('slider fraction and clamping', () => {
    expect(windowFraction(T0, WINDOW)).toBe(0.5);
    expect(windowFraction(WINDOW.endMs + 5, WINDOW)).toBe(1);
    expect(clampToWindow(0, WINDOW)).toBe(WINDOW.startMs);
  });

  it('trace grids are aligned to the step so successive traces share samples', () => {
    const step = 600_000;
    const a = traceGrid(T0 + 123_456, 3_600_000, step);
    const b = traceGrid(T0 + 723_456, 3_600_000, step);
    expect(a.every((t) => t % step === 0)).toBe(true);
    const shared = a.filter((t) => b.includes(t));
    expect(shared.length).toBeGreaterThanOrEqual(a.length - 2);
    expect(a.length).toBe(12);
  });
});
