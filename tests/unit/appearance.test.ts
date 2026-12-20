import { expect,it } from 'vitest';
import { resolveTheme,sceneInk } from '../../src/shared/appearance';
import { mergePersisted,useLabStore } from '../../src/state/labStore';
it('red tokens stay red across bounded intensity, with distinct surfaces and readable text',()=>{
  for(const level of [-1,.6,.85,1,5,NaN]) {const theme=resolveTheme('red',level);for(const color of Object.values(theme.colors)){const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));expect(r!).toBeGreaterThanOrEqual(g!*2);expect(r!).toBeGreaterThanOrEqual(b!*2);}expect(theme.colors.text).not.toBe(theme.colors.bg);}
  expect(sceneInk('#8fa0b3',resolveTheme('light'))).toBe('#8fa0b3');
});
it('validates new preference fields while preserving old version-one settings',()=>{
  const base=useLabStore.getState();const old=mergePersisted({language:'en',appTheme:'dark'},base);
  expect(old.appTheme).toBe('dark');expect(old.panelWidths).toEqual({tools:236,inspector:312});
  const bad=mergePersisted({appTheme:'execute()',redIntensity:NaN,uiScale:Infinity,panelWidths:{tools:999999,inspector:-1}},base);
  expect(bad.appTheme).toBe('light');expect(bad.redIntensity).toBe(.85);expect(bad.uiScale).toBe(1);expect(bad.panelWidths).toEqual({tools:420,inspector:250});
});
