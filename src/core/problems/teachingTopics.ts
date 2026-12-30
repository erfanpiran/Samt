/**
 * 8 Fundamental Standalone Spherical Astronomy Topics (Stage P25, pure core).
 * Grounded in W. M. Smart (Ch. 1–2), Mohin Problem Sets (Series 1–5), and Koravi Ch. 14.
 * Every topic carries an explicit `visibleGuides` isolation mask and full multi-step proofs.
 */

import type { DisplayOptions } from '../../shared/viewTypes';
import type { LocalizedText } from './schema';

export interface ProofStep {
  readonly heading: LocalizedText;
  readonly body: LocalizedText;
  readonly equation?: string;
}

export interface TeachingStep {
  readonly id: string;
  readonly title: LocalizedText;
  readonly body: LocalizedText;
  readonly formula: string;
  readonly proofSteps: readonly ProofStep[];
  readonly view: 'sphere' | 'map' | 'observer' | 'gnomon' | 'experiments' | 'eclipses' | 'satellites';
  readonly dateUtc: string;
  readonly observer: { readonly latDeg: number; readonly lonDeg: number; readonly heightM: number };
  readonly visibleGuides: Partial<Record<keyof DisplayOptions, boolean>>;
  readonly overlay?:
    | 'pzx-triangle'
    | 'polar-triangle'
    | 'circumpolar-cap'
    | 'triple-sun-paths'
    | 'twilight-shells'
    | 'sundial-hour-lines'
    | 'eot-chart'
    | 'spherical-area'
    | 'precession-cone'
    | 'great-circle-path';
  readonly cameraTarget?: readonly [number, number, number];
  readonly smartDiagramStep?: 0 | 1 | 2 | 3;
}

export type TeachingDifficulty = 'foundation' | 'intermediate' | 'advanced';

export interface TeachingLiveAction {
  readonly view: 'sphere' | 'map' | 'observer' | 'gnomon' | 'experiments' | 'satellites';
  readonly label: LocalizedText;
  readonly presetId?: 'octant' | 'great-vs-small' | 'solstice-gnomon' | 'conic-analemmatic';
}

export interface TeachingTopic {
  readonly id: string;
  readonly title: LocalizedText;
  readonly subtitle: LocalizedText;
  readonly difficulty?: TeachingDifficulty;
  readonly durationMin?: number;
  readonly liveAction?: TeachingLiveAction;
  readonly steps: readonly TeachingStep[];
}

const TEHRAN = { latDeg: 35.6892, lonDeg: 51.389, heightM: 1190 } as const;

