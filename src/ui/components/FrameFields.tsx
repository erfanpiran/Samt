import { FRAME_IDS, type FrameId } from '../../core/coordinates/frames';
import type { LongitudeUnit } from '../../core/coordinates/frameInput';
import type { MessageKey } from '../i18n/messages';
import { useI18n } from '../i18n/useI18n';
import { InfoPopover } from './InfoPopover';
import { SegmentedControl } from './SegmentedControl';

export const FRAME_LABELS: Readonly<Record<FrameId, MessageKey>> = {
  horizontal: 'frame.horizontal',
  equatorial: 'frame.equatorial',
  galactic: 'frame.galactic',
  ecliptic: 'frame.ecliptic',
};

export const LON_LABELS: Readonly<Record<FrameId, MessageKey>> = {
  horizontal: 'coord.horizontal.lon',
  equatorial: 'coord.equatorial.lon',
  galactic: 'coord.galactic.lon',
  ecliptic: 'coord.ecliptic.lon',
};

export const LAT_LABELS: Readonly<Record<FrameId, MessageKey>> = {
  horizontal: 'coord.horizontal.lat',
  equatorial: 'coord.equatorial.lat',
  galactic: 'coord.galactic.lat',
  ecliptic: 'coord.ecliptic.lat',
};

export interface FrameFieldsValue {
  readonly frame: FrameId;
  readonly lon: string;
  readonly lonUnit: LongitudeUnit;
  readonly lat: string;
}

/** Frame selector + longitude (with RA unit) + latitude inputs, shared by the numeric input and the point editor. */
export function FrameFields({ value, onChange, testPrefix }: { value: FrameFieldsValue; onChange: (next: FrameFieldsValue) => void; testPrefix: string }) {
  const { t, language } = useI18n();
  const fa = language === 'fa';
  return (
    <div className="frame-fields">
      <div className="field-inline frame-fields__head">
        <span>{t('frame.label')}</span>
        <InfoPopover
          label={fa ? 'راهنمای دستگاه‌های مختصات' : 'Coordinate frames help'}
          text={
            fa
              ? 'دستگاه را برای ورود مختصات انتخاب کنید. در دستگاه استوایی می‌توانید بُعد را به ساعت یا درجه وارد کنید.'
              : 'Choose the coordinate system for entering a point. Equatorial right ascension accepts hours or degrees.'
          }
        />
      </div>
      <SegmentedControl
        testId={`${testPrefix}-frame`}
        value={value.frame}
        ariaLabel={t('frame.label')}
        options={FRAME_IDS.map((frame) => ({ value: frame, label: t(FRAME_LABELS[frame]) }))}
        onChange={(frame) => onChange({ ...value, frame: frame as FrameId })}
      />
      <div className="numeric__row">
        <label className="field-inline">
          <span>{t(LON_LABELS[value.frame])}</span>
          <input className="num" dir="ltr" inputMode="decimal" value={value.lon} onChange={(e) => onChange({ ...value, lon: e.target.value })} data-testid={`${testPrefix}-lon`} />
        </label>
        {value.frame === 'equatorial' && (
          <SegmentedControl
            testId={`${testPrefix}-lon-unit`}
            value={value.lonUnit}
            ariaLabel={t(LON_LABELS.equatorial)}
            options={[
              { value: 'hours', label: t('numeric.hours') },
              { value: 'degrees', label: t('numeric.degrees') },
            ]}
            onChange={(lonUnit) => onChange({ ...value, lonUnit: lonUnit as LongitudeUnit })}
          />
        )}
      </div>
      <label className="field-inline">
        <span>{t(LAT_LABELS[value.frame])}</span>
        <input className="num" dir="ltr" inputMode="decimal" value={value.lat} onChange={(e) => onChange({ ...value, lat: e.target.value })} data-testid={`${testPrefix}-lat`} />
      </label>
    </div>
  );
}
