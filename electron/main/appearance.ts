import { app } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bounded, resolveTheme, validTheme, type AppTheme } from '../../src/shared/appearance';
import { writeFileAtomic } from './saveImageDeps';

/** Only window appearance is mirrored here, never project data, credentials or paths. */
export function readWindowAppearance() {
  try { const p=JSON.parse(readFileSync(join(app.getPath('userData'),'appearance.json'),'utf8'));
    return resolveTheme(validTheme(p?.mode)?p.mode:'light',bounded(p?.intensity,0.6,1,0.85));
  } catch { return resolveTheme(); }
}
let writes: Promise<void> = Promise.resolve();
export function saveWindowAppearance(mode: AppTheme,intensity:number): Promise<void> {
  writes=writes.catch(()=>undefined).then(()=>writeFileAtomic(join(app.getPath('userData'),'appearance.json'),Buffer.from(JSON.stringify({version:1,mode,intensity}))));
  return writes;
}
