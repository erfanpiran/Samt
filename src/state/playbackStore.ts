import { create } from 'zustand';
import {
  STEP_SIZES_MS,
  WINDOW_DURATIONS_MS,
  clampToWindow,
  isInside,
  playbackInstant,
  stepInstant,
  windowAround,
  type PlaybackAnchor,
  type StepSize,
  type TimeWindow,
  type WindowDuration,
} from '../core/time/playback';
import { useObserverStore } from './observerStore';

/**
 * Simulation-time controls (P05). The ONE instant stays in the observer store (UTC ms); this store only drives it:
 * play/pause with an elapsed-time anchor, signed speed, single steps, a bounded timeline window, reset to the window
 * start. Real time comes from an injectable clock (performance.now by default) so tests are deterministic.
 */

export interface PlaybackState {
  playing: boolean;
  speed: number;
  stepSize: StepSize;
  windowDuration: WindowDuration;
  window: TimeWindow;
  anchor: PlaybackAnchor | null;
  play(): void;
  pause(): void;
  toggle(): void;
  setSpeed(speed: number): void;
  setStepSize(size: StepSize): void;
  step(direction: 1 | -1): void;
  reset(): void;
  setWindowDuration(duration: WindowDuration): void;
  seekFraction(fraction: number): void;
  /** Advances the instant from elapsed real time; called by the UI loop (once per animation frame while playing). */
  tick(nowPerfMs?: number): void;
}

let clock: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** Test hook: replace the real-time clock. */
export function setPlaybackClock(next: () => number): void {
  clock = next;
}

/** True while the store itself writes the instant (so the observer subscription does not treat it as a manual edit). */
let writing = false;
function writeInstant(utcMs: number): void {
  writing = true;
  try {
    useObserverStore.getState().setUtcMs(utcMs);
  } finally {
    writing = false;
  }
}

const initialUtc = useObserverStore.getState().utcMs;

export const usePlaybackStore = create<PlaybackState>()((set, get) => ({
  playing: false,
  speed: 3600,
  stepSize: 'hour',
  windowDuration: 'day',
  window: windowAround(initialUtc, WINDOW_DURATIONS_MS.day),
  anchor: null,

  play: () => {
    const { window, speed } = get();
    let utc = clampToWindow(useObserverStore.getState().utcMs, window);
    // At the bound in the playing direction: start again from the other end (otherwise play would stop at once).
    if (speed > 0 && utc >= window.endMs) utc = window.startMs;
    if (speed < 0 && utc <= window.startMs) utc = window.endMs;
    writeInstant(utc);
    set({ playing: true, anchor: { anchorUtcMs: utc, anchorPerfMs: clock(), speed } });
  },
  pause: () => {
    if (get().playing) get().tick();
    set({ playing: false, anchor: null });
  },
  toggle: () => (get().playing ? get().pause() : get().play()),
  setSpeed: (speed) => {
    if (!Number.isFinite(speed) || speed === 0) return;
    if (get().playing) {
      get().tick();
      set({ speed, anchor: { anchorUtcMs: useObserverStore.getState().utcMs, anchorPerfMs: clock(), speed } });
    } else set({ speed });
  },
  setStepSize: (stepSize) => set({ stepSize }),
  step: (direction) => {
    if (get().playing) get().pause();
    writeInstant(stepInstant(useObserverStore.getState().utcMs, STEP_SIZES_MS[get().stepSize], direction, get().window));
  },
  reset: () => {
    if (get().playing) set({ playing: false, anchor: null });
    writeInstant(get().window.startMs);
  },
  setWindowDuration: (windowDuration) => {
    const window = windowAround(useObserverStore.getState().utcMs, WINDOW_DURATIONS_MS[windowDuration]);
    set({ windowDuration, window });
    const utc = useObserverStore.getState().utcMs;
    if (!isInside(utc, window)) writeInstant(clampToWindow(utc, window));
    if (get().playing) set({ anchor: { anchorUtcMs: useObserverStore.getState().utcMs, anchorPerfMs: clock(), speed: get().speed } });
  },
  seekFraction: (fraction) => {
    const { window } = get();
    const f = Math.min(1, Math.max(0, fraction));
    const utc = Math.round((window.startMs + f * (window.endMs - window.startMs)) / 60_000) * 60_000;
    writeInstant(clampToWindow(utc, window));
    if (get().playing) set({ anchor: { anchorUtcMs: useObserverStore.getState().utcMs, anchorPerfMs: clock(), speed: get().speed } });
  },
  tick: (nowPerfMs) => {
    const { playing, anchor, window } = get();
    if (!playing || !anchor) return;
    const { utcMs, atBound } = playbackInstant(anchor, nowPerfMs ?? clock(), window);
    writeInstant(utcMs);
    if (atBound) set({ playing: false, anchor: null });
  },
}));

// A manual time edit (UTC/local field, Now, steps outside the window) recentres the window when needed and re-anchors
// running playback, so playback continues from the edited instant.
useObserverStore.subscribe((next, previous) => {
  if (writing || next.utcMs === previous.utcMs) return;
  const state = usePlaybackStore.getState();
  if (!isInside(next.utcMs, state.window)) usePlaybackStore.setState({ window: windowAround(next.utcMs, WINDOW_DURATIONS_MS[state.windowDuration]) });
  if (state.playing) usePlaybackStore.setState({ anchor: { anchorUtcMs: next.utcMs, anchorPerfMs: clock(), speed: state.speed } });
});
