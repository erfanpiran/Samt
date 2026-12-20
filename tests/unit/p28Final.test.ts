import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CIRCLE_SNAP_DEG,
  DEFAULT_POINT_SNAP_DEG,
  findMagneticSnap,
  type SnapTargetCircle,
  type SnapTargetPoint,
} from '../../src/core/geometry/snap';
import { AUTHOR_PROFILE } from '../../src/shared/author';
import { ALLOWED_EXTERNAL_URLS } from '../../src/shared/bridge';
import { fa as faMessages } from '../../src/ui/i18n/messages';
import { olympiadFa } from '../../src/ui/i18n/olympiad';
import { learningFa } from '../../src/ui/i18n/learning';

const DEG = Math.PI / 180;

describe('Stage P28 final brand lock, snap thresholds, and Persian terminology', () => {
  it('locks SAMT subtitle and GitHub URL consistently', () => {
    expect(AUTHOR_PROFILE.appNameEn).toBe('SAMT');
    expect(AUTHOR_PROFILE.subtitleEn).toBe('Spherical Astronomy Modeling Toolkit');
    expect(AUTHOR_PROFILE.subtitleFa).toBe('ابزار مدل‌سازی نجوم کروی');
    expect(AUTHOR_PROFILE.githubUrl).toBe('https://github.com/erfanpiran/Samt');
    expect(ALLOWED_EXTERNAL_URLS).toContain('https://github.com/erfanpiran/Samt');
    expect(ALLOWED_EXTERNAL_URLS).toHaveLength(3);
  });

  it('snaps points (including user construction points) within 6° and great circles within 3.5°', () => {
    expect(DEFAULT_POINT_SNAP_DEG).toBe(6);
    expect(DEFAULT_CIRCLE_SNAP_DEG).toBe(3.5);

    const points: SnapTargetPoint[] = [
      { id: 'ncp', label: 'P', eqj: [0, 0, 1], kind: 'reference' },
      { id: 'u1', label: 'S1', eqj: [1, 0, 0], kind: 'construction' },
    ];
    const circles: SnapTargetCircle[] = [
      { id: 'equator', label: 'Equator', normalEqj: [0, 0, 1] },
    ];

    // 5° off P snaps strictly to P [0, 0, 1]
    const nearP = findMagneticSnap([Math.sin(5 * DEG), 0, Math.cos(5 * DEG)], points, circles);
    expect(nearP?.targetKind).toBe('point');
    expect(nearP?.id).toBe('ncp');
    expect(nearP?.snappedEqj).toEqual([0, 0, 1]);

    // 5.5° off user construction point S1 snaps to S1
    const nearUser = findMagneticSnap([Math.cos(5.5 * DEG), Math.sin(5.5 * DEG), 0], points, circles);
    expect(nearUser?.targetKind).toBe('point');
    expect(nearUser?.id).toBe('u1');

    // 3° off equator (far from S1) snaps to equator circle
    const nearEq = findMagneticSnap([0, Math.cos(3 * DEG), Math.sin(3 * DEG)], points, circles);
    expect(nearEq?.targetKind).toBe('circle');
    expect(nearEq?.id).toBe('equator');
    expect(Math.abs(nearEq?.snappedEqj[2] ?? 1)).toBeLessThan(1e-12);

    // 4.5° off equator does NOT snap to circle (outside 3.5°)
    const farEq = findMagneticSnap([0, Math.cos(4.5 * DEG), Math.sin(4.5 * DEG)], points, circles);
    expect(farEq).toBeNull();
  });

  it('uses standard astronomical Persian names for equinoxes and solstices', () => {
    expect(faMessages['events.march-equinox']).toContain('اعتدال بهاری');
    expect(faMessages['events.june-solstice']).toContain('انقلاب تابستانی');
    expect(faMessages['events.september-equinox']).toContain('اعتدال پاییزی');
    expect(faMessages['events.december-solstice']).toContain('انقلاب زمستانی');
    expect(olympiadFa['olympiad.juneSolstice']).toContain('انقلاب تابستانی');
    expect(olympiadFa['olympiad.decSolstice']).toContain('انقلاب زمستانی');
    expect(learningFa['learning.overlayNote.triple-sun-paths']).toContain('انقلاب تابستانی');
    expect(learningFa['learning.overlayNote.triple-sun-paths']).toContain('انقلاب زمستانی');
  });
});
