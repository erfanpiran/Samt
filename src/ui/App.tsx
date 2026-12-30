import { useEffect, useState } from 'react';
import { SlidersHorizontal, Wrench, X } from 'lucide-react';
import { useLabStore } from '../state/labStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HeaderBar } from './components/HeaderBar';
import { InspectorPanel } from './components/InspectorPanel';
import { SceneView } from './components/SceneView';
import { TimeObserverBar } from './components/TimeObserverBar';
import { ToolsPanel } from './components/ToolsPanel';
import { GuidedLessonsPanel } from './components/GuidedLessonsPanel';
import { ImmersiveTeachingOverlay } from './components/ImmersiveTeachingOverlay';
import { OlympiadLabPanel } from './components/OlympiadLabPanel';
import { LaunchScreen } from './LaunchScreen';
import { ControlCenterDrawer } from './components/ControlCenterDrawer';
import { useLearningStore } from '../state/learningStore';
import { useI18n } from './i18n/useI18n';
import { useConstructionShortcuts } from './useConstructionShortcuts';
import { usePlaybackLoop } from './components/PlaybackControls';

function LanguageDocumentSync(): null {
  const { language, dir, t } = useI18n();
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
    document.title = t('app.title');
  }, [language, dir, t]);
  return null;
}

export function App() {
  const { language } = useI18n();
  const fa = language === 'fa';
  const panels = useLabStore((state) => state.panels);
  const layout = useLabStore(s=>s.workspaceLayout);
  const appMode = useLearningStore((s) => s.appMode);
  const [mobileSheet, setMobileSheet] = useState<'closed' | 'tools' | 'inspector'>('closed');
  const toolsVisible=panels.tools && layout!=='focus', inspectorVisible=panels.inspector && layout!=='focus';
  useConstructionShortcuts();
  usePlaybackLoop();

  useEffect(() => {
    const onOpenSheet = (event: Event) => {
      const detail = (event as CustomEvent<{ sheet?: 'tools' | 'inspector' }>).detail;
      if (detail?.sheet === 'tools' || detail?.sheet === 'inspector') {
        setMobileSheet(detail.sheet);
      }
    };
    window.addEventListener('sal:open-mobile-sheet', onOpenSheet);
    return () => window.removeEventListener('sal:open-mobile-sheet', onOpenSheet);
  }, []);

  const toolsLabel =
    appMode === 'lessons'
      ? (fa ? 'آموزش' : 'Teaching')
      : appMode === 'olympiad'
        ? (fa ? 'المپیاد' : 'Olympiad')
        : (fa ? 'ابزارها' : 'Tools');
  const controlsLabel = fa ? 'کنترل‌ها' : 'Controls';

  return (
    <ErrorBoundary>
      <LanguageDocumentSync />
      <div
        className="app"
        data-layout={layout}
        data-mode={appMode}
        data-tools={toolsVisible ? 'on' : 'off'}
        data-inspector={inspectorVisible ? 'on' : 'off'}
        data-timebar={panels.timeBar ? 'on' : 'off'}
        data-mobile-sheet={mobileSheet}
      >
        <HeaderBar />
        {appMode === 'lessons' ? <GuidedLessonsPanel /> : appMode === 'olympiad' ? <OlympiadLabPanel /> : <ToolsPanel />}
        <main className="center">
          <SceneView />
        </main>
        <InspectorPanel />
        <TimeObserverBar />
        <div className="mobile-sheet-bar" role="toolbar" aria-label={controlsLabel} data-testid="mobile-sheet-bar">
          <button
            type="button"
            className={`mobile-sheet-bar__btn${mobileSheet === 'tools' ? ' is-active' : ''}`}
            aria-expanded={mobileSheet === 'tools'}
            data-testid="mobile-tools-toggle"
            onClick={() => setMobileSheet((prev) => (prev === 'tools' ? 'closed' : 'tools'))}
          >
            <Wrench size={15} strokeWidth={1.6} aria-hidden="true" />
            <span>{toolsLabel}</span>
          </button>
          <button
            type="button"
            className={`mobile-sheet-bar__btn${mobileSheet === 'inspector' ? ' is-active' : ''}`}
            aria-expanded={mobileSheet === 'inspector'}
            data-testid="mobile-controls-toggle"
            onClick={() => setMobileSheet((prev) => (prev === 'inspector' ? 'closed' : 'inspector'))}
          >
            <SlidersHorizontal size={15} strokeWidth={1.6} aria-hidden="true" />
            <span>{controlsLabel}</span>
          </button>
        </div>
        {mobileSheet !== 'closed' && (
          <>
            <div
              className="mobile-sheet-backdrop"
              aria-hidden="true"
              onClick={() => setMobileSheet('closed')}
            />
            <button
              type="button"
              className="mobile-sheet-close"
              data-testid="mobile-sheet-close"
              aria-label={fa ? 'بستن' : 'Close'}
              title={fa ? 'بستن' : 'Close'}
              onClick={() => setMobileSheet('closed')}
            >
              <X size={16} strokeWidth={1.8} aria-hidden="true" />
              <span>{fa ? 'بستن' : 'Close'}</span>
            </button>
          </>
        )}
        <ImmersiveTeachingOverlay />
        <ControlCenterDrawer />
        <LaunchScreen onOpenAbout={() => window.dispatchEvent(new CustomEvent('sal:open-about'))} />
      </div>
    </ErrorBoundary>
  );
}
