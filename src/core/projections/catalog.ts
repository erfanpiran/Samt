/**
 * Pure projection catalog & metadata (zero DOM/React/Three/Zustand imports).
 * Covers all 6 projections from "درسنامه تسطیح.pdf" (11th IOAA Team I.R. Iran) plus
 * 5 canonical Stellarium / astrophysical projections.
 */

export type ProjectionId =
  | 'equirectangular'
  | 'lambert-cylindrical'
  | 'mercator'
  | 'stereographic'
  | 'gnomonic'
  | 'lambert-azimuthal'
  | 'azimuthal-equidistant'
  | 'orthographic'
  | 'mollweide'
  | 'hammer-aitoff'
  | 'sinusoidal';

export type ProjectionCategory = 'cylindrical' | 'azimuthal' | 'pseudocylindrical';

export type ProjectionProperty =
  | 'equal-area'
  | 'conformal'
  | 'equidistant'
  | 'circles-to-circles'
  | 'great-circles-to-lines'
  | 'full-sky'
  | 'hemisphere';

export interface ProjectionBounds {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly shape: 'rect' | 'disk' | 'ellipse' | 'sinusoid';
}

export interface ProjectionSpec {
  readonly id: ProjectionId;
  readonly category: ProjectionCategory;
  readonly supportsObliqueCenter: boolean;
  readonly nameEn: string;
  readonly nameFa: string;
  readonly formula: string;
  readonly inverseFormula: string;
  readonly properties: readonly ProjectionProperty[];
  readonly maxAlphaDeg?: number;
  readonly maxAbsLatDeg?: number;
  readonly pdfRef?: string;
  readonly noteEn: string;
  readonly noteFa: string;
}

const PI = Math.PI;
const SQRT2 = Math.SQRT2;
const MERCATOR_MAX_LAT_RAD = (85.05112878 * PI) / 180;
export const MERCATOR_MAX_Y = Math.log(Math.tan(PI / 4 + MERCATOR_MAX_LAT_RAD / 2));

export const PROJECTION_CATEGORIES: readonly { id: ProjectionCategory; nameEn: string; nameFa: string }[] = [
  { id: 'cylindrical', nameEn: 'Cylindrical', nameFa: 'استوانه‌ای' },
  { id: 'azimuthal', nameEn: 'Azimuthal / Planar', nameFa: 'سمتی / صفحه‌ای' },
  { id: 'pseudocylindrical', nameEn: 'Pseudocylindrical / Full-Sky', nameFa: 'شبه‌استوانه‌ای / تمام‌آسمان' },
];

