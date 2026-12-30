import { moonIllumination, solarEquationOfTime, type BodyOrigin, type BodyStates } from '../adapters/astronomyEngine';
import { allFrameAngles, type FrameContext } from '../core/coordinates/frames';
import { buildPolarTriangle } from '../core/coordinates/olympiadOverlays';
import { getPoint, displayName, type Construction, type EvaluatedObject } from '../core/construction';
import { angularSeparation } from '../core/geometry/separation';
import { steradiansToSqDeg } from '../core/geometry/sphericalArea';
import { normalizeKnownNonZero, type Vec3 } from '../core/geometry/vector';
import { computeKeplerTopocentric, propagateKepler, type KeplerianSatellite } from '../core/orbital/kepler';
import type { InspectTarget } from '../render/SphereScene';
import { summarizeBody, sunMoonSeparationDeg, sunState } from '../state/bodySummary';
import { formatCoordinate, formatFrameLatitude, formatFrameLongitude, formatSignedCoordinate } from './format';
import type { Translate } from './i18n/useI18n';
import type { MessageKey } from './i18n/messages';

export interface InfoMetricRow {
  readonly label: string;
  readonly value: string;
  readonly ltr?: boolean;
}

export interface ObjectInfoViewModel {
  readonly key: string;
  readonly title: string;
  readonly category: string;
  readonly primary: readonly InfoMetricRow[];
  readonly additional: readonly InfoMetricRow[];
  readonly description?: string;
}

interface BuildContext {
  readonly target: InspectTarget;
  readonly language: 'en' | 'fa';
  readonly t: Translate;
  readonly precision: number | null;
  readonly origin: BodyOrigin;
  readonly refraction: boolean;
  readonly utcMs: number;
  readonly frames: FrameContext;
  readonly bodies: BodyStates;
  readonly latitudeDeg: number;
  readonly construction: Construction;
  readonly evaluation: Readonly<Record<string, EvaluatedObject>>;
  readonly referenceDirections: Readonly<Record<string, Vec3>>;
  readonly satellites?: readonly KeplerianSatellite[];
  readonly observerSite?: { readonly latitudeDeg: number; readonly longitudeDeg: number; readonly heightM: number };
  readonly gmstDeg?: number;
}

const fmt = (value: number, precision: number | null, fallback = 2): string =>
  formatCoordinate(value, precision ?? fallback, fallback);

const kmText = (km: number): string => `${Math.round(km).toLocaleString('en-US')} km`;

function phaseName(elongationDeg: number, fa: boolean): string {
  if (elongationDeg < 15) return fa ? 'ماه نو' : 'New Moon';
  if (elongationDeg < 75) return fa ? 'هلال' : 'Crescent';
  if (elongationDeg < 105) return fa ? 'تربیع' : 'Quarter';
  if (elongationDeg < 165) return fa ? 'تحدب' : 'Gibbous';
  return fa ? 'بدر' : 'Full Moon';
}

