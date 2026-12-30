import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY_OPTIONS } from '../../src/shared/viewTypes';
import { DEFAULT_PANELS, mergePersisted, useLabStore } from '../../src/state/labStore';

describe('lab store', () => {
  beforeEach(() => {
    useLabStore.setState({ language: 'fa', display: DEFAULT_DISPLAY_OPTIONS, panels: DEFAULT_PANELS, viewCommand: null });
  });

  it('toggles display options and panels independently', () => {
    useLabStore.getState().toggleDisplay('showGrid');
    expect(useLabStore.getState().display.showGrid).toBe(false);
    expect(useLabStore.getState().display.showEquator).toBe(true);
    useLabStore.getState().togglePanel('inspector');
    expect(useLabStore.getState().panels.inspector).toBe(false);
    expect(useLabStore.getState().panels.tools).toBe(true);
  });

  it('issues numbered view commands so repeated clicks are not coalesced', () => {
    useLabStore.getState().issueViewCommand('reset');
    const first = useLabStore.getState().viewCommand;
    useLabStore.getState().issueViewCommand('reset');
    const second = useLabStore.getState().viewCommand;
    expect(first?.type).toBe('reset');
    expect(second?.id).toBeGreaterThan(first?.id ?? 0);
  });

  it('sets the language', () => {
    useLabStore.getState().setLanguage('en');
    expect(useLabStore.getState().language).toBe('en');
  });

  it('resets only workspace preferences, preserving language, scene display and cameras', () => {
    useLabStore.setState({language:'en',appTheme:'dark',workspaceLayout:'focus',workspaceRatio:'9:16',coordinatePrecision:0,observerInfoVisible:false,lookDetailsVisible:false,panels:{tools:false,inspector:false,timeBar:false}});
    useLabStore.getState().toggleDisplay('showGrid');
    useLabStore.getState().issueViewCommand('zoomIn');
    const before=useLabStore.getState();before.resetWorkspacePreferences();
    const after=useLabStore.getState();
    expect(after).toMatchObject({language:'en',appTheme:'light',workspaceLayout:'standard',workspaceRatio:'auto',coordinatePrecision:2,observerInfoVisible:true,lookDetailsVisible:false,panels:DEFAULT_PANELS});
    expect(after.display).toBe(before.display);expect(after.camera).toBe(before.camera);expect(after.viewCommand).toBe(before.viewCommand);
  });
});

describe('persisted settings are validated', () => {
  const current = useLabStore.getState();
  it('isolates validated workspace preferences from camera and scientific display options',()=>{
    const merged=mergePersisted({appTheme:'dark',workspaceLayout:'focus',workspaceRatio:'9:16',lookDetailsVisible:false,overThePoleMode:true},current);
    expect(merged.appTheme).toBe('dark');expect(merged.workspaceRatio).toBe('auto');expect(merged.overThePoleMode).toBe(true);expect(merged.camera).toEqual(current.camera);expect(merged.display).toEqual(DEFAULT_DISPLAY_OPTIONS);
    const corrupt=mergePersisted({appTheme:'black',workspaceRatio:'0:0',workspaceLayout:123,lookDetailsVisible:'false',overThePoleMode:'yes'},current);
    expect(corrupt.appTheme).toBe('light');expect(corrupt.workspaceRatio).toBe('auto');expect(corrupt.lookDetailsVisible).toBe(false);expect(corrupt.overThePoleMode).toBe(false);
  });

  it('accepts valid stored values', () => {
    const merged = mergePersisted({ language: 'en', display: { showGrid: false }, panels: { tools: false } }, current);
    expect(merged.language).toBe('en');
    expect(merged.display.showGrid).toBe(false);
    expect(merged.display.showEquator).toBe(true);
    expect(merged.panels.tools).toBe(false);
  });

  it('ignores corrupted values and keeps defaults', () => {
    const merged = mergePersisted({ language: 'xx', display: { showGrid: 'yes', showAxes: 3 }, panels: 42 }, current);
    expect(merged.language).toBe(current.language);
    expect(merged.display).toEqual(DEFAULT_DISPLAY_OPTIONS);
    expect(merged.panels).toEqual(DEFAULT_PANELS);
    expect(mergePersisted(null, current).display).toEqual(DEFAULT_DISPLAY_OPTIONS);
    expect(mergePersisted('garbage', current).panels).toEqual(DEFAULT_PANELS);
  });
});
