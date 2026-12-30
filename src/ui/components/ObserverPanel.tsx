import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { parseUserNumber } from '../../core/coordinates/eqjInput';
import { WORLD_CAPITALS } from '../../core/data/worldCapitals';
import { applyMatrix, transpose } from '../../core/coordinates/frames';
import { displayName } from '../../core/construction';
import type { Vec3 } from '../../core/geometry/vector';
import { classifyDirection, CONE_LIMITS_DEG, FOV_LIMITS_DEG, pointingToEnu, type Cardinal, type DirectionClassification, type FovAxis } from '../../core/view/skyCamera';
import { summarizeBody } from '../../state/bodySummary';
import { currentConstruction, useConstructionStore } from '../../state/constructionStore';
import { useEphemerisStore } from '../../state/ephemerisStore';
import { useLabStore } from '../../state/labStore';
import { useObserverStore } from '../../state/observerStore';
import { currentSkyCamera, useSkyViewStore } from '../../state/skyViewStore';
import type { MessageKey } from '../i18n/messages';
import { useI18n } from '../i18n/useI18n';
import { InlineEditableNumber } from './InlineEditableNumber';
import { Num } from './StatusBadge';
import { SegmentedControl } from './SegmentedControl';
import { SelectField } from './SelectField';

const fix = (value: number, digits: number): string => (Object.is(value, -0) ? 0 : value).toFixed(digits);

const CARDINALS: readonly { id: Cardinal; label: MessageKey }[] = [
  { id: 'north', label: 'ref.north' },
  { id: 'east', label: 'ref.east' },
  { id: 'south', label: 'ref.south' },
  { id: 'west', label: 'ref.west' },
];

/** Maximum construction points listed in the inclusion table (the rest are summarized). */
const MAX_ROWS = 12;

interface InclusionRow {
  readonly id: string;
  readonly name: string;
  readonly result: DirectionClassification;
  readonly above: boolean;
}

/**
 * Controls of the first-person camera (P07): pointing by azimuth/altitude, cardinal resets, zenith, look-at-body,
 * bounded FOV with an explicit governing axis, the optional circular cone, and a live table of which objects are inside
 * the rectangle / cone and above the horizon — two separate questions. Writes only to the sky-view store (and the
 * external sphere's display camera for "centre sphere on view").
 */
