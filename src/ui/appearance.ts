import { resolveTheme } from '../shared/appearance';
import { useLabStore } from '../state/labStore';
import { getBridge } from './bridge';

export function applyDocumentAppearance(): void {
  const state=useLabStore.getState(), root=document.documentElement;
  const theme=resolveTheme(state.appTheme,state.redIntensity,state.sphereStyle);
  root.dataset.theme=theme.mode; root.dataset.density=state.density;
  root.dataset.verbosity=state.uiVerbosity;
  root.dataset.labels=state.hideAllLabels?'hidden':'visible';
  root.dataset.sphereStyle=state.sphereStyle;
  root.dataset.reduceMotion=state.reduceMotion?'true':'false';
  root.style.colorScheme=theme.mode==='light'?'light':'dark';
  for(const [role,value] of Object.entries(theme.colors)) root.style.setProperty(`--${role}`,value);
  root.style.setProperty('--ui-scale',String(state.uiScale));
  root.style.setProperty('--tools-w',`${state.panelWidths.tools}px`);
  root.style.setProperty('--inspector-w',`${state.panelWidths.inspector}px`);
  void getBridge()?.setAppearance?.(theme.mode,theme.intensity).catch(()=>undefined);
}

/** Synchronous preference hydration runs before React's first render. */
export function initializeAppearance(): void {
  applyDocumentAppearance();
  useLabStore.subscribe((next,previous)=>{
    if(next.appTheme!==previous.appTheme || next.redIntensity!==previous.redIntensity || next.density!==previous.density || next.uiScale!==previous.uiScale || next.panelWidths!==previous.panelWidths || next.uiVerbosity!==previous.uiVerbosity || next.sphereStyle!==previous.sphereStyle || next.hideAllLabels!==previous.hideAllLabels || next.reduceMotion!==previous.reduceMotion) applyDocumentAppearance();
  });
  // Native numeric steppers must not change scientific values while scrolling a panel.
  document.addEventListener('wheel',event=>{
    if(event.target instanceof HTMLInputElement && event.target.type==='number' && document.activeElement===event.target) event.preventDefault();
  },{passive:false});
}
