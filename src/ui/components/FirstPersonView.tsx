import { resolveTheme } from '../../shared/appearance';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WORLD_CAPITALS } from '../../core/data/worldCapitals';
import { computeGreatCirclePath } from '../../core/geodesy/greatCirclePath';
import { dragPointing } from '../../core/view/skyCamera';
import { ObserverScene, type FirstPersonLabels } from '../../render/ObserverScene';
import { useConstructionStore } from '../../state/constructionStore';
import { useSatelliteStore } from '../../state/satelliteStore';
import { withSatellites } from '../satelliteRenderModel';
import { useEphemerisStore } from '../../state/ephemerisStore';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { useLabStore } from '../../state/labStore';
import { useObserverStore } from '../../state/observerStore';
import { currentSkyCamera, useSkyViewStore } from '../../state/skyViewStore';
import { logToApp } from '../bridge';
import { formatCoordinate } from '../format';
import type { Translate } from '../i18n/useI18n';
import { useI18n } from '../i18n/useI18n';
import { bodyRenderModel, constructionRenderModel } from '../sceneModels';
import { Num } from './StatusBadge';

/** Shared handle for the debug hook (tests) — the first-person scene currently mounted, if any. */
export const firstPersonRegistry: { scene: ObserverScene | null } = { scene: null };

function labelsOf(t: Translate): FirstPersonLabels {
  return {
    north: t('ref.north'),
    east: t('ref.east'),
    south: t('ref.south'),
    west: t('ref.west'),
    zenith: t('ref.zenith'),
    nadir: t('ref.nadir'),
    horizon: t('observer.horizon'),
  };
}

function pushModel(scene: ObserverScene, t: Translate): void {
  const body = bodyRenderModel(t);
  const sky = useSkyViewStore.getState();
  scene.setModel({ ...body, construction: withSatellites(constructionRenderModel(), t), coneDeg: sky.coneEnabled ? sky.coneDeg : null });
}

const fix = (value: number, digits: number): string => (Object.is(value, -0) ? 0 : value).toFixed(digits);

/**
 * First-person sky view (P07). Fed from the same stores as the external sphere: observer frames and body states
 * (adapter), ephemeris display settings, the evaluated construction, and the sky camera (display state). Interaction
 * only changes the sky camera.
 */
