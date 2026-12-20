import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { SCIENTIST_QUOTES, formatDeathYear, pickRandomQuoteIndex } from '../core/data/quotes';
import { AUTHOR_PROFILE } from '../shared/author';
import { useLabStore } from '../state/labStore';
import { useI18n } from './i18n/useI18n';
import { BrandMarkIcon } from './icons/astronomyIcons';

function shouldSkipViaUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('skipLaunch') === '1';
  } catch {
    return false;
  }
}

export function LaunchScreen({ onOpenAbout }: { onOpenAbout: () => void }) {
  const { language } = useI18n();
  const fa = language === 'fa';
  const showLaunchScreen = useLabStore((s) => s.showLaunchScreen);
  const setShowLaunchScreen = useLabStore((s) => s.setShowLaunchScreen);

  const [dismissed, setDismissed] = useState<boolean>(() => !showLaunchScreen || shouldSkipViaUrl());
  const [quoteIdx, setQuoteIdx] = useState<number>(() => pickRandomQuoteIndex(SCIENTIST_QUOTES.length));
  const [skipChecked, setSkipChecked] = useState<boolean>(false);

  const enter = useCallback(() => {
    setDismissed(true);
  }, []);

  const nextQuote = useCallback(() => {
    setQuoteIdx((prev) => pickRandomQuoteIndex(SCIENTIST_QUOTES.length, prev));
  }, []);

  useEffect(() => {
    if (dismissed) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (document.querySelector('dialog[open]')) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'A') return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        enter();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dismissed, enter]);

  if (dismissed || SCIENTIST_QUOTES.length === 0) return null;

  const quote = SCIENTIST_QUOTES[quoteIdx] ?? SCIENTIST_QUOTES[0]!;
  const death = formatDeathYear(quote.deathYear);

  return (
    <div
      className="launch-screen"
      role="dialog"
      aria-modal="true"
      aria-labelledby="launch-brand-heading"
      data-testid="launch-screen"
    >
      <div className="launch-screen__veil">
        <header className="launch-screen__brand">
          <BrandMarkIcon size={36} className="launch-screen__mark" />
          <h1 id="launch-brand-heading" className="launch-screen__wordmark">
            {`${AUTHOR_PROFILE.appNameEn} · ${AUTHOR_PROFILE.appNameFa}`}
          </h1>
        </header>

        <figure className="launch-screen__quote" data-testid="launch-quote" data-quote-id={quote.id}>
          <blockquote className="launch-screen__quote-en" lang="en" dir="ltr">
            “{quote.text.en}”
          </blockquote>
          <blockquote className="launch-screen__quote-fa" lang="fa" dir="rtl">
            «{quote.text.fa}»
          </blockquote>
          <div className="launch-screen__rule" aria-hidden="true" />
          <figcaption className="launch-screen__author" data-testid="launch-quote-author">
            <span lang="en" dir="ltr">
              {quote.author.en} · <span className="num">{death.en}</span>
            </span>
            <span className="launch-screen__sep" aria-hidden="true">·</span>
            <span lang="fa" dir="rtl">
              {quote.author.fa} · <span>{death.fa}</span>
            </span>
          </figcaption>
        </figure>

        <div className="launch-screen__actions">
          <button
            type="button"
            className="launch-screen__action launch-screen__action--primary"
            data-testid="launch-enter"
            onClick={enter}
          >
            {fa ? 'ورود به سمت' : 'Enter SAMT'}
          </button>
          <button
            type="button"
            className="launch-screen__action"
            data-testid="launch-about"
            onClick={onOpenAbout}
          >
            {fa ? 'درباره' : 'About'}
          </button>
          <button
            type="button"
            className="launch-screen__action launch-screen__action--icon"
            data-testid="launch-next-quote"
            aria-label={fa ? 'نقل‌قول دیگر' : 'Another quote'}
            title={fa ? 'نقل‌قول دیگر' : 'Another quote'}
            onClick={nextQuote}
          >
            <RefreshCw size={14} strokeWidth={1.6} aria-hidden="true" />
          </button>
        </div>

        <label className="launch-screen__skip">
          <input
            type="checkbox"
            data-testid="launch-skip-toggle"
            checked={skipChecked}
            onChange={(e) => {
              const checked = e.target.checked;
              setSkipChecked(checked);
              setShowLaunchScreen(!checked);
            }}
          />
          <span>{fa ? 'عدم نمایش در شروع' : 'Skip on startup'}</span>
        </label>
      </div>
    </div>
  );
}
