import { useEffect, useState, useId } from 'react';
import { useEclipseStore, siteKey } from '../../state/eclipseStore';
import { eclipseSnapshot } from '../../state/eclipseSnapshot';
import { useObserverStore } from '../../state/observerStore';
import { usePresetStore } from '../../state/presetStore';
import { useLabStore } from '../../state/labStore';
import { useSkyViewStore } from '../../state/skyViewStore';
import { applyMatrix, vectorToAngles } from '../../core/coordinates/frames';
import { fieldsAsUtcMs, parseDateTimeText } from '../../core/time/zonedTime';
import type { EclipseType } from '../../core/eclipses/model';
import { buildEclipseContactsCsv } from '../../core/problems/csvExport';
import { saveCsvFile } from '../exportCsv';
import { formatCoordinate } from '../format';
import { useI18n } from '../i18n/useI18n';
import { InfoPopover } from './InfoPopover';
import { SegmentedControl } from './SegmentedControl';

const utc = (ms: number): string => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
const parseUtc = (s: string): number => { const fields = parseDateTimeText(s); return fields ? fieldsAsUtcMs(fields) : NaN; };
type Snapshot = ReturnType<typeof eclipseSnapshot>;

function SkyDisks({ snapshot, zoom }: { snapshot: Snapshot; zoom: number }) {
  const { t } = useI18n();
  const clip = useId();
  const corona = useId();
  const solar = snapshot.type === 'solar', d = solar ? snapshot.solarDisk : snapshot.lunarDisk;
  const k = 180 / (1.2 * Math.PI / 180) * zoom, cx = 180 + d.xRad * k, cy = 120 - d.yRad * k;
  return (
    <svg viewBox="0 0 360 244" role="img" aria-label={t('eclipses.disks')} data-testid="eclipse-disks" data-utc={snapshot.utcMs} data-site={siteKey(snapshot.site)} data-origin="topocentric" data-scale={k} className="exp-svg-modern" direction="ltr">
      <defs>
        <clipPath id={clip}><circle cx="180" cy="120" r={d.targetRadiusRad * k} /></clipPath>
        <radialGradient id={corona} cx="50%" cy="50%" r="50%">
          <stop offset="65%" stopColor="var(--amber)" stopOpacity="0.45" />
          <stop offset="100%" stopColor="var(--amber)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="360" height="244" rx="8" fill="var(--viewport)" stroke="var(--border)" />
      {/* Subtle polar reticle */}
      <circle cx="180" cy="120" r="88" fill="none" stroke="var(--border)" strokeWidth="0.8" strokeDasharray="3 4" opacity="0.55" />
      <path d="M180 10v16M180 202v10M10 120h16M334 120h16" stroke="var(--text-muted)" strokeWidth="1.2" opacity="0.7" />
      <text x="188" y="21" fontSize="10" fontWeight="650" fill="var(--text-muted)">N</text>
      <text x="12" y="112" fontSize="10" fontWeight="650" fill="var(--text-muted)">E →</text>
      {solar && <circle cx="180" cy="120" r={Math.max(10, d.targetRadiusRad * k * 1.48)} fill={`url(#${corona})`} />}
      <circle
        data-testid="eclipse-target-disk"
        cx="180"
        cy="120"
        r={d.targetRadiusRad * k}
        fill={solar ? 'var(--amber)' : 'var(--surface-strong)'}
        stroke={solar ? 'var(--amber)' : 'var(--text-muted)'}
        strokeWidth="1.4"
      />
      {solar ? (
        <circle data-testid="eclipse-occluder-disk" cx={cx} cy={cy} r={d.otherRadiusRad * k} fill="var(--viewport)" stroke="var(--text)" strokeWidth="1.4" />
      ) : (
        snapshot.lunarShadow.axialKm > 0 && (
          <>
            <circle cx={cx} cy={cy} r={snapshot.lunarPenumbraRad * k} fill="none" stroke="var(--border-strong)" strokeWidth="1.1" strokeDasharray="5 3" />
            <g clipPath={`url(#${clip})`}>
              <circle cx={cx} cy={cy} r={snapshot.lunarPenumbraRad * k} fill="var(--border-strong)" opacity="0.28" />
              <circle data-testid="eclipse-umbra-disk" cx={cx} cy={cy} r={d.otherRadiusRad * k} fill="var(--amber)" opacity="0.62" />
            </g>
            <circle cx={cx} cy={cy} r={d.otherRadiusRad * k} fill="none" stroke="var(--amber)" strokeWidth="1.2" strokeDasharray="3 3" />
          </>
        )
      )}
      <rect x="8" y="216" width="344" height="20" rx="5" fill="var(--surface)" stroke="var(--border)" strokeWidth="0.8" />
      <text x="180" y="229.5" textAnchor="middle" fontSize="10" fill="var(--text-muted)">
        {solar
          ? `Sun ${(snapshot.sun.angularRadiusRad * 180 / Math.PI).toFixed(5)}°  /  Moon ${(snapshot.moon.angularRadiusRad * 180 / Math.PI).toFixed(5)}°`
          : `Moon ${(snapshot.moon.angularRadiusRad * 180 / Math.PI).toFixed(5)}°  /  Umbra ${(d.otherRadiusRad * 180 / Math.PI).toFixed(5)}°`}
      </text>
    </svg>
  );
}

