import { NumberField } from './NumberField';
import { solarEquationOfTime } from '../../adapters/astronomyEngine';
import { analyticEquationOfTime } from '../../core/time/equationOfTime';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { useEffect, useMemo, useState } from 'react';
import { eqjToEqdMatrix } from '../../adapters/astronomyEngine';
import { useConstructionStore } from '../../state/constructionStore';
import { useObserverStore } from '../../state/observerStore';
import { usePresetStore } from '../../state/presetStore';
import { useExperimentStore } from '../../state/experimentStore';
import { usePlaybackStore } from '../../state/playbackStore';
import { applyMatrix, normalizeDegrees, vectorToAngles } from '../../core/coordinates/frames';
import { astronomicalTriangle, triangleDistances } from '../../core/experiments/astronomicalTriangle';
import { analemmaSegments, type AnalemmaSample } from '../../core/experiments/analemma';
import { buildAnalemmaCsv } from '../../core/problems/csvExport';
import { saveCsvFile } from '../exportCsv';
import { EVENT_IDS, type EventId } from '../../core/experiments/events';
import { formatDateTimeFields, parseDateTimeText, fieldsAsUtcMs, zonedFields, formatOffset } from '../../core/time/zonedTime';
import { useLabStore } from '../../state/labStore';
import { formatCoordinate } from '../format';
import { useI18n } from '../i18n/useI18n';
import { InfoPopover } from './InfoPopover';
import { SelectField } from './SelectField';

const utcText = (ms: number): string => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
const readUtc = (text: string): number => { const f = parseDateTimeText(text); return f ? fieldsAsUtcMs(f) : NaN; };
function useCoordinateText() {
  const precision = useLabStore(s => s.coordinatePrecision);
  return (n: number | null): string => n === null ? '—' : formatCoordinate(n, precision);
}

function TriangleLesson() {
  const num = useCoordinateText();
  const { t } = useI18n();
  const observer = useObserverStore(), c = useConstructionStore();
  const ids = usePresetStore(s => s.ids);
  const e = ids.S ? c.evaluation[ids.S] : null;
  if (!e || e.status !== 'ok' || e.kind !== 'point') return null;
  const angles = vectorToAngles('equatorial', applyMatrix(eqjToEqdMatrix(observer.utcMs), e.direction));
  if (angles.lonDeg === undefined) return <p>{t('experiments.degenerate')}</p>;
  const ha = normalizeDegrees(observer.frames.sidereal.lastHours * 15 - angles.lonDeg + 180) - 180;
  const p = ids.P ? c.evaluation[ids.P] : null, z = ids.Z ? c.evaluation[ids.Z] : null;
  if (!p || p.kind !== 'point' || p.status !== 'ok' || !z || z.kind !== 'point' || z.status !== 'ok') return null;
  const linked = astronomicalTriangle(observer.site.latitudeDeg, angles.latDeg, ha), triangle = triangleDistances(p.direction, z.direction, e.direction), deg = 180 / Math.PI;
  return <section data-testid="astronomical-triangle"><h3>{t('experiments.liveTriangle')}</h3><p><bdi>φ={num(observer.site.latitudeDeg)}° · δ={num(angles.latDeg)}° · H={num(ha)}° · h={num(linked.altitudeRad * deg)}°</bdi></p><p><bdi>PZ={num(triangle.coLatitudeRad * deg)}° · ZS={num(triangle.zenithDistanceRad * deg)}° · PS={num(triangle.polarDistanceRad * deg)}° · ∠P={triangle.triangle.ok ? num(triangle.triangle.value.angles[0] * deg) : '—'}°</bdi></p>{!triangle.triangle.ok && <p>{t('experiments.degenerate')}</p>}</section>;
}

