import { useConstructionStore } from './constructionStore';
import { useLabStore } from './labStore';
import { useLearningStore } from './learningStore';
import { useOlympiadOverlayStore } from './olympiadOverlayStore';
import { usePlaybackStore } from './playbackStore';
import { useAnalyticalSatelliteStore } from './analyticalSatelliteStore';

/** Single-click clean workspace reset shared by the viewport dock and Ctrl+K command palette. */
export function performResetAll(): void {
  usePlaybackStore.getState().pause();
  useAnalyticalSatelliteStore.getState().resetAll();
  useConstructionStore.getState().clearAll();
  const ov = useOlympiadOverlayStore.getState();
  ov.setShowPzxTriangle(false);
  ov.setShowTripleSunPaths(false);
  ov.setShowTwilightCircles(false);
  ov.setShowEoTChart(false);
  ov.setShowSundialLines(false);
  ov.setShowMapTerminator(false);
  ov.setShowMapTwilight(false);
  ov.setShowSphericalArea(false);
  ov.setShowRateVectors(false);
  ov.setShowAlmucantar(false);
  ov.setAlmucantarAltDeg(30);
  ov.setShowPrecessionCone(false);
  ov.setPrecessionEpochYear(2000);
  ov.setShowGreatCirclePath(false);
  ov.clearHighlight();
  const lab = useLabStore.getState();
  lab.setHideAllLabels(false);
  lab.setStageView('sphere');
  lab.issueViewCommand('reset');
  useLearningStore.getState().setAppMode('explore');
}
