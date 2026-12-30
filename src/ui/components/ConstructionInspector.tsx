import { useEffect, useState } from 'react';
import { parseUserNumber } from '../../core/coordinates/eqjInput';
import { anglesToInputText, parseFrameInput } from '../../core/coordinates/frameInput';
import { FRAME_IDS, allFrameAngles, eqjToFrame, frameToEqj, vectorToAngles, type FrameAngles, type FrameId } from '../../core/coordinates/frames';
import { dependentsOf, displayName, getPoint, mixesOrigins, type Construction, type EvaluatedObject, type PointObject, type SceneObject } from '../../core/construction';
import type { UnitVec3 } from '../../core/geometry/vector';
import { currentConstruction, useConstructionStore, type LengthUnit, type RadiusOption } from '../../state/constructionStore';
import { useObserverStore } from '../../state/observerStore';
import { useLabStore } from '../../state/labStore';
import { formatAngle, formatDeg, formatFrameLatitude, formatFrameLongitude, formatLength, formatNumber, formatRaDec, formatSolidAngle, messageKey } from '../format';
import { useI18n, type Translate } from '../i18n/useI18n';
import type { MessageKey } from '../i18n/messages';
import { FRAME_LABELS, FrameFields, LAT_LABELS, LON_LABELS, type FrameFieldsValue } from './FrameFields';
import { Num } from './StatusBadge';
import { SegmentedControl } from './SegmentedControl';

function Row({ label, children, testId }: { label: string; children: React.ReactNode; testId?: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd data-testid={testId}>{children}</dd>
    </div>
  );
}

