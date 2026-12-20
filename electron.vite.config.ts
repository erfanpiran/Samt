import { resolveTheme } from './src/shared/appearance';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as { version: string };
// A clean tagged/source checkout may build an explicitly numbered local candidate without editing the lockfile.
const buildVersion = process.env['SAL_DISTRIBUTION_VERSION'] ?? pkg.version;
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(buildVersion)) throw new Error('Invalid distribution version');

/**
 * Content-Security-Policy for the renderer. Production is strict: scripts and styles only from the app itself,
 * no network connections, no plugins. Development additionally needs inline scripts/styles and a WebSocket
 * for Vite's hot reload; that relaxed policy is never emitted by `build`.
 */
const PRODUCTION_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const DEVELOPMENT_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' ws://localhost:* http://localhost:*",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');

const bootThemes=Object.fromEntries((['light','dark','red'] as const).map(mode=>[mode,resolveTheme(mode,1).colors]));
const appearanceBoot=`(()=>{let s={};try{const p=JSON.parse(localStorage.getItem('sal.ui.v1')||'{}');if(p.version===1&&p.state)s=p.state;}catch{}const mode=['light','dark','red'].includes(s.appTheme)?s.appTheme:'light';const root=document.documentElement;root.dataset.theme=mode;root.style.colorScheme=mode==='light'?'light':'dark';const colors=${JSON.stringify(bootThemes)}[mode];const level=typeof s.redIntensity==='number'&&Number.isFinite(s.redIntensity)?Math.max(.6,Math.min(1,s.redIntensity)):.85;for(const [role,hex]of Object.entries(colors)){const value=mode==='red'?'#'+[1,3,5].map(i=>Math.round(parseInt(hex.slice(i,i+2),16)*level).toString(16).padStart(2,'0')).join(''):hex;root.style.setProperty('--'+role,value);}root.style.backgroundColor='var(--bg)';})();`;
function cspPlugin(): Plugin {
  let isBuild = false;
  return {
    name: 'sal-csp',
    generateBundle() { this.emitFile({type:'asset',fileName:'appearance-init.js',source:appearanceBoot}); },
    configureServer(server) { server.middlewares.use('/appearance-init.js',(_req,res)=>{res.setHeader('Content-Type','text/javascript');res.end(appearanceBoot);}); },
    configResolved(config) {
      isBuild = config.command === 'build';
    },
    transformIndexHtml(html) {
      return html.replace('%CSP%', isBuild ? PRODUCTION_CSP : DEVELOPMENT_CSP).replace('<title>', '<script src="./appearance-init.js"></script><title>');
    },
  };
}

export default defineConfig({
  main: {
    build: {
      rollupOptions: { input: { index: resolve(__dirname, 'electron/main/index.ts') } },
    },
  },
  preload: {
    build: {
      rollupOptions: { input: { index: resolve(__dirname, 'electron/preload/index.ts') } },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src'),
    define: { __APP_VERSION__: JSON.stringify(buildVersion) },
    plugins: [react(), cspPlugin()],
    build: {
      rollupOptions: { input: { index: resolve(__dirname, 'src/index.html') } },
    },
  },
});
