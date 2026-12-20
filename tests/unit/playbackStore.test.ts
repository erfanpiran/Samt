import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SITE, useObserverStore } from '../../src/state/observerStore';
import { setPlaybackClock, usePlaybackStore } from '../../src/state/playbackStore';

const T0 = Date.UTC(2025, 2, 20, 18, 30);
let now = 0;
setPlaybackClock(() => now);

beforeEach(() => {
  now = 1000;
  useObserverStore.getState().setSite(DEFAULT_SITE);
  useObserverStore.getState().setUtcMs(T0);
  usePlaybackStore.setState({ playing: false, anchor: null, speed: 3600, stepSize: 'hour' });
  usePlaybackStore.getState().setWindowDuration('day');
});

const utc = (): number => useObserverStore.getState().utcMs;

describe('playback store', () => {
  it('plays from elapsed time: 2 s at 1 h/s advances 2 h regardless of tick count', () => {
    usePlaybackStore.getState().play();
    now = 2000;
    usePlaybackStore.getState().tick();
    now = 3000;
    usePlaybackStore.getState().tick();
    expect(utc()).toBe(T0 + 7_200_000);
    usePlaybackStore.getState().pause();
    now = 10_000;
    usePlaybackStore.getState().tick();
    expect(utc()).toBe(T0 + 7_200_000); // paused: time stays
  });

  it('changing speed while playing re-anchors (no jump)', () => {
    usePlaybackStore.getState().play();
    now = 2000; // +1 h
    usePlaybackStore.getState().setSpeed(-60);
    expect(utc()).toBe(T0 + 3_600_000);
    now = 3000; // −1 min
    usePlaybackStore.getState().tick();
    expect(utc()).toBe(T0 + 3_600_000 - 60_000);
  });

  it('stops at the window end and restarts from the other end on play', () => {
    const { window } = usePlaybackStore.getState();
    usePlaybackStore.getState().setSpeed(86_400);
    usePlaybackStore.getState().play();
    now = 1_000_000;
    usePlaybackStore.getState().tick();
    expect(utc()).toBe(window.endMs);
    expect(usePlaybackStore.getState().playing).toBe(false);
    usePlaybackStore.getState().play();
    expect(utc()).toBe(window.startMs);
  });

  it('single steps pause playback and are clamped; reset returns to the window start', () => {
    usePlaybackStore.getState().play();
    usePlaybackStore.getState().step(1);
    expect(usePlaybackStore.getState().playing).toBe(false);
    expect(utc()).toBe(T0 + 3_600_000);
    usePlaybackStore.getState().setStepSize('day');
    usePlaybackStore.getState().step(1);
    expect(utc()).toBe(usePlaybackStore.getState().window.endMs);
    usePlaybackStore.getState().reset();
    expect(utc()).toBe(usePlaybackStore.getState().window.startMs);
  });

  it('a manual time edit outside the window recentres it; inside a running playback it re-anchors', () => {
    const later = Date.UTC(2026, 0, 1, 12);
    useObserverStore.getState().setUtcMs(later);
    const { window } = usePlaybackStore.getState();
    expect(window.startMs).toBe(later - 43_200_000);
    usePlaybackStore.getState().play();
    now = 1500;
    useObserverStore.getState().setUtcMs(later + 60_000); // manual edit while playing
    now = 2500; // +1 s at 1 h/s from the edited instant
    usePlaybackStore.getState().tick();
    expect(utc()).toBe(later + 60_000 + 3_600_000);
  });

  it('seeking with the timeline maps the fraction to whole minutes inside the window', () => {
    usePlaybackStore.getState().seekFraction(0.25);
    const { window } = usePlaybackStore.getState();
    expect(utc()).toBe(window.startMs + 6 * 3_600_000);
    usePlaybackStore.getState().seekFraction(2);
    expect(utc()).toBe(window.endMs);
  });

  it('bodies move coherently with simulated time (Sun ≈ 15°/h across the observer’s sky)', () => {
    const sun0 = useObserverStore.getState().bodies.sun.topocentric.direction;
    const enu0 = useObserverStore.getState().frames.eqjToHorizontal;
    usePlaybackStore.getState().step(1);
    const enu1 = useObserverStore.getState().frames.eqjToHorizontal;
    const sun1 = useObserverStore.getState().bodies.sun.topocentric.direction;
    const local = (m: typeof enu0, v: readonly number[]) => [0, 1, 2].map((i) => m[i]![0]! * v[0]! + m[i]![1]! * v[1]! + m[i]![2]! * v[2]!);
    const a = local(enu0, sun0);
    const b = local(enu1, sun1);
    const angle = (Math.acos(a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) * 180) / Math.PI;
    expect(angle).toBeGreaterThan(10);
    expect(angle).toBeLessThan(16);
  });
});
