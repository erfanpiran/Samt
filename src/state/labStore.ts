import { bounded, validImmersivePref, validSphereStyle, validTheme, validVerbosity, type AppTheme, type ImmersiveTeachingPref, type SphereVisualStyle, type UiVerbosity } from '../shared/appearance';
export { isReducedMotionActive } from '../shared/appearance';
export type { AppTheme, ImmersiveTeachingPref, SphereVisualStyle, UiVerbosity } from '../shared/appearance';
import { clearAllGuides, toggleGuideGroup as computeToggleGuideGroup, type GuideGroupId } from '../core/view/guideGroups';
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { DEFAULT_DISPLAY_OPTIONS, type CameraSnapshot, type DisplayOptions, type ViewCommandType } from '../shared/viewTypes';
import { LANGUAGES, type Language } from '../ui/i18n/messages';

export type PanelKey = 'tools' | 'inspector' | 'timeBar';
export type PanelVisibility = Readonly<Record<PanelKey, boolean>>;
/** 'unknown' until the desktop bridge answered; 'unavailable' in a plain browser. */
export type AlwaysOnTopState = 'unknown' | 'unavailable' | boolean;
/** Main stage content; map (P06), observer (P07) and gnomon (P08) retain the synchronized sphere inset. */
export type StageView = 'sphere' | 'map' | 'observer' | 'gnomon' | 'experiments' | 'eclipses' | 'satellites';
/** UI preference only: null retains the existing per-readout precision. */
export type CoordinatePrecision = number | null;
export type WorkspaceLayout = 'standard' | 'focus' | 'stacked';
export type WorkspaceRatio = 'auto' | '16:9' | '4:3' | '1:1' | '9:16';
export type ControlCenterTab = 'workspace' | 'display' | 'overlays' | 'camera' | 'export' | 'appearance';
export const DEFAULT_COORDINATE_PRECISION: CoordinatePrecision = 2;
export function validCoordinatePrecision(value: unknown): value is CoordinatePrecision {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 8);
}

export interface ViewCommand {
  readonly id: number;
  readonly type: ViewCommandType;
  /** For 'lookAt': EQJ direction to turn toward (display-only camera move). */
  readonly target?: readonly [number, number, number];
  readonly camera?: CameraSnapshot;
}

