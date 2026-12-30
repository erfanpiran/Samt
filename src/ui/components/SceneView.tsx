import { eqjToEqdMatrix } from '../../adapters/astronomyEngine';
import { buildPzxTriangleModel, observerFromZenithEqj } from '../../core/coordinates/olympiadOverlays';
import { sampleSatelliteOrbit3dEqj } from '../../core/geometry/satellites';
import { computeKeplerTopocentric, propagateKepler, sampleKeplerOrbit3dEqj } from '../../core/orbital/kepler';
import type { Satellite3dModel } from '../../render/OlympiadLayer';
import type { SnapResult, SnapTargetCircle, SnapTargetPoint } from '../../core/geometry/snap';
import { precessedNorthPoleEqj } from '../../core/coordinates/precession';
import { useAnalyticalSatelliteStore } from '../../state/analyticalSatelliteStore';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { resolveTheme } from '../../shared/appearance';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSatelliteStore } from '../../state/satelliteStore';
import { satelliteRenderModel } from '../satelliteRenderModel';
import { allFrameAngles, type FrameAngles, type FrameId } from '../../core/coordinates/frames';
import { buildReferenceSet, type ReferenceMarkerId } from '../../core/coordinates/referenceGuides';
import { toolInstruction, type ToolEvent } from '../../core/construction';
import { unitVector } from '../../core/geometry/vector';
import type { ReferenceLabel } from '../../shared/viewTypes';
import { buildConstructionRenderModel } from '../../render/constructionRenderModel';
import { SphereScene, type InspectCandidate, type InspectTarget, type InteractionMode, type ModifierHint, type SceneClick } from '../../render/SphereScene';
import { currentConstruction, useConstructionStore, type ConstructionState } from '../../state/constructionStore';
import { useLabStore } from '../../state/labStore';
import { useObserverStore, type ObserverState } from '../../state/observerStore';
import { useEphemerisStore } from '../../state/ephemerisStore';
import { currentSkyCamera, useSkyViewStore } from '../../state/skyViewStore';
import { classifyDirection, coneBoundary, frustumBoundary, type DirectionClassification, type SkyPointing } from '../../core/view/skyCamera';
import { applyMatrix } from '../../core/coordinates/frames';
import { bodyRenderModel } from '../sceneModels';
import { FirstPersonView, firstPersonRegistry } from './FirstPersonView';
import { ObserverPanel } from './ObserverPanel';
import { sphereSceneRegistry } from '../sceneRegistry';
import { messageKey } from '../format';
import type { MessageKey } from '../i18n/messages';
import { TOOL_LABELS } from './ToolsPanel';
import { MapView } from './MapView';
import { CanvasWatermark } from '../CanvasWatermark';
import { FocusStudioHud } from './FocusStudioHud';
import { ObjectInfoCard } from './ObjectInfoCard';
import { buildObjectInfo } from '../objectInfoModel';
import { GnomonView } from './GnomonView';
import { ExperimentsView } from './ExperimentsView';
import { EclipseView } from './EclipseView';
import { SatellitesView } from './SatellitesView';
import { usePresetStore } from '../../state/presetStore';
import { logToApp } from '../bridge';
import { useI18n, type Translate } from '../i18n/useI18n';
import { AnalemmaIcon, EarthMapIcon, GnomonIcon, ObserverHorizonIcon, SatelliteIcon, SphereIcon } from '../icons/astronomyIcons';
import { performResetAll } from '../../state/resetAll';
import { Magnet, Maximize2, Minimize2, RotateCcw, Tags, Trash2, SlidersHorizontal } from 'lucide-react';

const MARKER_TEXT: Readonly<Record<ReferenceMarkerId, MessageKey>> = {
  zenith: 'ref.zenith',
  nadir: 'ref.nadir',
  north: 'ref.north',
  east: 'ref.east',
  south: 'ref.south',
  west: 'ref.west',
  'ncp-date': 'ref.ncpDate',
  'scp-date': 'ref.scpDate',
  'ecliptic-label': 'ref.ecliptic',
  'galactic-centre': 'ref.galacticCentre',
};

/** Reference curves for the current observer/instant (built in their source frames by core) and translated labels. */
function pushReferences(scene: SphereScene, observer: ObserverState, t: Translate): void {
  const set = buildReferenceSet(observer.frames, observer.site.latitudeDeg);
  const labels: ReferenceLabel[] = set.markers.map((marker) => ({
    text: t(MARKER_TEXT[marker.id]),
    group: marker.group,
    eqj: [marker.eqj[0], marker.eqj[1], marker.eqj[2]],
    ...(marker.id === 'ncp-date' || marker.id === 'scp-date' ? { below: true } : {}),
  }));
  scene.setReferences(set, labels);
}

/** Sun/Moon display model: the selected origin's direction (label shows the origin), visibility from topocentric data. */
function pushBodies(scene: SphereScene, t: Translate): void {
  scene.setBodies(bodyRenderModel(t));
}

/** First-person field of view on the external sphere: only in the observer stage, from the shared camera model. */
function pushFov(scene: SphereScene): void {
  const sky = useSkyViewStore.getState();
  const isFocus = useLabStore.getState().workspaceLayout === 'focus';
  const stageView = useLabStore.getState().stageView;
  if (stageView !== 'observer' || (!sky.showFrustumOnSphere && !sky.coneEnabled) || (isFocus && !sky.showFrustumOnSphere)) {
    scene.setFieldOfView(null);
    return;
  }
  const camera = currentSkyCamera(sky);
  scene.setFieldOfView({
    eqjToHorizontal: useObserverStore.getState().frames.eqjToHorizontal,
    frustum: sky.showFrustumOnSphere ? frustumBoundary(camera) : null,
    cone: sky.coneEnabled ? coneBoundary(camera, sky.coneDeg) : null,
    forward: camera.basis.forward,
  });
}

type Failure = { kind: 'init' } | { kind: 'lost' } | null;

