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

type DialMode = 'conic' | 'horizontal' | 'vertical' | 'polar' | 'analemmatic' | 'inclined';
import { buildGnomonCsv } from '../../core/problems/csvExport';
import { saveCsvFile } from '../exportCsv';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { useEffect, useMemo, useState } from 'react';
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
import { InfoPopover } from './InfoPopover';
import { SegmentedControl } from './SegmentedControl';
import { SelectField } from './SelectField';
import type { MessageKey } from '../i18n/messages';

const DEMO_LABELS: Record<SunlightDemo, MessageKey> = {
  north: 'ref.north', east: 'ref.east', south: 'ref.south', west: 'ref.west',
  zenith: 'ref.zenith', horizon: 'gnomon.horizon', low: 'gnomon.low', night: 'gnomon.night',
};
const numberText = (n: number): string => n === 0 ? '0' : Math.abs(n) < 0.001 || Math.abs(n) >= 1e6 ? n.toExponential(5) : Number(n.toPrecision(7)).toString();

/** Top-down ENU ground, an elevation sketch, scientific readouts and a civil-day time cursor.
 * The SVG is a display only: every tip/readout comes from the same pure shadow model. */
export function GnomonView() {
  const precision = useLabStore((s) => s.coordinatePrecision);
  const coordinate = (value: number) => precision === null ? numberText(value) : formatCoordinate(value, precision);
  const { t, language } = useI18n();
  const { heightM, unit, radiusM, demo } = useGnomonStore();
  const site = useObserverStore((s) => s.site);
  const utcMs = useObserverStore((s) => s.utcMs);
  const showSundialLines = useOlympiadOverlayStore((s) => s.showSundialLines);
  const timeZone = useObserverStore((s) => s.timeZone);
  const bodies = useObserverStore((s) => s.bodies);
  const frames = useObserverStore((s) => s.frames);
  const storedDate = useGnomonStore(s => s.date);
  const setDate = useGnomonStore(s => s.setDate);
  const date = storedDate ?? civilDate(utcMs, timeZone);
  useEffect(() => {
    if (storedDate === null) setDate(civilDate(utcMs, timeZone));
  }, [storedDate, setDate, utcMs, timeZone]);
  const [traceState, setTraceState] = useState<{ key: string; trace: DailyShadowTrace | null; error: boolean } | null>(null);
  const traceKey = `${date}|${timeZone}|${site.latitudeDeg}|${site.longitudeDeg}|${site.heightM}|${heightM}`;
  const [fieldError, setFieldError] = useState(false);
  const [csvStatus, setCsvStatus] = useState<string | null>(null);
  const [dialMode, setDialMode] = useState<DialMode>('conic');
  const [tiltDeg, setTiltDeg] = useState(25);
  const [tiltAzDeg, setTiltAzDeg] = useState(180);
  const day = useMemo(() => { try { return civilDay(date, timeZone); } catch { return null; } }, [date, timeZone]);

  useEffect(() => {
    if (!day) return;
    const service = new GnomonTraceService((trace) => setTraceState({ key: traceKey, trace, error: false }), undefined, () => setTraceState({ key: traceKey, trace: null, error: true }));
    try { service.request(day, site, heightM); } catch { setTraceState({ key: traceKey, trace: null, error: true }); }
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
    return { x: 300 + p.eastM / radiusM * 155, y: 210 - p.northM / radiusM * 155, clipped: p.clipped };
  };
  const plotted = shadow.kind === 'finite' ? toSvg(shadow.tipM) : null;
  // Omit off-scale trace samples and split there too: a clamp arc would invent a physical daily path.
  const paths: string[] = [];
  for (const segment of daylightSegments(trace?.samples ?? [])) {
    let path = '';
    for (const sample of segment) {
      if (sample.shadow.kind !== 'finite') continue;
      const p = toSvg(sample.shadow.tipM);
      if (p.clipped) { if (path) paths.push(path); path = ''; }
      else path += `${path ? ' L' : 'M'}${p.x},${p.y}`;
    }
    if (path) paths.push(path);
  }
  const sunHorizontal = Math.hypot(sunEnu[0], sunEnu[1]);
  const sunX = 300 + (sunHorizontal > 1e-12 ? sunEnu[0] / sunHorizontal * 120 : 0);
  const sunY = 210 - (sunHorizontal > 1e-12 ? sunEnu[1] / sunHorizontal * 120 : 0);
  const currentInDay = !!day && utcMs >= day.startUtcMs && utcMs < day.endUtcMs;
  const clockText = (instant: number): string => formatDateTimeFields(zonedFields(instant, timeZone));
  const displayLength = (metres: number): string => `${numberText(fromMetres(metres, unit))} ${unit}`;
  const seek = (instant: number): void => { usePlaybackStore.getState().pause(); useObserverStore.getState().setUtcMs(instant); };
  const finiteLength = shadow.kind === 'finite' ? shadow.lengthM : null;
  const sideShadowX = finiteLength === null ? 430 : 70 + Math.min(1, finiteLength / radiusM) * 340;

  return (
    <>
      <div className="gnomon-ground" data-testid="gnomon-ground">
        <div className="gnomon-ground__heading">
          <h3>{t('gnomon.title')}</h3>
          <span className={demo ? 'gnomon-demo-badge' : ''} data-testid="gnomon-source">{t(demo ? 'gnomon.injected' : 'gnomon.live')}</span>
        </div>
        <svg viewBox="0 0 600 420" role="img" aria-label={t('gnomon.groundLabel')} data-testid="gnomon-svg" direction="ltr">
          <defs>
            <marker id="gnomon-sun-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8" fill="var(--amber)" /></marker>
          </defs>
          <circle cx="300" cy="210" r="155" fill="var(--viewport)" stroke="var(--surface-strong)" />
          {[0.25, 0.5, 0.75].map((fraction) => <circle key={fraction} cx="300" cy="210" r={155 * fraction} fill="none" stroke="var(--viewport)" />)}
          <path d="M130,210 H470 M300,40 V380" fill="none" stroke="var(--text-muted)" strokeDasharray="4 4" />
          {showAnyHorizontalLines && (dialMode === 'conic' || dialMode === 'horizontal') && (
            <g className="gnomon-sundial" data-testid="gnomon-sundial-lines" aria-hidden="true">
              {sundialLines.map((line) => {
                // Polar-aligned horizontal sundial noon line points North (0°) in N hemisphere, South (180°) in S hemisphere.
                const bearingRad = ((site.latitudeDeg >= 0 ? line.lineAngleDeg : 180 + line.lineAngleDeg) * Math.PI) / 180;
                const x2 = 300 + Math.sin(bearingRad) * 150;
                const y2 = 210 - Math.cos(bearingRad) * 150;
                const lx = 300 + Math.sin(bearingRad) * 162;
                const ly = 210 - Math.cos(bearingRad) * 162 + 4;
                return (
                  <g key={line.hourOffset}>
                    <line x1="300" y1="210" x2={x2} y2={y2} stroke="var(--violet)" strokeWidth={line.hourOffset === 0 ? 1.8 : 1.1} strokeDasharray="3 3" opacity="0.85" />
                    <text x={lx} y={ly} fontSize="9" textAnchor="middle" fill="var(--violet)">{line.hourOffset === 0 ? '12h' : line.hourOffset > 0 ? `+${line.hourOffset}` : `${line.hourOffset}`}</text>
                  </g>
                );
              })}
            </g>
          )}
          {dialMode === 'vertical' && (
            <g className="gnomon-sundial" data-testid="gnomon-vertical-lines" aria-hidden="true">
              {verticalLines.map((line) => {
                const rad = (line.lineAngleDeg * Math.PI) / 180;
                const x2 = 300 + Math.sin(rad) * 145;
                const y2 = 120 + Math.cos(rad) * 145;
                return (
                  <g key={line.hourOffset}>
                    <line x1="300" y1="120" x2={x2} y2={y2} stroke="var(--violet)" strokeWidth={line.hourOffset === 0 ? 2 : 1.2} />
                    <text x={300 + Math.sin(rad) * 160} y={120 + Math.cos(rad) * 160} fontSize="10" textAnchor="middle" fill="var(--violet)">{line.hourOffset === 0 ? '12h' : `${line.hourOffset > 0 ? '+' : ''}${line.hourOffset}`}</text>
                  </g>
                );
              })}
              <text x="300" y="96" fontSize="11" textAnchor="middle" fill="var(--text-muted)">South Wall · tan θ = cos φ tan H</text>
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
              <text x="300" y="102" fontSize="11" textAnchor="middle" fill="var(--text-muted)">Polar Plane · Δx = d tan H</text>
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
                    <circle cx={cx} cy={cy} r="3" fill="var(--violet)" />
                    <text x={cx} y={cy - 7} fontSize="9" textAnchor="middle" fill="var(--violet)">{pt.hourOffset === 0 ? '12' : `${pt.hourOffset > 0 ? '+' : ''}${pt.hourOffset}`}</text>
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
          <text x="300" y="30" textAnchor="middle">N · {t('ref.north')}</text>
          <text x="495" y="214" textAnchor="middle">E</text><text x="300" y="400" textAnchor="middle">S</text><text x="105" y="214" textAnchor="middle">W</text>
          {!demo && paths.map((path, i) => <path key={i} d={path} fill="none" stroke="var(--green)" strokeWidth="2" data-testid="gnomon-trace-path" />)}
          {sunHorizontal > 1e-12 && <line x1="300" y1="210" x2={sunX} y2={sunY} stroke="var(--amber)" strokeWidth="2" strokeDasharray="5 3" markerEnd="url(#gnomon-sun-arrow)" />}
          <text x={sunX} y={sunY - 12} textAnchor="middle" fill="var(--amber)">{t('gnomon.towardSun')}</text>
          {plotted && <>
            <line x1="300" y1="210" x2={plotted.x} y2={plotted.y} stroke="var(--blue)" strokeWidth="5" data-testid="gnomon-shadow-line" />
            <circle cx={plotted.x} cy={plotted.y} r="6" fill={plotted.clipped ? 'var(--viewport)' : 'var(--blue)'} stroke="var(--blue)" strokeWidth="2" data-testid="gnomon-tip" data-east-m={shadow.kind === 'finite' ? shadow.tipM[0] : undefined} data-north-m={shadow.kind === 'finite' ? shadow.tipM[1] : undefined} data-clipped={plotted.clipped} />
          </>}
          <circle cx="300" cy="210" r="7" fill="var(--viewport)" stroke="var(--blue)" strokeWidth="2" />
          <circle cx="300" cy="210" r="2" fill="var(--blue)" />
          <text x="310" y="232">{t('gnomon.rodUp')}</text>
        </svg>
        <div className="gnomon-ground__caption" data-testid="gnomon-clip-note">
          {t('gnomon.radius')}: <bdi>{displayLength(radiusM)}</bdi> · {t('gnomon.traceLegend')}
          {point?.clipped && <strong> · {t('gnomon.clipped')}</strong>}
        </div>
      </div>
      <section className="gnomon-panel" aria-label={t('gnomon.controls')} data-testid="gnomon-panel">
        <h3 className="section-head-inline">
          <span>{t('gnomon.controls')}</span>
          <InfoPopover
            label={t('gnomon.controls')}
            text={
              language === 'fa'
                ? 'طول و جهت سایهٔ یک شاخص عمودی را در طول روز دنبال کنید. با تغییر فصل می‌توانید خط راست، هذلولی و بیضی مسیر سایه را ببینید.'
                : 'Track a vertical rod’s shadow across the day and watch the tip curve shift between straight lines, hyperbolas, and ellipses.'
            }
          />
        </h3>
        <div className="field-inline">
          <span>{language === 'fa' ? 'نوع ساعت آفتابی' : 'Dial type'}</span>
          <SegmentedControl
            testId="gnomon-dial-mode"
            value={dialMode}
            ariaLabel={language === 'fa' ? 'نوع ساعت آفتابی' : 'Dial type'}
            options={[
              { value: 'conic', label: language === 'fa' ? 'مخروطی' : 'Conic' },
              { value: 'horizontal', label: language === 'fa' ? 'افقی' : 'Horizontal' },
              { value: 'vertical', label: language === 'fa' ? 'دیواری' : 'Vertical' },
              { value: 'polar', label: language === 'fa' ? 'قطبی' : 'Polar' },
              { value: 'analemmatic', label: language === 'fa' ? 'آنالماتیک' : 'Analemmatic' },
              { value: 'inclined', label: language === 'fa' ? 'مایل' : 'Inclined' },
            ]}
            onChange={(val) => setDialMode(val as DialMode)}
          />
        </div>
        {dialMode === 'inclined' && (
          <div className="field-inline">
            <label>{language === 'fa' ? 'شیب از قائم (°)' : 'Tilt (°)'} <input className="num num--short" type="number" min="0" max="80" value={tiltDeg} onChange={(e) => setTiltDeg(Number(e.target.value) || 0)} data-testid="gnomon-tilt-deg" /></label>
            <label>{language === 'fa' ? 'سمت شیب (°)' : 'Tilt Az (°)'} <input className="num num--short" type="number" min="0" max="360" value={tiltAzDeg} onChange={(e) => setTiltAzDeg(Number(e.target.value) || 0)} data-testid="gnomon-tilt-az" /></label>
          </div>
        )}
        <div className="field-inline"><span>{t('gnomon.unit')}</span> <SegmentedControl dir="ltr" testId="gnomon-unit" value={unit} ariaLabel={t('gnomon.unit')} options={[{ value: 'm', label: 'm' }, { value: 'cm', label: 'cm' }, { value: 'ft', label: 'ft' }]} onChange={(val) => useGnomonStore.getState().setUnit(val as LengthUnit)} /></div>
        <label><span>{t('gnomon.height')}</span><span className="input-with-unit"><NumberField value={fromMetres(heightM, unit)} data-testid="gnomon-height" commit={value=>{const ok=useGnomonStore.getState().setHeightM(toMetres(value,unit));setFieldError(!ok);return ok;}} /> <bdi dir="ltr">{unit}</bdi></span></label>
        <label><span>{t('gnomon.radius')}</span><span className="input-with-unit"><NumberField value={fromMetres(radiusM, unit)} data-testid="gnomon-radius" commit={value=>{const ok=useGnomonStore.getState().setRadiusM(toMetres(value,unit));setFieldError(!ok);return ok;}} /> <bdi dir="ltr">{unit}</bdi></span></label>
        {fieldError && <p className="field-error">{t('gnomon.invalidLength')}</p>}
        <dl className="gnomon-readouts">
          <dt>{t('gnomon.sunAltitude')}</dt><dd data-testid="gnomon-alt"><bdi>{coordinate(angles.latDeg)}°</bdi></dd>
          <dt>{t('gnomon.sunAzimuth')}</dt><dd><bdi>{angles.lonDeg === undefined ? t('gnomon.undefined') : `${coordinate(angles.lonDeg)}°`}</bdi></dd>
          <dt>{t('gnomon.length')}</dt><dd data-testid="gnomon-length"><bdi>{shadow.kind === 'finite' ? displayLength(shadow.lengthM) : shadow.kind === 'horizon' ? '∞' : shadow.kind === 'overflow' ? t('gnomon.unrepresentable') : '—'}</bdi></dd>
          <dt>{t('gnomon.bearing')}</dt><dd data-testid="gnomon-bearing"><bdi>{shadow.kind === 'finite' && shadow.bearingDeg !== null ? `${coordinate(shadow.bearingDeg)}°` : t('gnomon.undefined')}</bdi></dd>
          {!demo && <><dt>{t('olympiad.conicLabel')}</dt><dd data-testid="gnomon-conic">{t(`olympiad.conic.${conic}` as MessageKey)} <bdi dir="ltr" className="num">(e = {Number.isFinite(eccentricity) ? eccentricity.toFixed(3) : '∞'})</bdi></dd></>}
          {dialMode === 'inclined' && inclined && <><dt>{language === 'fa' ? 'طول سایهٔ مایل' : 'Inclined length'}</dt><dd data-testid="gnomon-inclined-length"><bdi dir="ltr" className="num">{inclined.kind === 'finite' ? displayLength(inclined.lengthM) : inclined.kind}</bdi></dd></>}
        </dl>
        <label className="check-row">
          <input
            type="checkbox"
            data-testid="toggle-sundial-lines"
            checked={showSundialLines}
            onChange={(e) => useOlympiadOverlayStore.getState().setShowSundialLines(e.target.checked)}
          />
          <span>{t('olympiad.sundialToggle')}</span>
        </label>
        {showSundialLines && <p className="muted">{t('olympiad.sundialNote')}</p>}
        <p data-testid="gnomon-status">{t(shadow.kind === 'night' ? 'gnomon.nightNote' : shadow.kind === 'horizon' ? 'gnomon.horizonNote' : shadow.kind === 'overflow' ? 'gnomon.overflowNote' : shadow.bearingDeg === null ? 'gnomon.zenithNote' : 'gnomon.dayNote')}</p>
        <svg className="gnomon-elevation" viewBox="0 0 500 170" role="img" aria-label={t('gnomon.elevation')} direction="ltr">
          <path d="M35,140 H465 M70,140 V50" fill="none" stroke="var(--blue)" strokeWidth="4" />
          {finiteLength !== null && <><line x1="70" y1="50" x2={sideShadowX} y2="140" stroke="var(--amber)" strokeDasharray="5 3" /><line x1="70" y1="140" x2={sideShadowX} y2="140" stroke="var(--blue)" strokeWidth="6" /></>}
          <text x="83" y="75">{displayLength(heightM)}</text><text x="250" y="165" textAnchor="middle">{t('gnomon.elevation')}</text>
        </svg>
        <div className="field-inline"><span>{t('gnomon.demo')}</span> <SelectField testId="gnomon-demo" value={demo ?? 'live'} ariaLabel={t('gnomon.demo')} options={[{ value: 'live', label: t('gnomon.live') }, ...Object.entries(DEMO_LABELS).map(([key, label]) => ({ value: key, label: `${t(label)}${['north', 'east', 'south', 'west'].includes(key) ? ' · 45°' : key === 'low' ? ' · 0.1°' : ''}` }))]} onChange={(val) => useGnomonStore.getState().setDemo(val === 'live' ? null : val as SunlightDemo)} /></div>
        {demo && <p className="gnomon-demo-badge">{t('gnomon.demoNote')}</p>}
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
    </>
  );
}
