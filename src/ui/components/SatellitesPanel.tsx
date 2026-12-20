import { parseUserNumber } from '../../core/coordinates/eqjInput';
import { allFrameAngles, type FrameId } from '../../core/coordinates/frames';
import { normalizeKnownNonZero } from '../../core/geometry/vector';
import { useMemo, useState } from 'react';
import { orbitPeriodS, satelliteDisplayDirection, satelliteObservation, type SatelliteOrbit } from '../../adapters/satellites';
import { ALTITUDE_RADIUS_KM, classicalAnomalies, derivedOrbit, fromCenterDistances, fromAltitudes, OrbitInputError, parseUtc, type OrbitError } from '../../core/satellites/orbit';
import { findPasses, type PassSearch } from '../../core/satellites/passes';
import { parseOmm, parseTle, sourceAge } from '../../core/satellites/source';
import { useLabStore } from '../../state/labStore';
import { useObserverStore } from '../../state/observerStore';
import { useSatelliteStore, type DefinedSatellite } from '../../state/satelliteStore';
import { formatCoordinate, formatFrameLatitude, formatFrameLongitude } from '../format';
import type { MessageKey } from '../i18n/messages';
import { useI18n } from '../i18n/useI18n';
import { orbitProjection, satelliteTrackError } from '../satelliteRenderModel';
import { Num } from './StatusBadge';
import { SegmentedControl } from './SegmentedControl';

function errorCode(error: unknown): OrbitError { return error instanceof OrbitInputError ? error.code : 'propagation'; }
const fieldKeys = ['aKm', 'e', 'iDeg', 'raanDeg', 'omegaDeg', 'anomalyDeg'] as const;
type NumericKey = typeof fieldKeys[number];
const fieldLabels: Record<NumericKey, MessageKey> = { aKm: 'sat.a', e: 'sat.e', iDeg: 'sat.i', raanDeg: 'sat.raan', omegaDeg: 'sat.omega', anomalyDeg: 'sat.mean' };
const fieldHelp: Record<NumericKey, MessageKey> = { aKm: 'sat.def.a', e: 'sat.def.e', iDeg: 'sat.def.i', raanDeg: 'sat.def.raan', omegaDeg: 'sat.def.omega', anomalyDeg: 'sat.def.mean' };

