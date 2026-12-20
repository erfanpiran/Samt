// Collect actual installed license texts, not just npm's license labels. Generated files are bundled as resources.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const output = resolve('.tmp/distribution');
mkdirSync(output, { recursive: true });
const packages = ['react', 'react-dom', 'scheduler', 'three', 'zustand', 'astronomy-engine', 'satellite.js', '@fontsource-variable/inter', '@fontsource-variable/vazirmatn', '@radix-ui/react-dropdown-menu', 'cmdk', 'lucide-react'];
let notices = '# SAMT (Spherical Astronomy Lab) — third-party notices\n\nApplication source: GPL-3.0-only (Copyright (C) 2026 Erfan Piran); these third-party grants apply to their respective components only.\n';
for (const name of packages) {
  const dir = resolve('node_modules', name);
  const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'));
  const licenseFile = name === 'satellite.js' || name === 'cmdk' ? 'LICENSE.md' : 'LICENSE';
  const license = name === 'astronomy-engine'
    ? readFileSync(resolve(dir, 'esm/astronomy.js'), 'utf8').split('*/')[0].replace('/**', '').replace('@preserve', '').trim()
    : readFileSync(resolve(dir, licenseFile), 'utf8');
  if (!license.includes('Copyright') && !license.includes('copyright')) throw new Error(`Missing license text: ${name}`);
  notices += `\n\n## ${name} ${pkg.version} (${pkg.license})\n\n${license.trim()}\n`;
}
notices += '\n\n## Natural Earth 5.1.2 — public domain\n\n' + readFileSync('assets/natural-earth/LICENSE.md', 'utf8');
notices += '\n\n## Electron / Chromium / Node\n\nSee LICENSE.electron.txt and LICENSES.chromium.html alongside this file. These are copied unchanged from the installed pinned Electron distribution.\n';
writeFileSync(resolve(output, 'THIRD_PARTY_NOTICES.txt'), notices);
writeFileSync(resolve(output, 'LICENSE.electron.txt'), readFileSync('node_modules/electron/dist/LICENSE'));
writeFileSync(resolve(output, 'LICENSES.chromium.html'), readFileSync('node_modules/electron/dist/LICENSES.chromium.html'));
for (const file of ['QUICKSTART_FA.md', 'RELEASE_NOTES_P12.md', 'VALIDATION_P12.md']) {
  writeFileSync(resolve(output, file), readFileSync(resolve('docs', file)));
}
console.info(`Notices and user documentation: ${output}`);
