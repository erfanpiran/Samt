import { useEffect, useState } from 'react';
import { parseUserNumber } from '../../core/coordinates/eqjInput';
import { PROVIDER_ELLIPSOID, geocentricLatitudeDeg, geocentricRadiusM } from '../../core/geodesy/ellipsoid';
import { formatDms } from '../../core/geodesy/geoInput';
import { ellipsoidalHeightM, type HeightDatum } from '../../core/geodesy/location';
import { useObserverStore } from '../../state/observerStore';
import { useLabStore } from '../../state/labStore';
import { isFieldLocked, useLearningStore } from '../../state/learningStore';
import { formatCoordinate } from '../format';
import type { MessageKey } from '../i18n/messages';
import { useI18n } from '../i18n/useI18n';
import { Num } from './StatusBadge';
import { locationChoiceId } from './TimeObserverBar';
import { InfoPopover } from './InfoPopover';
import { SegmentedControl } from './SegmentedControl';

const fix = (value: number, digits: number): string => (Object.is(value, -0) ? 0 : value).toFixed(digits);

/**
 * Location details next to the world map (P06): geodetic vs geocentric latitude on the provider's ellipsoid, the
 * height datum (mean sea level + geoid undulation, or ellipsoidal) and the height actually given to the provider, and
 * user-named locations. Writes only to the shared observer store.
 */
