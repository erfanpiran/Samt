import { useMemo } from 'react';
import { eqjToEqdMatrix } from '../../adapters/astronomyEngine';
import { almucantarCrossings } from '../../core/coordinates/almucantar';
import { HORIZON_THRESHOLDS_DEG } from '../../core/coordinates/diurnal';
import { buildPzxTriangleModel, type PzxElement } from '../../core/coordinates/olympiadOverlays';
import { epochFromPrecessionAngleDeg, precessionAngleDegFromEpoch, precessedNorthPoleEqj } from '../../core/coordinates/precession';
import { horizontalRates } from '../../core/coordinates/rates';
import { computeGreatCirclePath } from '../../core/geodesy/greatCirclePath';
import { steradiansToSqDeg } from '../../core/geometry/sphericalArea';
import { currentConstruction, useConstructionStore } from '../../state/constructionStore';
import { useEphemerisStore } from '../../state/ephemerisStore';
import { useLabStore } from '../../state/labStore';
import { useObserverStore } from '../../state/observerStore';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { isFieldLocked, useLearningStore } from '../../state/learningStore';
import { formatCoordinate } from '../format';
import { useI18n } from '../i18n/useI18n';
import type { MessageKey } from '../i18n/messages';
import { PzxTriangleIcon } from '../icons/astronomyIcons';
import { SegmentedControl } from './SegmentedControl';
import { SelectField } from './SelectField';

const THRESHOLDS: readonly { value: number; key: MessageKey }[] = [
  { value: HORIZON_THRESHOLDS_DEG.geometric, key: 'olympiad.threshold.geometric' },
  { value: HORIZON_THRESHOLDS_DEG.apparentSunrise, key: 'olympiad.threshold.apparent' },
  { value: HORIZON_THRESHOLDS_DEG.civilTwilight, key: 'olympiad.threshold.civil' },
  { value: HORIZON_THRESHOLDS_DEG.nauticalTwilight, key: 'olympiad.threshold.nautical' },
  { value: HORIZON_THRESHOLDS_DEG.astronomicalTwilight, key: 'olympiad.threshold.astronomical' },
];