export const TEACHING_TOPICS: readonly TeachingTopic[] = [
  {
    id: 'topic-01-trig-proofs',
    title: { en: '1. Spherical Trigonometry & Reference Triangle', fa: '۱. مثلثات کروی و مثلث مرجع' },
    subtitle: { en: 'Smart Ch. 1 §§1–10: Cosine, Sine, Four-Parts & Napier proofs', fa: 'اسمارت فصل ۱: اثبات کسینوس‌ها، سینوس‌ها، چهار جزء و قواعد نپر' },
    steps: [
      {
        id: 't1-ref',
        title: { en: 'Reference Spherical Triangle ABC', fa: 'مثلث کروی مرجع ABC' },
        body: {
          en: 'On a unit sphere centered at O, three great-circle arcs form triangle ABC. Each side equals the central angle subtended at O, and each interior angle equals the planar angle between tangents at that vertex.',
          fa: 'روی کرهٔ واحد به مرکز O، سه کمان دایرهٔ عظیمه مثلث ABC را می‌سازند. هر ضلع برابر زاویهٔ مرکزی مقابل در O و هر زاویهٔ داخلی برابر زاویهٔ بین مماس‌های دو کمان در آن رأس است.',
        },
        formula: '0 < a + b + c < 2π,    π < A + B + C < 3π',
        proofSteps: [
          {
            heading: { en: 'Central angle measure', fa: 'اندازهٔ کمانی اضلاع' },
            body: {
              en: 'By definition on the unit sphere (OA = OB = OC = 1), side a = ∠BOC, side b = ∠COA, and side c = ∠AOB.',
              fa: 'روی کرهٔ واحد (OA = OB = OC = 1)، اندازهٔ اضلاع عبارت است از: a = ∠BOC، b = ∠COA و c = ∠AOB.',
            },
            equation: 'a = ∠BOC,   b = ∠COA,   c = ∠AOB ∈ (0, π)',
          },
          {
            heading: { en: 'Tangent plane angle', fa: 'زاویهٔ کروی میان مماس‌ها' },
            body: {
              en: 'Draw tangents AT (to arc AB) and AU (to arc AC) in the tangent plane at A. Both are perpendicular to radius OA, so ∠TAU = A.',
              fa: 'مماس‌های AT (بر کمان AB) و AU (بر کمان AC) را در صفحهٔ مماس در A رسم کنید. هر دو بر شعاع OA عمودند، پس ∠TAU = A.',
            },
          },
        ],
        view: 'sphere',
        dateUtc: '2026-03-20T12:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showBackSide: true, showLabels: true },
        overlay: 'spherical-area',
        cameraTarget: [1, 1, 1],
        smartDiagramStep: 0,
      },
      {
        id: 't1-cos',
        title: { en: 'Proof of the Spherical Cosine Formula', fa: 'اثبات قانون کسینوس‌های کروی' },
        body: {
          en: 'Construct tangents AT and AU meeting extended radii OB and OC at T and U. Equating TU² from planar triangles △OTU and △ATU proves the fundamental Cosine Law.',
          fa: 'مماس‌های AT و AU را تا برخورد با امتداد شعاع‌های OB و OC در T و U امتداد دهید. با مساوی قرار دادن TU² در دو مثلث مسطحهٔ OTU و ATU، قانون بنیادین کسینوس‌ها ثابت می‌شود.',
        },
        formula: 'cos a = cos b cos c + sin b sin c cos A',
        proofSteps: [
          {
            heading: { en: 'Step 1 — Right triangles △OAT and △OAU', fa: 'گام ۱ — مثلث‌های قائم‌الزاویهٔ OAT و OAU' },
            body: {
              en: 'Since ∠OAT = ∠OAU = 90° and OA = 1, the tangent and secant lengths are immediately obtained (assuming b, c < 90°; the algebraic result extends identically to obtuse sides).',
              fa: 'چون ∠OAT = ∠OAU = 90° و OA = 1 است، طول مماس‌ها و وترها مستقیماً به دست می‌آید (برای b, c < 90°؛ نتیجهٔ جبری برای اضلاع منفرجه نیز دقیقاً برقرار است).',
            },
            equation: 'AT = tan c,   AU = tan b,   OT = sec c,   OU = sec b',
          },
          {
            heading: { en: 'Step 2 — Planar Law of Cosines for TU²', fa: 'گام ۲ — قانون کسینوس مسطحه برای TU²' },
            body: {
              en: 'Apply the Euclidean cosine rule to △OTU (included angle ∠TOU = a) and to △ATU (included angle ∠TAU = A).',
              fa: 'قانون کسینوس‌های اقلیدسی را در مثلث OTU (زاویهٔ a) و مثلث ATU (زاویهٔ A) بنویسید.',
            },
            equation: 'TU² = sec²b + sec²c − 2 sec b sec c cos a = tan²b + tan²c − 2 tan b tan c cos A',
          },
          {
            heading: { en: 'Step 3 — Subtract using sec² − tan² = 1', fa: 'گام ۳ — تفاضل با اتحاد sec² − tan² = 1' },
            body: {
              en: 'Rearranging terms gives 2 = 2 sec b sec c cos a − 2 tan b tan c cos A. Multiply through by ½ cos b cos c to isolate cos a.',
              fa: 'با جابه‌جایی داریم: 2 = 2 sec b sec c cos a − 2 tan b tan c cos A. طرفین را در ½ cos b cos c ضرب کنید.',
            },
            equation: 'cos a = cos b cos c + sin b sin c cos A  ∎',
          },
        ],
        view: 'sphere',
        dateUtc: '2026-03-20T12:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showBackSide: true, showLabels: true },
        overlay: 'spherical-area',
        cameraTarget: [1, 1, 1],
        smartDiagramStep: 1,
      },
      {
        id: 't1-sin',
        title: { en: 'Proof of the Sine Formula', fa: 'اثبات قانون سینوس‌های کروی' },
        body: {
          en: 'Solving the Cosine Rule for cos A and forming sin²A / sin²a produces a ratio completely symmetric in (a, b, c).',
          fa: 'با استخراج cos A از قانون کسینوس‌ها و تشکیل کسر sin²A / sin²a، عبارتی کاملاً متقارن نسبت به (a, b, c) به دست می‌آید.',
        },
        formula: 'sin A / sin a = sin B / sin b = sin C / sin c',
        proofSteps: [
          {
            heading: { en: 'Step 1 — Expand sin²A = 1 − cos²A', fa: 'گام ۱ — بسط sin²A = 1 − cos²A' },
            body: {
              en: 'Substitute cos A = (cos a − cos b cos c) / (sin b sin c) and place over the common denominator sin²b sin²c.',
              fa: 'مقدار cos A = (cos a − cos b cos c)/(sin b sin c) را جایگذاری کنید و مخرج مشترک sin²b sin²c بگیرید.',
            },
            equation: 'sin²A = [sin²b sin²c − (cos a − cos b cos c)²] / (sin²b sin²c)',
          },
          {
            heading: { en: 'Step 2 — Symmetry of the numerator', fa: 'گام ۲ — تقارن صورت کسر' },
            body: {
              en: 'Replace sin²b sin²c = (1 − cos²b)(1 − cos²c) and expand. The cross term cos²b cos²c cancels identically, leaving a cyclic invariant.',
              fa: 'با جایگزینی sin²b sin²c = (1−cos²b)(1−cos²c)، جملهٔ cos²b cos²c حذف می‌شود و صورت نسبت به (a, b, c) متقارن است.',
            },
            equation: 'sin A / sin a = √(1 − cos²a − cos²b − cos²c + 2 cos a cos b cos c) / (sin a sin b sin c)  ∎',
          },
        ],
        view: 'sphere',
        dateUtc: '2026-03-20T12:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showBackSide: true, showLabels: true },
        overlay: 'spherical-area',
        cameraTarget: [1, 1, 1],
        smartDiagramStep: 2,
      },
      {
        id: 't1-four-napier',
        title: { en: 'Four-Parts Formula & Napier’s Rules (C = 90°)', fa: 'فرمول چهار جزء و قواعد نپر (C = 90°)' },
        body: {
          en: 'Eliminating one side between the Cosine and Sine Rules gives the Five-Part and Four-Parts (Cotangent) formulas. Setting C = 90° yields Napier’s rules for right spherical triangles.',
          fa: 'با حذف یک ضلع میان قوانین کسینوس و سینوس، فرمول پنج‌جزئی و چهار جزء (کتانژانت) به دست می‌آید. در C = 90° این روابط به قواعد نپر کاهش می‌یابند.',
        },
        formula: 'cos a cos C = sin a cot b − sin C cot B',
        proofSteps: [
          {
            heading: { en: 'Step 1 — Substitute cos b into cos a', fa: 'گام ۱ — جایگذاری cos b در cos a' },
            body: {
              en: 'Write cos a = cos b cos c + sin b sin c cos A and substitute cos b = cos a cos c + sin a sin c cos B.',
              fa: 'در cos a = cos b cos c + sin b sin c cos A مقدار cos b = cos a cos c + sin a sin c cos B را قرار دهید.',
            },
            equation: 'cos a sin²c = sin a sin c cos c cos B + sin b sin c cos A',
          },
          {
            heading: { en: 'Step 2 — Divide by sin c & apply Sine Rule', fa: 'گام ۲ — تقسیم بر sin c و استفاده از قانون سینوس' },
            body: {
              en: 'Divide by sin c and replace sin b / sin c = sin B / sin C (after cyclic relabeling to isolate a, b, B, C).',
              fa: 'بر sin c تقسیم کنید و با نام‌گذاری دوری به فرمول چهار جزء می‌رسید.',
            },
            equation: 'cos a cos C = sin a cot b − sin C cot B',
          },
          {
            heading: { en: 'Step 3 — Napier’s Rules (C = 90°)', fa: 'گام ۳ — قواعد نپر برای مثلث قائم‌الزاویه' },
            body: {
              en: 'Arrange the five circular parts (a, b, 90°−A, 90°−c, 90°−B) around a wheel: sin(middle) = product of tan(adjacent) = product of cos(opposite).',
              fa: 'پنج جزء دایره‌ای (a, b, 90°−A, 90°−c, 90°−B) را روی یک دایره بچینید: سینوس هر جزء برابر حاصل‌ضرب تانژانت دو مجاور و کسینوس دو روبه‌رو است.',
            },
            equation: 'cos c = cos a cos b,   sin a = sin c sin A,   tan a = sin b tan A  ∎',
          },
        ],
        view: 'sphere',
        dateUtc: '2026-06-21T04:15:00Z',
        observer: TEHRAN,
        visibleGuides: { showHorizon: true, showMeridian: true, showLabels: true, showBackSide: true },
        overlay: 'pzx-triangle',
        smartDiagramStep: 3,
      },
    ],
  },
  {
    id: 'topic-02-polar-triangle',
    title: { en: '2. The Polar Triangle', fa: '۲. مثلث قطبی' },
    subtitle: { en: 'Smart Ch. 1 §11: Reciprocity, duality & supplemental cosine rule', fa: 'اسمارت بخش ۱۱: تقابل، دوگانگی و قانون کسینوس‌های زاویه‌ای' },
    steps: [
      {
        id: 't2-reciprocity',
        title: { en: 'Construction & Reciprocity Theorem', fa: 'ساخت و قضیهٔ تقابل' },
        body: {
          en: 'Given spherical triangle ABC, define A′ as the pole of great circle BC on the same hemisphere as A, B′ as the pole of CA toward B, and C′ as the pole of AB toward C.',
          fa: 'برای مثلث کروی ABC، نقطهٔ A′ قطب دایرهٔ عظیمهٔ BC در همان نیمکرهٔ A، نقطهٔ B′ قطب CA به سمت B و C′ قطب AB به سمت C تعریف می‌شود.',
        },
        formula: 'A′B = A′C = 90°,   B′C = B′A = 90°,   C′A = C′B = 90°',
        proofSteps: [
          {
            heading: { en: 'Step 1 — Equal quadrants from A', fa: 'گام ۱ — فاصله‌های ربعی از A' },
            body: {
              en: 'Because B′ is a pole of great circle CA and A lies on CA, arc AB′ = 90°. Similarly, because C′ is a pole of AB and A lies on AB, arc AC′ = 90°.',
              fa: 'چون B′ قطب CA است و A روی CA قرار دارد، AB′ = 90°. همچنین چون C′ قطب AB است و A روی AB قرار دارد، AC′ = 90°.',
            },
            equation: 'AB′ = 90°  ∧  AC′ = 90°  ⇒  A is a pole of B′C′',
          },
          {
            heading: { en: 'Step 2 — Same-hemisphere check', fa: 'گام ۲ — هم‌نیمکره بودن' },
            body: {
              en: 'Since A′ lies on the same side of BC as A, arc AA′ < 90°, so A is the pole of B′C′ on the same hemisphere as A′. By symmetry, ABC is the polar triangle of A′B′C′.',
              fa: 'چون A′ در همان سمت BC است که A قرار دارد، AA′ < 90° است. با تقارن، ABC نیز مثلث قطبی A′B′C′ است.  ∎',
            },
          },
        ],
        view: 'sphere',
        dateUtc: '2026-03-20T12:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showBackSide: true, showLabels: true },
        overlay: 'polar-triangle',
        cameraTarget: [1, 1, 1],
      },
      {
        id: 't2-duality',
        title: { en: 'Supplementary Duality & Polar Cosine Rule', fa: 'دوگانگی مکملی و قانون کسینوس‌های قطبی' },
        body: {
          en: 'Every side of the polar triangle is supplementary to the opposite angle of the original triangle, instantly converting every side identity into an angle identity.',
          fa: 'هر ضلع مثلث قطبی مکمل زاویهٔ مقابل در مثلث اصلی است؛ این دوگانگی هر رابطهٔ ضلعی را فوراً به رابطهٔ زاویه‌ای تبدیل می‌کند.',
        },
        formula: 'cos A = −cos B cos C + sin B sin C cos a',
        proofSteps: [
          {
            heading: { en: 'Step 1 — Extend AB and AC to meet B′C′ at D, E', fa: 'گام ۱ — امتداد AB و AC تا برخورد با B′C′ در D و E' },
            body: {
              en: 'Since A is the pole of great circle B′C′, arc DE measures interior angle A. Because B′ is the pole of CA and C′ is the pole of AB, C′D = 90° and B′E = 90°.',
              fa: 'چون A قطب B′C′ است، کمان DE برابر زاویهٔ A است. همچنین B′E = 90° و C′D = 90° است.',
            },
            equation: 'a′ = B′C′ = B′E + C′D − DE = 90° + 90° − A = 180° − A',
          },
          {
            heading: { en: 'Step 2 — Reciprocal angles', fa: 'گام ۲ — زوایای متقابل' },
            body: {
              en: 'Applying the exact same proof to ABC as the polar triangle of A′B′C′ gives A′ = 180° − a, B′ = 180° − b, C′ = 180° − c.',
              fa: 'با اعمال همین اثبات برای ABC به‌عنوان مثلث قطبی A′B′C′ داریم: A′ = 180°−a، B′ = 180°−b، C′ = 180°−c.',
            },
          },
          {
            heading: { en: 'Step 3 — Substitute into Cosine Rule of △A′B′C′', fa: 'گام ۳ — جایگذاری در قانون کسینوس‌های A′B′C′' },
            body: {
              en: 'Note cos(180° − x) = −cos x and sin(180° − x) = +sin x; substituting into cos a′ = cos b′ cos c′ + sin b′ sin c′ cos A′ yields the Polar Cosine Rule.',
              fa: 'با cos(180°−x) = −cos x و sin(180°−x) = sin x در قانون کسینوس A′B′C′، قانون کسینوس قطبی حاصل می‌شود.',
            },
            equation: '−cos a′ → cos A = −cos B cos C + sin B sin C cos a  ∎',
          },
        ],
        view: 'sphere',
        dateUtc: '2026-03-20T12:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showBackSide: true, showLabels: true },
        overlay: 'polar-triangle',
        cameraTarget: [1, 1, 1],
      },
    ],
  },
  {
    id: 'topic-03-pzx',
    title: { en: '3. Celestial Coordinates & P–Z–X Triangle', fa: '۳. مختصات سماوی و مثلث نجومی P–Z–X' },
    subtitle: { en: 'Smart Ch. 2 §§17–26: Transforms, rise/set, PV & max azimuth', fa: 'اسمارت فصل ۲: تبدیل مختصات، طلوع و غروب، عمودی اول و بیشینه سمت' },
    steps: [
      {
        id: 't3-transforms',
        title: { en: 'Horizontal ↔ Equatorial Transformations', fa: 'تبدیل مختصات افقی ↔ استوایی' },
        body: {
          en: 'Connect North Celestial Pole P, Zenith Z, and body X. Sides are PZ = 90°−φ, PX = 90°−δ, ZX = 90°−h; angles at P and Z are H (West+) and A (from North, N→E).',
          fa: 'قطب سماوی شمال P، سرسو Z و جرم X مثلث P–Z–X را می‌سازند. اضلاع برابر 90°−φ، 90°−δ و 90°−h و زوایا برابر زاویهٔ ساعتی H و سمت A هستند.',
        },
        formula: 'sin h = sin φ sin δ + cos φ cos δ cos H',
        proofSteps: [
          {
            heading: { en: 'Cosine Rule for altitude h', fa: 'قانون کسینوس‌ها برای ارتفاع h' },
            body: {
              en: 'Apply cos(ZX) = cos(PZ)cos(PX) + sin(PZ)sin(PX)cos H using co-functions cos(90°−x) = sin x.',
              fa: 'با اعمال قانون کسینوس بر ضلع ZX و تبدیل cos(90°−x) = sin x، ارتفاع به دست می‌آید.',
            },
            equation: 'sin h = sin φ sin δ + cos φ cos δ cos H',
          },
          {
            heading: { en: 'Sine & Cosine Rules for azimuth A', fa: 'قوانین سینوس و کسینوس برای سمت A' },
            body: {
              en: 'Use cos h sin A = −cos δ sin H (negative because H is West-positive while A runs N→E) and cos h cos A = (sin δ − sin φ sin h) / cos φ.',
              fa: 'سمت از دو مؤلفهٔ سینوس و کسینوس بدون ابهام ربع محاسبه می‌شود.',
            },
            equation: 'sin A = −(cos δ sin H) / cos h,   cos A = (sin δ − sin φ sin h) / (cos φ cos h)',
          },
        ],
        view: 'sphere',
        dateUtc: '2026-06-21T11:30:00Z',
        observer: TEHRAN,
        visibleGuides: { showHorizon: true, showMeridian: true, showEquator: true, showAxes: true, showLabels: true, showBackSide: true, showSun: true },
        overlay: 'pzx-triangle',
      },
      {
        id: 't3-rise-pv',
        title: { en: 'Rise/Set, Prime Vertical, Circumpolar & Max Azimuth', fa: 'طلوع/غروب، عمودی اول، دورقطبی و بیشینه سمت' },
        body: {
          en: 'Special configurations simplify P–Z–X into right spherical triangles solved immediately by Napier’s Rules.',
          fa: 'حالت‌های خاص، مثلث P–Z–X را به مثلث قائم‌الزاویه تبدیل می‌کنند که با قواعد نپر فوراً حل می‌شوند.',
        },
        formula: 'cos H₀ = −tan φ tan δ,   cos A_rise = sin δ / cos φ',
        proofSteps: [
          {
            heading: { en: 'Rising/Setting (h = 0°)', fa: 'طلوع و غروب (h = 0°)' },
            body: {
              en: 'Set sin h = 0 in the altitude formula to get the semi-diurnal arc H₀, and set h = 0 in cos h cos A to get the rising azimuth.',
              fa: 'با قرار دادن h = 0 در معادلهٔ ارتفاع و سمت، زاویهٔ ساعتی و سمت طلوع به دست می‌آیند.',
            },
            equation: 'cos H₀ = −tan φ tan δ,   cos A_rise = sin δ / cos φ',
          },
          {
            heading: { en: 'Prime Vertical Crossing (A = 90°/270°)', fa: 'عبور از عمودی اول (شرق/غرب حقیقی)' },
            body: {
              en: 'At Z = 90°, Napier’s Rules yield the crossing altitude and hour angle (exists when 0 ≤ δ ≤ φ in the Northern Hemisphere).',
              fa: 'در Z = 90°، با قواعد نپر ارتفاع و زاویهٔ ساعتی عبور از شرق یا غرب حقیقی به دست می‌آید.',
            },
            equation: 'sin h_PV = sin δ / sin φ,   cos H_PV = tan δ / tan φ',
          },
          {
            heading: { en: 'Circumpolar & Maximum Azimuth (elongation)', fa: 'دورقطبی و بیشینهٔ انحراف سمتی' },
            body: {
              en: 'If |δ| ≥ 90°−|φ| (same hemisphere), the star never sets. For circumpolar stars, extreme azimuth occurs at X = 90° (greatest elongation).',
              fa: 'در ستارگان دورقطبی (δ ≥ 90°−φ)، بیشترین انحراف سمتی در X = 90° رخ می‌دهد.',
            },
            equation: 'sin A_max = cos δ / cos φ,   cos H_elong = tan φ / tan δ  ∎',
          },
        ],
        view: 'sphere',
        dateUtc: '2026-06-21T20:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showHorizon: true, showMeridian: true, showEquator: true, showAxes: true, showLabels: true, showBackSide: true, showSun: true },
        overlay: 'triple-sun-paths',
      },
    ],
  },
  {
    id: 'topic-04-time',
    title: { en: '4. Sidereal Time, Equation of Time & Zones', fa: '۴. زمان نجومی، معادلهٔ زمان و مناطق زمانی' },
    subtitle: { en: 'Smart Ch. 2 §§27–30 + Mohin S2: LST, EoT, Analemma & UT', fa: 'اسمارت فصل ۲ و موهین ۲: LST، EoT، آنالما و ساعت منطقه‌ای' },
    steps: [
      {
        id: 't4-time',
        title: { en: 'Apparent, Mean, Sidereal & Zone Time', fa: 'زمان ظاهری، میانگین، نجومی و منطقه‌ای' },
        body: {
          en: 'Sidereal time measures the hour angle of the vernal equinox. Mean solar time tracks a fictitious uniform Sun, while the Equation of Time measures the offset of the true Sun.',
          fa: 'زمان نجومی زاویهٔ ساعتی نقطهٔ اعتدال بهاری است. معادلهٔ زمان اختلاف میان خورشید ظاهری (واقعی) و خورشید میانگین را اندازه می‌گیرد.',
        },
        formula: 'LST = α + H,    E = LAT − LMT = RAMS − α_⊙',
        proofSteps: [
          {
            heading: { en: 'Step 1 — Sidereal clock identity', fa: 'گام ۱ — رابطهٔ بنیادین زمان نجومی' },
            body: {
              en: 'From the order along the equator (vernal equinox ♈ → star X → meridian), LST equals RA plus West-positive Hour Angle for every object, including the mean Sun (RAMS + HAMS).',
              fa: 'روی استوای سماوی برای هر جرم سماوی داریم LST = α + H؛ و برای خورشید میانگین نیز LST = RAMS + HAMS.',
            },
            equation: 'LST = α_⋆ + H_⋆ = α_⊙ + H_⊙ = RAMS + HAMS',
          },
          {
            heading: { en: 'Step 2 — Equation of Time derivation', fa: 'گام ۲ — اثبات معادلهٔ زمان' },
            body: {
              en: 'Subtracting LMT = HAMS + 12h from LAT = H_⊙ + 12h immediately gives E = H_⊙ − HAMS = RAMS − α_⊙, driven by Keplerian eccentricity (period 1 yr, ±7.7 min) and axial obliquity (period ½ yr, ±9.9 min).',
              fa: 'با تفاضل LAT و LMT داریم E = H_⊙ − HAMS = RAMS − α_⊙ که حاصل برآیند خروج از مرکز مدار زمین و شیب محور است.',
            },
            equation: 'E ≈ −7.66 sin M + 9.87 sin(2L)  [min]',
          },
          {
            heading: { en: 'Step 3 — Standard 15° Time Zones', fa: 'گام ۳ — مناطق زمانی استاندارد ۱۵ درجه‌ای' },
            body: {
              en: 'Each 15° of East longitude advances Local Mean Time by exactly 1 hour relative to UT. Zone Time fixes clocks to a standard meridian λ_zone.',
              fa: 'هر ۱۵ درجه طول جغرافیایی شرقی زمان محلی را دقیقاً ۱ ساعت جلو می‌برد.',
            },
            equation: 'LMT = UT + λ / 15°,   UT = ZT − λ_zone / 15°  ∎',
          },
        ],
        view: 'experiments',
        dateUtc: '2026-11-03T08:18:00Z',
        observer: TEHRAN,
        visibleGuides: { showEquator: true, showEcliptic: true, showLabels: true, showSun: true },
        overlay: 'eot-chart',
      },
    ],
  },
  {
    id: 'topic-05-ecliptic-dip',
    title: { en: '5. Ecliptic, Seasons, Refraction & Horizon Dip', fa: '۵. دایرةالبروج، فصل‌ها، شکست جو و افت افق' },
    subtitle: { en: 'Ecliptic transform, observer elevation dip & refraction', fa: 'تبدیل دایرةالبروجی، افت افق هندسی و تصحیح شکست جو' },
    steps: [
      {
        id: 't5-ecliptic',
        title: { en: 'Ecliptic Transform & Geometric Horizon Dip', fa: 'تبدیل دایرةالبروجی و افت افق هندسی' },
        body: {
          en: 'Rotating the equatorial frame around the vernal equinox X-axis by obliquity ε ≈ 23.4393° yields ecliptic coordinates (λ, β). An elevated observer sees below the astronomical horizon by dip angle θ.',
          fa: 'دوران دستگاه استوایی حول محور اعتدال بهاری به اندازهٔ ε ≈ 23.4393° مختصات دایرةالبروجی (λ, β) را می‌دهد. ناظر در ارتفاع h افقی پایین‌تر از افق نجومی را می‌بیند.',
        },
        formula: 'cos θ = R / (R + h),    d = √(2Rh + h²)',
        proofSteps: [
          {
            heading: { en: 'Step 1 — Equatorial ↔ Ecliptic', fa: 'گام ۱ — تبدیل استوایی به دایرةالبروجی' },
            body: {
              en: 'From spherical triangle P–K–X (pole distance PK = ε, angle at P = 90°+α, angle at K = 90°−λ), the Cosine Law gives ecliptic latitude β.',
              fa: 'در مثلث کروی P–K–X (ضلع PK = ε)، قانون کسینوس عرض دایرةالبروجی را می‌دهد.',
            },
            equation: 'sin β = sin δ cos ε − cos δ sin ε sin α',
          },
          {
            heading: { en: 'Step 2 — Horizon Dip & Tangent Distance', fa: 'گام ۲ — افت افق و فاصلهٔ دید افق' },
            body: {
              en: 'From the right triangle formed by Earth’s center O, the elevated observer O′ at distance R+h, and tangent point T on the spherical Earth of radius R:',
              fa: 'در مثلث قائم‌الزاویهٔ مرکز زمین O، ناظر در فاصلهٔ R+h و نقطهٔ تماس T روی زمین کروی:',
            },
            equation: 'cos θ = R / (R + h) ⇒ θ ≈ 1.76′ √(h_m),   d = √(2Rh + h²)  ∎',
          },
        ],
        view: 'sphere',
        dateUtc: '2026-06-21T17:30:00Z',
        observer: TEHRAN,
        visibleGuides: { showHorizon: true, showMeridian: true, showEcliptic: true, showLabels: true, showBackSide: true, showSun: true },
        overlay: 'twilight-shells',
        cameraTarget: [0.65, 0.55, 0.52],
      },
    ],
  },
  {
    id: 'topic-06-gnomon',
    title: { en: '6. Gnomon & Sundial Geometry', fa: '۶. هندسهٔ شاخص و ساعت‌های آفتابی' },
    subtitle: { en: 'Mohin Series 4: Shadow conics, horizontal, vertical, polar & analemmatic dials', fa: 'موهین سری ۴: مقاطع مخروطی سایه و انواع ساعت‌های آفتابی' },
    steps: [
      {
        id: 't6-sundials',
        title: { en: 'Shadow Conic Eccentricity & Sundial Hour Lines', fa: 'خروج از مرکز مخروطی سایه و خطوط ساعت آفتابی' },
        body: {
          en: 'Sunlight forms a double cone centered at the gnomon tip with half-angle 90°−|δ|. Intersecting it with the ground plane tilted by 90°−|φ| defines the shadow conic eccentricity.',
          fa: 'پرتوهای خورشید مخروطی با نیم‌زاویهٔ 90°−|δ| می‌سازند که برش آن با صفحهٔ افق، نوع مقطع مخروطی سایه را تعیین می‌کند.',
        },
        formula: 'e = cos φ / sin δ,    tan θ_H = sin φ tan H',
        proofSteps: [
          {
            heading: { en: 'Step 1 — Dandelin / Conic Eccentricity', fa: 'گام ۱ — خروج از مرکز مقطع مخروطی' },
            body: {
              en: 'By the cone-section formula e = sin(α_plane) / sin(β_cone), where the plane angle to the axis is α = φ and the cone generator angle to the equatorial plane is β = δ:',
              fa: 'با رابطهٔ مقطع مخروطی e = cos φ / sin δ نوع منحنی سایه مشخص می‌شود:',
            },
            equation: 'δ = 0°: line · |φ|+|δ| < 90°: hyperbola · |φ|+|δ| = 90°: parabola · |φ|+|δ| > 90°: ellipse',
          },
          {
            heading: { en: 'Step 2 — Horizontal & Vertical Wall Sundials', fa: 'گام ۲ — ساعت افقی و دیواری عمودی' },
            body: {
              en: 'Project a polar-aligned style (inclined at φ) onto a horizontal plane or a south-facing vertical wall (replacing φ with 90°−φ).',
              fa: 'تصویر میلهٔ موازی محور زمین روی صفحهٔ افقی و دیوار جنوبی عمودی:',
            },
            equation: 'Horizontal: tan θ = sin φ tan H  ·  Vertical South: tan θ = cos φ tan H',
          },
          {
            heading: { en: 'Step 3 — Polar & Analemmatic Sundials', fa: 'گام ۳ — ساعت قطبی و آنالماتیک' },
            body: {
              en: 'On a polar dial (parallel to Earth’s axis) shadow offset is Δx = d tan H. An analemmatic horizontal dial uses a vertical gnomon moved along the meridian.',
              fa: 'در ساعت قطبی Δx = d tan H و در ساعت آنالماتیک شاخص عمودی روی نصف‌النهار جابه‌جا می‌شود.',
            },
            equation: 'x = M sin H,  y = M sin φ cos H,  z_gnomon = M tan δ cos φ,  tan γ = tan(15°h) / sin φ  ∎',
          },
        ],
        view: 'gnomon',
        dateUtc: '2026-06-21T08:36:00Z',
        observer: TEHRAN,
        visibleGuides: { showHorizon: true, showMeridian: true, showLabels: true, showSun: true },
        overlay: 'sundial-hour-lines',
      },
    ],
  },
  {
    id: 'topic-07-area-precession',
    title: { en: '7. Spherical Area, Solid Angle & Precession', fa: '۷. مساحت کروی، زاویهٔ فضایی و حرکت تقدیمی' },
    subtitle: { en: 'Girard’s Theorem proof, spherical caps & 25,772-yr precession', fa: 'اثبات قضیهٔ ژیرارد، کلاهک کروی و دورهٔ ۲۵٬۷۷۲ ساله تقدیم' },
    steps: [
      {
        id: 't7-girard',
        title: { en: 'Proof of Girard’s Theorem & Precession Cone', fa: 'اثبات قضیهٔ ژیرارد و مخروط حرکت تقدیمی' },
        body: {
          en: 'Three great circles partition the unit sphere (area 4π) into pairs of congruent triangles and three pairs of lunes of areas 2A, 2B, and 2C.',
          fa: 'سه دایرهٔ عظیمه کرهٔ واحد (مساحت ۴π) را به سه جفت هلال با مساحت‌های 2A، 2B و 2C تقسیم می‌کنند.',
        },
        formula: 'Ω = A + B + C − π  (sr),    f_zone = (sin δ₂ − sin δ₁) / 2',
        proofSteps: [
          {
            heading: { en: 'Step 1 — Lune area proportionality', fa: 'گام ۱ — مساحت هلال کروی' },
            body: {
              en: 'A lune of dihedral angle A covers fraction A / (2π) of the full sphere area 4πR², giving Area_lune = 2AR².',
              fa: 'یک هلال با زاویهٔ A برابر کسر A/(2π) از کل کره (4πR²) است؛ پس مساحت آن 2AR² است.',
            },
            equation: '2A + 2B + 2C = 2π + 4Ω  ⇒  Ω = A + B + C − π  ∎',
          },
          {
            heading: { en: 'Step 2 — Precession of the Equinoxes', fa: 'گام ۲ — حرکت تقدیمی اعتدالین' },
            body: {
              en: 'Lunisolar torque sweeps the North Celestial Pole around the North Ecliptic Pole along a circle of radius ε ≈ 23.4393° every T ≈ 25,772 years (≈ 50.29″/yr westward).',
              fa: 'گشتاور گرانشی خورشید و ماه، قطب سماوی شمال را در چرخهٔ ۲۵٬۷۷۲ ساله حول قطب دایرةالبروج می‌گرداند.',
            },
            equation: 'T_prec ≈ 25,772 yr,   Δλ/Δt ≈ +50.29″/yr',
          },
        ],
        view: 'sphere',
        dateUtc: '2026-03-20T12:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showEcliptic: true, showEquator: true, showAxes: true, showLabels: true, showBackSide: true },
        overlay: 'precession-cone',
        cameraTarget: [0, -0.35, 0.93],
      },
    ],
  },
  {
    id: 'topic-08-satellites',
    title: { en: '8. Artificial Satellites & Orbital Geometry', fa: '۸. ماهواره‌های مصنوعی و هندسهٔ مداری' },
    subtitle: { en: 'Mohin Series 3 + Koravi Ch. 14: Elements, ECI, footprint & passes', fa: 'موهین ۳ و کوراوی فصل ۱۴: عناصر مداری، رد زمینی و گذر' },
    steps: [
      {
        id: 't8-orbits',
        title: { en: 'Keplerian Elements, Coverage Cap & Pass Direction', fa: 'عناصر کپلری، کلاهک پوشش و جهت گذر' },
        body: {
          en: 'A satellite orbit is defined by size (a, e), orientation (i, Ω, ω), and position angle θ. Prograde orbits (i < 90°) move eastward; retrograde orbits (i > 90°) move westward.',
          fa: 'مدار ماهواره با اندازه (a, e)، جهت‌گیری (i, Ω, ω) و زاویهٔ موقعیت θ مشخص می‌شود. مدار پیشرو (i < 90°) به سمت شرق و پسرو (i > 90°) به سمت غرب می‌رود.',
        },
        formula: 'T = 2π √(a³/μ),    f = ½(1 − R_E / r)',
        proofSteps: [
          {
            heading: { en: 'Step 1 — Radius & ECI Position Vector', fa: 'گام ۱ — شعاع و بردار موقعیت ECI' },
            body: {
              en: 'From orbital radius r = a(1−e²)/(1+e cos ν) and argument of latitude u = ω + ν, rotate from the orbital plane by i and Ω into EQJ/ECI coordinates.',
              fa: 'با شعاع مداری و آرگومان عرض u = ω + ν و دوران به اندازهٔ i و Ω، بردار سه‌بعدی ماهواره به دست می‌آید.',
            },
            equation: 'x = r(cos Ω cos u − sin Ω sin u cos i),  y = r(sin Ω cos u + cos Ω sin u cos i),  z = r sin u sin i',
          },
          {
            heading: { en: 'Step 2 — Earth Visibility Coverage Cap', fa: 'گام ۲ — کلاهک پوشش سطح زمین' },
            body: {
              en: 'The tangent cone from radius r touches the Earth at central half-angle cos ψ = R_E / r. The visible cap fraction of Earth’s surface is f = (1 − cos ψ) / 2.',
              fa: 'مخروط مماس از فاصلهٔ r زمین را در نیم‌زاویهٔ مرکزی cos ψ = R_E / r لمس می‌کند.',
            },
            equation: 'ψ = arccos(R_E / r),   f = ½(1 − R_E / r)  ∎',
          },
          {
            heading: { en: 'Step 3 — Prograde vs. Retrograde Equatorial Pass', fa: 'گام ۳ — مقایسهٔ گذر پیشرو و پسرو' },
            body: {
              en: 'Relative angular rate over an equatorial observer is ω_rel = ω_sat − ω_E (prograde) vs. ω_sat + ω_E (retrograde), making retrograde passes shorter.',
              fa: 'سرعت زاویه‌ای نسبی برای مدار پیشرو ω_sat − ω_E و برای پسرو ω_sat + ω_E است.',
            },
          },
        ],
        view: 'satellites',
        dateUtc: '2026-03-20T12:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showEquator: true, showLabels: true, showHorizon: true },
      },
    ],
  },
  {
    id: 'topic-09-spherical-area',
    title: { en: '9. Spherical Area, Excess & Solid Angle', fa: '۹. مساحت کروی، مازاد کروی و زاویهٔ فضایی' },
    subtitle: { en: 'Girard’s Theorem, Spherical Excess E, Lunes & Spherical Caps', fa: 'قضیهٔ ژیرارد، مازاد کروی E، هلال و کلاهک کروی' },
    difficulty: 'foundation',
    durationMin: 8,
    liveAction: {
      view: 'sphere',
      presetId: 'octant',
      label: { en: 'Try Live: Octant Triangle (90°–90°–90°)', fa: 'آزمایش زنده: مثلث اکتانت (۹۰°–۹۰°–۹۰°)' },
    },
    steps: [
      {
        id: 't9-girard-cap',
        title: { en: 'Girard’s Theorem, Lune & Spherical Cap', fa: 'قضیهٔ ژیرارد، هلال و کلاهک کروی' },
        body: {
          en: 'On a sphere of radius R, the excess E = A + B + C − π (in radians) directly yields the triangle’s surface area S = R²·E and solid angle Ω = E steradians. A spherical cap within zenith angle θ covers Ω_cap = 2π(1 − cos θ).',
          fa: 'روی کره‌ای به شعاع R، مازاد کروی E = A + B + C − π (بر حسب رادیان) مستقیماً مساحت مثلث S = R²·E و زاویهٔ فضایی Ω = E استرادیان را می‌دهد. یک کلاهک کروی با نیم‌زاویهٔ θ برابر Ω_cap = 2π(1 − cos θ) است.',
        },
        formula: 'S = R²(A + B + C − π),   Ω_lune = 2α,   Ω_cap = 2π(1 − cos θ)',
        proofSteps: [
          {
            heading: { en: 'Spherical Lune (α rad)', fa: 'هلال کروی (زاویهٔ α رادیان)' },
            body: {
              en: 'Two great semicircles meeting at dihedral angle α slice a fraction α/(2π) of the full sphere area 4πR², yielding A_lune = 2αR² (Ω = 2α sr).',
              fa: 'دو نیم‌دایرهٔ عظیمه با زاویهٔ α، کسر α/(2π) از کل کره (4πR²) را می‌برند؛ پس مساحت هلال برابر 2αR² است.',
            },
            equation: 'A_lune = (α / 2π) · 4πR² = 2αR²',
          },
          {
            heading: { en: 'Girard’s Theorem via Three Lunes', fa: 'قضیهٔ ژیرارد از ترکیب سه هلال' },
            body: {
              en: 'The three pairs of opposite lunes at angles A, B, C cover the entire sphere once plus four extra copies of △ABC (two copies on the front and two antipodal copies).',
              fa: 'سه جفت هلال با زوایای A، B و C کل کره را یک‌بار به‌اضافهٔ ۴ نسخه از مثلث ABC می‌پوشانند.',
            },
            equation: '2(2AR² + 2BR² + 2CR²) = 4πR² + 4S  ⇒  S = R²(A + B + C − π)  ∎',
          },
          {
            heading: { en: 'Spherical Cap & Sky Fraction', fa: 'کلاهک کروی و سهم آسمان' },
            body: {
              en: 'Integrating the area element sin θ′ dθ′ dφ′ from 0 to θ gives Ω_cap = 2π(1 − cos θ), so the fraction of the full 4π sphere is f = (1 − cos θ)/2.',
              fa: 'با انتگرال‌گیری روی θ′ از ۰ تا θ، زاویهٔ فضایی کلاهک Ω_cap = 2π(1 − cos θ) و سهم آن از کل کره (1 − cos θ)/2 است.',
            },
            equation: 'A_cap = 2πR²(1 − cos θ),   f = Ω_cap / 4π = (1 − cos θ) / 2  ∎',
          },
        ],
        view: 'sphere',
        dateUtc: '2026-08-15T20:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showBackSide: true, showLabels: true },
        overlay: 'spherical-area',
        cameraTarget: [1, 1, 1],
      },
    ],
  },
  {
    id: 'topic-10-projections',
    title: { en: '10. Map & Sphere Projections', fa: '۱۰. تسطیح و نقشه‌نگاری نجومی' },
    subtitle: { en: 'Cylindrical, Azimuthal (Astrolabe/Gnomonic), Pseudocylindrical & Tissot', fa: 'استوانه‌ای، سمتی (اسطرلاب و گنومونیک)، شبه‌استوانه‌ای و دوایر تیسو' },
    difficulty: 'intermediate',
    durationMin: 10,
    liveAction: {
      view: 'map',
      label: { en: 'Open Projections Studio', fa: 'بازکردن استودیوی تسطیح' },
    },
    steps: [
      {
        id: 't10-proj-families',
        title: { en: 'Three Projection Families & Area/Angle Tradeoffs', fa: 'سه خانوادهٔ تسطیح و حفظ مساحت یا زاویه' },
        body: {
          en: 'No flat map can simultaneously preserve areas, angles, and all distances (Gauss’s Theorema Egregium). Cylindrical maps (Equirectangular, Lambert Equal-Area, Mercator) wrap a cylinder around the equator; Azimuthal maps project onto a tangent plane (Stereographic astrolabe, Gnomonic straight great circles, Lambert & Equidistant fisheye); Pseudocylindrical maps (Mollweide, Hammer-Aitoff) curve meridians into ellipses.',
          fa: 'هیچ نقشهٔ تختی نمی‌تواند هم‌زمان مساحت، زاویه و فاصله‌ها را حفظ کند (قضیهٔ شگرف گاوس). استوانه‌ای‌ها (هم‌فاصله، لامبرت هم‌مساحت، مرکاتور) روی استوا می‌نگارند؛ سمتی‌ها (استریوگرافیک اسطرلاب، گنومونیک، لامبرت و چشم‌ماهی) روی صفحهٔ مماس می‌نگارند؛ و شبه‌استوانه‌ای‌ها (مولواید، همر-ایتوف) نصف‌النهارها را خمیده رسم می‌کنند.',
        },
        formula: 'Mercator: σ_area = sec²φ  ·  Stereographic: r = R₀ tan((90° − δ)/2)  ·  Gnomonic: r = R₀ tan z',
        proofSteps: [
          {
            heading: { en: 'Mercator Conformal Area Distortion', fa: 'اعوجاج مساحت در مرکاتور هم‌دیس' },
            body: {
              en: 'Parallels at latitude φ stretch East–West by factor sec φ. To remain conformal (preserve local angles), North–South scale must also stretch by sec φ, inflating apparent area by sec²φ (4× at 60°, 2× at 45°).',
              fa: 'در مرکاتور مقیاس شرقی–غربی برابر sec φ است؛ برای حفظ زوایا، مقیاس شمالی–جنوبی نیز sec φ می‌شود، پس مساحت sec²φ برابر بزرگ می‌شود.',
            },
            equation: 'x = R₀λ,   y = R₀ ln tan(π/4 + φ/2),   dA′/dA = sec²φ',
          },
          {
            heading: { en: 'Stereographic (Astrolabe) & Gnomonic', fa: 'استریوگرافیک (اسطرلاب) و گنومونیک' },
            body: {
              en: 'Stereographic projection from the opposite pole is conformal and maps every sphere circle to a circle (or line). Gnomonic projection from the sphere center maps every great circle to a straight line.',
              fa: 'تسطیح استریوگرافیک هم‌دیس است و دایره‌ها را به دایره می‌نگارد. تسطیح گنومونیک از مرکز کره، تمام دوایر عظیمه را به خط راست تبدیل می‌کند.',
            },
            equation: 'Stereographic: r = 2R tan(α/2)  ·  Gnomonic: r = R tan α  (α < 90°)',
          },
          {
            heading: { en: 'Tissot’s Indicatrix & Equal-Area Maps', fa: 'دوایر تیسو و نقشه‌های هم‌مساحت' },
            body: {
              en: 'Small identical circles plotted across the globe reveal local distortion: equal-area maps (Lambert Cylindrical, Mollweide, Hammer-Aitoff) preserve ellipse area while shearing shape near the rim.',
              fa: 'دوایر کوچک هم‌اندازه (تیسو) اعوجاج محلی را نشان می‌دهند: نقشه‌های هم‌مساحت مساحت بیضی‌ها را دقیقاً حفظ می‌کنند.',
            },
          },
        ],
        view: 'map',
        dateUtc: '2026-06-21T12:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showLabels: true },
        overlay: 'great-circle-path',
      },
    ],
  },
  {
    id: 'topic-11-sundial-conics',
    title: { en: '11. Sundials, Gnomons & Shadow Conics', fa: '۱۱. شاخص، ساعت آفتابی و مقاطع مخروطی سایه' },
    subtitle: { en: 'Vertical vs. polar styles, conic eccentricity e & analemmatic shift z', fa: 'شاخص عمودی و قطبی، خروج از مرکز e و جابه‌جایی آنالماتیک z' },
    difficulty: 'intermediate',
    durationMin: 9,
    liveAction: {
      view: 'gnomon',
      label: { en: 'Open 3D Sundial Studio', fa: 'بازکردن استودیوی سه‌بعدی شاخص' },
    },
    steps: [
      {
        id: 't11-conics-dial',
        title: { en: 'Gnomon Geometry, Conic Eccentricity & Analemmatic Shift', fa: 'هندسهٔ شاخص، خروج از مرکز مخروطی و ساعت آنالماتیک' },
        body: {
          en: 'A vertical gnomon measures solar altitude h via L = H·cot h, while a polar-aligned style (tilted toward NCP at latitude φ) casts uniform hour lines independent of season. Every day, the shadow tip traces a conic section of eccentricity e = cos φ / |sin δ|.',
          fa: 'شاخص عمودی ارتفاع خورشید را با L = H·cot h می‌سنجد؛ در حالی که میلهٔ هم‌جهت با محور زمین (زاویهٔ φ با افق) خطوط ساعتی مستقل از فصل می‌سازد. نوک سایه روزانه یک مقطع مخروطی با خروج از مرکز e = cos φ / |sin δ| رسم می‌کند.',
        },
        formula: 'e = cos φ / |sin δ|,   tan θ_H = sin φ tan H,   z = M cos φ tan δ',
        proofSteps: [
          {
            heading: { en: 'Shadow-Tip Conic Regimes', fa: 'انواع مقطع مخروطی نوک سایه' },
            body: {
              en: 'Sunlight forms a double cone of half-angle 90° − |δ| centered at the gnomon tip. Its cut by the horizontal plane is an equinox straight line (δ = 0°), hyperbola (e > 1), parabola (e = 1 at |φ| + |δ| = 90°), or midnight-sun ellipse (e < 1).',
              fa: 'مخروط پرتو خورشید در برخورد با صفحهٔ افق در اعتدال خط راست، در عرض‌های میانه هذلولی (e > 1)، در مرز قطبی سهمی (e = 1) و در خورشید نیمه‌شب بیضی (e < 1) می‌سازد.',
            },
            equation: 'e = cos φ / |sin δ|   (hyperbola > 1, parabola = 1, ellipse < 1)',
          },
          {
            heading: { en: 'Horizontal vs. Analemmatic Dial', fa: 'ساعت افقی در برابر آنالماتیک' },
            body: {
              en: 'An analemmatic dial replaces the tilted rod with a movable vertical gnomon slid along the N–S meridian by z = M cos φ tan δ so hour points stay on an ellipse with semi-axes a = M, b = M sin φ and hour angle tan γ = tan H csc φ.',
              fa: 'در ساعت آنالماتیک، شاخص عمودی به اندازهٔ z = M cos φ tan δ روی نصف‌النهار جابه‌جا می‌شود تا نقاط ساعتی روی بیضی با نیم‌محورهای a = M و b = M sin φ و زاویهٔ ساعتی tan γ = tan H csc φ باقی بمانند.',
            },
            equation: 'x = M sin H,   y = M sin φ cos H,   z = M cos φ tan δ,   tan γ = tan H csc φ  ∎',
          },
        ],
        view: 'gnomon',
        dateUtc: '2026-06-21T09:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showHorizon: true, showMeridian: true, showSun: true, showLabels: true },
        overlay: 'sundial-hour-lines',
      },
    ],
  },
  {
    id: 'topic-12-kepler-visibility',
    title: { en: '12. Keplerian Orbits & Satellite Visibility', fa: '۱۲. مدارهای کپلری و رویت‌پذیری ماهواره' },
    subtitle: { en: 'Elements (a, e, i, Ω, ω, M₀), vis-viva, footprint λ_f & pass duration', fa: 'عناصر شش‌گانه، سرعت زنده، کلاهک پوشش λ_f و مدت گذر' },
    difficulty: 'advanced',
    durationMin: 11,
    liveAction: {
      view: 'satellites',
      label: { en: 'Open Satellites Studio', fa: 'بازکردن استودیوی ماهواره‌ها' },
    },
    steps: [
      {
        id: 't12-elements-vis',
        title: { en: 'Six Classical Elements, Vis-Viva & Footprint Coverage', fa: 'شش عنصر کلاسیک، ویس-ویوا و کلاهک پوشش' },
        body: {
          en: 'Six Keplerian elements fully specify an Earth satellite: semi-major axis a, eccentricity e, inclination i, RAAN Ω, argument of periapsis ω, and mean anomaly M₀. Speed varies along the ellipse by vis-viva, and visible ground radius is λ_f = arccos(R_⊕ / r).',
          fa: 'شش عنصر کپلری (a, e, i, Ω, ω, M₀) مدار ماهواره را به‌طور کامل تعیین می‌کنند. سرعت مداری از رابطهٔ ویس-ویوا و نیم‌زاویهٔ پوشش زمینی از λ_f = arccos(R_⊕ / r) به دست می‌آید.',
        },
        formula: 'v = √[μ(2/r − 1/a)],   λ_f = arccos(R_⊕ / r),   f = ½(1 − R_⊕ / r)',
        proofSteps: [
          {
            heading: { en: 'Vis-Viva & Orbital Period', fa: 'رابطهٔ ویس-ویوا و دورهٔ تناوب' },
            body: {
              en: 'From conservation of specific mechanical energy ε = −μ/(2a) = v²/2 − μ/r, velocity peaks at perigee r_p = a(1 − e) and minimizes at apogee r_a = a(1 + e).',
              fa: 'از پایستگی انرژی ویژه، بیشترین سرعت در حضیض و کمترین سرعت در اوج رخ می‌دهد.',
            },
            equation: 'v = √[μ(2/r − 1/a)],   T = 2π√(a³/μ)   (μ = 398,600.4 km³/s²)',
          },
          {
            heading: { en: 'Ground Footprint & GEO Coverage Fraction', fa: 'کلاهک دید زمینی و پوشش ماهواره زمین‌ثابت' },
            body: {
              en: 'A tangent ray from radius r grazes Earth (R_⊕ = 6371 km) at central half-angle λ_f = arccos(R_⊕ / r). For GEO (a = 42,164 km), λ_f = 81.3° and coverage is 42.44%.',
              fa: 'پرتو مماس از فاصلهٔ r زمین را در زاویهٔ مرکزی λ_f = arccos(R_⊕ / r) لمس می‌کند؛ برای GEO این کلاهک ۴۲٫۴۴٪ از کل زمین را می‌پوشاند.',
            },
            equation: 'f = Ω_cap / 4π = ½(1 − cos λ_f) = ½(1 − R_⊕ / r)  ∎',
          },
          {
            heading: { en: 'Equatorial Pass Duration', fa: 'مدت گذر استوایی' },
            body: {
              en: 'Relative angular velocity is ω_sat − ω_⊕ for prograde orbits and ω_sat + ω_⊕ for retrograde orbits, yielding shorter passes for retrograde trajectories.',
              fa: 'در مدارهای پیشرو سرعت نسبی ω_sat − ω_⊕ و در پسرو ω_sat + ω_⊕ است که مدت گذر را کوتاه‌تر می‌کند.',
            },
            equation: 'cos H_sat = (R_⊕ / r) / cos φ,   Δt = 2H_sat / |ω_sat ∓ ω_⊕|  ∎',
          },
        ],
        view: 'satellites',
        dateUtc: '2026-06-21T12:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showEquator: true, showHorizon: true, showLabels: true },
      },
    ],
  },
  {
    id: 'topic-13-vector-spherical',
    title: { en: '13. Vector Methods in Spherical Astronomy', fa: '۱۳. روش‌های برداری در نجوم کروی' },
    subtitle: { en: 'Unit vectors, rise/set arcs, setting angle η, cross-product poles & satellite horizon', fa: 'بردار یکه، کمان طلوع و غروب، زاویهٔ غروب η، ضرب خارجی و دید ماهواره' },
    difficulty: 'advanced',
    durationMin: 10,
    liveAction: {
      view: 'sphere',
      label: { en: 'Try Live on 3D Sphere', fa: 'آزمایش زنده روی کره سه‌بعدی' },
    },
    steps: [
      {
        id: 't13-unit-vectors',
        title: { en: 'Unit Vectors, Setting Angle η & Satellite Visibility', fa: 'بردارهای یکه، زاویهٔ غروب η و رویت‌پذیری ماهواره' },
        body: {
          en: 'Representing celestial directions as unit vectors n̂ = (cos δ cos α, cos δ sin α, sin δ) turns spherical geometry into concise dot and cross products—avoiding sign confusion and simplifying Olympiad horizon, inclination, and spacecraft visibility proofs.',
          fa: 'نمایش جهت‌های سماوی به‌صورت بردار یکهٔ n̂ = (cos δ cos α, cos δ sin α, sin δ) مسائل هندسهٔ کروی را به ضرب داخلی و خارجی ساده تبدیل می‌کند و خطاهای علامتی در طلوع و غروب، زاویهٔ میل مدار و دید ماهواره را از میان می‌برد.',
        },
        formula: 'n̂ = (cos δ cos α, cos δ sin α, sin δ),   cos η = sin φ sec δ,   (T⃗ − u⃗)·u⃗ = 0',
        proofSteps: [
          {
            heading: { en: 'Rise/Set Condition & Diurnal Arc', fa: 'شرط طلوع و غروب و کمان روزانه' },
            body: {
              en: 'A star lies on the horizon when n̂_obs · n̂_★ = 0. Expanding in equatorial coordinates yields sin φ sin δ + cos φ cos δ cos H = 0, giving diurnal duration T = 2 arccos(−tan φ tan δ).',
              fa: 'شرط قرار گرفتن ستاره روی افق n̂_obs · n̂_★ = 0 است که بسط آن در مختصات استوایی به رابطهٔ T = 2 arccos(−tan φ tan δ) می‌رسد.',
            },
            equation: 'n̂_obs · n̂_★ = 0  ⇒  cos H₀ = −tan φ tan δ,   T = 2 arccos(−tan φ tan δ)',
          },
          {
            heading: { en: 'Setting Angle η with the Horizon', fa: 'زاویهٔ غروب مسیر روزانه با افق (η)' },
            body: {
              en: 'The angle between the star’s diurnal tangent (parallel to the celestial equator) and the horizon plane equals the angle between their unit normals: the North Celestial Pole P̂ and zenith n̂_obs.',
              fa: 'زاویهٔ بین مسیر روزانهٔ ستاره و صفحهٔ افق از زاویهٔ بین بردارهای عمود بر آن‌ها (قطب شمال سماوی P̂ و سرسو n̂_obs) در نقطهٔ غروب به دست می‌آید.',
            },
            equation: 'cos η = |t̂_diurnal · n̂_obs| / sin p = sin φ sec δ',
          },
          {
            heading: { en: 'Great-Circle Pole & Satellite Horizon', fa: 'قطب دایره عظیمه و افق ماهواره' },
            body: {
              en: 'The unit normal of the great circle through n̂₁ and n̂₂ is n̂_12 = normalize(n̂₁ × n̂₂), directly yielding orbital inclination cos i = n̂_12 · ẑ. A spacecraft at position T⃗ is above the observer’s horizon at u⃗ exactly when (T⃗ − u⃗) · u⃗ ≥ 0.',
              fa: 'بردار یکهٔ عمود بر دایرهٔ عظیمهٔ گذرنده از n̂₁ و n̂₂ برابر normalize(n̂₁ × n̂₂) است و شرط دید ماهواره در مکان T⃗ از ناظر u⃗ برابر (T⃗ − u⃗) · u⃗ ≥ 0 می‌باشد.',
            },
            equation: 'n̂_12 = (n̂₁ × n̂₂)/|n̂₁ × n̂₂|,   (T⃗ − u⃗) · u⃗ ≥ 0  ∎',
          },
        ],
        view: 'sphere',
        dateUtc: '2026-06-21T16:30:00Z',
        observer: TEHRAN,
        visibleGuides: { showEquator: true, showHorizon: true, showSun: true, showLabels: true },
        overlay: 'pzx-triangle',
      },
    ],
  },
  {
    id: 'topic-14-rotating-zenith',
    title: { en: '14. Rotating-Zenith Technique: Same Azimuth & Equal Altitude', fa: '۱۴. تکنیک سرسوی چرخان: هم‌سمتی و هم‌ارتفاعی' },
    subtitle: { en: 'Fix stars & pole P, rotate zenith Z on colatitude circle r = 90° − φ', fa: 'ثابت نگه‌داشتن ستارگان و قطب P و چرخاندن سرسو Z روی دایرهٔ هم‌عرض' },
    difficulty: 'advanced',
    durationMin: 11,
    liveAction: {
      view: 'sphere',
      label: { en: 'Try Live on 3D Sphere', fa: 'آزمایش زنده روی کره سه‌بعدی' },
    },
    steps: [
      {
        id: 't14-rotating-z',
        title: { en: 'Locus of Zenith Z for Azimuth & Altitude Conditions', fa: 'مکان هندسی سرسو Z در شروط هم‌سمتی و هم‌ارتفاعی' },
        body: {
          en: 'Instead of rotating the entire sky around P every sidereal hour, keep all stars and the North Celestial Pole P fixed while rotating the observer’s zenith Z uniformly along the small circle of colatitude r = 90° − φ.',
          fa: 'به‌جای چرخاندن کل آسمان حول قطب P، ستارگان و قطب P را ثابت نگه دارید و سرسوی ناظر Z را روی دایرهٔ فرعی به شعاع هم‌عرض ۹۰° − φ بچرخانید.',
        },
        formula: 'PZ = 90° − φ,   Same Az: Z ∈ GC(S₁S₂),   Equal Alt: Z ∈ PerpBisector(AB)',
        proofSteps: [
          {
            heading: { en: 'Same-Azimuth Condition', fa: 'شرط هم‌سمتی ستارگان' },
            body: {
              en: 'Stars S₁, S₂, … share the same azimuth exactly when they lie on one vertical circle passing through zenith Z. In the fixed-star frame, Z simply lies on the great circle containing S₁ and S₂.',
              fa: 'دو یا چند ستاره دقیقاً زمانی هم‌سمت‌اند که روی یک دایرهٔ عمودی گذرنده از Z باشند؛ بنابراین در دستگاه ستارگان ثابت، Z روی دایرهٔ عظیمهٔ گذرنده از S₁ و S₂ قرار می‌گیرد.',
            },
            equation: 'Z ∈ GC(S₁, S₂)  ⇒  cos Δh = sin²φ + cos²φ cos θ',
          },
          {
            heading: { en: 'Equal-Altitude Locus & Once-Per-Day Tangency', fa: 'مکان هندسی هم‌ارتفاعی و تماس یک‌باره در روز' },
            body: {
              en: 'Equal altitude (h_A = h_B) means ZA = ZB, so Z lies on the spherical perpendicular bisector great circle of arc AB (normal proportional to n̂_A − n̂_B). The stars have equal altitude exactly once per sidereal day when the zenith circle r = 90° − φ is tangent to that bisector.',
              fa: 'شرط هم‌ارتفاعی ZA = ZB یعنی قرار گرفتن Z روی دایرهٔ عظیمهٔ عمودمنصف کمان AB (با بردار عمود متناسب با n̂_A − n̂_B). هم‌ارتفاعی دقیقاً یک بار در روز نجومی هنگامی رخ می‌دهد که دایرهٔ سرسو بر عمودمنصف مماس شود.',
            },
            equation: 'Z · (n̂_A − n̂_B) = 0,   |φ| = 90° − |δ_bisectorPole|  ∎',
          },
        ],
        view: 'sphere',
        dateUtc: '2026-03-20T18:00:00Z',
        observer: TEHRAN,
        visibleGuides: { showEquator: true, showHorizon: true, showGrid: true, showLabels: true },
      },
    ],
  },
];