declare global {
  interface Window {
    __SAL_DEBUG__?: {
      getInfo(): ReturnType<SphereScene['getDebugInfo']> | null;
      projectEqj(eqj: readonly [number, number, number]): { x: number; y: number; front: boolean } | null;
      construction(): { order: readonly string[]; statuses: Record<string, string>; selection: readonly string[]; tool: string; picks: readonly string[] };
      /** EQJ direction and the angles in every frame of an evaluated point (null when missing/invalid). */
      point(id: string): { eqj: readonly [number, number, number]; binding: string; angles: Record<FrameId, FrameAngles> } | null;
      observer(): { utcMs: number; latitudeDeg: number; longitudeDeg: number; heightM: number; timeZone: string; lastHours: number };
      /** Turns the camera toward an EQJ direction (test helper; display only). */
      lookAt(eqj: readonly [number, number, number]): void;
      /** EQJ direction of a body for the origin shown on the sphere. */
      bodyDirection(body: 'sun' | 'moon'): readonly [number, number, number];
      /** P07: the shared sky camera (pointing, FOV, aspect, cone). */
      skyCamera(): { pointing: SkyPointing; horizontalDeg: number; verticalDeg: number; diagonalDeg: number; aspect: number; fovAxis: string; fovDeg: number; coneDeg: number | null };
      /** P07: first-person scene info (null when the observer view is not mounted). */
      firstPerson(): ReturnType<NonNullable<typeof firstPersonRegistry.scene>['getDebugInfo']> | null;
      /** P07: client coordinates of an EQJ direction in the first-person view (core projection), null if behind. */
      projectFirstPerson(eqj: readonly [number, number, number]): { x: number; y: number; inFrustum: boolean } | null;
      /** P07: client coordinates of an ENU direction in the first-person view. */
      projectFirstPersonEnu(enu: readonly [number, number, number]): { x: number; y: number; inFrustum: boolean } | null;
      /** P04 reference marker (zenith, cardinal points, …) as an EQJ direction for the current observer. */
      marker(id: ReferenceMarkerId): readonly [number, number, number] | null;
      /** P07: field-of-view classification of an EQJ direction (rectangle, cone) and its ENU vector. */
      classify(eqj: readonly [number, number, number]): DirectionClassification & { enu: readonly [number, number, number] };
    };
  }
}

