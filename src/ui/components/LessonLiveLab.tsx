import { useMemo } from 'react';
import { epochFromPrecessionAngleDeg, precessedNorthPoleEqj, precessionAngleDegFromEpoch } from '../../core/coordinates/precession';
import { buildPzxTriangleModel } from '../../core/coordinates/olympiadOverlays';
import { computeAnalyticalSatellite, satelliteTopocentricFromEci } from '../../core/geometry/satellites';
import { eqjToEqdMatrix } from '../../adapters/astronomyEngine';
import { useAnalyticalSatelliteStore } from '../../state/analyticalSatelliteStore';
import { currentConstruction, useConstructionStore } from '../../state/constructionStore';
import { useEphemerisStore } from '../../state/ephemerisStore';
import { useObserverStore } from '../../state/observerStore';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { useI18n } from '../i18n/useI18n';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

/** Real-time interactive numerical verification widget rendered inside Teaching mode (Stage P27 §5). */
export function LessonLiveLab({ topicId }: { topicId: string }) {
  const { language } = useI18n();
  const fa = language === 'fa';

  const history = useConstructionStore((s) => s.history);
  const transient = useConstructionStore((s) => s.transient);
  const evaluation = useConstructionStore((s) => s.evaluation);
  const frames = useObserverStore((s) => s.frames);
  const bodies = useObserverStore((s) => s.bodies);
  const site = useObserverStore((s) => s.site);
  const utcMs = useObserverStore((s) => s.utcMs);
  const origin = useEphemerisStore((s) => s.origin);
  const precessionEpochYear = useOlympiadOverlayStore((s) => s.precessionEpochYear);
  const pzxTarget = useOlympiadOverlayStore((s) => s.pzxTarget);
  const sat = useAnalyticalSatelliteStore();

  const activeTri = useMemo(() => {
    const c = currentConstruction({ history, transient });
    const triObj = Object.values(c.objects).find((obj) => obj.kind === 'triangle');
    if (triObj) {
      const ev = evaluation[triObj.id];
      if (ev && ev.status === 'ok' && ev.kind === 'triangle') {
        return { sides: ev.triangle.sides, angles: ev.triangle.angles };
      }
    }
    return {
      sides: [Math.PI / 2, Math.PI / 2, Math.PI / 2] as const,
      angles: [Math.PI / 2, Math.PI / 2, Math.PI / 2] as const,
    };
  }, [history, transient, evaluation]);

  if (topicId === 'topic-01-trig-proofs') {
    const [a, b, c] = activeTri.sides;
    const [A] = activeTri.angles;
    const lhs = Math.cos(a);
    const rhs = Math.cos(b) * Math.cos(c) + Math.sin(b) * Math.sin(c) * Math.cos(A);
    return (
      <div className="lesson-live-lab" data-testid="lesson-live-verification">
        <strong>{fa ? 'راستی‌آزمایی زندهٔ قانون کسینوس‌ها' : 'Live Cosine Law Check'}</strong>
        <span className="num" dir="ltr">
          {`cos(${(a * RAD).toFixed(1)}°) = ${lhs.toFixed(4)} · RHS = ${rhs.toFixed(4)} · |Δ| = ${Math.abs(lhs - rhs).toExponential(1)}`}
        </span>
        <small>{fa ? 'برای بررسی مقادیر جدید، رأس‌های مثلث را روی کره بکشید.' : 'Drag triangle vertices on the sphere to verify live.'}</small>
      </div>
    );
  }

  if (topicId === 'topic-02-polar-triangle') {
    const [A, B, C] = activeTri.angles;
    return (
      <div className="lesson-live-lab" data-testid="lesson-live-verification">
        <strong>{fa ? 'دوگانگی زندهٔ مثلث قطبی' : 'Live Polar Duality (Smart §11)'}</strong>
        <span className="num" dir="ltr">
          {`a′=${(180 - A * RAD).toFixed(1)}° · b′=${(180 - B * RAD).toFixed(1)}° · c′=${(180 - C * RAD).toFixed(1)}°`}
        </span>
      </div>
    );
  }

  if (topicId === 'topic-03-pzx') {
    const model = buildPzxTriangleModel(frames, eqjToEqdMatrix(utcMs), bodies[pzxTarget][origin].direction, site.latitudeDeg, site.heightM, 0);
    return (
      <div className="lesson-live-lab" data-testid="lesson-live-verification">
        <strong>{fa ? 'مثلث زندهٔ P–Z–X' : 'Live P–Z–X Triangle'}</strong>
        <span className="num" dir="ltr">
          {`φ=${model.phiDeg.toFixed(1)}° · δ=${model.decDeg.toFixed(1)}° · h=${model.altitudeDeg.toFixed(1)}° · A=${model.azimuthDeg?.toFixed(1) ?? '—'}°`}
        </span>
        <small>{fa ? 'نقطهٔ Z را روی کره بکشید تا عرض جغرافیایی φ و افق زنده تغییر کند.' : 'Drag Z on the sphere to shift latitude φ and horizon live.'}</small>
      </div>
    );
  }

  if (topicId === 'topic-07-area-precession') {
    const pole = precessedNorthPoleEqj(precessionEpochYear);
    const angle = precessionAngleDegFromEpoch(precessionEpochYear);
    return (
      <div className="lesson-live-lab" data-testid="lesson-live-verification">
        <strong>{fa ? 'لغزش زندهٔ محور قطب (۲۵٬۷۷۲ سال)' : 'Interactive Precession Scrubber'}</strong>
        <label className="field-inline">
          <span className="num" dir="ltr">{`${Math.round(precessionEpochYear)} CE`}</span>
          <input
            type="range"
            min={-13000}
            max={15000}
            step={100}
            data-testid="lesson-precession-slider"
            value={precessionEpochYear}
            onChange={(e) => {
              const ov = useOlympiadOverlayStore.getState();
              ov.setShowPrecessionCone(true);
              ov.setPrecessionEpochYear(Number(e.target.value));
            }}
          />
        </label>
        <label className="field-inline">
          <span className="num" dir="ltr">{`Δλ ${angle.toFixed(0)}°`}</span>
          <input
            type="range"
            min={-210}
            max={182}
            step={1}
            data-testid="lesson-precession-angle"
            value={Math.round(angle)}
            onChange={(e) => {
              const ov = useOlympiadOverlayStore.getState();
              ov.setShowPrecessionCone(true);
              ov.setPrecessionEpochYear(epochFromPrecessionAngleDeg(Number(e.target.value)));
            }}
          />
        </label>
        <span className="num" dir="ltr">
          {`P: α=${pole.raDeg.toFixed(1)}° · δ=${pole.decDeg.toFixed(1)}° · ${pole.nearestPoleStar}`}
        </span>
      </div>
    );
  }

  if (topicId === 'topic-08-satellites' || topicId === 'topic-12-kepler-visibility') {
    const s = computeAnalyticalSatellite(sat);
    const topo = satelliteTopocentricFromEci(s.eciKm, site.latitudeDeg, site.longitudeDeg, frames.sidereal.gastHours * 15);
    return (
      <div className="lesson-live-lab" data-testid="lesson-live-verification">
        <strong>{fa ? 'مدار زندهٔ ماهواره روی کره' : 'Live 3D Satellite Orbit'}</strong>
        <label className="field-inline">
          <span className="num" dir="ltr">{`Ω ${sat.raanDeg.toFixed(0)}°`}</span>
          <input type="range" min={0} max={360} step={1} value={sat.raanDeg} onChange={(e) => sat.setParam({ raanDeg: Number(e.target.value) })} />
        </label>
        <label className="field-inline">
          <span className="num" dir="ltr">{`i ${sat.iDeg.toFixed(0)}°`}</span>
          <input type="range" min={0} max={180} step={1} value={sat.iDeg} onChange={(e) => sat.setParam({ iDeg: Number(e.target.value) })} />
        </label>
        <span className="num" dir="ltr">
          {`T=${s.periodMin.toFixed(1)} min · f=${(s.coverageFraction * 100).toFixed(1)}% · h=${topo.altitudeDeg.toFixed(1)}°`}
        </span>
      </div>
    );
  }

  if (topicId === 'topic-09-spherical-area') {
    const [A, B, C] = activeTri.angles;
    const excessRad = Math.max(0, A + B + C - Math.PI);
    const pct = (excessRad / (4 * Math.PI)) * 100;
    return (
      <div className="lesson-live-lab" data-testid="lesson-live-verification">
        <strong>{fa ? 'محاسبهٔ زندهٔ مازاد کروی (ژیرارد)' : 'Live Girard Excess & Solid Angle'}</strong>
        <span className="num" dir="ltr">
          {`E = ${(excessRad * RAD).toFixed(2)}° · Ω = ${excessRad.toFixed(4)} sr · ${pct.toFixed(2)}% of sky`}
        </span>
      </div>
    );
  }

  if (topicId === 'topic-10-projections') {
    const lat = Math.max(-80, Math.min(80, site.latitudeDeg));
    const sec2 = 1 / Math.cos(lat * DEG) ** 2;
    return (
      <div className="lesson-live-lab" data-testid="lesson-live-verification">
        <strong>{fa ? 'اعوجاج زندهٔ مرکاتور در عرض ناظر' : 'Live Mercator Area Distortion at Site'}</strong>
        <span className="num" dir="ltr">
          {`φ = ${lat.toFixed(2)}° · sec²φ = ${sec2.toFixed(2)}× apparent area`}
        </span>
      </div>
    );
  }

  if (topicId === 'topic-11-sundial-conics') {
    const phi = site.latitudeDeg;
    return (
      <div className="lesson-live-lab" data-testid="lesson-live-verification">
        <strong>{fa ? 'پارامتر زندهٔ ساعت آفتابی در عرض ناظر' : 'Live Sundial Parameters at Site'}</strong>
        <span className="num" dir="ltr">
          {`Polar tilt = ${Math.abs(phi).toFixed(2)}° · e(δ=±23.44°) = ${(Math.abs(Math.cos(phi * DEG)) / Math.sin(23.44 * DEG)).toFixed(3)}`}
        </span>
      </div>
    );
  }

  void DEG;
  return null;
}
