import { useEffect, useMemo, useState } from 'react';
import {
  CircleDot,
  Clock,
  Compass,
  Grid3X3,
  Hexagon,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Mountain,
  MoveUpRight,
  Octagon,
  Orbit,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Square,
  Sun,
  Sunrise,
  Triangle,
  Waves,
  X,
} from 'lucide-react';
import { NumberField } from './NumberField';
import { eqjToEqdMatrix } from '../../adapters/astronomyEngine';
import {
  analemmaticSundialGeometry,
  classifyShadowConic,
  horizontalSundialLines,
  inclinedGnomonShadow,
  polarSundialOffsets,
  shadowConicEccentricity,
  verticalSouthSundialLines,
} from '../../core/gnomon/sundial';
import { buildGnomonCsv } from '../../core/problems/csvExport';
import { saveCsvFile } from '../exportCsv';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { applyMatrix, vectorToAngles } from '../../core/coordinates/frames';
import { civilDate, civilDay, daylightSegments, type DailyShadowTrace } from '../../core/gnomon/dailyTrace';
import { ANALYTIC_SUNLIGHT, fromMetres, groundPoint, shadowOf, toMetres, type LengthUnit, type SunlightDemo } from '../../core/gnomon/shadow';
import type { Vec3 } from '../../core/geometry/vector';
import { formatDateTimeFields, zonedFields } from '../../core/time/zonedTime';
import { useGnomonStore } from '../../state/gnomonStore';
import { GnomonTraceService } from '../../state/gnomonTrace';
import { useObserverStore } from '../../state/observerStore';
import { usePlaybackStore } from '../../state/playbackStore';
import { useLabStore } from '../../state/labStore';
import { formatCoordinate } from '../format';
import { useI18n } from '../i18n/useI18n';
import { SegmentedControl } from './SegmentedControl';
import { SelectField } from './SelectField';
import { Gnomon3dCanvas } from './Gnomon3dCanvas';
import type { GnomonStyleMode } from '../../core/astronomy/gnomon';
import type { GnomonBaseStyle, GnomonObjectStyle } from '../../render/GnomonScene';
import type { MessageKey } from '../i18n/messages';

type DialMode = 'conic' | 'horizontal' | 'vertical' | 'polar' | 'analemmatic' | 'inclined';

const DEMO_LABELS: Record<SunlightDemo, MessageKey> = {
  north: 'ref.north', east: 'ref.east', south: 'ref.south', west: 'ref.west',
  zenith: 'ref.zenith', horizon: 'gnomon.horizon', low: 'gnomon.low', night: 'gnomon.night',
};

const numberText = (n: number): string =>
  n === 0 ? '0' : Math.abs(n) < 0.001 || Math.abs(n) >= 1e6 ? n.toExponential(5) : Number(n.toPrecision(7)).toString();

const TICK_DEGS = Array.from({ length: 24 }, (_, i) => i * 15);

/**
 * SAMT v1.1 Stage 5B — Overhauled 3D + 2D Sundial / Gnomon Studio:
 * - Customizable Base styles (`walnut` | `marble` octagonal | `slate` | `astrolabe`)
 * - Customizable Gnomon Object styles (`rod` | `fin` | `obelisk` | `ring`)
 * - Icon-first minimalist toolbar + Full-Screen mode support
 * - Collapsible Settings/Customize drawer for orientation, radius/height, dial types, layers & CSV trace
 * - Sleek modernized 2D Sundial SVG graphic
 */
