import { useState } from 'react';
import { parseUserNumber } from '../../core/coordinates/eqjInput';
import {
  fourPartCotangentChecks,
  polarTriangleMeasures,
  solveSphericalTriangle,
  TRIANGLE_KEYS,
  type TriangleGivens,
  type TriangleQuantity,
  type TriangleSolveResult,
} from '../../core/geometry/triangleSolver';
import { normalizeKnownNonZero } from '../../core/geometry/vector';
import { useConstructionStore } from '../../state/constructionStore';
import { useLabStore } from '../../state/labStore';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { formatCoordinate } from '../format';
import { useI18n } from '../i18n/useI18n';
import { InfoPopover } from './InfoPopover';
import { SegmentedControl } from './SegmentedControl';

const empty = (): Record<TriangleQuantity, string> => ({ a: '', b: '', c: '', A: '', B: '', C: '' });
const SIDE_KEYS: readonly TriangleQuantity[] = ['a', 'b', 'c'];
const ANGLE_KEYS: readonly TriangleQuantity[] = ['A', 'B', 'C'];
const RAD_TO_DEG = 180 / Math.PI;

export function TriangleSolverPanel() {
  const { language } = useI18n();
  const text = (en: string, fa: string) => (language === 'fa' ? fa : en);
  const precision = useLabStore((s) => s.coordinatePrecision);
  const showPolarOnSphere = useOlympiadOverlayStore((s) => s.showPolarTriangle);
  const [fields, setFields] = useState(empty);
  const [result, setResult] = useState<TriangleSolveResult | null>(null);
  const [givenMask, setGivenMask] = useState<Partial<Record<TriangleQuantity, boolean>>>({});
  const [selected, setSelected] = useState(0);
  const [drawn, setDrawn] = useState(false);
  const [showPolarReadout, setShowPolarReadout] = useState(true);

  const solution = result?.solutions[selected];
  const polar = solution ? polarTriangleMeasures(solution) : null;
  const cotChecks = solution ? fourPartCotangentChecks(solution) : [];

  const messages = {
    invalid: text(
      'Use finite angles strictly between 0° and 180°. Leave unknown fields blank.',
      'مقادیر باید عدد و بین صفر و ۱۸۰ درجه باشند. مجهول‌ها را خالی بگذارید.',
    ),
    underdetermined: text(
      'Supply at least three independent quantities; some right-angle triples leave infinitely many shapes.',
      'دست‌کم سه کمیت مستقل لازم است؛ بعضی ترکیب‌های زاویهٔ قائمه بی‌نهایت جواب دارند.',
    ),
    impossible: text(
      'No convex minor-arc triangle satisfies all supplied values. Check opposite pairs and redundant inputs.',
      'هیچ مثلث محدب با کمان‌های کوتاه همهٔ مقادیر را برآورده نمی‌کند. جفت‌های مقابل را بررسی کنید.',
    ),
    singular: text(
      'Degenerate or too close to a singular triangle for a stable solution.',
      'مثلث تباهیده یا بیش از حد نزدیک به حالت تکین است.',
    ),
  };

  const solve = () => {
    const given: TriangleGivens = {};
    const mask: Partial<Record<TriangleQuantity, boolean>> = {};
    for (const key of TRIANGLE_KEYS) {
      if (fields[key].trim()) {
        const parsed = parseUserNumber(fields[key]);
        given[key] = parsed === null ? NaN : (parsed * Math.PI) / 180;
        mask[key] = true;
      }
    }
    setGivenMask(mask);
    setResult(solveSphericalTriangle(given));
    setSelected(0);
    setDrawn(false);
  };

  const togglePolarSphere = () => {
    if (!solution) return;
    const ov = useOlympiadOverlayStore.getState();
    if (!showPolarOnSphere) {
      ov.setPolarSourceVertices(solution.vertices);
      ov.setShowPolarTriangle(true);
      useLabStore.getState().setStageView('sphere');
      const center = normalizeKnownNonZero(
        [0, 1, 2].map((i) => solution.vertices.reduce((sum, v) => sum + v[i]!, 0)) as [number, number, number],
      );
      useLabStore.getState().issueViewCommand('lookAt', center);
    } else {
      ov.setShowPolarTriangle(false);
    }
  };

  const solutionValue = (key: TriangleQuantity): number | null => {
    if (!solution) return null;
    const idx = TRIANGLE_KEYS.indexOf(key);
    return idx >= 0 ? ([...solution.sides, ...solution.angles][idx]! * RAD_TO_DEG) : null;
  };

  return (
    <details className="triangle-solver" data-testid="triangle-solver">
      <summary className="section-head-inline">
        <span>{text('Solve a spherical triangle', 'حل مثلث کروی')}</span>
        <InfoPopover
          label={text('Triangle solver help', 'راهنمای حل مثلث کروی')}
          text={text(
            'Enter any 3 known sides or angles (0°–180°). Supports Cosine, Sine, Four-Part Cotangent verification, and dual Polar Triangle relations.',
            'هر ۳ ضلع یا زاویهٔ معلوم را وارد کنید (۰ تا ۱۸۰ درجه). شامل بررسی فرمول‌های چهاربخشی کتانژانت و مثلث قطبی متناظر.',
          )}
        />
      </summary>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          solve();
        }}
      >
        <div className="solver-grid" dir="ltr">
          <div className="solver-grid__col">
            <div className="solver-grid__head">{text('Sides (°)', 'اضلاع (°)')}</div>
            {SIDE_KEYS.map((key) => {
              const raw = fields[key].trim();
              const parsed = raw ? parseUserNumber(raw) : null;
              const invalid = Boolean(raw) && (parsed === null || parsed <= 0 || parsed >= 180);
              const isGiven = Boolean(solution && givenMask[key]);
              const isSolved = Boolean(solution && !givenMask[key]);
              const solvedDeg = isSolved ? solutionValue(key) : null;
              return (
                <label
                  className={`solver-cell${isGiven ? ' is-given' : ''}${isSolved ? ' is-solved' : ''}`}
                  key={key}
                >
                  <span className="solver-cell__top">
                    <bdi>{key}</bdi>
                    {isGiven && <span className="solver-badge solver-badge--given">{text('Given', 'معلوم')}</span>}
                    {isSolved && <span className="solver-badge solver-badge--solved">{text('Solved', 'یافته')}</span>}
                  </span>
                  <input
                    data-testid={`triangle-${key}`}
                    className="num"
                    inputMode="decimal"
                    value={solvedDeg !== null ? formatCoordinate(solvedDeg, precision, 4) : fields[key]}
                    placeholder="—"
                    aria-invalid={invalid}
                    onChange={(e) => {
                      setFields({ ...fields, [key]: e.target.value });
                      setResult(null);
                      setDrawn(false);
                    }}
                  />
                </label>
              );
            })}
          </div>

          <div className="solver-grid__col">
            <div className="solver-grid__head">{text('Angles (°)', 'زاویه‌ها (°)')}</div>
            {ANGLE_KEYS.map((key) => {
              const raw = fields[key].trim();
              const parsed = raw ? parseUserNumber(raw) : null;
              const invalid = Boolean(raw) && (parsed === null || parsed <= 0 || parsed >= 180);
              const isGiven = Boolean(solution && givenMask[key]);
              const isSolved = Boolean(solution && !givenMask[key]);
              const solvedDeg = isSolved ? solutionValue(key) : null;
              return (
                <label
                  className={`solver-cell${isGiven ? ' is-given' : ''}${isSolved ? ' is-solved' : ''}`}
                  key={key}
                >
                  <span className="solver-cell__top">
                    <bdi>{key}</bdi>
                    {isGiven && <span className="solver-badge solver-badge--given">{text('Given', 'معلوم')}</span>}
                    {isSolved && <span className="solver-badge solver-badge--solved">{text('Solved', 'یافته')}</span>}
                  </span>
                  <input
                    data-testid={`triangle-${key}`}
                    className="num"
                    inputMode="decimal"
                    value={solvedDeg !== null ? formatCoordinate(solvedDeg, precision, 4) : fields[key]}
                    placeholder="—"
                    aria-invalid={invalid}
                    onChange={(e) => {
                      setFields({ ...fields, [key]: e.target.value });
                      setResult(null);
                      setDrawn(false);
                    }}
                  />
                </label>
              );
            })}
          </div>
        </div>

        <div className="numeric__actions">
          <button type="submit" className="button button--small" data-testid="triangle-solve">
            {text('Solve', 'حل')}
          </button>
          <button
            type="button"
            className="button button--small"
            onClick={() => {
              setFields(empty());
              setResult(null);
              setGivenMask({});
              setDrawn(false);
            }}
          >
            {text('Clear', 'پاک‌کردن')}
          </button>
          <button
            type="button"
            className="button button--small"
            data-testid="triangle-example"
            onClick={() => {
              setFields({ ...empty(), a: '90', b: '90', c: '90' });
              setResult(null);
              setGivenMask({});
              setDrawn(false);
            }}
          >
            {text('Octant', 'یک‌هشتم')}
          </button>
        </div>
      </form>

      {result && result.status !== 'solved' && (
        <p role="alert" className="tool-message tool-message--error">
          {messages[result.status]}
        </p>
      )}

      {result?.status === 'solved' && solution && (
        <div data-testid="triangle-solutions" className="solver-results">
          {result.solutions.length > 1 && (
            <div className="field-inline">
              <span>{text('Branch', 'شاخه')}</span>
              <SegmentedControl
                testId="triangle-solution"
                value={String(selected)}
                ariaLabel={text('Solution', 'جواب')}
                options={result.solutions.map((_, i) => ({ value: String(i), label: String(i + 1) }))}
                onChange={(val) => {
                  setSelected(Number(val));
                  setDrawn(false);
                }}
              />
            </div>
          )}

          <dl className="readout solver-summary">
            <div>
              <dt>{text('Excess E / Area (R=1)', 'اضافهٔ کروی E / مساحت')}</dt>
              <dd className="num">{formatCoordinate(solution.solidAngle, precision, 6)} sr</dd>
            </div>
            <div>
              <dt>{text('Perimeter', 'محیط')}</dt>
              <dd className="num">{formatCoordinate(solution.perimeter * RAD_TO_DEG, precision, 4)}°</dd>
            </div>
          </dl>

          <div className="numeric__actions">
            <button
              type="button"
              className="button button--small"
              data-testid="triangle-draw"
              disabled={drawn}
              onClick={() => {
                if (!useConstructionStore.getState().addSolvedTriangle(solution.vertices)) return;
                const lab = useLabStore.getState();
                lab.setStageView('sphere');
                const center = normalizeKnownNonZero(
                  [0, 1, 2].map((i) => solution.vertices.reduce((sum, v) => sum + v[i]!, 0)) as [number, number, number],
                );
                lab.issueViewCommand('lookAt', center);
                setDrawn(true);
              }}
            >
              {drawn ? text('Added on sphere', 'افزوده شد') : text('Add to sphere', 'افزودن به کره')}
            </button>

            <button
              type="button"
              className="button button--small"
              aria-pressed={showPolarOnSphere}
              data-testid="triangle-polar-sphere-toggle"
              onClick={togglePolarSphere}
            >
              {showPolarOnSphere
                ? text('Hide polar dual', 'مخفی‌سازی مثلث قطبی')
                : text('Show polar dual', 'نمایش مثلث قطبی روی کره')}
            </button>
          </div>

          {/* Live Polar Triangle Readout */}
          {polar && (
            <section className="solver-polar" data-testid="triangle-polar-panel">
              <div className="solver-polar__head">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={showPolarReadout}
                    onChange={(e) => setShowPolarReadout(e.target.checked)}
                    data-testid="triangle-polar-readout-toggle"
                  />
                  <span>{text("Polar Triangle (a′ = 180° − A, A′ = 180° − a)", "مثلث قطبی متناظر (a′ = 180° − A)")}</span>
                </label>
              </div>
              {showPolarReadout && (
                <div className="solver-polar__grid" dir="ltr">
                  {(['a′', 'b′', 'c′'] as const).map((lbl, i) => (
                    <div key={lbl} className="solver-polar__cell">
                      <span>{lbl}</span>
                      <strong className="num">{formatCoordinate(polar.sides[i]! * RAD_TO_DEG, precision, 3)}°</strong>
                    </div>
                  ))}
                  {(['A′', 'B′', 'C′'] as const).map((lbl, i) => (
                    <div key={lbl} className="solver-polar__cell">
                      <span>{lbl}</span>
                      <strong className="num">{formatCoordinate(polar.angles[i]! * RAD_TO_DEG, precision, 3)}°</strong>
                    </div>
                  ))}
                  <div className="solver-polar__meta">
                    <span>E′ = <bdi className="num">{formatCoordinate(polar.excess, precision, 5)} sr</bdi></span>
                    <span>Δ = <bdi className="num">{polar.maxDualityResidual.toExponential(1)}</bdi></span>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Derivation / Steps drawer including Four-Part Cotangent Formulas */}
          <details className="solver-derivation" data-testid="triangle-derivation">
            <summary>{text('Derivation & Four-Part Cotangent Formulas', 'مراحل و فرمول‌های چهاربخشی کتانژانت')}</summary>
            <p className="formula">cos(inner side)·cos(inner angle) = sin(inner side)·cot(other side) − sin(inner angle)·cot(other angle)</p>
            <ul className="solver-cot-list" dir="ltr">
              {cotChecks.map((chk) => (
                <li key={chk.id} className={chk.passed ? 'is-ok' : 'is-warn'}>
                  <code>{chk.formula}</code>
                  <span className="num">
                    LHS {chk.lhs.toFixed(5)} · RHS {chk.rhs.toFixed(5)} · Δ {chk.residual.toExponential(1)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="formula">cos a = cos b cos c + sin b sin c cos A</p>
            <p className="formula">sin A / sin a = sin B / sin b = sin C / sin c</p>
            <p className="formula">E = A + B + C − π · a′ = π − A · A′ = π − a</p>
          </details>
        </div>
      )}
    </details>
  );
}