function SatelliteForm({ entry, close }: { entry: DefinedSatellite | null; close: () => void }) {
  const { t } = useI18n();
  const o = entry?.orbit;
  const classic = o?.kind === 'classical' ? o : null;
  const [name, setName] = useState(entry?.name ?? '');
  const [mode, setMode] = useState<SatelliteOrbit['kind']>(o?.kind ?? 'classical');
  const [shape, setShape] = useState<'axis' | 'altitudes' | 'distances'>('axis');
  const [source, setSource] = useState(o && o.kind !== 'classical' ? o.source : '');
  const [epoch, setEpoch] = useState(new Date(o?.epochUtcMs ?? useObserverStore.getState().utcMs).toISOString());
  const [anomalyKind, setAnomalyKind] = useState<'mean' | 'true' | 'eccentric'>(classic?.anomalyKind ?? 'true');
  const [fields, setFields] = useState<Record<NumericKey, string>>({ aKm: String(classic?.aKm ?? 7300), e: String(classic?.e ?? 0.05), iDeg: String(classic?.iDeg ?? 55), raanDeg: String(classic?.raanDeg ?? 30), omegaDeg: String(classic?.omegaDeg ?? 40), anomalyDeg: String(classic?.anomalyDeg ?? 0) });
  const [hp, setHp] = useState('500'), [ha, setHa] = useState('1500');
  const [error, setError] = useState<OrbitError | null>(null);
  const numeric = (v: string): number => { const value=parseUserNumber(v); if (value===null) throw new OrbitInputError('finite'); return value; };
  const anomalyLabel = anomalyKind === 'mean' ? 'sat.mean' : anomalyKind === 'eccentric' ? 'sat.eccentric' : 'sat.true';
  const anomalyHelp = anomalyKind === 'mean' ? 'sat.def.mean' : anomalyKind === 'eccentric' ? 'sat.def.eccentric' : 'sat.def.true';
  const submit = (): void => {
    try {
      let orbit: SatelliteOrbit;
      if (mode === 'classical') {
        const size = shape === 'axis' ? { aKm: numeric(fields.aKm), e: numeric(fields.e) } : (shape==='distances'?fromCenterDistances:fromAltitudes)(numeric(hp), numeric(ha));
        orbit = { kind: 'classical', ...size, iDeg: numeric(fields.iDeg), raanDeg: numeric(fields.raanDeg), omegaDeg: numeric(fields.omegaDeg), anomalyDeg: numeric(fields.anomalyDeg), anomalyKind, epochUtcMs: parseUtc(epoch) };
      } else orbit = mode === 'tle' ? parseTle(source) : parseOmm(source);
      useSatelliteStore.getState().save(name, orbit, entry?.id);
      close();
    } catch (e) { setError(errorCode(e)); }
  };
  return <form className="satellite-form" data-testid="satellite-form" onSubmit={e => { e.preventDefault(); submit(); }}>
    <label>{t('sat.name')}<input data-testid="sat-name" value={name} maxLength={80} onChange={e => setName(e.target.value)} /></label>
    <div className="field-inline"><span>{t('sat.mode')}</span><SegmentedControl testId="sat-mode" value={mode} ariaLabel={t('sat.mode')} options={(['classical', 'tle', 'omm'] as const).map(k => ({ value: k, label: t(`sat.${k}`) }))} onChange={val => { setMode(val as SatelliteOrbit['kind']); setError(null); }} /></div>
    {mode === 'classical' ? <>
      <p className="note">{t('sat.classicalNote')}</p>
      <div className="field-inline"><span>{t('sat.shape')}</span><SegmentedControl testId="sat-shape" value={shape} ariaLabel={t('sat.shape')} options={[{ value: 'axis', label: t('sat.axisMode') }, { value: 'altitudes', label: t('sat.altMode') }, { value: 'distances', label: t('sat.centerMode') }]} onChange={val => { const next=val as typeof shape; setShape(next); if(next!=='axis') { const d=classic?derivedOrbit(classic):null; setHp(String(next==='distances'?(d?.perigeeRadiusKm??6878.137):(d?.perigeeKm??500))); setHa(String(next==='distances'?(d?.apogeeRadiusKm??7878.137):(d?.apogeeKm??1500))); } setError(null); }} /></div>
      {shape !== 'axis' && <>{([['hp', hp, setHp], ['ha', ha, setHa]] as const).map(([key, v, setter]) => <label key={key}>{t(shape==='distances'?(key==='hp'?'sat.rp':'sat.ra'):`sat.${key}`)}<input data-testid={`sat-${key}`} aria-invalid={parseUserNumber(v)===null || error==='altitudes' || error==='earth' || error==='circular'} aria-describedby={error?'sat-form-error':undefined} type="text" inputMode="decimal" dir="ltr" value={v} onChange={e => setter(e.target.value)} /></label>)}</>}
      {fieldKeys.filter(k => k !== 'anomalyDeg' && (shape === 'axis' || (k !== 'aKm' && k !== 'e'))).map(k => <label key={k} title={t(fieldHelp[k])}>{t(fieldLabels[k])}<input data-testid={`sat-${k}`} aria-invalid={parseUserNumber(fields[k])===null || (error==='circular' && k==='e') || (error==='equatorial' && k==='iDeg') || (error==='axis' && k==='aKm') || (error==='eccentricity' && k==='e') || (error==='earth' && (k==='aKm' || k==='e')) || (error==='angles' && (k==='iDeg' || k==='raanDeg' || k==='omegaDeg') && (numeric(fields[k])<0 || (k==='iDeg'?numeric(fields[k])>180:numeric(fields[k])>=360)))} aria-describedby={error?'sat-form-error':undefined} type="text" inputMode="decimal" dir="ltr" value={fields[k]} onChange={e => setFields(v => ({ ...v, [k]: e.target.value }))} /><details><summary>{t('sat.help')}</summary><small>{t(fieldHelp[k])}</small></details></label>)}
      <label>{t('sat.epoch')}<input data-testid="sat-epoch" aria-invalid={error==='epoch'} aria-describedby={error==='epoch'?'sat-form-error':undefined} dir="ltr" value={epoch} placeholder="2026-10-09T12:00:00Z" onChange={e => setEpoch(e.target.value)} /></label>
      <div className="field-inline"><span>{t('sat.anomalyKind')}</span><SegmentedControl testId="sat-anomaly-kind" value={anomalyKind} ariaLabel={t('sat.anomalyKind')} options={[{ value: 'mean', label: t('sat.mean') }, { value: 'true', label: t('sat.true') }, { value: 'eccentric', label: t('sat.eccentric') }]} onChange={val => setAnomalyKind(val as typeof anomalyKind)} /></div>
      <label>{t(anomalyLabel)}<input data-testid="sat-anomalyDeg" aria-invalid={parseUserNumber(fields.anomalyDeg)===null || (error==='angles' && (numeric(fields.anomalyDeg)<0 || numeric(fields.anomalyDeg)>=360))} aria-describedby={error?'sat-form-error':undefined} type="text" inputMode="decimal" dir="ltr" value={fields.anomalyDeg} onChange={e => setFields(v => ({ ...v, anomalyDeg: e.target.value }))} /><small>{t(anomalyHelp)}</small></label>
      <p className="note">{t('sat.nodes')}</p><p className="note">{t('sat.radiusNote')}</p>
    </> : <>
      <p className="note">{t('sat.noNetwork')}</p>
      <label>{t('sat.source')}<textarea data-testid="sat-source" dir="ltr" spellCheck={false} rows={5} value={source} onChange={e => setSource(e.target.value)} /></label>
      <label>{t('sat.import')}<input data-testid="sat-import" type="file" accept=".txt,.tle,.json,.omm" onChange={async e => {
        const file = e.target.files?.[0]; if (!file) return;
        if (file.size > 32768) { setError('limit'); return; }
        try { setSource(await file.text()); setError(null); } catch { setError(mode === 'tle' ? 'tleFormat' : 'omm'); }
      }} /></label><p className="note">{t('sat.sgpNote')}</p>
    </>}
    {error && <p role="alert" data-testid="sat-error" id="sat-form-error">{t(`sat.error.${error}`)}</p>}
    <div className="satellite-actions"><button type="submit" data-testid="sat-save">{t('sat.save')}</button><button type="button" onClick={close}>{t('sat.cancel')}</button></div>
  </form>;
}

