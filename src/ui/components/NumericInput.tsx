import { useEffect, useState } from 'react';
import { Circle, CircleDot, MapPin } from 'lucide-react';
import { parseAngularRadiusDeg } from '../../core/coordinates/eqjInput';
import { parseFrameInput } from '../../core/coordinates/frameInput';
import { allFrameAngles, frameToEqj } from '../../core/coordinates/frames';
import { getPoint, type Binding, type PointColorId } from '../../core/construction';
import { normalizeKnownNonZero, type Vec3 } from '../../core/geometry/vector';
import { currentConstruction, useConstructionStore } from '../../state/constructionStore';
import { useLabStore } from '../../state/labStore';
import { useObserverStore } from '../../state/observerStore';
import { formatFrameLatitude, formatFrameLongitude } from '../format';
import type { MessageKey } from '../i18n/messages';
import { useI18n } from '../i18n/useI18n';
import { FrameFields, type FrameFieldsValue } from './FrameFields';
import { SegmentedControl } from './SegmentedControl';

const POINT_SWATCHES: readonly { readonly id: PointColorId; readonly label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'blue', label: 'Blue' },
  { id: 'green', label: 'Green' },
  { id: 'amber', label: 'Amber' },
  { id: 'violet', label: 'Violet' },
  { id: 'pink', label: 'Pink' },
];

type PointEntryMode = 'click' | 'exact';

/**
 * Compact, contextual Point & Circle entry panel:
 * - Shares `newPointColor` in constructionStore so Click-on-sphere AND Exact coords both honor swatches.
 * - Hides "Add Point" when Small Circle or Great Circle tool is active (shows only the circle button).
 * - Places Radius cleanly inline next to coordinates for Small Circle.
 */
