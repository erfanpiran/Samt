import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { TaskMenu, AppearanceSwitch } from './TaskMenu';
import { AboutDialog } from './AboutDialog';
import { useLabStore } from '../../state/labStore';
import { useI18n } from '../i18n/useI18n';
import { LANGUAGES, type Language } from '../i18n/messages';
import { SaveImageButton } from './SaveImageButton';
import { ProjectMenu } from './ProjectMenu';
import { SceneExportPanel } from './SceneExportPanel';
import { sphereSceneRegistry } from '../sceneRegistry';
import { WorkspacePanel } from './WorkspacePanel';
import { BrandMarkIcon } from '../icons/astronomyIcons';

const LANGUAGE_NAMES: Readonly<Record<Language, string>> = { fa: 'فارسی', en: 'English' };

export function HeaderBar() {
  const { t, language } = useI18n();
  const setLanguage = useLabStore((state) => state.setLanguage);
  const [aboutOpen, setAboutOpen] = useState(false);

  useEffect(() => {
    const onOpen = () => setAboutOpen(true);
    window.addEventListener('sal:open-about', onOpen);
    return () => window.removeEventListener('sal:open-about', onOpen);
  }, []);

  return (
    <header className="header">
      <div className="header__title">
        <button
          type="button"
          className="header__brand-trigger"
          data-testid="about-open"
          title={language === 'fa' ? 'دربارهٔ سمت — ابزار مدل‌سازی نجوم کروی' : 'About SAMT — Spherical Astronomy Modeling Toolkit'}
          onClick={() => setAboutOpen(true)}
        >
          <BrandMarkIcon size={24} className="header__brand-mark" />
          <h1>{t('app.title')}</h1>
        </button>
        <p className="app-subtitle">{t('app.subtitle')}</p>
      </div>

      <div className="header__controls">
        <ProjectMenu />
        <WorkspacePanel />
        <AppearanceSwitch />
        <SaveImageButton />
        <SceneExportPanel capture={() => { if (!sphereSceneRegistry.scene) throw new Error('scene unavailable'); return sphereSceneRegistry.scene.createExportSnapshot(); }} />
        <button
          type="button"
          className="button button--small header__about-btn"
          data-testid="header-about-btn"
          aria-label={language === 'fa' ? 'درباره' : 'About'}
          title={language === 'fa' ? 'دربارهٔ سمت' : 'About SAMT'}
          onClick={() => setAboutOpen(true)}
        >
          <Info size={14} strokeWidth={1.6} aria-hidden="true" />
          <span className="btn-label">{language === 'fa' ? 'درباره' : 'About'}</span>
        </button>

        <div className="control-group" role="group" aria-label={t('header.language')}>
          {LANGUAGES.map((code) => (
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
      <TaskMenu />
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </header>
  );
}