export interface LabState {
  language: Language;
  display: DisplayOptions;
  panels: PanelVisibility;
  camera: CameraSnapshot;
  viewCommand: ViewCommand | null;
  alwaysOnTop: AlwaysOnTopState;
  stageView: StageView;
  pendingExperimentLab: string | null;
  coordinatePrecision: CoordinatePrecision;
  observerInfoVisible: boolean;
  observerGlobeVisible: boolean;
  showCapitals: boolean;
  lookDetailsVisible: boolean;
  appTheme: AppTheme;
  redIntensity: number;
  uiVerbosity: UiVerbosity;
  sphereStyle: SphereVisualStyle;
  hideAllLabels: boolean;
  reduceMotion: boolean;
  showLaunchScreen: boolean;
  snapToReferences: boolean;
  overThePoleMode: boolean;
  showObjectInfoCards: boolean;
  controlCenterOpen: boolean;
  controlCenterTab: ControlCenterTab;
  angleFormat: 'decimal' | 'dms';
  labelDensity: 'minimal' | 'standard';
  immersiveTeaching: ImmersiveTeachingPref;
  density: 'comfortable' | 'compact';
  uiScale: number;
  panelWidths: { tools: number; inspector: number };
  setOverThePoleMode(enabled: boolean): void;
  toggleOverThePoleMode(): void;
  setShowObjectInfoCards(show: boolean): void;
  toggleShowObjectInfoCards(): void;
  setControlCenterOpen(open: boolean, tab?: ControlCenterTab): void;
  setControlCenterTab(tab: ControlCenterTab): void;
  setUiVerbosity(verbosity: UiVerbosity): void;
  toggleMinimalMode(): void;
  setSphereStyle(style: SphereVisualStyle): void;
  setHideAllLabels(hidden: boolean): void;
  toggleHideAllLabels(): void;
  setReduceMotion(reduce: boolean): void;
  toggleReduceMotion(): void;
  setShowLaunchScreen(show: boolean): void;
  setSnapToReferences(snap: boolean): void;
  toggleSnapToReferences(): void;
  setAngleFormat(fmt: 'decimal' | 'dms'): void;
  setLabelDensity(density: 'minimal' | 'standard'): void;
  setImmersiveTeaching(pref: ImmersiveTeachingPref): void;
  setDisplayPatch(patch: Partial<DisplayOptions>): void;
  toggleGuideGroup(group: GuideGroupId): void;
  clearAllGuides(): void;
  setRedIntensity(value: number): void;
  setDensity(value: 'comfortable' | 'compact'): void;
  setUiScale(value: number): void;
  setPanelWidth(panel: 'tools' | 'inspector', width: number): void;
  resetLayout(): void;
  applyWorkspacePreset(preset: 'construction' | 'observation' | 'teaching' | 'reading'): void;
  workspaceLayout: WorkspaceLayout;
  workspaceRatio: WorkspaceRatio;
  setAppTheme(theme: AppTheme): void;
  setWorkspaceLayout(layout: WorkspaceLayout): void;
  setWorkspaceRatio(ratio: WorkspaceRatio): void;
  resetWorkspacePreferences(): void;
  toggleLookDetails(): void;
  setCoordinatePrecision(digits: CoordinatePrecision): void;
  toggleObserverInfo(): void;
  setObserverGlobeVisible(visible: boolean): void;
  toggleObserverGlobe(): void;
  setShowCapitals(show: boolean): void;
  toggleShowCapitals(): void;
  setStageView(view: StageView): void;
  openExperimentLab(labId: string): void;
  clearPendingExperimentLab(): void;
  setLanguage(language: Language): void;
  toggleDisplay(key: keyof DisplayOptions): void;
  togglePanel(key: PanelKey): void;
  setCamera(camera: CameraSnapshot): void;
  issueViewCommand(type: ViewCommandType, target?: readonly [number, number, number]): void;
  restoreCamera(camera: CameraSnapshot): void;
  setAlwaysOnTop(state: AlwaysOnTopState): void;
}

export const DEFAULT_PANELS: PanelVisibility = { tools: true, inspector: true, timeBar: true };

export const DEFAULT_CAMERA: CameraSnapshot = {
  yawDeg: 0,
  pitchDeg: 0,
  zoom: 1,
  centerRaDeg: undefined,
  centerDecDeg: 0,
};

/** localStorage can be missing or throw (private mode, blocked storage): never let that break the app. */
export const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return window.localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      window.localStorage.setItem(name, value);
    } catch {
      // ignore: persistence is a convenience only
    }
  },
  removeItem: (name) => {
    try {
      window.localStorage.removeItem(name);
    } catch {
      // ignore
    }
  },
};

interface PersistedState {
  redIntensity?: unknown; density?: unknown; uiScale?: unknown; panelWidths?: {tools?: unknown; inspector?: unknown};
  uiVerbosity?: unknown; sphereStyle?: unknown; hideAllLabels?: unknown; reduceMotion?: unknown; showLaunchScreen?: unknown; snapToReferences?: unknown; overThePoleMode?: unknown; showObjectInfoCards?: unknown; angleFormat?: unknown; labelDensity?: unknown; immersiveTeaching?: unknown;
  appTheme?: unknown;
  workspaceLayout?: unknown;
  workspaceRatio?: unknown;
  lookDetailsVisible?: unknown;
  coordinatePrecision?: unknown;
  observerInfoVisible?: unknown;
  language?: unknown;
  display?: Partial<Record<keyof DisplayOptions, unknown>>;
  panels?: Partial<Record<PanelKey, unknown>>;
}

