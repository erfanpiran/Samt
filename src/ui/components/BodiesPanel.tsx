import { moonIllumination, type BodyId, type BodyOrigin } from '../../adapters/astronomyEngine';
import { useEphemerisStore, type TraceMode, type TraceSpan } from '../../state/ephemerisStore';
import { useConstructionStore } from '../../state/constructionStore';
import { useObserverStore } from '../../state/observerStore';
import { usePlaybackStore } from '../../state/playbackStore';
import { useLabStore } from '../../state/labStore';
import { summarizeBody, sunMoonSeparationDeg, sunState, type OriginReadout } from '../../state/bodySummary';
import { formatFrameLatitude, formatFrameLongitude, formatSignedCoordinate } from '../format';
import type { MessageKey } from '../i18n/messages';
import { useI18n, type Translate } from '../i18n/useI18n';
import { Num } from './StatusBadge';
import { SegmentedControl } from './SegmentedControl';
import { SelectField } from './SelectField';

const TRACE_SPANS: readonly TraceSpan[] = ['off', 'day', 'week', 'month', 'year'];
const fix = (value: number, digits: number): string => (Object.is(value, -0) ? 0 : value).toFixed(digits);
const km = (value: number): string => `${Math.round(value).toLocaleString('en-US')} km`;

function originLabel(origin: BodyOrigin, t: Translate): string {
  return t(origin === 'topocentric' ? 'body.originTopoShort' : 'body.originGeoShort');
}

function RaDec({ readout, t }: { readout: OriginReadout; t: Translate }) {
  const precision = useLabStore((s) => s.coordinatePrecision);
  const eq = readout.angles.equatorial;
  return (
    <>
      <Num>RA {formatFrameLongitude('equatorial', eq, t('coord.undefinedPole'), precision)}</Num>
      <br />
      <Num>Dec {formatFrameLatitude(eq, precision)}</Num>
    </>
  );
}

function BodyCard({ body }: { body: BodyId }) {
  const { t } = useI18n();
  const precision = useLabStore((s) => s.coordinatePrecision);
  const states = useObserverStore((s) => s.bodies);
  const frames = useObserverStore((s) => s.frames);
  const utcMs = useObserverStore((s) => s.utcMs);
  const refraction = useEphemerisStore((s) => s.refraction);
  const origin = useEphemerisStore((s) => s.origin);
  const summary = summarizeBody(body, states, frames, refraction);
  const topo = summary.topocentric;
  const geo = summary.geocentric;
  const actions = useConstructionStore.getState;
  const name = t(body === 'sun' ? 'body.sun' : 'body.moon');
  return (
    <details className={`body-card body-card--${body} body-accordion`} data-testid={`body-${body}`} data-above={summary.aboveHorizon ? 'yes' : 'no'}>
      <summary className="body-card__summary">
        <span className="body-card__title-inline">
          <span className={`body-swatch body-swatch--${body}`} aria-hidden="true" />
          <strong>{name}</strong>
          <span className={`badge ${summary.aboveHorizon ? 'badge--active' : 'badge--below'}`} data-testid={`body-${body}-horizon`}>
            {t(summary.aboveHorizon ? 'body.above' : 'body.below')}
          </span>
        </span>
        <span className="body-card__mini num" dir="ltr">
          {`h ${formatSignedCoordinate(summary.geometricAltitudeDeg, precision, 1)} · A ${formatFrameLongitude('horizontal', topo.angles.horizontal, '—', 1)}`}
        </span>
      </summary>
      <dl className="readout readout--coords">
        <div>
          <dt>{t('body.topocentric')}</dt>
          <dd data-testid={`body-${body}-topo`}>
            <Num>A {formatFrameLongitude('horizontal', topo.angles.horizontal, t('coord.undefinedZenith'), precision)}</Num>
            <br />
            <span>{t('body.altitudeGeo')}: </span>
            <Num>{formatSignedCoordinate(summary.geometricAltitudeDeg, precision, 4)}</Num>
            {summary.apparentAltitudeDeg !== null && (
              <>
                <br />
                <span>{t('body.altitudeApp')}: </span>
                <span data-testid={`body-${body}-apparent`}><Num>{formatSignedCoordinate(summary.apparentAltitudeDeg, precision, 4)}</Num></span>
              </>
            )}
            <br />
            <RaDec readout={topo} t={t} />
            <br />
            <span>{t('body.distance')}: </span>
            <Num>{km(topo.distanceKm)}</Num>
          </dd>
        </div>
        <div>
          <dt>{t('body.geocentric')}</dt>
          <dd data-testid={`body-${body}-geo`}>
            <RaDec readout={geo} t={t} />
            <br />
            <span>{t('body.distance')}: </span>
            <Num>{km(geo.distanceKm)}</Num>
          </dd>
        </div>
        <div>
          <dt>{t('body.parallax')}</dt>
          <dd data-testid={`body-${body}-parallax`}>
            <Num>{body === 'moon' ? `${fix(summary.parallaxDeg, 4)}°` : `${fix(summary.parallaxDeg * 3600, 2)}″`}</Num>
          </dd>
        </div>
        <div>
          <dt>{t('body.diameter')}</dt>
          <dd>
            <Num>{fix(topo.angularDiameterDeg * 60, 2)}′</Num>
          </dd>
        </div>
        {body === 'sun' ? (
          <div>
            <dt>{t('body.sunStateLabel')}</dt>
            <dd data-testid="sun-state">{t(`body.sunState.${sunState(summary.geometricAltitudeDeg)}` as MessageKey)}</dd>
          </div>
        ) : (
          <div>
            <dt>{t('body.illumination')}</dt>
            <dd>
              <Num>{fix(moonIllumination(utcMs).fraction * 100, 1)} %</Num>
            </dd>
          </div>
        )}
      </dl>
      <div className="numeric__actions">
        <button type="button" className="button button--small" onClick={() => actions().addBodySnapshot({ body, origin })} data-testid={`snapshot-${body}`} title={t('body.snapshotHelp')}>
          {t('body.snapshot')} ({originLabel(origin, t)})
        </button>
        <button type="button" className="button button--small" onClick={() => actions().addBodyLinkedPoint({ body, origin })} data-testid={`linked-${body}`} title={t('body.snapshotHelp')}>
          {t('body.linked')} ({originLabel(origin, t)})
        </button>
      </div>
    </details>
  );
}

