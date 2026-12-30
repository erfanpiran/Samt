import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  ClipboardPlus,
  Download,
  Maximize2,
  Minimize2,
  Play,
  SlidersHorizontal,
  Triangle,
  CircleDot,
} from 'lucide-react';
import { eqjToEqdMatrix, solarEquationOfTime } from '../../adapters/astronomyEngine';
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
import { applyMatrix, normalizeDegrees, vectorToAngles } from '../../core/coordinates/frames';
import { analemmaSegments, type AnalemmaSample } from '../../core/experiments/analemma';
import { astronomicalTriangle, triangleDistances } from '../../core/experiments/astronomicalTriangle';
import { EVENT_IDS, type EventId } from '../../core/experiments/events';
import { EARTH_RADIUS_EQ_KM, SIDEREAL_DAY_S, propagateKepler } from '../../core/orbital/kepler';
import { buildAnalemmaCsv } from '../../core/problems/csvExport';
import { analyticEquationOfTime } from '../../core/time/equationOfTime';
import { fieldsAsUtcMs, formatDateTimeFields, formatOffset, parseDateTimeText, zonedFields } from '../../core/time/zonedTime';
import { useConstructionStore } from '../../state/constructionStore';
import { useExperimentStore } from '../../state/experimentStore';
import { useLabStore } from '../../state/labStore';
import { useObserverStore } from '../../state/observerStore';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { usePlaybackStore } from '../../state/playbackStore';
import { loadCatalogPreset, usePresetStore } from '../../state/presetStore';
import { saveCsvFile } from '../exportCsv';
import { formatCoordinate } from '../format';
import { useI18n } from '../i18n/useI18n';
import { EclipseView } from './EclipseView';
import { Gnomon3dCanvas } from './Gnomon3dCanvas';
import { NumberField } from './NumberField';
import { PresetPanel } from './PresetPanel';
import { SelectField } from './SelectField';

type ExperimentLabId =
  | 'eclipses'
  | 'solstice-gnomon'
  | 'conic-analemmatic'
  | 'horizon-dip'
  | 'noon-pv-eot'
  | 'kepler-coverage'
  | 'sphere-geometry'
  | 'analemma-events';

type HubCategory = 'all' | 'sundial' | 'eclipses' | 'sphere' | 'orbits';
type NotebookTab = 'guide' | 'measurements' | 'check';

interface MeasurementRow {
  readonly id: number;
  readonly lab: string;
  readonly label: string;
  readonly value: string;
}