function pickBooleans<T extends object>(defaults: T, stored: Partial<Record<keyof T, unknown>> | undefined): T {
  const result = { ...defaults };
  if (!stored || typeof stored !== 'object') return result;
  for (const key of Object.keys(defaults) as (keyof T)[]) {
    const value = stored[key];
    if (typeof value === 'boolean') (result as Record<keyof T, unknown>)[key] = value;
  }
  return result;
}

export function mergePersisted(persisted: unknown, current: LabState): LabState {
  const stored = (persisted && typeof persisted === 'object' ? persisted : {}) as PersistedState;
  const language = LANGUAGES.find((candidate) => candidate === stored.language) ?? current.language;
  return {
    ...current,
    appTheme: validTheme(stored.appTheme) ? stored.appTheme : 'light',
    uiVerbosity: validVerbosity(stored.uiVerbosity) ? stored.uiVerbosity : 'guided',
    sphereStyle: validSphereStyle(stored.sphereStyle) ? stored.sphereStyle : 'monochrome',
    hideAllLabels: typeof stored.hideAllLabels === 'boolean' ? stored.hideAllLabels : false,
    reduceMotion: typeof stored.reduceMotion === 'boolean' ? stored.reduceMotion : false,
    showLaunchScreen: typeof stored.showLaunchScreen === 'boolean' ? stored.showLaunchScreen : true,
    snapToReferences: typeof stored.snapToReferences === 'boolean' ? stored.snapToReferences : true,
    overThePoleMode: typeof stored.overThePoleMode === 'boolean' ? stored.overThePoleMode : false,
    showObjectInfoCards: typeof stored.showObjectInfoCards === 'boolean' ? stored.showObjectInfoCards : true,
    angleFormat: stored.angleFormat === 'dms' ? 'dms' : 'decimal',
    labelDensity: stored.labelDensity === 'minimal' ? 'minimal' : 'standard',
    immersiveTeaching: validImmersivePref(stored.immersiveTeaching) ? stored.immersiveTeaching : 'ask',
    redIntensity: bounded(stored.redIntensity,0.6,1,0.85), density: stored.density === 'compact' ? 'compact' : 'comfortable', uiScale: bounded(stored.uiScale,0.9,1.25,1),
    panelWidths: {tools:bounded(stored.panelWidths?.tools,210,420,236),inspector:bounded(stored.panelWidths?.inspector,250,460,312)},
    workspaceLayout: stored.workspaceLayout === 'focus' || stored.workspaceLayout === 'stacked' ? stored.workspaceLayout : 'standard',
    workspaceRatio: 'auto',
    lookDetailsVisible: typeof stored.lookDetailsVisible === 'boolean' ? stored.lookDetailsVisible : false,
    language,
    display: pickBooleans(DEFAULT_DISPLAY_OPTIONS, stored.display),
    panels: pickBooleans(DEFAULT_PANELS, stored.panels),
    coordinatePrecision: validCoordinatePrecision(stored.coordinatePrecision) ? stored.coordinatePrecision : DEFAULT_COORDINATE_PRECISION,
    observerInfoVisible: typeof stored.observerInfoVisible === 'boolean' ? stored.observerInfoVisible : true,
    observerGlobeVisible: typeof (stored as { observerGlobeVisible?: unknown }).observerGlobeVisible === 'boolean' ? (stored as { observerGlobeVisible: boolean }).observerGlobeVisible : true,
    showCapitals: typeof (stored as { showCapitals?: unknown }).showCapitals === 'boolean' ? (stored as { showCapitals: boolean }).showCapitals : false,
  };
}

let commandCounter = 0;

