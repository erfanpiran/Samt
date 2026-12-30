import { Anchor, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import {
  EARTH_RADIUS_EQ_KM,
  MAX_KEPLER_ECCENTRICITY,
  computeKeplerTopocentric,
  propagateKepler,
  type KeplerianPresetId,
} from '../../core/orbital/kepler';
import { ORBITAL_PRESET_PALETTE, ORBITAL_PRESETS } from '../../core/orbital/presets';
import { getActiveKeplerianSatellite, useAnalyticalSatelliteStore } from '../../state/analyticalSatelliteStore';
import { useConstructionStore } from '../../state/constructionStore';
import { useObserverStore } from '../../state/observerStore';
import { useI18n } from '../i18n/useI18n';
import { InlineEditableNumber } from './InlineEditableNumber';
import { SelectField } from './SelectField';

/**
 * Compact inline Keplerian satellite creator/editor embedded inside Construction Tools
 * (and as a floating popover beside the Focus Studio HUD toolbar).
 */
export function SatelliteToolEditor({ compact = false }: { compact?: boolean }) {
  const { language } = useI18n();
  const fa = language === 'fa';

  const satStore = useAnalyticalSatelliteStore();
  const active = getActiveKeplerianSatellite(satStore);
  const utcMs = useObserverStore((s) => s.utcMs);
  const site = useObserverStore((s) => s.site);
  const gmstDeg = useObserverStore((s) => s.frames.sidereal.gastHours * 15);

  if (!active) return null;

  const st = propagateKepler(active, utcMs);
  const topo = computeKeplerTopocentric(st, site.latitudeDeg, site.longitudeDeg, site.heightM, gmstDeg);
  const altKm = active.semiMajorAxisKm - EARTH_RADIUS_EQ_KM;
  const set = (patch: Partial<typeof active>) =>
    useAnalyticalSatelliteStore.getState().updateSatellite(active.id, { ...patch, visible: true });

  return (
    <div
      className={`sat-tool-editor${compact ? ' sat-tool-editor--compact' : ''}`}
      data-testid={compact ? 'focus-sat-editor' : 'sat-tool-editor'}
    >
      <div className="sat-tool-editor__row">
        <SelectField
          testId={compact ? 'focus-sat-select' : 'sat-tool-select'}
          value={active.id}
          ariaLabel={fa ? 'انتخاب ماهواره' : 'Select satellite'}
          options={satStore.satellites.map((s) => ({ value: s.id, label: s.name }))}
          onChange={(id) => satStore.selectSatellite(id)}
        />
        <button
          type="button"
          className="button button--small"
          data-testid={compact ? 'focus-sat-add' : 'sat-tool-add'}
          title={fa ? 'افزودن ماهواره جدید' : 'Add new satellite'}
          aria-label={fa ? 'افزودن ماهواره جدید' : 'Add new satellite'}
          onClick={() => satStore.addSatellite('custom', utcMs, { visible: true, showMarkers: true })}
        >
          <Plus size={12} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="button button--small"
          data-testid={compact ? 'focus-sat-vis' : 'sat-tool-vis'}
          title={active.visible ? (fa ? 'مخفی کردن' : 'Hide orbit') : (fa ? 'نمایش روی کره' : 'Show on sphere')}
          aria-pressed={active.visible}
          onClick={() => satStore.toggleVisible(active.id)}
        >
          {active.visible ? <Eye size={12} aria-hidden="true" /> : <EyeOff size={12} aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="button button--small"
          data-testid={compact ? 'focus-sat-remove' : 'sat-tool-remove'}
          title={fa ? 'حذف ماهواره' : 'Remove satellite'}
          aria-label={fa ? 'حذف ماهواره' : 'Remove satellite'}
          onClick={() => satStore.removeSatellite(active.id)}
        >
          <Trash2 size={12} aria-hidden="true" />
        </button>
      </div>

      <div className="sat-tool-editor__presets" role="group" aria-label={fa ? 'پیش‌تنظیم مدار' : 'Orbit presets'}>
        {ORBITAL_PRESETS.filter((p) => p.id !== 'custom').map((p) => (
          <button
            key={p.id}
            type="button"
            className="button button--small"
            aria-pressed={active.presetId === p.id}
            title={fa ? p.nameFa : p.nameEn}
            data-testid={`${compact ? 'focus-' : ''}sat-tool-preset-${p.id}`}
            onClick={() => satStore.loadPreset(p.id as KeplerianPresetId, utcMs)}
          >
            {p.id === 'molniya' ? 'MOL' : p.id.toUpperCase()}
          </button>
        ))}
      </div>

      <div className="sat-tool-editor__name-row">
        <input
          type="text"
          className="input sat-tool-editor__name"
          value={active.name}
          maxLength={40}
          aria-label={fa ? 'نام ماهواره' : 'Satellite name'}
          data-testid={compact ? 'focus-sat-name' : 'sat-tool-name'}
          onChange={(e) => set({ name: e.target.value })}
        />
        <div className="sat-tool-editor__colors" role="group" aria-label={fa ? 'رنگ مدار' : 'Orbit color'}>
          {ORBITAL_PRESET_PALETTE.map((hex) => (
            <button
              key={hex}
              type="button"
              className={`sat-swatch${active.color.toLowerCase() === hex.toLowerCase() ? ' is-active' : ''}`}
              aria-label={hex}
              aria-pressed={active.color.toLowerCase() === hex.toLowerCase()}
              style={{ background: hex }}
              onClick={() => set({ color: hex })}
            />
          ))}
        </div>
      </div>

      <div className="sat-tool-editor__fields">
        <div className="sat-tool-field">
          <span>{fa ? 'ارتفاع h (km)' : 'Alt h (km)'}</span>
          <input
            type="range"
            min={160}
            max={40000}
            step={50}
            value={Math.min(40000, Math.max(160, altKm))}
            aria-label={fa ? 'ارتفاع h (km)' : 'Alt h (km)'}
            data-testid={compact ? 'focus-sat-alt' : 'sat-tool-alt'}
            onChange={(e) => set({ semiMajorAxisKm: EARTH_RADIUS_EQ_KM + Number(e.target.value), presetId: 'custom' })}
          />
          <InlineEditableNumber
            value={altKm}
            display={altKm.toFixed(0)}
            min={100}
            max={200000}
            suffix="km"
            ariaLabel={fa ? 'ارتفاع (km)' : 'Altitude (km)'}
            testId={compact ? 'focus-sat-alt-val' : 'sat-tool-alt-val'}
            onCommit={(val) => set({ semiMajorAxisKm: EARTH_RADIUS_EQ_KM + val, presetId: 'custom' })}
          />
        </div>
        <div className="sat-tool-field">
          <span>{fa ? 'خروج از مرکز e' : 'Ecc. e'}</span>
          <input
            type="range"
            min={0}
            max={MAX_KEPLER_ECCENTRICITY}
            step={0.01}
            value={active.eccentricity}
            aria-label={fa ? 'خروج از مرکز e' : 'Ecc. e'}
            data-testid={compact ? 'focus-sat-e' : 'sat-tool-e'}
            onChange={(e) => set({ eccentricity: Number(e.target.value), presetId: 'custom' })}
          />
          <InlineEditableNumber
            value={active.eccentricity}
            display={active.eccentricity.toFixed(2)}
            min={0}
            max={MAX_KEPLER_ECCENTRICITY}
            ariaLabel={fa ? 'خروج از مرکز e' : 'Eccentricity e'}
            testId={compact ? 'focus-sat-e-val' : 'sat-tool-e-val'}
            onCommit={(val) => set({ eccentricity: val, presetId: 'custom' })}
          />
        </div>
        <div className="sat-tool-field">
          <span>{fa ? 'میل i (°)' : 'Incl. i (°)'}</span>
          <input
            type="range"
            min={0}
            max={180}
            step={0.5}
            value={active.inclinationDeg}
            aria-label={fa ? 'میل i (°)' : 'Incl. i (°)'}
            data-testid={compact ? 'focus-sat-i' : 'sat-tool-i'}
            onChange={(e) => set({ inclinationDeg: Number(e.target.value), presetId: 'custom' })}
          />
          <InlineEditableNumber
            value={active.inclinationDeg}
            display={`${active.inclinationDeg.toFixed(1)}°`}
            min={0}
            max={180}
            suffix="°"
            ariaLabel={fa ? 'میل مداری i (°)' : 'Inclination i (°)'}
            testId={compact ? 'focus-sat-i-val' : 'sat-tool-i-val'}
            onCommit={(val) => set({ inclinationDeg: val, presetId: 'custom' })}
          />
        </div>
        <div className="sat-tool-field">
          <span>{fa ? 'گره صعودی Ω (°)' : 'RAAN Ω (°)'}</span>
          <input
            type="range"
            min={0}
            max={360}
            step={1}
            value={active.raanDeg}
            aria-label={fa ? 'گره صعودی Ω (°)' : 'RAAN Ω (°)'}
            data-testid={compact ? 'focus-sat-raan' : 'sat-tool-raan'}
            onChange={(e) => set({ raanDeg: Number(e.target.value), presetId: 'custom' })}
          />
          <InlineEditableNumber
            value={active.raanDeg}
            display={`${active.raanDeg.toFixed(0)}°`}
            min={0}
            max={360}
            suffix="°"
            wrap360
            ariaLabel={fa ? 'گره صعودی Ω (°)' : 'RAAN Ω (°)'}
            testId={compact ? 'focus-sat-raan-val' : 'sat-tool-raan-val'}
            onCommit={(val) => set({ raanDeg: val, presetId: 'custom' })}
          />
        </div>
        <div className="sat-tool-field">
          <span>{fa ? 'حضیض ω (°)' : 'Arg ω (°)'}</span>
          <input
            type="range"
            min={0}
            max={360}
            step={1}
            value={active.argPeriapsisDeg}
            aria-label={fa ? 'حضیض ω (°)' : 'Arg ω (°)'}
            data-testid={compact ? 'focus-sat-omega' : 'sat-tool-omega'}
            onChange={(e) => set({ argPeriapsisDeg: Number(e.target.value), presetId: 'custom' })}
          />
          <InlineEditableNumber
            value={active.argPeriapsisDeg}
            display={`${active.argPeriapsisDeg.toFixed(0)}°`}
            min={0}
            max={360}
            suffix="°"
            wrap360
            ariaLabel={fa ? 'شناسه حضیض ω (°)' : 'Argument of periapsis ω (°)'}
            testId={compact ? 'focus-sat-omega-val' : 'sat-tool-omega-val'}
            onCommit={(val) => set({ argPeriapsisDeg: val, presetId: 'custom' })}
          />
        </div>
        <div className="sat-tool-field">
          <span>{fa ? 'آنومالی M₀ (°)' : 'M₀ (°)'}</span>
          <input
            type="range"
            min={0}
            max={360}
            step={1}
            value={active.meanAnomalyAtEpochDeg}
            aria-label={fa ? 'آنومالی M₀ (°)' : 'M₀ (°)'}
            data-testid={compact ? 'focus-sat-m0' : 'sat-tool-m0'}
            onChange={(e) => set({ meanAnomalyAtEpochDeg: Number(e.target.value) })}
          />
          <InlineEditableNumber
            value={active.meanAnomalyAtEpochDeg}
            display={`${active.meanAnomalyAtEpochDeg.toFixed(0)}°`}
            min={0}
            max={360}
            suffix="°"
            wrap360
            ariaLabel={fa ? 'آنومالی میانگین M₀ (°)' : 'Mean anomaly M₀ (°)'}
            testId={compact ? 'focus-sat-m0-val' : 'sat-tool-m0-val'}
            onCommit={(val) => set({ meanAnomalyAtEpochDeg: val })}
          />
        </div>
      </div>

      <div className="sat-tool-editor__checks">
        <label className="check-row">
          <input
            type="checkbox"
            checked={active.showMarkers}
            data-testid={compact ? 'focus-sat-markers' : 'sat-tool-markers'}
            onChange={() => satStore.toggleMarkers(active.id)}
          />
          <span>{fa ? 'نشانگرهای Ω / ☋ / P / A' : 'Markers (Ω / ☋ / P / A)'}</span>
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={active.showSightline}
            data-testid={compact ? 'focus-sat-sightline' : 'sat-tool-sightline'}
            onChange={() => satStore.toggleSightline(active.id)}
          />
          <span>{fa ? 'خط ناظر به ماهواره' : 'Observer → Satellite line'}</span>
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={active.j2Precession}
            data-testid={compact ? 'focus-sat-j2' : 'sat-tool-j2'}
            onChange={(e) => set({ j2Precession: e.target.checked })}
          />
          <span>{fa ? 'تقدیمی J₂' : 'J₂ precession'}</span>
        </label>
      </div>

      <button
        type="button"
        className="button button--small sat-tool-editor__anchor"
        data-testid={compact ? 'focus-sat-anchor' : 'sat-tool-anchor'}
        onClick={() => {
          satStore.updateSatellite(active.id, { visible: true });
          useConstructionStore.getState().addSatelliteLinkedPoint(active.id, active.name.split(' ')[0] || 'Sat');
        }}
      >
        <Anchor size={12} aria-hidden="true" />
        <span>{fa ? 'ایجاد نقطهٔ زنده روی ماهواره' : 'Anchor live point on satellite'}</span>
      </button>

      <div className="sat-tool-editor__kpi num" dir="ltr" data-testid={compact ? 'focus-sat-kpi' : 'sat-tool-kpi'}>
        <span>{`T ${st.periodMin.toFixed(1)}m`}</span>
        <span>{`v ${st.speedKmS.toFixed(2)} km/s`}</span>
        <span>{`Alt ${topo.altitudeDeg.toFixed(1)}°`}</span>
        <span>{`ρ ${topo.slantRangeKm.toFixed(0)} km`}</span>
      </div>
    </div>
  );
}