function OrbitPreview({ orbit, utcMs }: { orbit: SatelliteOrbit; utcMs: number }) {
  const { t } = useI18n();
  const result = useMemo(() => { try { return { value: orbitProjection(orbit, utcMs) }; } catch (e) { return { error: errorCode(e) }; } }, [orbit, utcMs]);
  if (!result.value) return <p role="alert">{t(`sat.error.${result.error!}`)}</p>;
  const { points, radiusKm, spanS } = result.value, scale = 100 / radiusKm;
  return <figure className="satellite-orbit" data-testid="sat-orbit">
    <svg viewBox="-115 -115 230 230" role="img" aria-label={t('sat.orbit')}><circle r={ALTITUDE_RADIUS_KM * scale} fill="var(--viewport)" stroke="var(--blue)" /><path d={points.map((p, i) => `${i ? 'L' : 'M'}${p[0] * scale},${-p[1] * scale}`).join(' ')} stroke="var(--pink)" fill="none" strokeWidth="1.5" /><circle cx={points[0]![0] * scale} cy={-points[0]![1] * scale} r="3" fill="var(--pink)" /><path d="M-110 0H110M0-110V110" stroke="var(--text-muted)" opacity="0.3" /><text x="102" y="-5">X</text><text x="4" y="-102">Y</text></svg>
    <figcaption className="note">{t('sat.orbitNote', { minutes: (spanS / 60).toFixed(1), frame: orbit.kind === 'classical' ? 'EQJ / J2000' : 'TEME (of date)' })} <bdi dir="ltr">{new Date(utcMs).toISOString()}</bdi></figcaption>
  </figure>;
}