export const PROJECTION_SPECS: readonly ProjectionSpec[] = [
  {
    id: 'equirectangular',
    category: 'cylindrical',
    supportsObliqueCenter: false,
    nameEn: 'Equirectangular (Plate Carrée)',
    nameFa: 'استوانه‌ای ساده (Plate Carrée)',
    formula: 'x = Δλ,  y = φ',
    inverseFormula: 'λ = λ₀ + x,  φ = y',
    properties: ['equidistant', 'full-sky'],
    pdfRef: 'pp. 3–5',
    noteEn: 'Uniform degree grid; poles stretch into horizontal lines.',
    noteFa: 'شبکهٔ یکنواخت طول و عرض؛ قطب‌ها به خط افقی کشیده می‌شوند.',
  },
  {
    id: 'lambert-cylindrical',
    category: 'cylindrical',
    supportsObliqueCenter: false,
    nameEn: 'Lambert Cylindrical Equal-Area',
    nameFa: 'استوانه‌ای حافظ مساحت (لامبرت)',
    formula: 'x = Δλ,  y = sin φ',
    inverseFormula: 'λ = λ₀ + x,  φ = arcsin(y)',
    properties: ['equal-area', 'full-sky'],
    pdfRef: 'pp. 6–10',
    noteEn: 'Compresses parallels toward poles to preserve area (dA′ = dA).',
    noteFa: 'فاصلهٔ مدارها نزدیک قطب کم می‌شود تا مساحت حفظ شود (dA′ = dA).',
  },
  {
    id: 'mercator',
    category: 'cylindrical',
    supportsObliqueCenter: false,
    nameEn: 'Mercator (Conformal)',
    nameFa: 'مرکاتور (حافظ زاویه)',
    formula: 'x = Δλ,  y = ln tan(π/4 + φ/2)',
    inverseFormula: 'λ = λ₀ + x,  φ = 2 arctan(eʸ) − π/2',
    properties: ['conformal'],
    maxAbsLatDeg: 85.0511,
    pdfRef: 'pp. 11–14',
    noteEn: 'Preserves angles locally; area scales as sec²φ (clipped at ±85.05°).',
    noteFa: 'زوایا را حفظ می‌کند؛ مقیاس مساحت برابر sec²φ است (برش در ±85.05°).',
  },
  {
    id: 'stereographic',
    category: 'azimuthal',
    supportsObliqueCenter: true,
    nameEn: 'Stereographic / Astrolabe',
    nameFa: 'استریوگرافیک / اسطرلاب',
    formula: 'r = (2R + d) tan(α/2),  θ = az',
    inverseFormula: 'α = 2 arctan(r / (2R + d))',
    properties: ['conformal', 'circles-to-circles'],
    maxAlphaDeg: 150,
    pdfRef: 'pp. 14–21',
    noteEn: 'Conformal and maps every sphere circle to a plane circle or line. d = 0 gives the Astrolabe tangent plane.',
    noteFa: 'حافظ زاویه است و هر دایره روی کره را به دایره (یا خط) می‌نگارد. d = 0 صفحهٔ مماس اسطرلاب است.',
  },
  {
    id: 'gnomonic',
    category: 'azimuthal',
    supportsObliqueCenter: true,
    nameEn: 'Gnomonic / Perspective',
    nameFa: 'عادی / پرسپکتیو (گنومونیک)',
    formula: 'r = R tan α,  θ = az',
    inverseFormula: 'α = arctan(r / R)',
    properties: ['great-circles-to-lines', 'hemisphere'],
    maxAlphaDeg: 72,
    pdfRef: 'pp. 21–22',
    noteEn: 'Maps every great circle to a straight line (valid for α < 90°, clipped at 72°).',
    noteFa: 'هر دایرهٔ عظیمه را به خط راست می‌نگارد (معتبر برای α < 90°، برش در 72°).',
  },
  {
    id: 'lambert-azimuthal',
    category: 'azimuthal',
    supportsObliqueCenter: true,
    nameEn: 'Lambert Azimuthal (Equal-Area Fisheye)',
    nameFa: 'چشم‌ماهی حافظ مساحت (لامبرت)',
    formula: 'r = R√(2(1 − cos α)) = 2R sin(α/2),  θ = az',
    inverseFormula: 'α = 2 arcsin(r / 2R)',
    properties: ['equal-area', 'full-sky'],
    maxAlphaDeg: 180,
    pdfRef: 'Appendix 1, pp. 23–26',
    noteEn: 'Maps the entire sphere inside a disk of radius 2R with exact equal area (dA′ = dA).',
    noteFa: 'تمام کره را با حفظ دقیق مساحت درون دیسکی به شعاع 2R می‌نگارد (dA′ = dA).',
  },
  {
    id: 'azimuthal-equidistant',
    category: 'azimuthal',
    supportsObliqueCenter: true,
    nameEn: 'Azimuthal Equidistant (Fisheye)',
    nameFa: 'چشم‌ماهی هم‌فاصله (استلاریوم)',
    formula: 'r = R α,  θ = az',
    inverseFormula: 'α = r / R',
    properties: ['equidistant', 'full-sky'],
    maxAlphaDeg: 180,
    noteEn: 'Distances and azimuths from the center point are true everywhere inside r ≤ πR.',
    noteFa: 'فاصله و سمت نسبت به مرکز در سراسر دیسک r ≤ πR دقیق است.',
  },
  {
    id: 'orthographic',
    category: 'azimuthal',
    supportsObliqueCenter: true,
    nameEn: 'Orthographic',
    nameFa: 'عمودی / ارتوگرافیک',
    formula: 'r = R sin α,  θ = az',
    inverseFormula: 'α = arcsin(r / R)',
    properties: ['hemisphere'],
    maxAlphaDeg: 90,
    noteEn: 'Parallel view from infinity showing one visible hemisphere.',
    noteFa: 'نمای موازی از بی‌نهایت که یک نیم‌کره را نمایش می‌دهد.',
  },
  {
    id: 'mollweide',
    category: 'pseudocylindrical',
    supportsObliqueCenter: false,
    nameEn: 'Mollweide',
    nameFa: 'مولوایده (تمام‌آسمان)',
    formula: '2ψ + sin 2ψ = π sin φ,  x = (2√2/π) Δλ cos ψ,  y = √2 sin ψ',
    inverseFormula: 'ψ = arcsin(y/√2),  φ = arcsin((2ψ+sin 2ψ)/π)',
    properties: ['equal-area', 'full-sky'],
    noteEn: 'Equal-area 2:1 ellipse widely used for CMB & all-sky catalogs.',
    noteFa: 'بیضی ۲:۱ حافظ مساحت، پرکاربرد در نقشه‌های تمام‌آسمان و اخترفیزیک.',
  },
  {
    id: 'hammer-aitoff',
    category: 'pseudocylindrical',
    supportsObliqueCenter: false,
    nameEn: 'Hammer-Aitoff',
    nameFa: 'هامر-آیتوف (تمام‌آسمان)',
    formula: 'z = √(1+cos φ cos(Δλ/2)),  x = 2√2 cos φ sin(Δλ/2)/z,  y = √2 sin φ/z',
    inverseFormula: 'z = √(1 − (x/4)² − (y/2)²),  φ = arcsin(z·y),  Δλ = 2 atan2(z·x/2, 2z²−1)',
    properties: ['equal-area', 'full-sky'],
    noteEn: 'Equal-area 2:1 ellipse with gentler outer curvature than Mollweide.',
    noteFa: 'بیضی ۲:۱ حافظ مساحت با اعوجاج ملایم‌تر در لبه‌ها (حالت تمام‌آسمان استلاریوم).',
  },
  {
    id: 'sinusoidal',
    category: 'pseudocylindrical',
    supportsObliqueCenter: false,
    nameEn: 'Sinusoidal',
    nameFa: 'سینوسی',
    formula: 'x = Δλ cos φ,  y = φ',
    inverseFormula: 'φ = y,  Δλ = x / cos φ',
    properties: ['equal-area', 'equidistant', 'full-sky'],
    noteEn: 'Equal-area and equidistant along every parallel and the central meridian.',
    noteFa: 'حافظ مساحت و هم‌فاصله روی تمام مدارها و نصف‌النهار مرکزی.',
  },
];

