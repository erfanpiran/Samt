import { describe, expect, it } from 'vitest';
import rawLessons from '../../src/core/problems/lessons.json';
import { validateLessonCatalog } from '../../src/core/problems/schema';
import { resolveTheme, type SphereVisualStyle } from '../../src/shared/appearance';
import { mergePersisted, useLabStore } from '../../src/state/labStore';

describe('Stage P22 — persistence, sphere visual styles & Lesson 0', () => {
  it('migrates legacy sal.ui.v1 settings cleanly with P22 defaults and rejects invalid values', () => {
    const base = useLabStore.getState();
    const migrated = mergePersisted({ language: 'en', appTheme: 'dark' }, base);
    expect(migrated.uiVerbosity).toBe('guided');
    expect(migrated.sphereStyle).toBe('monochrome');
    expect(migrated.hideAllLabels).toBe(false);

    const saved = mergePersisted({ uiVerbosity: 'minimal', sphereStyle: 'wireframe', hideAllLabels: true }, base);
    expect(saved.uiVerbosity).toBe('minimal');
    expect(saved.sphereStyle).toBe('wireframe');
    expect(saved.hideAllLabels).toBe(true);

    const invalid = mergePersisted({ uiVerbosity: 'loud', sphereStyle: 'neon', hideAllLabels: 'yes' }, base);
    expect(invalid.uiVerbosity).toBe('guided');
    expect(invalid.sphereStyle).toBe('monochrome');
    expect(invalid.hideAllLabels).toBe(false);
  });

  it('preserves red-mode R >= 2G and R >= 2B invariant across all 3 sphereStyles and bounded intensities', () => {
    const styles: readonly SphereVisualStyle[] = ['monochrome', 'classic', 'wireframe'];
    for (const style of styles) {
      for (const level of [0.6, 0.85, 1.0]) {
        const theme = resolveTheme('red', level, style);
        expect(theme.sphereStyle).toBe(style);
        for (const color of Object.values(theme.colors)) {
          const r = parseInt(color.slice(1, 3), 16);
          const g = parseInt(color.slice(3, 5), 16);
          const b = parseInt(color.slice(5, 7), 16);
          expect(r).toBeGreaterThanOrEqual(g * 2);
          expect(r).toBeGreaterThanOrEqual(b * 2);
        }
      }
    }
    expect(resolveTheme('light', 0.85, 'classic').colors['sphere-centre']).toBe('#f8faff');
    expect(resolveTheme('light', 0.85, 'monochrome').colors['sphere-centre']).toBe('#ffffff');
    expect(resolveTheme('dark', 0.85, 'classic').colors['sphere-edge']).toBe('#243049');
  });

  it('validates lessons.json with Lesson 0 (4 Smart spherical trig proofs) first', () => {
    const parsed = validateLessonCatalog(rawLessons);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.lessons).toHaveLength(6);
    const l0 = parsed.value.lessons[0]!;
    expect(l0.id).toBe('lesson-00-spherical-trig-proofs');
    expect(l0.order).toBe(0);
    expect(l0.steps).toHaveLength(4);
    expect(l0.steps[1]!.formula).toContain('cos a = cos b');
    expect(l0.steps[2]!.formula).toContain('sin a / sin A');
    expect(l0.steps[3]!.formula).toContain('C = 90°');
  });
});
