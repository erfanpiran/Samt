import { useEffect, useMemo, useRef, useState } from 'react';
import { Anchor, Copy, Eye, EyeOff, Maximize2, Minimize2, Pause, Play, Plus, RotateCcw, SlidersHorizontal, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  EARTH_RADIUS_EQ_KM,
  MAX_KEPLER_ECCENTRICITY,
  computeKeplerTopocentric,
  predictKeplerPasses,
  propagateKepler,
  sampleKeplerEllipse2d,
  wrapDeg360,
  type KeplerianPresetId,
} from '../../core/orbital/kepler';
import { ORBITAL_PRESET_PALETTE, ORBITAL_PRESETS } from '../../core/orbital/presets';
import { getActiveKeplerianSatellite, useAnalyticalSatelliteStore } from '../../state/analyticalSatelliteStore';
import { useConstructionStore } from '../../state/constructionStore';
import { useLabStore } from '../../state/labStore';
import { useObserverStore } from '../../state/observerStore';
import { useI18n } from '../i18n/useI18n';
import { InlineEditableNumber } from './InlineEditableNumber';

type SatFsMode = 'dual' | 'ellipse' | 'radar';
type SatAspectPreset = 'fit' | 'square' | 'fill';

function fmtTimeUtc(utcMs: number): string {
  const d = new Date(utcMs);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(d.getUTCSeconds()).padStart(2, '0')}`;
}

function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

/**
 * Studio-grade Satellites Workbench (SAMT v1.1 Stage 3):
 * - Unified multi-satellite selector + preset strip (ISS, GEO, Molniya, SSO, Custom)
 * - Keplerian element editor (Altitude/a, e, i, Ω, ω, M₀, J₂, markers, sightline, anchor)
 * - 2D Perifocal Orbital Cross-Section Ellipse Diagram (Kepler's 2nd Law visually)
 * - Interactive Polar Sky-Pass Radar (Zenith center, Horizon rim, active/next pass arc)
 * - Live KPI cards (2-decimal precision) & 24h upcoming passes table with Jump to Max Elevation
 */
function useZoomPan(defaultW = 300, defaultH = 290) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const clampZ = (z: number) => Math.max(0.5, Math.min(6, z));
  const onWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    setZoom((z) => clampZ(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
  };
  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = defaultW / zoom / Math.max(1, rect.width);
    const scaleY = defaultH / zoom / Math.max(1, rect.height);
    setPan({ x: d.px - (e.clientX - d.x) * scaleX, y: d.py - (e.clientY - d.y) * scaleY });
  };
  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };
  const reset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  const frameAt = (nextZoom: number, cx = 0, cy = 0) => {
    setZoom(clampZ(nextZoom));
    setPan({ x: cx, y: cy });
  };
  const viewBox = `${(pan.x - defaultW / (2 * zoom)).toFixed(1)} ${(pan.y - defaultH / (2 * zoom)).toFixed(1)} ${(defaultW / zoom).toFixed(1)} ${(defaultH / zoom).toFixed(1)}`;
  return { zoom, setZoom, clampZ, reset, frameAt, viewBox, onWheel, onPointerDown, onPointerMove, onPointerUp };
}

export function SatellitesView() {
  const { language } = useI18n();
  const fa = language === 'fa';
  const workspaceLayout = useLabStore((s) => s.workspaceLayout);
  const setWorkspaceLayout = useLabStore((s) => s.setWorkspaceLayout);
  const isFocus = workspaceLayout === 'focus';
  const ellipseZp = useZoomPan(300, 290);
  const radarZp = useZoomPan(290, 290);

  const [fsMode, setFsMode] = useState<SatFsMode>('dual');
  const [aspectPreset, setAspectPreset] = useState<SatAspectPreset>('fit');
  const [fsDrawerOpen, setFsDrawerOpen] = useState(false);
  const [showNodes, setShowNodes] = useState(true);
  const [showApsides, setShowApsides] = useState(true);
  const [showGroundTrackInfo, setShowGroundTrackInfo] = useState(true);

  const satStore = useAnalyticalSatelliteStore();
  const active = getActiveKeplerianSatellite(satStore);
  const playing = satStore.playing;
  const showOnSphere = satStore.showOnSphere;

  const utcMs = useObserverStore((s) => s.utcMs);
  const site = useObserverStore((s) => s.site);
  const gmstDeg = useObserverStore((s) => s.frames.sidereal.gastHours * 15);

  // Smooth real-time simulation clock advance (60× real time when playing inside Satellites view)
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - last) / 1000);
      last = now;
      const obs = useObserverStore.getState();
      obs.setUtcMs(obs.utcMs + dtSec * 60_000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const state = useMemo(() => (active ? propagateKepler(active, utcMs) : null), [active, utcMs]);
  const topo = useMemo(
    () => (state ? computeKeplerTopocentric(state, site.latitudeDeg, site.longitudeDeg, site.heightM, gmstDeg) : null),
    [state, site.latitudeDeg, site.longitudeDeg, site.heightM, gmstDeg],
  );
  const ellipse = useMemo(() => (active ? sampleKeplerEllipse2d(active, utcMs, 128) : null), [active, utcMs]);

  // Bucket pass predictions to 1-minute epochs so dragging sliders is snappy and playing doesn't recompute 24h passes 60fps
  const passEpochBucket = Math.floor(utcMs / 60_000) * 60_000;
  const passGmstBucket = useMemo(() => {
    const dtS = (passEpochBucket - utcMs) / 1000;
    return wrapDeg360(gmstDeg + dtS * (360 / 86164.0905));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passEpochBucket]);

  const passes = useMemo(
    () =>
      active
        ? predictKeplerPasses(active, passEpochBucket, 24, site.latitudeDeg, site.longitudeDeg, site.heightM, passGmstBucket, 12)
        : [],
    [active, passEpochBucket, site.latitudeDeg, site.longitudeDeg, site.heightM, passGmstBucket],
  );

  // Perifocal 2D Ellipse SVG geometry
  const plot = useMemo(() => {
    if (!ellipse) return null;
    const maxR = Math.max(ellipse.earthRadiusKm * 1.3, ellipse.semiMajorAxisKm * (1 + (active?.eccentricity ?? 0)));
    const cxOffset = (active ? active.semiMajorAxisKm * active.eccentricity : 0);
    const scale = 122 / (maxR * 1.08);
    // Shift origin gently so the ellipse stays balanced while keeping Earth accurately at the focus.
    const toSvg = ([x, y]: readonly [number, number]): [number, number] => [
      (x + cxOffset * 0.45) * scale,
      -y * scale,
    ];
    const path = ellipse.orbitPoints.map((pt) => toSvg(pt).map((v) => v.toFixed(1)).join(',')).join(' ');
    const earth = toSvg([0, 0]);
    const sat = toSvg(ellipse.satellite);
    const perigee = toSvg(ellipse.perigee);
    const apogee = toSvg(ellipse.apogee);
    const asc = toSvg(ellipse.ascendingNode);
    const desc = toSvg(ellipse.descendingNode);
    return {
      path,
      earthX: earth[0],
      earthY: earth[1],
      earthR: Math.max(8, ellipse.earthRadiusKm * scale),
      satX: sat[0],
      satY: sat[1],
      perigee,
      apogee,
      asc,
      desc,
    };
  }, [ellipse, active]);

  // Polar Sky-Pass Radar helper: Az = 0° North (top), clockwise N -> E (right)
  const radarToXY = (azDeg: number, altDeg: number): [number, number] => {
    const r = ((90 - Math.max(0, Math.min(90, altDeg))) / 90) * 116;
    const rad = (azDeg * Math.PI) / 180;
    return [r * Math.sin(rad), -r * Math.cos(rad)];
  };

  const nextPass = passes[0] ?? null;
  const radarTrackPath = useMemo(() => {
    if (!nextPass || nextPass.track.length < 2) return '';
    return nextPass.track
      .map((pt, idx) => {
        const [x, y] = radarToXY(pt.azimuthDeg, pt.altitudeDeg);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [nextPass]);

  if (!active || !state || !topo || !plot) return null;

  const altKm = active.semiMajorAxisKm - EARTH_RADIUS_EQ_KM;
  const set = (patch: Partial<typeof active>) =>
    satStore.updateSatellite(active.id, { ...patch, visible: true });

  const [liveRadarX, liveRadarY] = radarToXY(topo.azimuthDeg, topo.altitudeDeg);
  const baseEpochMs = passEpochBucket;
  const periodMs = Math.max(600_000, state.periodS * 1000);
  const scrubberVal = Math.max(-0.5, Math.min(0.5, (utcMs - baseEpochMs) / periodMs));

  return (
    <div className={`satellites-stage satellites-studio${isFocus ? ` is-sat-fullscreen sat-mode--${fsMode} sat-aspect--${aspectPreset}` : ''}`} data-testid="satellites-view">
      {/* Unified top satellite selector & preset strip */}
      <div className="sat-studio__topbar">
        <div className="sat-studio__list" role="tablist" aria-label={fa ? 'ماهواره‌های فعال' : 'Active satellites'} data-testid="sat-list">
          {satStore.satellites.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={s.id === active.id}
              className={`sat-chip${s.id === active.id ? ' is-active' : ''}`}
              data-testid={`sat-chip-${s.id}`}
              onClick={() => satStore.selectSatellite(s.id)}
            >
              <span className="sat-chip__dot" style={{ background: s.color }} aria-hidden="true" />
              <span>{s.name}</span>
              {!s.visible && <EyeOff size={11} aria-hidden="true" />}
            </button>
          ))}
          <button
            type="button"
            className="button button--small"
            data-testid="sat-studio-add"
            title={fa ? 'افزودن ماهواره' : 'Add satellite'}
            onClick={() => satStore.addSatellite('custom', utcMs, { visible: true, showMarkers: true })}
          >
            <Plus size={12} aria-hidden="true" />
            <span>{fa ? 'جدید' : 'Add'}</span>
          </button>
          <button
            type="button"
            className="button button--small"
            data-testid="sat-studio-dup"
            title={fa ? 'تکثیر ماهواره' : 'Duplicate satellite'}
            onClick={() => satStore.duplicateSatellite(active.id)}
          >
            <Copy size={12} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="button button--small"
            data-testid="sat-studio-del"
            title={fa ? 'حذف ماهواره' : 'Remove satellite'}
            onClick={() => satStore.removeSatellite(active.id)}
          >
            <Trash2 size={12} aria-hidden="true" />
          </button>
        </div>

        <div className="sat-studio__presets" role="group" aria-label={fa ? 'پیش‌تنظیم مدار' : 'Orbital presets'}>
          {ORBITAL_PRESETS.map((p) => {
            const shortFa: Record<KeplerianPresetId, string> = {
              iss: 'ISS',
              geo: 'زمین‌ثابت',
              molniya: 'مولنیا',
              sso: 'خورشیدهمگام',
              custom: 'دلخواه',
            };
            return (
              <button
                key={p.id}
                type="button"
                className="button button--small"
                aria-pressed={active.presetId === p.id}
                data-testid={`sat-preset-${p.id}`}
                title={fa ? p.summaryFa : p.summaryEn}
                onClick={() => satStore.loadPreset(p.id as KeplerianPresetId, utcMs)}
              >
                {fa ? shortFa[p.id] : p.id.toUpperCase()}
              </button>
            );
          })}
          {!isFocus && (
            <button
              type="button"
              className="button button--small"
              data-testid="sat-fullscreen-toggle"
              title={fa ? 'استودیو تمام‌صفحه ماهواره' : 'Full-Screen Astronomical Studio'}
              aria-label={fa ? 'استودیو تمام‌صفحه ماهواره' : 'Full-Screen Astronomical Studio'}
              onClick={() => setWorkspaceLayout('focus')}
            >
              <Maximize2 size={12} aria-hidden="true" />
              <span>{fa ? 'تمام‌صفحه' : 'Full Screen'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Purpose-built Full-Screen Astronomical Controls & Framing Bar */}
      {isFocus && (
        <div className="sat-fs-hudbar" data-testid="sat-fs-hudbar">
          <div className="sat-fs-modes" role="group" aria-label={fa ? 'حالت نمایش' : 'Stage mode'}>
            {([
              ['dual', fa ? 'دوتایی' : 'Dual Split'],
              ['ellipse', fa ? 'صفحه مداری ۲بعدی' : '2D Orbital Plane'],
              ['radar', fa ? 'رادار قطبی آسمان' : 'Polar Radar'],
            ] as const).map(([m, label]) => (
              <button
                key={m}
                type="button"
                className={`button button--small${fsMode === m ? ' is-active' : ''}`}
                aria-pressed={fsMode === m}
                data-testid={`sat-fs-mode-${m}`}
                onClick={() => setFsMode(m)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="sat-fs-framing" role="group" aria-label={fa ? 'قاب‌بندی و بزرگ‌نمایی' : 'Framing & magnification'}>
            <button type="button" className="button button--small" data-testid="sat-frame-fit" onClick={() => { ellipseZp.reset(); radarZp.reset(); setAspectPreset('fit'); }}>
              {fa ? 'تمام مدار' : 'Fit Orbit'}
            </button>
            <button type="button" className="button button--small" data-testid="sat-frame-earth" onClick={() => ellipseZp.frameAt(2.6, plot.earthX, plot.earthY)}>
              {fa ? 'نمای نزدیک زمین' : 'Earth Close-Up'}
            </button>
            <button type="button" className="button button--small" data-testid="sat-frame-perigee" onClick={() => ellipseZp.frameAt(3.2, plot.perigee[0], plot.perigee[1])}>
              {fa ? 'حضیض' : 'Perigee Zoom'}
            </button>
            <button type="button" className={`button button--small${aspectPreset === 'square' ? ' is-active' : ''}`} data-testid="sat-aspect-square" onClick={() => setAspectPreset('square')}>
              1:1
            </button>
            <button type="button" className={`button button--small${aspectPreset === 'fill' ? ' is-active' : ''}`} data-testid="sat-aspect-fill" onClick={() => setAspectPreset('fill')}>
              {fa ? 'تمام‌قاب' : 'Fill'}
            </button>
          </div>

          <div className="sat-fs-actions">
            <button
              type="button"
              className={`button button--small${fsDrawerOpen ? ' is-active' : ''}`}
              aria-expanded={fsDrawerOpen}
              data-testid="sat-fs-drawer-toggle"
              onClick={() => setFsDrawerOpen((v) => !v)}
            >
              <SlidersHorizontal size={13} aria-hidden="true" />
              <span>{fa ? 'مدار و ظاهر' : 'Orbit & Style'}</span>
            </button>
            <button
              type="button"
              className="button button--small"
              aria-label={fa ? 'خروج از تمام‌صفحه' : 'Exit Full Screen'}
              onClick={() => setWorkspaceLayout('standard')}
            >
              <Minimize2 size={13} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Body wrapper keeps sat-fs-drawer strictly bounded between top HUD bar and bottom telemetry strip */}
      <div className="sat-fs-body">
      {/* Main content area: Dual diagrams + KPI grid + Upcoming Passes Table */}
      <div className="satellites-stage__canvas sat-studio__main">
        <div className="sat-studio__diagrams">
          {/* 2D Orbital Cross-Section Ellipse Diagram (Zoom & Pan) */}
          <div className="sat-diagram-card">
            <div className="section-head-inline">
              <h3>{fa ? 'مقطع دوبعدی بیضی مدار' : '2D Orbital Cross-Section'}</h3>
              <div className="sat-diagram-tools">
                <span className="learning-badge" data-testid="sat-orbit-sense">
                  {state.orbitSense === 'prograde'
                    ? fa ? 'پیشرو' : 'Prograde'
                    : state.orbitSense === 'retrograde'
                      ? fa ? 'پسرو' : 'Retrograde'
                      : fa ? 'قطبی' : 'Polar'}
                </span>
                <button type="button" className="sat-mini-btn" data-testid="sat-ellipse-zoom-in" aria-label={fa ? 'بزرگ‌نمایی' : 'Zoom in'} onClick={() => ellipseZp.setZoom((z) => ellipseZp.clampZ(z * 1.25))}><ZoomIn size={12} aria-hidden="true" /></button>
                <button type="button" className="sat-mini-btn" data-testid="sat-ellipse-zoom-out" aria-label={fa ? 'کوچک‌نمایی' : 'Zoom out'} onClick={() => ellipseZp.setZoom((z) => ellipseZp.clampZ(z / 1.25))}><ZoomOut size={12} aria-hidden="true" /></button>
                <button type="button" className="sat-mini-btn" data-testid="sat-ellipse-zoom-reset" aria-label={fa ? 'بازنشانی' : 'Reset'} onClick={ellipseZp.reset}><RotateCcw size={12} aria-hidden="true" /></button>
              </div>
            </div>
            <svg
              viewBox={ellipseZp.viewBox}
              role="img"
              aria-label={fa ? 'نمودار بیضی مدار ماهواره' : 'Orbital ellipse cross-section'}
              data-testid="sat-diagram-svg"
              data-zoom={ellipseZp.zoom.toFixed(2)}
              direction="ltr"
              className="sat-svg-zoomable"
              onWheel={ellipseZp.onWheel}
              onPointerDown={ellipseZp.onPointerDown}
              onPointerMove={ellipseZp.onPointerMove}
              onPointerUp={ellipseZp.onPointerUp}
              onPointerCancel={ellipseZp.onPointerUp}
            >
              <line x1="-140" y1="0" x2="140" y2="0" stroke="var(--border)" strokeDasharray="3 3" />
              <line x1={plot.earthX} y1="-135" x2={plot.earthX} y2="135" stroke="var(--border)" strokeDasharray="3 3" />
              <polyline points={plot.path} fill="none" stroke={active.color} strokeWidth="2" />
              <circle cx={plot.earthX} cy={plot.earthY} r={plot.earthR} fill="var(--surface-strong)" stroke="var(--blue)" strokeWidth="1.4" />
              <text x={plot.earthX} y={plot.earthY + 3} fontSize="8" textAnchor="middle" fill="var(--blue)">Earth</text>
              {showApsides && (
                <>
                  <circle cx={plot.perigee[0]} cy={plot.perigee[1]} r="3.5" fill="#0284c7" />
                  <text x={plot.perigee[0] + 5} y={plot.perigee[1] - 4} fontSize="8.5" fill="#0284c7">P</text>
                  <circle cx={plot.apogee[0]} cy={plot.apogee[1]} r="3.5" fill="var(--text-muted)" />
                  <text x={plot.apogee[0] - 11} y={plot.apogee[1] - 4} fontSize="8.5" fill="var(--text-muted)">A</text>
                </>
              )}
              {showNodes && (
                <>
                  <circle cx={plot.asc[0]} cy={plot.asc[1]} r="3.2" fill="var(--green)" />
                  <text x={plot.asc[0] + 5} y={plot.asc[1] + 9} fontSize="8" fill="var(--green)">Ω</text>
                  <circle cx={plot.desc[0]} cy={plot.desc[1]} r="3.2" fill="var(--amber)" />
                  <text x={plot.desc[0] + 5} y={plot.desc[1] - 4} fontSize="8" fill="var(--amber)">☋</text>
                </>
              )}
              <line x1={plot.earthX} y1={plot.earthY} x2={plot.satX} y2={plot.satY} stroke="var(--text-muted)" strokeDasharray="2 2" strokeWidth="1" />
              <circle cx={plot.satX} cy={plot.satY} r="5.5" fill={active.color} stroke="var(--bg)" strokeWidth="1.6" data-testid="sat-marker-dot" />
            </svg>
          </div>

          {/* Interactive Polar Sky-Pass Radar (Zoom & Pan) */}
          <div className="sat-diagram-card">
            <div className="section-head-inline">
              <h3>{fa ? 'رادار قطبی آسمان محلی' : 'Polar Sky-Pass Radar'}</h3>
              <div className="sat-diagram-tools">
                <span className={`sat-vis-pill${topo.aboveHorizon ? ' is-up' : ''}`} data-testid="sat-visibility-badge">
                  {topo.aboveHorizon ? (fa ? 'بالای افق' : 'Visible') : (fa ? 'زیر افق' : 'Below')}
                </span>
                <button type="button" className="sat-mini-btn" data-testid="sat-radar-zoom-in" aria-label={fa ? 'بزرگ‌نمایی رادار' : 'Zoom radar in'} onClick={() => radarZp.setZoom((z) => radarZp.clampZ(z * 1.25))}><ZoomIn size={12} aria-hidden="true" /></button>
                <button type="button" className="sat-mini-btn" data-testid="sat-radar-zoom-out" aria-label={fa ? 'کوچک‌نمایی رادار' : 'Zoom radar out'} onClick={() => radarZp.setZoom((z) => radarZp.clampZ(z / 1.25))}><ZoomOut size={12} aria-hidden="true" /></button>
                <button type="button" className="sat-mini-btn" data-testid="sat-radar-zoom-reset" aria-label={fa ? 'بازنشانی رادار' : 'Reset radar'} onClick={radarZp.reset}><RotateCcw size={12} aria-hidden="true" /></button>
              </div>
            </div>
            <svg
              viewBox={radarZp.viewBox}
              role="img"
              aria-label={fa ? 'رادار گذر ماهواره در آسمان محلی' : 'Polar sky-pass radar'}
              data-testid="sat-polar-radar"
              data-zoom={radarZp.zoom.toFixed(2)}
              direction="ltr"
              className="sat-svg-zoomable"
              onWheel={radarZp.onWheel}
              onPointerDown={radarZp.onPointerDown}
              onPointerMove={radarZp.onPointerMove}
              onPointerUp={radarZp.onPointerUp}
              onPointerCancel={radarZp.onPointerUp}
            >
              <circle cx="0" cy="0" r="116" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="1.2" />
              <circle cx="0" cy="0" r="77.3" fill="none" stroke="var(--border)" strokeDasharray="3 3" />
              <circle cx="0" cy="0" r="38.7" fill="none" stroke="var(--border)" strokeDasharray="3 3" />
              <line x1="-116" y1="0" x2="116" y2="0" stroke="var(--border)" strokeWidth="0.9" />
              <line x1="0" y1="-116" x2="0" y2="116" stroke="var(--border)" strokeWidth="0.9" />
              <text x="0" y="-124" fontSize="10" fontWeight="600" textAnchor="middle" fill="var(--text)">N</text>
              <text x="126" y="3" fontSize="10" fontWeight="600" textAnchor="middle" fill="var(--text)">E</text>
              <text x="0" y="132" fontSize="10" fontWeight="600" textAnchor="middle" fill="var(--text)">S</text>
              <text x="-126" y="3" fontSize="10" fontWeight="600" textAnchor="middle" fill="var(--text)">W</text>
              <text x="4" y="-42" fontSize="7.5" fill="var(--text-muted)">60°</text>
              <text x="4" y="-81" fontSize="7.5" fill="var(--text-muted)">30°</text>
              {radarTrackPath && <path d={radarTrackPath} fill="none" stroke={active.color} strokeWidth="2" strokeDasharray={topo.aboveHorizon ? undefined : '4 3'} />}
              {nextPass && (() => {
                const [ax, ay] = radarToXY(nextPass.aosAzimuthDeg, 0);
                const [mx, my] = radarToXY(nextPass.maxAzimuthDeg, nextPass.maxElevationDeg);
                const [lx, ly] = radarToXY(nextPass.losAzimuthDeg, 0);
                return (
                  <g>
                    <circle cx={ax} cy={ay} r="3.2" fill="var(--green)" />
                    <text x={ax + 5} y={ay - 3} fontSize="7.5" fill="var(--green)">AOS</text>
                    <circle cx={mx} cy={my} r="3.2" fill={active.color} />
                    <text x={mx + 5} y={my - 3} fontSize="7.5" fill="var(--text)">{`${nextPass.maxElevationDeg.toFixed(0)}°`}</text>
                    <circle cx={lx} cy={ly} r="3.2" fill="var(--amber)" />
                    <text x={lx + 5} y={ly + 9} fontSize="7.5" fill="var(--amber)">LOS</text>
                  </g>
                );
              })()}
              <circle
                cx={liveRadarX}
                cy={liveRadarY}
                r="5.5"
                fill={topo.aboveHorizon ? active.color : 'var(--text-muted)'}
                stroke="var(--bg)"
                strokeWidth="1.6"
                opacity={topo.aboveHorizon ? 1 : 0.45}
              />
            </svg>
          </div>
        </div>

        {/* Live KPI Readout Grid (2-decimal precision) */}
        <div className="satellites-readout-grid" data-testid="sat-analytical-readouts">
          <div className="satellites-readout-box">
            <span>{fa ? 'دورهٔ تناوب T' : 'Period T'}</span>
            <strong className="num" dir="ltr">{state.periodMin.toFixed(2)} min</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'سرعت لحظه‌ای v' : 'Speed v'}</span>
            <strong className="num" dir="ltr">{state.speedKmS.toFixed(2)} km/s</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'ارتفاع / سمت ناظر' : 'Elevation / Azimuth'}</span>
            <strong className="num" dir="ltr">h={topo.altitudeDeg.toFixed(2)}° · A={topo.azimuthDeg.toFixed(2)}°</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'فاصله مایل (ρ) / فاصله از سرسو' : 'Slant Range ρ / z'}</span>
            <strong className="num" dir="ltr">{topo.slantRangeKm.toFixed(2)} km · z={topo.zenithDistanceDeg.toFixed(2)}°</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'ارتفاع حضیض / اوج' : 'Perigee / Apogee Alt'}</span>
            <strong className="num" dir="ltr">{state.perigeeAltKm.toFixed(2)} / {state.apogeeAltKm.toFixed(2)} km</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'سرعت حضیض / اوج' : 'Speed v_p / v_a'}</span>
            <strong className="num" dir="ltr">{state.perigeeSpeedKmS.toFixed(2)} / {state.apogeeSpeedKmS.toFixed(2)} km/s</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'زیرماهواره (φ, λ)' : 'Sub-satellite (φ, λ)'}</span>
            <strong className="num" dir="ltr">{topo.subLatDeg.toFixed(2)}°, {topo.subLonDeg.toFixed(2)}°</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'پوشش زمین f / نیم‌زاویه ψ' : 'Coverage f / ψ'}</span>
            <strong className="num" dir="ltr">{(state.coverageFraction * 100).toFixed(2)}% · ψ={state.horizonHalfAngleDeg.toFixed(2)}°</strong>
          </div>
        </div>

        {/* Upcoming 24h Passes Table */}
        <div className="sat-passes-card" data-testid="sat-passes-table">
          <div className="section-head-inline">
            <h4>{fa ? 'گذرهای پیش‌رو در ۲۴ ساعت آینده (UTC)' : 'Upcoming 24h Passes (UTC)'}</h4>
            <span className="num" dir="ltr">{passes.length} {fa ? 'گذر' : passes.length === 1 ? 'pass' : 'passes'}</span>
          </div>
          {passes.length === 0 ? (
            <p className="note">{fa ? 'در ۲۴ ساعت آینده گذری بالای افق ناظر یافت نشد.' : 'No passes rise above the horizon in the next 24 hours.'}</p>
          ) : (
            <div className="sat-passes-scroll">
              <table className="sat-passes">
                <thead>
                  <tr>
                    <th>AOS</th>
                    <th>{fa ? 'اوج (El / Az)' : 'Max (El / Az)'}</th>
                    <th>LOS</th>
                    <th>{fa ? 'مدت' : 'Duration'}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {passes.map((ps, idx) => (
                    <tr key={`${ps.aosUtcMs}-${idx}`}>
                      <td className="num" dir="ltr">{fmtTimeUtc(ps.aosUtcMs)}</td>
                      <td className="num" dir="ltr">{`${ps.maxElevationDeg.toFixed(1)}° / ${ps.maxAzimuthDeg.toFixed(0)}°`}</td>
                      <td className="num" dir="ltr">{fmtTimeUtc(ps.losUtcMs)}</td>
                      <td className="num" dir="ltr">{fmtDuration(ps.durationS)}</td>
                      <td>
                        <button
                          type="button"
                          className="button button--small"
                          data-testid={`sat-jump-max-${idx}`}
                          onClick={() => useObserverStore.getState().setUtcMs(ps.maxUtcMs)}
                        >
                          {fa ? 'پرش به اوج' : 'Jump to Max'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Right Orbital Elements Control Sidebar (or Collapsible Overlay Drawer in Full Screen) */}
      {(!isFocus || fsDrawerOpen) && (
      <section className={`satellites-stage__card${isFocus ? ' sat-fs-drawer' : ''}`} data-testid={isFocus ? 'sat-fs-drawer' : 'sat-sidebar'} aria-label={fa ? 'کنترل‌های مداری' : 'Orbital controls'}>
        <div className="sat-drawer-head">
          <h3>{fa ? 'مدار و ظاهر' : isFocus ? 'Orbit & Style' : 'Keplerian Elements'}</h3>
          {isFocus && (
            <button type="button" className="icon-button" aria-label={fa ? 'بستن' : 'Close'} onClick={() => setFsDrawerOpen(false)}>
              <X size={13} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="sat-tool-editor__name-row">
          <input
            type="text"
            className="input sat-tool-editor__name"
            value={active.name}
            maxLength={40}
            aria-label={fa ? 'نام ماهواره' : 'Satellite name'}
            onChange={(ev) => set({ name: ev.target.value })}
          />
          <div className="sat-tool-editor__colors">
            {ORBITAL_PRESET_PALETTE.map((hex) => (
              <button
                key={hex}
                type="button"
                className={`sat-swatch${active.color.toLowerCase() === hex.toLowerCase() ? ' is-active' : ''}`}
                style={{ background: hex }}
                aria-label={hex}
                onClick={() => set({ color: hex })}
              />
            ))}
          </div>
        </div>

        <div className="field">
          <div className="sat-field-head">
            <span>{fa ? 'نیم‌قطر بزرگ a / ارتفاع h (km)' : 'Semi-major axis a / Altitude h (km)'}</span>
            <span className="sat-field-vals num" dir="ltr">
              <InlineEditableNumber
                value={active.semiMajorAxisKm}
                display={`${active.semiMajorAxisKm.toFixed(2)} km`}
                min={EARTH_RADIUS_EQ_KM + 100}
                max={250000}
                suffix="km"
                ariaLabel={fa ? 'نیم‌قطر بزرگ a (km)' : 'Semi-major axis a (km)'}
                testId="sat-view-a-val"
                onCommit={(val) => set({ semiMajorAxisKm: val, presetId: 'custom' })}
              />
              {' ('}
              <span>h&nbsp;</span>
              <InlineEditableNumber
                value={altKm}
                display={`${altKm.toFixed(1)}`}
                min={100}
                max={200000}
                suffix="km"
                ariaLabel={fa ? 'ارتفاع مدار h (km)' : 'Orbit altitude h (km)'}
                testId="sat-view-alt-val"
                onCommit={(val) => set({ semiMajorAxisKm: EARTH_RADIUS_EQ_KM + val, presetId: 'custom' })}
              />
              {' km)'}
            </span>
          </div>
          <input type="range" min="6550" max="42164" step="50" value={Math.min(42164, active.semiMajorAxisKm)} aria-label={fa ? 'نیم‌قطر بزرگ a' : 'Semi-major axis a'} onChange={(ev) => set({ semiMajorAxisKm: Number(ev.target.value), presetId: 'custom' })} data-testid="sat-view-a" />
        </div>
        <div className="field">
          <div className="sat-field-head">
            <span>{fa ? 'خروج از مرکز e' : 'Eccentricity e'}</span>
            <InlineEditableNumber
              value={active.eccentricity}
              display={active.eccentricity.toFixed(2)}
              min={0}
              max={MAX_KEPLER_ECCENTRICITY}
              ariaLabel={fa ? 'خروج از مرکز e' : 'Eccentricity e'}
              testId="sat-view-e-val"
              onCommit={(val) => set({ eccentricity: val, presetId: 'custom' })}
            />
          </div>
          <input type="range" min="0" max={MAX_KEPLER_ECCENTRICITY} step="0.01" value={active.eccentricity} aria-label={fa ? 'خروج از مرکز e' : 'Eccentricity e'} onChange={(ev) => set({ eccentricity: Number(ev.target.value), presetId: 'custom' })} data-testid="sat-view-e" />
        </div>
        <div className="field">
          <div className="sat-field-head">
            <span>{fa ? 'میل مداری i (°)' : 'Inclination i (°)'}</span>
            <InlineEditableNumber
              value={active.inclinationDeg}
              display={`${active.inclinationDeg.toFixed(2)}°`}
              min={0}
              max={180}
              suffix="°"
              ariaLabel={fa ? 'میل مداری i (°)' : 'Inclination i (°)'}
              testId="sat-view-i-val"
              onCommit={(val) => set({ inclinationDeg: val, presetId: 'custom' })}
            />
          </div>
          <input type="range" min="0" max="180" step="0.5" value={active.inclinationDeg} aria-label={fa ? 'میل مداری i (°)' : 'Inclination i (°)'} onChange={(ev) => set({ inclinationDeg: Number(ev.target.value), presetId: 'custom' })} data-testid="sat-view-i" />
        </div>
        <div className="field">
          <div className="sat-field-head">
            <span>{fa ? 'بعد گره صعودی Ω (°)' : 'RAAN Ω (°)'}</span>
            <span className="sat-field-vals num" dir="ltr">
              <InlineEditableNumber
                value={active.raanDeg}
                display={`${active.raanDeg.toFixed(2)}°`}
                min={0}
                max={360}
                suffix="°"
                wrap360
                ariaLabel={fa ? 'بعد گره صعودی Ω (°)' : 'RAAN Ω (°)'}
                testId="sat-view-raan-val"
                onCommit={(val) => set({ raanDeg: val, presetId: 'custom' })}
              />
              <small>{` (☋ ${wrapDeg360(active.raanDeg + 180).toFixed(0)}°)`}</small>
            </span>
          </div>
          <input type="range" min="0" max="360" step="1" value={active.raanDeg} aria-label={fa ? 'بعد گره صعودی Ω (°)' : 'RAAN Ω (°)'} onChange={(ev) => set({ raanDeg: Number(ev.target.value), presetId: 'custom' })} data-testid="sat-view-raan" />
        </div>
        <div className="field">
          <div className="sat-field-head">
            <span>{fa ? 'شناسه حضیض ω (°)' : 'Arg. of Periapsis ω (°)'}</span>
            <InlineEditableNumber
              value={active.argPeriapsisDeg}
              display={`${active.argPeriapsisDeg.toFixed(2)}°`}
              min={0}
              max={360}
              suffix="°"
              wrap360
              ariaLabel={fa ? 'شناسه حضیض ω (°)' : 'Arg. of Periapsis ω (°)'}
              testId="sat-view-omega-val"
              onCommit={(val) => set({ argPeriapsisDeg: val, presetId: 'custom' })}
            />
          </div>
          <input type="range" min="0" max="360" step="1" value={active.argPeriapsisDeg} aria-label={fa ? 'شناسه حضیض ω (°)' : 'Arg. of Periapsis ω (°)'} onChange={(ev) => set({ argPeriapsisDeg: Number(ev.target.value), presetId: 'custom' })} data-testid="sat-view-omega" />
        </div>
        <div className="field">
          <div className="sat-field-head">
            <span>{fa ? 'آنومالی میانگین M₀ (°)' : 'Mean Anomaly M₀ (°)'}</span>
            <span className="sat-field-vals num" dir="ltr">
              <InlineEditableNumber
                value={active.meanAnomalyAtEpochDeg}
                display={`${active.meanAnomalyAtEpochDeg.toFixed(2)}°`}
                min={0}
                max={360}
                suffix="°"
                wrap360
                ariaLabel={fa ? 'آنومالی میانگین M₀ (°)' : 'Mean Anomaly M₀ (°)'}
                testId="sat-view-m0-val"
                onCommit={(val) => set({ meanAnomalyAtEpochDeg: val })}
              />
              <small>{` (ν ${((state.trueAnomalyRad * 180) / Math.PI).toFixed(2)}°)`}</small>
            </span>
          </div>
          <input type="range" min="0" max="360" step="1" value={active.meanAnomalyAtEpochDeg} aria-label={fa ? 'آنومالی میانگین M₀ (°)' : 'Mean Anomaly M₀ (°)'} onChange={(ev) => set({ meanAnomalyAtEpochDeg: Number(ev.target.value) })} data-testid="sat-view-theta" />
        </div>

        <label className="check-row">
          <input type="checkbox" checked={showOnSphere} onChange={(ev) => satStore.setShowOnSphere(ev.target.checked)} data-testid="sat-show-on-sphere" />
          <span>{fa ? 'نمایش روی کرهٔ سماوی سه‌بعدی' : 'Show orbit & nodes on 3D sphere'}</span>
        </label>
        <label className="check-row">
          <input type="checkbox" checked={active.showMarkers} onChange={() => satStore.toggleMarkers(active.id)} data-testid="sat-view-markers" />
          <span>{fa ? 'نشانگرهای Ω / ☋ / P / A' : 'Show markers (Ω / ☋ / P / A)'}</span>
        </label>
        <label className="check-row">
          <input type="checkbox" checked={active.showSightline} onChange={() => satStore.toggleSightline(active.id)} data-testid="sat-view-sightline" />
          <span>{fa ? 'خط ناظر به ماهواره' : 'Observer → Satellite line'}</span>
        </label>
        <label className="check-row">
          <input type="checkbox" checked={active.j2Precession} onChange={(ev) => set({ j2Precession: ev.target.checked })} data-testid="sat-view-j2" />
          <span>{fa ? 'تقدیمی سکولار J₂' : 'J₂ secular precession'}</span>
        </label>
        <div className="sat-vis-toggles">
          <label className="check-row">
            <input type="checkbox" checked={showNodes} data-testid="sat-toggle-nodes" onChange={(e) => setShowNodes(e.target.checked)} />
            <span>{fa ? 'گره‌ها (Ω / ☋)' : 'Nodes (Ω / ☋)'}</span>
          </label>
          <label className="check-row">
            <input type="checkbox" checked={showApsides} data-testid="sat-toggle-apsides" onChange={(e) => setShowApsides(e.target.checked)} />
            <span>{fa ? 'حضیض و اوج (P / A)' : 'Apsides (P / A)'}</span>
          </label>
          <label className="check-row">
            <input type="checkbox" checked={showGroundTrackInfo} data-testid="sat-toggle-track" onChange={(e) => setShowGroundTrackInfo(e.target.checked)} />
            <span>{fa ? 'مختصات زیرماهواره' : 'Sub-satellite readout'}</span>
          </label>
        </div>

        <div className="sat-studio__actions">
          <button
            type="button"
            className="button button--small"
            data-testid="sat-view-anchor"
            onClick={() => {
              satStore.updateSatellite(active.id, { visible: true });
              useConstructionStore.getState().addSatelliteLinkedPoint(active.id, active.name.split(' ')[0] || 'Sat');
            }}
          >
            <Anchor size={13} aria-hidden="true" />
            <span>{fa ? 'مهار نقطه زنده' : 'Anchor live point'}</span>
          </button>
          <button
            type="button"
            className="button button--small"
            aria-pressed={active.visible}
            onClick={() => satStore.toggleVisible(active.id)}
          >
            {active.visible ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
            <span>{active.visible ? (fa ? 'قابل رؤیت' : 'Shown') : (fa ? 'مخفی' : 'Hidden')}</span>
          </button>
        </div>

        <button
          type="button"
          className="button button--small button--primary"
          data-testid="sat-view-play"
          onClick={() => satStore.setPlaying(!playing)}
        >
          {playing ? <Pause size={14} strokeWidth={1.75} aria-hidden="true" /> : <Play size={14} strokeWidth={1.75} aria-hidden="true" />}
          <span>{playing ? (fa ? 'توقف' : 'Pause') : (fa ? 'پخش حرکت' : 'Play orbit')}</span>
        </button>
      </section>
      )}
      </div>

      {/* Full-Screen Live Astronomical Telemetry Strip + Compact Pass Scrubber */}
      {isFocus && (
        <div className="sat-fs-telemetry num" dir="ltr" data-testid="sat-fs-telemetry">
          {showGroundTrackInfo && (
            <span>{`φ ${topo.subLatDeg.toFixed(2)}° · λ ${topo.subLonDeg.toFixed(2)}°`}</span>
          )}
          <span>{`Alt ${topo.altitudeDeg.toFixed(1)}° · Az ${topo.azimuthDeg.toFixed(0)}°`}</span>
          <span>{`ρ ${topo.slantRangeKm.toFixed(0)} km`}</span>
          <span>{`v ${state.speedKmS.toFixed(2)} km/s`}</span>
          {nextPass && (
            <span>{`Next ${fmtTimeUtc(nextPass.aosUtcMs)} → ${nextPass.maxElevationDeg.toFixed(0)}° → ${fmtTimeUtc(nextPass.losUtcMs)}`}</span>
          )}
          <input
            type="range"
            min={-0.5}
            max={0.5}
            step={0.005}
            value={scrubberVal}
            aria-label={fa ? 'اسکرب زمان گذر' : 'Orbit phase time scrubber'}
            data-testid="sat-fs-scrubber"
            className="sat-fs-scrubber"
            onChange={(e) => useObserverStore.getState().setUtcMs(baseEpochMs + Number(e.target.value) * periodMs)}
          />
          <button
            type="button"
            className="sat-mini-btn"
            aria-pressed={playing}
            aria-label={playing ? (fa ? 'توقف' : 'Pause') : (fa ? 'پخش' : 'Play')}
            onClick={() => satStore.setPlaying(!playing)}
          >
            {playing ? <Pause size={12} aria-hidden="true" /> : <Play size={12} aria-hidden="true" />}
          </button>
        </div>
      )}
    </div>
  );
}