export function FirstPersonView({ inset }: { inset: boolean }) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ObserverScene | null>(null);
  const tRef = useRef(t);
  const [failed, setFailed] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [dragging, setDragging] = useState(false);
  const pointing = useSkyViewStore((s) => s.pointing);
  const fovAxis = useSkyViewStore((s) => s.fovAxis);
  const fovDeg = useSkyViewStore((s) => s.fovDeg);
  const aspect = useSkyViewStore((s) => s.aspect);
  const language = useLabStore((s) => s.language);
  const fa = language === 'fa';
  const precision = useLabStore((s) => s.coordinatePrecision);
  const lookDetailsVisible = useLabStore(s=>s.lookDetailsVisible);
  const showCapitals = useLabStore((s) => s.showCapitals);
  const site = useObserverStore((s) => s.site);
  const camera = currentSkyCamera({ pointing, fovAxis, fovDeg, aspect });

  const capitalBearings = useMemo(() => {
    if (!showCapitals || inset) return [];
    const from = { latDeg: site.latitudeDeg, lonDeg: site.longitudeDeg };
    return WORLD_CAPITALS.map((c) => {
      const res = computeGreatCirclePath(from, { latDeg: c.latDeg, lonDeg: c.lonDeg });
      return { cap: c, distKm: res.greatCircleKm, bearingDeg: res.initialBearingDeg };
    })
      .filter((item) => item.distKm > 10)
      .sort((a, b) => a.distKm - b.distKm)
      .slice(0, 8);
  }, [showCapitals, inset, site.latitudeDeg, site.longitudeDeg]);

  const retry = useCallback(() => {
    setFailed(false);
    setGeneration((g) => g + 1);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let scene: ObserverScene;
    const sky = useSkyViewStore.getState;
    try {
      scene = new ObserverScene({
        container,
        ariaLabel: tRef.current('observer.canvasLabel'),
        labels: labelsOf(tRef.current),
        onResize: (width, height) => {
          sky().setAspect(width / height);
          // the subscription below re-applies the camera when the aspect changed; make sure it is applied once
          sceneRef.current?.setCamera(currentSkyCamera(sky()));
        },
        onDrag: (dx, dy, _width, height) => sky().setPointing(dragPointing(currentSkyCamera(sky()), dx, dy, height)),
        onDragStateChange: setDragging,
        onZoom: (factor) => sky().setFov(sky().fovDeg * factor),
        onTurn: (dAz, dAlt) => {
          const p = sky().pointing;
          sky().setPointing({ azimuthDeg: p.azimuthDeg + dAz, altitudeDeg: p.altitudeDeg + dAlt });
        },
        onContextLost: () => {
          logToApp('warn', 'First-person WebGL context lost');
          setFailed(true);
        },
        onContextRestored: () => {
          setFailed(false);
          setGeneration((g) => g + 1);
        },
      });
    } catch (error) {
      logToApp('error', `First-person view initialisation failed: ${error instanceof Error ? error.message : String(error)}`);
      setFailed(true);
      return;
    }
    scene.setAppearance(resolveTheme(useLabStore.getState().appTheme,useLabStore.getState().redIntensity));
    const unsubscribeAppearance=useLabStore.subscribe((next,prev)=>{if(next.appTheme!==prev.appTheme || next.redIntensity!==prev.redIntensity) scene.setAppearance(resolveTheme(next.appTheme,next.redIntensity));});
    sceneRef.current = scene;
    firstPersonRegistry.scene = scene;
    scene.setCamera(currentSkyCamera(sky()));
    scene.setShowTwilightCircles(useOlympiadOverlayStore.getState().showTwilightCircles);
    pushModel(scene, tRef.current);
    const unsubscribeOlympiad = useOlympiadOverlayStore.subscribe((next, prev) => {
      if (next.showTwilightCircles !== prev.showTwilightCircles) scene.setShowTwilightCircles(next.showTwilightCircles);
    });

    const unsubscribeSky = useSkyViewStore.subscribe((next, previous) => {
      if (next.pointing !== previous.pointing || next.fovAxis !== previous.fovAxis || next.fovDeg !== previous.fovDeg || next.aspect !== previous.aspect) {
        scene.setCamera(currentSkyCamera(next));
      }
      if (next.coneEnabled !== previous.coneEnabled || next.coneDeg !== previous.coneDeg) pushModel(scene, tRef.current);
    });
    const unsubscribeObserver = useObserverStore.subscribe((next, previous) => {
      if (next.bodies !== previous.bodies || next.frames !== previous.frames) pushModel(scene, tRef.current);
    });
    const unsubscribeEphemeris = useEphemerisStore.subscribe(() => pushModel(scene, tRef.current));
    const unsubscribeSatellites = useSatelliteStore.subscribe(() => pushModel(scene, tRef.current));
    const unsubscribeLab = useLabStore.subscribe((next, previous) => {
      if (next.display !== previous.display) pushModel(scene, tRef.current);
    });
    const unsubscribeConstruction = useConstructionStore.subscribe((next, previous) => {
      if (next.history !== previous.history || next.transient !== previous.transient || next.evaluation !== previous.evaluation || next.selection !== previous.selection) {
        pushModel(scene, tRef.current);
      }
    });
    return () => {
      unsubscribeAppearance();
      unsubscribeSky();
      unsubscribeObserver();
      unsubscribeEphemeris();
      unsubscribeSatellites();
      unsubscribeLab();
      unsubscribeConstruction();
      unsubscribeOlympiad();
      scene.dispose();
      sceneRef.current = null;
      if (firstPersonRegistry.scene === scene) firstPersonRegistry.scene = null;
    };
  }, [generation]);

  useEffect(() => {
    tRef.current = t;
    const scene = sceneRef.current;
    if (!scene) return;
    scene.setLabels(labelsOf(t), t('observer.canvasLabel'));
    pushModel(scene, t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  return (
    <div className={`observer-view${dragging ? ' is-dragging' : ''}`} data-testid="fp-viewport" data-inset={inset ? 'true' : 'false'}>
      <div ref={containerRef} className="observer-view__canvas" />
      {failed ? (
        <div className="stage__error" role="alert" data-testid="fp-error">
          <h2>{t('error.webglTitle')}</h2>
          <p>{t('error.webglBody')}</p>
          <button type="button" className="button" onClick={retry}>
            {t('error.retry')}
          </button>
        </div>
      ) : (
        <>
          <div className="fp-reticle" aria-hidden="true" />
          {inset ? (
            <p className="observer-view__caption" data-testid="fp-inset-caption">
              {t('observer.insetCaption')}
            </p>
          ) : (
            <>
              <p className="observer-view__readout" data-testid="fp-readout" hidden={!lookDetailsVisible}>
                <Num>
                  {t('observer.readout', {
                    az: formatCoordinate(camera.pointing.azimuthDeg, precision, 1),
                    alt: formatCoordinate(camera.pointing.altitudeDeg, precision, 1),
                    h: fix(camera.fov.horizontalDeg, 1),
                    v: fix(camera.fov.verticalDeg, 1),
                  })}
                </Num>
              </p>
              <p className="observer-view__hint" hidden={!lookDetailsVisible}>{t('observer.hint')}</p>
              {showCapitals && capitalBearings.length > 0 && (
                <div className="fp-capitals-strip" data-testid="fp-capitals-strip" aria-label={fa ? 'پایتخت‌های نزدیک' : 'Nearby world capitals'}>
                  <span className="fp-capitals-strip__title">{fa ? 'جهت پایتخت‌ها' : 'Capitals bearing'}</span>
                  <div className="fp-capitals-strip__list">
                    {capitalBearings.map(({ cap, distKm, bearingDeg }) => (
                      <button
                        key={cap.id}
                        type="button"
                        className="fp-capital-pill"
                        title={fa ? `${cap.nameFa} · آزیموت ${bearingDeg.toFixed(0)}°` : `Look toward ${cap.nameEn} (${bearingDeg.toFixed(0)}°)`}
                        onClick={() => useSkyViewStore.getState().setPointing({ azimuthDeg: bearingDeg, altitudeDeg: 4 })}
                      >
                        <span>{fa ? cap.nameFa : cap.nameEn}</span>
                        <bdi dir="ltr" className="num">{`${bearingDeg.toFixed(0)}° · ${Math.round(distKm)} km`}</bdi>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