export function LocationCard() {
  const { t } = useI18n();
  const precision = useLabStore((s) => s.coordinatePrecision);
  const location = useObserverStore((s) => s.location);
  const named = useObserverStore((s) => s.namedLocations);
  const latLocked = useLearningStore((s) => isFieldLocked(s, 'observer.latDeg'));
  const lonLocked = useLearningStore((s) => isFieldLocked(s, 'observer.lonDeg'));
  const heightLocked = useLearningStore((s) => isFieldLocked(s, 'observer.heightM'));
  const store = useObserverStore.getState;
  const [datum, setDatum] = useState<HeightDatum>(location.heightDatum);
  const [undulation, setUndulation] = useState(String(location.geoidUndulationM));
  const [error, setError] = useState<MessageKey | null>(null);
  const [name, setName] = useState('');
  const choice = locationChoiceId(location, named);
  const selectedNamed = choice?.startsWith('named:') ? named.find((n) => `named:${n.id}` === choice) : undefined;
  const [renameText, setRenameText] = useState('');

  useEffect(() => {
    setDatum(location.heightDatum);
    setUndulation(String(location.geoidUndulationM));
  }, [location]);
  useEffect(() => setRenameText(selectedNamed?.name ?? ''), [selectedNamed?.name]);

  const geocentric = geocentricLatitudeDeg(PROVIDER_ELLIPSOID, location.latitudeDeg, ellipsoidalHeightM(location));
  const radiusKm = geocentricRadiusM(PROVIDER_ELLIPSOID, location.latitudeDeg, ellipsoidalHeightM(location)) / 1000;

  const applyDatum = (): void => {
    const n = parseUserNumber(undulation);
    const result = store().setLocation({ ...location, heightDatum: datum, geoidUndulationM: datum === 'msl' ? (n ?? Number.NaN) : location.geoidUndulationM });
    setError(result ? `location.invalid.${result}` as MessageKey : null);
  };

  return (
    <aside className="location-card" aria-labelledby="location-title" data-testid="location-card">
      <h3 id="location-title">{t('location.title')}</h3>
      <dl className="readout readout--coords">
        <div>
          <dt>{t('location.geodetic')}</dt>
          <dd data-testid="location-geodetic">
            <Num>
              φ {latLocked ? '•••' : `${formatCoordinate(location.latitudeDeg, precision, 4)}°`} · λ {lonLocked ? '•••' : `${formatCoordinate(location.longitudeDeg, precision, 4)}° E`}
            </Num>
            <br />
            <Num>
              {latLocked ? '•••' : formatDms(location.latitudeDeg, 'latitude', precision ?? 1)} {lonLocked ? '•••' : formatDms(location.longitudeDeg, 'longitude', precision ?? 1)}
            </Num>
          </dd>
        </div>
        <div>
          <dt>{t('location.geocentric')}</dt>
          <dd data-testid="location-geocentric">
            <Num>
              φ′ {latLocked ? '•••' : `${formatCoordinate(geocentric, precision, 4)}° (φ − φ′ = ${formatCoordinate((location.latitudeDeg - geocentric) * 3600, precision, 1)}″)`}
            </Num>
            <br />
            <Num>r = {latLocked ? '•••' : `${fix(radiusKm, 3)} km`}</Num>
          </dd>
        </div>
        <div>
          <dt>{t('location.heightUsed')}</dt>
          <dd data-testid="location-height">
            <Num>h = {heightLocked ? '•••' : `${fix(ellipsoidalHeightM(location), 1)} m`}</Num> {t('location.ellipsoidName')}
          </dd>
        </div>
      </dl>

      <div className="numeric__row">
        <div className="field-inline">
          <span>{t('location.datum')}</span>
          <InfoPopover label={t('location.datum')} text={t('location.datumNote')} />
          <SegmentedControl
            testId="location-datum"
            value={datum}
            ariaLabel={t('location.datum')}
            options={[
              { value: 'msl', label: t('location.datumMsl') },
              { value: 'ellipsoid', label: t('location.datumEllipsoid') },
            ]}
            onChange={(val) => setDatum(val as HeightDatum)}
          />
        </div>
        {datum === 'msl' && (
          <label className="field-inline">
            <span>{t('location.undulation')}</span>
            <input className="num" dir="ltr" inputMode="decimal" value={undulation} onChange={(e) => setUndulation(e.target.value)} data-testid="location-undulation" />
          </label>
        )}
        <button type="button" className="button button--small" onClick={applyDatum} data-testid="location-datum-apply">
          {t('timebar.apply')}
        </button>
      </div>
      {error && (
        <p className="tool-message tool-message--error" role="alert">
          {t(error)}
        </p>
      )}

      <h4>{t('location.mine')}</h4>
      <div className="numeric__row">
        <label className="field-inline">
          <span>{t('location.newName')}</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} data-testid="location-name" />
        </label>
        <button
          type="button"
          className="button button--small"
          disabled={!name.trim()}
          onClick={() => {
            if (store().addNamedLocation(name)) setName('');
          }}
          data-testid="location-save"
        >
          {t('location.save')}
        </button>
      </div>
      {selectedNamed ? (
        <div className="numeric__row" data-testid="location-named-edit">
          <label className="field-inline">
            <span>{t('location.rename')}</span>
            <input value={renameText} maxLength={40} onChange={(e) => setRenameText(e.target.value)} data-testid="location-rename" />
          </label>
          <button type="button" className="button button--small" onClick={() => store().renameNamedLocation(selectedNamed.id, renameText)} data-testid="location-rename-apply">
            {t('location.renameApply')}
          </button>
          <button type="button" className="button button--small button--danger" onClick={() => store().deleteNamedLocation(selectedNamed.id)} data-testid="location-delete">
            {t('location.delete')}
          </button>
        </div>
      ) : (
        named.length > 0 && <p className="note">{t('location.pickToEdit')}</p>
      )}
      {named.length > 0 && (
        <ul className="object-list" data-testid="location-list">
          {named.map((n) => (
            <li key={n.id}>
              <button type="button" className="object-item" aria-pressed={choice === `named:${n.id}`} onClick={() => store().applyNamedLocation(n.id)} data-named-location={n.id}>
                <bdi className="object-name">{n.name}</bdi>{' '}
                <Num>
                  {fix(n.location.latitudeDeg, 3)}°, {fix(n.location.longitudeDeg, 3)}°
                </Num>
              </button>
              {choice !== `named:${n.id}` && (
                <button type="button" className="button button--small" onClick={() => store().updateNamedLocation(n.id)} title={t('location.updateHelp')} data-update-location={n.id}>
                  {t('location.update')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="note">{t('location.modelNote')}</p>
      <p className="note">{t('location.separateNote')}</p>
    </aside>
  );
}