interface LabCardDef {
  readonly id: ExperimentLabId;
  readonly category: Exclude<HubCategory, 'all'>;
  readonly badge: string;
  readonly titleEn: string;
  readonly titleFa: string;
  readonly summaryEn: string;
  readonly summaryFa: string;
  readonly formula?: string;
  readonly stepsEn?: readonly string[];
  readonly stepsFa?: readonly string[];
  readonly questionEn?: string;
  readonly questionFa?: string;
  readonly answer?: number;
  readonly tolerance?: number;
  readonly unit?: string;
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const utcText = (ms: number): string => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
const readUtc = (text: string): number => {
  const f = parseDateTimeText(text);
  return f ? fieldsAsUtcMs(f) : NaN;
};

const LAB_CATALOG: readonly LabCardDef[] = [
  {
    id: 'eclipses',
    category: 'eclipses',
    badge: 'Solar · Lunar',
    titleEn: 'Solar & Lunar Eclipse Simulator',
    titleFa: 'شبیه‌ساز خورشیدگرفتگی و ماه‌گرفتگی',
    summaryEn: 'Search global events, inspect local contacts C1–C4, and scale Sun/Moon shadow disks.',
    summaryFa: 'جست‌وجوی گرفت‌های سراسری، تماس‌های محلی C1 تا C4 و نمایش مخروط سایه.',
    formula: 'Umbra / Antumbra / Penumbra · C1–C4 Topocentric Angular Separation',
    stepsEn: [
      'Pick Solar or Lunar and search a date window.',
      'Select an eclipse from the results list to compute local visibility.',
      'Step through C1, C2, Maximum, C3, and C4 to inspect exact sky disks.',
    ],
    stepsFa: [
      'خورشیدگرفتگی یا ماه‌گرفتگی را انتخاب کرده و بازه زمانی را جست‌وجو کنید.',
      'یک رویداد را از فهرست برگزینید تا شرایط محلی محاسبه شود.',
      'روی تماس‌های C1 تا C4 کلیک کنید تا هم‌ترازی قرص‌ها دیده شود.',
    ],
  },
  {
    id: 'solstice-gnomon',
    category: 'sundial',
    badge: 'oly-13 · oly-14',
    titleEn: 'Solstice & Midnight Sun Gnomon',
    titleFa: 'شاخص انقلابین و خورشید نیمه‌شب',
    summaryEn: 'Measure solar altitude h and shadow length L across solstices and polar midnight sun.',
    summaryFa: 'سنجش ارتفاع خورشید و طول سایه در انقلاب زمستانی و خورشید نیمه‌شب قطبی.',
    formula: 'sin h = sin φ sin δ + cos φ cos δ cos H · L = H_rod · cot h',
    stepsEn: [
      'Load the Olympiad preset (Tehran Winter Solstice) or Arctic Midnight Sun.',
      'Sweep hour angle H to observe how L reaches L_min at solar noon.',
      'Record readings and verify your computed shadow length in Check Answer.',
    ],
    stepsFa: [
      'پیش‌تنظیم انقلاب زمستانی تهران یا خورشید نیمه‌شب قطبی را بارگذاری کنید.',
      'زاویه ساعتی H را جابه‌جا کنید و کمینه سایه ظهر را ببینید.',
      'اندازه‌گیری‌ها را ثبت کرده و پاسخ خود را در تب بررسی بسنجید.',
    ],
    questionEn: 'Shadow length L in Tehran (Winter Solstice, 3h before sunset, H = 1 m):',
    questionFa: 'طول سایه L در تهران (انقلاب زمستانی، ۳ ساعت پیش از غروب، H = 1 m):',
    answer: 2.083,
    tolerance: 0.02,
    unit: 'm',
  },
  {
    id: 'conic-analemmatic',
    category: 'sundial',
    badge: 'oly-15',
    titleEn: 'Shadow Conic & Analemmatic Dial',
    titleFa: 'مقطع مخروطی سایه و ساعت آنالماتیک',
    summaryEn: 'Explore hyperbola, parabola, and ellipse shadow loci plus analemmatic gnomon shift z.',
    summaryFa: 'تبدیل هذلولی، سهمی و بیضی مسیر سایه و جابه‌جایی شاخص آنالماتیک.',
    formula: 'e = cos φ / |sin δ| · tan γ = tan(15°·t) / sin φ · z = M cos φ tan δ',
    stepsEn: [
      'Sweep latitude φ above 66.5° to close the shadow trace into an ellipse.',
      'Compare summer solstice Tehran vs. polar eccentricity e.',
      'Verify ellipse eccentricity e at φ = 83.5° N, δ = 23.5°.',
    ],
    stepsFa: [
      'عرض جغرافیایی را بالاتر از ۶۶.۵° ببرید تا منحنی سایه بسته و بیضی شود.',
      'مقدار خروج از مرکز e را در عرض‌های میانه و قطبی مقایسه کنید.',
      'پاسخ خروج از مرکز e در φ = 83.5° N و δ = 23.5° را بررسی کنید.',
    ],
    questionEn: 'Shadow ellipse eccentricity e at φ = 83.5° N, δ = 23.5°:',
    questionFa: 'خروج از مرکز بیضی سایه در φ = 83.5° N و δ = 23.5°:',
    answer: 0.2839,
    tolerance: 0.005,
    unit: '',
  },
  {
    id: 'horizon-dip',
    category: 'sphere',
    badge: 'oly-04',
    titleEn: 'Biruni Horizon Dip & Earth Radius',
    titleFa: 'انخفاض افق بیرونی و شعاع زمین',
    summaryEn: 'Inspect the tangent sightline from an elevated tower to verify dip angle θ and distance d.',
    summaryFa: 'بررسی خط دید مماس از برج بر کره زمین، زاویه انخفاض θ و فاصله افق d.',
    formula: 'd = √(2Rh + h²) · cos θ = R / (R + h) · h = R(sec θ − 1)',
    stepsEn: [
      'Adjust tower height h or load Milad Tower (435 m) / 34′ dip preset.',
      'Observe the curved tangent arc d and depression angle θ.',
      'Record readings and check Milad Tower horizon distance d.',
    ],
    stepsFa: [
      'ارتفاع برج h را تغییر دهید یا پیش‌تنظیم برج میلاد (۴۳۵ متر) را بارگذاری کنید.',
      'فاصله مماس افق d و زاویه انخفاض θ را مشاهده کنید.',
      'نتیجه را ثبت و فاصله افق برج میلاد را بررسی نمایید.',
    ],
    questionEn: 'Horizon distance d from Milad Tower (h = 435 m):',
    questionFa: 'فاصله افق دید از برج میلاد (h = 435 m):',
    answer: 74.45,
    tolerance: 0.3,
    unit: 'km',
  },
  {
    id: 'noon-pv-eot',
    category: 'sundial',
    badge: 'oly-06 · oly-16',
    titleEn: 'Solar Noon, Prime Vertical & EoT',
    titleFa: 'ظهر خورشیدی، قائم اول و معادله زمان',
    summaryEn: 'Find latitude φ from prime vertical crossings and convert civil zone time to HA_☉.',
    summaryFa: 'یافتن عرض φ از گذر قائم اول و تبدیل ساعت رسمی به زاویه ساعتی خورشید.',
    formula: 'sin δ = sin φ sin h_PV · AST = UTC + λ/15 + EoT/60 · HA_☉ = AST − 12h',
    stepsEn: [
      'Adjust h_PV on the June solstice to track observer latitude φ.',
      'Switch to the Zone Time preset to inspect Equation of Time shift.',
      'Verify φ when June solstice Sun crosses the Prime Vertical at h = 25°.',
    ],
    stepsFa: [
      'ارتفاع گذر قائم اول h_PV را در انقلاب تابستانی تغییر دهید.',
      'با پیش‌تنظیم زمان رسمی، اثر معادله زمان را بررسی کنید.',
      'مقدار φ در گذر قائم اول h = 25° را بسنجید.',
    ],
    questionEn: 'Observer latitude φ when June solstice Sun (δ=23.44°) crosses Prime Vertical at h=25°:',
    questionFa: 'عرض جغرافیایی φ در گذر قائم اول خورشید انقلاب تابستانی (δ=23.44°, h=25°):',
    answer: 70.26,
    tolerance: 0.15,
    unit: '°',
  },
  {
    id: 'kepler-coverage',
    category: 'orbits',
    badge: 'oly-22 · oly-24',
    titleEn: 'Keplerian Pass & GEO Coverage',
    titleFa: 'گذر ماهواره کپلری و پوشش GEO',
    summaryEn: 'Measure geostationary coverage fraction f and retrograde equatorial 4 R_⊕ pass durations.',
    summaryFa: 'محاسبه کسر پوشش زمین‌ثابت (GEO) و مدت گذر ماهواره پسرو استوایی 4 R_⊕.',
    formula: 'f = ½(1 − R_E/r) · T = 2π√(a³/μ) · cos H_sat = (R_E/r) / cos φ',
    stepsEn: [
      'Compare GEO (6.61 R_E) against retrograde 4 R_E equatorial orbit.',
      'Vary observer latitude φ to watch pass duration shrink toward the horizon limit.',
      'Check exact visible Earth surface fraction (%) for a GEO satellite.',
    ],
    stepsFa: [
      'پوشش زمین‌ثابت (6.61 R_E) را با مدار پسرو 4 R_E مقایسه کنید.',
      'عرض جغرافیایی ناظر را تغییر دهید تا مدت گذر تغییر کند.',
      'درصد سطح قابل رؤیت زمین از ماهواره GEO را بررسی کنید.',
    ],
    questionEn: 'Visible Earth surface fraction (%) of a GEO satellite (a = 42164 km):',
    questionFa: 'درصد سطح قابل مشاهده زمین از ماهواره زمین‌ثابت (a = 42164 km):',
    answer: 42.44,
    tolerance: 0.15,
    unit: '%',
  },
  {
    id: 'sphere-geometry',
    category: 'sphere',
    badge: '3D Sphere',
    titleEn: 'Octant Triangle & Circle Presets',
    titleFa: 'مثلث اکتانت و دوایر عظیمه و صغیره',
    summaryEn: 'Launch classic spherical geometry constructions directly onto the interactive 3D sphere.',
    summaryFa: 'بارگذاری مستقیم مثلث سه‌قائمه و مقایسه دایره عظیمه و صغیره روی کره سه‌بعدی.',
    formula: 'A + B + C − 180° = E (spherical excess) · Ω = E · Area = R²·E',
    stepsEn: [
      'Launch the Octant Triangle (90°–90°–90°) or Great vs. Small Circle preset.',
      'Inspect the live P–Z–S astronomical triangle readouts if loaded.',
      'Rotate the 3D sphere freely with Right/Middle-drag over the poles.',
    ],
    stepsFa: [
      'پیش‌تنظیم مثلث اکتانت یا دایره عظیمه و صغیره را روی کره اجرا کنید.',
      'اطلاعات زنده مثلث نجومی P–Z–S را بررسی نمایید.',
      'کره را با راست/وسط + درگ آزادانه بالای قطب‌ها بچرخانید.',
    ],
  },
  {
    id: 'analemma-events',
    category: 'sphere',
    badge: 'Events · EoT',
    titleEn: 'Analemma, EoT & Celestial Events',
    titleFa: 'آنالما، معادله زمان و رویدادها',
    summaryEn: 'Compute figure-8 solar analemmas, DST jumps, EoT decomposition, and equinox/phase times.',
    summaryFa: 'رسم منحنی ۸شکل آنالما، اثر تغییر ساعت، تجزیه معادله زمان و زمان اعتدالین.',
    formula: 'EoT = Eccentricity term + Obliquity term · AST = LMT + EoT',
    stepsEn: [
      'Search equinoxes, solstices, sunrise/sunset, or moon phases in any UTC range.',
      'Compute a full 365-day civil-clock analemma and watch DST folds appear.',
      'Toggle Equation of Time decomposition to compare eccentricity vs. obliquity.',
    ],
    stepsFa: [
      'زمان اعتدال‌ها، انقلابین، طلوع/غروب و فازهای ماه را در بازه دلخواه بیابید.',
      'آنالمای ۳۶۵روزه را با تغییر ساعت رسمی رسم کنید.',
      'نمودار تجزیه معادله زمان را برای مقایسه خروج از مرکز و انحراف محور ببینید.',
    ],
  },
];

function LabThumbnail({ id }: { readonly id: ExperimentLabId }) {
  return (
    <svg viewBox="0 0 64 40" className="exp-thumb-svg" aria-hidden="true" direction="ltr">
      {id === 'eclipses' && (
        <>
          <circle cx="26" cy="20" r="12" fill="var(--amber)" opacity="0.85" />
          <circle cx="34" cy="20" r="11" fill="var(--bg)" stroke="var(--border-strong)" strokeWidth="1.4" />
        </>
      )}
      {id === 'solstice-gnomon' && (
        <>
          <ellipse cx="32" cy="30" rx="22" ry="6" fill="none" stroke="var(--border-strong)" strokeWidth="1.4" />
          <line x1="28" y1="30" x2="28" y2="9" stroke="var(--text)" strokeWidth="2.2" />
          <line x1="28" y1="30" x2="48" y2="29" stroke="var(--amber)" strokeWidth="2.2" />
          <line x1="16" y1="12" x2="48" y2="29" stroke="var(--amber)" strokeWidth="1" strokeDasharray="3 2" />
        </>
      )}
      {id === 'conic-analemmatic' && (
        <>
          <ellipse cx="32" cy="21" rx="22" ry="11" fill="none" stroke="var(--violet)" strokeWidth="1.5" />
          <path d="M16 14 Q32 24 48 14" fill="none" stroke="var(--amber)" strokeWidth="1.7" />
          <circle cx="32" cy="20" r="2.8" fill="var(--text)" />
        </>
      )}
      {id === 'horizon-dip' && (
        <>
          <path d="M6 34 Q32 16 58 34" fill="none" stroke="var(--blue)" strokeWidth="2" />
          <line x1="22" y1="26" x2="22" y2="11" stroke="var(--text)" strokeWidth="2.2" />
          <line x1="22" y1="11" x2="48" y2="28" stroke="var(--amber)" strokeWidth="1.6" />
        </>
      )}
      {id === 'noon-pv-eot' && (
        <>
          <line x1="8" y1="20" x2="56" y2="20" stroke="var(--border-strong)" strokeDasharray="2 2" />
          <path d="M8 24 Q20 6 32 20 T56 16" fill="none" stroke="var(--amber)" strokeWidth="1.9" />
          <circle cx="32" cy="20" r="2.6" fill="var(--blue)" />
        </>
      )}
      {id === 'kepler-coverage' && (
        <>
          <circle cx="20" cy="20" r="10" fill="none" stroke="var(--blue)" strokeWidth="1.7" />
          <line x1="48" y1="20" x2="24" y2="11" stroke="var(--amber)" strokeWidth="1.2" strokeDasharray="2 2" />
          <line x1="48" y1="20" x2="24" y2="29" stroke="var(--amber)" strokeWidth="1.2" strokeDasharray="2 2" />
          <circle cx="48" cy="20" r="3.4" fill="var(--violet)" />
        </>
      )}
      {id === 'sphere-geometry' && (
        <>
          <circle cx="32" cy="20" r="14" fill="none" stroke="var(--border-strong)" strokeWidth="1.4" />
          <path d="M32 6 Q46 18 39 28 Q26 24 22 18 Z" fill="var(--accent-soft)" stroke="var(--blue)" strokeWidth="1.5" />
        </>
      )}
      {id === 'analemma-events' && (
        <>
          <path d="M32 6 C23 12 41 18 32 22 C23 26 41 34 32 34 C23 34 41 26 32 22 C23 18 41 12 32 6 Z" fill="none" stroke="var(--amber)" strokeWidth="1.7" />
        </>
      )}
    </svg>
  );
}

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

function useCoordinateText() {
  const precision = useLabStore((s) => s.coordinatePrecision);
  return (n: number | null): string => (n === null ? '—' : formatCoordinate(n, precision));
}

function TriangleLesson() {
  const num = useCoordinateText();
  const { t } = useI18n();
  const observer = useObserverStore();
  const c = useConstructionStore();
  const ids = usePresetStore((s) => s.ids);
  const e = ids.S ? c.evaluation[ids.S] : null;
  if (!e || e.status !== 'ok' || e.kind !== 'point') return null;
  const angles = vectorToAngles('equatorial', applyMatrix(eqjToEqdMatrix(observer.utcMs), e.direction));
  if (angles.lonDeg === undefined) return <p>{t('experiments.degenerate')}</p>;
  const ha = normalizeDegrees(observer.frames.sidereal.lastHours * 15 - angles.lonDeg + 180) - 180;
  const p = ids.P ? c.evaluation[ids.P] : null;
  const z = ids.Z ? c.evaluation[ids.Z] : null;
  if (!p || p.kind !== 'point' || p.status !== 'ok' || !z || z.kind !== 'point' || z.status !== 'ok') return null;
  const linked = astronomicalTriangle(observer.site.latitudeDeg, angles.latDeg, ha);
  const triangle = triangleDistances(p.direction, z.direction, e.direction);
  const deg = 180 / Math.PI;
  return (
    <section className="exp-subcard" data-testid="astronomical-triangle">
      <h4>{t('experiments.liveTriangle')}</h4>
      <p className="num" dir="ltr">
        φ={num(observer.site.latitudeDeg)}° · δ={num(angles.latDeg)}° · H={num(ha)}° · h={num(linked.altitudeRad * deg)}°
      </p>
      <p className="num" dir="ltr">
        PZ={num(triangle.coLatitudeRad * deg)}° · ZS={num(triangle.zenithDistanceRad * deg)}° · PS={num(triangle.polarDistanceRad * deg)}° · ∠P={triangle.triangle.ok ? num(triangle.triangle.value.angles[0] * deg) : '—'}°
      </p>
      {!triangle.triangle.ok && <p>{t('experiments.degenerate')}</p>}
    </section>
  );
}

function AnalemmaPlot({ samples }: { samples: readonly AnalemmaSample[] }) {
  const { t } = useI18n();
  const segments = analemmaSegments(samples);
  const panels = [
    { x: (s: AnalemmaSample) => s.hourAngleDeg, y: (s: AnalemmaSample) => s.declinationDeg, xmin: -180, xmax: 180, ymin: -30, ymax: 30, label: 'H (°) / δ (°)', offset: 0 },
    { x: (s: AnalemmaSample) => s.azimuthDeg, y: (s: AnalemmaSample) => s.altitudeDeg, xmin: 0, xmax: 360, ymin: -90, ymax: 90, label: 'Az (N→E °) / Alt (°)', offset: 300 },
  ];
  const ha = samples.map((s) => s.hourAngleDeg).filter((v): v is number => v !== null);
  if (ha.length) {
    panels[0]!.xmin = Math.floor(Math.min(...ha) / 5) * 5 - 5;
    panels[0]!.xmax = Math.ceil(Math.max(...ha) / 5) * 5 + 5;
  }
  return (
    <svg viewBox="0 0 600 272" role="img" aria-label={t('analemma.chart')} data-testid="analemma-svg" className="exp-plot-svg exp-svg-modern" direction="ltr">
      <defs>
        <linearGradient id="ana-bg-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--surface)" stopOpacity="0.9" />
          <stop offset="100%" stopColor="var(--viewport)" stopOpacity="1" />
        </linearGradient>
      </defs>
      {panels.map((p, i) => (
        <g key={i} transform={`translate(${p.offset},0)`}>
          <rect x="42" y="30" width="242" height="196" rx="6" fill="url(#ana-bg-grad)" stroke="var(--border-strong)" strokeWidth="1" />
          {[0.25, 0.5, 0.75].map((f) => (
            <g key={f}>
              <line x1="42" x2="284" y1={30 + f * 196} y2={30 + f * 196} stroke="var(--border)" strokeWidth={f === 0.5 ? '1.1' : '0.8'} strokeDasharray={f === 0.5 ? '5 3' : '2 3'} opacity="0.7" />
              <line x1={42 + f * 242} x2={42 + f * 242} y1="30" y2="226" stroke="var(--border)" strokeWidth="0.8" strokeDasharray="2 3" opacity="0.6" />
            </g>
          ))}
          <text x="42" y="19" fontSize="11.5" fontWeight="650" fill="var(--text)">{p.label}</text>
          <text x="42" y="246" fontSize="10" fill="var(--text-muted)">{p.xmin}°</text>
          <text x="163" y="246" fontSize="10" textAnchor="middle" fill="var(--text-muted)">{Math.round((p.xmin + p.xmax) / 2)}°</text>
          <text x="284" y="246" fontSize="10" textAnchor="end" fill="var(--text-muted)">{p.xmax}°</text>
          <text x="36" y="36" fontSize="9.5" textAnchor="end" fill="var(--text-muted)">{p.ymax}°</text>
          <text x="36" y="131" fontSize="9.5" textAnchor="end" fill="var(--text-muted)">{Math.round((p.ymin + p.ymax) / 2)}°</text>
          <text x="36" y="226" fontSize="9.5" textAnchor="end" fill="var(--text-muted)">{p.ymin}°</text>
          {segments.map((segment, j) => {
            const path: string[] = [];
            let previous: number | null = null;
            for (const s of segment) {
              const x = p.x(s);
              const y = p.y(s);
              if (x === null || y === null) {
                previous = null;
                continue;
              }
              const move = previous === null || Math.abs(x - previous) > 180;
              path.push(`${move ? 'M' : 'L'}${42 + ((x - p.xmin) / (p.xmax - p.xmin)) * 242},${226 - ((y - p.ymin) / (p.ymax - p.ymin)) * 196}`);
              previous = x;
            }
            return (
              <path
                key={j}
                d={path.join(' ')}
                stroke={j % 2 ? 'var(--amber)' : 'var(--blue)'}
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
                data-segment={j}
              />
            );
          })}
        </g>
      ))}
    </svg>
  );
}

function EquationOfTimePlot({ utcMs }: { utcMs: number }) {
  const { t } = useI18n();
  const num = useCoordinateText();
  const curve = useMemo(() => Array.from({ length: 74 }, (_, i) => analyticEquationOfTime(Math.min(365, 1 + i * 5))), []);
  const currentDoy = useMemo(() => {
    const d = new Date(utcMs);
    const jan1 = Date.UTC(d.getUTCFullYear(), 0, 1);
    return Math.max(1, Math.min(365, Math.floor((utcMs - jan1) / 86_400_000) + 1));
  }, [utcMs]);
  const live = useMemo(() => solarEquationOfTime(utcMs), [utcMs]);
  const toX = (doy: number) => 46 + ((doy - 1) / 364) * 534;
  const toY = (min: number) => 122 - (Math.max(-20, Math.min(20, min)) / 20) * 86;
  const line = (key: 'totalMin' | 'eccentricityMin' | 'obliquityMin') =>
    curve.map((pt, i) => `${i === 0 ? 'M' : 'L'}${toX(pt.dayOfYear).toFixed(1)},${toY(pt[key]).toFixed(1)}`).join(' ');
  const totalArea = `${line('totalMin')} L${toX(365).toFixed(1)},${toY(0).toFixed(1)} L${toX(1).toFixed(1)},${toY(0).toFixed(1)} Z`;
  const cursorX = toX(currentDoy);
  return (
    <div className="eot-chart" data-testid="eot-chart">
      <p className="note" data-testid="eot-live-readout">
        {t('olympiad.eotExact')}: <bdi dir="ltr" className="num">{live.minutes >= 0 ? '+' : ''}{num(live.minutes)} min ({live.seconds >= 0 ? '+' : ''}{num(live.seconds)} s)</bdi>
      </p>
      <svg viewBox="0 0 600 252" role="img" aria-label={t('olympiad.eotTitle')} data-testid="eot-svg" className="exp-plot-svg exp-svg-modern" direction="ltr">
        <defs>
          <linearGradient id="eot-area-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--amber)" stopOpacity="0.24" />
            <stop offset="50%" stopColor="var(--amber)" stopOpacity="0.04" />
            <stop offset="100%" stopColor="var(--amber)" stopOpacity="0.22" />
          </linearGradient>
        </defs>
        <rect x="46" y="34" width="534" height="176" rx="6" fill="var(--viewport)" stroke="var(--border-strong)" />
        {[-15, -10, -5, 0, 5, 10, 15].map((m) => (
          <g key={m}>
            <line x1="46" x2="580" y1={toY(m)} y2={toY(m)} stroke={m === 0 ? 'var(--text-muted)' : 'var(--border)'} strokeWidth={m === 0 ? '1.2' : '0.8'} strokeDasharray={m === 0 ? undefined : '3 3'} />
            <text x="39" y={toY(m) + 3.5} fontSize="9.5" textAnchor="end" fill="var(--text-muted)">{m > 0 ? `+${m}` : m}</text>
          </g>
        ))}
        {[1, 60, 121, 182, 244, 305, 365].map((d) => (
          <text key={d} x={toX(d)} y="226" fontSize="9.5" textAnchor="middle" fill="var(--text-muted)">{d}</text>
        ))}
        <path d={totalArea} fill="url(#eot-area-grad)" stroke="none" />
        <path d={line('eccentricityMin')} fill="none" stroke="var(--blue)" strokeWidth="1.5" strokeDasharray="5 3" />
        <path d={line('obliquityMin')} fill="none" stroke="var(--green)" strokeWidth="1.5" strokeDasharray="2 3" />
        <path d={line('totalMin')} fill="none" stroke="var(--amber)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <line x1={cursorX} x2={cursorX} y1="34" y2="210" stroke="var(--accent)" strokeWidth="1.4" strokeDasharray="4 2" data-testid="eot-cursor" />
        <circle cx={cursorX} cy={toY(live.minutes)} r="5.5" fill="var(--amber)" opacity="0.28" />
        <circle cx={cursorX} cy={toY(live.minutes)} r="3.6" fill="var(--accent)" stroke="var(--viewport)" strokeWidth="1.2" />
        <text x="46" y="20" fontSize="11.5" fontWeight="650" fill="var(--text)">{t('olympiad.eotTitle')} (min · DOY {currentDoy})</text>
        {/* Clean legend pills */}
        <g transform="translate(362, 11)" fontSize="9.5" fill="var(--text-muted)">
          <line x1="0" y1="5" x2="14" y2="5" stroke="var(--amber)" strokeWidth="2.4" />
          <text x="18" y="8">Total</text>
          <line x1="56" y1="5" x2="70" y2="5" stroke="var(--blue)" strokeWidth="1.5" strokeDasharray="4 2" />
          <text x="74" y="8">Eccentricity</text>
          <line x1="142" y1="5" x2="156" y2="5" stroke="var(--green)" strokeWidth="1.5" strokeDasharray="2 2" />
          <text x="160" y="8">Obliquity</text>
        </g>
        <text x="313" y="244" fontSize="9.5" textAnchor="middle" fill="var(--text-muted)">Day of Year</text>
      </svg>
    </div>
  );
}

/**
 * SAMT v1.1 Stage 6B — Ground-Up Redesigned Experiments Studio:
 * - State A (`ExperimentsHub`): airy card gallery with category filters & minimalist SVG thumbnails
 * - State B (`ExperimentWorkspace`): slim top header, 70%+ primary instrument canvas,
 *   and collapsible right-hand 3-tab Lab Notebook (Guide & Formula | Measurements | Check Answer).
 */
export function ExperimentsView() {
  const num = useCoordinateText();
  const { t, language } = useI18n();
  const fa = language === 'fa';
  const appTheme = useLabStore((s) => s.appTheme);
  const workspaceLayout = useLabStore((s) => s.workspaceLayout);
  const setWorkspaceLayout = useLabStore((s) => s.setWorkspaceLayout);
  const pendingLab = useLabStore((s) => s.pendingExperimentLab);
  const clearPendingLab = useLabStore((s) => s.clearPendingExperimentLab);
  const isFocus = workspaceLayout === 'focus';

  const { active, error } = usePresetStore();
  const observer = useObserverStore();
  const job = useExperimentStore();
  const showEoTChart = useOlympiadOverlayStore((s) => s.showEoTChart);

  const [category, setCategory] = useState<HubCategory>('all');
  const [activeLab, setActiveLab] = useState<ExperimentLabId | null>(null);
  const [notebookOpen, setNotebookOpen] = useState(true);
  const [notebookTab, setNotebookTab] = useState<NotebookTab>('guide');

  // Interactive lab state
  const [phiDeg, setPhiDeg] = useState(35.69);
  const [decDeg, setDecDeg] = useState(-23.44);
  const [hourAngleDeg, setHourAngleDeg] = useState(38);
  const [rodHeightM, setRodHeightM] = useState(1.0);
  const [majorAxisM, setMajorAxisM] = useState(1.999);
  const [towerHeightM, setTowerHeightM] = useState(435);
  const [pvAltDeg, setPvAltDeg] = useState(25);
  const [zoneTimeH, setZoneTimeH] = useState(8 + 46 / 60 + 22 / 3600);
  const [zoneOffsetH, setZoneOffsetH] = useState(11);
  const [lonEastDeg, setLonEastDeg] = useState(163.2333);
  const [eotMin, setEotMin] = useState(-10.5);
  const [satRadiusRe, setSatRadiusRe] = useState(42164 / EARTH_RADIUS_EQ_KM);
  const [obsLatSat, setObsLatSat] = useState(35.8);
  const [satRetro, setSatRetro] = useState(false);

  // Notebook measurement & grading state
  const [log, setLog] = useState<MeasurementRow[]>([]);
  const [answerText, setAnswerText] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  // Events & Analemma state
  const [event, setEvent] = useState<EventId>('march-equinox');
  const [start, setStart] = useState(() => utcText(observer.utcMs));
  const [end, setEnd] = useState(() => utcText(observer.utcMs + 86400000));
  const [year, setYear] = useState(2026);
  const [clock, setClock] = useState('12:00');
  const [zone, setZone] = useState(observer.timeZone);
  const [editor, setEditor] = useState('');
  const [jsonError, setJsonError] = useState(false);
  const [sampleIndex, setSampleIndex] = useState(0);
  const [csvStatus, setCsvStatus] = useState<string | null>(null);

  // Handle cross-view routing (e.g., redirected 'eclipses', PresetPanel load, Command Palette)
  useEffect(() => {
    if (!pendingLab) return;
    const match = LAB_CATALOG.find((c) => c.id === pendingLab);
    if (match) {
      setActiveLab(match.id);
      setFeedback(null);
      setAnswerText('');
    }
    clearPendingLab();
  }, [pendingLab, clearPendingLab]);

  useEffect(() => {
    if (!active?.analemma) return;
    if (useExperimentStore.getState().input !== null) return;
    const a = active.analemma;
    setYear(a.year);
    setClock(`${String(a.hour).padStart(2, '0')}:${String(a.minute).padStart(2, '0')}`);
    setZone(active.timeZone);
    setSampleIndex(0);
    useExperimentStore.getState().sample({ ...a, timeZone: active.timeZone, site: active.observer });
  }, [active]);

  useEffect(() => () => {
    if (useExperimentStore.getState().status === 'running') useExperimentStore.getState().cancel();
  }, []);

  const meta = activeLab ? LAB_CATALOG.find((c) => c.id === activeLab) ?? null : null;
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
    const relRateDegH = 360 / periodH + (satRetro ? 360 / earthDayH : -360 / earthDayH);
    const passH = Math.abs(relRateDegH) > 1e-4 ? (2 * hSatDeg) / Math.abs(relRateDegH) : Number.POSITIVE_INFINITY;
    return { periodH, coveragePct: st.coverageFraction * 100, hSatDeg, passH, halfAngleDeg: st.horizonHalfAngleDeg };
  }, [satRadiusRe, obsLatSat, satRetro]);

  const result = job.result;
  const samples = useMemo(() => (result?.kind === 'analemma' ? result.samples : []), [result]);
  const sample = samples[sampleIndex];
  const offsets = useMemo(() => [...new Set(samples.map((s) => s.offsetSeconds).filter((s): s is number => s !== null))], [samples]);

  const loadLabPreset = (variant: 'primary' | 'secondary' = 'primary'): void => {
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
    if (!meta) return;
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
    } else if (activeLab === 'kepler-coverage') {
      label = `r=${satRadiusRe.toFixed(2)} R_E (${satRetro ? 'retro' : 'pro'})`;
      value = `T=${satMetrics.periodH.toFixed(3)} h, f=${satMetrics.coveragePct.toFixed(2)}%, pass=${Number.isFinite(satMetrics.passH) ? satMetrics.passH.toFixed(3) : '∞'} h`;
    } else {
      label = `${observer.site.latitudeDeg.toFixed(2)}°, ${observer.site.longitudeDeg.toFixed(2)}°`;
      value = `${utcText(observer.utcMs)} UTC`;
    }
    setLog((prev) => [{ id: prev.length + 1, lab: meta.titleEn, label, value }, ...prev]);
    setNotebookOpen(true);
    setNotebookTab('measurements');
  };

  const checkAnswer = (): void => {
    if (!meta || meta.answer === undefined || meta.tolerance === undefined) return;
    const val = Number.parseFloat(answerText.trim());
    if (!Number.isFinite(val)) {
      setFeedback({ ok: false, msg: fa ? 'یک مقدار عددی معتبر وارد کنید.' : 'Enter a valid numeric value.' });
      return;
    }
    const diff = Math.abs(val - meta.answer);
    if (diff <= meta.tolerance) {
      setFeedback({
        ok: true,
        msg: fa ? `عالی! پاسخ دقیق: ${meta.answer} ${meta.unit ?? ''}` : `Correct! Exact value: ${meta.answer} ${meta.unit ?? ''}`,
      });
    } else {
      setFeedback({
        ok: false,
        msg: fa
          ? `فاصله تا پاسخ: ${diff.toFixed(3)} ${meta.unit ?? ''}. فرمول را بررسی کرده یا پیش‌تنظیم المپیاد را بارگذاری کنید.`
          : `Off by ${diff.toFixed(3)} ${meta.unit ?? ''}. Check the formula or load the Olympiad preset.`,
      });
    }
  };

  const exportLog = async (format: 'csv' | 'md'): Promise<void> => {
    if (log.length === 0) return;
    const content =
      format === 'csv'
        ? ['#,Lab,Parameters,Reading', ...log.map((r) => `${r.id},"${r.lab}","${r.label}","${r.value}"`)].join('\n')
        : ['# SAMT Experiments Measurements', '', '| # | Lab | Parameters | Reading |', '| --- | --- | --- | --- |', ...log.map((r) => `| ${r.id} | ${r.lab} | ${r.label} | ${r.value} |`)].join('\n');
    const res = await saveCsvFile(language, `samt-lab-measurements.${format}`, content);
    setExportMsg(res.status === 'saved' ? (fa ? `ذخیره شد: ${res.fileName}` : `Saved: ${res.fileName}`) : null);
  };

  const seek = (utcMs: number): void => {
    usePlaybackStore.getState().pause();
    useObserverStore.getState().setUtcMs(utcMs);
  };
  const copyPreset = (): void => {
    const p = usePresetStore.getState().makeCopy();
    if (p) {
      setEditor(JSON.stringify(p, null, 2));
      setJsonError(false);
    }
  };
  const applyPresetCopy = (): void => {
    try {
      setJsonError(!usePresetStore.getState().load(JSON.parse(editor)));
    } catch {
      setJsonError(true);
    }
  };
  const computeAnalemma = (): void => {
    const fields = /^(\d{2}):(\d{2})$/.exec(clock);
    useExperimentStore.getState().sample({
      year,
      hour: fields ? Number(fields[1]) : NaN,
      minute: fields ? Number(fields[2]) : NaN,
      timeZone: zone,
      site: observer.site,
    });
    setSampleIndex(0);
  };

  const filteredCards = LAB_CATALOG.filter((c) => category === 'all' || c.category === category);
  const usesGnomon = activeLab === 'solstice-gnomon' || activeLab === 'conic-analemmatic' || activeLab === 'noon-pv-eot';
  const hasOlympiadPreset = usesGnomon || activeLab === 'horizon-dip' || activeLab === 'kepler-coverage';

  // ---- STATE A: Airy Visual Lab Gallery (ExperimentsHub) --------------------------------------------
  if (!activeLab || !meta) {
    return (
      <div className="experiments-workspace exp-hub" data-testid="experiments-workspace">
        <header className="exp-hub__header">
          <div>
            <h2>{fa ? 'آزمایشگاه‌های تعاملی' : 'Interactive Astronomy Labs'}</h2>
            <p className="exp-hub__sub">
              {fa
                ? 'یک آزمایش را انتخاب کنید تا مستقیماً وارد فضای کاری تمام‌صفحه با دفترچه راهنما شوید.'
                : 'Select any lab to launch directly into a focused full-canvas instrument with a collapsible lab notebook.'}
            </p>
          </div>
          <div className="exp-hub__filters" role="tablist" aria-label={fa ? 'فیلتر دسته آزمایش' : 'Lab categories'}>
            {([
              ['all', fa ? 'همه' : 'All'],
              ['sundial', fa ? 'شاخص و سایه' : 'Sundial & Shadows'],
              ['eclipses', fa ? 'گرفت‌ها' : 'Eclipses'],
              ['sphere', fa ? 'کرهٔ سماوی' : 'Celestial Sphere'],
              ['orbits', fa ? 'مدار و ماهواره' : 'Orbits & Satellites'],
            ] as const).map(([cat, label]) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={category === cat}
                className={`exp-filter-pill${category === cat ? ' is-active' : ''}`}
                data-testid={`exp-filter-${cat}`}
                onClick={() => setCategory(cat)}
              >
                {label}
              </button>
            ))}
          </div>
        </header>

        <div className="exp-cards-grid exp-hub__grid" data-testid="exp-cards-grid">
          {filteredCards.map((card) => (
            <button
              key={card.id}
              type="button"
              className={`exp-hub-card${card.id === 'eclipses' ? ' exp-hub-card--accent' : ''}`}
              data-testid={`exp-card-${card.id}`}
              onClick={() => {
                setActiveLab(card.id);
                setNotebookTab('guide');
                setNotebookOpen(true);
                setFeedback(null);
                setAnswerText('');
              }}
            >
              <div className="exp-hub-card__top">
                <div className="exp-hub-card__thumb">
                  <LabThumbnail id={card.id} />
                </div>
                <span className="exp-hub-card__badge num" dir="ltr">{card.badge}</span>
              </div>
              <strong className="exp-hub-card__title">{fa ? card.titleFa : card.titleEn}</strong>
              <span className="exp-hub-card__desc">{fa ? card.summaryFa : card.summaryEn}</span>
            </button>
          ))}

          {/* Direct 1-click sphere geometry launch cards */}
          {(category === 'all' || category === 'sphere') && (
            <>
              <button
                type="button"
                className="exp-hub-card exp-hub-card--compact"
                data-example="octant"
                onClick={() => {
                  loadCatalogPreset('octant');
                  useLabStore.getState().setStageView('sphere');
                }}
              >
                <div className="exp-hub-card__inline-head">
                  <Triangle size={15} aria-hidden="true" />
                  <strong>{t('examples.octant')}</strong>
                </div>
                <span className="exp-hub-card__desc">
                  {fa ? 'بارگذاری مستقیم مثلث ۹۰°–۹۰°–۹۰° روی کره سه‌بعدی' : 'Launch 90°–90°–90° triangle straight onto the 3D sphere'}
                </span>
              </button>
              <button
                type="button"
                className="exp-hub-card exp-hub-card--compact"
                data-example="great-vs-small"
                onClick={() => {
                  loadCatalogPreset('great-vs-small');
                  useLabStore.getState().setStageView('sphere');
                }}
              >
                <div className="exp-hub-card__inline-head">
                  <CircleDot size={15} aria-hidden="true" />
                  <strong>{t('examples.greatVsSmall')}</strong>
                </div>
                <span className="exp-hub-card__desc">
                  {fa ? 'مقایسه زنده دایره عظیمه و صغیره روی کره' : 'Compare great vs. small circles directly on the sphere'}
                </span>
              </button>
            </>
          )}
        </div>

        {/* Sleek Drawing Presets Strip (retains all 21 catalog presets) */}
        <section className="exp-hub__presets experiments-drawing-presets" aria-labelledby="examples-title" data-testid="experiments-drawing-presets">
          <div className="exp-hub__presets-head">
            <h3 id="examples-title">{t('examples.title')}</h3>
            {active && (
              <button type="button" className="button button--small" data-testid="preset-copy" onClick={copyPreset}>
                {t('experiments.copy')}
              </button>
            )}
          </div>
          <PresetPanel />
          {editor && (
            <details open className="preset-editor">
              <summary>{t('experiments.editor')}</summary>
              <textarea aria-label={t('experiments.editor')} data-testid="preset-editor" value={editor} onChange={(e) => setEditor(e.target.value)} dir="ltr" />
              <button type="button" className="button button--small" data-testid="preset-apply-copy" onClick={applyPresetCopy}>
                {t('experiments.applyCopy')}
              </button>
              {(jsonError || error) && <p role="alert">{t('experiments.invalid')}</p>}
            </details>
          )}
        </section>
      </div>
    );
  }

  // ---- STATE B: Focused Full-Canvas Lab Workspace (70%+ canvas + collapsible Lab Notebook) -----------
  return (
    <div
      className={`experiments-workspace exp-ws${notebookOpen ? ' is-notebook-open' : ' is-notebook-closed'}${isFocus ? ' is-focus' : ''}`}
      data-testid="experiments-workspace"
      data-active-lab={activeLab}
    >
      {/* Slim Top Workspace Bar */}
      <header className="exp-ws__bar">
        <div className="exp-ws__bar-start">
          <button
            type="button"
            className="button button--small"
            data-testid="exp-back-hub"
            onClick={() => setActiveLab(null)}
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>{fa ? 'همهٔ آزمایش‌ها' : 'All Experiments'}</span>
          </button>
          <h2 className="exp-ws__title">{fa ? meta.titleFa : meta.titleEn}</h2>
          <span className="exp-hub-card__badge num" dir="ltr">{meta.badge}</span>
        </div>

        <div className="exp-ws__bar-end">
          {hasOlympiadPreset && (
            <button
              type="button"
              className="button button--small button--primary"
              data-testid={`lab-preset-${activeLab}`}
              onClick={() => loadLabPreset('primary')}
            >
              <Play size={12} aria-hidden="true" />
              <span>{fa ? 'بارگذاری پیش‌تنظیم المپیاد' : 'Load Olympiad Preset'}</span>
            </button>
          )}
          <button
            type="button"
            className={`button button--small${notebookOpen ? ' is-active' : ''}`}
            aria-pressed={notebookOpen}
            data-testid="exp-notebook-toggle"
            onClick={() => setNotebookOpen((v) => !v)}
          >
            <BookOpen size={13} aria-hidden="true" />
            <span>{fa ? 'دفترچه آزمایش' : 'Lab Notebook'}</span>
          </button>
          <button
            type="button"
            className="button button--small"
            aria-pressed={isFocus}
            data-testid="exp-fullscreen-toggle"
            aria-label={isFocus ? (fa ? 'خروج از تمام‌صفحه' : 'Exit Full Screen') : (fa ? 'تمام‌صفحه' : 'Full Screen')}
            title={isFocus ? (fa ? 'خروج از تمام‌صفحه' : 'Exit Full Screen') : (fa ? 'تمام‌صفحه' : 'Full Screen')}
            onClick={() => setWorkspaceLayout(isFocus ? 'standard' : 'focus')}
          >
            {isFocus ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
          </button>
        </div>
      </header>

      {/* Main Split: 70%+ Unobstructed Primary Canvas + Collapsible Right Lab Notebook */}
      <div className="exp-ws__body">
        <main className="exp-ws__canvas" data-testid="exp-primary-canvas">
          {activeLab === 'eclipses' && (
            <div className="exp-embedded-eclipse" data-testid="exp-embedded-eclipse">
              <EclipseView />
            </div>
          )}

          {usesGnomon && (
            <div className="exp-ws__instrument">
              <Gnomon3dCanvas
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
              <div className="exp-ws__kpi-strip num" dir="ltr">
                {activeLab === 'solstice-gnomon' && (
                  <span>{`L_min=${extrema.minShadowLengthM?.toFixed(2) ?? '—'} m · L_max=${extrema.maxShadowLengthM?.toFixed(2) ?? '—'} m · h=${sun.altDeg.toFixed(2)}°`}</span>
                )}
                {activeLab === 'conic-analemmatic' && (
                  <span>{`Conic: ${conic.kind} (e=${Number.isFinite(conic.eccentricity) ? conic.eccentricity.toFixed(4) : '∞'}) · γ₉=${Math.abs(analemmatic.hours.find((h) => h.hourOffset === -3)?.gammaDeg ?? 0).toFixed(2)}° · z=${analemmatic.gnomonShiftZM.toFixed(3)} m`}</span>
                )}
                {activeLab === 'noon-pv-eot' && (
                  <span>{`φ_PV=${pvLat !== null ? pvLat.toFixed(2) : '—'}° · HA_☉=${solarHaH.toFixed(4)} h · h=${sun.altDeg.toFixed(2)}°`}</span>
                )}
              </div>
            </div>
          )}

          {activeLab === 'horizon-dip' && (
            <div className="exp-ws__instrument">
              <svg viewBox="0 0 460 250" className="oly-lab__svg exp-ws__svg exp-svg-modern" role="img" aria-label={fa ? 'نمودار انخفاض افق بیرونی' : 'Biruni horizon dip cross-section'} data-testid="oly-dip-svg" direction="ltr">
                <defs>
                  <clipPath id="earth-arc-clip"><rect x="0" y="0" width="460" height="250" rx="8" /></clipPath>
                  <linearGradient id="dip-sky-grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--surface)" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="var(--viewport)" stopOpacity="1" />
                  </linearGradient>
                  <radialGradient id="dip-earth-grad" cx="50%" cy="22%" r="78%">
                    <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.28" />
                    <stop offset="60%" stopColor="var(--surface-strong)" stopOpacity="0.9" />
                    <stop offset="100%" stopColor="var(--viewport)" stopOpacity="1" />
                  </radialGradient>
                </defs>
                <g clipPath="url(#earth-arc-clip)">
                  <rect width="460" height="250" fill="url(#dip-sky-grad)" />
                  {/* Subtle atmospheric limb glow */}
                  <circle cx="230" cy="435" r="278" fill="none" stroke="var(--blue)" strokeWidth="14" opacity="0.09" />
                  <circle cx="230" cy="435" r="270" fill="url(#dip-earth-grad)" stroke="var(--blue)" strokeWidth="2.2" />
                  <circle cx="230" cy="435" r="235" fill="none" stroke="var(--blue)" strokeWidth="0.8" strokeDasharray="3 5" opacity="0.3" />
                  <text x="230" y="232" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--blue)">Earth Sphere · R = 6,371 km</text>
                  {(() => {
                    const cx = 230;
                    const cy = 435;
                    const r = 270;
                    const towerPx = 22 + Math.min(82, (towerHeightM / 1200) * 82);
                    const tx = 136;
                    const baseY = cy - Math.sqrt(r * r - (tx - cx) * (tx - cx));
                    const topY = baseY - towerPx;
                    // Exact tangent point T from (tx, topY) to circle (cx, cy, r)
                    const dx = tx - cx;
                    const dy = topY - cy;
                    const dist = Math.hypot(dx, dy);
                    const phi = Math.atan2(dy, dx);
                    const alpha = Math.acos(Math.min(0.9999, r / dist));
                    const tangAngle = phi + alpha; // right-hand tangent toward +X
                    const tangX = cx + r * Math.cos(tangAngle);
                    const tangY = cy + r * Math.sin(tangAngle);
                    // Right-angle corner mark at tangent T
                    const ux = (cx - tangX) / r;
                    const uy = (cy - tangY) / r;
                    const vx = (tx - tangX) / Math.hypot(tx - tangX, topY - tangY);
                    const vy = (topY - tangY) / Math.hypot(tx - tangX, topY - tangY);
                    const sq = 8;
                    const sqPath = `M ${tangX + ux * sq} ${tangY + uy * sq} L ${tangX + ux * sq + vx * sq} ${tangY + uy * sq + vy * sq} L ${tangX + vx * sq} ${tangY + vy * sq}`;
                    // Angle arc for dip θ from horizontal (+X) down to tangent sightline
                    const rayAngle = Math.atan2(tangY - topY, tangX - tx);
                    const arcR = 44;
                    const arcEndX = tx + arcR * Math.cos(rayAngle);
                    const arcEndY = topY + arcR * Math.sin(rayAngle);
                    return (
                      <g>
                        {/* Radii R to tower base & tangent point */}
                        <line x1={cx} y1={cy} x2={tx} y2={baseY} stroke="var(--blue)" strokeWidth="1" strokeDasharray="3 3" opacity="0.55" />
                        <line x1={cx} y1={cy} x2={tangX} y2={tangY} stroke="var(--blue)" strokeWidth="1.2" strokeDasharray="4 3" opacity="0.7" />
                        <path d={sqPath} fill="none" stroke="var(--blue)" strokeWidth="1.2" opacity="0.85" />
                        {/* Tower spire */}
                        <line x1={tx} y1={baseY} x2={tx} y2={topY} stroke="var(--text)" strokeWidth="4" strokeLinecap="round" />
                        <circle cx={tx} cy={topY} r="7" fill="var(--amber)" opacity="0.24" />
                        <circle cx={tx} cy={topY} r="3.8" fill="var(--amber)" stroke="var(--viewport)" strokeWidth="1.2" />
                        {/* Astronomical horizontal line & tangent sightline */}
                        <line x1={tx} y1={topY} x2={Math.min(442, tangX + 58)} y2={topY} stroke="var(--text-muted)" strokeDasharray="5 3" strokeWidth="1.2" />
                        <line x1={tx} y1={topY} x2={tangX} y2={tangY} stroke="var(--amber)" strokeWidth="2.4" strokeLinecap="round" />
                        {/* Dip angle θ arc */}
                        <path d={`M ${tx + arcR} ${topY} A ${arcR} ${arcR} 0 0 1 ${arcEndX} ${arcEndY}`} fill="none" stroke="var(--amber)" strokeWidth="1.5" />
                        {/* Horizon tangent marker T */}
                        <circle cx={tangX} cy={tangY} r="7" fill="var(--green)" opacity="0.22" />
                        <circle cx={tangX} cy={tangY} r="3.8" fill="var(--green)" stroke="var(--viewport)" strokeWidth="1.2" />
                        {/* Balanced pill-backed labels with zero overlap */}
                        <rect x={tx - 88} y={topY - 11} width="78" height="19" rx="5" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="0.9" />
                        <text x={tx - 49} y={topY + 2} textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--text)">{`h = ${towerHeightM.toFixed(1)} m`}</text>
                        <rect x={tx + arcR + 8} y={topY - 22} width="78" height="18" rx="5" fill="var(--surface)" stroke="var(--border)" strokeWidth="0.8" />
                        <text x={tx + arcR + 47} y={topY - 9.5} textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--amber)">{`θ = ${dip.dipArcmin.toFixed(2)}′`}</text>
                        <rect x={(tx + tangX) / 2 - 44} y={(topY + tangY) / 2 + 12} width="98" height="18" rx="5" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="0.8" />
                        <text x={(tx + tangX) / 2 + 5} y={(topY + tangY) / 2 + 24.5} textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--amber)">{`d = ${dip.horizonDistanceKm.toFixed(2)} km`}</text>
                        <text x={tangX + 10} y={tangY + 4} fontSize="10" fontWeight="650" fill="var(--green)">T (Horizon)</text>
                        <text x={tx + 8} y={baseY + 24} fontSize="9.5" fill="var(--blue)" opacity="0.8">R</text>
                        <text x={tangX - 24} y={tangY + 34} fontSize="9.5" fill="var(--blue)" opacity="0.8">R</text>
                      </g>
                    );
                  })()}
                </g>
              </svg>
              <div className="exp-ws__kpi-strip num" dir="ltr">
                <span>{`h = ${towerHeightM.toFixed(1)} m · d = ${dip.horizonDistanceKm.toFixed(2)} km · θ = ${dip.dipArcmin.toFixed(2)}′`}</span>
              </div>
            </div>
          )}

          {activeLab === 'kepler-coverage' && (
            <div className="exp-ws__instrument">
              <svg viewBox="0 0 460 250" className="oly-lab__svg exp-ws__svg exp-svg-modern" role="img" aria-label={fa ? 'کلاهک پوشش ماهواره کپلری' : 'Keplerian satellite coverage cone'} data-testid="oly-sat-svg" direction="ltr">
                <defs>
                  <linearGradient id="kep-bg-grad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="var(--surface)" stopOpacity="0.92" />
                    <stop offset="100%" stopColor="var(--viewport)" stopOpacity="1" />
                  </linearGradient>
                  <radialGradient id="kep-earth-grad" cx="38%" cy="35%" r="72%">
                    <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.34" />
                    <stop offset="70%" stopColor="var(--surface-strong)" stopOpacity="0.9" />
                    <stop offset="100%" stopColor="var(--viewport)" stopOpacity="1" />
                  </radialGradient>
                </defs>
                <rect width="460" height="250" rx="8" fill="url(#kep-bg-grad)" />
                {(() => {
                  const cx = 112;
                  const cy = 126;
                  const earthR = 54;
                  const orbitPx = Math.min(286, Math.max(96, (satRadiusRe / 6.61) * 244));
                  const satX = cx + orbitPx;
                  const sinA = Math.min(0.99, earthR / orbitPx);
                  const alphaDeg = Math.asin(sinA) * RAD;
                  const tangDist = Math.sqrt(orbitPx * orbitPx - earthR * earthR);
                  const tx = cx + (earthR * earthR) / orbitPx;
                  const ty = (earthR * tangDist) / orbitPx;
                  const psiRad = Math.acos(Math.min(0.999, earthR / orbitPx));
                  const psiArcR = 26;
                  const psiX = cx + psiArcR * Math.cos(psiRad);
                  const psiY = cy - psiArcR * Math.sin(psiRad);
                  const nadArcR = 32;
                  const nadX = satX - nadArcR * Math.cos(Math.asin(sinA));
                  const nadY = cy - nadArcR * sinA;
                  return (
                    <g>
                      {/* Subtle orbital ring arc */}
                      <circle cx={cx} cy={cy} r={orbitPx} fill="none" stroke="var(--violet)" strokeWidth="1" strokeDasharray="4 5" opacity="0.38" />
                      {/* Coverage cone translucent fill */}
                      <path d={`M ${satX} ${cy} L ${tx} ${cy - ty} A ${earthR} ${earthR} 0 0 1 ${tx} ${cy + ty} Z`} fill="var(--amber)" opacity="0.09" />
                      {/* Earth limb glow + disk + meridian curve */}
                      <circle cx={cx} cy={cy} r={earthR + 6} fill="none" stroke="var(--blue)" strokeWidth="8" opacity="0.1" />
                      <circle cx={cx} cy={cy} r={earthR} fill="url(#kep-earth-grad)" stroke="var(--blue)" strokeWidth="2" />
                      <ellipse cx={cx} cy={cy} rx={earthR * 0.42} ry={earthR} fill="none" stroke="var(--blue)" strokeWidth="0.8" opacity="0.32" />
                      {/* Visible cap arc highlighted */}
                      <path d={`M ${tx} ${cy - ty} A ${earthR} ${earthR} 0 0 1 ${tx} ${cy + ty}`} fill="none" stroke="var(--green)" strokeWidth="4.4" strokeLinecap="round" />
                      {/* Radii to horizon tangent points */}
                      <line x1={cx} y1={cy} x2={tx} y2={cy - ty} stroke="var(--blue)" strokeWidth="1" strokeDasharray="3 3" opacity="0.65" />
                      <line x1={cx} y1={cy} x2={tx} y2={cy + ty} stroke="var(--blue)" strokeWidth="1" strokeDasharray="3 3" opacity="0.45" />
                      {/* Central axis & tangent sightlines */}
                      <line x1={cx} y1={cy} x2={satX} y2={cy} stroke="var(--border-strong)" strokeWidth="1.2" strokeDasharray="5 3" />
                      <line x1={satX} y1={cy} x2={tx} y2={cy - ty} stroke="var(--amber)" strokeDasharray="5 3" strokeWidth="1.8" />
                      <line x1={satX} y1={cy} x2={tx} y2={cy + ty} stroke="var(--amber)" strokeDasharray="5 3" strokeWidth="1.8" />
                      {/* Angle arcs ψ (Earth center) & α (Satellite nadir) */}
                      <path d={`M ${cx + psiArcR} ${cy} A ${psiArcR} ${psiArcR} 0 0 0 ${psiX} ${psiY}`} fill="none" stroke="var(--green)" strokeWidth="1.4" />
                      <text x={cx + psiArcR + 4} y={cy - 9} fontSize="9.5" fontWeight="650" fill="var(--green)">ψ</text>
                      <path d={`M ${satX - nadArcR} ${cy} A ${nadArcR} ${nadArcR} 0 0 1 ${nadX} ${nadY}`} fill="none" stroke="var(--violet)" strokeWidth="1.4" />
                      <text x={satX - nadArcR - 11} y={cy - 8} fontSize="9.5" fontWeight="650" fill="var(--violet)">α</text>
                      {/* Tangent dots */}
                      <circle cx={tx} cy={cy - ty} r="3.4" fill="var(--green)" stroke="var(--viewport)" strokeWidth="1" />
                      <circle cx={tx} cy={cy + ty} r="3.4" fill="var(--green)" stroke="var(--viewport)" strokeWidth="1" />
                      {/* Styled satellite icon with solar panels */}
                      <g transform={`translate(${satX},${cy})`}>
                        <line x1="-1" y1="-12" x2="-1" y2="12" stroke="var(--violet)" strokeWidth="3.5" strokeLinecap="round" opacity="0.65" />
                        <circle cx="0" cy="0" r="8.5" fill="var(--violet)" opacity="0.22" />
                        <circle cx="0" cy="0" r="4.8" fill="var(--violet)" stroke="var(--viewport)" strokeWidth="1.3" />
                      </g>
                      <text x={cx} y={cy + 4} fontSize="10.5" fontWeight="650" textAnchor="middle" fill="var(--blue)">Earth</text>
                      <rect x={Math.min(368, satX - 38)} y={cy - 34} width="76" height="17" rx="4" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="0.8" />
                      <text x={Math.min(406, satX)} y={cy - 22.5} fontSize="9.5" fontWeight="650" textAnchor="middle" fill="var(--text)">{`${satRadiusRe.toFixed(2)} R_E`}</text>
                      {/* Top coverage pill & bottom telemetry bar */}
                      <rect x="16" y="12" width="236" height="22" rx="6" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="0.9" />
                      <text x="134" y="26.5" fontSize="10.5" fontWeight="650" textAnchor="middle" fill="var(--green)">{`Coverage f = ${satMetrics.coveragePct.toFixed(2)}%  ·  ψ = ${satMetrics.halfAngleDeg.toFixed(1)}°`}</text>
                      <rect x="16" y="216" width="428" height="22" rx="6" fill="var(--surface)" stroke="var(--border)" strokeWidth="0.8" />
                      <text x="230" y="230.5" fontSize="10" textAnchor="middle" fill="var(--text-muted)">{`T = ${satMetrics.periodH.toFixed(3)} h  ·  H_sat = ${satMetrics.hSatDeg.toFixed(2)}°  ·  Pass = ${Number.isFinite(satMetrics.passH) ? satMetrics.passH.toFixed(3) : '∞'} h  ·  α = ${alphaDeg.toFixed(1)}°`}</text>
                    </g>
                  );
                })()}
              </svg>
              <div className="exp-ws__kpi-strip num" dir="ltr">
                <span>{`r = ${satRadiusRe.toFixed(2)} R_E · f = ${satMetrics.coveragePct.toFixed(2)}% · T = ${satMetrics.periodH.toFixed(3)} h`}</span>
              </div>
            </div>
          )}

          {activeLab === 'sphere-geometry' && (
            <div className="exp-ws__pane">
              <div className="exp-ws__launch-row">
                <button
                  type="button"
                  className="exp-hub-card exp-hub-card--compact"
                  data-example="octant"
                  onClick={() => {
                    loadCatalogPreset('octant');
                    useLabStore.getState().setStageView('sphere');
                  }}
                >
                  <div className="exp-hub-card__inline-head">
                    <Triangle size={16} aria-hidden="true" />
                    <strong>{t('examples.octant')}</strong>
                  </div>
                  <span className="exp-hub-card__desc">{fa ? 'مثلث سه‌قائمه (مجموع زوایا ۲۷۰°)' : '90°–90°–90° octant triangle on 3D sphere'}</span>
                </button>
                <button
                  type="button"
                  className="exp-hub-card exp-hub-card--compact"
                  data-example="great-vs-small"
                  onClick={() => {
                    loadCatalogPreset('great-vs-small');
                    useLabStore.getState().setStageView('sphere');
                  }}
                >
                  <div className="exp-hub-card__inline-head">
                    <CircleDot size={16} aria-hidden="true" />
                    <strong>{t('examples.greatVsSmall')}</strong>
                  </div>
                  <span className="exp-hub-card__desc">{fa ? 'مقایسه دایره عظیمه و صغیره' : 'Great vs. small circle geometry on sphere'}</span>
                </button>
              </div>
              <section className="exp-subcard">
                <h3>{t('examples.title')}</h3>
                <PresetPanel />
              </section>
              {active?.experiment === 'triangle' && <TriangleLesson />}
            </div>
          )}

          {activeLab === 'analemma-events' && (
            <div className="exp-ws__pane">
              <div className="experiment-job" role="status" data-testid="experiment-job" data-status={job.status}>
                <progress value={job.progress} max="1" aria-label={t('events.search')} />
                <bdi>{Math.round(job.progress * 100)}%</bdi>
                <button type="button" className="button button--small" data-testid="experiment-cancel" disabled={job.status !== 'running'} onClick={() => job.cancel()}>
                  {t('events.cancel')}
                </button>
                {job.status === 'cancelled' && t('events.cancelled')}
                {job.status === 'error' && <span role="alert">{t('events.failed')} <bdi>{job.error}</bdi></span>}
              </div>

              <section className="exp-subcard event-search">
                <h3>{t('events.title')}</h3>
                <div className="experiment-fields">
                  <div className="field-inline">
                    <span>{t('events.event')}</span>
                    <SelectField
                      testId="event-kind"
                      value={event}
                      ariaLabel={t('events.event')}
                      options={EVENT_IDS.map((id) => ({ value: id, label: t(`events.${id}`) }))}
                      onChange={(val) => setEvent(val as EventId)}
                    />
                  </div>
                  <label>{t('events.start')}<input dir="ltr" data-testid="event-start" value={start} onChange={(e) => setStart(e.target.value)} /></label>
                  <label>{t('events.end')}<input dir="ltr" data-testid="event-end" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
                </div>
                <button type="button" className="button button--small" data-testid="event-search" onClick={() => job.search({ event, startUtcMs: readUtc(start), endUtcMs: readUtc(end), site: observer.site })}>
                  {t('events.search')}
                </button>
                {result?.kind === 'events' && (
                  <div data-testid="event-result">
                    {result.result.kind === 'found' ? (
                      <ol>
                        {result.result.events.map((ev) => (
                          <li key={ev.utcMs}>
                            <bdi>{utcText(ev.utcMs)} UTC</bdi>{' '}
                            <button type="button" className="button button--small" onClick={() => seek(ev.utcMs)}>{t('events.go')}</button>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p>{t(result.result.kind === 'no-event' ? 'events.noEvent' : result.result.kind === 'out-of-range' ? 'events.outOfRange' : result.result.kind === 'cancelled' ? 'events.cancelled' : 'events.failed')}</p>
                    )}
                  </div>
                )}
              </section>

              <section className="exp-subcard">
                <h3>{t('analemma.title')}</h3>
                <div className="experiment-fields">
                  <label>{t('experiments.year')}<NumberField data-testid="analemma-year" value={year} commit={(v) => { if (!Number.isInteger(v) || v < 1900 || v > 2100) return false; setYear(v); return true; }} /></label>
                  <label>{t('analemma.clock')}<input type="time" data-testid="analemma-clock" value={clock} onChange={(e) => setClock(e.target.value)} /></label>
                  <label>{t('analemma.zone')}<input dir="ltr" data-testid="analemma-zone" value={zone} onChange={(e) => setZone(e.target.value)} /></label>
                </div>
                <button type="button" className="button button--small" data-testid="analemma-compute" onClick={computeAnalemma}>
                  {t('analemma.compute')}
                </button>
                {samples.length ? (
                  <>
                    <p data-testid="analemma-summary">{t('analemma.samples')}: <bdi>{samples.length} / {samples.filter((s) => s.utcMs === null).length} / {samples.filter((s) => s.resolution === 'earlier-fold').length} / {offsets.map(formatOffset).join(', ')}</bdi></p>
                    <AnalemmaPlot samples={samples} />
                    <div className="field-inline">
                      <span>{t('analemma.select')}</span>
                      <SelectField
                        testId="analemma-sample"
                        value={String(sampleIndex)}
                        ariaLabel={t('analemma.select')}
                        options={samples.map((s, i) => ({ value: String(i), label: `${s.date} · ${s.resolution}` }))}
                        onChange={(val) => setSampleIndex(Number(val))}
                      />
                    </div>
                    {sample && (
                      <p data-testid="analemma-readout">
                        <bdi>{sample.utcMs === null ? '—' : `${utcText(sample.utcMs)} UTC · ${formatDateTimeFields(zonedFields(sample.utcMs, result?.kind === 'analemma' ? result.request.timeZone : zone))}`} · H {num(sample.hourAngleDeg)}° · δ {num(sample.declinationDeg)}° · Az {num(sample.azimuthDeg)}° · Alt {num(sample.altitudeDeg)}°</bdi>
                      </p>
                    )}
                    <div className="csv-export__row">
                      <button type="button" className="button button--small" disabled={!sample || sample.utcMs === null} onClick={() => { if (sample && sample.utcMs !== null) seek(sample.utcMs); }}>{t('analemma.go')}</button>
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
                    {csvStatus && <p className="note" role="status">{csvStatus}</p>}
                  </>
                ) : (
                  <p className="note">{t('analemma.noData')}</p>
                )}
              </section>

              <section className="exp-subcard">
                <label className="check-row">
                  <input type="checkbox" data-testid="toggle-eot-chart" checked={showEoTChart} onChange={(e) => useOlympiadOverlayStore.getState().setShowEoTChart(e.target.checked)} />
                  <span>{t('olympiad.eotToggle')}</span>
                </label>
                {showEoTChart && <EquationOfTimePlot utcMs={observer.utcMs} />}
              </section>
            </div>
          )}
        </main>

        {/* Collapsible Right-Hand Lab Notebook Drawer (3 crisp tabs) */}
        {notebookOpen && (
          <aside className="exp-notebook" data-testid="exp-notebook" aria-label={fa ? 'دفترچه آزمایش' : 'Lab Notebook'}>
            <div className="exp-notebook__tabs" role="tablist">
              <button type="button" role="tab" aria-selected={notebookTab === 'guide'} className={`exp-nb-tab${notebookTab === 'guide' ? ' is-active' : ''}`} data-testid="exp-nb-guide" onClick={() => setNotebookTab('guide')}>
                <SlidersHorizontal size={12} aria-hidden="true" />
                <span>{fa ? 'راهنما' : 'Guide'}</span>
              </button>
              <button type="button" role="tab" aria-selected={notebookTab === 'measurements'} className={`exp-nb-tab${notebookTab === 'measurements' ? ' is-active' : ''}`} data-testid="exp-nb-measurements" onClick={() => setNotebookTab('measurements')}>
                <ClipboardList size={12} aria-hidden="true" />
                <span>{fa ? 'اندازه‌ها' : 'Data'}</span>
              </button>
              <button type="button" role="tab" aria-selected={notebookTab === 'check'} className={`exp-nb-tab${notebookTab === 'check' ? ' is-active' : ''}`} data-testid="exp-nb-check" onClick={() => setNotebookTab('check')}>
                <CheckCircle2 size={12} aria-hidden="true" />
                <span>{fa ? 'بررسی' : 'Check'}</span>
              </button>
            </div>

            <div className="exp-notebook__content">
              {notebookTab === 'guide' && (
                <div className="exp-nb-pane">
                  <p className="exp-nb-summary">{fa ? meta.summaryFa : meta.summaryEn}</p>
                  {meta.formula && (
                    <div className="exp-formula-card num" dir="ltr">
                      {meta.formula}
                    </div>
                  )}
                  {(fa ? meta.stepsFa : meta.stepsEn) && (
                    <ol className="exp-nb-steps">
                      {(fa ? meta.stepsFa! : meta.stepsEn!).map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>
                  )}

                  {hasOlympiadPreset && (
                    <button
                      type="button"
                      className="button button--small"
                      data-testid={`lab-preset-alt-${activeLab}`}
                      onClick={() => loadLabPreset('secondary')}
                    >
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
                  )}

                  {usesGnomon && (
                    <div className="oly-lab__sliders">
                      <label><span>{fa ? `عرض φ (${phiDeg.toFixed(2)}°)` : `Latitude φ (${phiDeg.toFixed(2)}°)`}</span><input type="range" min="-89" max="89" step="0.1" value={phiDeg} onChange={(e) => setPhiDeg(Number(e.target.value))} /></label>
                      <label><span>{fa ? `میل خورشید δ (${decDeg.toFixed(2)}°)` : `Declination δ (${decDeg.toFixed(2)}°)`}</span><input type="range" min="-23.5" max="23.5" step="0.05" value={decDeg} onChange={(e) => setDecDeg(Number(e.target.value))} /></label>
                      <label><span>{fa ? `زاویه ساعتی H (${hourAngleDeg.toFixed(1)}°)` : `Hour angle H (${hourAngleDeg.toFixed(1)}°)`}</span><input type="range" min="-180" max="180" step="0.5" value={hourAngleDeg} onChange={(e) => setHourAngleDeg(Number(e.target.value))} /></label>
                      <label><span>{fa ? `ارتفاع شاخص (${rodHeightM.toFixed(2)} m)` : `Rod height (${rodHeightM.toFixed(2)} m)`}</span><input type="range" min="0.2" max="3" step="0.05" value={rodHeightM} onChange={(e) => setRodHeightM(Number(e.target.value))} /></label>
                    </div>
                  )}
                  {activeLab === 'horizon-dip' && (
                    <div className="oly-lab__sliders">
                      <label><span>{fa ? `ارتفاع برج h (${towerHeightM.toFixed(1)} m)` : `Tower height h (${towerHeightM.toFixed(1)} m)`}</span><input type="range" min="10" max="1200" step="1" value={towerHeightM} onChange={(e) => setTowerHeightM(Number(e.target.value))} /></label>
                    </div>
                  )}
                  {activeLab === 'noon-pv-eot' && (
                    <div className="oly-lab__sliders">
                      <label><span>{fa ? `ارتفاع قائم اول h_PV (${pvAltDeg.toFixed(1)}°)` : `Prime vertical h_PV (${pvAltDeg.toFixed(1)}°)`}</span><input type="range" min="5" max="85" step="0.5" value={pvAltDeg} onChange={(e) => setPvAltDeg(Number(e.target.value))} /></label>
                    </div>
                  )}
                  {activeLab === 'kepler-coverage' && (
                    <div className="oly-lab__sliders">
                      <label><span>{fa ? `شعاع مدار (${satRadiusRe.toFixed(2)} R_E)` : `Orbit radius (${satRadiusRe.toFixed(2)} R_E)`}</span><input type="range" min="1.1" max="8" step="0.05" value={satRadiusRe} onChange={(e) => setSatRadiusRe(Number(e.target.value))} /></label>
                      <label><span>{fa ? `عرض ناظر (${obsLatSat.toFixed(1)}°)` : `Observer lat (${obsLatSat.toFixed(1)}°)`}</span><input type="range" min="0" max="75" step="0.2" value={obsLatSat} onChange={(e) => setObsLatSat(Number(e.target.value))} /></label>
                      <label className="check-row"><input type="checkbox" checked={satRetro} onChange={(e) => setSatRetro(e.target.checked)} /><span>{fa ? 'مدار پسرو (غرب‌گرد)' : 'Retrograde orbit'}</span></label>
                    </div>
                  )}

                  <button type="button" className="button button--small" data-testid="lab-record-btn" onClick={recordMeasurement}>
                    <ClipboardPlus size={13} aria-hidden="true" />
                    <span>{fa ? 'ثبت اندازه‌گیری' : 'Record Measurement'}</span>
                  </button>
                </div>
              )}

              {notebookTab === 'measurements' && (
                <div className="exp-nb-pane" data-testid="lab-log-table">
                  <div className="csv-export__row">
                    <button type="button" className="button button--small" data-testid="lab-record-btn-data" onClick={recordMeasurement}>
                      <ClipboardPlus size={12} aria-hidden="true" />
                      <span>{fa ? 'ثبت' : 'Record'}</span>
                    </button>
                    <button type="button" className="button button--small" disabled={log.length === 0} onClick={() => void exportLog('csv')}>
                      <Download size={12} aria-hidden="true" /><span>CSV</span>
                    </button>
                    <button type="button" className="button button--small" disabled={log.length === 0} onClick={() => void exportLog('md')}>
                      <Download size={12} aria-hidden="true" /><span>MD</span>
                    </button>
                  </div>
                  {exportMsg && <p className="note" role="status">{exportMsg}</p>}
                  {log.length === 0 ? (
                    <p className="note">{fa ? 'هنوز اندازه‌گیری ثبت نشده است.' : 'No measurements recorded yet.'}</p>
                  ) : (
                    <div className="exp-nb-table-wrap">
                      <table className="sat-passes">
                        <thead>
                          <tr><th>#</th><th>{fa ? 'پارامتر' : 'Params'}</th><th>{fa ? 'مقدار' : 'Value'}</th></tr>
                        </thead>
                        <tbody>
                          {log.map((row) => (
                            <tr key={row.id}>
                              <td className="num">{row.id}</td>
                              <td className="num" dir="ltr">{row.label}</td>
                              <td className="num" dir="ltr">{row.value}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {notebookTab === 'check' && (
                <div className="exp-nb-pane">
                  {meta.answer !== undefined ? (
                    <>
                      <p className="oly-lab__q">{fa ? meta.questionFa : meta.questionEn}</p>
                      <div className="oly-lab__check-row">
                        <input
                          type="text"
                          dir="ltr"
                          className="num"
                          placeholder={meta.unit || 'value'}
                          value={answerText}
                          data-testid="lab-answer-input"
                          onChange={(e) => setAnswerText(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') checkAnswer(); }}
                        />
                        <button type="button" className="button button--small button--primary" data-testid="lab-check-btn" onClick={checkAnswer}>
                          <CheckCircle2 size={12} aria-hidden="true" />
                          <span>{fa ? 'بررسی پاسخ' : 'Check'}</span>
                        </button>
                      </div>
                      {feedback && (
                        <p className={`oly-lab__feedback${feedback.ok ? ' is-ok' : ' is-err'}`} role="status" data-testid="lab-check-feedback">
                          {feedback.msg}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="note">
                      {fa
                        ? 'این آزمایش اکتشافی است؛ نتایج را از طریق دفترچه اندازه‌گیری ثبت و بررسی کنید.'
                        : 'This lab is open-ended exploration. Record observations in the Data tab to compare across cases.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