function SatelliteReadout({ entry }: { entry: DefinedSatellite }) {
  const { t } = useI18n();
  const [frame,setFrame]=useState<FrameId>('horizontal');
  const observer = useObserverStore();
  const precision = useLabStore(s => s.coordinatePrecision);
  const [showOrbit, setShowOrbit] = useState(false), [busy, setBusy] = useState(false);
  const [search, setSearch] = useState<{ key: string; value?: PassSearch; error?: OrbitError } | null>(null);
  const orbit = entry.orbit, key = JSON.stringify([orbit, observer.utcMs, observer.site]);
  const age = sourceAge(orbit.epochUtcMs, observer.utcMs);
  const passStale = orbit.kind !== 'classical' && (age.stale || sourceAge(orbit.epochUtcMs, observer.utcMs + 86400000).stale);
  const trackError = satelliteTrackError(t);
  const state = useMemo(() => { try { return { value: satelliteObservation(orbit, observer.utcMs, observer.site, observer.frames) }; } catch (e) { return { error: errorCode(e) }; } }, [orbit, observer.utcMs, observer.site, observer.frames]);
  const obs = state.value, numeric = (x: number): string => formatCoordinate(x, precision ?? 3);
  const coordinates=obs && orbit.kind==='classical' ? allFrameAngles(observer.frames,normalizeKnownNonZero(satelliteDisplayDirection(obs.enu,observer.frames)))[frame] : null;
  const rows: [MessageKey, string][] = [['sat.epoch', new Date(orbit.epochUtcMs).toISOString()], ['sat.i', numeric(orbit.iDeg)], ['sat.raan', numeric(orbit.raanDeg)], ['sat.e', orbit.e.toPrecision(8)], ['sat.omega', numeric(orbit.omegaDeg)]];
  if (orbit.kind === 'classical') {
    const d = derivedOrbit(orbit);
    rows.push(['sat.a', numeric(orbit.aKm)], [orbit.anomalyKind === 'mean' ? 'sat.mean' : orbit.anomalyKind==='eccentric'?'sat.eccentric':'sat.true', numeric(orbit.anomalyDeg)], ['sat.period', numeric(d.periodS / 60)], ['sat.rp', numeric(d.perigeeRadiusKm)], ['sat.ra', numeric(d.apogeeRadiusKm)], ['sat.hp', numeric(d.perigeeKm)], ['sat.ha', numeric(d.apogeeKm)]);
  } else rows.push(['sat.catalog', orbit.catalogId], ['sat.mean', numeric(orbit.meanAnomalyDeg)], ['sat.motion', orbit.meanMotionRevDay.toFixed(8)], ['sat.periodMean', numeric(orbitPeriodS(orbit) / 60)]);
  const searchPasses = (): void => {
    setBusy(true);
    // Yield so the busy state can paint before the bounded offline calculation.
    window.setTimeout(() => {
      try { setSearch({ key, value: findPasses(time => satelliteObservation(orbit, time, observer.site).elevationDeg, observer.utcMs) }); }
      catch (e) { setSearch({ key, error: errorCode(e) }); }
      finally { setBusy(false); }
    }, 0);
  };
  return <div data-testid="sat-readout">
    <h4>{entry.name} · {t(`sat.${orbit.kind}`)}</h4>
    <p className="note">{t(orbit.kind === 'classical' ? 'sat.classicalNote' : 'sat.sgpNote')}</p>
    {orbit.kind !== 'classical' && <strong>{t('sat.readonly')}</strong>}
    <details><summary>{t('sat.elements')}</summary><dl className="readout readout--coords">{rows.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd><Num>{value}</Num></dd></div>)}</dl></details>
    {orbit.kind !== 'classical' && (orbit.e < 1e-6 || Math.abs(Math.sin(orbit.iDeg * Math.PI / 180)) < 1e-6) && <p className="note">{t('sat.singularSource')}</p>}
    {orbit.kind !== 'classical' && <><p>{t('sat.age')}: <Num>{numeric(age.days)}</Num></p>{age.future && <p className="note">{t('sat.future')}</p>}{age.stale && <p role="status" data-testid="sat-stale">{t('sat.stale')}</p>}</>}
    {trackError && <p role="alert">{t(`sat.error.${trackError}`)}</p>}
    {!obs ? <p role="alert">{t(`sat.error.${state.error!}`)}</p> : <>
      <dl className="readout readout--coords" data-testid="sat-observation"><div><dt>{t('sat.observationTime')}</dt><dd><Num>{new Date(observer.utcMs).toISOString()}</Num></dd></div><div><dt>{t('sat.az')}</dt><dd><Num>{obs.azimuthDeg === null ? t('sat.undefinedAz') : numeric(obs.azimuthDeg)}</Num></dd></div><div><dt>{t('sat.el')}</dt><dd><Num>{numeric(obs.elevationDeg)}</Num></dd></div><div><dt>{t('sat.range')}</dt><dd><Num>{numeric(obs.rangeKm)}</Num></dd></div><div><dt>{t('sat.currentRadius')}</dt><dd><Num>{numeric(obs.geocentricRadiusKm)}</Num></dd></div><div><dt>{t('sat.currentHeight')}</dt><dd><Num>{numeric(obs.referenceAltitudeKm)}</Num></dd></div>{orbit.kind==='classical' && <><div><dt>{t('sat.currentTrue')}</dt><dd><Num>{numeric(classicalAnomalies(orbit,observer.utcMs).true*180/Math.PI)}</Num></dd></div><div><dt>{t('sat.currentMean')}</dt><dd><Num>{numeric(classicalAnomalies(orbit,observer.utcMs).mean*180/Math.PI)}</Num></dd></div></>}</dl>
      <p data-testid="sat-horizon">{t(obs.elevationDeg < 0 ? 'sat.below' : 'sat.above')}</p>
      {coordinates && <><div className="field-inline"><span>{t('sat.topo')}</span><SegmentedControl testId="sat-frame" value={frame} ariaLabel={t('sat.topo')} options={(['horizontal','equatorial','ecliptic','galactic'] as const).map(f=>({value:f,label:t(`frame.${f}`)}))} onChange={val=>setFrame(val as FrameId)} /></div><p className="num" data-testid="sat-frame-readout">{formatFrameLongitude(frame,coordinates,t(frame==='horizontal'?'sat.undefinedAz':'coord.undefinedPole'),precision)} / {formatFrameLatitude(coordinates,precision)}</p></>}
      <button type="button" data-testid="sat-center" onClick={() => useLabStore.getState().issueViewCommand('lookAt', satelliteDisplayDirection(obs.enu, observer.frames))}>{t('sat.center')}</button>
    </>}
    <p className="note">{t('sat.observerNote')}</p>
    <label className="toggle"><input data-testid="sat-orbit-toggle" type="checkbox" checked={showOrbit} onChange={e => setShowOrbit(e.target.checked)} />{t('sat.orbit')}</label>
    {showOrbit && <OrbitPreview orbit={orbit} utcMs={observer.utcMs} />}
    <button type="button" data-testid="sat-passes" disabled={busy || !obs || passStale} onClick={searchPasses}>{t(busy ? 'sat.busy' : 'sat.passes')}</button><p className="note">{t('sat.passNote')}</p>
    {passStale && !age.stale && <p className="note">{t('sat.passStale')}</p>}
    {search?.key === key && <div data-testid="sat-pass-results">{search.error ? <p role="alert">{t(`sat.error.${search.error}`)}</p> : search.value?.passes.length ? search.value.passes.slice(0, 10).map((p, index) => <dl className="readout readout--coords satellite-pass" key={index}>{([['sat.rise', p.riseUtcMs], ['sat.peak', p.peakUtcMs], ['sat.set', p.setUtcMs]] as const).map(([label, time]) => <div key={label}><dt>{t(label === 'sat.peak' && (p.riseUtcMs === null || p.setUtcMs === null) ? 'sat.windowPeak' : label)}</dt><dd>{time === null ? t('sat.clipped') : <Num>{new Date(time).toISOString()}</Num>}</dd></div>)}<div><dt>{t(p.riseUtcMs === null || p.setUtcMs === null ? 'sat.windowMaxEl' : 'sat.maxEl')}</dt><dd><Num>{numeric(p.maxElevationDeg)}</Num></dd></div></dl>) : <p>{t('sat.noPass')}</p>}</div>}
  </div>;
}

