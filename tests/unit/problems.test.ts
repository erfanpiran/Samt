import { describe, expect, it } from 'vitest';
import rawProblems from '../../src/core/problems/catalog.json';
import rawLessons from '../../src/core/problems/lessons.json';
import {
  gradeChoiceAnswer,
  gradeNumericAnswer,
  validateLessonCatalog,
  validateProblemCatalog,
} from '../../src/core/problems/schema';
import {
  buildAnalemmaCsv,
  buildEclipseContactsCsv,
  buildGnomonCsv,
  csvDataCell,
} from '../../src/core/problems/csvExport';
import { unitVector } from '../../src/core/geometry/vector';
import type { DailyShadowTrace } from '../../src/core/gnomon/dailyTrace';
import type { LocalEclipse } from '../../src/core/eclipses/model';

describe('Stage P25 — sal.problem.v1 (v2 bank) & sal.lesson.v1 validators', () => {
  it('validates the bundled Olympiad problem catalog v2 (31 problems, 49 questions)', () => {
    const result = validateProblemCatalog(rawProblems);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.problems).toHaveLength(31);
    expect(result.value.problems.reduce((s, p) => s + p.questions.length, 0)).toBe(49);
    expect(result.value.schemaVersion).toBe('sal.problem.v1');
    expect(result.value.author).toBe('Erfan Piran');
  });

  it('validates the bundled Guided Lessons catalog (6 lessons, including Lesson 0)', () => {
    const result = validateLessonCatalog(rawLessons);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.lessons).toHaveLength(6);
    expect(result.value.lessons.map((l) => l.order)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('rejects unknown schema versions, extra keys, non-finite answers, and script text', () => {
    expect(validateProblemCatalog({ ...rawProblems, schemaVersion: 'sal.problem.v9' }).ok).toBe(false);
    expect(validateProblemCatalog({ ...rawProblems, extra: true }).ok).toBe(false);
    const badNum = structuredClone(rawProblems);
    (badNum.problems[0]!.questions[0] as { answer: number }).answer = Number.NaN;
    expect(validateProblemCatalog(badNum).ok).toBe(false);
    const badScript = structuredClone(rawProblems);
    badScript.problems[0]!.title.en = '<script>alert(1)</script>';
    expect(validateProblemCatalog(badScript).ok).toBe(false);
    const badTol = structuredClone(rawProblems);
    badTol.problems[0]!.questions[0]!.tolerance = 0;
    expect(validateProblemCatalog(badTol).ok).toBe(false);

    expect(validateLessonCatalog({ ...rawLessons, schemaVersion: 'sal.lesson.v2' }).ok).toBe(false);
    const badCheckpoint = structuredClone(rawLessons);
    badCheckpoint.lessons[1]!.steps[0]!.checkpoint!.correctIndex = 99;
    expect(validateLessonCatalog(badCheckpoint).ok).toBe(false);
  });
});

describe('Stage P25 — problem bank v2 structural audit', () => {
  const parsed = validateProblemCatalog(rawProblems);
  if (!parsed.ok) throw new Error(parsed.error);

  it('verifies every problem has unique id, bilingual text, solutionSteps, and finite positive tolerances', () => {
    const ids = new Set<string>();
    for (const p of parsed.value.problems) {
      expect(ids.has(p.id)).toBe(false);
      ids.add(p.id);
      expect(p.title.en.length).toBeGreaterThan(0);
      expect(p.title.fa.length).toBeGreaterThan(0);
      expect(p.solutionSteps.length).toBeGreaterThan(0);
      for (const q of p.questions) {
        if (q.type === 'numeric') {
          expect(Number.isFinite(q.answer)).toBe(true);
          expect(q.tolerance).toBeGreaterThan(0);
        }
      }
    }
  });

  it('verifies Stage 7B new problems (oly-25..oly-28) match exact closed-form astronomy & projection math', () => {
    const DEG = Math.PI / 180;
    const byId = new Map(parsed.value.problems.map((p) => [p.id, p]));
    const numAns = (pid: string, qid: string) => {
      const q = byId.get(pid)?.questions.find((item) => item.id === qid);
      if (!q || q.type !== 'numeric') throw new Error(`missing numeric ${pid}:${qid}`);
      return q;
    };

    const om30 = 2 * Math.PI * (1 - Math.cos(30 * DEG));
    expect(gradeNumericAnswer(om30.toFixed(4), numAns('oly-25-spherical-cap-solid-angle', 'q25a').answer, numAns('oly-25-spherical-cap-solid-angle', 'q25a').tolerance).status).toBe('correct');
    expect(gradeNumericAnswer(((om30 / (4 * Math.PI)) * 100).toFixed(2), numAns('oly-25-spherical-cap-solid-angle', 'q25b').answer, numAns('oly-25-spherical-cap-solid-angle', 'q25b').tolerance).status).toBe('correct');

    const excess = (90 + 75 + 60 - 180) * DEG;
    expect(gradeNumericAnswer(excess.toFixed(4), numAns('oly-26-girard-excess-earth-area', 'q26a').answer, numAns('oly-26-girard-excess-earth-area', 'q26a').tolerance).status).toBe('correct');
    expect(gradeNumericAnswer((6371 * 6371 * excess).toFixed(0), numAns('oly-26-girard-excess-earth-area', 'q26b').answer, numAns('oly-26-girard-excess-earth-area', 'q26b').tolerance).status).toBe('correct');

    expect(gradeNumericAnswer((1 / Math.cos(60 * DEG) ** 2).toFixed(2), numAns('oly-27-mercator-area-distortion', 'q27a').answer, numAns('oly-27-mercator-area-distortion', 'q27a').tolerance).status).toBe('correct');
    expect(gradeNumericAnswer((1 / Math.cos(45 * DEG) ** 2).toFixed(2), numAns('oly-27-mercator-area-distortion', 'q27b').answer, numAns('oly-27-mercator-area-distortion', 'q27b').tolerance).status).toBe('correct');

    const stereoR = 10 * Math.tan(((90 - 30) / 2) * DEG);
    expect(gradeNumericAnswer(stereoR.toFixed(2), numAns('oly-28-polar-stereographic-radius', 'q28a').answer, numAns('oly-28-polar-stereographic-radius', 'q28a').tolerance).status).toBe('correct');
  });

  it('verifies Stage 8 new problems (oly-29..oly-31) match exact closed-form vector & rotating-zenith math', () => {
    const DEG = Math.PI / 180;
    const RAD = 180 / Math.PI;
    const byId = new Map(parsed.value.problems.map((p) => [p.id, p]));
    const numAns = (pid: string, qid: string) => {
      const q = byId.get(pid)?.questions.find((item) => item.id === qid);
      if (!q || q.type !== 'numeric') throw new Error(`missing numeric ${pid}:${qid}`);
      return q;
    };

    // oly-29: cos(35°) = sin²φ + cos²φ cos(45°) (accepts both solar 38.21° and sidereal 38.39°)
    const phi29Solar = Math.asin(Math.sqrt((Math.cos(35 * DEG) - Math.cos(45 * DEG)) / (1 - Math.cos(45 * DEG)))) * RAD;
    const phi29Sid = Math.asin(Math.sqrt((Math.cos(35 * DEG) - Math.cos((45 * 86400 / 86164.0905) * DEG)) / (1 - Math.cos((45 * 86400 / 86164.0905) * DEG)))) * RAD;
    const q29 = numAns('oly-29-four-stars-same-azimuth', 'q29a');
    expect(gradeNumericAnswer(phi29Solar.toFixed(2), q29.answer, q29.tolerance).status).toBe('correct');
    expect(gradeNumericAnswer(phi29Sid.toFixed(2), q29.answer, q29.tolerance).status).toBe('correct');

    // oly-30: Procyon & Sirius perpendicular bisector tangency (negative South latitude where h > 0°)
    const toVec = (raHours: number, decDeg: number): [number, number, number] => {
      const ra = raHours * 15 * DEG;
      const d = decDeg * DEG;
      return [Math.cos(d) * Math.cos(ra), Math.cos(d) * Math.sin(ra), Math.sin(d)];
    };
    const a = toVec(7 + 39 / 60, 5.22);
    const b = toVec(6 + 49 / 60, -16.72);
    const m: [number, number, number] = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const mLen = Math.hypot(m[0], m[1], m[2]);
    const phi30 = -(90 - Math.asin(Math.abs(m[2]) / mLen) * RAD);
    const q30 = numAns('oly-30-equal-altitude-tangency', 'q30a');
    expect(gradeNumericAnswer(phi30.toFixed(2), q30.answer, q30.tolerance).status).toBe('correct');

    // oly-31: cos η = sin(35.69°) / cos(23.44°)
    const eta = Math.acos(Math.sin(35.69 * DEG) / Math.cos(23.44 * DEG)) * RAD;
    const q31 = numAns('oly-31-vector-horizon-setting-angle', 'q31a');
    expect(gradeNumericAnswer(eta.toFixed(2), q31.answer, q31.tolerance).status).toBe('correct');
  });
});

describe('Stage P19 — grading helpers', () => {
  it('supports ASCII, Persian digits, decimal comma, boundary tolerances, and rejects junk', () => {
    expect(gradeNumericAnswer('37.29', 37.2924, 0.15).status).toBe('correct');
    expect(gradeNumericAnswer('۳۷٫۲۹', 37.2924, 0.15).status).toBe('correct');
    expect(gradeNumericAnswer('37,4424', 37.2924, 0.15).status).toBe('correct');
    expect(gradeNumericAnswer('37.5', 37.2924, 0.15).status).toBe('incorrect');
    expect(gradeNumericAnswer('abc', 10, 1).status).toBe('invalid');
    expect(gradeNumericAnswer('', 10, 1).status).toBe('invalid');
    expect(gradeChoiceAnswer(null, 1)).toBe('unanswered');
    expect(gradeChoiceAnswer(1, 1)).toBe('correct');
    expect(gradeChoiceAnswer(0, 1)).toBe('incorrect');
  });
});

describe('Stage P19 — IOAA CSV builders', () => {
  it('guards text formula injection while keeping negative numbers numeric', () => {
    expect(csvDataCell(-14.25)).toBe('-14.25');
    expect(csvDataCell('=cmd|test')).toBe('"\'=cmd|test"');
    expect(csvDataCell('he said "hi"')).toBe('"he said ""hi"""');
    expect(csvDataCell(null)).toBe('');
  });

  it('builds Gnomon, Analemma, and Eclipse contacts CSVs with CRLF and unit headers', () => {
    const sun = unitVector([0, 1, 1]);
    if (!sun.ok) throw new Error('bad vec');
    const trace: DailyShadowTrace = {
      schema: 'sal.gnomon-trace.v1',
      day: { date: '2026-06-21', timeZone: 'UTC', startUtcMs: Date.UTC(2026, 5, 21), endUtcMs: Date.UTC(2026, 5, 22) },
      site: { latitudeDeg: 35.69, longitudeDeg: 51.39, heightM: 0 },
      heightM: 1,
      stepMs: 300_000,
      model: 'topocentric-sun-centre-geometric-parallel-rays',
      solarNoonUtcMs: [],
      samples: [{ utcMs: Date.UTC(2026, 5, 21, 12, 0, 0), sunEnu: sun.value, shadow: { kind: 'finite', lengthM: 1, bearingDeg: 180, tipM: [0, -1, 0] } }],
    };
    const gCsv = buildGnomonCsv(trace);
    expect(gCsv.startsWith('utc_ms,utc_iso,local_time,time_zone,latitude_deg,longitude_deg,height_m,rod_height_m,')).toBe(true);
    expect(gCsv).toContain('\r\n');
    expect(gCsv).toContain('finite');

    const aCsv = buildAnalemmaCsv(
      [{ date: '2026-02-11', utcMs: Date.UTC(2026, 1, 11, 12, 0, 0), offsetSeconds: 0, resolution: 'ok', hourAngleDeg: -3.5, declinationDeg: -14.0, azimuthDeg: 175.2, altitudeDeg: 38.4 }],
      { year: 2026, hour: 12, minute: 0, timeZone: 'UTC', site: { latitudeDeg: 35.69, longitudeDeg: 51.39, heightM: 0 } },
    );
    expect(aCsv).toContain(',-3.5,-14,175.2,38.4');

    const localEclipse: LocalEclipse = {
      event: { type: 'lunar', kind: 'total', peakUtcMs: Date.UTC(2025, 2, 14, 6, 58, 0), deltaTSeconds: 69, obscuration: 1, peakLocation: null, contacts: [] },
      site: { latitudeDeg: 35.69, longitudeDeg: 51.39, heightM: 0 },
      status: 'available',
      kind: 'total',
      obscuration: 1,
      visibility: 'partly-above',
      contacts: [{ id: 'U1', utcMs: Date.UTC(2025, 2, 14, 5, 9, 0), sunAltitudeDeg: -15.2, moonAltitudeDeg: 12.1, visibilityAltitudeDeg: 12.1, altitudeConvention: 'geometric-moon-centre', aboveHorizon: true }],
    };
    const eCsv = buildEclipseContactsCsv(localEclipse);
    expect(eCsv).toContain('"U1"');
    expect(eCsv).toContain(',-15.2,12.1,12.1,true,');
  });
});
