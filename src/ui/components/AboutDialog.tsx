import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Mail, Send, X } from 'lucide-react';
import { getBridge } from '../bridge';
import { AUTHOR_PROFILE } from '../../shared/author';
import type { AllowedExternalUrl } from '../../shared/bridge';
import { useI18n } from '../i18n/useI18n';
import { BrandMarkIcon } from '../icons/astronomyIcons';

export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { language } = useI18n();
  const fa = language === 'fa';
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [version, setVersion] = useState<string>(__APP_VERSION__);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const bridge = getBridge();
    if (!bridge) return;
    let cancelled = false;
    bridge
      .getAppInfo()
      .then((info) => {
        if (!cancelled && info.version) setVersion(info.version);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open]);

  const openContact = async (url: AllowedExternalUrl): Promise<void> => {
    const bridge = getBridge();
    if (bridge?.openExternal) {
      await bridge.openExternal(url).catch(() => false);
      return;
    }
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  if (!open) return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      className="about-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-dialog-title"
      data-testid="about-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <button
        type="button"
        className="icon-button about-dialog__close"
        data-testid="about-close"
        aria-label={fa ? 'بستن' : 'Close'}
        title={fa ? 'بستن' : 'Close'}
        onClick={onClose}
      >
        <X size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>

      <div className="about-dialog__emblem" aria-hidden="true">
        <BrandMarkIcon size={44} />
      </div>

      <h2 id="about-dialog-title" className="about-dialog__title" data-testid="about-brand-title">
        {`${AUTHOR_PROFILE.appNameEn} · ${AUTHOR_PROFILE.appNameFa}`}
      </h2>

      <span className="about-dialog__version num" dir="ltr" data-testid="about-version">
        v{version}
      </span>

      <p className="about-dialog__subtitle">
        {fa ? AUTHOR_PROFILE.subtitleFa : AUTHOR_PROFILE.subtitleEn}
      </p>

      <p className="about-dialog__attribution" data-testid="about-attribution">
        {fa ? `ساخته شده توسط ${AUTHOR_PROFILE.nameFa}` : `Created by ${AUTHOR_PROFILE.nameEn}`}
      </p>

      <div className="about-dialog__links" role="group" aria-label={fa ? 'پیوندها' : 'Links'}>
        <a
          href={AUTHOR_PROFILE.githubUrl}
          className="about-dialog__link"
          data-testid="about-contact-github"
          onClick={(e) => {
            e.preventDefault();
            void openContact(AUTHOR_PROFILE.githubUrl);
          }}
        >
          <ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" />
          <span dir="ltr">{AUTHOR_PROFILE.githubLabel}</span>
        </a>

        <a
          href={AUTHOR_PROFILE.telegramUrl}
          className="about-dialog__link"
          data-testid="about-contact-telegram"
          onClick={(e) => {
            e.preventDefault();
            void openContact(AUTHOR_PROFILE.telegramUrl);
          }}
        >
          <Send size={13} strokeWidth={1.75} aria-hidden="true" />
          <span className="num" dir="ltr">{AUTHOR_PROFILE.telegramHandle}</span>
        </a>

        <a
          href={`mailto:${AUTHOR_PROFILE.email}`}
          className="about-dialog__link"
          data-testid="about-contact-email"
          onClick={(e) => {
            e.preventDefault();
            void openContact(`mailto:${AUTHOR_PROFILE.email}`);
          }}
        >
          <Mail size={13} strokeWidth={1.75} aria-hidden="true" />
          <span className="num" dir="ltr">{AUTHOR_PROFILE.email}</span>
        </a>
      </div>
    </dialog>,
    document.body,
  );
}
