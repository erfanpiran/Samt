import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, ExternalLink, Mail, Send, X } from 'lucide-react';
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
  const [copiedKey, setCopiedKey] = useState<'github' | 'telegram' | 'email' | null>(null);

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

  const copyContact = async (key: 'github' | 'telegram' | 'email', value: string): Promise<void> => {
    try {
      await navigator.clipboard?.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors when restricted
    }
  };

  const openContact = async (url: AllowedExternalUrl, fallbackKey: 'github' | 'telegram' | 'email', copyValue: string): Promise<void> => {
    const bridge = getBridge();
    if (bridge?.openExternal) {
      const ok = await bridge.openExternal(url).catch(() => false);
      if (ok) return;
    } else if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    await copyContact(fallbackKey, copyValue);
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
        <div className="about-dialog__link-row">
          <button
            type="button"
            className="about-dialog__link"
            data-testid="about-contact-github"
            onClick={() => void openContact(AUTHOR_PROFILE.githubUrl, 'github', AUTHOR_PROFILE.githubUrl)}
          >
            <ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" />
            <span dir="ltr">{AUTHOR_PROFILE.githubLabel}</span>
          </button>
          <button
            type="button"
            className="icon-button about-dialog__copy-btn"
            data-testid="about-copy-github"
            aria-label={fa ? 'کپی نشانی گیت‌هاب' : 'Copy GitHub URL'}
            title={fa ? 'کپی نشانی گیت‌هاب' : 'Copy GitHub URL'}
            onClick={() => void copyContact('github', AUTHOR_PROFILE.githubUrl)}
          >
            {copiedKey === 'github' ? <Check size={12} strokeWidth={1.75} aria-hidden="true" /> : <Copy size={12} strokeWidth={1.75} aria-hidden="true" />}
          </button>
        </div>

        <div className="about-dialog__link-row">
          <button
            type="button"
            className="about-dialog__link"
            data-testid="about-contact-telegram"
            onClick={() => void openContact(AUTHOR_PROFILE.telegramUrl, 'telegram', AUTHOR_PROFILE.telegramHandle)}
          >
            <Send size={13} strokeWidth={1.75} aria-hidden="true" />
            <span className="num" dir="ltr">{AUTHOR_PROFILE.telegramHandle}</span>
          </button>
          <button
            type="button"
            className="icon-button about-dialog__copy-btn"
            data-testid="about-copy-telegram"
            aria-label={fa ? 'کپی شناسهٔ تلگرام' : 'Copy Telegram handle'}
            title={fa ? 'کپی شناسهٔ تلگرام' : 'Copy Telegram handle'}
            onClick={() => void copyContact('telegram', AUTHOR_PROFILE.telegramHandle)}
          >
            {copiedKey === 'telegram' ? <Check size={12} strokeWidth={1.75} aria-hidden="true" /> : <Copy size={12} strokeWidth={1.75} aria-hidden="true" />}
          </button>
        </div>

        <div className="about-dialog__link-row">
          <button
            type="button"
            className="about-dialog__link"
            data-testid="about-contact-email"
            onClick={() => void openContact(`mailto:${AUTHOR_PROFILE.email}`, 'email', AUTHOR_PROFILE.email)}
          >
            <Mail size={13} strokeWidth={1.75} aria-hidden="true" />
            <span className="num" dir="ltr">{AUTHOR_PROFILE.email}</span>
          </button>
          <button
            type="button"
            className="icon-button about-dialog__copy-btn"
            data-testid="about-copy-email"
            aria-label={fa ? 'کپی نشانی ایمیل' : 'Copy email address'}
            title={fa ? 'کپی نشانی ایمیل' : 'Copy email address'}
            onClick={() => void copyContact('email', AUTHOR_PROFILE.email)}
          >
            {copiedKey === 'email' ? <Check size={12} strokeWidth={1.75} aria-hidden="true" /> : <Copy size={12} strokeWidth={1.75} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {copiedKey && (
        <p className="about-dialog__copied" role="status" data-testid="about-copied-status">
          {fa ? 'کپی شد' : 'Copied'}
        </p>
      )}
    </dialog>,
    document.body,
  );
}
