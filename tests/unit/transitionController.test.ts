import { describe, expect, it, vi } from 'vitest';
import { easeOutCubic, TransitionController } from '../../src/render/transitionController';
import { isReducedMotionActive } from '../../src/shared/appearance';
import { mergePersisted, useLabStore } from '../../src/state/labStore';

describe('Stage P23 TransitionController', () => {
  it('easeOutCubic satisfies endpoints, clamps bounds, and increases monotonically', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(-0.5)).toBe(0);
    expect(easeOutCubic(1.5)).toBe(1);
    let prev = -1;
    for (let i = 0; i <= 20; i += 1) {
      const value = easeOutCubic(i / 20);
      expect(value).toBeGreaterThanOrEqual(prev);
      prev = value;
    }
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 10);
  });

  it('tick returns true mid-tween and false once complete (idle termination)', () => {
    let clock = 100;
    const ctrl = new TransitionController(() => clock);
    const values: number[] = [];
    const onComplete = vi.fn();

    ctrl.start('camera', { durationMs: 200, onUpdate: (t) => values.push(t), onComplete });
    expect(ctrl.hasActive()).toBe(true);

    clock = 150;
    expect(ctrl.tick(clock)).toBe(true);
    expect(values[values.length - 1]).toBeCloseTo(easeOutCubic(0.25), 10);
    expect(onComplete).not.toHaveBeenCalled();

    clock = 300;
    expect(ctrl.tick(clock)).toBe(false);
    expect(values[values.length - 1]).toBe(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(ctrl.hasActive()).toBe(false);
    expect(ctrl.tick(400)).toBe(false);
  });

  it('holds t = 0 until delayMs elapses', () => {
    let clock = 0;
    const ctrl = new TransitionController(() => clock);
    const values: number[] = [];

    ctrl.start('pzx-reveal:px', { delayMs: 140, durationMs: 280, onUpdate: (t) => values.push(t) });
    expect(values).toEqual([0]);

    clock = 100;
    expect(ctrl.tick(clock)).toBe(true);
    expect(values[values.length - 1]).toBe(0);

    clock = 280;
    expect(ctrl.tick(clock)).toBe(true);
    expect(values[values.length - 1]).toBeCloseTo(easeOutCubic(0.5), 10);

    clock = 420;
    expect(ctrl.tick(clock)).toBe(false);
    expect(values[values.length - 1]).toBe(1);
  });

  it('cancels individual or all tweens and replaces existing channel cleanly', () => {
    let clock = 0;
    const ctrl = new TransitionController(() => clock);
    const first = vi.fn();
    const firstDone = vi.fn();
    const second = vi.fn();
    const other = vi.fn();

    ctrl.start('camera', { durationMs: 300, onUpdate: first, onComplete: firstDone });
    ctrl.start('symbol-pulse:pz', { durationMs: 220, onUpdate: other });
    ctrl.start('camera', { durationMs: 100, onUpdate: second });

    clock = 50;
    ctrl.tick(clock);
    expect(first).not.toHaveBeenCalled();
    expect(firstDone).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(easeOutCubic(0.5));
    expect(other).toHaveBeenCalled();

    ctrl.cancel('symbol-pulse:pz');
    expect(ctrl.activeCount).toBe(1);
    ctrl.cancelAll();
    expect(ctrl.hasActive()).toBe(false);
    expect(ctrl.tick(500)).toBe(false);
  });

  it('completes synchronously when reducedMotion is true or durationMs <= 0', () => {
    const ctrl = new TransitionController(() => 0);
    const values: number[] = [];
    const onComplete = vi.fn();

    ctrl.start('camera', { durationMs: 420, onUpdate: (t) => values.push(t), onComplete }, true);
    expect(values).toEqual([1]);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(ctrl.hasActive()).toBe(false);

    ctrl.start('zero', { durationMs: 0, onUpdate: (t) => values.push(t), onComplete }, false);
    expect(values).toEqual([1, 1]);
    expect(onComplete).toHaveBeenCalledTimes(2);
    expect(ctrl.hasActive()).toBe(false);
  });
});

describe('Stage P23 reduceMotion preference', () => {
  it('defaults to false, persists safely across migrations, and toggles cleanly', () => {
    const base = useLabStore.getState();
    expect(mergePersisted(undefined, base).reduceMotion).toBe(false);
    expect(mergePersisted({ reduceMotion: 'yes' }, base).reduceMotion).toBe(false);
    expect(mergePersisted({ reduceMotion: true }, base).reduceMotion).toBe(true);

    base.setReduceMotion(true);
    expect(useLabStore.getState().reduceMotion).toBe(true);
    expect(isReducedMotionActive(true)).toBe(true);
    base.toggleReduceMotion();
    expect(useLabStore.getState().reduceMotion).toBe(false);
  });
});
