import { useEffect } from 'react';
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
  const panels = useLabStore((state) => state.panels);
  const layout = useLabStore(s=>s.workspaceLayout);
  const ratio = useLabStore(s=>s.workspaceRatio);
  const appMode = useLearningStore((s) => s.appMode);
  const toolsVisible=panels.tools && layout!=='focus', inspectorVisible=panels.inspector && layout!=='focus';
  useConstructionShortcuts();
  usePlaybackLoop();
  return (
    <ErrorBoundary>
      <LanguageDocumentSync />
      <div
        className="app"
        data-layout={layout}
        data-mode={appMode}
        data-ratio={ratio}
        data-tools={toolsVisible ? 'on' : 'off'}
        data-inspector={inspectorVisible ? 'on' : 'off'}
        data-timebar={panels.timeBar ? 'on' : 'off'}
      >
        <HeaderBar />
        {appMode === 'lessons' ? <GuidedLessonsPanel /> : appMode === 'olympiad' ? <OlympiadLabPanel /> : <ToolsPanel />}
        <main className="center">
          <SceneView />
        </main>
        <InspectorPanel />
        <TimeObserverBar />
        <ImmersiveTeachingOverlay />
        <LaunchScreen onOpenAbout={() => window.dispatchEvent(new CustomEvent('sal:open-about'))} />
      </div>
    </ErrorBoundary>
  );
}