function ShadowGeometry({ snapshot }: { snapshot: Snapshot }) {
  const { t } = useI18n();
  const sunGlow = useId();
  const solar = snapshot.type === 'solar', s = solar ? snapshot.solarShadow : snapshot.lunarShadow;
  const targetRadius = solar ? 6371 : snapshot.moonRadiusKm;
  const occluder = solar ? t('body.moon') : `${t('eclipses.earth')} + 88 km`, target = solar ? t('eclipses.earth') : t('body.moon');
  const bodyR = solar ? 7 : 22, targetR = solar ? 22 : 7;
  const y = 112 + Math.min(68, s.offsetKm / targetRadius * targetR);
  const p = Math.min(92, Math.max(0, s.penumbraRadiusKm / targetRadius * targetR));
  const u = Math.max(-92, Math.min(92, s.umbraRadiusKm / targetRadius * targetR));
  const targetX = s.axialKm > 0 ? 330 : 95;
  return (
    <svg viewBox="0 0 384 244" role="img" aria-label={t('eclipses.geometry')} data-testid="eclipse-geometry" data-utc={snapshot.utcMs} className="exp-svg-modern" direction="ltr">
      <defs>
        <radialGradient id={sunGlow} cx="50%" cy="50%" r="50%">
          <stop offset="35%" stopColor="var(--amber)" stopOpacity="0.6" />
          <stop offset="100%" stopColor="var(--amber)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="384" height="244" rx="8" fill="var(--viewport)" stroke="var(--border)" />
      <circle cx="38" cy="112" r="42" fill={`url(#${sunGlow})`} />
      <circle cx="38" cy="112" r="24" fill="var(--amber)" opacity="0.28" stroke="var(--amber)" strokeWidth="1.6" />
      <text x="38" y="158" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--amber)">{t('body.sun')}</text>
      {s.axialKm > 0 && (
        <>
          <path d={`M156 ${112 - bodyR} L330 ${112 - p} L330 ${112 + p} L156 ${112 + bodyR} Z`} fill="var(--surface-strong)" opacity="0.55" stroke="var(--border-strong)" strokeWidth="1" />
          <path d={`M156 ${112 - bodyR} L330 ${112 - u} L330 ${112 + u} L156 ${112 + bodyR} Z`} fill="var(--text-muted)" opacity="0.34" />
          <path d="M64 112 H372" stroke="var(--amber)" strokeWidth="1" strokeDasharray="4 4" opacity="0.65" />
          <rect x="200" y="12" width="94" height="18" rx="4" fill="var(--surface)" stroke="var(--border)" strokeWidth="0.8" />
          <text x="247" y="24.5" textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--text-muted)">{t('eclipses.penumbra')}</text>
          <rect x="200" y="103" width="94" height="18" rx="4" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="0.8" />
          <text x="247" y="115.5" textAnchor="middle" fontSize="10" fontWeight="650" fill="var(--text)">{t(u >= 0 ? 'eclipses.umbra' : 'eclipses.antumbra')}</text>
        </>
      )}
      <circle cx="156" cy="112" r={bodyR} fill="var(--surface-strong)" stroke="var(--blue)" strokeWidth="1.5" />
      <text x="156" y="158" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="var(--text)">{occluder}</text>
      <circle cx={targetX} cy={y} r={targetR} fill="var(--surface-strong)" stroke="var(--green)" strokeWidth="1.6" />
      <text x={targetX} y="202" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--green)">{target}</text>
      {s.axialKm <= 0 && <text x="260" y="60" textAnchor="middle" fontSize="11" fill="var(--text-muted)">{t('eclipses.sunward')}</text>}
      <rect x="8" y="216" width="368" height="20" rx="5" fill="var(--surface)" stroke="var(--border)" strokeWidth="0.8" />
      <text x="192" y="229.5" textAnchor="middle" fontSize="9.5" fill="var(--text-muted)">{t('eclipses.nonScale')}</text>
    </svg>
  );
}