export function ObserverPanel() {
  const { t, language } = useI18n();
  const fa = language === 'fa';
  const visible = useLabStore((s) => s.observerInfoVisible);
  const isFocus = useLabStore((s) => s.workspaceLayout === 'focus');
  const observerGlobeVisible = useLabStore((s) => s.observerGlobeVisible);
  const showCapitals = useLabStore((s) => s.showCapitals);
  const lookDetailsVisible = useLabStore((s) => s.lookDetailsVisible);
  const labActions = useLabStore.getState;
  const sky = useSkyViewStore();
  const site = useObserverStore((s) => s.site);
  const setSite = useObserverStore((s) => s.setSite);
  const frames = useObserverStore((s) => s.frames);
  const bodies = useObserverStore((s) => s.bodies);
  const origin = useEphemerisStore((s) => s.origin);
  const refraction = useEphemerisStore((s) => s.refraction);
  const evaluation = useConstructionStore((s) => s.evaluation);
  const construction = useConstructionStore(currentConstruction);
  const camera = currentSkyCamera(sky);
  const [azText, setAzText] = useState(fix(sky.pointing.azimuthDeg, 2));
  const [altText, setAltText] = useState(fix(sky.pointing.altitudeDeg, 2));
  const [error, setError] = useState(false);

  const matchedCapital = WORLD_CAPITALS.find(
    (c) => Math.abs(c.latDeg - site.latitudeDeg) < 0.05 && Math.abs(c.lonDeg - site.longitudeDeg) < 0.05,
  );

  useEffect(() => {
    setAzText(fix(sky.pointing.azimuthDeg, 2));
    setAltText(fix(sky.pointing.altitudeDeg, 2));
  }, [sky.pointing]);

  const applyPointing = (): void => {
    const az = parseUserNumber(azText);
    const alt = parseUserNumber(altText);
    if (az === null || alt === null || alt < -90 || alt > 90) {
      setError(true);
      return;
    }
    setError(false);
    sky.setPointing({ azimuthDeg: az, altitudeDeg: alt });
  };

  const toEnu = (eqj: Vec3): Vec3 => applyMatrix(frames.eqjToHorizontal, eqj);
  const coneDeg = sky.coneEnabled ? sky.coneDeg : null;
  const rows: InclusionRow[] = [];
  for (const body of ['sun', 'moon'] as const) {
    const enu = toEnu(bodies[body][origin].direction);
    rows.push({
      id: body,
      name: t(body === 'sun' ? 'body.sun' : 'body.moon'),
      result: classifyDirection(camera, enu, coneDeg),
      above: summarizeBody(body, bodies, frames, refraction).aboveHorizon,
    });
  }
  const pointRows: InclusionRow[] = [];
  for (const id of construction.order) {
    const object = construction.objects[id];
    const evaluated = evaluation[id];
    if (!object || object.kind !== 'point' || evaluated?.status !== 'ok' || evaluated.kind !== 'point') continue;
    const enu = toEnu(evaluated.direction);
    pointRows.push({
      id,
      name: displayName(construction, object),
      result: classifyDirection(camera, enu, coneDeg),
      above: enu[2] >= 0,
    });
  }

  const lookAtBody = (body: 'sun' | 'moon'): void => sky.lookAtEnu(toEnu(bodies[body][origin].direction));
  const centreSphere = (): void => {
    const eqj = applyMatrix(transpose(frames.eqjToHorizontal), pointingToEnu(camera.pointing));
    useLabStore.getState().issueViewCommand('lookAt', eqj);
  };
  const yesNo = (value: boolean | undefined): string => (value === undefined ? '—' : t(value ? 'observer.yes' : 'observer.no'));

  const renderRow = (row: InclusionRow) => (
    <tr key={row.id} data-inclusion={row.id} data-in-view={row.result.inView} data-in-cone={row.result.inCone === undefined ? 'off' : String(row.result.inCone)} data-above={row.above}>
      <th scope="row">
        <bdi>{row.name}</bdi>
      </th>
      <td className={row.result.inView ? 'is-in' : 'is-out'}>{yesNo(row.result.inView)}</td>
      <td className={row.result.inCone ? 'is-in' : 'is-out'}>{yesNo(row.result.inCone)}</td>
      <td className={row.above ? 'is-in' : 'is-out'}>{t(row.above ? 'observer.above' : 'observer.below')}</td>
      <td>
        <Num>{fix(row.result.offAxisDeg, 1)}°</Num>
      </td>
    </tr>
  );

  return (
    <aside id="observer-information" className={`observer-panel${isFocus ? ' is-floating' : ''}`} hidden={!visible} aria-labelledby="observer-title" data-testid="sky-panel">
      <div className="observer-panel__head">
        <h3 id="observer-title">{t('observer.title')}</h3>
        <div className="observer-panel__head-actions">
          <button type="button" className="button button--small" onClick={() => sky.setPrimary(sky.primary === 'observer' ? 'sphere' : 'observer')} data-testid="sky-swap">
            {t('observer.swap')}
          </button>
          {isFocus && (
            <button
              type="button"
              className="icon-button"
              aria-label={fa ? 'بستن پنل رصدگر' : 'Close observer panel'}
              data-testid="obs-panel-close"
              onClick={() => labActions().toggleObserverInfo()}
            >
              <X size={13} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Dedicated Observer View Display & Location Controls */}
      <div className="observer-panel__controls" data-testid="obs-dedicated-controls">
        <div className="observer-panel__toggles">
          <label className="check">
            <input
              type="checkbox"
              checked={observerGlobeVisible}
              data-testid="obs-toggle-globe"
              onChange={(e) => labActions().setObserverGlobeVisible(e.target.checked)}
            />
            <span>{fa ? 'نمایش کرهٔ ناظر' : 'Show mini-globe'}</span>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={showCapitals}
              data-testid="obs-toggle-capitals"
              onChange={(e) => labActions().setShowCapitals(e.target.checked)}
            />
            <span>{fa ? 'پایتخت‌های جهان' : 'World capitals'}</span>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={lookDetailsVisible}
              data-testid="obs-toggle-look-details"
              onChange={() => labActions().toggleLookDetails()}
            />
            <span>{fa ? 'نمایش جهت دید' : 'View-direction readout'}</span>
          </label>
        </div>

        <div className="observer-panel__city">
          <span>{fa ? 'انتخاب سریع پایتخت' : 'Quick capital picker'}</span>
          <SelectField
            testId="obs-capital-picker"
            value={matchedCapital?.id ?? ''}
            placeholder={fa ? 'انتخاب پایتخت...' : 'Choose capital…'}
            ariaLabel={fa ? 'انتخاب پایتخت جهان' : 'Choose world capital'}
            options={WORLD_CAPITALS.map((c) => ({
              value: c.id,
              label: fa ? `${c.nameFa} (${c.nameEn})` : `${c.nameEn} · ${c.countryEn}`,
            }))}
            onChange={(id) => {
              const cap = WORLD_CAPITALS.find((c) => c.id === id);
              if (cap) {
                setSite({ latitudeDeg: cap.latDeg, longitudeDeg: cap.lonDeg, heightM: cap.elevationM });
              }
            }}
          />
        </div>

        <div className="observer-panel__coords num" dir="ltr" data-testid="obs-coords-readout">
          <span>
            φ{' '}
            <InlineEditableNumber
              value={site.latitudeDeg}
              display={`${fix(site.latitudeDeg, 3)}°`}
              min={-90}
              max={90}
              suffix="°"
              ariaLabel={fa ? 'عرض جغرافیایی' : 'Latitude (°)'}
              testId="obs-site-lat"
              onCommit={(lat) => setSite({ latitudeDeg: lat, longitudeDeg: site.longitudeDeg, heightM: site.heightM })}
            />
          </span>
          <span>
            λ{' '}
            <InlineEditableNumber
              value={site.longitudeDeg}
              display={`${fix(site.longitudeDeg, 3)}°`}
              min={-180}
              max={180}
              suffix="°"
              ariaLabel={fa ? 'طول جغرافیایی' : 'Longitude (°)'}
              testId="obs-site-lon"
              onCommit={(lon) => setSite({ latitudeDeg: site.latitudeDeg, longitudeDeg: lon, heightM: site.heightM })}
            />
          </span>
          <span>
            h{' '}
            <InlineEditableNumber
              value={site.heightM}
              display={`${fix(site.heightM, 0)}m`}
              min={-500}
              max={9000}
              suffix="m"
              ariaLabel={fa ? 'ارتفاع از سطح دریا (متر)' : 'Elevation (m)'}
              testId="obs-site-elev"
              onCommit={(elev) => setSite({ latitudeDeg: site.latitudeDeg, longitudeDeg: site.longitudeDeg, heightM: elev })}
            />
          </span>
        </div>
      </div>

      <h4>{t('observer.pointing')}</h4>
      <div className="numeric__row">
        <label className="field-inline">
          <span>{t('observer.azimuth')}</span>
          <input
            className="num"
            dir="ltr"
            inputMode="decimal"
            value={azText}
            onChange={(e) => setAzText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && applyPointing()}
            data-testid="sky-az"
          />
        </label>
        <label className="field-inline">
          <span>{t('observer.altitude')}</span>
          <input
            className="num"
            dir="ltr"
            inputMode="decimal"
            value={altText}
            onChange={(e) => setAltText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && applyPointing()}
            data-testid="sky-alt"
          />
        </label>
        <button type="button" className="button button--small" onClick={applyPointing} data-testid="sky-apply">
          {t('timebar.apply')}
        </button>
      </div>
      {error && (
        <p className="tool-message tool-message--error" role="alert">
          {t('observer.invalid')}
        </p>
      )}
      <div className="observer-panel__buttons" role="group" aria-label={t('observer.pointing')}>
        {CARDINALS.map(({ id, label }) => (
          <button key={id} type="button" className="button button--small" onClick={() => sky.lookCardinal(id)} data-cardinal={id}>
            {t(label)}
          </button>
        ))}
        <button type="button" className="button button--small" onClick={() => sky.lookZenith()} data-cardinal="zenith">
          {t('ref.zenith')}
        </button>
      </div>
      <div className="observer-panel__buttons">
        <button type="button" className="button button--small" onClick={() => lookAtBody('sun')} data-testid="sky-look-sun">
          {t('observer.lookSun')}
        </button>
        <button type="button" className="button button--small" onClick={() => lookAtBody('moon')} data-testid="sky-look-moon">
          {t('observer.lookMoon')}
        </button>
        <button type="button" className="button button--small" onClick={centreSphere} data-testid="sky-centre-sphere">
          {t('observer.centreSphere')}
        </button>
        <button type="button" className="button button--small" onClick={() => sky.reset()} data-testid="sky-reset">
          {t('observer.reset')}
        </button>
      </div>
      {Math.abs(camera.pointing.altitudeDeg) === 90 && <p className="note">{t('observer.headingNote')}</p>}

      <h4>{t('observer.fov')}</h4>
      <div className="numeric__row">
        <div className="field-inline">
          <span>{t('observer.fovAxis')}</span>
          <SegmentedControl
            testId="sky-fov-axis"
            value={sky.fovAxis}
            ariaLabel={t('observer.fovAxis')}
            options={[
              { value: 'horizontal', label: t('observer.fovHorizontal') },
              { value: 'vertical', label: t('observer.fovVertical') },
            ]}
            onChange={(val) => sky.setFovAxis(val as FovAxis)}
          />
        </div>
      </div>
      <label className="field-inline observer-panel__range">
        <span>{t('observer.fovValue')}</span>
        <input type="range" min={FOV_LIMITS_DEG.min} max={FOV_LIMITS_DEG.max} step={0.5} value={sky.fovDeg} onChange={(e) => sky.setFov(Number(e.target.value))} data-testid="sky-fov" />
        <Num>{fix(sky.fovDeg, 1)}°</Num>
      </label>
      <p className="readout-line" data-testid="sky-fov-readout">
        <Num>
          {t('observer.fovReadout', {
            h: fix(camera.fov.horizontalDeg, 2),
            v: fix(camera.fov.verticalDeg, 2),
            d: fix(camera.fov.diagonalDeg, 2),
            a: fix(camera.fov.aspect, 3),
          })}
        </Num>
      </p>
      <p className="note">{t('observer.projectionNote')}</p>
      <label className="check">
        <input type="checkbox" checked={sky.showFrustumOnSphere} onChange={(e) => sky.setShowFrustumOnSphere(e.target.checked)} data-testid="sky-frustum-on-sphere" />
        <span>{t('observer.frustumOnSphere')}</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={sky.coneEnabled} onChange={(e) => sky.setConeEnabled(e.target.checked)} data-testid="sky-cone" />
        <span>{t('observer.cone')}</span>
      </label>
      {sky.coneEnabled && (
        <label className="field-inline observer-panel__range">
          <span>{t('observer.coneAngle')}</span>
          <input
            type="range"
            min={CONE_LIMITS_DEG.min}
            max={CONE_LIMITS_DEG.max}
            step={0.5}
            value={sky.coneDeg}
            onChange={(e) => sky.setConeDeg(Number(e.target.value))}
            data-testid="sky-cone-angle"
          />
          <Num>{fix(sky.coneDeg, 1)}°</Num>
        </label>
      )}
      <p className="note">{t('observer.coneNote')}</p>

      <h4>{t('observer.inclusion')}</h4>
      <div className="inclusion-wrap">
        <table className="inclusion-table" data-testid="inclusion-table">
          <thead>
            <tr>
              <th scope="col">{t('observer.colObject')}</th>
              <th scope="col">{t('observer.colRect')}</th>
              <th scope="col">{t('observer.colCone')}</th>
              <th scope="col">{t('observer.colHorizon')}</th>
              <th scope="col">{t('observer.colOffAxis')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(renderRow)}
            {pointRows.slice(0, MAX_ROWS).map(renderRow)}
          </tbody>
        </table>
      </div>
      {pointRows.length === 0 && <p className="note">{t('observer.noPoints')}</p>}
      {pointRows.length > MAX_ROWS && <p className="note">+{pointRows.length - MAX_ROWS}</p>}
      <p className="note">{t('observer.inclusionNote')}</p>
      <p className="note">
        {t('observer.originNote', {
          origin: t(origin === 'topocentric' ? 'body.originTopoShort' : 'body.originGeoShort'),
        })}
      </p>
      <p className="note">{t('observer.cameraOnly')}</p>
    </aside>
  );
}
