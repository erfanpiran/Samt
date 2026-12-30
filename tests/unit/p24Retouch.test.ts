import { beforeEach, describe, expect, it } from 'vitest';
import {
  ALL_GUIDE_KEYS,
  GUIDE_GROUPS,
  applyVisibleGuidesMask,
  clearAllGuides,
  groupCheckState,
  toggleGuideGroup,
} from '../../src/core/view/guideGroups';
import { TEACHING_TOPICS } from '../../src/core/problems/teachingTopics';
import { DEFAULT_DISPLAY_OPTIONS } from '../../src/shared/viewTypes';
import { mergePersisted, useLabStore } from '../../src/state/labStore';
import { useLearningStore } from '../../src/state/learningStore';
import { useOlympiadOverlayStore } from '../../src/state/olympiadOverlayStore';

describe('Stage P24.5 — guide groups tri-state logic', () => {
  it('treats off and mixed groups as turning ALL ON on click, and full ON as turning ALL OFF', () => {
    const off = clearAllGuides(DEFAULT_DISPLAY_OPTIONS);
    expect(groupCheckState(off, 'equatorial')).toBe('off');
    expect(groupCheckState(off, 'horizontal')).toBe('off');

    const eqOn = toggleGuideGroup(off, 'equatorial');
    expect(groupCheckState(eqOn, 'equatorial')).toBe('on');
    expect(eqOn.showGrid).toBe(true);
    expect(eqOn.showEquator).toBe(true);
    expect(eqOn.showAxes).toBe(true);

    const eqMixed = { ...eqOn, showGrid: false };
    expect(groupCheckState(eqMixed, 'equatorial')).toBe('mixed');
    const eqBackOn = toggleGuideGroup(eqMixed, 'equatorial');
    expect(groupCheckState(eqBackOn, 'equatorial')).toBe('on');

    const eqOff = toggleGuideGroup(eqBackOn, 'equatorial');
    expect(groupCheckState(eqOff, 'equatorial')).toBe('off');
  });

  it('clearAllGuides turns every coordinate guide key off while preserving non-guide toggles', () => {
    const custom = {
      ...DEFAULT_DISPLAY_OPTIONS,
      showEcliptic: true,
      showEclipticGrid: true,
      showGalactic: true,
      showGalacticGrid: true,
      showLabels: true,
      showSun: true,
    };
    const cleared = clearAllGuides(custom);
    for (const key of ALL_GUIDE_KEYS) expect(cleared[key]).toBe(false);
    expect(cleared.showLabels).toBe(true);
    expect(cleared.showSun).toBe(true);
  });

  it('applyVisibleGuidesMask clears unrelated guide systems first', () => {
    const busy = {
      ...DEFAULT_DISPLAY_OPTIONS,
      showGrid: true,
      showEquator: true,
      showAxes: true,
      showEcliptic: true,
      showEclipticGrid: true,
      showGalactic: true,
      showGalacticGrid: true,
    };
    const isolated = applyVisibleGuidesMask(busy, {
      showHorizon: true,
      showMeridian: true,
      showHorizonGrid: true,
    });
    expect(groupCheckState(isolated, 'horizontal')).toBe('on');
    expect(groupCheckState(isolated, 'equatorial')).toBe('off');
    expect(groupCheckState(isolated, 'ecliptic')).toBe('off');
    expect(groupCheckState(isolated, 'galactic')).toBe('off');
  });

  it('covers all 4 expected coordinate groups without duplicate keys', () => {
    expect(GUIDE_GROUPS.map((g) => g.id)).toEqual(['equatorial', 'horizontal', 'ecliptic', 'galactic']);
    expect(new Set(ALL_GUIDE_KEYS).size).toBe(ALL_GUIDE_KEYS.length);
  });
});

describe('Stage P24.5 — super-minimal & immersiveTeaching persistence', () => {
  beforeEach(() => {
    useLabStore.setState({
      uiVerbosity: 'guided',
      immersiveTeaching: 'ask',
      display: DEFAULT_DISPLAY_OPTIONS,
      workspaceLayout: 'standard',
    });
    useOlympiadOverlayStore.getState().clearAllOverlays();
    useLearningStore.setState({
      appMode: 'explore',
      immersivePromptOpen: false,
      immersiveActive: false,
      checkpoint: null,
      activeTopicId: TEACHING_TOPICS[0]!.id,
      activeTopicStepIndex: 0,
    });
  });

  it('persists and migrates super-minimal and immersiveTeaching safely', () => {
    const base = useLabStore.getState();
    const migrated = mergePersisted({ uiVerbosity: 'super-minimal', immersiveTeaching: 'always' }, base);
    expect(migrated.uiVerbosity).toBe('super-minimal');
    expect(migrated.immersiveTeaching).toBe('always');

    const fallback = mergePersisted({ uiVerbosity: 'invalid', immersiveTeaching: 'bogus' }, base);
    expect(fallback.uiVerbosity).toBe('guided');
    expect(fallback.immersiveTeaching).toBe('ask');
  });

  it('isolates coordinate guides per teaching topic and restores full checkpoint on exit', () => {
    useLabStore.getState().setDisplayPatch({
      showGrid: true,
      showEquator: true,
      showEcliptic: true,
      showGalactic: true,
      showHorizon: false,
    });
    useOlympiadOverlayStore.getState().setShowPrecessionCone(true);

    useLearningStore.getState().setAppMode('lessons');
    expect(useLearningStore.getState().immersivePromptOpen).toBe(true);

    useLearningStore.getState().acceptImmersive(false);
    expect(useLearningStore.getState().immersiveActive).toBe(true);
    expect(useLabStore.getState().workspaceLayout).toBe('focus');

    // Switch to P-Z-X topic (topic-03-pzx) — must enable horizon/meridian/equator & clear precession cone and ecliptic/galactic.
    useLearningStore.getState().selectTopic('topic-03-pzx', 0);
    const d = useLabStore.getState().display;
    expect(d.showHorizon).toBe(true);
    expect(d.showMeridian).toBe(true);
    expect(d.showGrid).toBe(false);
    expect(d.showEcliptic).toBe(false);
    expect(d.showGalactic).toBe(false);
    expect(useOlympiadOverlayStore.getState().showPrecessionCone).toBe(false);

    // Exiting teaching restores prior guides, overlay, layout, and explore mode.
    useLearningStore.getState().exitTeaching();
    expect(useLearningStore.getState().appMode).toBe('explore');
    expect(useLearningStore.getState().immersiveActive).toBe(false);
    expect(useLabStore.getState().workspaceLayout).toBe('standard');
    expect(useLabStore.getState().display.showEcliptic).toBe(true);
    expect(useLabStore.getState().display.showGalactic).toBe(true);
    expect(useOlympiadOverlayStore.getState().showPrecessionCone).toBe(true);
  });

  it('defines 14 standalone teaching topics with valid non-empty formulas and bilingual copy', () => {
    expect(TEACHING_TOPICS.length).toBe(14);
    for (const topic of TEACHING_TOPICS) {
      expect(topic.title.en.length).toBeGreaterThan(0);
      expect(topic.title.fa.length).toBeGreaterThan(0);
      expect(topic.steps.length).toBeGreaterThan(0);
      for (const step of topic.steps) {
        expect(step.formula.length).toBeGreaterThan(0);
        expect(step.body.en.length).toBeGreaterThan(0);
        expect(step.body.fa.length).toBeGreaterThan(0);
      }
    }
  });
});