export const PROJECTION_MAP: Readonly<Record<ProjectionId, ProjectionSpec>> = Object.fromEntries(
  PROJECTION_SPECS.map((s) => [s.id, s]),
) as Record<ProjectionId, ProjectionSpec>;

export const PROPERTY_LABELS: Readonly<Record<ProjectionProperty, { en: string; fa: string }>> = {
  'equal-area': { en: 'Equal-Area', fa: 'حافظ مساحت' },
  conformal: { en: 'Conformal', fa: 'حافظ زاویه' },
  equidistant: { en: 'Equidistant', fa: 'هم‌فاصله' },
  'circles-to-circles': { en: 'Circles → Circles', fa: 'دایره ← دایره' },
  'great-circles-to-lines': { en: 'Great circles → Lines', fa: 'عظیمه ← خط' },
  'full-sky': { en: 'Full Sphere', fa: 'تمام کره' },
  hemisphere: { en: 'Hemisphere', fa: 'نیم‌کره' },
};

export function projectionBounds(id: ProjectionId, planeOffsetD = 0): ProjectionBounds {
  switch (id) {
    case 'equirectangular':
      return { xMin: -PI, xMax: PI, yMin: -PI / 2, yMax: PI / 2, shape: 'rect' };
    case 'lambert-cylindrical':
      return { xMin: -PI, xMax: PI, yMin: -1, yMax: 1, shape: 'rect' };
    case 'mercator':
      return { xMin: -PI, xMax: PI, yMin: -MERCATOR_MAX_Y, yMax: MERCATOR_MAX_Y, shape: 'rect' };
    case 'stereographic': {
      const d = Math.max(-1, Math.min(2, planeOffsetD));
      const rMax = (2 + d) * Math.tan(((150 * PI) / 180) / 2);
      return { xMin: -rMax, xMax: rMax, yMin: -rMax, yMax: rMax, shape: 'disk' };
    }
    case 'gnomonic': {
      const rMax = Math.tan((72 * PI) / 180);
      return { xMin: -rMax, xMax: rMax, yMin: -rMax, yMax: rMax, shape: 'disk' };
    }
    case 'lambert-azimuthal':
      return { xMin: -2, xMax: 2, yMin: -2, yMax: 2, shape: 'disk' };
    case 'azimuthal-equidistant':
      return { xMin: -PI, xMax: PI, yMin: -PI, yMax: PI, shape: 'disk' };
    case 'orthographic':
      return { xMin: -1, xMax: 1, yMin: -1, yMax: 1, shape: 'disk' };
    case 'mollweide':
    case 'hammer-aitoff':
      return { xMin: -2 * SQRT2, xMax: 2 * SQRT2, yMin: -SQRT2, yMax: SQRT2, shape: 'ellipse' };
    case 'sinusoidal':
      return { xMin: -PI, xMax: PI, yMin: -PI / 2, yMax: PI / 2, shape: 'sinusoid' };
  }
}
