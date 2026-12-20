import { AUTHOR_PROFILE } from '../shared/author';
import { useI18n } from './i18n/useI18n';

export function CanvasWatermark() {
  const { language } = useI18n();
  const fa = language === 'fa';

  return (
    <button
      type="button"
      className="canvas-watermark"
      data-testid="canvas-watermark"
      dir={fa ? 'rtl' : 'ltr'}
      aria-label={fa ? 'دربارهٔ سمت' : 'About SAMT'}
      title={fa ? 'دربارهٔ سمت' : 'About SAMT'}
      onClick={() => window.dispatchEvent(new CustomEvent('sal:open-about'))}
    >
      {fa ? `${AUTHOR_PROFILE.appNameFa} · ${AUTHOR_PROFILE.nameFa}` : 'SAMT · Erfan Piran'}
    </button>
  );
}
