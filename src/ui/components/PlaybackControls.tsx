import { useEffect } from 'react';
import { SPEEDS, STEP_SIZES_MS, SUPPORTED_RANGE, WINDOW_DURATIONS_MS, isInside, windowFraction, type StepSize, type WindowDuration } from '../../core/time/playback';
import { formatDateTimeFields, zonedFields } from '../../core/time/zonedTime';
import { useObserverStore } from '../../state/observerStore';
import { usePlaybackStore } from '../../state/playbackStore';
import type { MessageKey } from '../i18n/messages';
import { useI18n, type Translate } from '../i18n/useI18n';
import { ActiveBadge, Num } from './StatusBadge';
import { SelectField } from './SelectField';

const STEP_LABELS: Readonly<Record<StepSize, MessageKey>> = {
  minute: 'unit.minute',
  tenMinutes: 'unit.tenMinutes',
  hour: 'unit.hour',
  day: 'unit.day',
  siderealDay: 'unit.siderealDay',
};

const WINDOW_LABELS: Readonly<Record<WindowDuration, MessageKey>> = {
  day: 'window.day',
  week: 'window.week',
  month: 'window.month',
  year: 'window.year',
};

const SLIDER_STEPS = 1000;

function speedLabel(speed: number, t: Translate): string {
  const sign = speed < 0 ? '−' : '';
  const abs = Math.abs(speed);
  if (abs === 1) return `${sign}${t('playback.realTime')}`;
  const amount = abs % 86_400 === 0 ? `${abs / 86_400} ${t('unit.day')}` : abs % 3600 === 0 ? `${abs / 3600} ${t('unit.hour')}` : `${abs / 60} ${t('unit.minute')}`;
  return `${sign}${t('playback.perSecond', { amount })}`;
}

/** Drives the instant from elapsed time once per animation frame while playing (frame count never matters). */
export function usePlaybackLoop(): void {
  const playing = usePlaybackStore((s) => s.playing);
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const frame = (now: number): void => {
      usePlaybackStore.getState().tick(now);
      if (usePlaybackStore.getState().playing) id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [playing]);
}

export function PlaybackControls() {
  const { t } = useI18n();
  const utcMs = useObserverStore((s) => s.utcMs);
  const timeZone = useObserverStore((s) => s.timeZone);
  const { playing, speed, stepSize, window, windowDuration } = usePlaybackStore();
  const store = usePlaybackStore.getState;
  const outOfRange = !isInside(utcMs, SUPPORTED_RANGE);
  const localText = (ms: number): string => formatDateTimeFields(zonedFields(ms, timeZone));

  return (
    <div className="timebar__group">
      <div className="timebar__fields playback">
        <h2 className="timebar__heading">
          {t('playback.title')} <ActiveBadge />
        </h2>
        <div className="playback__buttons" role="group" aria-label={t('playback.title')}>
          <button type="button" className="icon-button" onClick={() => store().reset()} title={t('playback.reset')} aria-label={t('playback.reset')} data-testid="playback-reset">
            ⏮
          </button>
          <button type="button" className="icon-button" onClick={() => store().step(-1)} title={t('playback.stepBack')} aria-label={t('playback.stepBack')} data-testid="playback-step-back">
            ◀
          </button>
          <button
            type="button"
            className="button button--small playback__play"
            onClick={() => store().toggle()}
            aria-pressed={playing}
            data-testid="playback-toggle"
          >
            {playing ? `⏸ ${t('playback.pause')}` : `▶ ${t('playback.play')}`}
          </button>
          <button type="button" className="icon-button" onClick={() => store().step(1)} title={t('playback.stepForward')} aria-label={t('playback.stepForward')} data-testid="playback-step-forward">
            ▶
          </button>
        </div>
        <div className="field">
          <label htmlFor="playback-speed">{t('playback.speed')}</label>
          <SelectField
            id="playback-speed"
            testId="playback-speed"
            value={String(speed)}
            ariaLabel={t('playback.speed')}
            options={SPEEDS.map((value) => ({ value: String(value), label: speedLabel(value, t) }))}
            onChange={(val) => store().setSpeed(Number(val))}
          />
        </div>
        <div className="field">
          <label htmlFor="playback-step">{t('playback.step')}</label>
          <SelectField
            id="playback-step"
            testId="playback-step"
            value={stepSize}
            ariaLabel={t('playback.step')}
            options={(Object.keys(STEP_SIZES_MS) as StepSize[]).map((size) => ({ value: size, label: t(STEP_LABELS[size]) }))}
            onChange={(val) => store().setStepSize(val as StepSize)}
          />
        </div>
        <div className="field">
          <label htmlFor="playback-window">{t('playback.window')}</label>
          <SelectField
            id="playback-window"
            testId="playback-window"
            value={windowDuration}
            ariaLabel={t('playback.window')}
            options={(Object.keys(WINDOW_DURATIONS_MS) as WindowDuration[]).map((d) => ({ value: d, label: t(WINDOW_LABELS[d]) }))}
            onChange={(val) => store().setWindowDuration(val as WindowDuration)}
          />
        </div>
        <div className="field playback__timeline">
          <label htmlFor="playback-slider" title={`${localText(window.startMs)} → ${localText(window.endMs)} (${timeZone})`}>
            {t('playback.timeline')} · <Num>{localText(window.startMs).slice(5, 16)}</Num> → <Num>{localText(window.endMs).slice(5, 16)}</Num>
          </label>
          <input
            id="playback-slider"
            type="range"
            min={0}
            max={SLIDER_STEPS}
            step={1}
            dir="ltr"
            value={Math.round(windowFraction(utcMs, window) * SLIDER_STEPS)}
            aria-valuetext={`${localText(utcMs)} (${timeZone})`}
            onChange={(e) => store().seekFraction(Number(e.target.value) / SLIDER_STEPS)}
            data-testid="playback-slider"
          />
        </div>
      </div>
      {outOfRange && (
        <p className="tool-message tool-message--warning" role="status" data-testid="range-warning">
          {t('playback.outOfRange')}
        </p>
      )}
    </div>
  );
}
