// Writes (or with --check, verifies) docs/reports/p02-geometry-report.md from the pure geometry core and prints it.
// Built by vite.report.config.ts into .tmp/geometry-report/geometry-report.mjs and run with plain Node.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildGeometryReport } from '../src/core/geometry/report';

const target = resolve(process.cwd(), 'docs/reports/p02-geometry-report.md');
const report = buildGeometryReport();

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(target, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    // missing file is a mismatch
  }
  if (current !== report) {
    console.error('docs/reports/p02-geometry-report.md is out of date: run "npm run geometry:report".');
    process.exit(1);
  }
  console.info('docs/reports/p02-geometry-report.md is up to date.');
} else {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, report, 'utf8');
  process.stdout.write(report);
  console.info(`\nwritten: ${target}`);
}
