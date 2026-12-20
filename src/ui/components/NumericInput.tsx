import { useState } from 'react';
import { parseAngularRadiusDeg } from '../../core/coordinates/eqjInput';
import { parseFrameInput } from '../../core/coordinates/frameInput';
import { frameToEqj } from '../../core/coordinates/frames';
import { getPoint, type Binding } from '../../core/construction';
import { currentConstruction, useConstructionStore } from '../../state/constructionStore';
import { useObserverStore } from '../../state/observerStore';
import type { MessageKey } from '../i18n/messages';
import { useI18n } from '../i18n/useI18n';
import { FrameFields, type FrameFieldsValue } from './FrameFields';

/**
 * Precise input in any of the four frames. The typed coordinates are converted ONCE to an EQJ direction with the
 * current observer/instant; the new object then follows its binding (inertial: fixed RA/Dec; horizon: fixed Az/Alt).
 */
export function NumericInput() {
  const { t } = useI18n();
  const [fields, setFields] = useState<FrameFieldsValue>({ frame: 'equatorial', lon: '0', lonUnit: 'hours', lat: '0' });
  const [radius, setRadius] = useState('30');
  const [error, setError] = useState<MessageKey | null>(null);
  const toolState = useConstructionStore((s) => s.toolState);
  const newBinding = useConstructionStore((s) => s.newBinding);
  const construction = useConstructionStore((s) => currentConstruction(s));
  const store = useConstructionStore.getState;

  const direction = () => {
    const parsed = parseFrameInput(fields);
    if (!parsed.ok) {
      setError('err.invalid-angle');
      return null;
    }
    setError(null);
    return frameToEqj(useObserverStore.getState().frames, fields.frame, parsed.value.direction);
  };

  const polePoint = toolState.tool === 'small-circle' && toolState.picks[0] ? getPoint(construction, toolState.picks[0]) : undefined;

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

  return (
    <section className="numeric" aria-labelledby="numeric-title">
      <h3 id="numeric-title">{t('numeric.title')}</h3>
      <FrameFields value={fields} onChange={setFields} testPrefix="numeric" />
      <p className="note">{t('coord.lonRange')}</p>
      <fieldset className="binding-choice" data-testid="new-binding">
        <legend>{t('binding.new')}</legend>
        {(['inertial', 'horizon'] as const satisfies readonly Binding[]).map((binding) => (
          <label key={binding} className="check">
            <input type="radio" name="new-binding" value={binding} checked={newBinding === binding} onChange={() => store().setNewBinding(binding)} data-binding={binding} />
            <span>{t(binding === 'inertial' ? 'binding.inertial' : 'binding.horizon')}</span>
          </label>
        ))}
      </fieldset>
      <div className="numeric__actions">
        <button
          type="button"
          className="button button--small"
          data-testid="numeric-add-point"
          onClick={() => {
            const d = direction();
            if (d) store().addPointAt(d);
          }}
        >
          {t('numeric.addPoint')}
        </button>
        {toolState.tool === 'great-circle' && (
          <button
            type="button"
            className="button button--small"
            data-testid="numeric-add-gc"
            onClick={() => {
              const d = direction();
              if (d) store().addGreatCircleFromNormal(d);
            }}
          >
            {t('numeric.addGreatCircle')}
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
      {toolState.tool === 'small-circle' && (
        <div className="numeric__sc">
          <label className="field-inline">
            <span>{t('numeric.radius')}</span>
            <input className="num" dir="ltr" inputMode="decimal" value={radius} onChange={(e) => setRadius(e.target.value)} data-testid="numeric-radius" />
          </label>
          <p className="note">{polePoint ? t('numeric.poleFromPick', { name: polePoint.label }) : t('numeric.poleFromFields')}</p>
          <button type="button" className="button button--small" data-testid="numeric-add-sc" onClick={createSmallCircle}>
            {t('numeric.createSmallCircle')}
          </button>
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
