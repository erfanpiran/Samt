import { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardPlus, Download, FlaskConical, Play } from 'lucide-react';
import {
  computeAnalemmaticDial,
  computeConicSummary,
  computeGnomonExtrema,
  computeHorizonDip,
  evaluateGnomon,
  solveHeightForDipArcmin,
  solveLatitudeFromPrimeVertical,
  zoneTimeToSolarHourAngleHours,
} from '../../core/astronomy/gnomon';
import { EARTH_RADIUS_EQ_KM, SIDEREAL_DAY_S, propagateKepler } from '../../core/orbital/kepler';
import { useLabStore } from '../../state/labStore';
import { saveCsvFile } from '../exportCsv';
import { useI18n } from '../i18n/useI18n';
import { Gnomon3dCanvas } from './Gnomon3dCanvas';

type LabId = 'solstice-gnomon' | 'conic-analemmatic' | 'horizon-dip' | 'noon-pv-eot' | 'kepler-coverage';

interface MeasurementRow {
  readonly id: number;
  readonly lab: string;
  readonly label: string;
  readonly value: string;
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

const LAB_META: Readonly<
  Record<
    LabId,
    {
      readonly titleEn: string;
      readonly titleFa: string;
      readonly problems: string;
      readonly objEn: string;
      readonly objFa: string;
      readonly formula: string;
      readonly questionEn: string;
      readonly questionFa: string;
      readonly answer: number;
      readonly tolerance: number;
      readonly unit: string;
    }
  >
> = {
  'solstice-gnomon': {
    titleEn: 'Solstice & Midnight Sun Gnomon',
    titleFa: 'شاخص انقلابین و خورشید نیمه‌شب',
    problems: 'oly-13 · oly-14',
    objEn: 'Measure solar altitude h and shadow length L on Tehran Winter Solstice (3h before sunset), or derive φ and δ from Arctic Midnight Sun extrema.',
    objFa: 'ارتفاع خورشید h و طول سایه L را در انقلاب زمستانی تهران (۳ ساعت قبل از غروب) بسنجید یا φ و δ را از کمینه و بیشینه سایه قطبی بیابید.',
    formula: 'sin h = sin φ sin δ + cos φ cos δ cos H · L = H_rod · cot h · L_min = cot(90° − |φ−δ|)',
    questionEn: 'Shadow length L in Tehran (Winter Solstice, 3h before sunset, H = 1 m):',
    questionFa: 'طول سایه L در تهران (انقلاب زمستانی، ۳ ساعت قبل از غروب، H = 1 m):',
    answer: 2.083,
    tolerance: 0.02,
    unit: 'm',
  },
  'conic-analemmatic': {
    titleEn: 'Shadow Conic & Analemmatic Dial',
    titleFa: 'مقطع مخروطی سایه و ساعت آنالماتیک',
    problems: 'oly-15',
    objEn: 'Sweep latitude φ and declination δ to watch Hyperbola → Straight Line → Parabola → Ellipse transitions and verify analemmatic γ and gnomon shift z.',
    objFa: 'با تغییر عرض φ و میل δ، تبدیل هذلولی به خط راست، سهمی و بیضی را ببینید و زاویه γ و جابه‌جایی شاخص z را بررسی کنید.',
    formula: 'e = cos φ / |sin δ| · tan γ = tan(15°·t) / sin φ · z = M cos φ tan δ',
    questionEn: 'Shadow ellipse eccentricity e at φ = 83.5° N, δ = 23.5°:',
    questionFa: 'خروج از مرکز بیضی سایه در φ = 83.5° N و δ = 23.5°:',
    answer: 0.2839,
    tolerance: 0.005,
    unit: '',
  },
  'horizon-dip': {
    titleEn: 'Biruni Horizon Dip & Earth Radius',
    titleFa: 'انخفاض افق بیرونی و شعاع زمین',
    problems: 'oly-04',
    objEn: 'Explore the tangent sightline from an elevated tower or mountain above Earth’s curved surface and verify geometric horizon distance d and dip angle θ.',
    objFa: 'خط دید مماس از برج یا قله روی کره زمین را بررسی کنید و فاصله افق d و زاویه انخفاض θ را محاسبه نمایید.',
    formula: 'd = √(2Rh + h²) · cos θ = R / (R + h) · h = R(sec θ − 1)',
    questionEn: 'Horizon distance d from Milad Tower (h = 435 m):',
    questionFa: 'فاصله افق دید از برج میلاد (h = 435 m):',
    answer: 74.45,
    tolerance: 0.3,
    unit: 'km',
  },
  'noon-pv-eot': {
    titleEn: 'Solar Noon, Prime Vertical & EoT',
    titleFa: 'ظهر خورشیدی، قائم اول و معادله زمان',
    problems: 'oly-06 · oly-16',
    objEn: 'Scrub solar hour angle to catch minimum shadow L_min at solar noon, solve observer latitude from a Prime Vertical crossing, and convert Zone Time to HA_☉.',
    objFa: 'زاویه ساعتی خورشید را تا کمینه سایه ظهر جابه‌جا کنید، عرض جغرافیایی را از گذر قائم اول بیابید و ساعت رسمی را به HA_☉ تبدیل نمایید.',
    formula: 'sin δ = sin φ sin h_PV · AST = UTC + λ/15 + EoT/60 · HA_☉ = AST − 12h',
    questionEn: 'Observer latitude φ when June solstice Sun (δ=23.44°) crosses Prime Vertical at h=25°:',
    questionFa: 'عرض جغرافیایی φ هنگام گذر خورشید انقلاب تابستانی (δ=23.44°) از قائم اول در h=25°:',
    answer: 70.26,
    tolerance: 0.15,
    unit: '°',
  },
  'kepler-coverage': {
    titleEn: 'Keplerian Pass & GEO Coverage',
    titleFa: 'گذر ماهواره کپلری و پوشش GEO',
    problems: 'oly-22 · oly-24',
    objEn: 'Reuse the Stage 3 Keplerian engine to measure Geostationary Earth coverage and retrograde equatorial 4 R_⊕ satellite pass duration over Karaj.',
    objFa: 'با موتور کپلری مرحله ۳، درصد پوشش زمین‌ثابت (GEO) و مدت گذر ماهواره پسرو استوایی 4 R_⊕ بر فراز کرج را اندازه بگیرید.',
    formula: 'f = ½(1 − R_E/r) · T = 2π√(a³/μ) · cos H_sat = (R_E/r) / cos φ',
    questionEn: 'Visible Earth surface fraction (%) of a GEO satellite (a = 42164 km):',
    questionFa: 'درصد سطح قابل مشاهده زمین از ماهواره زمین‌ثابت (a = 42164 km):',
    answer: 42.44,
    tolerance: 0.15,
    unit: '%',
  },
};

function solarAltAz(phiDeg: number, decDeg: number, hourAngleDeg: number): { altDeg: number; azDeg: number } {
  const phi = phiDeg * DEG;
  const dec = decDeg * DEG;
  const H = hourAngleDeg * DEG;
  const sinAlt = Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)));
  const altDeg = Math.asin(sinAlt) * RAD;
  const east = -Math.cos(dec) * Math.sin(H);
  const north = Math.cos(phi) * Math.sin(dec) - Math.sin(phi) * Math.cos(dec) * Math.cos(H);
  const azDeg = ((Math.atan2(east, north) * RAD) % 360 + 360) % 360;
  return { altDeg, azDeg };
}