function AnalemmaPlot({ samples }: { samples: readonly AnalemmaSample[] }) {
  const { t } = useI18n();
  const segments = analemmaSegments(samples);
  // Fixed scientific axes, honest discontinuities; no pixels are exported as scientific samples.
  const panels = [
    { x: (s: AnalemmaSample) => s.hourAngleDeg, y: (s: AnalemmaSample) => s.declinationDeg, xmin: -180, xmax: 180, ymin: -30, ymax: 30, label: 'H (°) / δ (°)', offset: 0 },
    { x: (s: AnalemmaSample) => s.azimuthDeg, y: (s: AnalemmaSample) => s.altitudeDeg, xmin: 0, xmax: 360, ymin: -90, ymax: 90, label: 'Az (N→E °) / Alt (°)', offset: 300 },
  ];
  // Zoom the hour-angle axis to the actual finite range while keeping labels in physical degrees.
  const ha = samples.map(s => s.hourAngleDeg).filter((v): v is number => v !== null);
  if (ha.length) { panels[0]!.xmin = Math.floor(Math.min(...ha) / 5) * 5 - 5; panels[0]!.xmax = Math.ceil(Math.max(...ha) / 5) * 5 + 5; }
  return <svg viewBox="0 0 600 270" role="img" aria-label={t('analemma.chart')} data-testid="analemma-svg">
    {panels.map((p, i) => <g key={i} transform={`translate(${p.offset},0)`}>
      <rect x="40" y="30" width="245" height="195" fill="var(--viewport)" stroke="var(--surface-strong)" />
      <text x="40" y="18" fontSize="12">{p.label}</text>
      <text x="40" y="247" fontSize="11">{p.xmin}°</text><text x="260" y="247" fontSize="11">{p.xmax}°</text>
      <text x="4" y="38" fontSize="10">{p.ymax}°</text><text x="4" y="226" fontSize="10">{p.ymin}°</text>
      {segments.map((segment, j) => {
        const path: string[] = []; let previous: number | null = null;
        for (const s of segment) { const x = p.x(s), y = p.y(s); if (x === null || y === null) { previous = null; continue; } const move = previous === null || Math.abs(x - previous) > 180; path.push(`${move ? 'M' : 'L'}${40 + (x - p.xmin) / (p.xmax - p.xmin) * 245},${225 - (y - p.ymin) / (p.ymax - p.ymin) * 195}`); previous = x; }
        return <path key={j} d={path.join(' ')} stroke={j % 2 ? 'var(--amber)' : 'var(--blue)'} strokeWidth="1.5" fill="none" data-segment={j} />;
      })}
    </g>)}
  </svg>;
}

function EquationOfTimePlot({ utcMs }: { utcMs: number }) {
  const { t } = useI18n();
  const num = useCoordinateText();
  const curve = useMemo(() => Array.from({ length: 74 }, (_, i) => {
    const doy = 1 + i * 5;
    return analyticEquationOfTime(Math.min(365, doy));
  }), []);
  const currentDoy = useMemo(() => {
    const d = new Date(utcMs);
    const jan1 = Date.UTC(d.getUTCFullYear(), 0, 1);
    return Math.max(1, Math.min(365, Math.floor((utcMs - jan1) / 86_400_000) + 1));
  }, [utcMs]);
  const live = useMemo(() => solarEquationOfTime(utcMs), [utcMs]);
  const toX = (doy: number) => 44 + ((doy - 1) / 364) * 536;
  const toY = (min: number) => 120 - (Math.max(-20, Math.min(20, min)) / 20) * 90;
  const line = (key: 'totalMin' | 'eccentricityMin' | 'obliquityMin') =>
    curve.map((pt, i) => `${i === 0 ? 'M' : 'L'}${toX(pt.dayOfYear).toFixed(1)},${toY(pt[key]).toFixed(1)}`).join(' ');
  const cursorX = toX(currentDoy);
  return (
    <div className="eot-chart" data-testid="eot-chart">
      <p className="note" data-testid="eot-live-readout">
        {t('olympiad.eotExact')}: <bdi dir="ltr" className="num">{live.minutes >= 0 ? '+' : ''}{num(live.minutes)} min ({live.seconds >= 0 ? '+' : ''}{num(live.seconds)} s)</bdi>
      </p>
      <svg viewBox="0 0 600 245" role="img" aria-label={t('olympiad.eotTitle')} data-testid="eot-svg" direction="ltr">
        <rect x="44" y="30" width="536" height="180" fill="var(--viewport)" stroke="var(--border)" />
        {[-15, -10, -5, 0, 5, 10, 15].map((m) => (
          <g key={m}>
            <line x1="44" x2="580" y1={toY(m)} y2={toY(m)} stroke={m === 0 ? 'var(--text-muted)' : 'var(--border)'} strokeDasharray={m === 0 ? undefined : '3 3'} />
            <text x="38" y={toY(m) + 4} fontSize="10" textAnchor="end">{m > 0 ? `+${m}` : m}</text>
          </g>
        ))}
        {[1, 60, 121, 182, 244, 305, 365].map((d) => (
          <text key={d} x={toX(d)} y="226" fontSize="10" textAnchor="middle">{d}</text>
        ))}
        <path d={line('eccentricityMin')} fill="none" stroke="var(--blue)" strokeWidth="1.5" strokeDasharray="5 3" />
        <path d={line('obliquityMin')} fill="none" stroke="var(--green)" strokeWidth="1.5" strokeDasharray="2 3" />
        <path d={line('totalMin')} fill="none" stroke="var(--amber)" strokeWidth="2.4" />
        <line x1={cursorX} x2={cursorX} y1="30" y2="210" stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="4 2" data-testid="eot-cursor" />
        <circle cx={cursorX} cy={toY(live.minutes)} r="4" fill="var(--accent)" />
        <text x="44" y="18" fontSize="12">{t('olympiad.eotTitle')} (min · DOY {currentDoy})</text>
      </svg>
      <p className="note formula-legend">
        <span className="formula-swatch formula-swatch--eot-total" /> {t('olympiad.eotTotal')} ·{' '}
        <span className="formula-swatch formula-swatch--eot-ecc" /> {t('olympiad.eotEcc')} ·{' '}
        <span className="formula-swatch formula-swatch--eot-obl" /> {t('olympiad.eotObl')}
      </p>
      <p className="note">{t('olympiad.eotNote')}</p>
    </div>
  );
}