export function SceneView() {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SphereScene | null>(null);
  const [failure, setFailure] = useState<Failure>(null);
  const [generation, setGeneration] = useState(0);
  const display = useLabStore((state) => state.display);
  const language = useLabStore((state) => state.language);
  const issueViewCommand = useLabStore((state) => state.issueViewCommand);
  const stageView = useLabStore((state) => state.stageView);
  const hideAllLabels = useLabStore((state) => state.hideAllLabels);
  const snapToReferences = useLabStore((state) => state.snapToReferences);
  const uiVerbosity = useLabStore((state) => state.uiVerbosity);
  const workspaceLayout = useLabStore((state) => state.workspaceLayout);
  const observerGlobeVisible = useLabStore((state) => state.observerGlobeVisible);
  const observerInfoVisible = useLabStore((state) => state.observerInfoVisible);
  const showObjectInfoCards = useLabStore((state) => state.showObjectInfoCards);
  const [dockStatus, setDockStatus] = useState<string | null>(null);
  const [activeSnapLabel, setActiveSnapLabel] = useState<string | null>(null);
  const [modifierHint, setModifierHint] = useState<ModifierHint>(null);
  const [inspected, setInspected] = useState<InspectTarget | null>(null);
  const observerFrames = useObserverStore((s) => s.frames);
  const observerBodies = useObserverStore((s) => s.bodies);
  const observerUtcMs = useObserverStore((s) => s.utcMs);
  const observerSite = useObserverStore((s) => s.site);
  const ephemerisOrigin = useEphemerisStore((s) => s.origin);
  const ephemerisRefraction = useEphemerisStore((s) => s.refraction);
  const precision = useLabStore((s) => s.coordinatePrecision);
  const constructionState = useConstructionStore((s) => s);
  const showPrecessionCone = useOlympiadOverlayStore((s) => s.showPrecessionCone);
  const precessionEpochYear = useOlympiadOverlayStore((s) => s.precessionEpochYear);
  const presetRevision = usePresetStore(state => state.revision);
  const primary = useSkyViewStore((state) => state.primary);
  const setStageView = useLabStore((state) => state.setStageView);
  const toolState = useConstructionStore((state) => state.toolState);
  const farSide = useConstructionStore((state) => state.farSide);
  const [mode, setMode] = useState<InteractionMode>('idle');
  /** Latest translator for store subscriptions created once per scene. */
  const tRef = useRef(t);
  const [exaggeration, setExaggeration] = useState<Partial<Record<'sun' | 'moon', number>>>({});
  const showSun = display.showSun;
  const showMoon = display.showMoon;
  const exaggerationValues = [showSun ? exaggeration.sun : undefined, showMoon ? exaggeration.moon : undefined].filter((v): v is number => v !== undefined && Number.isFinite(v));

  const retry = useCallback(() => {
    setFailure(null);
    setGeneration((value) => value + 1);
  }, []);

  // Create / dispose the scene. `generation` changes rebuild it (retry, context restored).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const state = useLabStore.getState();
    const messages = { northPole: t('sphere.northPole'), southPole: t('sphere.southPole') };
    let scene: SphereScene;
    try {
      scene = new SphereScene({
        container,
        display: state.display,
        labels: messages,
        ariaLabel: t('view.canvasLabel'),
        onCameraChange: (snapshot) => {
          useLabStore.getState().setCamera(snapshot);
          if (sceneRef.current) setExaggeration(sceneRef.current.getBodyExaggeration());
        },
        onContextLost: () => {
          logToApp('warn', 'WebGL context lost');
          setFailure({ kind: 'lost' });
        },
        onContextRestored: () => {
          logToApp('info', 'WebGL context restored');
          setFailure(null);
          setGeneration((value) => value + 1);
        },
        onCanvasClick: (click) => useConstructionStore.getState().handleToolEvent(toToolEvent(click)),
        onPointDragStart: (id) => useConstructionStore.getState().beginPointDrag(id),
        onPointDrag: (id, direction) => {
          const unit = unitVector(direction);
          if (unit.ok) useConstructionStore.getState().dragPoint(id, unit.value);
        },
        onPointDragEnd: () => useConstructionStore.getState().endPointDrag(),
        onZenithDrag: (zEqj) => {
          const obs = useObserverStore.getState();
          const ov = useOlympiadOverlayStore.getState();
          const pole = ov.showPrecessionCone ? precessedNorthPoleEqj(ov.precessionEpochYear).eqjVec : [0, 0, 1] as const;
          const next = observerFromZenithEqj(zEqj, obs.frames.sidereal.gastHours, [pole[0], pole[1], pole[2]]);
          obs.setSite({ latitudeDeg: next.latitudeDeg, longitudeDeg: next.longitudeDeg, heightM: obs.site.heightM });
        },
        onSnapChange: (snap: SnapResult | null) => setActiveSnapLabel(snap ? snap.label : null),
        onInspectObject: (target) => setInspected(target),
        onInteractionModeChange: setMode,
        onModifierHintChange: setModifierHint,
        onHoverCoords: (eqj) => {
          window.dispatchEvent(new CustomEvent('sal:sphere-hover-coords', { detail: eqj }));
        },
      });
    } catch (error) {
      logToApp('error', `Scene initialisation failed: ${error instanceof Error ? error.message : String(error)}`);
      setFailure({ kind: 'init' });
      return;
    }
    scene.setAppearance(resolveTheme(useLabStore.getState().appTheme,useLabStore.getState().redIntensity,useLabStore.getState().sphereStyle));
    scene.setReducedMotion(useLabStore.getState().reduceMotion);
    scene.setSnapEnabled(useLabStore.getState().snapToReferences);
    scene.setOverThePoleMode(useLabStore.getState().overThePoleMode);
    const unsubscribeAppearance=useLabStore.subscribe((next,prev)=>{
      if(next.appTheme!==prev.appTheme || next.redIntensity!==prev.redIntensity || next.sphereStyle!==prev.sphereStyle) scene.setAppearance(resolveTheme(next.appTheme,next.redIntensity,next.sphereStyle));
      if(next.reduceMotion!==prev.reduceMotion) scene.setReducedMotion(next.reduceMotion);
      if(next.snapToReferences!==prev.snapToReferences) scene.setSnapEnabled(next.snapToReferences);
      if(next.overThePoleMode!==prev.overThePoleMode) scene.setOverThePoleMode(next.overThePoleMode);
    });
    sceneRef.current = scene;
    sphereSceneRegistry.scene = scene;

    // Construction → display: rebuilt from the evaluated (P02) geometry whenever the model, selection or picks change.
    const pushConstruction = (state: ConstructionState, animateArcId: string | null = null): void => {
      scene.setConstruction(buildConstructionRenderModel(currentConstruction(state), state.evaluation, state.selection, state.toolState.picks), animateArcId);
      scene.setInteraction({ mode: state.toolState.tool === 'select' || state.toolState.tool === 'satellite' ? 'select' : 'create', farSide: state.farSide });
    };
    pushConstruction(useConstructionStore.getState());
    const unsubscribeConstruction = useConstructionStore.subscribe((next, previous) => {
      if (
        next.history !== previous.history ||
        next.transient !== previous.transient ||
        next.selection !== previous.selection ||
        next.toolState !== previous.toolState ||
        next.farSide !== previous.farSide ||
        next.evaluation !== previous.evaluation
      ) {
        const animateArcId = next.addedArcSeq !== previous.addedArcSeq ? next.lastAddedArcId : null;
        pushConstruction(next, animateArcId);
      }
    });

    pushReferences(scene, useObserverStore.getState(), t);
    pushBodies(scene, t);
    scene.setSatellites(satelliteRenderModel(tRef.current));
    const unsubscribeSatellites = useSatelliteStore.subscribe(() => scene.setSatellites(satelliteRenderModel(tRef.current)));
    const unsubscribeObserver = useObserverStore.subscribe((next, previous) => {
      if (next.frames !== previous.frames) scene.setSatellites(satelliteRenderModel(tRef.current));
      if (next.frames !== previous.frames) pushReferences(scene, next, tRef.current);
      if (next.bodies !== previous.bodies || next.frames !== previous.frames) pushBodies(scene, tRef.current);
    });
    const unsubscribeEphemeris = useEphemerisStore.subscribe(() => pushBodies(scene, tRef.current));
    pushFov(scene);
    const unsubscribeSky = useSkyViewStore.subscribe(() => pushFov(scene));
    const unsubscribeFovFrames = useObserverStore.subscribe((next, previous) => {
      if (next.frames !== previous.frames) pushFov(scene);
    });
    const unsubscribeStage = useLabStore.subscribe((next, previous) => {
      if (next.stageView !== previous.stageView) { pushFov(scene); pushBodies(scene, tRef.current); }
    });
    const pushOlympiad = (forcePzxReveal = false): void => {
      const ov = useOlympiadOverlayStore.getState();
      const sat = useAnalyticalSatelliteStore.getState();
      const obs = useObserverStore.getState();
      const origin = useEphemerisStore.getState().origin;
      const disp = useLabStore.getState().display;
      const zenithEqj = obs.frames.eqjToHorizontal[2] as [number, number, number];
      scene.setZenithEqj(disp.showHorizon || disp.showMeridian || ov.showPzxTriangle ? zenithEqj : null);

      // Update magnetic snap targets: reference points, Sun/Moon, active 3D satellite + nodes, existing user points, and active great circles.
      const snapPoints: SnapTargetPoint[] = [
        { id: 'ncp', label: 'P', eqj: ov.showPrecessionCone ? precessedNorthPoleEqj(ov.precessionEpochYear).eqjVec : [0, 0, 1], kind: 'reference' },
        { id: 'vernal', label: 'γ', eqj: [1, 0, 0], kind: 'reference' },
      ];
      if (disp.showHorizon || disp.showMeridian || ov.showPzxTriangle) {
        const refSet = buildReferenceSet(obs.frames, obs.site.latitudeDeg);
        for (const m of refSet.markers) {
          snapPoints.push({ id: m.id, label: tRef.current(MARKER_TEXT[m.id]), eqj: [m.eqj[0], m.eqj[1], m.eqj[2]], kind: 'reference' });
        }
      }
      if (disp.showSun) snapPoints.push({ id: 'sun', label: 'Sun', eqj: obs.bodies.sun[origin].direction, kind: 'body' });
      if (disp.showMoon) snapPoints.push({ id: 'moon', label: 'Moon', eqj: obs.bodies.moon[origin].direction, kind: 'body' });
      const satParams = sat.showOnSphere ? { aKm: sat.aKm, e: sat.e, iDeg: sat.iDeg, raanDeg: sat.raanDeg, argLatDeg: sat.argLatDeg } : null;
      const gmstDeg = obs.frames.sidereal.gastHours * 15;
      const visibleKeplerSats = sat.satellites.filter((item) => item.visible);
      const satellites3d: Satellite3dModel[] = visibleKeplerSats.map((item) => {
        const orb = sampleKeplerOrbit3dEqj(item, obs.utcMs, 128);
        const st = propagateKepler(item, obs.utcMs);
        const tp = computeKeplerTopocentric(st, obs.site.latitudeDeg, obs.site.longitudeDeg, obs.site.heightM, gmstDeg);
        const colorHex = Number.parseInt(item.color.replace('#', ''), 16) || 0x7e22ce;
        return {
          id: item.id,
          name: item.name,
          colorHex,
          ringEqj: orb.ringEqj,
          bodyEqj: orb.bodyEqj,
          ascendingNodeEqj: orb.ascendingNodeEqj,
          descendingNodeEqj: orb.descendingNodeEqj,
          perigeeEqj: orb.perigeeEqj,
          apogeeEqj: orb.apogeeEqj,
          showMarkers: item.showMarkers,
          showSightline: item.showSightline,
          aboveHorizon: tp.aboveHorizon,
          sightlineTargetEqj: tp.topocentricUnitEqj,
        };
      });
      if (satellites3d.length > 0) {
        for (const s3 of satellites3d) {
          snapPoints.push(
            { id: `sat-body-${s3.id}`, label: s3.name, eqj: s3.bodyEqj, kind: 'satellite' },
            { id: `sat-asc-${s3.id}`, label: 'Ω', eqj: s3.ascendingNodeEqj, kind: 'satellite' },
            { id: `sat-desc-${s3.id}`, label: '☋', eqj: s3.descendingNodeEqj, kind: 'satellite' },
            { id: `sat-p-${s3.id}`, label: 'P', eqj: s3.perigeeEqj, kind: 'satellite' },
            { id: `sat-a-${s3.id}`, label: 'A', eqj: s3.apogeeEqj, kind: 'satellite' },
          );
        }
      } else if (satParams) {
        const orb = sampleSatelliteOrbit3dEqj(satParams, 24);
        snapPoints.push(
          { id: 'sat-body', label: 'Sat', eqj: orb.bodyEqj, kind: 'satellite' },
          { id: 'sat-asc', label: 'Ω', eqj: orb.ascendingNodeEqj, kind: 'satellite' },
          { id: 'sat-desc', label: '☋', eqj: orb.descendingNodeEqj, kind: 'satellite' },
        );
      }
      const cState = useConstructionStore.getState();
      const activeConstruction = currentConstruction(cState);
      for (const id of activeConstruction.order) {
        const obj = activeConstruction.objects[id];
        const ev = cState.evaluation[id];
        if (obj?.kind === 'point' && ev?.status === 'ok' && ev.kind === 'point') {
          snapPoints.push({ id, label: obj.label || id, eqj: [ev.direction[0], ev.direction[1], ev.direction[2]], kind: 'construction' });
        }
      }
      const snapCircles: SnapTargetCircle[] = [];
      if (disp.showEquator) snapCircles.push({ id: 'equator', label: 'Equator', normalEqj: [0, 0, 1] });
      if (disp.showHorizon || ov.showPzxTriangle) snapCircles.push({ id: 'horizon', label: 'Horizon', normalEqj: zenithEqj });
      if (disp.showEcliptic) {
        snapCircles.push({ id: 'ecliptic', label: 'Ecliptic', normalEqj: [0, -Math.sin((23.439291 * Math.PI) / 180), Math.cos((23.439291 * Math.PI) / 180)] });
      }
      if ((disp.showMeridian || ov.showPzxTriangle) && Math.hypot(zenithEqj[1], -zenithEqj[0]) > 1e-6) {
        snapCircles.push({ id: 'meridian', label: 'PZ Meridian', normalEqj: [-zenithEqj[1], zenithEqj[0], 0] });
      }
      scene.setSnapTargets(snapPoints, snapCircles);

      // Build clickable inspect candidates (bodies + fundamental poles/equinoxes/cardinals).
      const eps = (23.439291 * Math.PI) / 180;
      const inspectCandidates: InspectCandidate[] = [];
      if (disp.showSun) inspectCandidates.push({ id: 'sun', kind: 'body', eqj: obs.bodies.sun[origin].direction, radiusPx: 14 });
      if (disp.showMoon) inspectCandidates.push({ id: 'moon', kind: 'body', eqj: obs.bodies.moon[origin].direction, radiusPx: 14 });
      inspectCandidates.push(
        { id: 'ncp', kind: 'reference', eqj: ov.showPrecessionCone ? precessedNorthPoleEqj(ov.precessionEpochYear).eqjVec : [0, 0, 1], radiusPx: 12 },
        { id: 'scp', kind: 'reference', eqj: [0, 0, -1], radiusPx: 12 },
        { id: 'nep', kind: 'reference', eqj: [0, -Math.sin(eps), Math.cos(eps)], radiusPx: 12 },
        { id: 'sep', kind: 'reference', eqj: [0, Math.sin(eps), -Math.cos(eps)], radiusPx: 12 },
        { id: 'vernal-equinox', kind: 'reference', eqj: [1, 0, 0], radiusPx: 12 },
        { id: 'autumnal-equinox', kind: 'reference', eqj: [-1, 0, 0], radiusPx: 12 },
      );
      if (disp.showHorizon || disp.showMeridian || ov.showPzxTriangle) {
        const refSet = buildReferenceSet(obs.frames, obs.site.latitudeDeg);
        for (const m of refSet.markers) {
          if (['zenith', 'nadir', 'north', 'east', 'south', 'west', 'ncp-date', 'scp-date'].includes(m.id)) {
            inspectCandidates.push({ id: m.id, kind: 'reference', eqj: [m.eqj[0], m.eqj[1], m.eqj[2]], radiusPx: 12 });
          }
        }
      }
      for (const s3 of satellites3d) {
        inspectCandidates.push({ id: `kepler:${s3.id}:body`, kind: 'reference', eqj: s3.bodyEqj, radiusPx: 14 });
        if (s3.showMarkers) {
          inspectCandidates.push(
            { id: `kepler:${s3.id}:asc`, kind: 'reference', eqj: s3.ascendingNodeEqj, radiusPx: 11 },
            { id: `kepler:${s3.id}:desc`, kind: 'reference', eqj: s3.descendingNodeEqj, radiusPx: 11 },
            { id: `kepler:${s3.id}:perigee`, kind: 'reference', eqj: s3.perigeeEqj, radiusPx: 11 },
            { id: `kepler:${s3.id}:apogee`, kind: 'reference', eqj: s3.apogeeEqj, radiusPx: 11 },
          );
        }
      }
      scene.setInspectTargets(inspectCandidates);

      const anyActive =
        ov.showPzxTriangle ||
        ov.showPolarTriangle ||
        ov.showTripleSunPaths ||
        ov.showTwilightCircles ||
        ov.showSphericalArea ||
        ov.showRateVectors ||
        ov.showAlmucantar ||
        ov.showPrecessionCone ||
        ov.showGreatCirclePath ||
        sat.showOnSphere;
      if (!anyActive) {
        scene.setOlympiadOverlays(null);
        return;
      }
      const eqjToEqd = eqjToEqdMatrix(obs.utcMs);
      const bodyEqj = obs.bodies[ov.pzxTarget][origin].direction;
      const bodyEnu = applyMatrix(obs.frames.eqjToHorizontal, bodyEqj);
      const hasConstructionTriangle = Object.values(activeConstruction.objects).some((obj) => obj.kind === 'triangle');
      scene.setOlympiadOverlays(
        {
          eqjToHorizontal: obs.frames.eqjToHorizontal,
          eqjToEqd,
          pzx: ov.showPzxTriangle ? buildPzxTriangleModel(obs.frames, eqjToEqd, bodyEqj, obs.site.latitudeDeg, obs.site.heightM, ov.thresholdDeg) : null,
          highlightedElement: ov.highlightedElement ?? ov.pinnedElement,
          showTripleSunPaths: ov.showTripleSunPaths,
          showTwilightCircles: ov.showTwilightCircles,
          showPolarTriangle: ov.showPolarTriangle,
          polarSourceVertices: ov.polarSourceVertices,
          showSphericalArea: ov.showSphericalArea,
          hasConstructionTriangle,
          showRateVectors: ov.showRateVectors,
          bodyEnu,
          observerLatDeg: obs.site.latitudeDeg,
          showAlmucantar: ov.showAlmucantar,
          almucantarAltDeg: ov.almucantarAltDeg,
          showPrecessionCone: ov.showPrecessionCone,
          precessionEpochYear: ov.precessionEpochYear,
          zenithEqj,
          satellite3d: satParams,
          satellites3d,
          showGreatCirclePath: ov.showGreatCirclePath,
          gcFrom: ov.gcFrom,
          gcTo: ov.gcTo,
        },
        forcePzxReveal,
        ov.pzxRevealMode,
      );
    };
    pushOlympiad();
    const unsubscribeOlympiad = useOlympiadOverlayStore.subscribe((next, prev) => {
      pushOlympiad(next.pzxRevealSeq !== prev.pzxRevealSeq);
    });
    const unsubscribeAnalyticalSat = useAnalyticalSatelliteStore.subscribe(() => {
      useConstructionStore.getState().reevaluate();
      pushOlympiad(false);
    });
    const unsubscribeOlympiadConstruction = useConstructionStore.subscribe((next, prev) => {
      if (next.history !== prev.history || next.evaluation !== prev.evaluation) pushOlympiad(false);
    });
    const unsubscribeOlympiadObserver = useObserverStore.subscribe((next, prev) => {
      if (next.frames !== prev.frames || next.bodies !== prev.bodies || next.site !== prev.site || next.utcMs !== prev.utcMs) pushOlympiad(false);
    });
    const unsubscribeOlympiadEphemeris = useEphemerisStore.subscribe((next, prev) => {
      if (next.origin !== prev.origin) pushOlympiad(false);
    });
    const unsubscribeDisplay = useLabStore.subscribe((next, previous) => {
      if (next.display !== previous.display) {
        pushBodies(scene, tRef.current);
        pushOlympiad(false);
      }
    });

    const unsubscribe = useLabStore.subscribe((next, previous) => {
      if (next.viewCommand !== previous.viewCommand && next.viewCommand) {
        const { type, target, camera } = next.viewCommand;
        if (type === 'reset') scene.animateResetView();
        else if (type === 'restore') { if (camera) scene.restoreCamera(camera); }
        else if (type === 'lookAt') {
          if (target) scene.animateLookAtEqj(target);
        }
        else scene.zoomBy(type === 'zoomIn' ? 1.25 : 1 / 1.25);
      }
    });

    if (new URLSearchParams(window.location.search).has('debug')) {
      window.__SAL_DEBUG__ = {
        getInfo: () => (sceneRef.current ? sceneRef.current.getDebugInfo() : null),
        projectEqj: (eqj) => (sceneRef.current ? sceneRef.current.projectEqj(eqj) : null),
        construction: () => {
          const state = useConstructionStore.getState();
          const construction = currentConstruction(state);
          return {
            order: construction.order,
            statuses: Object.fromEntries(Object.values(state.evaluation).map((e) => [e.id, e.status])),
            selection: state.selection,
            tool: state.toolState.tool,
            picks: state.toolState.picks,
          };
        },
        point: (id) => {
          const state = useConstructionStore.getState();
          const evaluated = state.evaluation[id];
          const object = currentConstruction(state).objects[id];
          if (!evaluated || evaluated.status !== 'ok' || evaluated.kind !== 'point' || object?.kind !== 'point') return null;
          const d = evaluated.direction;
          return { eqj: [d[0], d[1], d[2]], binding: object.binding, angles: { ...allFrameAngles(useObserverStore.getState().frames, d) } };
        },
        lookAt: (eqj) => sceneRef.current?.lookAtEqj([eqj[0], eqj[1], eqj[2]]),
        bodyDirection: (body) => {
          const d = useObserverStore.getState().bodies[body][useEphemerisStore.getState().origin].direction;
          return [d[0], d[1], d[2]];
        },
        observer: () => {
          const o = useObserverStore.getState();
          return { utcMs: o.utcMs, ...o.site, timeZone: o.timeZone, lastHours: o.frames.sidereal.lastHours };
        },
        skyCamera: () => {
          const sky = useSkyViewStore.getState();
          const camera = currentSkyCamera(sky);
          return {
            pointing: camera.pointing,
            horizontalDeg: camera.fov.horizontalDeg,
            verticalDeg: camera.fov.verticalDeg,
            diagonalDeg: camera.fov.diagonalDeg,
            aspect: camera.fov.aspect,
            fovAxis: sky.fovAxis,
            fovDeg: sky.fovDeg,
            coneDeg: sky.coneEnabled ? sky.coneDeg : null,
          };
        },
        firstPerson: () => firstPersonRegistry.scene?.getDebugInfo() ?? null,
        projectFirstPerson: (eqj) => firstPersonRegistry.scene?.projectEnu(applyMatrix(useObserverStore.getState().frames.eqjToHorizontal, [eqj[0], eqj[1], eqj[2]])) ?? null,
        projectFirstPersonEnu: (enu) => firstPersonRegistry.scene?.projectEnu([enu[0], enu[1], enu[2]]) ?? null,
        marker: (id) => {
          const o = useObserverStore.getState();
          const m = buildReferenceSet(o.frames, o.site.latitudeDeg).markers.find((entry) => entry.id === id);
          return m ? [m.eqj[0], m.eqj[1], m.eqj[2]] : null;
        },
        classify: (eqj) => {
          const sky = useSkyViewStore.getState();
          const enu = applyMatrix(useObserverStore.getState().frames.eqjToHorizontal, [eqj[0], eqj[1], eqj[2]]);
          return { ...classifyDirection(currentSkyCamera(sky), enu, sky.coneEnabled ? sky.coneDeg : null), enu };
        },
      };
    }

    return () => {
      unsubscribeAppearance();
      unsubscribe();
      unsubscribeConstruction();
      unsubscribeObserver();
      unsubscribeSatellites();
      unsubscribeEphemeris();
      unsubscribeDisplay();
      unsubscribeSky();
      unsubscribeFovFrames();
      unsubscribeStage();
      unsubscribeOlympiad();
      unsubscribeAnalyticalSat();
      unsubscribeOlympiadConstruction();
      unsubscribeOlympiadObserver();
      unsubscribeOlympiadEphemeris();
      scene.dispose();
      sceneRef.current = null;
      if (sphereSceneRegistry.scene === scene) sphereSceneRegistry.scene = null;
      delete window.__SAL_DEBUG__;
    };
    // `t` is intentionally excluded: language changes are applied by the effect below without rebuilding the scene.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation]);

  useEffect(() => {
    sceneRef.current?.setDisplay(display);
  }, [display]);

  useEffect(() => {
    tRef.current = t;
    const scene = sceneRef.current;
    if (!scene) return;
    scene.setLabels({ northPole: t('sphere.northPole'), southPole: t('sphere.southPole') }, t('view.canvasLabel'));
    scene.setSatellites(satelliteRenderModel(t));
    pushReferences(scene, useObserverStore.getState(), t);
    pushBodies(scene, t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  useEffect(() => {
    const onDismiss = () => setInspected(null);
    window.addEventListener('sal:dismiss-object-info', onDismiss);
    return () => window.removeEventListener('sal:dismiss-object-info', onDismiss);
  }, []);

  // Build live reference directions + Object Info Card view model & sync 3D selection ring.
  const epsRad = (23.439291 * Math.PI) / 180;
  const refDirections: Record<string, readonly [number, number, number]> = {
    ncp: showPrecessionCone ? precessedNorthPoleEqj(precessionEpochYear).eqjVec : [0, 0, 1],
    scp: [0, 0, -1],
    nep: [0, -Math.sin(epsRad), Math.cos(epsRad)],
    sep: [0, Math.sin(epsRad), -Math.cos(epsRad)],
    'vernal-equinox': [1, 0, 0],
    'autumnal-equinox': [-1, 0, 0],
  };
  for (const m of buildReferenceSet(observerFrames, observerSite.latitudeDeg).markers) {
    refDirections[m.id] = [m.eqj[0], m.eqj[1], m.eqj[2]];
  }
  const activeConstruction = currentConstruction(constructionState);
  const keplerSatellites = useAnalyticalSatelliteStore((s) => s.satellites);
  const objectInfo =
    stageView === 'sphere' && inspected && showObjectInfoCards
      ? buildObjectInfo({
          target: inspected,
          language,
          t,
          precision,
          origin: ephemerisOrigin,
          refraction: ephemerisRefraction,
          utcMs: observerUtcMs,
          frames: observerFrames,
          bodies: observerBodies,
          latitudeDeg: observerSite.latitudeDeg,
          construction: activeConstruction,
          evaluation: constructionState.evaluation,
          referenceDirections: refDirections,
          satellites: keplerSatellites,
          observerSite,
          gmstDeg: observerFrames.sidereal.gastHours * 15,
        })
      : null;

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (!inspected || stageView !== 'sphere') {
      scene.setInspectHighlight(null);
      return;
    }
    if (inspected.kind === 'body') {
      const dir = observerBodies[inspected.id][ephemerisOrigin].direction;
      scene.setInspectHighlight({ eqj: [dir[0], dir[1], dir[2]], radius: 0.062 });
    } else if (inspected.kind === 'kepler-sat') {
      const sat = keplerSatellites.find((s) => s.id === inspected.satId);
      if (sat) {
        const st = propagateKepler(sat, observerUtcMs);
        const eqj =
          inspected.marker === 'asc'
            ? st.keyPoints.ascendingNode.unitEqj
            : inspected.marker === 'desc'
              ? st.keyPoints.descendingNode.unitEqj
              : inspected.marker === 'perigee'
                ? st.keyPoints.perigee.unitEqj
                : inspected.marker === 'apogee'
                  ? st.keyPoints.apogee.unitEqj
                  : st.unitEqj;
        scene.setInspectHighlight({ eqj: [eqj[0], eqj[1], eqj[2]], radius: 0.055 });
      } else {
        scene.setInspectHighlight(null);
      }
    } else if (inspected.kind === 'reference') {
      const dir = refDirections[inspected.id];
      scene.setInspectHighlight(dir ? { eqj: dir, radius: 0.048 } : null);
    } else if (inspected.kind === 'construction') {
      const ev = constructionState.evaluation[inspected.id];
      scene.setInspectHighlight(ev && ev.status === 'ok' && ev.kind === 'point' ? { eqj: ev.direction, radius: 0.048 } : null);
    } else {
      scene.setInspectHighlight(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspected, stageView, observerBodies, observerFrames, observerSite.latitudeDeg, observerUtcMs, ephemerisOrigin, showPrecessionCone, precessionEpochYear, constructionState.evaluation, keplerSatellites]);

  const instruction = toolInstruction(toolState);
  const badgeKind = mode === 'orbit' ? 'orbit' : mode === 'drag-point' ? 'edit' : toolState.tool === 'select' ? 'select' : 'create';
  const badgeText =
    badgeKind === 'orbit'
      ? t('mode.orbit')
      : badgeKind === 'edit'
        ? t('mode.edit')
        : badgeKind === 'select'
          ? t('mode.select') + (farSide ? ` · ${t('tools.farSide')}` : '')
          : t('mode.create', { tool: t(TOOL_LABELS[toolState.tool]) }) + (farSide ? ` · ${t('tools.farSide')}` : '');

  return (
    <section
      className={`stage${stageView === 'sphere' ? '' : ` stage--${stageView}`}`}
      aria-label={t('app.title')}
      data-view={stageView}
      {...(stageView === 'observer'
        ? {
            'data-primary': primary,
            'data-globe': observerGlobeVisible ? 'on' : 'off',
            'data-obs-panel': observerInfoVisible ? 'on' : 'off',
          }
        : {})}
    >
      {stageView === 'map' && <MapView />}
      {stageView === 'gnomon' && <GnomonView key={presetRevision} />}
      {stageView === 'experiments' && <ExperimentsView />}
      {stageView === 'eclipses' && <EclipseView />}
      {stageView === 'satellites' && <SatellitesView />}
      {stageView === 'observer' && <FirstPersonView inset={primary === 'sphere'} />}
      {stageView === 'observer' && <ObserverPanel />}
      {stageView === 'observer' && workspaceLayout === 'focus' && !observerInfoVisible && (
        <button
          type="button"
          className="obs-floating-controls-btn"
          data-testid="obs-floating-controls-toggle"
          onClick={() => useLabStore.getState().toggleObserverInfo()}
        >
          <SlidersHorizontal size={13} aria-hidden="true" />
          <span>{language === 'fa' ? 'پنل رصدگر' : 'Observer Controls'}</span>
        </button>
      )}
      {/* The same sphere scene in every view: in the map and observer views it becomes a synchronized inset (never hidden). */}
      <div className="scene-frame">
        <div ref={containerRef} className="stage__viewport" data-testid="sphere-viewport" />
        <div className="viewport-dock" role="toolbar" aria-label={language === 'fa' ? 'ابزارهای سریع نما' : 'Quick viewport controls'} data-testid="viewport-dock">
          <button
            type="button"
            className="viewport-dock__btn"
            aria-pressed={snapToReferences}
            data-testid="toggle-magnetic-snap"
            title={language === 'fa' ? 'چسبندگی مغناطیسی به نقاط و خطوط مرجع' : 'Magnetic Snap to references'}
            aria-label={language === 'fa' ? 'چسبندگی مغناطیسی' : 'Magnetic Snap'}
            onClick={() => useLabStore.getState().toggleSnapToReferences()}
          >
            <Magnet size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>{language === 'fa' ? 'آهنربا' : 'Snap'}</span>
          </button>
          <button
            type="button"
            className="viewport-dock__btn"
            aria-pressed={hideAllLabels}
            data-testid="toggle-labels-only"
            title={language === 'fa' ? 'فقط خطوط (مخفی‌سازی برچسب‌ها)' : 'Lines-Only Mode (Hide Labels)'}
            aria-label={language === 'fa' ? 'فقط خطوط (مخفی‌سازی برچسب‌ها)' : 'Lines-Only Mode (Hide Labels)'}
            onClick={() => useLabStore.getState().toggleHideAllLabels()}
          >
            <Tags size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>{language === 'fa' ? 'فقط خطوط' : 'Lines'}</span>
          </button>
          <button
            type="button"
            className="viewport-dock__btn"
            aria-pressed={uiVerbosity === 'minimal'}
            data-testid="toggle-minimal-mode"
            title={language === 'fa' ? 'حالت مینیمال' : 'Toggle Minimal Mode'}
            aria-label={language === 'fa' ? 'حالت مینیمال' : 'Toggle Minimal Mode'}
            onClick={() => useLabStore.getState().toggleMinimalMode()}
          >
            <SlidersHorizontal size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>{language === 'fa' ? 'مینیمال' : 'Minimal'}</span>
          </button>
          <button
            type="button"
            className="viewport-dock__btn"
            aria-pressed={workspaceLayout === 'focus'}
            data-testid="dock-focus-toggle"
            title={language === 'fa' ? 'نمای تمام‌صفحه (F)' : 'Full Screen Mode (F)'}
            aria-label={language === 'fa' ? 'نمای تمام‌صفحه' : 'Full Screen Mode'}
            onClick={() => useLabStore.getState().setWorkspaceLayout(workspaceLayout === 'focus' ? 'standard' : 'focus')}
          >
            {workspaceLayout === 'focus' ? <Minimize2 size={14} strokeWidth={1.5} aria-hidden="true" /> : <Maximize2 size={14} strokeWidth={1.5} aria-hidden="true" />}
            <span>{language === 'fa' ? 'تمام‌صفحه' : 'Full Screen'}</span>
          </button>
          <button
            type="button"
            className="viewport-dock__btn"
            data-testid="dock-reset-camera"
            title={t('view.reset')}
            aria-label={t('view.reset')}
            onClick={() => issueViewCommand('reset')}
          >
            <RotateCcw size={14} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="viewport-dock__btn viewport-dock__btn--danger"
            data-testid="reset-all"
            title={language === 'fa' ? 'بازنشانی کامل' : 'Reset All'}
            aria-label={language === 'fa' ? 'بازنشانی کامل' : 'Reset All'}
            onClick={() => {
              performResetAll();
              setDockStatus(language === 'fa' ? 'محیط کار بازنشانی شد' : 'Workspace reset');
              window.setTimeout(() => setDockStatus(null), 3000);
            }}
          >
            <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>{language === 'fa' ? 'بازنشانی' : 'Reset All'}</span>
          </button>
          {activeSnapLabel && (
            <span className="viewport-dock__status" role="status" data-testid="snap-indicator">
              {language === 'fa' ? `قفل: ${activeSnapLabel}` : `Snap: ${activeSnapLabel}`}
            </span>
          )}
          {dockStatus && (
            <span className="viewport-dock__status" role="status" data-testid="dock-status">
              {dockStatus}
            </span>
          )}
        </div>
        {objectInfo && (
          <ObjectInfoCard
            model={objectInfo}
            language={language}
            onClose={() => {
              setInspected(null);
              sceneRef.current?.setInspectHighlight(null);
            }}
          />
        )}
        {stageView === 'sphere' && modifierHint && (
          <div className="modifier-hint-pill" role="status" data-testid="modifier-hint-pill" dir={language === 'fa' ? 'rtl' : 'ltr'}>
            {modifierHint === 'trackball'
              ? (language === 'fa' ? 'راست/وسط + درگ · چرخش فراقطبی آزاد' : 'Right/Middle-Drag · Over-the-Pole Trackball')
              : modifierHint === 'ctrl'
                ? (language === 'fa' ? 'Ctrl · چرخش دقیق (۰.۲×)' : 'Ctrl · Fine Precision (0.2×)')
                : (language === 'fa' ? 'Shift · قفل زاویه‌ای ۱۵°' : 'Shift · 15° Angle Snap')}
          </div>
        )}
      </div>
      {workspaceLayout === 'focus' && !failure && <FocusStudioHud />}
      {(stageView === 'map' || stageView === 'gnomon' || stageView === 'experiments' || stageView === 'eclipses' || (stageView === 'observer' && primary === 'observer' && observerGlobeVisible)) && (
        <p className="stage__inset-caption" data-testid="inset-caption">
          {t('map.insetCaption')}
        </p>
      )}
      <CanvasWatermark />

      {failure ? (
        <div className="stage__error" role="alert" data-testid="scene-error">
          <h2>{failure.kind === 'lost' ? t('error.contextLostTitle') : t('error.webglTitle')}</h2>
          <p>{failure.kind === 'lost' ? t('error.contextLostBody') : t('error.webglBody')}</p>
          <button type="button" className="button" onClick={retry}>
            {t('error.retry')}
          </button>
        </div>
      ) : (
        <>
          <div className="stage__toolbar" role="toolbar" aria-label={t('app.title')}>
            <div className="segmented" role="group" aria-label={t('map.viewSwitch')}>
              <button type="button" className="button button--small" aria-pressed={stageView === 'sphere'} onClick={() => setStageView('sphere')} data-testid="view-sphere" aria-label={t('map.viewSphere')} title={t('map.viewSphere')}>
                <SphereIcon size={14} /><span className="btn-label">{t('map.viewSphere')}</span>
              </button>
              <button type="button" className="button button--small" aria-pressed={stageView === 'map'} onClick={() => setStageView('map')} data-testid="view-map" aria-label={t('map.viewMap')} title={language === 'fa' ? 'تسطیح و نقشه‌نگاری' : 'Map & Sphere Projections'}>
                <EarthMapIcon size={14} /><span className="btn-label">{t('map.viewMap')}</span>
              </button>
              <button type="button" className="button button--small" aria-pressed={stageView === 'observer'} onClick={() => setStageView('observer')} data-testid="view-observer" aria-label={t('map.viewObserver')} title={t('map.viewObserver')}>
                <ObserverHorizonIcon size={14} /><span className="btn-label">{t('map.viewObserver')}</span>
              </button>
              <button type="button" className="button button--small" aria-pressed={stageView === 'gnomon'} onClick={() => setStageView('gnomon')} data-testid="view-gnomon" aria-label={t('gnomon.title')} title={t('gnomon.title')}>
                <GnomonIcon size={14} /><span className="btn-label">{t('gnomon.title')}</span>
              </button>
              <button type="button" className="button button--small" aria-pressed={stageView === 'experiments'} onClick={() => setStageView('experiments')} data-testid="view-experiments" aria-label={t('experiments.title')} title={t('experiments.title')}>
                <AnalemmaIcon size={14} /><span className="btn-label">{t('experiments.title')}</span>
              </button>
              <button type="button" className="button button--small" aria-pressed={stageView === 'satellites'} onClick={() => setStageView('satellites')} data-testid="view-satellites" aria-label={language === 'fa' ? 'ماهواره‌ها' : 'Satellites'} title={language === 'fa' ? 'ماهواره‌ها' : 'Satellites'}>
                <SatelliteIcon size={14} /><span className="btn-label">{language === 'fa' ? 'ماهواره‌ها' : 'Satellites'}</span>
              </button>
              {stageView === 'observer' && <><ObserverInfoToggle /><LookDetailsToggle /></>}
            </div>
            {stageView === 'sphere' && (
              <>
                <button type="button" className="icon-button" onClick={() => issueViewCommand('zoomIn')} aria-label={t('view.zoomIn')} title={t('view.zoomIn')}>
                  +
                </button>
                <button type="button" className="icon-button" onClick={() => issueViewCommand('zoomOut')} aria-label={t('view.zoomOut')} title={t('view.zoomOut')}>
                  −
                </button>
                <button type="button" className="button button--small" onClick={() => issueViewCommand('reset')} data-testid="reset-view" aria-label={t('view.reset')} title={t('view.reset')}>
                  <RotateCcw size={13} strokeWidth={1.5} aria-hidden="true" /><span className="btn-label">{t('view.reset')}</span>
                </button>
              </>
            )}
          </div>
          <p className="stage__hint">{t('view.hint')}</p>
          {exaggerationValues.length > 0 && (
            <p className="stage__legend" data-testid="marker-legend">
              {t('body.markerLegend', { factor: Math.round(Math.min(...exaggerationValues)) })}
            </p>
          )}
          <div className={`mode-badge mode-badge--${badgeKind}`} data-testid="mode-badge" aria-live="polite">
            <strong>{badgeText}</strong>
            {mode === 'idle' && toolState.tool !== 'select' ? <span>{t(messageKey(instruction.key, 'tool.select.hint'), instruction.params)}</span> : null}
          </div>
        </>
      )}
    </section>
  );
}

function ObserverInfoToggle() {
  const { t } = useI18n();
  const visible = useLabStore((s) => s.observerInfoVisible);
  const toggle = useLabStore((s) => s.toggleObserverInfo);
  return <button type="button" className="button button--small" aria-expanded={visible} aria-controls="observer-information" onClick={toggle} data-testid="observer-info-toggle">{t('observer.infoPanel')}</button>;
}

function LookDetailsToggle() {
  const { language } = useI18n();
  const visible=useLabStore(s=>s.lookDetailsVisible), toggle=useLabStore(s=>s.toggleLookDetails);
  return <button type="button" className="button button--small" aria-pressed={visible} data-testid="look-details-toggle" onClick={toggle}>{language==='fa'?'جزئیات جهت دید':'Look-direction details'}</button>;
}

function toToolEvent(click: SceneClick): ToolEvent {
  if (click.hit?.kind === 'point') return { type: 'click-point', id: click.hit.id };
  if (click.hit?.kind === 'object') return { type: 'click-object', id: click.hit.id };
  if (!click.direction) return { type: 'click-outside' };
  const unit = unitVector(click.direction);
  return unit.ok ? { type: 'click-sphere', direction: unit.value } : { type: 'click-outside' };
}