export function NumericInput() {
  const { t, language } = useI18n();
  const fa = language === 'fa';
  const text = (en: string, faLabel: string) => (fa ? faLabel : en);

  const [mode, setMode] = useState<PointEntryMode>('exact');
  const [fields, setFields] = useState<FrameFieldsValue>({ frame: 'equatorial', lon: '0', lonUnit: 'hours', lat: '0' });
  const [label, setLabel] = useState('');
  const [radius, setRadius] = useState('30');
  const [error, setError] = useState<MessageKey | null>(null);
  const [hoverEqj, setHoverEqj] = useState<Vec3 | null>(null);

  const toolState = useConstructionStore((s) => s.toolState);
  const newBinding = useConstructionStore((s) => s.newBinding);
  const color = useConstructionStore((s) => s.newPointColor);
  const construction = useConstructionStore((s) => currentConstruction(s));
  const frames = useObserverStore((s) => s.frames);
  const precision = useLabStore((s) => s.coordinatePrecision);
  const store = useConstructionStore.getState;

  useEffect(() => {
    if (mode !== 'click') return;
    const onHover = (event: Event) => {
      const detail = (event as CustomEvent<Vec3 | null>).detail;
      setHoverEqj(detail ?? null);
    };
    window.addEventListener('sal:sphere-hover-coords', onHover);
    return () => window.removeEventListener('sal:sphere-hover-coords', onHover);
  }, [mode]);

  const direction = () => {
    const parsed = parseFrameInput(fields);
    if (!parsed.ok) {
      setError('err.invalid-angle');
      return null;
    }
    setError(null);
    return frameToEqj(useObserverStore.getState().frames, fields.frame, parsed.value.direction);
  };

  const isSmallCircle = toolState.tool === 'small-circle';
  const isGreatCircle = toolState.tool === 'great-circle';
  const isCircleTool = isSmallCircle || isGreatCircle;
  const polePoint = isSmallCircle && toolState.picks[0] ? getPoint(construction, toolState.picks[0]) : undefined;

  const createSmallCircle = (): void => {
    const rho = parseAngularRadiusDeg(radius);
    if (!rho.ok) {
      setError('err.degenerate-circle');
      return;
    }
    if (polePoint) {
      setError(null);
      store().addSmallCircleNumeric({ pointId: polePoint.id }, rho.value);
      return;
    }
    const pole = direction();
    if (pole) store().addSmallCircleNumeric({ direction: pole }, rho.value);
  };

  const hoverAngles = hoverEqj ? allFrameAngles(frames, normalizeKnownNonZero(hoverEqj)) : null;

  const swatchRow = (
    <div className="point-swatch-row" role="group" aria-label={text('Point color', 'رنگ نقطه')}>
      {POINT_SWATCHES.map((sw) => (
        <button
          key={sw.id}
          type="button"
          className={`point-swatch point-swatch--${sw.id}${color === sw.id ? ' is-active' : ''}`}
          aria-pressed={color === sw.id}
          aria-label={sw.label}
          title={sw.label}
          data-testid={`point-swatch-${sw.id}`}
          onClick={() => store().setNewPointColor(sw.id)}
        />
      ))}
    </div>
  );

  const heading = isSmallCircle
    ? text('Small circle', 'دایره صغیره')
    : isGreatCircle
      ? text('Great circle', 'دایره عظیمه')
      : text('Add point', 'افزودن نقطه');

  return (
    <section className="numeric numeric--compact" aria-labelledby="numeric-title" data-testid="point-tool-panel">
      <div className="section-head-inline">
        <h3 id="numeric-title">{heading}</h3>
        {!isCircleTool && (
          <SegmentedControl
            testId="point-entry-mode"
            value={mode}
            ariaLabel={text('Point entry mode', 'حالت افزودن نقطه')}
            options={[
              { value: 'click', label: text('Click', 'کلیک') },
              { value: 'exact', label: text('Coords', 'مختصات') },
            ]}
            onChange={(val) => {
              const next = val as PointEntryMode;
              setMode(next);
              if (next === 'click') store().setTool('point');
            }}
          />
        )}
      </div>

      {!isCircleTool && mode === 'click' ? (
        <div className="point-click-card" data-testid="point-click-readout">
          <div className="point-click-card__coords num" dir="ltr">
            {hoverAngles ? (
              <>
                <span>
                  RA {formatFrameLongitude('equatorial', hoverAngles.equatorial, '—', precision)} · Dec{' '}
                  {formatFrameLatitude(hoverAngles.equatorial, precision)}
                </span>
                <span>
                  Az {formatFrameLongitude('horizontal', hoverAngles.horizontal, '—', precision)} · Alt{' '}
                  {formatFrameLatitude(hoverAngles.horizontal, precision)}
                </span>
              </>
            ) : (
              <span>—</span>
            )}
          </div>
          {swatchRow}
        </div>
      ) : (
        <div className="point-exact-card">
          <FrameFields
            value={fields}
            onChange={setFields}
            testPrefix="numeric"
            inlineExtra={
              isSmallCircle ? (
                <label className="field-compact field-compact--radius">
                  <span>{t('numeric.radius')}</span>
                  <input className="num" dir="ltr" inputMode="decimal" value={radius} onChange={(e) => setRadius(e.target.value)} data-testid="numeric-radius" />
                </label>
              ) : undefined
            }
          />

          {!isCircleTool && (
            <div className="point-meta-row">
              <label className="field-compact point-meta-row__label">
                <span>{text('Label', 'برچسب')}</span>
                <input
                  type="text"
                  maxLength={16}
                  value={label}
                  placeholder={text('Auto', 'خودکار')}
                  data-testid="numeric-point-label"
                  onChange={(e) => setLabel(e.target.value)}
                />
              </label>
              {swatchRow}
            </div>
          )}

          <fieldset className="binding-choice binding-choice--compact" data-testid="new-binding">
            <legend>{t('binding.new')}</legend>
            {(['inertial', 'horizon'] as const satisfies readonly Binding[]).map((binding) => (
              <label key={binding} className="check">
                <input
                  type="radio"
                  name="new-binding"
                  value={binding}
                  checked={newBinding === binding}
                  onChange={() => store().setNewBinding(binding)}
                  data-binding={binding}
                />
                <span>{t(binding === 'inertial' ? 'binding.inertial' : 'binding.horizon')}</span>
              </label>
            ))}
          </fieldset>

          {polePoint && <span className="note num">{t('numeric.poleFromPick', { name: polePoint.label })}</span>}

          <div className="numeric__actions">
            {!isCircleTool && (
              <button
                type="button"
                className="button button--small button--primary"
                data-testid="numeric-add-point"
                onClick={() => {
                  const d = direction();
                  if (!d) return;
                  store().addPointAt(d, { ...(label.trim() ? { label: label.trim() } : {}), color });
                  setLabel('');
                }}
              >
                <MapPin size={13} strokeWidth={1.6} aria-hidden="true" />
                <span>{t('numeric.addPoint')}</span>
              </button>
            )}
            {isGreatCircle && (
              <button
                type="button"
                className="button button--small button--primary"
                data-testid="numeric-add-gc"
                onClick={() => {
                  const d = direction();
                  if (d) store().addGreatCircleFromNormal(d);
                }}
              >
                <Circle size={13} strokeWidth={1.6} aria-hidden="true" />
                <span>{t('numeric.addGreatCircle')}</span>
              </button>
            )}
            {isSmallCircle && (
              <button
                type="button"
                className="button button--small button--primary"
                data-testid="numeric-add-sc"
                onClick={createSmallCircle}
              >
                <CircleDot size={13} strokeWidth={1.6} aria-hidden="true" />
                <span>{t('numeric.createSmallCircle')}</span>
              </button>
            )}
            {toolState.tool === 'arc' && toolState.awaitingGuide && (
              <button
                type="button"
                className="button button--small"
                data-testid="numeric-arc-plane"
                onClick={() => {
                  const d = direction();
                  if (d) store().addArcWithNormalGuide(d);
                }}
              >
                {t('numeric.useArcPlane')}
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <p className="tool-message tool-message--error" role="alert">
          {t(error)}
        </p>
      )}
    </section>
  );
}
