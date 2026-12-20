import { useEffect, useMemo } from 'react';
import { Pause, Play } from 'lucide-react';
import {
  SAT_EARTH_RADIUS_KM,
  computeAnalyticalSatellite,
  satelliteTopocentricFromEci,
} from '../../core/geometry/satellites';
import { useAnalyticalSatelliteStore } from '../../state/analyticalSatelliteStore';
import { useObserverStore } from '../../state/observerStore';
import { useI18n } from '../i18n/useI18n';

/**
 * Dedicated Satellites Workbench (Stage P25 Part 3.2):
 * Pure analytical Keplerian controls (`a`, `e`, `i`, `Ω`, `θ` with play/pause),
 * equatorial-plane orbital diagram showing Ascending/Descending nodes, and live tabular readouts.
 */
export function SatellitesView() {
  const { language } = useI18n();
  const fa = language === 'fa';
  const aKm = useAnalyticalSatelliteStore((s) => s.aKm);
  const e = useAnalyticalSatelliteStore((s) => s.e);
  const iDeg = useAnalyticalSatelliteStore((s) => s.iDeg);
  const raanDeg = useAnalyticalSatelliteStore((s) => s.raanDeg);
  const argLatDeg = useAnalyticalSatelliteStore((s) => s.argLatDeg);
  const playing = useAnalyticalSatelliteStore((s) => s.playing);
  const showOnSphere = useAnalyticalSatelliteStore((s) => s.showOnSphere);
  const setParam = useAnalyticalSatelliteStore((s) => s.setParam);
  const setPlaying = useAnalyticalSatelliteStore((s) => s.setPlaying);
  const setShowOnSphere = useAnalyticalSatelliteStore((s) => s.setShowOnSphere);

  const site = useObserverStore((s) => s.site);
  const frames = useObserverStore((s) => s.frames);
  const gmstDeg = frames.sidereal.gastHours * 15;

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - last) / 1000);
      last = now;
      const cur = useAnalyticalSatelliteStore.getState();
      cur.setParam({ argLatDeg: (cur.argLatDeg + dtSec * 36) % 360 });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const state = useMemo(
    () => computeAnalyticalSatellite({ aKm, e, iDeg, raanDeg, argLatDeg }),
    [aKm, e, iDeg, raanDeg, argLatDeg],
  );
  const topo = useMemo(
    () => satelliteTopocentricFromEci(state.eciKm, site.latitudeDeg, site.longitudeDeg, gmstDeg),
    [state.eciKm, site.latitudeDeg, site.longitudeDeg, gmstDeg],
  );

  // Equatorial XY orbit projection for the clean monochrome SVG diagram.
  const plot = useMemo(() => {
    const pts: string[] = [];
    let maxR = SAT_EARTH_RADIUS_KM;
    const raw: [number, number][] = [];
    for (let k = 0; k <= 96; k += 1) {
      const u = (k / 96) * 360;
      const s = computeAnalyticalSatellite({ aKm, e, iDeg, raanDeg, argLatDeg: u });
      raw.push([s.eciKm[0], s.eciKm[1]]);
      const r = Math.hypot(s.eciKm[0], s.eciKm[1]);
      if (r > maxR) maxR = r;
    }
    const scale = 135 / Math.max(maxR * 1.12, state.apogeeRadiusKm * 1.12);
    for (const [x, y] of raw) pts.push(`${(x * scale).toFixed(1)},${(-y * scale).toFixed(1)}`);
    const ascRad = (state.ascendingNodeDeg * Math.PI) / 180;
    const descRad = (state.descendingNodeDeg * Math.PI) / 180;
    const ascR = computeAnalyticalSatellite({ aKm, e, iDeg, raanDeg, argLatDeg: 0 }).radiusKm * scale;
    const descR = computeAnalyticalSatellite({ aKm, e, iDeg, raanDeg, argLatDeg: 180 }).radiusKm * scale;
    return {
      scale,
      path: pts.join(' '),
      earthR: SAT_EARTH_RADIUS_KM * scale,
      satX: state.eciKm[0] * scale,
      satY: -state.eciKm[1] * scale,
      ascX: Math.cos(ascRad) * ascR,
      ascY: -Math.sin(ascRad) * ascR,
      descX: Math.cos(descRad) * descR,
      descY: -Math.sin(descRad) * descR,
    };
  }, [aKm, e, iDeg, raanDeg, state]);

  return (
    <div className="satellites-stage" data-testid="satellites-view">
      <div className="satellites-stage__canvas">
        <div className="section-head-inline">
          <h3>{fa ? 'هندسهٔ مداری ماهواره (صفحهٔ استوایی XY)' : 'Satellite Orbit Geometry (Equatorial XY)'}</h3>
          <span className="learning-badge" data-testid="sat-orbit-sense">
            {state.orbitSense === 'prograde'
              ? fa ? 'پیشرو (شرق‌گرد)' : 'Prograde'
              : state.orbitSense === 'retrograde'
                ? fa ? 'پسرو (غرب‌گرد)' : 'Retrograde'
                : fa ? 'قطبی' : 'Polar'}
          </span>
        </div>
        <svg viewBox="-165 -165 330 330" role="img" aria-label={fa ? 'نمودار مدار ماهواره' : 'Satellite orbital diagram'} data-testid="sat-diagram-svg" direction="ltr">
          <line x1="-155" y1="0" x2="155" y2="0" stroke="var(--border)" strokeDasharray="3 3" />
          <line x1="0" y1="-155" x2="0" y2="155" stroke="var(--border)" strokeDasharray="3 3" />
          <text x="148" y="-5" fontSize="9" fill="var(--text-muted)">♈ X</text>
          <text x="5" y="-145" fontSize="9" fill="var(--text-muted)">Y</text>
          <circle cx="0" cy="0" r={plot.earthR} fill="var(--surface-strong)" stroke="var(--blue)" strokeWidth="1.4" />
          <text x="0" y="3" fontSize="9" textAnchor="middle" fill="var(--blue)">Earth</text>
          <polyline points={plot.path} fill="none" stroke="var(--violet)" strokeWidth="1.8" />
          <circle cx={plot.ascX} cy={plot.ascY} r="4" fill="var(--green)" />
          <text x={plot.ascX + 6} y={plot.ascY - 5} fontSize="8.5" fill="var(--green)">☊ Ω</text>
          <circle cx={plot.descX} cy={plot.descY} r="4" fill="var(--amber)" />
          <text x={plot.descX + 6} y={plot.descY + 10} fontSize="8.5" fill="var(--amber)">☋ Ω+180°</text>
          <line x1="0" y1="0" x2={plot.satX} y2={plot.satY} stroke="var(--text-muted)" strokeDasharray="2 2" strokeWidth="1" />
          <circle cx={plot.satX} cy={plot.satY} r="5.5" fill="var(--accent)" stroke="var(--bg)" strokeWidth="1.5" data-testid="sat-marker-dot" />
        </svg>

        <div className="satellites-readout-grid" data-testid="sat-analytical-readouts">
          <div className="satellites-readout-box">
            <span>{fa ? 'دورهٔ تناوب T' : 'Period T'}</span>
            <strong className="num" dir="ltr">{state.periodMin.toFixed(1)} min</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'فاصلهٔ مرکزی r' : 'Radius r'}</span>
            <strong className="num" dir="ltr">{state.radiusKm.toFixed(0)} km ({(state.radiusKm / SAT_EARTH_RADIUS_KM).toFixed(2)} R_E)</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'حضیض / اوج' : 'Perigee / Apogee'}</span>
            <strong className="num" dir="ltr">{state.perigeeRadiusKm.toFixed(0)} / {state.apogeeRadiusKm.toFixed(0)} km</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'کلاهک پوشش زمین f' : 'Earth coverage f'}</span>
            <strong className="num" dir="ltr">{(state.coverageFraction * 100).toFixed(2)}% (ψ={state.horizonHalfAngleDeg.toFixed(1)}°)</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'بردار ECI (km)' : 'ECI (km)'}</span>
            <strong className="num" dir="ltr">{state.eciKm.map((v) => v.toFixed(0)).join(', ')}</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'بعد و میل زمین‌مرکزی' : 'Geocentric α, δ'}</span>
            <strong className="num" dir="ltr">α={state.raDeg.toFixed(2)}° · δ={state.decDeg.toFixed(2)}°</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'ارتفاع / سمت ناظر' : 'Observer h / A'}</span>
            <strong className="num" dir="ltr">h={topo.altitudeDeg.toFixed(1)}° · A={topo.azimuthDeg.toFixed(1)}°</strong>
          </div>
          <div className="satellites-readout-box">
            <span>{fa ? 'وضعیت رؤیت' : 'Visibility'}</span>
            <strong data-testid="sat-visibility-badge">{topo.visible ? (fa ? 'بالای افق' : 'Visible') : (fa ? 'زیر افق' : 'Below horizon')}</strong>
          </div>
        </div>
      </div>

      <section className="satellites-stage__card" aria-label={fa ? 'کنترل‌های مداری' : 'Orbital controls'}>
        <h3>{fa ? 'عناصر مداری کپلری' : 'Keplerian Elements'}</h3>
        <label className="field">
          <span>{fa ? 'نیم‌قطر بزرگ a (km)' : 'Semi-major axis a (km)'}</span>
          <input type="range" min="6550" max="42164" step="50" value={aKm} onChange={(ev) => setParam({ aKm: Number(ev.target.value) })} data-testid="sat-view-a" />
          <bdi dir="ltr" className="num">{aKm.toFixed(0)} km (alt {(aKm - SAT_EARTH_RADIUS_KM).toFixed(0)} km)</bdi>
        </label>
        <label className="field">
          <span>{fa ? 'خروج از مرکز e' : 'Eccentricity e'}</span>
          <input type="range" min="0" max="0.75" step="0.01" value={e} onChange={(ev) => setParam({ e: Number(ev.target.value) })} data-testid="sat-view-e" />
          <bdi dir="ltr" className="num">{e.toFixed(2)}</bdi>
        </label>
        <label className="field">
          <span>{fa ? 'میل مداری i (°)' : 'Inclination i (°)'}</span>
          <input type="range" min="0" max="180" step="0.5" value={iDeg} onChange={(ev) => setParam({ iDeg: Number(ev.target.value) })} data-testid="sat-view-i" />
          <bdi dir="ltr" className="num">{iDeg.toFixed(1)}°</bdi>
        </label>
        <label className="field">
          <span>{fa ? 'بعد گره صعودی Ω (°)' : 'RAAN Ω (°)'}</span>
          <input type="range" min="0" max="360" step="1" value={raanDeg} onChange={(ev) => setParam({ raanDeg: Number(ev.target.value) })} data-testid="sat-view-raan" />
          <bdi dir="ltr" className="num">{raanDeg.toFixed(0)}° (☋ {((raanDeg + 180) % 360).toFixed(0)}°)</bdi>
        </label>
        <label className="field">
          <span>{fa ? 'زاویه مداری θ (°)' : 'Orbital angle θ (°)'}</span>
          <input type="range" min="0" max="360" step="1" value={argLatDeg} onChange={(ev) => setParam({ argLatDeg: Number(ev.target.value) })} data-testid="sat-view-theta" />
          <bdi dir="ltr" className="num">{argLatDeg.toFixed(0)}°</bdi>
        </label>
        <label className="check-row">
          <input type="checkbox" checked={showOnSphere} onChange={(ev) => setShowOnSphere(ev.target.checked)} data-testid="sat-show-on-sphere" />
          <span>{fa ? 'نمایش روی کرهٔ سماوی سه‌بعدی' : 'Show orbit & nodes on 3D sphere'}</span>
        </label>
        <button
          type="button"
          className="button button--small button--primary"
          data-testid="sat-view-play"
          onClick={() => setPlaying(!playing)}
        >
          {playing ? <Pause size={14} strokeWidth={1.75} aria-hidden="true" /> : <Play size={14} strokeWidth={1.75} aria-hidden="true" />}
          <span>{playing ? (fa ? 'توقف' : 'Pause') : (fa ? 'پخش حرکت' : 'Play orbit')}</span>
        </button>
      </section>
    </div>
  );
}
