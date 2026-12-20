import { useEffect, useState } from 'react';
import { PROVIDER_NAME, PROVIDER_VERSION } from '../../adapters/astronomyEngine';
import { parseUserNumber } from '../../core/coordinates/eqjInput';
import {
  formatDateTimeFields,
  formatOffset,
  parseDateTimeText,
  utcMsToFields,
  zoneOffsetSeconds,
  zonedFields,
  zonedToUtc,
  fieldsAsUtcMs,
} from '../../core/time/zonedTime';
import { parseGeoAngle } from '../../core/geodesy/geoInput';
import type { ObserverLocation } from '../../core/geodesy/location';
import { OBSERVER_PRESETS, TIME_ZONE_CHOICES, presetLocation, useObserverStore, type NamedLocation } from '../../state/observerStore';
import { isFieldLocked, useLearningStore } from '../../state/learningStore';
import { formatHoursHms } from '../format';
import { SelectField } from './SelectField';
import type { MessageKey } from '../i18n/messages';
import { useI18n } from '../i18n/useI18n';
import { PlaybackControls } from './PlaybackControls';
import { ActiveBadge, Num } from './StatusBadge';

type Status = { kind: 'error' | 'info'; text: string } | null;

const sameLocation = (a: ObserverLocation, b: ObserverLocation): boolean =>
  a.latitudeDeg === b.latitudeDeg && a.longitudeDeg === b.longitudeDeg && a.elevationM === b.elevationM && a.heightDatum === b.heightDatum && a.geoidUndulationM === b.geoidUndulationM;

/** Which example / named location (if any) the current location is: preset id, 'named:<id>' or undefined. */
export function locationChoiceId(location: ObserverLocation, named: readonly NamedLocation[]): string | undefined {
  const preset = OBSERVER_PRESETS.find((p) => sameLocation(presetLocation(p), location));
  if (preset) return preset.id;
  const mine = named.find((n) => sameLocation(n.location, location));
  return mine ? `named:${mine.id}` : undefined;
}

const fixedSite = (value: number, digits: number): string => (Object.is(value, -0) ? 0 : value).toFixed(digits).replace(/\.?0+$/, '') || '0';

/**
 * Manual instant and observer (P04). The store keeps ONE instant in UTC; the local field is a display of it in an IANA
 * zone (Asia/Tehran by default). Local input that does not exist (clocks set forward) is rejected with a nearby valid
 * time; ambiguous local input (clocks set back) uses the earlier instant and says so.
 */
