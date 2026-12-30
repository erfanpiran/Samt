import { useEffect, useState } from 'react';
import { Maximize2, Minimize2, Search, SlidersHorizontal } from 'lucide-react';
import { TaskMenu, ThemeSwitch } from './TaskMenu';
import { AboutDialog } from './AboutDialog';
import { useLabStore } from '../../state/labStore';
import { useI18n } from '../i18n/useI18n';
import type { Language } from '../i18n/messages';
import { ProjectMenu } from './ProjectMenu';
import { BrandMarkIcon } from '../icons/astronomyIcons';

const LOCKED_LANGUAGE_ORDER: readonly Language[] = ['en', 'fa'];
const LANGUAGE_NAMES: Readonly<Record<Language, string>> = { fa: 'فارسی', en: 'English' };

export function HeaderBar() {
  const { t, language, dir } = useI18n();
  const fa = language === 'fa';
  const setLanguage = useLabStore((state) => state.setLanguage);
  const workspaceLayout = useLabStore((state) => state.workspaceLayout);
  const setWorkspaceLayout = useLabStore((state) => state.setWorkspaceLayout);
  const controlCenterOpen = useLabStore((state) => state.controlCenterOpen);
  const setControlCenterOpen = useLabStore((state) => state.setControlCenterOpen);
  const [aboutOpen, setAboutOpen] = useState(false);

  useEffect(() => {
    const onOpen = () => setAboutOpen(true);
    window.addEventListener('sal:open-about', onOpen);
    return () => window.removeEventListener('sal:open-about', onOpen);
  }, []);

  const aboutLabel = fa
    ? 'دربارهٔ سمت — ابزار مدل‌سازی نجوم کروی'
    : 'About SAMT — Spherical Astronomy Modeling Toolkit';

  return (
    <header className="header">
      <div className="header__top" dir="ltr">
        <div className="header__title" dir={dir}>
          <button
            type="button"
            className="header__brand-trigger"
            data-testid="about-open"
            aria-label={aboutLabel}
            title={aboutLabel}
            onClick={() => setAboutOpen(true)}
          >
            <BrandMarkIcon size={24} className="header__brand-mark" />
            <h1>{t('app.title')}</h1>
          </button>
          <p className="app-subtitle">{t('app.subtitle')}</p>
        </div>

        {/* Direction-locked persistent utility bar: switching EN ↔ FA never mirrors or jumps these controls. */}
        <div
          className="utility-bar"
          dir="ltr"
          role="toolbar"
          aria-label={fa ? 'نوار ابزار سراسری' : 'Global utilities'}
          data-testid="utility-bar"
        >
          <button
            type="button"
            className="button button--small utility-bar__btn"
            data-testid="command-open"
            aria-label={fa ? 'جست‌وجوی فرمان' : 'Commands'}
            title={fa ? 'جست‌وجوی فرمان (Ctrl+K)' : 'Commands (Ctrl+K)'}
            onClick={() => window.dispatchEvent(new CustomEvent('sal:open-commands'))}
          >
            <Search size={14} strokeWidth={1.6} aria-hidden="true" />
            <span className="btn-label">{fa ? 'جست‌وجو' : 'Search'}</span>
            <kbd>Ctrl K</kbd>
          </button>

          <button
            type="button"
            className="button button--small utility-bar__btn"
            data-testid="control-center-open"
            aria-pressed={controlCenterOpen}
            aria-label={fa ? 'پنل کنترل جامع' : 'Master Control Panel'}
            title={fa ? 'پنل کنترل جامع (تنظیمات، خطوط، دوربین، خروجی)' : 'Master Control Panel (Settings, Guides, Camera, Export)'}
            onClick={() => setControlCenterOpen(!controlCenterOpen)}
          >
            <SlidersHorizontal size={14} strokeWidth={1.7} aria-hidden="true" />
            <span className="btn-label">{fa ? 'کنترل' : 'Controls'}</span>
          </button>

          <button
            type="button"
            className="button button--small utility-bar__btn"
            data-testid="header-focus-toggle"
            aria-pressed={workspaceLayout === 'focus'}
            aria-label={fa ? 'تمام‌صفحه' : 'Full Screen'}
            title={fa ? 'تمام‌صفحه (F)' : 'Full Screen (F)'}
            onClick={() => setWorkspaceLayout(workspaceLayout === 'focus' ? 'standard' : 'focus')}
          >
            {workspaceLayout === 'focus' ? (
              <Minimize2 size={14} strokeWidth={1.6} aria-hidden="true" />
            ) : (
              <Maximize2 size={14} strokeWidth={1.6} aria-hidden="true" />
            )}
            <span className="btn-label">{fa ? 'تمام‌صفحه' : 'Full Screen'}</span>
          </button>

          <ThemeSwitch />

          <div className="control-group utility-bar__lang" role="group" aria-label={t('header.language')} dir="ltr">
            {LOCKED_LANGUAGE_ORDER.map((code) => (
              <button
                key={code}
                type="button"
                className="chip"
                lang={code}
                aria-pressed={language === code}
                onClick={() => setLanguage(code)}
              >
                {LANGUAGE_NAMES[code]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="header__controls header__controls--lean">
        <TaskMenu />
        <ProjectMenu />
      </div>
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </header>
  );
}
