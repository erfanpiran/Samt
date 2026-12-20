import { useCallback, useEffect, useRef, useState } from 'react';
import type { SaveImageResult } from '../../shared/bridge';
import { getBridge, logToApp } from '../bridge';
import { useI18n } from '../i18n/useI18n';
import { SegmentedControl } from './SegmentedControl';
import type { MessageKey } from '../i18n/messages';
import { usePlaybackStore } from '../../state/playbackStore';

type Feedback = { readonly kind: 'ok' | 'info' | 'error'; readonly key: MessageKey; readonly params?: Readonly<Record<string, string | number>>; readonly errorCode?: string } | null;

const FEEDBACK_MS = 9000;

/** "Save app image": only on a user click; the native dialog and the PNG writing happen in the main process. */
export function SaveImageButton() {
  const { t, language } = useI18n();
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState<'application' | 'scientific'>('application');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const available = getBridge() !== undefined;

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const show = useCallback((next: Feedback) => {
    if (timer.current) clearTimeout(timer.current);
    setFeedback(next);
    if (next) timer.current = setTimeout(() => setFeedback(null), FEEDBACK_MS);
  }, []);

  const describe = useCallback(
    (result: SaveImageResult): Feedback => {
      switch (result.status) {
        case 'saved':
          return { kind: 'ok', key: 'save.saved', params: { name: result.fileName, width: result.width, height: result.height } };
        case 'canceled':
          return { kind: 'info', key: 'save.canceled' };
        case 'busy':
          return { kind: 'info', key: 'save.busy' };
        case 'error':
          return { kind: 'error', key: 'save.failed', errorCode: result.code };
      }
    },
    [],
  );

  const onClick = async (): Promise<void> => {
    const bridge = getBridge();
    if (!bridge || busy) return;
    setBusy(true);
    show({ kind: 'info', key: 'save.saving' });
    try {
      let rect;
      if (scope === 'scientific') {
        usePlaybackStore.getState().pause();
      }
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (scope === 'scientific') {
        const box = document.querySelector('.center')?.getBoundingClientRect();
        if (!box) throw new Error('missing view');
        rect = { x: Math.ceil(box.x), y: Math.ceil(box.y), width: Math.floor(box.right) - Math.ceil(box.x), height: Math.floor(box.bottom) - Math.ceil(box.y) };
      }
      show(describe(await bridge.saveWindowImage(language, rect)));
    } catch (error) {
      logToApp('error', `saveWindowImage failed: ${String(error)}`);
      show({ kind: 'error', key: 'save.failed', errorCode: 'write-failed' });
    } finally {
      setBusy(false);
    }
  };

  const help = !available ? t('save.desktopOnly') : scope === 'application' ? t('save.help') : language === 'fa' ? 'ذخیرهٔ PNG از فضای مرکزی و کره؛ زمان متوقف می‌شود. فایل پروژه جداگانه ذخیره می‌شود.' : 'PNG of the centre workspace and sphere; pauses time. Save a project separately to reopen it.';
  return (
    <div className="save-image">
      <button type="button" className="chip image-options" data-testid="image-options" aria-label={language === 'fa' ? 'محدودهٔ تصویر' : 'Image scope'} aria-expanded={optionsOpen} disabled={busy} onClick={() => setOptionsOpen(!optionsOpen)}>▾</button>
      {optionsOpen && <SegmentedControl className="image-scope-popup" testId="image-scope" ariaLabel={language === 'fa' ? 'محدودهٔ تصویر' : 'Image scope'} value={scope} disabled={busy} options={[{ value: 'application', label: language === 'fa' ? 'کل برنامه' : 'Full app' }, { value: 'scientific', label: language === 'fa' ? 'اسکرین‌شات فضای مرکزی' : 'Centre workspace screenshot' }]} onChange={val => { setScope(val as 'application' | 'scientific'); setOptionsOpen(false); }} />}
      <button
        type="button"
        className="button button--small"
        onClick={() => void onClick()}
        disabled={!available || busy}
        title={help}
        aria-describedby="save-image-help"
        data-testid="save-image"
      >
        {scope === 'application' ? t('save.button') : language === 'fa' ? 'ذخیرهٔ اسکرین‌شات مرکزی' : 'Save workspace screenshot'}
      </button>
      <span id="save-image-help" className="visually-hidden">
        {help}
      </span>
      <span className={`save-image__status save-image__status--${feedback?.kind ?? 'none'}`} role="status" aria-live="polite" data-testid="save-status">
        {feedback ? t(feedback.key, feedback.errorCode ? { reason: t(`save.error.${feedback.errorCode}` as MessageKey) } : feedback.params) : ''}
      </span>
    </div>
  );
}
