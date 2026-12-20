/** Geometric horizon contacts; bounded numerical search, not optical visibility. */
export interface SatellitePass { riseUtcMs: number | null; peakUtcMs: number; setUtcMs: number | null; maxElevationDeg: number }
export interface PassSearch { passes: SatellitePass[]; startUtcMs: number; endUtcMs: number; stepS: number }
export function findPasses(elevation: (utcMs: number) => number, startUtcMs: number, durationS = 86400, stepS = 20): PassSearch {
  if (![startUtcMs, durationS, stepS].every(Number.isFinite) || durationS <= 0 || durationS > 86400 || stepS < 1 || stepS > 60) throw new RangeError('pass search bounds');
  const endUtcMs = startUtcMs + durationS * 1000, passes: SatellitePass[] = [];
  const contact = (a: number, b: number): number => {
    const positive = elevation(a) >= 0;
    while (b - a > 100) { const mid = (a + b) / 2; if ((elevation(mid) >= 0) === positive) a = mid; else b = mid; }
    return (a + b) / 2;
  };
  let previousT = startUtcMs, previousH = elevation(startUtcMs);
  if (!Number.isFinite(previousH)) throw new RangeError('invalid elevation');
  let rise: number | null = null, active = previousH >= 0, bestT = startUtcMs, bestH = previousH;
  const finish = (set: number | null): void => {
    let lo = Math.max(rise ?? startUtcMs, bestT - stepS * 1000), hi = Math.min(set ?? endUtcMs, bestT + stepS * 1000);
    for (let i = 0; i < 32; i++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (elevation(a) > elevation(b)) hi = b; else lo = a; }
    const peakUtcMs = (lo + hi) / 2;
    passes.push({ riseUtcMs: rise, peakUtcMs, setUtcMs: set, maxElevationDeg: elevation(peakUtcMs) });
  };
  while (previousT < endUtcMs) {
    const t = Math.min(endUtcMs, previousT + stepS * 1000), h = elevation(t);
    if (!Number.isFinite(h)) throw new RangeError('invalid elevation');
    if (!active && previousH < 0 && h >= 0) { active = true; rise = contact(previousT, t); bestT = t; bestH = h; }
    if (active && h > bestH) { bestT = t; bestH = h; }
    if (active && previousH >= 0 && h < 0) { finish(contact(previousT, t)); active = false; }
    previousT = t; previousH = h;
  }
  if (active) finish(null);
  return { passes, startUtcMs, endUtcMs, stepS };
}
