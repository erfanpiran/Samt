// Run from a clean Windows checkout. No signing, release upload or package manifest/lockfile mutation.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, statSync, copyFileSync } from 'node:fs';
import { resolve } from 'node:path';

if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('This distribution recipe requires Windows x64');
const run = (command, args, capture = false) => {
  const result = spawnSync(command, args, { encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit', env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' } });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited ${result.status}: ${result.stderr ?? ''}`);
  return result.stdout?.trim();
};
const status = run('git', ['status', '--porcelain'], true);
if (status) throw new Error('Distribution requires a clean checkout; preserve owner edits and use a separate local clone.');
const sourceCommit = run('git', ['rev-parse', 'HEAD'], true);
const sourceBranch = run('git', ['branch', '--show-current'], true);
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const version = process.env.SAL_DISTRIBUTION_VERSION ?? pkg.version;
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) throw new Error('Invalid distribution version');
process.env.SAL_DISTRIBUTION_VERSION = version;
run(process.execPath, ['scripts/setup-electron.mjs']);
run(process.execPath, ['node_modules/electron-vite/bin/electron-vite.js', 'build']);
run(process.execPath, ['scripts/distribution-notices.mjs']);
// Optional P14 remains a standalone local Node helper; never loaded by the app.
run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--config', 'vite.publish.config.ts']);
copyFileSync('.tmp/publish-report-tool/publish-report.mjs', '.tmp/distribution/publish-report.mjs');
copyFileSync('docs/PUBLISHING_FA.md', '.tmp/distribution/PUBLISHING_FA.md');
copyFileSync('docs/USER_GUIDE_FA.md', '.tmp/distribution/USER_GUIDE_FA.md');
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const manifest = { version, sourceCommit, sourceBranch, packageVersion: pkg.version, versionOverride: version !== pkg.version,
  lockfileSha256: sha('package-lock.json'), node: process.version, electron: pkg.devDependencies.electron,
  architecture: 'win32-x64', signed: false, publish: 'never',
  optionalPublishingHelper: { file: 'resources/distribution/publish-report.mjs', sha256: sha('.tmp/distribution/publish-report.mjs'), runtime: 'Node 24; Windows PowerShell for updates' } };
mkdirSync('.tmp/distribution', { recursive: true });
writeFileSync('.tmp/distribution/build-source.json', JSON.stringify(manifest, null, 2) + '\n');
run(process.execPath, ['node_modules/electron-builder/cli.js', '--win', '--x64', '--publish', 'never',
  `--config.extraMetadata.version=${version}`, `--config.electronDist=${resolve('node_modules/electron/dist')}`,
  ...(process.argv.includes('--dir') ? ['--dir'] : [])]);
const artifacts = readdirSync('release').filter(name => name.endsWith('.exe')).map(name => ({ name, bytes: statSync(resolve('release', name)).size, sha256: sha(resolve('release', name)) }));
writeFileSync('release/artifact-manifest.json', JSON.stringify({ ...manifest, artifacts }, null, 2) + '\n');
console.info(JSON.stringify({ ...manifest, artifacts }, null, 2));