export function EclipseView() {
  const precision = useLabStore(s => s.coordinatePrecision);
  const { t, language } = useI18n(), observer = useObserverStore(), e = useEclipseStore(), preset = usePresetStore();
  const [type, setType] = useState<EclipseType>('solar');
  const [start, setStart] = useState('2024-01-01 00:00:00'), [end, setEnd] = useState('2025-01-01 00:00:00');
  const [csvStatus, setCsvStatus] = useState<string | null>(null);
  useEffect(() => {
    const p = preset.active;
    if (p?.time.kind !== 'utc' || !['eclipse-solar', 'eclipse-lunar'].includes(p.experiment) || useEclipseStore.getState().seedRevision === preset.revision) return;
    const type = p.experiment === 'eclipse-solar' ? 'solar' : 'lunar', lo = p.time.utcMs - 86400000, hi = p.time.utcMs + 86400000;
    setType(type); setStart(utc(lo)); setEnd(utc(hi)); useEclipseStore.getState().seed({ type, startUtcMs: lo, endUtcMs: hi }, preset.revision);
  }, [preset.active, preset.revision]);
  const selected = e.selected, local = e.local && siteKey(e.local.site) === siteKey(observer.site) ? e.local : null;
  const snapshot = eclipseSnapshot(selected?.type ?? type, observer.utcMs, observer.site, observer.bodies);
  const sunAngles = vectorToAngles('horizontal', applyMatrix(observer.frames.eqjToHorizontal, snapshot.sun.direction));
  const moonAngles = vectorToAngles('horizontal', applyMatrix(observer.frames.eqjToHorizontal, snapshot.moon.direction));
  const openSky = () => { const a = snapshot.type === 'solar' ? sunAngles : moonAngles; useSkyViewStore.getState().setPointing({ azimuthDeg: a.lonDeg ?? 0, altitudeDeg: a.latDeg }); useLabStore.getState().setStageView('observer'); };
  const busy = e.status === 'running' || e.localStatus === 'running';
  return <div className="experiments-workspace eclipse-workspace" data-testid="eclipse-workspace">
    <h2 className="section-head-inline">
      <span>{t('eclipses.title')}</span>
      <InfoPopover
        label={t('eclipses.title')}
        text={
          language === 'fa'
            ? 'زمان‌بندی و نوع خورشیدگرفتگی و ماه‌گرفتگی را برای کل زمین و محل ناظر محاسبه کنید و تماس‌های C1 تا C4 را گام‌به‌گام ببینید.'
            : 'Search solar and lunar eclipses globally or at your site, then step through each contact from C1 to C4.'
        }
      />
    </h2>
    <div className="experiment-job" role="status"><progress max="1" value={e.progress} aria-label={t('events.search')} /><bdi>{Math.round(e.progress * 100)}%</bdi><button className="button button--small" data-testid="eclipse-cancel" disabled={!busy} onClick={() => e.cancel()}>{t('events.cancel')}</button><span data-testid="eclipse-job-status">{t(busy ? 'eclipses.calculating' : e.status === 'cancelled' || e.localStatus === 'cancelled' ? 'events.cancelled' : 'eclipses.ready')}</span></div>
    <div className="experiment-fields"><div className="field-inline"><span>{t('events.event')}</span><SegmentedControl testId="eclipse-type" value={type} ariaLabel={t('events.event')} options={[{ value: 'solar', label: t('eclipses.solar') }, { value: 'lunar', label: t('eclipses.lunar') }]} onChange={val => setType(val as EclipseType)} /></div><label>{t('events.start')}<input value={start} onChange={ev => setStart(ev.target.value)} dir="ltr" data-testid="eclipse-start" /></label><label>{t('events.end')}<input value={end} onChange={ev => setEnd(ev.target.value)} dir="ltr" data-testid="eclipse-end" /></label></div>
    <button className="button button--small" data-testid="eclipse-search" onClick={() => e.search({ type, startUtcMs: parseUtc(start), endUtcMs: parseUtc(end) })}>{t('events.search')}</button>
    {e.result && <div data-testid="eclipse-results">{e.result.kind === 'found' ? <ol>{e.result.events.map(event => <li key={event.peakUtcMs}><button className="button button--small" onClick={() => e.select(event)} data-testid="eclipse-select"><bdi>{utc(event.peakUtcMs)} UTC</bdi> · {t(`eclipses.${event.kind}`)}</button></li>)}</ol> : <p>{t(e.result.kind === 'out-of-range' ? 'events.outOfRange' : e.result.kind === 'cancelled' ? 'events.cancelled' : 'events.noEvent')}</p>}</div>}
    {(e.error || e.localError) && <p role="alert">{t('events.failed')} <bdi>{e.error ?? e.localError}</bdi></p>}
    {selected && <section data-testid="eclipse-global"><h3>{t('eclipses.global')}</h3><p>{t(`eclipses.${selected.type}`)} · {t(`eclipses.${selected.kind}`)} · <bdi>{utc(selected.peakUtcMs)} UTC · ΔT {selected.deltaTSeconds.toFixed(3)} s</bdi></p><p className="note">{t('eclipses.globalNote')}</p></section>}
    <section data-testid="eclipse-local"><h3>{t('eclipses.local')}</h3><p><bdi>{observer.site.latitudeDeg}°, {observer.site.longitudeDeg}°, {observer.site.heightM} m</bdi></p>
      {local ? <><p data-testid="eclipse-local-classification">{local.kind ? t(`eclipses.${local.kind}`) : t('eclipses.noLocal')} · {t(`eclipses.visibility.${local.visibility}`)}</p>
        {local.obscuration !== null && <p>{t(local.event.type === 'solar' ? 'eclipses.obscurationSolar' : 'eclipses.obscurationLunar')}: <bdi>{(local.obscuration * 100).toFixed(3)}%</bdi></p>}
        <p className="note">{t('eclipses.areaNote')}</p>
        <div className="eclipse-table-wrap"><table className="inclusion-table" data-testid="eclipse-contacts"><thead><tr><th>{t('eclipses.contact')}</th><th>UTC</th><th>{t('eclipses.altitudes')}</th><th>{t('eclipses.visibility')}</th><th /></tr></thead><tbody>{local.contacts.map(c => <tr key={c.id} data-contact={c.id}><td><bdi>{c.id}</bdi></td><td><bdi>{utc(c.utcMs)}</bdi></td><td><bdi>☉ {formatCoordinate(c.sunAltitudeDeg, precision, 3)}° / ☾ {formatCoordinate(c.moonAltitudeDeg, precision, 3)}°</bdi></td><td>{t(c.aboveHorizon ? 'eclipses.above' : 'eclipses.below')} <bdi>{formatCoordinate(c.visibilityAltitudeDeg, precision, 3)}°</bdi></td><td><button className="button button--small" onClick={() => e.seek(c.utcMs)} data-testid={`eclipse-go-${c.id}`}>{t('events.go')}</button></td></tr>)}</tbody></table></div>
        <div className="csv-export__row">
          <button
            type="button"
            className="button button--small"
            data-testid="eclipse-export-csv"
            disabled={local.contacts.length === 0}
            onClick={async () => {
              const res = await saveCsvFile(language, `eclipse-${local.event.type}-${new Date(local.event.peakUtcMs).toISOString().slice(0, 10)}.csv`, buildEclipseContactsCsv(local, selected));
              setCsvStatus(res.status === 'saved' ? t('csv.saved', { name: res.fileName, bytes: res.bytes }) : res.status === 'canceled' ? t('csv.canceled') : res.status === 'busy' ? t('csv.busy') : t('csv.failed', { code: res.code }));
            }}
          >
            {t('csv.exportEclipse')}
          </button>
        </div>
        {csvStatus && <p className="note" role="status" data-testid="eclipse-csv-status">{csvStatus}</p>}
        <p className="note">{t(local.event.type === 'solar' ? 'eclipses.solarContactNote' : 'eclipses.lunarContactNote')}</p>
      </> : <p>{t(e.localStatus === 'running' ? 'eclipses.calculating' : 'eclipses.choose')}</p>}
    </section>
    <section><h3>{t('eclipses.snapshot')}</h3><p data-testid="eclipse-snapshot"><bdi>{utc(snapshot.utcMs)} UTC · {siteKey(snapshot.site)} · topocentric · ☉ h {formatCoordinate(sunAngles.latDeg, precision)}° · ☾ h {formatCoordinate(moonAngles.latDeg, precision)}°</bdi></p><p className="note">{t('eclipses.products')}</p>
      <label className="field-inline">{t('eclipses.zoom')}<input type="range" min=".25" max="8" step=".25" value={e.zoom} onChange={ev => e.setZoom(Number(ev.target.value))} data-testid="eclipse-zoom" /></label>
      <div className="eclipse-diagrams"><SkyDisks snapshot={snapshot} zoom={e.zoom} /><ShadowGeometry snapshot={snapshot} /></div>
      <p className="note">{t(snapshot.type === 'solar' ? 'eclipses.diskNote' : 'eclipses.lunarDiskNote')}</p>
      <p data-testid="eclipse-shadow-numbers"><bdi>{snapshot.type === 'solar' ? 'Moon shadow' : 'Earth shadow'} · axial {(snapshot.type === 'solar' ? snapshot.solarShadow : snapshot.lunarShadow).axialKm.toFixed(1)} km · umbra {(snapshot.type === 'solar' ? snapshot.solarShadow : snapshot.lunarShadow).umbraRadiusKm.toFixed(1)} km · penumbra {(snapshot.type === 'solar' ? snapshot.solarShadow : snapshot.lunarShadow).penumbraRadiusKm.toFixed(1)} km</bdi></p>
      <button className="button button--small" onClick={() => useLabStore.getState().setStageView('map')} data-testid="eclipse-open-map">{t('map.viewMap')}</button> <button className="button button--small" onClick={openSky} data-testid="eclipse-open-sky">{t('map.viewObserver')}</button>
    </section>
    {preset.active?.experiment.startsWith('eclipse-') && <section><h3>{preset.active.title[language]}</h3><dl className="lesson-list">{(['objective', 'change', 'observe', 'assumptions', 'expectation'] as const).map(key => <div key={key}><dt>{t(key === 'expectation' ? 'experiments.expected' : `experiments.${key}`)}</dt><dd>{preset.active![key][language]}</dd></div>)}</dl>{preset.active.references.map(r => <p key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a><br /><bdi className="reference-url">{r.url}</bdi></p>)}</section>}
    <p className="note">{t('eclipses.limits')}</p>
  </div>;
}