export function GnomonView() {
  const precision = useLabStore((s) => s.coordinatePrecision);
  const coordinate = (value: number) => (precision === null ? numberText(value) : formatCoordinate(value, precision));
  const { t, language } = useI18n();
  const fa = language === 'fa';
  const appTheme = useLabStore((s) => s.appTheme);
  const workspaceLayout = useLabStore((s) => s.workspaceLayout);
  const setWorkspaceLayout = useLabStore((s) => s.setWorkspaceLayout);
  const isFocus = workspaceLayout === 'focus';

  const {
    heightM,
    unit,
    radiusM,
    demo,
    showBase,
    showRod,
    showCompass,
    showShadow,
    showConic,
    showSolarRay,
    showHourLines,
    showMeridianNoon,
    show2dInset,
    setLayer,
  } = useGnomonStore();
  const site = useObserverStore((s) => s.site);
  const utcMs = useObserverStore((s) => s.utcMs);
  const showSundialLines = useOlympiadOverlayStore((s) => s.showSundialLines);
  const timeZone = useObserverStore((s) => s.timeZone);
  const bodies = useObserverStore((s) => s.bodies);
  const frames = useObserverStore((s) => s.frames);
  const storedDate = useGnomonStore((s) => s.date);
  const setDate = useGnomonStore((s) => s.setDate);
  const date = storedDate ?? civilDate(utcMs, timeZone);

  useEffect(() => {
    if (storedDate === null) setDate(civilDate(utcMs, timeZone));
  }, [storedDate, setDate, utcMs, timeZone]);

  const [traceState, setTraceState] = useState<{ key: string; trace: DailyShadowTrace | null; error: boolean } | null>(null);
  const traceKey = `${date}|${timeZone}|${site.latitudeDeg}|${site.longitudeDeg}|${site.heightM}|${heightM}`;
  const [fieldError, setFieldError] = useState(false);
  const [csvStatus, setCsvStatus] = useState<string | null>(null);
  const [dialMode, setDialMode] = useState<DialMode>('conic');
  const [styleMode, setStyleMode] = useState<GnomonStyleMode>('vertical');
  const [baseStyle, setBaseStyle] = useState<GnomonBaseStyle>('walnut');
  const [objectStyle, setObjectStyle] = useState<GnomonObjectStyle>('rod');
  const [instrumentOpen, setInstrumentOpen] = useState(false);
  const [customTiltDeg, setCustomTiltDeg] = useState(25);
  const [customTiltAzDeg, setCustomTiltAzDeg] = useState(0);
  const [tiltDeg, setTiltDeg] = useState(25);
  const [tiltAzDeg, setTiltAzDeg] = useState(180);

  const day = useMemo(() => {
    try {
      return civilDay(date, timeZone);
    } catch {
      return null;
    }
  }, [date, timeZone]);

  useEffect(() => {
    if (!day) return;
    const service = new GnomonTraceService(
      (trace) => setTraceState({ key: traceKey, trace, error: false }),
      undefined,
      () => setTraceState({ key: traceKey, trace: null, error: true }),
    );
    try {
      service.request(day, site, heightM);
    } catch {
      setTraceState({ key: traceKey, trace: null, error: true });
    }
    return () => service.cancel();
  }, [day, site, heightM, traceKey]);

  const trace = traceState?.key === traceKey ? traceState.trace : null;
  const sunEnu: Vec3 = demo ? ANALYTIC_SUNLIGHT[demo] : applyMatrix(frames.eqjToHorizontal, bodies.sun.topocentric.direction);
  const sunDecDeg = useMemo(() => {
    if (demo) {
      const altDeg = vectorToAngles('horizontal', ANALYTIC_SUNLIGHT[demo]).latDeg;
      return Math.max(-90, Math.min(90, site.latitudeDeg + (altDeg - 45) * 0));
    }
    const eqd = applyMatrix(eqjToEqdMatrix(utcMs), bodies.sun.topocentric.direction);
    return vectorToAngles('equatorial', eqd).latDeg;
  }, [demo, utcMs, bodies, site.latitudeDeg]);
  const conic = useMemo(() => classifyShadowConic(site.latitudeDeg, sunDecDeg), [site.latitudeDeg, sunDecDeg]);
  const eccentricity = useMemo(() => shadowConicEccentricity(site.latitudeDeg, sunDecDeg), [site.latitudeDeg, sunDecDeg]);
  const showAnyHorizontalLines = showSundialLines || dialMode === 'horizontal';
  const sundialLines = useMemo(() => (showAnyHorizontalLines ? horizontalSundialLines(site.latitudeDeg) : []), [showAnyHorizontalLines, site.latitudeDeg]);
  const verticalLines = useMemo(() => (dialMode === 'vertical' ? verticalSouthSundialLines(site.latitudeDeg) : []), [dialMode, site.latitudeDeg]);
  const polarLines = useMemo(() => (dialMode === 'polar' ? polarSundialOffsets(heightM, 5) : []), [dialMode, heightM]);
  const analemmatic = useMemo(() => (dialMode === 'analemmatic' ? analemmaticSundialGeometry(site.latitudeDeg, sunDecDeg, 1) : null), [dialMode, site.latitudeDeg, sunDecDeg]);
  const inclined = useMemo(() => (dialMode === 'inclined' ? inclinedGnomonShadow(heightM, tiltDeg, tiltAzDeg, sunEnu) : null), [dialMode, heightM, tiltDeg, tiltAzDeg, sunEnu]);
  const shadow = shadowOf(heightM, sunEnu);
  const angles = vectorToAngles('horizontal', sunEnu);
  const point = shadow.kind === 'finite' ? groundPoint(shadow.tipM, radiusM) : null;
  const toSvg = (tip: Vec3): { x: number; y: number; clipped: boolean } => {
    const p = groundPoint(tip, radiusM);
    return { x: 300 + (p.eastM / radiusM) * 155, y: 210 - (p.northM / radiusM) * 155, clipped: p.clipped };
  };
  const plotted = shadow.kind === 'finite' ? toSvg(shadow.tipM) : null;
  const paths: string[] = [];
  for (const segment of daylightSegments(trace?.samples ?? [])) {
    let path = '';
    for (const sample of segment) {
      if (sample.shadow.kind !== 'finite') continue;
      const p = toSvg(sample.shadow.tipM);
      if (p.clipped) {
        if (path) paths.push(path);
        path = '';
      } else path += `${path ? ' L' : 'M'}${p.x},${p.y}`;
    }
    if (path) paths.push(path);
  }
  const sunHorizontal = Math.hypot(sunEnu[0], sunEnu[1]);
  const sunX = 300 + (sunHorizontal > 1e-12 ? (sunEnu[0] / sunHorizontal) * 124 : 0);
  const sunY = 210 - (sunHorizontal > 1e-12 ? (sunEnu[1] / sunHorizontal) * 124 : 0);
  const currentInDay = !!day && utcMs >= day.startUtcMs && utcMs < day.endUtcMs;
  const clockText = (instant: number): string => formatDateTimeFields(zonedFields(instant, timeZone));
  const displayLength = (metres: number): string => `${numberText(fromMetres(metres, unit))} ${unit}`;
  const seek = (instant: number): void => {
    usePlaybackStore.getState().pause();
    useObserverStore.getState().setUtcMs(instant);
  };
  const finiteLength = shadow.kind === 'finite' ? shadow.lengthM : null;
  const sideShadowX = finiteLength === null ? 430 : 70 + Math.min(1, finiteLength / radiusM) * 340;

  const applyDatePreset = (preset: 'june' | 'equinox' | 'dec' | 'arctic'): void => {
    useGnomonStore.getState().setDemo(null);
    usePlaybackStore.getState().pause();
    const obs = useObserverStore.getState();
    if (preset === 'arctic') {
      obs.setSite({ latitudeDeg: 83.83, longitudeDeg: 0, heightM: 0 });
      obs.setUtcMs(Date.UTC(2026, 4, 3, 12, 0, 0));
      setDate('2026-05-03');
      return;
    }
    const map = {
      june: ['2026-06-21', Date.UTC(2026, 5, 21, 9, 0, 0)] as const,
      equinox: ['2026-03-20', Date.UTC(2026, 2, 20, 9, 0, 0)] as const,
      dec: ['2026-12-21', Date.UTC(2026, 11, 21, 9, 30, 0)] as const,
    };
    const [dStr, ms] = map[preset];
    obs.setUtcMs(ms);
    setDate(dStr);
  };

  return (
    <>
      <div className={`gnomon-ground gnomon-ground--studio${isFocus ? ' is-fullscreen-gnomon' : ''}`} data-testid="gnomon-ground">
        <div className="gnomon-ground__top">
        <div className="gnomon-toolbar-minimal">
          <div className="gnomon-ground__heading">
            <h3>{t('gnomon.title')}</h3>
            <span className={demo ? 'gnomon-demo-badge' : 'gnomon-live-pill'} data-testid="gnomon-source">
              {t(demo ? 'gnomon.injected' : 'gnomon.live')}
            </span>
          </div>
          <div className="gnomon-icon-bar" role="toolbar" aria-label={fa ? 'ابزار سریع شاخص' : 'Sundial quick bar'}>
            <button type="button" className="gnomon-icon-pill" data-testid="gnomon-preset-june" title={fa ? 'انقلاب تابستانی' : 'June Solstice'} onClick={() => applyDatePreset('june')}>
              <Sun size={13} aria-hidden="true" />
              <span>{fa ? 'تیر' : 'Jun'}</span>
            </button>
            <button type="button" className="gnomon-icon-pill" data-testid="gnomon-preset-equinox" title={fa ? 'اعتدال بهاری' : 'Equinox'} onClick={() => applyDatePreset('equinox')}>
              <Sunrise size={13} aria-hidden="true" />
              <span>{fa ? 'اعتدال' : 'Eqx'}</span>
            </button>
            <button type="button" className="gnomon-icon-pill" data-testid="gnomon-preset-dec" title={fa ? 'انقلاب زمستانی' : 'Dec Solstice'} onClick={() => applyDatePreset('dec')}>
              <Snowflake size={13} aria-hidden="true" />
              <span>{fa ? 'دی' : 'Dec'}</span>
            </button>
            <button type="button" className="gnomon-icon-pill" data-testid="gnomon-preset-arctic" title={fa ? 'خورشید نیمه‌شب' : 'Midnight Sun'} onClick={() => applyDatePreset('arctic')}>
              <Sparkles size={13} aria-hidden="true" />
              <span>{fa ? 'قطب' : 'Arctic'}</span>
            </button>
            <button
              type="button"
              className={`gnomon-icon-pill${showConic ? ' is-active' : ''}`}
              aria-pressed={showConic}
              data-testid="gnomon-layer-conic"
              title={fa ? 'منحنی مخروطی سایه' : 'Shadow-Tip Conic'}
              onClick={() => setLayer('showConic', !showConic)}
            >
              <Waves size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`gnomon-icon-pill${showSolarRay ? ' is-active' : ''}`}
              aria-pressed={showSolarRay}
              data-testid="gnomon-layer-ray"
              title={fa ? 'پرتو خورشید' : 'Solar Ray'}
              onClick={() => setLayer('showSolarRay', !showSolarRay)}
            >
              <Compass size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`gnomon-icon-pill${showHourLines ? ' is-active' : ''}`}
              aria-pressed={showHourLines}
              data-testid="gnomon-layer-hours"
              title={fa ? 'خطوط ساعت' : 'Hour Lines'}
              onClick={() => setLayer('showHourLines', !showHourLines)}
            >
              <Clock size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`gnomon-icon-pill${instrumentOpen ? ' is-active' : ''}`}
              aria-expanded={instrumentOpen}
              data-testid="gnomon-instrument-toggle"
              title={fa ? 'ابزار و اجزای شاخص' : 'Instrument & Parts'}
              onClick={() => setInstrumentOpen((v) => !v)}
            >
              <Layers size={13} aria-hidden="true" />
              <span>{fa ? 'ابزار و اجزا' : 'Instrument & Parts'}</span>
            </button>
            <button
              type="button"
              className="gnomon-icon-pill"
              aria-pressed={isFocus}
              data-testid="gnomon-fullscreen-toggle"
              title={isFocus ? (fa ? 'خروج از تمام‌صفحه' : 'Exit Full Screen') : (fa ? 'نمای تمام‌صفحه' : 'Full Screen')}
              aria-label={isFocus ? (fa ? 'خروج از تمام‌صفحه' : 'Exit Full Screen') : (fa ? 'نمای تمام‌صفحه' : 'Full Screen')}
              onClick={() => setWorkspaceLayout(isFocus ? 'standard' : 'focus')}
            >
              {isFocus ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* Merged compact icon-led Instrument & Parts popover (normal + Full-Screen modes) */}
        {instrumentOpen && (
          <div className="gnomon-style-drawer gnomon-instrument-popover" data-testid="gnomon-instrument-popover" role="region" aria-label={fa ? 'ابزار و اجزای شاخص' : 'Instrument & Parts'}>
            <div className="gnomon-parts-popover__head">
              <strong>{fa ? 'ابزار و اجزای شاخص' : 'Instrument & Parts'}</strong>
              <button type="button" className="icon-button" aria-label={fa ? 'بستن' : 'Close'} onClick={() => setInstrumentOpen(false)}>
                <X size={12} aria-hidden="true" />
              </button>
            </div>
            <div className="gnomon-instrument-styles">
              <div className="gnomon-instrument-group">
                <span className="gnomon-instrument-label">{fa ? 'پایه' : 'Base'}</span>
                <div className="gnomon-chip-row" data-testid="gnomon-base-style" role="group" aria-label={fa ? 'پایه و صفحه' : 'Base style'}>
                  {([
                    { id: 'walnut', en: 'Walnut', fa: 'گردو', Icon: CircleDot },
                    { id: 'marble', en: 'Marble', fa: 'مرمر', Icon: Octagon },
                    { id: 'slate', en: 'Slate', fa: 'سنگ', Icon: Square },
                    { id: 'astrolabe', en: 'Astrolabe', fa: 'اسطرلاب', Icon: Hexagon },
                  ] as const).map(({ id, en, fa: faL, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      className={`gnomon-chip${baseStyle === id ? ' is-active' : ''}`}
                      data-option-value={id}
                      aria-pressed={baseStyle === id}
                      onClick={() => setBaseStyle(id)}
                    >
                      <Icon size={12} aria-hidden="true" />
                      <span>{fa ? faL : en}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="gnomon-instrument-group">
                <span className="gnomon-instrument-label">{fa ? 'شاخص' : 'Style'}</span>
                <div className="gnomon-chip-row" data-testid="gnomon-object-style" role="group" aria-label={fa ? 'نوع شاخص' : 'Object style'}>
                  {([
                    { id: 'rod', en: 'Rod', fa: 'میله', Icon: Minus },
                    { id: 'fin', en: 'Fin', fa: 'تیغه', Icon: Triangle },
                    { id: 'obelisk', en: 'Obelisk', fa: 'هرم', Icon: Mountain },
                    { id: 'ring', en: 'Ring', fa: 'حلقه', Icon: Orbit },
                  ] as const).map(({ id, en, fa: faL, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      className={`gnomon-chip${objectStyle === id ? ' is-active' : ''}`}
                      data-option-value={id}
                      aria-pressed={objectStyle === id}
                      onClick={() => setObjectStyle(id)}
                    >
                      <Icon size={12} aria-hidden="true" />
                      <span>{fa ? faL : en}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="gnomon-parts-chips" role="group" aria-label={fa ? 'نمایش اجزا' : 'Toggle parts'}>
              {([
                { key: 'showBase', id: 'base', checked: showBase, en: 'Base', fa: 'پایه', Icon: Octagon },
                { key: 'showRod', id: 'rod', checked: showRod, en: 'Rod', fa: 'میله', Icon: MoveUpRight },
                { key: 'showCompass', id: 'compass', checked: showCompass, en: 'Compass', fa: 'قطب‌نما', Icon: Compass },
                { key: 'showShadow', id: 'shadow', checked: showShadow, en: 'Shadow', fa: 'سایه', Icon: Minus },
                { key: 'showSolarRay', id: 'ray', checked: showSolarRay, en: 'Solar Ray', fa: 'پرتو', Icon: Sun },
                { key: 'showConic', id: 'conic', checked: showConic, en: 'Conic', fa: 'مخروطی', Icon: Waves },
                { key: 'showHourLines', id: 'hours', checked: showHourLines, en: 'Hours', fa: 'ساعت‌ها', Icon: Clock },
                { key: 'showMeridianNoon', id: 'meridian', checked: showMeridianNoon, en: 'Meridian', fa: 'نصف‌النهار', Icon: Grid3X3 },
                { key: 'show2dInset', id: '2d', checked: show2dInset, en: '2D Dial', fa: 'دوبعدی', Icon: Layers },
              ] as const).map(({ key, id, checked, en, fa: faL, Icon }) => (
                <label key={id} className={`gnomon-part-chip${checked ? ' is-active' : ''}`} title={fa ? faL : en}>
                  <input
                    type="checkbox"
                    checked={checked}
                    data-testid={`gnomon-part-${id}`}
                    className="gnomon-part-chip__input"
                    onChange={(e) => setLayer(key, e.target.checked)}
                  />
                  <Icon size={12} aria-hidden="true" />
                  <span>{fa ? faL : en}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        </div>

        <div className={`gnomon-stage-split${show2dInset ? '' : ' is-single-3d'}`}>
          <Gnomon3dCanvas
            latitudeDeg={site.latitudeDeg}
            declinationDeg={sunDecDeg}
            sunAltitudeDeg={angles.latDeg}
            sunAzimuthDeg={angles.lonDeg ?? 180}
            heightM={Math.max(0.2, Math.min(3, heightM))}
            dialRadiusM={radiusM}
            styleMode={styleMode}
            baseStyle={baseStyle}
            objectStyle={objectStyle}
            customTiltDeg={customTiltDeg}
            customTiltAzDeg={customTiltAzDeg}
            showBase={showBase}
            showRod={showRod}
            showCompass={showCompass}
            showShadow={showShadow}
            showConic={showConic}
            showSolarRay={showSolarRay}
            showHourLines={showHourLines || styleMode === 'polar' || showAnyHorizontalLines}
            showMeridianNoon={showMeridianNoon}
            theme={appTheme}
          />
          {/* Modernized crisp 2D sundial diagram */}
          {show2dInset && (
          <svg
            viewBox="0 0 600 420"
            role="img"
            aria-label={t('gnomon.groundLabel')}
            data-testid="gnomon-svg"
            className="gnomon-2d-modern"
            direction="ltr"
          >
            <defs>
              <marker id="gnomon-sun-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                <path d="M0,0 L7,3.5 L0,7" fill="var(--amber)" />
              </marker>
            </defs>
            {/* Outer architectural bezel */}
            <circle cx="300" cy="210" r="166" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="1.5" />
            <circle cx="300" cy="210" r="155" fill="var(--viewport)" stroke="var(--border)" strokeWidth="1" />
            {[0.25, 0.5, 0.75].map((fraction) => (
              <circle
                key={fraction}
                cx="300"
                cy="210"
                r={155 * fraction}
                fill="none"
                stroke="var(--border)"
                strokeWidth="0.9"
                strokeDasharray="3 4"
              />
            ))}
            {/* Clean 15° dial bezel ticks */}
            {TICK_DEGS.map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const major = deg % 90 === 0;
              const mid = deg % 45 === 0;
              const inner = major ? 142 : mid ? 147 : 150;
              return (
                <line
                  key={deg}
                  x1={300 + Math.sin(rad) * inner}
                  y1={210 - Math.cos(rad) * inner}
                  x2={300 + Math.sin(rad) * 155}
                  y2={210 - Math.cos(rad) * 155}
                  stroke={major ? 'var(--text)' : 'var(--text-muted)'}
                  strokeWidth={major ? 1.8 : 0.9}
                  opacity={major ? 0.85 : 0.5}
                />
              );
            })}
            <path d="M142,210 H458 M300,52 V368" fill="none" stroke="var(--border-strong)" strokeWidth="0.9" strokeDasharray="4 4" />
            {showAnyHorizontalLines && (dialMode === 'conic' || dialMode === 'horizontal') && (
              <g className="gnomon-sundial" data-testid="gnomon-sundial-lines" aria-hidden="true">
                {sundialLines.map((line) => {
                  const bearingRad = ((site.latitudeDeg >= 0 ? line.lineAngleDeg : 180 + line.lineAngleDeg) * Math.PI) / 180;
                  const x2 = 300 + Math.sin(bearingRad) * 145;
                  const y2 = 210 - Math.cos(bearingRad) * 145;
                  const lx = 300 + Math.sin(bearingRad) * 160;
                  const ly = 210 - Math.cos(bearingRad) * 160 + 3;
                  return (
                    <g key={line.hourOffset}>
                      <line x1="300" y1="210" x2={x2} y2={y2} stroke="var(--violet)" strokeWidth={line.hourOffset === 0 ? 1.8 : 0.95} strokeDasharray={line.hourOffset === 0 ? undefined : '3 3'} opacity="0.78" />
                      <text x={lx} y={ly} fontSize="8.5" textAnchor="middle" fill="var(--violet)" fontWeight={line.hourOffset === 0 ? 700 : 500}>
                        {line.hourOffset === 0 ? '12' : line.hourOffset > 0 ? `+${line.hourOffset}` : `${line.hourOffset}`}
                      </text>
                    </g>
                  );
                })}
              </g>
            )}
            {dialMode === 'vertical' && (
              <g className="gnomon-sundial" data-testid="gnomon-vertical-lines" aria-hidden="true">
                {verticalLines.map((line) => {
                  const rad = (line.lineAngleDeg * Math.PI) / 180;
                  return (
                    <g key={line.hourOffset}>
                      <line x1="300" y1="120" x2={300 + Math.sin(rad) * 145} y2={120 + Math.cos(rad) * 145} stroke="var(--violet)" strokeWidth={line.hourOffset === 0 ? 2 : 1.1} />
                      <text x={300 + Math.sin(rad) * 160} y={120 + Math.cos(rad) * 160} fontSize="9.5" textAnchor="middle" fill="var(--violet)">{line.hourOffset === 0 ? '12h' : `${line.hourOffset > 0 ? '+' : ''}${line.hourOffset}`}</text>
                    </g>
                  );
                })}
                <text x="300" y="96" fontSize="10.5" textAnchor="middle" fill="var(--text-muted)">South Wall · tan θ = cos φ tan H</text>
              </g>
            )}
            {dialMode === 'polar' && (
              <g className="gnomon-sundial" data-testid="gnomon-polar-lines" aria-hidden="true">
                {polarLines.map((line) => {
                  const x = Math.max(145, Math.min(455, 300 + (line.offsetM / Math.max(heightM * 3.8, 0.01)) * 150));
                  return (
                    <g key={line.hourOffset}>
                      <line x1={x} y1="120" x2={x} y2="300" stroke="var(--violet)" strokeWidth={line.hourOffset === 0 ? 2 : 1.1} />
                      <text x={x} y="316" fontSize="9.5" textAnchor="middle" fill="var(--violet)">{line.hourOffset === 0 ? '12' : `${line.hourOffset > 0 ? '+' : ''}${line.hourOffset}`}</text>
                    </g>
                  );
                })}
                <text x="300" y="102" fontSize="10.5" textAnchor="middle" fill="var(--text-muted)">Polar Plane · Δx = d tan H</text>
              </g>
            )}
            {dialMode === 'analemmatic' && analemmatic && (
              <g className="gnomon-sundial" data-testid="gnomon-analemmatic-dial" aria-hidden="true">
                <ellipse cx="300" cy="210" rx={140} ry={Math.max(8, 140 * (analemmatic.semiMinorM / analemmatic.semiMajorM))} fill="none" stroke="var(--violet)" strokeWidth="1.6" />
                {analemmatic.hours.map((pt) => {
                  const cx = 300 + pt.xM * 140;
                  const cy = 210 - pt.yM * 140;
                  return (
                    <g key={pt.hourOffset}>
                      <circle cx={cx} cy={cy} r="2.8" fill="var(--violet)" />
                      <text x={cx} y={cy - 7} fontSize="8.5" textAnchor="middle" fill="var(--violet)">{pt.hourOffset === 0 ? '12' : `${pt.hourOffset > 0 ? '+' : ''}${pt.hourOffset}`}</text>
                    </g>
                  );
                })}
                <circle cx="300" cy={Math.max(70, Math.min(350, 210 - analemmatic.gnomonShiftZM * 140))} r="5" fill="var(--amber)" stroke="var(--text)" strokeWidth="1.2" />
                <text x="300" y="370" fontSize="10" textAnchor="middle" fill="var(--amber)">z = {analemmatic.gnomonShiftZM.toFixed(3)}·M (tan γ = tan 15h / sin φ)</text>
              </g>
            )}
            {dialMode === 'inclined' && inclined && inclined.kind === 'finite' && (
              <line x1="300" y1="210" x2={300 + Math.max(-155, Math.min(155, (inclined.eastM / radiusM) * 155))} y2={210 - Math.max(-155, Math.min(155, (inclined.northM / radiusM) * 155))} stroke="var(--pink)" strokeWidth="3.5" strokeDasharray="4 2" data-testid="gnomon-inclined-shadow" />
            )}
            <text x="300" y="28" textAnchor="middle" fontWeight="700" fontSize="12.5" fill="var(--text)">{fa ? 'شمال · N' : 'N'}</text>
            <text x="486" y="214" textAnchor="middle" fontWeight="700" fontSize="12" fill="var(--text-muted)">E</text>
            <text x="300" y="398" textAnchor="middle" fontWeight="700" fontSize="12" fill="var(--text-muted)">S</text>
            <text x="114" y="214" textAnchor="middle" fontWeight="700" fontSize="12" fill="var(--text-muted)">W</text>
            {!demo && paths.map((path, i) => <path key={i} d={path} fill="none" stroke="var(--green)" strokeWidth="2.2" strokeLinecap="round" data-testid="gnomon-trace-path" />)}
            {sunHorizontal > 1e-12 && <line x1="300" y1="210" x2={sunX} y2={sunY} stroke="var(--amber)" strokeWidth="1.8" strokeDasharray="5 3" markerEnd="url(#gnomon-sun-arrow)" />}
            <text x={sunX} y={sunY - 12} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--amber)">{t('gnomon.towardSun')}</text>
            {plotted && (
              <>
                <line x1="300" y1="210" x2={plotted.x} y2={plotted.y} stroke="var(--blue)" strokeWidth="4.5" strokeLinecap="round" data-testid="gnomon-shadow-line" />
                <circle cx={plotted.x} cy={plotted.y} r="5.5" fill={plotted.clipped ? 'var(--viewport)' : 'var(--blue)'} stroke="var(--blue)" strokeWidth="2" data-testid="gnomon-tip" data-east-m={shadow.kind === 'finite' ? shadow.tipM[0] : undefined} data-north-m={shadow.kind === 'finite' ? shadow.tipM[1] : undefined} data-clipped={plotted.clipped} />
              </>
            )}
            <circle cx="300" cy="210" r="7" fill="var(--surface)" stroke="var(--blue)" strokeWidth="2" />
            <circle cx="300" cy="210" r="2.2" fill="var(--blue)" />
          </svg>
          )}
        </div>
        <div className="gnomon-ground__caption" data-testid="gnomon-clip-note">
          {t('gnomon.radius')}: <bdi>{displayLength(radiusM)}</bdi> · {t('gnomon.traceLegend')}
          {point?.clipped && <strong> · {t('gnomon.clipped')}</strong>}
        </div>
      </div>

      {!isFocus && (
        <section className="gnomon-panel" aria-label={t('gnomon.controls')} data-testid="gnomon-panel">
          <div className="field-inline">
            <span>{fa ? 'نوع ابزار سه‌بعدی' : '3D style'}</span>
            <SegmentedControl
              testId="gnomon-style-mode"
              value={styleMode}
              ariaLabel={fa ? 'نوع ابزار سه‌بعدی' : '3D instrument style'}
              options={[
                { value: 'vertical', label: fa ? 'عمودی' : 'Vertical' },
                { value: 'polar', label: fa ? 'قطبی' : 'Polar' },
                { value: 'custom', label: fa ? 'شیب دلخواه' : 'Custom' },
              ]}
              onChange={(val) => setStyleMode(val as GnomonStyleMode)}
            />
          </div>

          <details className="gnomon-advanced-details" data-testid="gnomon-advanced-details">
            <summary className="section-head-inline">
              <span>
                <SlidersHorizontal size={13} aria-hidden="true" />{' '}
                {fa ? 'تنظیمات جهت، ارتفاع، شعاع و ساعت آفتابی' : 'Orientation, Height, Radius & Dial Settings'}
              </span>
            </summary>
            {styleMode === 'custom' && (
              <div className="gnomon-3d-subcontrols">
                <label>
                  <span>{fa ? `زاویه شیب (${customTiltDeg}°)` : `Custom tilt (${customTiltDeg}°)`}</span>
                  <input type="range" min="0" max="75" step="1" value={customTiltDeg} data-testid="gnomon-custom-tilt" onChange={(e) => setCustomTiltDeg(Number(e.target.value))} />
                </label>
                <label>
                  <span>{fa ? `سمت شیب (${customTiltAzDeg}°)` : `Tilt azimuth (${customTiltAzDeg}°)`}</span>
                  <input type="range" min="0" max="360" step="5" value={customTiltAzDeg} data-testid="gnomon-custom-tilt-az" onChange={(e) => setCustomTiltAzDeg(Number(e.target.value))} />
                </label>
              </div>
            )}
            <label>
              <span>{fa ? `ارتفاع شاخص H (${heightM.toFixed(2)} m)` : `Gnomon height H (${heightM.toFixed(2)} m)`}</span>
              <input type="range" min="0.2" max="3.0" step="0.05" value={Math.min(3, Math.max(0.2, heightM))} data-testid="gnomon-height-slider" onChange={(e) => { useGnomonStore.getState().setHeightM(Number(e.target.value)); setFieldError(false); }} />
            </label>
            <div className="field-inline">
              <span>{fa ? 'نوع ساعت' : 'Dial type'}</span>
              <SegmentedControl
                testId="gnomon-dial-mode"
                value={dialMode}
                ariaLabel={fa ? 'نوع ساعت آفتابی' : 'Dial type'}
                options={[
                  { value: 'conic', label: fa ? 'مخروطی' : 'Conic' },
                  { value: 'horizontal', label: fa ? 'افقی' : 'Horizontal' },
                  { value: 'vertical', label: fa ? 'دیواری' : 'Vertical' },
                  { value: 'polar', label: fa ? 'قطبی' : 'Polar' },
                  { value: 'analemmatic', label: fa ? 'آنالماتیک' : 'Analemmatic' },
                  { value: 'inclined', label: fa ? 'مایل' : 'Inclined' },
                ]}
                onChange={(val) => setDialMode(val as DialMode)}
              />
            </div>
            {dialMode === 'inclined' && (
              <div className="field-inline">
                <label>{fa ? 'شیب از قائم (°)' : 'Tilt (°)'} <input className="num num--short" type="number" min="0" max="80" value={tiltDeg} onChange={(e) => setTiltDeg(Number(e.target.value) || 0)} data-testid="gnomon-tilt-deg" /></label>
                <label>{fa ? 'سمت شیب (°)' : 'Tilt Az (°)'} <input className="num num--short" type="number" min="0" max="360" value={tiltAzDeg} onChange={(e) => setTiltAzDeg(Number(e.target.value) || 0)} data-testid="gnomon-tilt-az" /></label>
              </div>
            )}
            <div className="field-inline">
              <span>{t('gnomon.unit')}</span>
              <SegmentedControl dir="ltr" testId="gnomon-unit" value={unit} ariaLabel={t('gnomon.unit')} options={[{ value: 'm', label: 'm' }, { value: 'cm', label: 'cm' }, { value: 'ft', label: 'ft' }]} onChange={(val) => useGnomonStore.getState().setUnit(val as LengthUnit)} />
            </div>
            <label><span>{t('gnomon.height')}</span><span className="input-with-unit"><NumberField value={fromMetres(heightM, unit)} data-testid="gnomon-height" commit={(value) => { const ok = useGnomonStore.getState().setHeightM(toMetres(value, unit)); setFieldError(!ok); return ok; }} /> <bdi dir="ltr">{unit}</bdi></span></label>
            <label><span>{t('gnomon.radius')}</span><span className="input-with-unit"><NumberField value={fromMetres(radiusM, unit)} data-testid="gnomon-radius" commit={(value) => { const ok = useGnomonStore.getState().setRadiusM(toMetres(value, unit)); setFieldError(!ok); return ok; }} /> <bdi dir="ltr">{unit}</bdi></span></label>
            {fieldError && <p className="field-error">{t('gnomon.invalidLength')}</p>}
            <label className="check-row">
              <input type="checkbox" data-testid="toggle-sundial-lines" checked={showSundialLines} onChange={(e) => useOlympiadOverlayStore.getState().setShowSundialLines(e.target.checked)} />
              <span>{t('olympiad.sundialToggle')}</span>
            </label>
            <div className="field-inline">
              <span>{t('gnomon.demo')}</span>
              <SelectField testId="gnomon-demo" value={demo ?? 'live'} ariaLabel={t('gnomon.demo')} options={[{ value: 'live', label: t('gnomon.live') }, ...Object.entries(DEMO_LABELS).map(([key, label]) => ({ value: key, label: `${t(label)}${['north', 'east', 'south', 'west'].includes(key) ? ' · 45°' : key === 'low' ? ' · 0.1°' : ''}` }))]} onChange={(val) => useGnomonStore.getState().setDemo(val === 'live' ? null : (val as SunlightDemo))} />
            </div>
          </details>

          <dl className="gnomon-readouts">
            <dt>{t('gnomon.sunAltitude')}</dt><dd data-testid="gnomon-alt"><bdi>{coordinate(angles.latDeg)}°</bdi></dd>
            <dt>{t('gnomon.sunAzimuth')}</dt><dd><bdi>{angles.lonDeg === undefined ? t('gnomon.undefined') : `${coordinate(angles.lonDeg)}°`}</bdi></dd>
            <dt>{t('gnomon.length')}</dt><dd data-testid="gnomon-length"><bdi>{shadow.kind === 'finite' ? displayLength(shadow.lengthM) : shadow.kind === 'horizon' ? '∞' : shadow.kind === 'overflow' ? t('gnomon.unrepresentable') : '—'}</bdi></dd>
            <dt>{t('gnomon.bearing')}</dt><dd data-testid="gnomon-bearing"><bdi>{shadow.kind === 'finite' && shadow.bearingDeg !== null ? `${coordinate(shadow.bearingDeg)}°` : t('gnomon.undefined')}</bdi></dd>
            {!demo && <><dt>{t('olympiad.conicLabel')}</dt><dd data-testid="gnomon-conic">{t(`olympiad.conic.${conic}` as MessageKey)} <bdi dir="ltr" className="num">(e = {Number.isFinite(eccentricity) ? eccentricity.toFixed(3) : '∞'})</bdi></dd></>}
            {dialMode === 'inclined' && inclined && <><dt>{fa ? 'طول سایهٔ مایل' : 'Inclined length'}</dt><dd data-testid="gnomon-inclined-length"><bdi dir="ltr" className="num">{inclined.kind === 'finite' ? displayLength(inclined.lengthM) : inclined.kind}</bdi></dd></>}
          </dl>
          <p data-testid="gnomon-status">{t(shadow.kind === 'night' ? 'gnomon.nightNote' : shadow.kind === 'horizon' ? 'gnomon.horizonNote' : shadow.kind === 'overflow' ? 'gnomon.overflowNote' : shadow.bearingDeg === null ? 'gnomon.zenithNote' : 'gnomon.dayNote')}</p>
          <svg className="gnomon-elevation" viewBox="0 0 500 170" role="img" aria-label={t('gnomon.elevation')} direction="ltr">
            <path d="M35,140 H465 M70,140 V50" fill="none" stroke="var(--blue)" strokeWidth="4" />
            {finiteLength !== null && <><line x1="70" y1="50" x2={sideShadowX} y2="140" stroke="var(--amber)" strokeDasharray="5 3" /><line x1="70" y1="140" x2={sideShadowX} y2="140" stroke="var(--blue)" strokeWidth="6" /></>}
            <text x="83" y="75">{displayLength(heightM)}</text><text x="250" y="165" textAnchor="middle">{t('gnomon.elevation')}</text>
          </svg>
          <h4>{t('gnomon.dailyTrace')}</h4>
          <label>{t('gnomon.civilDay')} <input type="date" dir="ltr" value={date} data-testid="gnomon-date" onChange={(e) => setDate(e.target.value)} /></label>
          <button className="button button--small" type="button" onClick={() => setDate(civilDate(utcMs, timeZone))}>{t('gnomon.currentDay')}</button>
          <p><bdi>{timeZone}</bdi> · <span data-testid="gnomon-day-hours">{day ? numberText((day.endUtcMs - day.startUtcMs) / 3_600_000) : '—'}</span> <bdi>h</bdi></p>
          {!day || (traceState?.key === traceKey && traceState.error) ? <p role="alert">{t('gnomon.traceError')}</p> : !trace ? <p role="status">{t('gnomon.sampling')}</p> : <>
            <p data-testid="gnomon-sample-count">{t('gnomon.samples', { count: trace.samples.length })}</p>
            <p>{t('gnomon.solarNoon')}: <bdi data-testid="gnomon-noon">{trace.solarNoonUtcMs.length ? trace.solarNoonUtcMs.map(clockText).join(' / ') : t('gnomon.noTransit')}</bdi></p>
            <div className="csv-export__row">
              {trace.solarNoonUtcMs.map((instant) => <button key={instant} className="button button--small" onClick={() => seek(instant)} data-testid="gnomon-go-noon">{t('gnomon.goNoon')}</button>)}
              <button
                type="button"
                className="button button--small"
                data-testid="gnomon-export-csv"
                onClick={async () => {
                  const res = await saveCsvFile(language, `gnomon-${date}.csv`, buildGnomonCsv(trace));
                  setCsvStatus(res.status === 'saved' ? t('csv.saved', { name: res.fileName, bytes: res.bytes }) : res.status === 'canceled' ? t('csv.canceled') : res.status === 'busy' ? t('csv.busy') : t('csv.failed', { code: res.code }));
                }}
              >
                {t('csv.exportGnomon')}
              </button>
            </div>
            {csvStatus && <p className="note" role="status" data-testid="gnomon-csv-status">{csvStatus}</p>}
          </>}
          {day && <label>{t('gnomon.timeCursor')} <input type="range" min={day.startUtcMs} max={day.endUtcMs - 1000} step="1000" value={Math.max(day.startUtcMs, Math.min(day.endUtcMs - 1000, utcMs))} data-testid="gnomon-cursor" onChange={(e) => seek(Number(e.target.value))} /></label>}
          <p data-testid="gnomon-civil-time"><bdi>{clockText(utcMs)}</bdi> {!currentInDay && <span>{t('gnomon.outsideDay')}</span>}</p>
          <p className="muted">{t('gnomon.timeNote')}</p>
          <p className="muted">{t('gnomon.observerNote')}</p>
          <details><summary>{t('gnomon.model')}</summary><p>{t('gnomon.modelNote')}</p><p>{t('gnomon.diskNote')}</p><p>{t('gnomon.sampleNote')}</p></details>
        </section>
      )}
    </>
  );
}
