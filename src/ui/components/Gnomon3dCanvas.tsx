import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { GnomonScene, type GnomonSceneConfig } from '../../render/GnomonScene';
import { evaluateGnomon, type GnomonEvaluation } from '../../core/astronomy/gnomon';
import { useI18n } from '../i18n/useI18n';

export interface Gnomon3dCanvasProps extends GnomonSceneConfig {
  readonly compact?: boolean;
  readonly onEval?: (result: GnomonEvaluation) => void;
  readonly testId?: string;
}

const CONIC_LABEL_FA: Record<string, string> = {
  'straight-line': 'خط راست',
  hyperbola: 'هذلولی',
  parabola: 'سهمی',
  ellipse: 'بیضی',
};

const CONIC_LABEL_EN: Record<string, string> = {
  'straight-line': 'Straight line',
  hyperbola: 'Hyperbola',
  parabola: 'Parabola',
  ellipse: 'Ellipse',
};

/**
 * Reusable React wrapper around `GnomonScene` (3D Wooden Astronomical Instrument).
 * Used prominently in `GnomonView` and embedded directly inside `ExperimentsView` Olympiad labs.
 */
export function Gnomon3dCanvas(props: Gnomon3dCanvasProps) {
  const { language } = useI18n();
  const fa = language === 'fa';
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GnomonScene | null>(null);
  const [webglError, setWebglError] = useState(false);

  const evalSnap = evaluateGnomon({
    latitudeDeg: props.latitudeDeg,
    declinationDeg: props.declinationDeg,
    sunAltitudeDeg: props.sunAltitudeDeg,
    sunAzimuthDeg: props.sunAzimuthDeg,
    heightM: props.heightM,
    styleMode: props.styleMode,
    customTiltDeg: props.customTiltDeg,
    customTiltAzDeg: props.customTiltAzDeg,
    dialRadiusM: props.dialRadiusM,
  });

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    let scene: GnomonScene | null = null;
    try {
      scene = new GnomonScene(el);
      sceneRef.current = scene;
      setWebglError(false);
    } catch {
      setWebglError(true);
    }
    return () => {
      scene?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!sceneRef.current) return;
    const res = sceneRef.current.update({
      latitudeDeg: props.latitudeDeg,
      declinationDeg: props.declinationDeg,
      sunAltitudeDeg: props.sunAltitudeDeg,
      sunAzimuthDeg: props.sunAzimuthDeg,
      heightM: props.heightM,
      dialRadiusM: props.dialRadiusM,
      styleMode: props.styleMode,
      baseStyle: props.baseStyle ?? 'walnut',
      objectStyle: props.objectStyle ?? 'rod',
      customTiltDeg: props.customTiltDeg,
      customTiltAzDeg: props.customTiltAzDeg,
      showBase: props.showBase ?? true,
      showRod: props.showRod ?? true,
      showCompass: props.showCompass ?? true,
      showShadow: props.showShadow ?? true,
      showConic: props.showConic,
      showSolarRay: props.showSolarRay,
      showHourLines: props.showHourLines,
      showMeridianNoon: props.showMeridianNoon,
      theme: props.theme,
    });
    props.onEval?.(res);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    props.latitudeDeg,
    props.declinationDeg,
    props.sunAltitudeDeg,
    props.sunAzimuthDeg,
    props.heightM,
    props.dialRadiusM,
    props.styleMode,
    props.baseStyle,
    props.objectStyle,
    props.customTiltDeg,
    props.customTiltAzDeg,
    props.showBase,
    props.showRod,
    props.showCompass,
    props.showShadow,
    props.showConic,
    props.showSolarRay,
    props.showHourLines,
    props.showMeridianNoon,
    props.theme,
  ]);

  const lenText =
    evalSnap.status === 'night'
      ? '—'
      : evalSnap.infinite || evalSnap.shadowLengthM === null
        ? '∞'
        : `${evalSnap.shadowLengthM.toFixed(2)} m`;
  const azText = evalSnap.shadowBearingDeg === null ? '—' : `${evalSnap.shadowBearingDeg.toFixed(2)}°`;
  const conicLabel = fa ? CONIC_LABEL_FA[evalSnap.conic.kind] : CONIC_LABEL_EN[evalSnap.conic.kind];
  const eText = Number.isFinite(evalSnap.conic.eccentricity) ? evalSnap.conic.eccentricity.toFixed(2) : '∞';
  const noonLText = evalSnap.extrema.minShadowLengthM === null ? '—' : `${evalSnap.extrema.minShadowLengthM.toFixed(2)} m`;

  return (
    <div className={`gnomon-3d-wrap${props.compact ? ' gnomon-3d-wrap--compact' : ''}`} data-testid={props.testId ?? 'gnomon-3d-wrap'}>
      {webglError ? (
        <div className="gnomon-3d-fallback" role="status">
          {fa ? 'نمایشگر سه‌بعدی در این مرورگر در دسترس نیست.' : '3D WebGL view is unavailable in this browser.'}
        </div>
      ) : (
        <div ref={hostRef} className="gnomon-3d-host" />
      )}
      <button
        type="button"
        className="button button--small gnomon-3d-reset"
        data-testid={props.compact ? 'gnomon-3d-reset-lab' : 'gnomon-3d-reset'}
        title={fa ? 'بازنشانی دوربین سه‌بعدی' : 'Reset 3D camera'}
        aria-label={fa ? 'بازنشانی دوربین سه‌بعدی' : 'Reset 3D camera'}
        onClick={() => sceneRef.current?.resetCamera()}
      >
        <RotateCcw size={12} aria-hidden="true" />
      </button>
      <div className="gnomon-3d-hud num" dir="ltr" data-testid="gnomon-3d-readouts">
        <span>{`h ${props.sunAltitudeDeg.toFixed(2)}°`}</span>
        <span>{`L ${lenText}`}</span>
        <span>{`Az_s ${azText}`}</span>
        <span>{`${conicLabel} (e=${eText})`}</span>
        <span>{`L_min ${noonLText}`}</span>
      </div>
    </div>
  );
}