export function FormulaInspector() {
  const { t, language } = useI18n();
  const fa = language === 'fa';
  const precision = useLabStore((s) => s.coordinatePrecision);
  const frames = useObserverStore((s) => s.frames);
  const bodies = useObserverStore((s) => s.bodies);
  const site = useObserverStore((s) => s.site);
  const utcMs = useObserverStore((s) => s.utcMs);
  const origin = useEphemerisStore((s) => s.origin);
  const latLocked = useLearningStore((s) => isFieldLocked(s, 'observer.latDeg'));

  const showPzxTriangle = useOlympiadOverlayStore((s) => s.showPzxTriangle);
  const pzxTarget = useOlympiadOverlayStore((s) => s.pzxTarget);
  const hovered = useOlympiadOverlayStore((s) => s.highlightedElement);
  const pinned = useOlympiadOverlayStore((s) => s.pinnedElement);
  const highlighted = hovered ?? pinned;
  const showTripleSunPaths = useOlympiadOverlayStore((s) => s.showTripleSunPaths);
  const showTwilightCircles = useOlympiadOverlayStore((s) => s.showTwilightCircles);
  const showSphericalArea = useOlympiadOverlayStore((s) => s.showSphericalArea);
  const showRateVectors = useOlympiadOverlayStore((s) => s.showRateVectors);
  const showAlmucantar = useOlympiadOverlayStore((s) => s.showAlmucantar);
  const almucantarAltDeg = useOlympiadOverlayStore((s) => s.almucantarAltDeg);
  const showPrecessionCone = useOlympiadOverlayStore((s) => s.showPrecessionCone);
  const precessionEpochYear = useOlympiadOverlayStore((s) => s.precessionEpochYear);
  const showGreatCirclePath = useOlympiadOverlayStore((s) => s.showGreatCirclePath);
  const gcFrom = useOlympiadOverlayStore((s) => s.gcFrom);
  const gcTo = useOlympiadOverlayStore((s) => s.gcTo);
  const evaluation = useConstructionStore((s) => s.evaluation);
  const history = useConstructionStore((s) => s.history);
  const transient = useConstructionStore((s) => s.transient);
  const thresholdDeg = useOlympiadOverlayStore((s) => s.thresholdDeg);
  const store = useOlympiadOverlayStore;

  const model = useMemo(() => {
    const eqjToEqd = eqjToEqdMatrix(utcMs);
    const bodyEqj = bodies[pzxTarget][origin].direction;
    return buildPzxTriangleModel(frames, eqjToEqd, bodyEqj, site.latitudeDeg, site.heightM, thresholdDeg);
  }, [frames, bodies, pzxTarget, origin, site.latitudeDeg, site.heightM, utcMs, thresholdDeg]);

  const activeTriArea = useMemo(() => {
    const construction = currentConstruction({ history, transient });
    const tri = Object.values(construction.objects).find((obj) => obj.kind === 'triangle');
    if (tri) {
      const ev = evaluation[tri.id];
      if (ev && ev.status === 'ok' && ev.kind === 'triangle') {
        return { excessRad: ev.triangle.solidAngle, areaSr: ev.triangle.solidAngle, isOctantFallback: false };
      }
    }
    return { excessRad: Math.PI / 2, areaSr: Math.PI / 2, isOctantFallback: true };
  }, [history, transient, evaluation]);

  const rateInfo = useMemo(
    () => (model.azimuthDeg === undefined ? null : horizontalRates({ phiDeg: model.phiDeg, hDeg: model.altitudeDeg, azDeg: model.azimuthDeg })),
    [model.phiDeg, model.altitudeDeg, model.azimuthDeg],
  );
  const almucantarInfo = useMemo(
    () => almucantarCrossings({ phiDeg: model.phiDeg, deltaDeg: model.decDeg, altDeg: almucantarAltDeg }),
    [model.phiDeg, model.decDeg, almucantarAltDeg],
  );
  const precessionInfo = useMemo(() => precessedNorthPoleEqj(precessionEpochYear), [precessionEpochYear]);
  const gcInfo = useMemo(() => computeGreatCirclePath(gcFrom, gcTo), [gcFrom, gcTo]);

  const fmt = (value: number | null | undefined, digits = 2): string =>
    value === null || value === undefined || !Number.isFinite(value)
      ? t('olympiad.undefined')
      : formatCoordinate(value, precision, digits);

  const bindHighlight = (element: PzxElement) => ({
    onPointerEnter: () => store.getState().setHighlightedElement(element),
    onPointerLeave: () => {
      if (store.getState().highlightedElement === element) store.getState().setHighlightedElement(null);
    },
    onFocus: () => store.getState().setHighlightedElement(element),
    onBlur: () => {
      if (store.getState().highlightedElement === element) store.getState().setHighlightedElement(null);
    },
    onClick: () => store.getState().togglePinnedElement(element),
  });

  const rowClass = (element: PzxElement) => `formula-row${highlighted === element ? ' is-highlighted' : ''}`;

  const rad = Math.PI / 180;
  const sinH = Math.sin(model.altitudeDeg * rad);
  const cosPhiTanDec = Math.cos(model.phiDeg * rad) * Math.tan(model.decDeg * rad);
  const sinAzCosH = model.azimuthDeg === undefined ? null : Math.sin(model.azimuthDeg * rad) * Math.cos(model.altitudeDeg * rad);

  return (
    <details className="inspector-group formula-inspector" data-testid="formula-inspector">
      <summary><span className="summary-with-icon"><PzxTriangleIcon size={15} /><span>{t('olympiad.title')}</span></span></summary>
      <div className="formula-inspector__toggles">
        <label className="check-row">
          <input
            type="checkbox"
            data-testid="toggle-pzx"
            checked={showPzxTriangle}
            onChange={(e) => store.getState().setShowPzxTriangle(e.target.checked)}
          />
          <span>{t('olympiad.pzxToggle')}</span>
        </label>
        <div className="field-inline">
          <span>{t('olympiad.pzxTarget')}</span>
          <SegmentedControl
            testId="pzx-target"
            value={pzxTarget}
            ariaLabel={t('olympiad.pzxTarget')}
            options={[
              { value: 'sun', label: t('body.sun') },
              { value: 'moon', label: t('body.moon') },
            ]}
            onChange={(val) => store.getState().setPzxTarget(val as 'sun' | 'moon')}
          />
        </div>
        <label className="check-row">
          <input
            type="checkbox"
            data-testid="toggle-triple-sun"
            checked={showTripleSunPaths}
            onChange={(e) => store.getState().setShowTripleSunPaths(e.target.checked)}
          />
          <span>{t('olympiad.tripleSun')}</span>
        </label>
        {showTripleSunPaths && (
          <p className="note formula-legend" dir="ltr">
            <span className="formula-swatch formula-swatch--june" /> {t('olympiad.juneSolstice')} ·{' '}
            <span className="formula-swatch formula-swatch--eq" /> {t('olympiad.equinoxPath')} ·{' '}
            <span className="formula-swatch formula-swatch--dec" /> {t('olympiad.decSolstice')}
          </p>
        )}
        <label className="check-row">
          <input
            type="checkbox"
            data-testid="toggle-twilight-circles"
            checked={showTwilightCircles}
            onChange={(e) => store.getState().setShowTwilightCircles(e.target.checked)}
          />
          <span>{t('olympiad.twilightCircles')}</span>
        </label>
        <div className="field-inline">
          <span>{t('olympiad.threshold')}</span>
          <SelectField
            testId="olympiad-threshold"
            value={String(thresholdDeg)}
            ariaLabel={t('olympiad.threshold')}
            options={THRESHOLDS.map((item) => ({ value: String(item.value), label: t(item.key) }))}
            onChange={(val) => store.getState().setThresholdDeg(Number(val))}
          />
        </div>
      </div>

      <p className="note">{t('olympiad.hoverHint')}</p>
      {highlighted && (
        <button
          type="button"
          className="button button--small"
          data-testid="formula-clear-highlight"
          onClick={() => store.getState().clearHighlight()}
        >
          {t('olympiad.clearHighlight')}
        </button>
      )}

      <div className="formula-list">
        <button type="button" className={rowClass('zx')} data-testid="formula-cosine" {...bindHighlight('zx')}>
          <span className="formula-row__label">{t('olympiad.cosineRule')}</span>
          <code className="formula-row__eq" dir="ltr">sin h = sin φ·sin δ + cos φ·cos δ·cos H</code>
          <span className="formula-row__val num" dir="ltr">
            {latLocked ? t('olympiadLab.lockedMask') : `sin(${fmt(model.altitudeDeg)}°) = ${fmt(sinH, 4)} · φ=${fmt(model.phiDeg)}°, δ=${fmt(model.decDeg)}°, H=${fmt(model.hourAngleDeg)}°`}
          </span>
        </button>

        <button type="button" className={rowClass('A')} data-testid="formula-sine" {...bindHighlight('A')}>
          <span className="formula-row__label">{t('olympiad.sineRule')}</span>
          <code className="formula-row__eq" dir="ltr">sin A·cos h = −sin H·cos δ</code>
          <span className="formula-row__val num" dir="ltr">
            A={model.azimuthDeg === undefined ? '—' : `${fmt(model.azimuthDeg)}°`}, sin A·cos h={sinAzCosH === null ? '—' : fmt(sinAzCosH, 4)}
          </span>
        </button>

        <button type="button" className={rowClass('pz')} data-testid="formula-four-parts" {...bindHighlight('pz')}>
          <span className="formula-row__label">{t('olympiad.fourParts')}</span>
          <code className="formula-row__eq" dir="ltr">cos φ·tan δ = sin φ·cos H − sin H·cot A</code>
          <span className="formula-row__val num" dir="ltr">
            {latLocked ? t('olympiadLab.lockedMask') : `PZ=${fmt(90 - model.phiDeg)}°, LHS=${Number.isFinite(cosPhiTanDec) ? fmt(cosPhiTanDec, 4) : '∞'}`}
          </span>
        </button>

        <button type="button" className={rowClass('H')} data-testid="formula-diurnal" {...bindHighlight('H')}>
          <span className="formula-row__label">{t('olympiad.diurnalArc')}</span>
          <code className="formula-row__eq" dir="ltr">cos H₀ = (sin h₀ − sin φ·sin δ)/(cos φ·cos δ)</code>
          <span className="formula-row__val num" dir="ltr">
            {latLocked ? t('olympiadLab.lockedMask') : `${t(`olympiad.regime.${model.diurnal.regime}` as MessageKey)} · H₀=${fmt(model.diurnal.h0Deg)}° · ${fmt(model.diurnal.durationHours)} h`}
          </span>
        </button>

        <button type="button" className={rowClass('px')} data-testid="formula-rise-az" {...bindHighlight('px')}>
          <span className="formula-row__label">{t('olympiad.riseSetAz')}</span>
          <code className="formula-row__eq" dir="ltr">cos A₀ = (sin δ − sin φ·sin h₀)/(cos φ·cos h₀)</code>
          <span className="formula-row__val num" dir="ltr">
            {latLocked ? t('olympiadLab.lockedMask') : `A_r=${model.diurnal.riseAzimuthDeg === null ? '—' : `${fmt(model.diurnal.riseAzimuthDeg)}°`} · A_s=${model.diurnal.setAzimuthDeg === null ? '—' : `${fmt(model.diurnal.setAzimuthDeg)}°`}`}
          </span>
        </button>

        <button type="button" className={rowClass('q')} data-testid="formula-parallactic" {...bindHighlight('q')}>
          <span className="formula-row__label">{t('olympiad.parallactic')}</span>
          <code className="formula-row__eq" dir="ltr">tan q = (sin H·cos φ)/(sin φ·cos δ − cos φ·sin δ·cos H)</code>
          <span className="formula-row__val num" dir="ltr">
            {latLocked ? t('olympiadLab.lockedMask') : `q=${model.parallacticDeg === null ? t('olympiad.undefined') : `${fmt(model.parallacticDeg)}°`}`}
          </span>
        </button>

        <div className="formula-row formula-row--static" data-testid="formula-culminations">
          <span className="formula-row__label">{t('olympiad.culminations')}</span>
          <span className="formula-row__val num" dir="ltr">
            {latLocked ? t('olympiadLab.lockedMask') : `h_up=${fmt(model.diurnal.hUpperDeg)}° · h_lo=${fmt(model.diurnal.hLowerDeg)}° · ${t(`olympiad.side.${model.diurnal.meridianSide}` as MessageKey)}`}
          </span>
        </div>

        <div className="formula-row formula-row--static" data-testid="formula-dip">
          <span className="formula-row__label">{t('olympiad.horizonDip')}</span>
          <code className="formula-row__eq" dir="ltr">θ_dip = acos(R_E/(R_E + h))</code>
          <span className="formula-row__val num" dir="ltr">
            h={fmt(Math.max(0, site.heightM), 0)} m · {fmt(model.dip.geometricArcmin, 2)}′ (≈{fmt(model.dip.refractedArcmin, 2)}′ refr.)
          </span>
        </div>
      </div>

      <div className="formula-inspector__course" data-testid="course-overlays-section">
        <label className="check-row">
          <input
            type="checkbox"
            checked={store((s) => s.showPolarTriangle)}
            data-testid="toggle-polar-triangle"
            onChange={(e) => store.getState().setShowPolarTriangle(e.target.checked)}
          />
          <span>{language === 'fa' ? 'مثلث قطبی (اسمارت بخش ۱۱)' : 'Polar triangle (Smart §11)'}</span>
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            data-testid="toggle-spherical-area"
            checked={showSphericalArea}
            onChange={(e) => store.getState().setShowSphericalArea(e.target.checked)}
          />
          <span>{fa ? 'مساحت کروی و اضافه کروی' : 'Spherical area & excess'}</span>
        </label>
        {showSphericalArea && (
          <p className="formula-row__val num" dir="ltr" data-testid="spherical-area-readout">
            {`E=${fmt((activeTriArea.excessRad * 180) / Math.PI, 2)}° (${fmt(activeTriArea.excessRad, 4)} rad) · Ω=${fmt(activeTriArea.areaSr, 4)} sr (${fmt(steradiansToSqDeg(activeTriArea.areaSr), 1)} deg²)`}
            {activeTriArea.isOctantFallback ? ' · Octant' : ''}
          </p>
        )}

        <label className="check-row">
          <input
            type="checkbox"
            data-testid="toggle-rate-vectors"
            checked={showRateVectors}
            onChange={(e) => store.getState().setShowRateVectors(e.target.checked)}
          />
          <span>{fa ? 'بردار آهنگ تغییرات (dh/dt, dA/dt)' : 'Rate vectors (dh/dt, dA/dt)'}</span>
        </label>
        {showRateVectors && rateInfo && (
          <p className="formula-row__val num" dir="ltr" data-testid="rate-vectors-readout">
            {`dh/dt=${fmt(rateInfo.dhDtArcsecPerSec, 2)}″/s (${fmt(rateInfo.dhDtDegPerMin, 3)}°/min) · dA/dt=${rateInfo.dAzDtArcsecPerSec === null ? '—' : `${fmt(rateInfo.dAzDtArcsecPerSec, 2)}″/s`}`}
          </p>
        )}

        <label className="check-row">
          <input
            type="checkbox"
            data-testid="toggle-almucantar"
            checked={showAlmucantar}
            onChange={(e) => store.getState().setShowAlmucantar(e.target.checked)}
          />
          <span>{fa ? 'دایره هم‌ارتفاع (Almucantar)' : 'Almucantar circle'}</span>
        </label>
        {showAlmucantar && (
          <div className="formula-slider-block">
            <label className="field-inline">
              <span className="num" dir="ltr">{`h = ${almucantarAltDeg.toFixed(0)}°`}</span>
              <input
                type="range"
                min={5}
                max={85}
                step={1}
                data-testid="almucantar-slider"
                value={almucantarAltDeg}
                onChange={(e) => store.getState().setAlmucantarAltDeg(Number(e.target.value))}
              />
            </label>
            <p className="formula-row__val num" dir="ltr" data-testid="almucantar-readout">
              {almucantarInfo.regime === 'normal'
                ? `H=±${fmt(almucantarInfo.hourAngleDeg, 1)}° · A_E=${fmt(almucantarInfo.eastAzimuthDeg, 1)}° · A_W=${fmt(almucantarInfo.westAzimuthDeg, 1)}°`
                : t(`olympiad.regime.${almucantarInfo.regime}` as MessageKey)}
            </p>
          </div>
        )}

        <label className="check-row">
          <input
            type="checkbox"
            data-testid="toggle-precession-cone"
            checked={showPrecessionCone}
            onChange={(e) => store.getState().setShowPrecessionCone(e.target.checked)}
          />
          <span>{fa ? 'مخروط حرکت تقدیمی (۲۵٬۷۷۲ سال)' : 'Precession cone (25,772 yr)'}</span>
        </label>
        {showPrecessionCone && (
          <div className="formula-slider-block">
            <label className="field-inline">
              <span className="num" dir="ltr">{`${precessionEpochYear} CE`}</span>
              <input
                type="range"
                min={-13000}
                max={15000}
                step={100}
                data-testid="precession-epoch-slider"
                value={Math.max(-13000, Math.min(15000, precessionEpochYear))}
                onChange={(e) => store.getState().setPrecessionEpochYear(Number(e.target.value))}
              />
            </label>
            <label className="field-inline">
              <span className="num" dir="ltr">{`Δλ = ${precessionAngleDegFromEpoch(precessionEpochYear).toFixed(1)}°`}</span>
              <input
                type="range"
                min={-210}
                max={182}
                step={1}
                data-testid="precession-angle-slider"
                value={Math.round(precessionAngleDegFromEpoch(precessionEpochYear))}
                onChange={(e) => store.getState().setPrecessionEpochYear(epochFromPrecessionAngleDeg(Number(e.target.value)))}
              />
            </label>
            <p className="formula-row__val num" dir="ltr" data-testid="precession-readout">
              {`P: RA ${fmt(precessionInfo.raDeg, 1)}° · Dec ${fmt(precessionInfo.decDeg, 1)}° · ${precessionInfo.nearestPoleStar}`}
            </p>
          </div>
        )}

        <label className="check-row">
          <input
            type="checkbox"
            data-testid="toggle-great-circle"
            checked={showGreatCirclePath}
            onChange={(e) => store.getState().setShowGreatCirclePath(e.target.checked)}
          />
          <span>{fa ? 'کوتاه‌ترین مسیر (تهران ↔ توکیو)' : 'Shortest path (Tehran ↔ Tokyo)'}</span>
        </label>
        {showGreatCirclePath && (
          <p className="formula-row__val num" dir="ltr" data-testid="gc-inspector-readout">
            {`GC ${gcInfo.greatCircleKm.toFixed(0)} km`}
            {gcInfo.parallelKm !== null ? ` · Par ${gcInfo.parallelKm.toFixed(0)} km · −${(gcInfo.savedKm ?? 0).toFixed(0)} km` : ''}
            {` · V ${Math.abs(gcInfo.vertexLatDeg).toFixed(1)}°${gcInfo.vertexLatDeg >= 0 ? 'N' : 'S'}`}
          </p>
        )}
        <div className="under-construction-card" data-testid="under-construction-placeholder" role="note">
          <span>{fa ? 'تسطیح هندسی' : 'Geometric Leveling'}</span>
          <span className="under-construction-card__badge">{fa ? 'در حال ساخت' : 'Under Construction'}</span>
        </div>
      </div>
    </details>
  );
}