function formatEot(minutes: number): string {
  const sign = minutes < 0 ? '−' : '+';
  const totalSec = Math.round(Math.abs(minutes) * 60);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${sign}${m}m ${String(s).padStart(2, '0')}s (${sign}${Math.abs(minutes).toFixed(2)} min)`;
}

const REF_META: Readonly<Record<string, { en: string; fa: string; catEn: string; catFa: string; descEn: string; descFa: string }>> = {
  zenith: { en: 'Zenith (Z)', fa: 'سرسو (Z)', catEn: 'Fundamental Point', catFa: 'نقطهٔ بنیادی', descEn: 'The point directly overhead along the local vertical.', descFa: 'نقطهٔ مستقیم بالای سر در امتداد شاقول ناظر.' },
  nadir: { en: 'Nadir', fa: 'پاسو', catEn: 'Fundamental Point', catFa: 'نقطهٔ بنیادی', descEn: 'The point directly underfoot, opposite the zenith.', descFa: 'نقطهٔ دقیقاً زیر پا و مقابل سرسو.' },
  ncp: { en: 'North Celestial Pole (NCP)', fa: 'قطب شمال سماوی (NCP)', catEn: 'Celestial Pole · J2000', catFa: 'قطب سماوی · J2000', descEn: 'Intersection of Earth’s mean J2000 rotation axis with the northern sky.', descFa: 'تقاطع محور چرخش میانگین زمین در مبدأ J2000 با نیم‌کرهٔ شمالی آسمان.' },
  scp: { en: 'South Celestial Pole (SCP)', fa: 'قطب جنوب سماوی (SCP)', catEn: 'Celestial Pole · J2000', catFa: 'قطب سماوی · J2000', descEn: 'Opposite the North Celestial Pole along the J2000 rotation axis.', descFa: 'نقطهٔ مقابل قطب شمال سماوی در امتداد محور چرخش J2000.' },
  'ncp-date': { en: 'North Celestial Pole (of date)', fa: 'قطب شمال سماوی (تاریخ)', catEn: 'Celestial Pole', catFa: 'قطب سماوی', descEn: 'True celestial north pole of date at altitude equal to latitude φ.', descFa: 'قطب شمال سماوی حقیقی تاریخ در ارتفاعی برابر با عرض جغرافیایی φ.' },
  'scp-date': { en: 'South Celestial Pole (of date)', fa: 'قطب جنوب سماوی (تاریخ)', catEn: 'Celestial Pole', catFa: 'قطب سماوی', descEn: 'True celestial south pole of date opposite NCP.', descFa: 'قطب جنوب سماوی حقیقی تاریخ در مقابل قطب شمال.' },
  nep: { en: 'North Ecliptic Pole (NEP)', fa: 'قطب شمال دایرةالبروج (NEP)', catEn: 'Ecliptic Pole', catFa: 'قطب دایرةالبروج', descEn: 'Normal to the ecliptic plane (ε ≈ 23.44° from NCP). Centre of the precession circle.', descFa: 'عمود بر صفحهٔ دایرةالبروج (با فاصلهٔ ≈۲۳.۴۴° از NCP) و مرکز دایرهٔ حرکت تقدیمی.' },
  sep: { en: 'South Ecliptic Pole (SEP)', fa: 'قطب جنوب دایرةالبروج (SEP)', catEn: 'Ecliptic Pole', catFa: 'قطب دایرةالبروج', descEn: 'Opposite the North Ecliptic Pole.', descFa: 'نقطهٔ مقابل قطب شمال دایرةالبروج.' },
  'vernal-equinox': { en: 'Vernal Equinox (γ)', fa: 'اعتدال بهاری (γ)', catEn: 'Equinox · Origin of RA', catFa: 'اعتدال · مبدأ بُعد', descEn: 'Ascending intersection of the ecliptic with the celestial equator (RA = 0h, λ = 0°).', descFa: 'نقطهٔ تقاطع صعودی دایرةالبروج با استوای سماوی (RA = 0h, λ = 0°).' },
  'autumnal-equinox': { en: 'Autumnal Equinox (♎)', fa: 'اعتدال پاییزی (♎)', catEn: 'Equinox', catFa: 'اعتدال', descEn: 'Descending intersection of the ecliptic with the celestial equator (RA = 12h, λ = 180°).', descFa: 'نقطهٔ تقاطع نزولی دایرةالبروج با استوای سماوی (RA = 12h, λ = 180°).' },
  north: { en: 'North (N)', fa: 'شمال (N)', catEn: 'Cardinal Point', catFa: 'جهت اصلی', descEn: 'Horizon intersection with the northern meridian (Az = 0°).', descFa: 'تقاطع افق با نصف‌النهار شمالی (سمت ۰°).' },
  east: { en: 'East (E)', fa: 'شرق (E)', catEn: 'Cardinal Point', catFa: 'جهت اصلی', descEn: 'Eastern intersection of the horizon and celestial equator (Az = 90°).', descFa: 'نقطهٔ شرقی افق و تقاطع با استوای سماوی (سمت ۹۰°).' },
  south: { en: 'South (S)', fa: 'جنوب (S)', catEn: 'Cardinal Point', catFa: 'جهت اصلی', descEn: 'Horizon intersection with the southern meridian (Az = 180°).', descFa: 'تقاطع افق با نصف‌النهار جنوبی (سمت ۱۸۰°).' },
  west: { en: 'West (W)', fa: 'غرب (W)', catEn: 'Cardinal Point', catFa: 'جهت اصلی', descEn: 'Western intersection of the horizon and celestial equator (Az = 270°).', descFa: 'نقطهٔ غربی افق و تقاطع با استوای سماوی (سمت ۲۷۰°).' },
};

export function buildObjectInfo(ctx: BuildContext): ObjectInfoViewModel | null {
  const { target, language, t, precision, origin, refraction, utcMs, frames, bodies, construction, evaluation, referenceDirections } = ctx;
  const fa = language === 'fa';
  const p = precision ?? 2;

  if (target.kind === 'body') {
    const summary = summarizeBody(target.id, bodies, frames, refraction);
    const chosen = origin === 'topocentric' ? summary.topocentric : summary.geocentric;
    const eq = chosen.angles.equatorial;
    const ecl = summary.geocentric.angles.ecliptic;
    const hor = summary.topocentric.angles.horizontal;
    const originName = t(origin === 'topocentric' ? 'body.originTopoShort' : 'body.originGeoShort');

    const primary: InfoMetricRow[] = [
      { label: fa ? 'بُعد (RA)' : 'RA', value: formatFrameLongitude('equatorial', eq, '—', p), ltr: true },
      { label: fa ? 'مِیل (Dec)' : 'Dec', value: formatFrameLatitude(eq, p), ltr: true },
      { label: fa ? 'سمت (Az)' : 'Az', value: formatFrameLongitude('horizontal', hor, '—', p), ltr: true },
      { label: fa ? 'ارتفاع (Alt)' : 'Alt', value: formatSignedCoordinate(summary.geometricAltitudeDeg, p, 2), ltr: true },
    ];

    if (target.id === 'moon') {
      const illum = moonIllumination(utcMs);
      const elongDeg = sunMoonSeparationDeg(bodies, 'geocentric');
      return {
        key: 'body:moon',
        title: fa ? 'ماه' : 'Moon',
        category: `${fa ? 'جرم سماوی' : 'Celestial Body'} · ${originName}`,
        primary,
        additional: [
          { label: fa ? 'روشنایی / فاز' : 'Illumination / Phase', value: `${fmt(illum.fraction * 100, 2)}% · ${phaseName(elongDeg, fa)}`, ltr: false },
          { label: fa ? 'جدایی زاویه‌ای از خورشید' : 'Elongation from Sun', value: `${fmt(elongDeg, 2)}°`, ltr: true },
          { label: fa ? 'طول / عرض دایرةالبروجی' : 'Ecliptic λ / β', value: `λ ${fmt(ecl.lonDeg ?? 0, 2)}° · β ${formatSignedCoordinate(ecl.latDeg, 2, 2)}`, ltr: true },
          { label: fa ? 'فاصله' : 'Distance', value: kmText(chosen.distanceKm), ltr: true },
          { label: fa ? 'قطر زاویه‌ای' : 'Angular diameter', value: `${fmt(chosen.angularDiameterDeg * 60, 2)}′`, ltr: true },
          { label: fa ? 'اختلاف منظر' : 'Parallax', value: `${fmt(summary.parallaxDeg, 2)}°`, ltr: true },
          { label: fa ? 'وضعیت نسبت به افق' : 'Horizon state', value: t(summary.aboveHorizon ? 'body.above' : 'body.below') },
        ],
      };
    }

    const eot = solarEquationOfTime(utcMs);
    const sunAu = chosen.distanceKm / 149_597_870.7;
    return {
      key: 'body:sun',
      title: fa ? 'خورشید' : 'Sun',
      category: `${fa ? 'جرم سماوی' : 'Celestial Body'} · ${originName}`,
      primary,
      additional: [
        { label: fa ? 'طول دایرةالبروجی (λ)' : 'Ecliptic λ', value: `${fmt(ecl.lonDeg ?? 0, 2)}°`, ltr: true },
        { label: fa ? 'معادلهٔ زمان (EoT)' : 'Equation of Time', value: formatEot(eot.minutes), ltr: true },
        { label: fa ? 'فاصله' : 'Distance', value: `${sunAu.toFixed(4)} AU (${kmText(chosen.distanceKm)})`, ltr: true },
        { label: fa ? 'قطر زاویه‌ای' : 'Angular diameter', value: `${fmt(chosen.angularDiameterDeg * 60, 2)}′`, ltr: true },
        { label: fa ? 'وضعیت روز/گرگ‌ومیش' : 'Sky state', value: t(`body.sunState.${sunState(summary.geometricAltitudeDeg)}` as MessageKey) },
        { label: fa ? 'وضعیت نسبت به افق' : 'Horizon state', value: t(summary.aboveHorizon ? 'body.above' : 'body.below') },
      ],
    };
  }

  if (target.kind === 'reference') {
    const dir = referenceDirections[target.id];
    const meta = REF_META[target.id];
    if (!dir || !meta) return null;
    const unit = normalizeKnownNonZero(dir);
    const angles = allFrameAngles(frames, unit);
    return {
      key: `ref:${target.id}`,
      title: fa ? meta.fa : meta.en,
      category: fa ? meta.catFa : meta.catEn,
      description: fa ? meta.descFa : meta.descEn,
      primary: [
        { label: fa ? 'بُعد (RA)' : 'RA', value: formatFrameLongitude('equatorial', angles.equatorial, '—', p), ltr: true },
        { label: fa ? 'مِیل (Dec)' : 'Dec', value: formatFrameLatitude(angles.equatorial, p), ltr: true },
        { label: fa ? 'سمت (Az)' : 'Az', value: formatFrameLongitude('horizontal', angles.horizontal, '—', p), ltr: true },
        { label: fa ? 'ارتفاع (Alt)' : 'Alt', value: formatSignedCoordinate(angles.horizontal.latDeg, p, 2), ltr: true },
      ],
      additional: [
        { label: fa ? 'دایرةالبروجی (λ / β)' : 'Ecliptic λ / β', value: `λ ${formatFrameLongitude('ecliptic', angles.ecliptic, '—', p)} · β ${formatFrameLatitude(angles.ecliptic, p)}`, ltr: true },
        { label: fa ? 'کهکشانی (l / b)' : 'Galactic l / b', value: `l ${formatFrameLongitude('galactic', angles.galactic, '—', p)} · b ${formatFrameLatitude(angles.galactic, p)}`, ltr: true },
        { label: fa ? 'عرض ناظر (φ)' : 'Observer φ', value: formatSignedCoordinate(ctx.latitudeDeg, p, 2), ltr: true },
      ],
    };
  }

  if (target.kind === 'kepler-sat') {
    const sat = ctx.satellites?.find((s) => s.id === target.satId);
    if (!sat || !ctx.observerSite) return null;
    const st = propagateKepler(sat, utcMs);
    const gmstDeg = ctx.gmstDeg ?? 0;
    const tp = computeKeplerTopocentric(st, ctx.observerSite.latitudeDeg, ctx.observerSite.longitudeDeg, ctx.observerSite.heightM, gmstDeg);
    const markerTitles: Record<typeof target.marker, { en: string; fa: string }> = {
      body: { en: sat.name, fa: sat.name },
      asc: { en: `${sat.name} · Ascending Node (Ω)`, fa: `${sat.name} · گره صعودی (Ω)` },
      desc: { en: `${sat.name} · Descending Node (☋)`, fa: `${sat.name} · گره نزولی (☋)` },
      perigee: { en: `${sat.name} · Perigee (P)`, fa: `${sat.name} · حضیض زمینی (P)` },
      apogee: { en: `${sat.name} · Apogee (A)`, fa: `${sat.name} · اوج زمینی (A)` },
    };
    const kp =
      target.marker === 'asc'
        ? st.keyPoints.ascendingNode
        : target.marker === 'desc'
          ? st.keyPoints.descendingNode
          : target.marker === 'perigee'
            ? st.keyPoints.perigee
            : target.marker === 'apogee'
              ? st.keyPoints.apogee
              : null;
    const rad = kp ? kp.radiusKm : st.radiusKm;
    const spd = kp ? kp.speedKmS : st.speedKmS;
    return {
      key: `kepler:${sat.id}:${target.marker}`,
      title: fa ? markerTitles[target.marker].fa : markerTitles[target.marker].en,
      category: fa ? 'ماهواره کپلری' : 'Keplerian Satellite',
      primary: [
        { label: fa ? 'ارتفاع (Alt)' : 'Alt', value: `${formatCoordinate(tp.altitudeDeg, 2, 2)}°`, ltr: true },
        { label: fa ? 'سمت (Az)' : 'Az', value: `${formatCoordinate(tp.azimuthDeg, 2, 2)}°`, ltr: true },
        { label: fa ? 'فاصله مایل (ρ)' : 'Slant Range', value: `${tp.slantRangeKm.toFixed(2)} km`, ltr: true },
        { label: fa ? 'سرعت (v)' : 'Speed', value: `${spd.toFixed(2)} km/s`, ltr: true },
        { label: fa ? 'وضعیت' : 'Visibility', value: tp.aboveHorizon ? (fa ? 'بالای افق' : 'Above horizon') : (fa ? 'زیر افق' : 'Below horizon') },
      ],
      additional: [
        { label: fa ? 'نیم‌قطر بزرگ (a)' : 'Semi-major axis (a)', value: `${sat.semiMajorAxisKm.toFixed(2)} km`, ltr: true },
        { label: fa ? 'خروج از مرکز (e)' : 'Eccentricity (e)', value: sat.eccentricity.toFixed(4), ltr: true },
        { label: fa ? 'میل مداری (i)' : 'Inclination (i)', value: `${sat.inclinationDeg.toFixed(2)}°`, ltr: true },
        { label: fa ? 'گره صعودی (Ω)' : 'RAAN (Ω)', value: `${st.effRaanDeg.toFixed(2)}°`, ltr: true },
        { label: fa ? 'شناسه حضیض (ω)' : 'Arg. of Perigee (ω)', value: `${st.effArgPeriapsisDeg.toFixed(2)}°`, ltr: true },
        { label: fa ? 'آنومالی حقیقی (ν)' : 'True Anomaly (ν)', value: `${((st.trueAnomalyRad * 180) / Math.PI).toFixed(2)}°`, ltr: true },
        { label: fa ? 'دوره تناوب (T)' : 'Period (T)', value: `${st.periodMin.toFixed(2)} min (${st.periodS.toFixed(0)} s)`, ltr: true },
        { label: fa ? 'شعاع لحظه‌ای (r)' : 'Radius (r)', value: `${rad.toFixed(2)} km`, ltr: true },
        { label: fa ? 'حضیض / اوج (r_p / r_a)' : 'Perigee / Apogee', value: `${st.perigeeRadiusKm.toFixed(2)} / ${st.apogeeRadiusKm.toFixed(2)} km`, ltr: true },
        { label: fa ? 'سرعت حضیض / اوج' : 'v_p / v_a', value: `${st.perigeeSpeedKmS.toFixed(2)} / ${st.apogeeSpeedKmS.toFixed(2)} km/s`, ltr: true },
        { label: fa ? 'زیرماهواره (φ, λ)' : 'Sub-satellite (φ, λ)', value: `${tp.subLatDeg.toFixed(2)}°, ${tp.subLonDeg.toFixed(2)}°`, ltr: true },
        { label: fa ? 'اختلاف منظر (ناظر − مرکز)' : 'Parallax (topo − geo)', value: `${tp.parallaxDeg.toFixed(2)}°`, ltr: true },
        { label: fa ? 'تقدیمی J₂' : 'J₂ Precession', value: sat.j2Precession ? (fa ? 'فعال' : 'ON') : (fa ? 'خاموش' : 'OFF') },
      ],
    };
  }

  if (target.kind === 'polar-triangle') {
    const norm = (v: Vec3) => normalizeKnownNonZero(v);
    const a = norm([0.85, 0.25, 0.45]);
    const b = norm([0.2, 0.92, 0.34]);
    const c = norm([0.28, 0.22, 0.93]);
    const pt = buildPolarTriangle(a, b, c);
    if (!pt) return null;
    const deg = 180 / Math.PI;
    const side = (u: Vec3, v: Vec3) =>
      angularSeparation(normalizeKnownNonZero(u), normalizeKnownNonZero(v)) * deg;
    const sBC = side(b, c);
    const sCA = side(c, a);
    const sAB = side(a, b);
    const pBC = side(pt.bPrime, pt.cPrime);
    const pCA = side(pt.cPrime, pt.aPrime);
    const pAB = side(pt.aPrime, pt.bPrime);
    const sumSrc = (180 - pBC) + (180 - pCA) + (180 - pAB);
    const excessDeg = sumSrc - 180;
    const excessRad = excessDeg / deg;
    return {
      key: 'polar-triangle',
      title: fa ? 'مثلث قطبی ABC / A′B′C′' : 'Polar Triangle ABC / A′B′C′',
      category: fa ? 'هندسهٔ کروی · اسمارت §۱۱' : 'Spherical Geometry · Smart §11',
      description: fa
        ? 'هر ضلع مثلث قطبی مکمل زاویهٔ متناظر در مثلث اصلی است (a′ = 180° − A).'
        : 'Each side of the polar triangle is supplementary to the opposite angle of ABC (a′ = 180° − A).',
      primary: [
        { label: fa ? 'مجموع زوایا' : 'Angle sum', value: `${fmt(sumSrc, p)}°`, ltr: true },
        { label: fa ? 'اضافه کروی (E)' : 'Excess (E)', value: `${fmt(excessDeg, p)}°`, ltr: true },
        { label: fa ? 'مساحت (Ω)' : 'Area (Ω)', value: `${excessRad.toFixed(4)} sr · ${steradiansToSqDeg(excessRad).toFixed(1)} deg²`, ltr: true },
      ],
      additional: [
        { label: 'ABC sides (BC, CA, AB)', value: `${fmt(sBC, 2)}°, ${fmt(sCA, 2)}°, ${fmt(sAB, 2)}°`, ltr: true },
        { label: 'A′B′C′ sides (a′, b′, c′)', value: `${fmt(pBC, 2)}°, ${fmt(pCA, 2)}°, ${fmt(pAB, 2)}°`, ltr: true },
        { label: fa ? 'زاویه‌های ABC' : 'ABC angles (∠A, ∠B, ∠C)', value: `${fmt(180 - pBC, 2)}°, ${fmt(180 - pCA, 2)}°, ${fmt(180 - pAB, 2)}°`, ltr: true },
      ],
    };
  }

  const obj = construction.objects[target.id];
  const ev = evaluation[target.id];
  if (!obj || !ev || ev.status !== 'ok') return null;
  const deg = 180 / Math.PI;
  const name = displayName(construction, obj);

  if (ev.kind === 'point' && obj.kind === 'point') {
    const angles = allFrameAngles(frames, ev.direction);
    return {
      key: `c:${obj.id}`,
      title: name,
      category: fa ? 'نقطهٔ ساخته‌شده' : 'Constructed Point',
      primary: [
        { label: fa ? 'بُعد (RA)' : 'RA', value: formatFrameLongitude('equatorial', angles.equatorial, '—', p), ltr: true },
        { label: fa ? 'مِیل (Dec)' : 'Dec', value: formatFrameLatitude(angles.equatorial, p), ltr: true },
        { label: fa ? 'سمت (Az)' : 'Az', value: formatFrameLongitude('horizontal', angles.horizontal, '—', p), ltr: true },
        { label: fa ? 'ارتفاع (Alt)' : 'Alt', value: formatSignedCoordinate(angles.horizontal.latDeg, p, 2), ltr: true },
      ],
      additional: [
        { label: fa ? 'دایرةالبروجی (λ / β)' : 'Ecliptic λ / β', value: `λ ${formatFrameLongitude('ecliptic', angles.ecliptic, '—', p)} · β ${formatFrameLatitude(angles.ecliptic, p)}`, ltr: true },
        { label: fa ? 'کهکشانی (l / b)' : 'Galactic l / b', value: `l ${formatFrameLongitude('galactic', angles.galactic, '—', p)} · b ${formatFrameLatitude(angles.galactic, p)}`, ltr: true },
        { label: t('binding.label'), value: t(obj.binding === 'pole-of-date' ? 'binding.poleOfDate' : obj.binding === 'inertial' ? 'binding.inertial' : obj.binding === 'satellite' ? 'binding.satellite' : obj.binding === 'body' ? 'binding.label' : 'binding.horizon') },
      ],
    };
  }

  if (ev.kind === 'arc' && obj.kind === 'arc') {
    const aName = getPoint(construction, obj.from)?.label ?? '?';
    const bName = getPoint(construction, obj.to)?.label ?? '?';
    return {
      key: `c:${obj.id}`,
      title: name,
      category: fa ? 'کمان دایرهٔ عظیمه' : 'Great-Circle Arc',
      primary: [
        { label: fa ? 'طول کمان' : 'Arc length', value: `${fmt(ev.arc.length * deg, p)}° (${ev.arc.length.toFixed(4)} rad)`, ltr: true },
        { label: fa ? 'دو سر کمان' : 'Endpoints', value: `${aName} → ${bName}`, ltr: true },
      ],
      additional: [
        { label: fa ? 'نوع کمان' : 'Type', value: ev.arc.isMinor ? t('sel.minor') : t('sel.major') },
        { label: fa ? 'حالت پایداری' : 'Conditioning', value: ev.arc.conditioning.level },
      ],
    };
  }

  if (ev.kind === 'triangle' && obj.kind === 'triangle') {
    const tri = ev.triangle;
    const vLabels = obj.vertices.map((id) => getPoint(construction, id)?.label?.trim() ?? '');
    const custom = vLabels.length === 3 && vLabels.every(Boolean);
    const sLabels = custom ? [`${vLabels[1]}${vLabels[2]}`, `${vLabels[2]}${vLabels[0]}`, `${vLabels[0]}${vLabels[1]}`] : ['a', 'b', 'c'];
    const aLabels = custom ? vLabels.map((l) => `∠${l}`) : ['A', 'B', 'C'];
    return {
      key: `c:${obj.id}`,
      title: `${fa ? 'مثلث کروی' : 'Spherical Triangle'} ${custom ? vLabels.join('') : name}`,
      category: fa ? 'مثلث کروی' : 'Spherical Triangle',
      primary: [
        { label: fa ? 'مجموع زوایا' : 'Angle sum', value: `${fmt(tri.angleSum * deg, p)}°`, ltr: true },
        { label: fa ? 'اضافه کروی (E)' : 'Excess (E)', value: `${fmt(tri.solidAngle * deg, p)}°`, ltr: true },
        { label: fa ? 'مساحت (Ω)' : 'Area (Ω)', value: `${tri.solidAngle.toFixed(4)} sr · ${steradiansToSqDeg(tri.solidAngle).toFixed(1)} deg²`, ltr: true },
      ],
      additional: [
        { label: fa ? 'اضلاع' : 'Sides', value: tri.sides.map((s, i) => `${sLabels[i]}=${fmt(s * deg, p)}°`).join(' · '), ltr: true },
        { label: fa ? 'زوایا' : 'Angles', value: tri.angles.map((a, i) => `${aLabels[i]}=${fmt(a * deg, p)}°`).join(' · '), ltr: true },
        { label: fa ? 'محیط' : 'Perimeter', value: `${fmt(tri.perimeter * deg, p)}°`, ltr: true },
        { label: fa ? 'جهت‌گیری' : 'Orientation', value: tri.orientation === 'counterclockwise' ? t('sel.ccw') : t('sel.cw') },
      ],
    };
  }

  if (ev.kind === 'great-circle') {
    const pole = allFrameAngles(frames, ev.circle.normal).equatorial;
    const inclination = 90 - Math.abs(pole.latDeg);
    return {
      key: `c:${obj.id}`,
      title: name,
      category: fa ? 'دایرهٔ عظیمه' : 'Great Circle',
      primary: [
        { label: fa ? 'قطب (RA / Dec)' : 'Pole RA / Dec', value: `${formatFrameLongitude('equatorial', pole, '—', p)}, ${formatFrameLatitude(pole, p)}`, ltr: true },
        { label: fa ? 'میل نسبت به استوا' : 'Inclination', value: `${fmt(inclination, p)}°`, ltr: true },
      ],
      additional: [
        { label: fa ? 'محیط (R=1)' : 'Circumference (R=1)', value: `2π = ${(2 * Math.PI).toFixed(4)} rad (360°)`, ltr: true },
      ],
    };
  }

  if (ev.kind === 'small-circle') {
    const pole = allFrameAngles(frames, ev.circle.pole).equatorial;
    return {
      key: `c:${obj.id}`,
      title: name,
      category: fa ? 'دایرهٔ صغیره' : 'Small Circle',
      primary: [
        { label: fa ? 'شعاع زاویه‌ای (ρ)' : 'Angular radius (ρ)', value: `${fmt(ev.circle.angularRadius * deg, p)}°`, ltr: true },
        { label: fa ? 'قطب (RA / Dec)' : 'Pole RA / Dec', value: `${formatFrameLongitude('equatorial', pole, '—', p)}, ${formatFrameLatitude(pole, p)}`, ltr: true },
      ],
      additional: [
        { label: fa ? 'فاصله صفحه از مرکز' : 'Plane offset', value: ev.circle.planeOffset.toFixed(4), ltr: true },
        { label: fa ? 'شعاع اقلیدسی' : 'Euclidean radius', value: ev.circle.euclideanRadius.toFixed(4), ltr: true },
        { label: fa ? 'محیط (R=1)' : 'Circumference (R=1)', value: `2π·sin ρ = ${(2 * Math.PI * ev.circle.euclideanRadius).toFixed(4)}`, ltr: true },
      ],
    };
  }

  return null;
}
