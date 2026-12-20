import { useState } from 'react';
import { PRESETS, loadCatalogPreset, usePresetStore } from '../../state/presetStore';
import { useLabStore } from '../../state/labStore';
import { useI18n } from '../i18n/useI18n';
import { InfoPopover } from './InfoPopover';
import { SelectField } from './SelectField';

export function PresetPanel() {
  const { t, language } = useI18n();
  const { active, copies, recovery, error } = usePresetStore();
  const [selected, setSelected] = useState('octant');
  return <section className="presets" aria-label={t('experiments.title')}>
    <h3 className="section-head-inline">
      <span>{t('experiments.title')}</span>
      <InfoPopover label={t('experiments.title')} text={t('experiments.recoveryPolicy')} />
    </h3>
    <div className="field-inline">
      <span>{t('experiments.choose')}</span>
      <SelectField
        testId="preset-select"
        value={selected}
        ariaLabel={t('experiments.choose')}
        options={[...PRESETS, ...copies].map(p => ({ value: p.id, label: p.title[language] }))}
        onChange={val => setSelected(val)}
      />
    </div>
    <div className="numeric__actions">
      <button className="button button--small" data-testid="preset-load" onClick={() => loadCatalogPreset(selected)}>{t('experiments.load')}</button>
      <button className="button button--small" data-testid="preset-reset" disabled={!active} onClick={() => usePresetStore.getState().reset()}>{t('experiments.reset')}</button>
      <button className="button button--small" data-testid="preset-restore" disabled={!recovery} onClick={() => usePresetStore.getState().restore()}>{t('experiments.restore')}</button>
    </div>
    {active && <><p data-testid="preset-active"><strong>{active.title[language]}</strong></p><p className="note">{active.objective[language]}</p><p className="note">{active.expectation[language]}</p></>}
    {error && <p role="alert" data-testid="preset-error">{t('experiments.invalid')} <bdi>{error}</bdi></p>}
    <button className="button button--small" data-testid="experiments-open" onClick={() => useLabStore.getState().setStageView('experiments')}>{t('experiments.open')}</button>
  </section>;
}