export function ExperimentsView() {
  const num = useCoordinateText();
  const { t, language } = useI18n();
  const { active, error } = usePresetStore();
  const observer = useObserverStore();
  const job = useExperimentStore();
  const showEoTChart = useOlympiadOverlayStore((s) => s.showEoTChart);
  const [event, setEvent] = useState<EventId>('march-equinox');
  const [start, setStart] = useState(() => utcText(observer.utcMs));
  const [end, setEnd] = useState(() => utcText(observer.utcMs + 86400000));
  const [year, setYear] = useState(2026), [clock, setClock] = useState('12:00'), [zone, setZone] = useState(observer.timeZone);
  const [editor, setEditor] = useState(''), [jsonError, setJsonError] = useState(false), [sampleIndex, setSampleIndex] = useState(0);
  const [csvStatus, setCsvStatus] = useState<string | null>(null);
  useEffect(() => {
    if (!active?.analemma) return;
    if (useExperimentStore.getState().input !== null) return;
    const a = active.analemma;
    setYear(a.year); setClock(`${String(a.hour).padStart(2, '0')}:${String(a.minute).padStart(2, '0')}`); setZone(active.timeZone); setSampleIndex(0);
    useExperimentStore.getState().sample({ ...a, timeZone: active.timeZone, site: active.observer });
  }, [active]);
  useEffect(() => () => { if (useExperimentStore.getState().status === 'running') useExperimentStore.getState().cancel(); }, []);
  const result = job.result;
  const samples = useMemo(() => result?.kind === 'analemma' ? result.samples : [], [result]);
  const sample = samples[sampleIndex];
  const offsets = useMemo(() => [...new Set(samples.map(s => s.offsetSeconds).filter((s): s is number => s !== null))], [samples]);
  const seek = (utcMs: number): void => { usePlaybackStore.getState().pause(); useObserverStore.getState().setUtcMs(utcMs); };
  const copy = (): void => { const p = usePresetStore.getState().makeCopy(); if (p) { setEditor(JSON.stringify(p, null, 2)); setJsonError(false); } };
  const apply = (): void => { try { setJsonError(!usePresetStore.getState().load(JSON.parse(editor))); } catch { setJsonError(true); } };
  const compute = (): void => {
    const fields = /^(\d{2}):(\d{2})$/.exec(clock);
    useExperimentStore.getState().sample({ year, hour: fields ? Number(fields[1]) : NaN, minute: fields ? Number(fields[2]) : NaN, timeZone: zone, site: observer.site }); setSampleIndex(0);
  };
  return <div className="experiments-workspace" data-testid="experiments-workspace">
    <h2>{t('experiments.open')}</h2>
    <div className="experiment-job" role="status" data-testid="experiment-job" data-status={job.status}>
      <progress value={job.progress} max="1" aria-label={t('events.search')} /><bdi>{Math.round(job.progress * 100)}%</bdi>
      <button className="button button--small" data-testid="experiment-cancel" disabled={job.status !== 'running'} onClick={() => job.cancel()}>{t('events.cancel')}</button>
      {job.status === 'cancelled' && t('events.cancelled')}{job.status === 'error' && <span role="alert">{t('events.failed')} <bdi>{job.error}</bdi></span>}
    </div>
    {active && <section data-testid="experiment-lesson"><h3>{active.title[language]}</h3><p>{active.description[language]}</p><dl className="lesson-list">{(['objective', 'change', 'observe', 'assumptions', 'expectation'] as const).map(key => <div key={key}><dt>{t(key === 'expectation' ? 'experiments.expected' : `experiments.${key}`)}</dt><dd>{active[key][language]}</dd></div>)}</dl>
      <details><summary>{t('experiments.references')}</summary>{active.references.map(r => <p key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a><br /><bdi className="reference-url">{r.url}</bdi></p>)}</details>
      {active.time.kind === 'season' && <label className="field-inline">{t('experiments.year')}<NumberField value={active.time.year} data-testid="season-year" commit={year=>active.time.kind==='season' && Number.isInteger(year) && year>=1900 && year<=2100 && usePresetStore.getState().load({...active,time:{...active.time,year}})} /></label>}
      {active.experiment === 'triangle' && <TriangleLesson />}
      <button className="button button--small" data-testid="preset-copy" onClick={copy}>{t('experiments.copy')}</button>
    </section>}
    {editor && <details open className="preset-editor"><summary>{t('experiments.editor')}</summary><textarea aria-label={t('experiments.editor')} data-testid="preset-editor" value={editor} onChange={e => setEditor(e.target.value)} dir="ltr" /><button className="button" data-testid="preset-apply-copy" onClick={apply}>{t('experiments.applyCopy')}</button>{(jsonError || error) && <p role="alert">{t('experiments.invalid')}</p>}</details>}
    <section className="event-search"><h3 className="section-head-inline"><span>{t('events.title')}</span><InfoPopover label={t('events.title')} text={language === 'fa' ? 'زمان دقیق رویدادهای سالانه مانند اعتدال‌ها، انقلاب‌ها و فازهای ماه را در بازهٔ دلخواه پیدا کنید.' : 'Find exact times for equinoxes, solstices, lunar phases, and rise/set events within your date range.'} /></h3><div className="experiment-fields">
      <div className="field-inline"><span>{t('events.event')}</span><SelectField testId="event-kind" value={event} ariaLabel={t('events.event')} options={EVENT_IDS.map(id => ({ value: id, label: t(`events.${id}`) }))} onChange={val => setEvent(val as EventId)} /></div>
      <label>{t('events.start')}<input dir="ltr" data-testid="event-start" value={start} onChange={e => setStart(e.target.value)} /></label>
      <label>{t('events.end')}<input dir="ltr" data-testid="event-end" value={end} onChange={e => setEnd(e.target.value)} /></label>
    </div><button className="button button--small" data-testid="event-search" onClick={() => job.search({ event, startUtcMs: readUtc(start), endUtcMs: readUtc(end), site: observer.site })}>{t('events.search')}</button>
      <details><summary>{t('experiments.assumptions')}</summary><p className="note">{t('events.definition')}</p></details>
      {job.input?.kind === 'events' && <p className="note" data-testid="event-snapshot">{t('events.snapshot')} <bdi>{job.input.request.site.latitudeDeg}°, {job.input.request.site.longitudeDeg}°, {job.input.request.site.heightM} m · {Number.isFinite(job.input.request.startUtcMs) ? utcText(job.input.request.startUtcMs) : '—'} / {Number.isFinite(job.input.request.endUtcMs) ? utcText(job.input.request.endUtcMs) : '—'} UTC</bdi></p>}
      {result?.kind === 'events' && <div data-testid="event-result">{result.result.kind === 'found' ? <ol>{result.result.events.map(e => <li key={e.utcMs}><bdi>{utcText(e.utcMs)} UTC</bdi> <button className="button button--small" onClick={() => seek(e.utcMs)}>{t('events.go')}</button></li>)}</ol> : <p>{t(result.result.kind === 'no-event' ? 'events.noEvent' : result.result.kind === 'out-of-range' ? 'events.outOfRange' : result.result.kind === 'cancelled' ? 'events.cancelled' : 'events.failed')}</p>}</div>}
    </section>
    <section><h3>{t('analemma.title')}</h3><div className="experiment-fields"><label>{t('experiments.year')}<NumberField data-testid="analemma-year" value={year} commit={value=>{if(!Number.isInteger(value)||value<1900||value>2100)return false;setYear(value);return true;}} /></label><label>{t('analemma.clock')}<input type="time" data-testid="analemma-clock" value={clock} onChange={e => setClock(e.target.value)} /></label><label>{t('analemma.zone')}<input dir="ltr" data-testid="analemma-zone" value={zone} onChange={e => setZone(e.target.value)} /></label></div>
      <button className="button button--small" data-testid="analemma-compute" onClick={compute}>{t('analemma.compute')}</button><p className="note">{t('analemma.convention')}</p>
      {samples.length ? <><p data-testid="analemma-summary">{t('analemma.samples')}: <bdi>{samples.length} / {samples.filter(s => s.utcMs === null).length} / {samples.filter(s => s.resolution === 'earlier-fold').length} / {offsets.map(formatOffset).join(', ')}</bdi></p>
        {result?.kind === 'analemma' && <p className="note"><bdi>{result.request.year} · {String(result.request.hour).padStart(2, '0')}:{String(result.request.minute).padStart(2, '0')} · {result.request.timeZone} · {result.request.site.latitudeDeg}°, {result.request.site.longitudeDeg}°, {result.request.site.heightM} m</bdi></p>}
        <AnalemmaPlot samples={samples} />
        <div className="field-inline"><span>{t('analemma.select')}</span><SelectField testId="analemma-sample" value={String(sampleIndex)} ariaLabel={t('analemma.select')} options={samples.map((s, i) => ({ value: String(i), label: `${s.date} · ${s.resolution}` }))} onChange={val => setSampleIndex(Number(val))} /></div>
        {sample && <p data-testid="analemma-readout"><bdi>{sample.utcMs === null ? '—' : `${utcText(sample.utcMs)} UTC · ${formatDateTimeFields(zonedFields(sample.utcMs, result?.kind === 'analemma' ? result.request.timeZone : zone))}`} · H {num(sample.hourAngleDeg)}° · δ {num(sample.declinationDeg)}° · Az {num(sample.azimuthDeg)}° · Alt {num(sample.altitudeDeg)}°</bdi></p>}
        <div className="csv-export__row">
          <button className="button button--small" disabled={sample?.utcMs === null || !sample} onClick={() => { if (sample && sample.utcMs !== null) seek(sample.utcMs); }}>{t('analemma.go')}</button>
          {result?.kind === 'analemma' && (
            <button
              type="button"
              className="button button--small"
              data-testid="analemma-export-csv"
              onClick={async () => {
                const res = await saveCsvFile(language, `analemma-${result.request.year}.csv`, buildAnalemmaCsv(samples, result.request));
                setCsvStatus(res.status === 'saved' ? t('csv.saved', { name: res.fileName, bytes: res.bytes }) : res.status === 'canceled' ? t('csv.canceled') : res.status === 'busy' ? t('csv.busy') : t('csv.failed', { code: res.code }));
              }}
            >
              {t('csv.exportAnalemma')}
            </button>
          )}
        </div>
        {csvStatus && <p className="note" role="status" data-testid="analemma-csv-status">{csvStatus}</p>}
      </> : <p className="note">{t('analemma.noData')}</p>}
    </section>
    <section className="eot-section">
      <label className="check-row">
        <input
          type="checkbox"
          data-testid="toggle-eot-chart"
          checked={showEoTChart}
          onChange={(e) => useOlympiadOverlayStore.getState().setShowEoTChart(e.target.checked)}
        />
        <span>{t('olympiad.eotToggle')}</span>
      </label>
      {showEoTChart && <EquationOfTimePlot utcMs={observer.utcMs} />}
    </section>
  </div>;
}