export function TimeObserverBar() {
  const { t } = useI18n();
  const utcMs = useObserverStore((s) => s.utcMs);
  const timeZone = useObserverStore((s) => s.timeZone);
  const location = useObserverStore((s) => s.location);
  const namedLocations = useObserverStore((s) => s.namedLocations);
  const sidereal = useObserverStore((s) => s.frames.sidereal);
  const latLocked = useLearningStore((s) => isFieldLocked(s, 'observer.latDeg'));
  const lonLocked = useLearningStore((s) => isFieldLocked(s, 'observer.lonDeg'));
  const heightLocked = useLearningStore((s) => isFieldLocked(s, 'observer.heightM'));
  const anySiteLocked = latLocked || lonLocked || heightLocked;
  const store = useObserverStore.getState;

  const [utcText, setUtcText] = useState('');
  const [localText, setLocalText] = useState('');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [height, setHeight] = useState('');
  const [timeStatus, setTimeStatus] = useState<Status>(null);
  const [siteStatus, setSiteStatus] = useState<Status>(null);
  const [suggestedZone, setSuggestedZone] = useState<string | null>(null);

  useEffect(() => {
    setUtcText(formatDateTimeFields(utcMsToFields(utcMs)));
    setLocalText(formatDateTimeFields(zonedFields(utcMs, timeZone)));
  }, [utcMs, timeZone]);

  useEffect(() => {
    setLat(fixedSite(location.latitudeDeg, 6));
    setLon(fixedSite(location.longitudeDeg, 6));
    setHeight(fixedSite(location.elevationM, 1));
  }, [location]);

  const presetId = locationChoiceId(location, namedLocations);

  const applyUtc = (): void => {
    const fields = parseDateTimeText(utcText);
    if (!fields || !store().setUtcMs(fieldsAsUtcMs(fields))) return setTimeStatus({ kind: 'error', text: t('timebar.invalidTime') });
    setTimeStatus(null);
  };

  const applyLocal = (): void => {
    const fields = parseDateTimeText(localText);
    if (!fields) return setTimeStatus({ kind: 'error', text: t('timebar.invalidTime') });
    const result = zonedToUtc(fields, timeZone);
    if (result.kind === 'nonexistent') {
      return setTimeStatus({ kind: 'error', text: t('timebar.nonexistent', { zone: timeZone, suggestion: formatDateTimeFields(zonedFields(result.suggestion, timeZone)) }) });
    }
    const instant = result.kind === 'ok' ? result.utcMs : result.earlier;
    if (!store().setUtcMs(instant)) return setTimeStatus({ kind: 'error', text: t('timebar.invalidTime') });
    setTimeStatus(result.kind === 'ambiguous' ? { kind: 'info', text: t('timebar.ambiguous', { zone: timeZone, utc: formatDateTimeFields(utcMsToFields(instant)) }) } : null);
  };

  // Latitude/longitude accept decimal degrees or D°M′S″ with N/S/E/W (core/geodesy/geoInput); longitude is wrapped.
  const applySite = (): void => {
    if (anySiteLocked) return;
    const next = { latitudeDeg: parseGeoAngle(lat, 'latitude') ?? Number.NaN, longitudeDeg: parseGeoAngle(lon, 'longitude') ?? Number.NaN, heightM: parseUserNumber(height) ?? Number.NaN };
    const error = store().setSite(next);
    setSuggestedZone(null);
    setSiteStatus(error ? { kind: 'error', text: t(`timebar.invalid.${error}` as MessageKey) } : { kind: 'info', text: t('timebar.applied') });
  };

  const chooseLocation = (value: string): void => {
    setSiteStatus(null);
    if (value.startsWith('named:')) {
      store().applyNamedLocation(value.slice(6));
      setSuggestedZone(null);
      return;
    }
    const preset = OBSERVER_PRESETS.find((p) => p.id === value);
    if (!preset) return;
    store().applyPreset(preset.id);
    // The civil time zone is never derived from the location: only offered, applied on an explicit click.
    setSuggestedZone(preset.timeZone && preset.timeZone !== store().timeZone ? preset.timeZone : null);
  };

  const onEnter = (action: () => void) => (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') action();
  };

  return (
    <section className="timebar" aria-label={`${t('timebar.time')} / ${t('timebar.observer')}`}>
      <div className="timebar__group">
        <div className="timebar__fields">
          <h2 className="timebar__heading">
            {t('timebar.time')} <ActiveBadge />
          </h2>
          <div className="field">
            <label htmlFor="time-utc">{t('timebar.utc')}</label>
            <div className="field__row">
              <input id="time-utc" className="num" dir="ltr" value={utcText} placeholder={t('timebar.format')} onChange={(e) => setUtcText(e.target.value)} onKeyDown={onEnter(applyUtc)} data-testid="time-utc" />
              <button type="button" className="button button--small" onClick={applyUtc} data-testid="time-utc-apply">
                {t('timebar.apply')}
              </button>
            </div>
          </div>
          <div className="field">
            <label htmlFor="time-local">{t('timebar.local')}</label>
            <div className="field__row">
              <input id="time-local" className="num" dir="ltr" value={localText} placeholder={t('timebar.format')} onChange={(e) => setLocalText(e.target.value)} onKeyDown={onEnter(applyLocal)} data-testid="time-local" />
              <button type="button" className="button button--small" onClick={applyLocal} data-testid="time-local-apply">
                {t('timebar.apply')}
              </button>
            </div>
          </div>
          <div className="field">
            <label htmlFor="time-zone">{t('timebar.timezone')}</label>
            <SelectField
              id="time-zone"
              testId="time-zone"
              value={timeZone}
              ariaLabel={t('timebar.timezone')}
              options={(TIME_ZONE_CHOICES.includes(timeZone) ? TIME_ZONE_CHOICES : [timeZone, ...TIME_ZONE_CHOICES]).map((zone) => ({ value: zone, label: zone }))}
              onChange={(val) => store().setTimeZone(val)}
            />
          </div>
          <div className="field field--actions">
            <button type="button" className="button button--small" onClick={() => store().setNow()} data-testid="time-now">
              {t('timebar.now')}
            </button>
          </div>
          <dl className="readout readout--inline">
          <div>
            <dt>{t('timebar.offset')}</dt>
            <dd data-testid="time-offset">
              <Num>{formatOffset(zoneOffsetSeconds(utcMs, timeZone))}</Num>
            </dd>
          </div>
          <div>
            <dt>{t('timebar.lst')}</dt>
            <dd data-testid="time-lst">
              <Num>{formatHoursHms(sidereal.lastHours)}</Num>
            </dd>
          </div>
          <div>
            <dt>{t('timebar.gast')}</dt>
            <dd data-testid="time-gast">
              <Num>{formatHoursHms(sidereal.gastHours)}</Num>
            </dd>
          </div>
          </dl>
        </div>
        {timeStatus && (
          <p className={`tool-message tool-message--${timeStatus.kind === 'error' ? 'error' : 'info'}`} role={timeStatus.kind === 'error' ? 'alert' : 'status'} data-testid="time-status">
            {timeStatus.text}
          </p>
        )}
      </div>

      <PlaybackControls />

      <div className="timebar__group">
        <div className="timebar__fields">
          <h2 className="timebar__heading">
            {t('timebar.observer')} <ActiveBadge />
          </h2>
          <div className="field">
            <label htmlFor="observer-preset">{t('timebar.example')}</label>
            <SelectField
              id="observer-preset"
              testId="observer-preset"
              value={presetId ?? 'custom'}
              placeholder={t('timebar.custom')}
              disabled={anySiteLocked}
              ariaLabel={t('timebar.example')}
              options={[
                ...OBSERVER_PRESETS.map((preset) => ({ value: preset.id, label: t(`timebar.preset.${preset.id}` as MessageKey) })),
                ...namedLocations.map((named) => ({ value: `named:${named.id}`, label: named.name })),
              ]}
              onChange={(val) => {
                if (val !== 'custom') chooseLocation(val);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="observer-lat">{t('timebar.latitude')} (°)</label>
            <input id="observer-lat" className="num num--short" dir="ltr" value={latLocked ? '•••' : lat} disabled={latLocked} aria-label={latLocked ? t('olympiadLab.lockedMask') : undefined} onChange={(e) => setLat(e.target.value)} onKeyDown={onEnter(applySite)} data-testid="observer-lat" />
          </div>
          <div className="field">
            <label htmlFor="observer-lon">{t('timebar.longitude')} (°)</label>
            <input id="observer-lon" className="num num--short" dir="ltr" value={lonLocked ? '•••' : lon} disabled={lonLocked} aria-label={lonLocked ? t('olympiadLab.lockedMask') : undefined} onChange={(e) => setLon(e.target.value)} onKeyDown={onEnter(applySite)} data-testid="observer-lon" />
          </div>
          <div className="field">
            <label htmlFor="observer-height">
              {t('timebar.height')} ({t(location.heightDatum === 'msl' ? 'location.unitMsl' : 'location.unitEllipsoid')})
            </label>
            <input id="observer-height" className="num num--short" dir="ltr" inputMode="decimal" value={heightLocked ? '•••' : height} disabled={heightLocked} aria-label={heightLocked ? t('olympiadLab.lockedMask') : undefined} onChange={(e) => setHeight(e.target.value)} onKeyDown={onEnter(applySite)} data-testid="observer-height" />
          </div>
          <div className="field field--actions">
            <button type="button" className="button button--small" disabled={anySiteLocked} onClick={applySite} data-testid="observer-apply">
              {t('timebar.apply')}
            </button>
          </div>
        </div>
        {suggestedZone && (
          <p className="tool-message tool-message--info" role="status" data-testid="zone-suggestion">
            {t('location.zoneUnchanged', { zone: timeZone })}{' '}
            <button
              type="button"
              className="button button--small"
              onClick={() => {
                store().setTimeZone(suggestedZone);
                setSuggestedZone(null);
              }}
              data-testid="use-suggested-zone"
            >
              {t('location.useZone', { zone: suggestedZone })}
            </button>
          </p>
        )}
        {siteStatus && (
          <p className={`tool-message tool-message--${siteStatus.kind === 'error' ? 'error' : 'info'}`} role={siteStatus.kind === 'error' ? 'alert' : 'status'} data-testid="observer-status">
            {siteStatus.text}
          </p>
        )}
      </div>
      <details className="timebar__details">
        <summary>
          {t('timebar.conventions')} · <Num>{PROVIDER_NAME} {PROVIDER_VERSION}</Num>
        </summary>
        <p className="note">
          {t('timebar.note')} {t('timebar.refraction')} {t('timebar.heightNote')}
        </p>
      </details>
    </section>
  );
}
