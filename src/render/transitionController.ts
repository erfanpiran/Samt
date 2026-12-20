/**
 * Pure, framework-agnostic demand-rendered tween engine for Stage P23 fluid geometry animations.
 * Zero React, DOM, Three.js, or Zustand imports.
 * Callers poll `hasActive()` / `tick(nowMs)` inside their render loop so idle scenes do 0 draws.
 */

export function easeOutCubic(t: number): number {
  const clamped = t <= 0 ? 0 : t >= 1 ? 1 : t;
  const inv = 1 - clamped;
  return 1 - inv * inv * inv;
}

export interface TweenOptions {
  readonly durationMs: number;
  readonly delayMs?: number;
  readonly onUpdate: (easedT: number) => void;
  readonly onComplete?: () => void;
}

interface ActiveTween {
  readonly startMs: number;
  readonly durationMs: number;
  readonly onUpdate: (easedT: number) => void;
  readonly onComplete: (() => void) | undefined;
}

function defaultNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export class TransitionController {
  private readonly active = new Map<string, ActiveTween>();

  constructor(private readonly now: () => number = defaultNow) {}

  /**
   * Starts (or replaces) a tween on a keyed channel.
   * When `reducedMotion` is true or `durationMs <= 0`, snaps synchronously to `t = 1` without registering.
   */
  start(channel: string, options: TweenOptions, reducedMotion = false): void {
    this.active.delete(channel);
    if (reducedMotion || !Number.isFinite(options.durationMs) || options.durationMs <= 0) {
      options.onUpdate(1);
      options.onComplete?.();
      return;
    }
    const delay = options.delayMs && Number.isFinite(options.delayMs) ? Math.max(0, options.delayMs) : 0;
    const tween: ActiveTween = {
      startMs: this.now() + delay,
      durationMs: options.durationMs,
      onUpdate: options.onUpdate,
      onComplete: options.onComplete,
    };
    this.active.set(channel, tween);
    if (delay > 0) options.onUpdate(0);
  }

  /**
   * Advances all active tweens to `nowMs`, removes completed ones, and returns `true` iff any tween remains active.
   */
  tick(nowMs: number = this.now()): boolean {
    if (this.active.size === 0) return false;
    const entries = [...this.active.entries()];
    for (const [channel, tween] of entries) {
      if (this.active.get(channel) !== tween) continue;
      if (nowMs < tween.startMs) {
        tween.onUpdate(0);
        continue;
      }
      const raw = Math.min(1, (nowMs - tween.startMs) / tween.durationMs);
      tween.onUpdate(easeOutCubic(raw));
      if (raw >= 1) {
        if (this.active.get(channel) === tween) this.active.delete(channel);
        tween.onComplete?.();
      }
    }
    return this.active.size > 0;
  }

  cancel(channel: string): void {
    this.active.delete(channel);
  }

  cancelAll(): void {
    this.active.clear();
  }

  hasActive(): boolean {
    return this.active.size > 0;
  }

  get activeCount(): number {
    return this.active.size;
  }
}