export function SatellitesPanel() {
  const { t, language } = useI18n();
  const state = useSatelliteStore();
  const [form, setForm] = useState<null | 'new' | DefinedSatellite>(null);
  const selected = state.satellites.find(s => s.id === state.selectedId);
  return <details className="satellite-panel" data-testid="satellite-panel"><summary>{t('sat.title')}</summary>
    <p className="note">{t('sat.session')}</p>
    <label className="toggle"><input type="checkbox" data-testid="sat-enabled" checked={state.enabled} onChange={e => state.setEnabled(e.target.checked)} />{t('sat.enabled')}</label>
    {!state.satellites.length && <p className="note">{t('sat.empty')}</p>}
    <ul className="satellite-list">{state.satellites.map(entry => <li key={entry.id} data-testid="satellite-item" aria-current={entry.id === state.selectedId}>
      <button type="button" title={t('sat.select')} onClick={() => state.select(entry.id)}>{entry.name}</button>
      <label className="toggle"><input type="checkbox" checked={entry.visible} onChange={() => state.toggleVisible(entry.id)} />{t('sat.visible')}</label>
      <div className="satellite-actions"><button type="button" data-testid="sat-edit" disabled={form!==null} onClick={() => setForm(entry)}>{t('sat.edit')}</button><button type="button" data-testid="sat-remove" disabled={form!==null} onClick={() => { state.remove(entry.id); if (form !== 'new' && form?.id === entry.id) setForm(null); }}>{t('sat.remove')}</button></div>
    </li>)}</ul>
    <button type="button" data-testid="sat-add" disabled={form!==null} onClick={() => setForm('new')}>{t('sat.add')}</button>
    {form && <p className="note" role="status">{language==='fa'?'پیش از ایجاد، ویرایش یا حذف مدار دیگر، این فرم را اعمال یا لغو کنید.':'Apply or cancel this form before creating, editing or removing another orbit.'}</p>}
    {form && <SatelliteForm key={form === 'new' ? 'new' : form.id} entry={form === 'new' ? null : form} close={() => setForm(null)} />}
    {selected && <><label className="toggle"><input data-testid="sat-track" type="checkbox" checked={state.showTrack} onChange={e => state.setShowTrack(e.target.checked)} />{t('sat.track')}</label>{state.showTrack && <p className="note">{t('sat.trackNote')}</p>}<SatelliteReadout key={selected.id} entry={selected} /></>}
  </details>;
}