export const useLabStore = create<LabState>()(
  persist(
    (set) => ({
      language: 'fa',
      appTheme: 'light', uiVerbosity: 'guided', sphereStyle: 'monochrome', hideAllLabels: false, reduceMotion: false, showLaunchScreen: true, snapToReferences: true, overThePoleMode: false, showObjectInfoCards: true, controlCenterOpen: false, controlCenterTab: 'workspace', angleFormat: 'decimal', labelDensity: 'standard', immersiveTeaching: 'ask', workspaceLayout: 'standard', workspaceRatio: 'auto', lookDetailsVisible: false,
      redIntensity:0.85, density:'comfortable', uiScale:1, panelWidths:{tools:236,inspector:312},
      setOverThePoleMode: overThePoleMode => set({ overThePoleMode }),
      toggleOverThePoleMode: () => set(s => ({ overThePoleMode: !s.overThePoleMode })),
      setShowObjectInfoCards: showObjectInfoCards => set({ showObjectInfoCards }),
      toggleShowObjectInfoCards: () => set(s => ({ showObjectInfoCards: !s.showObjectInfoCards })),
      setControlCenterOpen: (controlCenterOpen, tab) => set(s => ({ controlCenterOpen, controlCenterTab: tab ?? s.controlCenterTab })),
      setControlCenterTab: controlCenterTab => set({ controlCenterTab }),
      setUiVerbosity: uiVerbosity => { if (validVerbosity(uiVerbosity)) set({ uiVerbosity }); },
      toggleMinimalMode: () => set(s => ({ uiVerbosity: s.uiVerbosity === 'guided' ? 'minimal' : 'guided' })),
      setSphereStyle: sphereStyle => { if (validSphereStyle(sphereStyle)) set({ sphereStyle }); },
      setHideAllLabels: hideAllLabels => set({ hideAllLabels }),
      toggleHideAllLabels: () => set(s => ({ hideAllLabels: !s.hideAllLabels })),
      setReduceMotion: reduceMotion => set({ reduceMotion }),
      toggleReduceMotion: () => set(s => ({ reduceMotion: !s.reduceMotion })),
      setShowLaunchScreen: showLaunchScreen => set({ showLaunchScreen }),
      setSnapToReferences: snapToReferences => set({ snapToReferences }),
      toggleSnapToReferences: () => set(s => ({ snapToReferences: !s.snapToReferences })),
      setAngleFormat: angleFormat => set({ angleFormat }),
      setLabelDensity: labelDensity => set({ labelDensity }),
      setImmersiveTeaching: immersiveTeaching => { if (validImmersivePref(immersiveTeaching)) set({ immersiveTeaching }); },
      setDisplayPatch: (patch) => set((state) => ({ display: { ...state.display, ...patch } })),
      toggleGuideGroup: (group) => set((state) => ({ display: computeToggleGuideGroup(state.display, group) })),
      clearAllGuides: () => set((state) => ({ display: clearAllGuides(state.display) })),
      setRedIntensity:value=>set({redIntensity:bounded(value,0.6,1,0.85)}),
      setDensity:density=>set({density}), setUiScale:value=>set({uiScale:bounded(value,0.9,1.25,1)}),
      setPanelWidth:(panel,width)=>set(s=>({panelWidths:{...s.panelWidths,[panel]:bounded(width,panel==='tools'?210:250,panel==='tools'?420:460,panel==='tools'?236:312)}})),
      resetLayout:()=>set({workspaceLayout:'standard',workspaceRatio:'auto',panels:DEFAULT_PANELS,panelWidths:{tools:236,inspector:312}}),
      applyWorkspacePreset:preset=>set({workspaceLayout:preset==='teaching'?'focus':preset==='reading'?'stacked':'standard',stageView:preset==='observation'?'observer':'sphere',panels:DEFAULT_PANELS,panelWidths:{tools:236,inspector:312}}),
      setAppTheme: appTheme => {if(validTheme(appTheme)) set({ appTheme });},
      setWorkspaceLayout: workspaceLayout => set({ workspaceLayout }),
      setWorkspaceRatio: () => set({ workspaceRatio: 'auto' }),
      resetWorkspacePreferences: () => set({ redIntensity:0.85, density:'comfortable', uiScale:1, panelWidths:{tools:236,inspector:312}, appTheme: 'light', workspaceLayout: 'standard', workspaceRatio: 'auto', panels: DEFAULT_PANELS, coordinatePrecision: DEFAULT_COORDINATE_PRECISION, observerInfoVisible: true, lookDetailsVisible: false, overThePoleMode: false, showObjectInfoCards: true }),
      toggleLookDetails: () => set(s => ({ lookDetailsVisible: !s.lookDetailsVisible })),
      display: DEFAULT_DISPLAY_OPTIONS,
      panels: DEFAULT_PANELS,
      camera: DEFAULT_CAMERA,
      viewCommand: null,
      alwaysOnTop: 'unknown',
      stageView: 'sphere',
      pendingExperimentLab: null,
      coordinatePrecision: DEFAULT_COORDINATE_PRECISION,
      observerInfoVisible: true,
      observerGlobeVisible: true,
      showCapitals: false,
      setCoordinatePrecision: (coordinatePrecision) => { if (validCoordinatePrecision(coordinatePrecision)) set({ coordinatePrecision }); },
      toggleObserverInfo: () => set((state) => ({ observerInfoVisible: !state.observerInfoVisible })),
      setObserverGlobeVisible: (observerGlobeVisible) => set({ observerGlobeVisible }),
      toggleObserverGlobe: () => set((state) => ({ observerGlobeVisible: !state.observerGlobeVisible })),
      setShowCapitals: (showCapitals) => set({ showCapitals }),
      toggleShowCapitals: () => set((state) => ({ showCapitals: !state.showCapitals })),
      setStageView: (stageView) =>
        stageView === 'eclipses'
          ? set({ stageView: 'experiments', pendingExperimentLab: 'eclipses' })
          : set({ stageView }),
      openExperimentLab: (labId) => set({ stageView: 'experiments', pendingExperimentLab: labId }),
      clearPendingExperimentLab: () => set({ pendingExperimentLab: null }),
      setLanguage: (language) => set({ language }),
      toggleDisplay: (key) => set((state) => ({ display: { ...state.display, [key]: !state.display[key] } })),
      togglePanel: (key) => set((state) => ({ panels: { ...state.panels, [key]: !state.panels[key] } })),
      setCamera: (camera) => set({ camera }),
      issueViewCommand: (type, target) => {
        commandCounter += 1;
        set({ viewCommand: target ? { id: commandCounter, type, target } : { id: commandCounter, type } });
      },
      restoreCamera: (camera) => set({ camera, viewCommand: { id: ++commandCounter, type: 'restore', camera } }),
      setAlwaysOnTop: (alwaysOnTop) => set({ alwaysOnTop }),
    }),
    {
      name: 'sal.ui.v1',
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({redIntensity:state.redIntensity,density:state.density,uiScale:state.uiScale,panelWidths:state.panelWidths, language: state.language, display: state.display, panels: state.panels, coordinatePrecision: state.coordinatePrecision, observerInfoVisible: state.observerInfoVisible, observerGlobeVisible: state.observerGlobeVisible, showCapitals: state.showCapitals, lookDetailsVisible: state.lookDetailsVisible, appTheme: state.appTheme, uiVerbosity: state.uiVerbosity, sphereStyle: state.sphereStyle, hideAllLabels: state.hideAllLabels, reduceMotion: state.reduceMotion, showLaunchScreen: state.showLaunchScreen, snapToReferences: state.snapToReferences, overThePoleMode: state.overThePoleMode, showObjectInfoCards: state.showObjectInfoCards, angleFormat: state.angleFormat, labelDensity: state.labelDensity, immersiveTeaching: state.immersiveTeaching, workspaceLayout: state.workspaceLayout, workspaceRatio: 'auto' }),
      merge: (persisted, current) => mergePersisted(persisted, current),
    },
  ),
);