/**
 * Hands-on 5-lab Olympiad Experimental Workbench (SAMT v1.1 Stage 4).
 * Embeds the live 3D Wooden Gnomon rig, Biruni SVG cross-section, and Stage 3 Keplerian engine.
 */
export function OlympiadExperimentsLab() {
  const { language } = useI18n();
  const fa = language === 'fa';
  const appTheme = useLabStore((s) => s.appTheme);

  const [activeLab, setActiveLab] = useState<LabId>('solstice-gnomon');

  // Shared interactive parameters for the 5 labs
  const [phiDeg, setPhiDeg] = useState(35.69);
  const [decDeg, setDecDeg] = useState(-23.44);
  const [hourAngleDeg, setHourAngleDeg] = useState(38);
  const [rodHeightM, setRodHeightM] = useState(1.0);
  const [majorAxisM, setMajorAxisM] = useState(1.999);

  // Lab 3: Biruni Horizon Dip
  const [towerHeightM, setTowerHeightM] = useState(435);

  // Lab 4: Prime Vertical & Zone Time
  const [pvAltDeg, setPvAltDeg] = useState(25);
  const [zoneTimeH, setZoneTimeH] = useState(8 + 46 / 60 + 22 / 3600);
  const [zoneOffsetH, setZoneOffsetH] = useState(11);
  const [lonEastDeg, setLonEastDeg] = useState(163.2333);
  const [eotMin, setEotMin] = useState(-10.5);

  // Lab 5: Keplerian Satellite Coverage & Retrograde Pass
  const [satRadiusRe, setSatRadiusRe] = useState(42164 / EARTH_RADIUS_EQ_KM);
  const [obsLatSat, setObsLatSat] = useState(35.8);
  const [satRetro, setSatRetro] = useState(false);

  // Experiment log & answer check
  const [log, setLog] = useState<MeasurementRow[]>([]);
  const [answerText, setAnswerText] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const meta = LAB_META[activeLab];
  const sun = useMemo(() => solarAltAz(phiDeg, decDeg, hourAngleDeg), [phiDeg, decDeg, hourAngleDeg]);
  const gnomonEval = useMemo(
    () => evaluateGnomon({ latitudeDeg: phiDeg, declinationDeg: decDeg, sunAltitudeDeg: sun.altDeg, sunAzimuthDeg: sun.azDeg, heightM: rodHeightM, styleMode: 'vertical', dialRadiusM: 6 }),
    [phiDeg, decDeg, sun.altDeg, sun.azDeg, rodHeightM],
  );
  const conic = useMemo(() => computeConicSummary(phiDeg, decDeg), [phiDeg, decDeg]);
  const extrema = useMemo(() => computeGnomonExtrema(phiDeg, decDeg, rodHeightM), [phiDeg, decDeg, rodHeightM]);
  const analemmatic = useMemo(() => computeAnalemmaticDial(phiDeg, decDeg, majorAxisM), [phiDeg, decDeg, majorAxisM]);
  const dip = useMemo(() => computeHorizonDip(towerHeightM), [towerHeightM]);
  const pvLat = useMemo(() => solveLatitudeFromPrimeVertical(decDeg, pvAltDeg), [decDeg, pvAltDeg]);
  const solarHaH = useMemo(() => zoneTimeToSolarHourAngleHours(zoneTimeH, zoneOffsetH, lonEastDeg, eotMin), [zoneTimeH, zoneOffsetH, lonEastDeg, eotMin]);

  const satMetrics = useMemo(() => {
    const aKm = Math.max(EARTH_RADIUS_EQ_KM + 150, satRadiusRe * EARTH_RADIUS_EQ_KM);
    const st = propagateKepler(
      {
        semiMajorAxisKm: aKm,
        eccentricity: 0,
        inclinationDeg: satRetro ? 180 : 0,
        raanDeg: 0,
        argPeriapsisDeg: 0,
        meanAnomalyAtEpochDeg: 0,
        epochMs: Date.UTC(2026, 5, 21, 12, 0, 0),
        j2Precession: false,
      },
      Date.UTC(2026, 5, 21, 12, 0, 0),
    );
    const cosH = Math.min(1, (EARTH_RADIUS_EQ_KM / aKm) / Math.max(0.01, Math.cos(obsLatSat * DEG)));
    const hSatDeg = (Math.acos(cosH) * 180) / Math.PI;
    const periodH = st.periodS / 3600;
    const earthDayH = SIDEREAL_DAY_S / 3600;
    // Synodic relative angular rate: retrograde adds Earth's sidereal rate; prograde subtracts
    const relRateDegH = 360 / periodH + (satRetro ? 360 / earthDayH : -360 / earthDayH);
    const passH = Math.abs(relRateDegH) > 1e-4 ? (2 * hSatDeg) / Math.abs(relRateDegH) : Number.POSITIVE_INFINITY;
    return { periodH, coveragePct: st.coverageFraction * 100, hSatDeg, passH, halfAngleDeg: st.horizonHalfAngleDeg };
  }, [satRadiusRe, obsLatSat, satRetro]);

  const loadPreset = (variant: 'primary' | 'secondary' = 'primary'): void => {
    setFeedback(null);
    if (activeLab === 'solstice-gnomon') {
      if (variant === 'primary') {
        setPhiDeg(35.69);
        setDecDeg(-23.44);
        const h0 = Math.acos(-Math.tan(35.69 * DEG) * Math.tan(-23.44 * DEG)) * RAD;
        setHourAngleDeg(Number((h0 - 45).toFixed(2)));
        setRodHeightM(1.0);
      } else {
        setPhiDeg(83.83);
        setDecDeg(15.63);
        setHourAngleDeg(0);
        setRodHeightM(1.0);
      }
    } else if (activeLab === 'conic-analemmatic') {
      if (variant === 'primary') {
        setPhiDeg(83.5);
        setDecDeg(23.5);
        setHourAngleDeg(30);
        setMajorAxisM(1.999);
      } else {
        setPhiDeg(35.69);
        setDecDeg(23.44);
        setHourAngleDeg(-45);
        setMajorAxisM(1.999);
      }
    } else if (activeLab === 'horizon-dip') {
      setTowerHeightM(variant === 'primary' ? 435 : Number(solveHeightForDipArcmin(34).toFixed(1)));
    } else if (activeLab === 'noon-pv-eot') {
      if (variant === 'primary') {
        setPhiDeg(70.26);
        setDecDeg(23.44);
        setPvAltDeg(25);
        setHourAngleDeg(0);
      } else {
        setZoneTimeH(8 + 46 / 60 + 22 / 3600);
        setZoneOffsetH(11);
        setLonEastDeg(163.2333);
        setEotMin(-10.5);
      }
    } else if (activeLab === 'kepler-coverage') {
      if (variant === 'primary') {
        setSatRadiusRe(42164 / EARTH_RADIUS_EQ_KM);
        setSatRetro(false);
        setObsLatSat(35.69);
      } else {
        setSatRadiusRe(4.0);
        setSatRetro(true);
        setObsLatSat(35.8);
      }
    }
  };

  const recordMeasurement = (): void => {
    let label = '';
    let value = '';
    if (activeLab === 'solstice-gnomon') {
      label = `φ=${phiDeg.toFixed(2)}°, δ=${decDeg.toFixed(2)}°, H=${hourAngleDeg.toFixed(1)}°`;
      value = `h=${sun.altDeg.toFixed(2)}°, L=${gnomonEval.shadowLengthM !== null && Number.isFinite(gnomonEval.shadowLengthM) ? gnomonEval.shadowLengthM.toFixed(3) : '—'} m`;
    } else if (activeLab === 'conic-analemmatic') {
      const h9 = analemmatic.hours.find((h) => h.hourOffset === -3);
      label = `φ=${phiDeg.toFixed(2)}°, δ=${decDeg.toFixed(2)}° (${conic.kind})`;
      value = `e=${Number.isFinite(conic.eccentricity) ? conic.eccentricity.toFixed(4) : '∞'}, γ9=${Math.abs(h9?.gammaDeg ?? 0).toFixed(2)}°, z=${analemmatic.gnomonShiftZM.toFixed(3)} m`;
    } else if (activeLab === 'horizon-dip') {
      label = `h=${towerHeightM.toFixed(1)} m`;
      value = `d=${dip.horizonDistanceKm.toFixed(2)} km, θ=${dip.dipArcmin.toFixed(2)}′`;
    } else if (activeLab === 'noon-pv-eot') {
      label = `δ=${decDeg.toFixed(2)}°, h_PV=${pvAltDeg.toFixed(1)}°`;
      value = `φ=${pvLat !== null ? pvLat.toFixed(2) : '—'}°, HA_☉=${solarHaH.toFixed(4)} h`;
    } else {
      label = `r=${satRadiusRe.toFixed(2)} R_E (${satRetro ? 'retro' : 'pro'})`;
      value = `T=${satMetrics.periodH.toFixed(3)} h, f=${satMetrics.coveragePct.toFixed(2)}%, pass=${Number.isFinite(satMetrics.passH) ? satMetrics.passH.toFixed(3) : '∞'} h`;
    }
    setLog((prev) => [{ id: prev.length + 1, lab: meta.titleEn, label, value }, ...prev]);
  };

  const checkAnswer = (): void => {
    const num = Number.parseFloat(answerText.trim());
    if (!Number.isFinite(num)) {
      setFeedback({ ok: false, msg: fa ? 'یک مقدار عددی معتبر وارد کنید.' : 'Enter a valid numeric value.' });
      return;
    }
    const diff = Math.abs(num - meta.answer);
    if (diff <= meta.tolerance) {
      setFeedback({
        ok: true,
        msg: fa ? `عالی! پاسخ دقیق: ${meta.answer} ${meta.unit}` : `Correct! Exact value: ${meta.answer} ${meta.unit}`,
      });
    } else {
      setFeedback({
        ok: false,
        msg: fa
          ? `فاصله تا پاسخ: ${diff.toFixed(3)} ${meta.unit}. فرمول را بررسی کرده یا پیش‌تنظیم المپیاد را بارگذاری کنید.`
          : `Off by ${diff.toFixed(3)} ${meta.unit}. Check the formula hint or load the Olympiad preset.`,
      });
    }
  };

  const exportLog = async (format: 'csv' | 'md'): Promise<void> => {
    if (log.length === 0) return;
    const content =
      format === 'csv'
        ? ['#,Lab,Parameters,Reading', ...log.map((r) => `${r.id},"${r.lab}","${r.label}","${r.value}"`)].join('\n')
        : ['# SAMT Olympiad Lab Measurements', '', '| # | Lab | Parameters | Reading |', '| --- | --- | --- | --- |', ...log.map((r) => `| ${r.id} | ${r.lab} | ${r.label} | ${r.value} |`)].join('\n');
    const res = await saveCsvFile(language, `samt-olympiad-lab.${format}`, content);
    setExportMsg(res.status === 'saved' ? (fa ? `ذخیره شد: ${res.fileName}` : `Saved: ${res.fileName}`) : null);
  };

  const usesGnomon = activeLab === 'solstice-gnomon' || activeLab === 'conic-analemmatic' || activeLab === 'noon-pv-eot';

  return (
    <section className="oly-lab" data-testid="olympiad-experiments-lab">
      <div className="section-head-inline">
        <h3 className="oly-lab__heading">
          <FlaskConical size={16} aria-hidden="true" />
          <span>{fa ? 'آزمایشگاه عملی المپیاد نجوم (۵ آزمایش)' : 'Hands-On Olympiad Laboratory (5 Labs)'}</span>
        </h3>
        <span className="learning-badge num" dir="ltr">{meta.problems}</span>
      </div>

      {/* 5 Lab selector tabs */}
      <div className="oly-lab__tabs" role="tablist" aria-label={fa ? 'انتخاب آزمایش المپیاد' : 'Select Olympiad experiment'}>
        {(Object.keys(LAB_META) as LabId[]).map((id, i) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeLab === id}
            className={`sat-chip${activeLab === id ? ' is-active' : ''}`}
            data-testid={`oly-lab-tab-${id}`}
            onClick={() => {
              setActiveLab(id);
              setFeedback(null);
              setAnswerText('');
            }}
          >
            <span className="num">{i + 1}.</span> {fa ? LAB_META[id].titleFa : LAB_META[id].titleEn}
          </button>
        ))}
      </div>

      <div className="oly-lab__body">
        <div className="oly-lab__stage">
          {usesGnomon && (
            <Gnomon3dCanvas
              compact
              testId="oly-lab-gnomon-3d"
              latitudeDeg={phiDeg}
              declinationDeg={decDeg}
              sunAltitudeDeg={sun.altDeg}
              sunAzimuthDeg={sun.azDeg}
              heightM={rodHeightM}
              dialRadiusM={6}
              styleMode="vertical"
              customTiltDeg={0}
              customTiltAzDeg={0}
              showConic
              showSolarRay
              showHourLines={activeLab === 'conic-analemmatic'}
              showMeridianNoon
              theme={appTheme}
            />
          )}

          {activeLab === 'horizon-dip' && (
            <svg viewBox="0 0 420 230" className="oly-lab__svg" role="img" aria-label={fa ? 'نمودار انخفاض افق بیرونی' : 'Biruni horizon dip cross-section'} data-testid="oly-dip-svg" direction="ltr">
              <defs>
                <clipPath id="earth-arc-clip"><rect x="0" y="0" width="420" height="230" /></clipPath>
              </defs>
              <g clipPath="url(#earth-arc-clip)">
                <circle cx="210" cy="390" r="245" fill="var(--surface-strong)" stroke="var(--blue)" strokeWidth="2" />
                <text x="210" y="210" textAnchor="middle" fontSize="11" fill="var(--blue)">Earth (R = 6371 km)</text>
                {/* Tower vertical scaled smoothly with towerHeightM */}
                {(() => {
                  const towerPx = 18 + Math.min(82, (towerHeightM / 1200) * 82);
                  const tx = 130;
                  const baseY = 390 - Math.sqrt(245 * 245 - (tx - 210) * (tx - 210));
                  const topY = baseY - towerPx;
                  const tangX = 285;
                  const tangY = 390 - Math.sqrt(245 * 245 - (tangX - 210) * (tangX - 210));
                  return (
                    <g>
                      <line x1={tx} y1={baseY} x2={tx} y2={topY} stroke="var(--text)" strokeWidth="3.5" />
                      <circle cx={tx} cy={topY} r="4" fill="var(--amber)" />
                      <line x1={tx} y1={topY} x2={tangX + 70} y2={topY} stroke="var(--text-muted)" strokeDasharray="4 3" strokeWidth="1" />
                      <line x1={tx} y1={topY} x2={tangX} y2={tangY} stroke="var(--amber)" strokeWidth="2.2" />
                      <circle cx={tangX} cy={tangY} r="4" fill="var(--green)" />
                      <text x={tx - 8} y={topY - 10} fontSize="10.5" fill="var(--text)">{`h = ${towerHeightM.toFixed(1)} m`}</text>
                      <text x={(tx + tangX) / 2 + 12} y={(topY + tangY) / 2 + 14} fontSize="10.5" fill="var(--amber)">{`d = ${dip.horizonDistanceKm.toFixed(2)} km`}</text>
                      <text x={tx + 62} y={topY - 5} fontSize="10" fill="var(--text-muted)">{`θ = ${dip.dipArcmin.toFixed(2)}′`}</text>
                    </g>
                  );
                })()}
              </g>
            </svg>
          )}

          {activeLab === 'kepler-coverage' && (
            <svg viewBox="0 0 420 230" className="oly-lab__svg" role="img" aria-label={fa ? 'کلاهک پوشش ماهواره کپلری' : 'Keplerian satellite coverage cone'} data-testid="oly-sat-svg" direction="ltr">
              {(() => {
                const earthR = 54;
                const satX = 110 + Math.min(265, Math.max(95, (satRadiusRe / 6.61) * 235));
                const cx = 110;
                const cy = 115;
                const sinT = Math.min(0.99, earthR / (satX - cx));
                const tangDist = Math.sqrt((satX - cx) ** 2 - earthR ** 2);
                const tx = cx + (earthR * earthR) / (satX - cx);
                const ty = (earthR * tangDist) / (satX - cx);
                return (
                  <g>
                    <circle cx={cx} cy={cy} r={earthR} fill="var(--surface-strong)" stroke="var(--blue)" strokeWidth="1.8" />
                    <path
                      d={`M ${tx} ${cy - ty} A ${earthR} ${earthR} 0 0 1 ${tx} ${cy + ty}`}
                      fill="none"
                      stroke="var(--green)"
                      strokeWidth="4"
                    />
                    <line x1={satX} y1={cy} x2={tx} y2={cy - ty} stroke="var(--amber)" strokeDasharray="4 3" strokeWidth="1.5" />
                    <line x1={satX} y1={cy} x2={tx} y2={cy + ty} stroke="var(--amber)" strokeDasharray="4 3" strokeWidth="1.5" />
                    <line x1={cx} y1={cy} x2={satX} y2={cy} stroke="var(--border-strong)" strokeWidth="1" />
                    <circle cx={satX} cy={cy} r="6" fill="var(--violet)" />
                    <text x={cx} y={cy + 4} fontSize="10" textAnchor="middle" fill="var(--blue)">Earth</text>
                    <text x={satX} y={cy - 12} fontSize="10" textAnchor="middle" fill="var(--text)">{`${satRadiusRe.toFixed(2)} R_E`}</text>
                    <text x="235" y="28" fontSize="11.5" fill="var(--green)">{`Coverage f = ${satMetrics.coveragePct.toFixed(2)}% (ψ = ${satMetrics.halfAngleDeg.toFixed(1)}°)`}</text>
                    <text x="235" y="206" fontSize="11" fill="var(--text-muted)">{`T = ${satMetrics.periodH.toFixed(3)} h · H_sat = ${satMetrics.hSatDeg.toFixed(2)}° · Pass = ${Number.isFinite(satMetrics.passH) ? satMetrics.passH.toFixed(3) : '∞'} h · α=${(Math.asin(sinT) * RAD).toFixed(1)}°`}</text>
                  </g>
                );
              })()}
            </svg>
          )}
        </div>

        <div className="oly-lab__controls">
          <p className="oly-lab__obj">{fa ? meta.objFa : meta.objEn}</p>
          <details className="accordion">
            <summary>{fa ? 'راهنمای فرمول' : 'Formula hint'}</summary>
            <p className="num" dir="ltr">{meta.formula}</p>
          </details>

          <div className="oly-lab__preset-row">
            <button type="button" className="button button--small button--primary" data-testid={`lab-preset-${activeLab}`} onClick={() => loadPreset('primary')}>
              <Play size={12} aria-hidden="true" />
              <span>{fa ? 'بارگذاری پیش‌تنظیم المپیاد' : 'Load Olympiad Preset'}</span>
            </button>
            <button type="button" className="button button--small" data-testid={`lab-preset-alt-${activeLab}`} onClick={() => loadPreset('secondary')}>
              {activeLab === 'solstice-gnomon'
                ? fa ? 'خورشید نیمه‌شب قطبی' : 'Arctic Midnight Sun'
                : activeLab === 'conic-analemmatic'
                  ? fa ? 'تهران تابستانی' : 'Tehran Summer'
                  : activeLab === 'horizon-dip'
                    ? fa ? 'انخفاض ۳۴′' : '34′ Dip Case'
                    : activeLab === 'noon-pv-eot'
                      ? fa ? 'حالت زمان رسمی' : 'Zone Time Case'
                      : fa ? 'ماهواره پسرو ۴R_E' : 'Retrograde 4 R_E'}
            </button>
          </div>

          {usesGnomon && (
            <div className="oly-lab__sliders">
              <label><span>{fa ? `عرض φ (${phiDeg.toFixed(2)}°)` : `Latitude φ (${phiDeg.toFixed(2)}°)`}</span><input type="range" min="-89" max="89" step="0.1" value={phiDeg} onChange={(e) => setPhiDeg(Number(e.target.value))} /></label>
              <label><span>{fa ? `میل خورشید δ (${decDeg.toFixed(2)}°)` : `Declination δ (${decDeg.toFixed(2)}°)`}</span><input type="range" min="-23.5" max="23.5" step="0.05" value={decDeg} onChange={(e) => setDecDeg(Number(e.target.value))} /></label>
              <label><span>{fa ? `زاویه ساعتی H (${hourAngleDeg.toFixed(1)}°)` : `Hour angle H (${hourAngleDeg.toFixed(1)}°)`}</span><input type="range" min="-180" max="180" step="0.5" value={hourAngleDeg} onChange={(e) => setHourAngleDeg(Number(e.target.value))} /></label>
              <label><span>{fa ? `ارتفاع شاخص (${rodHeightM.toFixed(2)} m)` : `Rod height (${rodHeightM.toFixed(2)} m)`}</span><input type="range" min="0.2" max="3" step="0.05" value={rodHeightM} onChange={(e) => setRodHeightM(Number(e.target.value))} /></label>
            </div>
          )}
          {activeLab === 'solstice-gnomon' && (
            <p className="note num" dir="ltr">
              {`L_min=${extrema.minShadowLengthM?.toFixed(2) ?? '—'} m · L_max=${extrema.maxShadowLengthM?.toFixed(2) ?? '—'} m · h_live=${sun.altDeg.toFixed(2)}°`}
            </p>
          )}
          {activeLab === 'conic-analemmatic' && (
            <p className="note num" dir="ltr">
              {`Conic: ${conic.kind} (e=${Number.isFinite(conic.eccentricity) ? conic.eccentricity.toFixed(4) : '∞'}) · γ₉=${Math.abs(analemmatic.hours.find((h) => h.hourOffset === -3)?.gammaDeg ?? 0).toFixed(2)}° · z=${analemmatic.gnomonShiftZM.toFixed(3)} m`}
            </p>
          )}
          {activeLab === 'horizon-dip' && (
            <div className="oly-lab__sliders">
              <label><span>{fa ? `ارتفاع برج h (${towerHeightM.toFixed(1)} m)` : `Tower height h (${towerHeightM.toFixed(1)} m)`}</span><input type="range" min="10" max="1200" step="1" value={towerHeightM} onChange={(e) => setTowerHeightM(Number(e.target.value))} /></label>
            </div>
          )}
          {activeLab === 'noon-pv-eot' && (
            <div className="oly-lab__sliders">
              <label><span>{fa ? `ارتفاع در قائم اول h_PV (${pvAltDeg.toFixed(1)}°)` : `Prime vertical h_PV (${pvAltDeg.toFixed(1)}°)`}</span><input type="range" min="5" max="85" step="0.5" value={pvAltDeg} onChange={(e) => setPvAltDeg(Number(e.target.value))} /></label>
              <p className="note num" dir="ltr">{`φ_PV = ${pvLat !== null ? pvLat.toFixed(2) : '—'}° · HA_☉ = ${solarHaH.toFixed(4)} h`}</p>
            </div>
          )}
          {activeLab === 'kepler-coverage' && (
            <div className="oly-lab__sliders">
              <label><span>{fa ? `شعاع مدار (${satRadiusRe.toFixed(2)} R_E)` : `Orbit radius (${satRadiusRe.toFixed(2)} R_E)`}</span><input type="range" min="1.1" max="8" step="0.05" value={satRadiusRe} onChange={(e) => setSatRadiusRe(Number(e.target.value))} /></label>
              <label><span>{fa ? `عرض ناظر (${obsLatSat.toFixed(1)}°)` : `Observer lat (${obsLatSat.toFixed(1)}°)`}</span><input type="range" min="0" max="75" step="0.2" value={obsLatSat} onChange={(e) => setObsLatSat(Number(e.target.value))} /></label>
              <label className="check-row"><input type="checkbox" checked={satRetro} onChange={(e) => setSatRetro(e.target.checked)} /><span>{fa ? 'مدار پسرو (غرب‌گرد)' : 'Retrograde orbit'}</span></label>
            </div>
          )}

          {/* Record Measurement + Check My Answer */}
          <div className="oly-lab__check">
            <label className="oly-lab__q">{fa ? meta.questionFa : meta.questionEn}</label>
            <div className="oly-lab__check-row">
              <input
                type="text"
                dir="ltr"
                className="num"
                placeholder={meta.unit || 'value'}
                value={answerText}
                data-testid="lab-answer-input"
                onChange={(e) => setAnswerText(e.target.value)}
              />
              <button type="button" className="button button--small" data-testid="lab-check-btn" onClick={checkAnswer}>
                <CheckCircle2 size={12} aria-hidden="true" />
                <span>{fa ? 'بررسی پاسخ' : 'Check My Answer'}</span>
              </button>
              <button type="button" className="button button--small" data-testid="lab-record-btn" onClick={recordMeasurement}>
                <ClipboardPlus size={12} aria-hidden="true" />
                <span>{fa ? 'ثبت اندازه‌گیری' : 'Record Measurement'}</span>
              </button>
            </div>
            {feedback && (
              <p className={`oly-lab__feedback${feedback.ok ? ' is-ok' : ' is-err'}`} role="status" data-testid="lab-check-feedback">
                {feedback.msg}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Recorded Measurements Log Table + CSV / Markdown Export */}
      <div className="oly-lab__log" data-testid="lab-log-table">
        <div className="section-head-inline">
          <h4>{fa ? 'دفترچه ثبت اندازه‌گیری‌ها' : 'Recorded Measurements Log'}</h4>
          <div className="csv-export__row">
            <button type="button" className="button button--small" disabled={log.length === 0} onClick={() => void exportLog('csv')}>
              <Download size={12} aria-hidden="true" />
              <span>CSV</span>
            </button>
            <button type="button" className="button button--small" disabled={log.length === 0} onClick={() => void exportLog('md')}>
              <Download size={12} aria-hidden="true" />
              <span>Markdown</span>
            </button>
          </div>
        </div>
        {exportMsg && <p className="note" role="status">{exportMsg}</p>}
        {log.length === 0 ? (
          <p className="note">{fa ? 'هنوز اندازه‌گیری ثبت نشده است.' : 'No measurements recorded yet. Click Record Measurement above.'}</p>
        ) : (
          <table className="sat-passes">
            <thead>
              <tr><th>#</th><th>{fa ? 'آزمایش' : 'Lab'}</th><th>{fa ? 'پارامترها' : 'Parameters'}</th><th>{fa ? 'نتیجه' : 'Reading'}</th></tr>
            </thead>
            <tbody>
              {log.map((row) => (
                <tr key={row.id}>
                  <td className="num">{row.id}</td>
                  <td>{row.lab}</td>
                  <td className="num" dir="ltr">{row.label}</td>
                  <td className="num" dir="ltr">{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
