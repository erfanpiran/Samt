/** Presentation only. No coordinate, epoch or scientific state enters this model. */
export type AppTheme = 'light' | 'dark' | 'red';
export type UiVerbosity = 'guided' | 'minimal' | 'super-minimal';
export type ImmersiveTeachingPref = 'ask' | 'always' | 'never';
export type SphereVisualStyle = 'monochrome' | 'classic' | 'wireframe';
export type ThemeRole = 'bg' | 'surface' | 'surface-strong' | 'border' | 'border-strong' | 'text' | 'text-muted' | 'accent' | 'accent-soft' | 'danger' | 'planned-bg' | 'planned-border' | 'planned-text' | 'active-bg' | 'active-text' | 'viewport' | 'sphere-centre' | 'sphere-edge' | 'grid' | 'blue' | 'green' | 'amber' | 'violet' | 'pink' | 'shadow';
export interface ResolvedTheme { mode: AppTheme; intensity: number; sphereStyle: SphereVisualStyle; colors: Record<ThemeRole, string> }
const light: Record<ThemeRole, string> = {
  bg:'#f7f7f5', surface:'#ffffff', 'surface-strong':'#efefed', border:'#dcdcd8', 'border-strong':'#b8b8b2',
  text:'#111111', 'text-muted':'#5a5a5e', accent:'#111111', 'accent-soft':'#e8e8e4', danger:'#a3262a',
  'planned-bg':'#fff6e0','planned-border':'#d9a441','planned-text':'#7a4e00','active-bg':'#e3f4ec','active-text':'#0b5a3c',
  viewport:'#f7f7f5','sphere-centre':'#ffffff','sphere-edge':'#d6d6d0',grid:'#8fa0b3',blue:'#2f6fd1',green:'#2e7d32',amber:'#b45309',violet:'#7e22ce',pink:'#cc3d8a',shadow:'#111111',
};
const dark: Record<ThemeRole, string> = {
  bg:'#0d0d0f',surface:'#151519','surface-strong':'#1d1d23',border:'#2b2b33','border-strong':'#464652',
  text:'#f2f2f0','text-muted':'#8e8e93',accent:'#f2f2f0','accent-soft':'#23232a',danger:'#f28b91',
  'planned-bg':'#322819','planned-border':'#a88749','planned-text':'#f2c872','active-bg':'#183229','active-text':'#62d6a4',
  viewport:'#0d0d0f','sphere-centre':'#0d0d10','sphere-edge':'#2a2a32',grid:'#4a4a54',blue:'#74a9ff',green:'#71bf8a',amber:'#e7af63',violet:'#af9cdb',pink:'#da8bb6',shadow:'#000000',
};
const red: Record<ThemeRole, string> = {
  bg:'#070101',surface:'#100202','surface-strong':'#1d0404',border:'#561412','border-strong':'#7a1c18',
  text:'#e03a16','text-muted':'#b82c12',accent:'#e84418','accent-soft':'#330806',danger:'#f43018',
  'planned-bg':'#200403','planned-border':'#862812','planned-text':'#d04816','active-bg':'#220604','active-text':'#d84214',
  viewport:'#070101','sphere-centre':'#100202','sphere-edge':'#320806',grid:'#7e2012',blue:'#c82618',green:'#a83610',amber:'#dc4c12',violet:'#be2216',pink:'#d6341a',shadow:'#000000',
};
const CLASSIC_SPHERE: Record<AppTheme, { centre: string; edge: string }> = {
  light: { centre: '#f8faff', edge: '#c7d6e9' },
  dark: { centre: '#10141e', edge: '#243049' },
  red: { centre: '#140302', edge: '#3a0a06' },
};
export function validTheme(value: unknown): value is AppTheme { return value === 'light' || value === 'dark' || value === 'red'; }
export function validVerbosity(value: unknown): value is UiVerbosity { return value === 'guided' || value === 'minimal' || value === 'super-minimal'; }
export function validImmersivePref(value: unknown): value is ImmersiveTeachingPref { return value === 'ask' || value === 'always' || value === 'never'; }
export function validSphereStyle(value: unknown): value is SphereVisualStyle { return value === 'monochrome' || value === 'classic' || value === 'wireframe'; }
export function isReducedMotionActive(reduceMotion: boolean): boolean {
  if (reduceMotion) return true;
  const g = globalThis as { matchMedia?: (query: string) => { matches: boolean } };
  return typeof g.matchMedia === 'function' ? g.matchMedia('(prefers-reduced-motion: reduce)').matches : false;
}
export function bounded(value: unknown, min: number, max: number, fallback: number): number { return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback; }
export function resolveTheme(mode: AppTheme = 'light', intensity = 0.85, sphereStyle: SphereVisualStyle = 'monochrome'): ResolvedTheme {
  const level = bounded(intensity, 0.6, 1, 0.85);
  const style: SphereVisualStyle = validSphereStyle(sphereStyle) ? sphereStyle : 'monochrome';
  const colors = {...(mode === 'red' ? red : mode === 'dark' ? dark : light)};
  if (style === 'classic') {
    colors['sphere-centre'] = CLASSIC_SPHERE[mode].centre;
    colors['sphere-edge'] = CLASSIC_SPHERE[mode].edge;
  }
  if (mode === 'red') for (const role of Object.keys(colors) as ThemeRole[]) colors[role] = scaleHex(colors[role], level);
  return {mode, intensity:level, sphereStyle: style, colors};
}
function scaleHex(hex: string, scale: number): string { return '#'+[1,3,5].map(i=>Math.round(parseInt(hex.slice(i,i+2),16)*scale).toString(16).padStart(2,'0')).join(''); }
/** Adapts legacy scientific line hues to semantic roles; geometry and dashes remain unchanged. */
export function sceneInk(hex: string, theme: ResolvedTheme): string {
  if (theme.mode === 'light') return hex;
  if (theme.mode === 'dark' && theme.sphereStyle === 'monochrome') {
    const [r,g,b] = [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255) as [number,number,number];
    const max=Math.max(r,g,b), min=Math.min(r,g,b);
    return max-min < 0.15 ? '#4a4a54' : '#e8e8ec';
  }
  if (theme.mode === 'dark' && theme.sphereStyle === 'wireframe') {
    const [r,g,b] = [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255) as [number,number,number];
    const max=Math.max(r,g,b), min=Math.min(r,g,b);
    return max-min < 0.15 ? '#585866' : '#d4d4dc';
  }
  const [r,g,b] = [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255) as [number,number,number];
  const max=Math.max(r,g,b), min=Math.min(r,g,b);
  if (max-min < 0.15) return theme.colors['text-muted'];
  if (theme.mode === 'dark' && theme.sphereStyle === 'classic') {
    const role: ThemeRole = r>g*1.35 && b>g*1.2 ? 'green' : b>r*1.2 && b>g*1.1 ? 'blue' : g>r*1.1 && g>b*0.95 ? 'blue' : r>b*1.25 ? 'amber' : 'violet';
    const classicDark: Partial<Record<ThemeRole, string>> = { blue: '#7aa2f7', green: '#9ece6a', amber: '#e0af68', violet: '#bb9af7' };
    return classicDark[role] ?? theme.colors[role];
  }
  const role: ThemeRole = r>g*1.35 && b>g*1.2 ? 'pink' : b>r*1.2 && b>g*1.1 ? 'blue' : g>r*1.1 && g>b*0.95 ? 'green' : r> b*1.25 ? 'amber' : 'violet';
  return theme.colors[role];
}