/**
 * Deterministic documented example (docs/PROGRESS.md P05): the total solar eclipse of 2024-04-08 seen from Mazatlán
 * (23.2494° N, 106.4111° W, 10 m) at 18:18:00 UTC. Topocentric Sun and Moon coincide (separation < 0.1°) while the
 * geocentric separation is ≈ 0.35°: lunar parallax made visible.
 */
export const ECLIPSE_EXAMPLE = { site: { latitudeDeg: 23.2494, longitudeDeg: -106.4111, heightM: 10 }, utcMs: Date.UTC(2024, 3, 8, 18, 18, 0) } as const;

function loadEclipseExample(): void {
  usePlaybackStore.getState().pause();
  useObserverStore.getState().setSite({ ...ECLIPSE_EXAMPLE.site });
  useObserverStore.getState().setUtcMs(ECLIPSE_EXAMPLE.utcMs);
  useEphemerisStore.getState().setOrigin('topocentric');
}

export function BodiesPanel() {
  const { t } = useI18n();
  const { origin, refraction, traceSpan, traceMode } = useEphemerisStore();
  const states = useObserverStore((s) => s.bodies);
  const store = useEphemerisStore.getState;
  return (
    <section aria-labelledby="bodies-title" className="bodies" data-testid="bodies-panel">
      <h3 id="bodies-title">{t('body.title')}</h3>
      <fieldset className="binding-choice">
        <legend>{t('body.origin')}</legend>
        {(['topocentric', 'geocentric'] as const).map((value) => (
          <label key={value} className="check">
            <input type="radio" name="body-origin" checked={origin === value} onChange={() => store().setOrigin(value)} data-origin={value} />
            <span>{t(value === 'topocentric' ? 'body.originTopo' : 'body.originGeo')}</span>
          </label>
        ))}
      </fieldset>
      <label className="check" title={t('body.refractionNote')}>
        <input type="checkbox" checked={refraction} onChange={(e) => store().setRefraction(e.target.checked)} data-testid="refraction" />
        <span>{t('body.refraction')}</span>
      </label>
      {refraction && <p className="note">{t('body.refractionNote')}</p>}
      <div className="numeric__row">
        <div className="field-inline">
          <span>{t('body.traces')}</span>
          <SelectField
            testId="trace-span"
            value={traceSpan}
            options={TRACE_SPANS.map((span) => ({ value: span, label: t(`body.traceSpan.${span}` as MessageKey) }))}
            ariaLabel={t('body.traces')}
            onChange={(val) => store().setTraceSpan(val as TraceSpan)}
          />
        </div>
        <div className="field-inline">
          <span>{t('body.traceModeLabel')}</span>
          <SegmentedControl
            testId="trace-mode"
            value={traceMode}
            ariaLabel={t('body.traceModeLabel')}
            options={[
              { value: 'horizon', label: t('body.traceMode.horizon') },
              { value: 'inertial', label: t('body.traceMode.inertial') },
            ]}
            onChange={(val) => store().setTraceMode(val as TraceMode)}
          />
        </div>
      </div>
      <BodyCard body="sun" />
      <BodyCard body="moon" />
      <dl className="readout">
        {(['topocentric', 'geocentric'] as const).map((o) => (
          <div key={o}>
            <dt>{t('body.separation', { origin: originLabel(o, t) })}</dt>
            <dd data-testid={`separation-${o}`}>
              <Num>{fix(sunMoonSeparationDeg(states, o), 4)}°</Num>
            </dd>
          </div>
        ))}
      </dl>
      <div className="numeric__actions">
        <button type="button" className="button button--small" onClick={loadEclipseExample} data-testid="example-eclipse" title={t('body.exampleEclipseHelp')}>
          {t('body.exampleEclipse')}
        </button>
      </div>
      <p className="note">{t('body.products')}</p>
    </section>
  );
}