function ObjectsList() {
  const { t } = useI18n();
  const construction = useConstructionStore((s) => currentConstruction(s));
  const evaluation = useConstructionStore((s) => s.evaluation);
  const selection = useConstructionStore((s) => s.selection);
  const select = useConstructionStore((s) => s.select);
  if (construction.order.length === 0) return <p className="note">{t('objects.empty')}</p>;
  return (
    <ul className="object-list" data-testid="object-list">
      {construction.order.map((id) => {
        const object = construction.objects[id];
        if (!object) return null;
        const invalid = evaluation[id]?.status === 'invalid';
        return (
          <li key={id}>
            <button
              type="button"
              className={`object-item${invalid ? ' object-item--invalid' : ''}`}
              aria-pressed={selection.includes(id)}
              onClick={() => select([id])}
              data-object={id}
            >
              <span className={`object-kind object-kind--${object.kind}`}>{t(`kind.${object.kind}` as MessageKey)}</span>
              <bdi dir="ltr" className="object-name">
                {displayName(construction, object)}
              </bdi>
              {invalid && <span className="badge badge--invalid">{t('objects.invalid')}</span>}
              {object.kind === 'point' && (object.link || object.binding === 'satellite') && <span className="badge badge--linked">{t('objects.linked')}</span>}
              {object.kind === 'point' && object.snapshot && <span className="badge badge--snapshot">{t('objects.snapshot')}</span>}
              {object.kind !== 'point' && mixesOrigins(construction, object) && <span className="badge badge--below">{t('objects.mixed')}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function physical(radius: RadiusOption, factor: number, power: 1 | 2): string | null {
  if (!radius.enabled || !(radius.value > 0)) return null;
  return formatLength(factor * radius.value ** power, power === 2 ? `${radius.unit}²` : radius.unit);
}

function MeasurementDetails({ object, evaluated, construction, t, radius }: { object: SceneObject; evaluated: EvaluatedObject; construction: Construction; t: Translate; radius: RadiusOption }) {
  const precision = useLabStore((s) => s.coordinatePrecision);
  if (evaluated.status === 'invalid') {
    return (
      <div className="invalid-box" role="alert" data-testid="selection-invalid">
        <strong>{t('sel.invalidTitle')}</strong>
        <p>{t(messageKey(`err.${evaluated.error.code}`, 'err.invalid-parameter'))}</p>
      </div>
    );
  }
  switch (evaluated.kind) {
    case 'point':
      return object.kind === 'point' ? <PointCoordinates point={object} direction={evaluated.direction} t={t} /> : null;
    case 'arc': {
      const arc = evaluated.arc;
      const name = (id: string): string => getPoint(construction, id)?.label ?? '?';
      const surface = physical(radius, arc.length, 1);
      return (
        <dl className="readout">
          {object.kind === 'arc' && <Row label={t('sel.endpoints')}><Num>{name(object.from)} → {name(object.to)}</Num></Row>}
          <Row label={t('sel.length')} testId="arc-length"><Num>{formatAngle(arc.length)}</Num></Row>
          {surface && <Row label={t('sel.surfaceLength')}><Num>{surface}</Num></Row>}
          <Row label={t('sel.classification')}>
            {arc.isMinor ? t('sel.minor') : t('sel.major')}
            {arc.guided ? ` · ${t('sel.guided')}` : ''}
          </Row>
          {arc.conditioning.level === 'ill' && <p className="warn">{t('sel.ill')}</p>}
        </dl>
      );
    }
    case 'triangle': {
      const tri = evaluated.triangle;
      const area = physical(radius, tri.solidAngle, 2);
      const perimeter = physical(radius, tri.perimeter, 1);
      const vLabels = object.kind === 'triangle'
        ? object.vertices.map((id) => getPoint(construction, id)?.label?.trim() ?? '')
        : [];
      const customLabels =
        vLabels.length === 3 &&
        vLabels.every((lbl) => lbl.length > 0) &&
        !(vLabels[0] === 'A' && vLabels[1] === 'B' && vLabels[2] === 'C');
      const sideLabels = customLabels
        ? [`${vLabels[1]}${vLabels[2]}`, `${vLabels[2]}${vLabels[0]}`, `${vLabels[0]}${vLabels[1]}`]
        : ['a', 'b', 'c'];
      const angleLabels = customLabels
        ? vLabels.map((lbl) => `∠${lbl}`)
        : ['A', 'B', 'C'];
      return (
        <dl className="readout">
          <Row label={t('sel.sides')} testId="triangle-sides">
            {tri.sides.map((side, i) => (
              <div key={i}><Num>{sideLabels[i]} = {formatAngle(side)}</Num></div>
            ))}
          </Row>
          <Row label={t('sel.angles')} testId="triangle-angles">
            {tri.angles.map((angle, i) => (
              <div key={i}><Num>{angleLabels[i]} = {formatAngle(angle)}</Num></div>
            ))}
          </Row>
          <Row label={t('sel.angleSum')} testId="angle-sum"><Num>{formatDeg(tri.angleSum)}</Num></Row>
          <Row label={t('sel.excess')} testId="excess"><Num>{formatAngle(tri.solidAngle)}</Num></Row>
          <Row label={t('sel.area')} testId="area"><Num>{formatSolidAngle(tri.solidAngle)}</Num></Row>
          {area && <Row label={t('sel.areaPhysical')}><Num>{area}</Num></Row>}
          <Row label={t('sel.perimeter')}><Num>{formatAngle(tri.perimeter)}{perimeter ? ` · ${perimeter}` : ''}</Num></Row>
          <Row label={t('sel.orientation')}>{tri.orientation === 'counterclockwise' ? t('sel.ccw') : t('sel.cw')}</Row>
          <Row label={t('sel.crossCheck')}><Num>{tri.crossCheckPassed ? '✓' : '✗'} |(A+B+C−π) − Ω| = {tri.excessDiscrepancy.toExponential(2)}</Num></Row>
          {tri.conditioning.level === 'ill' && <p className="warn">{t('sel.ill')}</p>}
        </dl>
      );
    }
    case 'great-circle': {
      const { ra, dec } = formatRaDec(evaluated.circle.normal, precision);
      const circumference = physical(radius, 2 * Math.PI, 1);
      return (
        <dl className="readout">
          <Row label={t('sel.classification')}>{t('sel.classGreat')}</Row>
          <Row label={t('sel.pole')} testId="gc-pole"><Num>RA {ra}</Num><br /><Num>Dec {dec}</Num></Row>
          <Row label={t('sel.definedBy')}>
            {object.kind === 'great-circle' && object.definition.kind === 'points' ? (
              <Num>{[object.definition.a, object.definition.b].map((id) => getPoint(construction, id)?.label ?? '?').join(', ')}</Num>
            ) : (
              t('sel.definedByNormal')
            )}
          </Row>
          <Row label={t('sel.circumference')}><Num>2π = {formatNumber(2 * Math.PI, 9)} (R = 1){circumference ? ` · ${circumference}` : ''}</Num></Row>
          {evaluated.conditioning.level === 'ill' && <p className="warn">{t('sel.ill')}</p>}
        </dl>
      );
    }
    case 'small-circle': {
      const c = evaluated.circle;
      const { ra, dec } = formatRaDec(c.pole, precision);
      const circumference = physical(radius, 2 * Math.PI * c.euclideanRadius, 1);
      return (
        <dl className="readout">
          <Row label={t('sel.classification')} testId="sc-class">{c.classification === 'great' ? t('sel.classGreat') : t('sel.classSmall')}</Row>
          <Row label={t('sel.pole')}><Num>RA {ra}</Num><br /><Num>Dec {dec}</Num></Row>
          <Row label={t('sel.angularRadius')} testId="sc-rho"><Num>{formatAngle(c.angularRadius)}</Num></Row>
          <Row label={t('sel.planeOffset')}><Num>{formatNumber(c.planeOffset)}</Num></Row>
          <Row label={t('sel.euclideanRadius')}><Num>{formatNumber(c.euclideanRadius)}</Num></Row>
          <Row label={t('sel.circumference')}><Num>2π·sin ρ = {formatNumber(2 * Math.PI * c.euclideanRadius)} (R = 1){circumference ? ` · ${circumference}` : ''}</Num></Row>
        </dl>
      );
    }
  }
}

function undefinedLongitudeText(frame: FrameId, angles: FrameAngles, t: Translate): string {
  if (frame !== 'horizontal') return t('coord.undefinedPole');
  return angles.latDeg > 0 ? t('coord.undefinedZenith') : t('coord.undefinedNadir');
}

/** The same direction in all four frames (re-expressed, never moved), plus the point's binding. */
function PointCoordinates({ point, direction, t }: { point: PointObject; direction: UnitVec3; t: Translate }) {
  const precision = useLabStore((s) => s.coordinatePrecision);
  const frames = useObserverStore((s) => s.frames);
  const angles = allFrameAngles(frames, direction);
  const other = point.binding === 'inertial' ? 'horizon' : 'inertial';
  const bodyName = (body: string): string => t(body === 'sun' ? 'body.sun' : 'body.moon');
  const originName = (origin: string): string => t(origin === 'topocentric' ? 'body.originTopoShort' : 'body.originGeoShort');
  const snap = point.snapshot;
  return (
    <>
      <p className="selection__subtitle">{t('coord.title')}</p>
      <dl className="readout readout--coords" data-testid="point-position">
        {FRAME_IDS.map((frame) => (
          <Row key={frame} label={t(FRAME_LABELS[frame])} testId={`coord-${frame}`}>
            <span className="coord-pair">
              <span>{t(LON_LABELS[frame])}: </span>
              <Num>{formatFrameLongitude(frame, angles[frame], undefinedLongitudeText(frame, angles[frame], t), precision)}</Num>
            </span>
            <br />
            <span className="coord-pair">
              <span>{t(LAT_LABELS[frame])}: </span>
              <Num>{formatFrameLatitude(angles[frame], precision)}</Num>
            </span>
          </Row>
        ))}
        <Row label={t('binding.label')} testId="point-binding">
          <span data-binding={point.binding}>
            {point.link
              ? t('binding.body', { body: bodyName(point.link.body), origin: originName(point.link.origin) })
              : t(
                  point.binding === 'satellite'
                    ? 'binding.satellite'
                    : point.binding === 'pole-of-date'
                      ? 'binding.poleOfDate'
                      : point.binding === 'inertial'
                        ? 'binding.inertial'
                        : 'binding.horizon',
                )}
          </span>
        </Row>
        {snap && (
          <Row label={t('sel.snapshot')} testId="point-snapshot">
            {t('sel.snapshotOf', { body: bodyName(snap.body), origin: originName(snap.origin) })}
            <br />
            <Num>{new Date(snap.utcMs).toISOString().replace('T', ' ').slice(0, 19)} UTC</Num>
            {snap.site && (
              <>
                <br />
                <Num>
                  φ {snap.site.latitudeDeg}°, λ {snap.site.longitudeDeg}° E, {snap.site.heightM} m
                </Num>
              </>
            )}
            {Number.isFinite(snap.distanceKm) && (
              <>
                <br />
                <Num>{Math.round(snap.distanceKm).toLocaleString('en-US')} km</Num>
              </>
            )}
          </Row>
        )}
      </dl>
      {point.binding === 'body' ? (
        <button type="button" className="button button--small" onClick={() => useConstructionStore.getState().freezeBodyPoint(point.id)} data-testid="freeze" title={t('binding.rebindNote')}>
          {t('sel.freeze')}
        </button>
      ) : (
        <button type="button" className="button button--small" onClick={() => useConstructionStore.getState().rebind(point.id, other)} data-testid="rebind" title={t('binding.rebindNote')}>
          {t(other === 'horizon' ? 'binding.toHorizon' : 'binding.toInertial')}
        </button>
      )}
    </>
  );
}

/**
 * Edits a point in any frame. Choosing a frame only re-expresses the current direction in the fields; the point moves
 * only when "Move point" is pressed (inspector frame selection never moves an inertial point).
 */
function PointEditor({ id, direction }: { id: string; direction: UnitVec3 }) {
  const { t } = useI18n();
  const frames = useObserverStore((s) => s.frames);
  const [fields, setFields] = useState<FrameFieldsValue>({ frame: 'equatorial', lon: '', lonUnit: 'hours', lat: '' });
  const [error, setError] = useState(false);
  const { frame, lonUnit } = fields;
  // Prefill with the point's current coordinates in the chosen frame (also after a drag, undo or time change).
  useEffect(() => {
    const angles = vectorToAngles(frame, eqjToFrame(frames, frame, direction));
    setFields((previous) => ({ ...previous, ...anglesToInputText(frame, angles, lonUnit) }));
  }, [direction, frames, frame, lonUnit]);
  const apply = (): void => {
    const parsed = parseFrameInput(fields);
    setError(!parsed.ok);
    if (parsed.ok) useConstructionStore.getState().movePointTo(id, frameToEqj(useObserverStore.getState().frames, fields.frame, parsed.value.direction));
  };
  return (
    <div className="point-editor">
      <FrameFields value={fields} onChange={setFields} testPrefix="edit" />
      <button type="button" className="button button--small" onClick={apply} data-testid="edit-apply">
        {t('sel.apply')}
      </button>
      {error && <p className="tool-message tool-message--error" role="alert">{t('err.invalid-angle')}</p>}
    </div>
  );
}

function RenameField({ object, construction }: { object: SceneObject; construction: Construction }) {
  const { t } = useI18n();
  const current = object.kind === 'point' ? object.label : (object.label ?? '');
  const [value, setValue] = useState(current);
  useEffect(() => setValue(current), [current, object.id]);
  const commit = (): void => {
    if (value !== current) useConstructionStore.getState().rename(object.id, value);
  };
  return (
    <label className="field-inline">
      <span>{t('sel.label')}</span>
      <input
        value={value}
        placeholder={displayName(construction, object)}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
        data-testid="rename"
        maxLength={32}
      />
    </label>
  );
}

function SelectionDetails() {
  const { t } = useI18n();
  const construction = useConstructionStore((s) => currentConstruction(s));
  const evaluation = useConstructionStore((s) => s.evaluation);
  const selection = useConstructionStore((s) => s.selection);
  const radius = useConstructionStore((s) => s.radius);
  const id = selection[0];
  const object = id ? construction.objects[id] : undefined;
  const evaluated = id ? evaluation[id] : undefined;
  if (!object || !evaluated) return <p className="note" data-testid="selection-none">{t('sel.none')}</p>;
  const dependents = dependentsOf(construction, [object.id]).length;
  return (
    <div className="selection" data-testid="selection" data-kind={object.kind}>
      <p className="selection__title">
        <span className={`object-kind object-kind--${object.kind}`}>{t(`kind.${object.kind}` as MessageKey)}</span>{' '}
        <bdi dir="ltr" className="object-name" data-testid="selection-name">{displayName(construction, object)}</bdi>
      </p>
      {object.kind !== 'point' && mixesOrigins(construction, object) && (
        <p className="warn" role="note" data-testid="mixed-origins">
          {t('sel.mixedOrigins')}
        </p>
      )}
      <MeasurementDetails object={object} evaluated={evaluated} construction={construction} t={t} radius={radius} />
      <RenameField object={object} construction={construction} />
      {object.kind === 'point' && object.binding !== 'body' && object.binding !== 'pole-of-date' && evaluated.status === 'ok' && evaluated.kind === 'point' && <PointEditor id={object.id} direction={evaluated.direction} />}
      <button type="button" className="button button--small button--danger" onClick={() => useConstructionStore.getState().deleteSelection()} data-testid="delete">
        {dependents > 0 ? t('sel.deleteWithDependents', { count: dependents }) : t('sel.delete')}
      </button>
    </div>
  );
}

function RadiusOptions() {
  const { t } = useI18n();
  const radius = useConstructionStore((s) => s.radius);
  const setRadius = useConstructionStore((s) => s.setRadius);
  const [text, setText] = useState(String(radius.value));
  const parsed = parseUserNumber(text);
  const invalid = parsed === null || parsed <= 0;
  return (
    <div className="radius-options">
      <label className="check">
        <input type="checkbox" checked={radius.enabled} onChange={(e) => setRadius({ enabled: e.target.checked })} data-testid="radius-enabled" />
        <span>{t('radius.use')}</span>
      </label>
      {radius.enabled && (
        <div className="numeric__row">
          <label className="field-inline">
            <span>{t('radius.value')}</span>
            <input
              className="num"
              dir="ltr"
              inputMode="decimal"
              aria-invalid={invalid}
              aria-describedby={invalid ? 'radius-error' : undefined}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                const value = parseUserNumber(e.target.value);
                if (value !== null && value > 0) setRadius({ value });
              }}
              data-testid="radius-value"
            />
          </label>
          <SegmentedControl
            dir="ltr"
            testId="radius-unit"
            value={radius.unit}
            ariaLabel={t('radius.unit')}
            options={[
              { value: 'km', label: 'km' },
              { value: 'm', label: 'm' },
              { value: 'AU', label: 'AU' },
            ]}
            onChange={(val) => setRadius({ unit: val as LengthUnit })}
          />
          {invalid && <p id="radius-error" className="tool-message tool-message--error" role="alert">{t('radius.invalid')}</p>}
        </div>
      )}
      <p className="note">{t('radius.note')}</p>
    </div>
  );
}

export function ConstructionInspector() {
  const { t } = useI18n();
  return (
    <>
      <section aria-labelledby="inspector-selection">
        <h3 id="inspector-selection">{t('sel.title')}</h3>
        <SelectionDetails />
      </section>
      <section aria-labelledby="inspector-objects">
        <h3 id="inspector-objects">{t('objects.title')}</h3>
        <ObjectsList />
      </section>
      <section aria-labelledby="inspector-radius">
        <h3 id="inspector-radius">{t('radius.title')}</h3>
        <RadiusOptions />
      </section>
    </>
  );
}
