import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildGeometryReport } from '../../../src/core/geometry/report';

describe('geometry report (deterministic demonstration)', () => {
  const report = buildGeometryReport();

  it('is deterministic', () => {
    expect(buildGeometryReport()).toBe(report);
  });

  it('contains the octant results', () => {
    expect(report).toContain('| angle sum (degrees) | 270.000000000 | 270 |');
    expect(report).toContain('1.57079632679'); // π/2 to 12 digits
    expect(report).not.toContain('NaN');
  });

  it('matches the committed docs/reports/p02-geometry-report.md (run `npm run geometry:report` after changes)', () => {
    const committed = readFileSync(resolve(__dirname, '../../../docs/reports/p02-geometry-report.md'), 'utf8').replace(/\r\n/g, '\n');
    expect(committed).toBe(report);
  });
});
