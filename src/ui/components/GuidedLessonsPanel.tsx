import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Globe2,
  Layers,
  Map,
  Orbit,
  Play,
  RotateCw,
  Sun,
  Triangle,
} from 'lucide-react';
import { EdgeSectionRail, type EdgeRailSection } from '../EdgeSectionRail';
import { loadCatalogPreset } from '../../state/presetStore';
import { useLabStore } from '../../state/labStore';
import { TEACHING_TOPICS, useLearningStore } from '../../state/learningStore';
import type { TeachingTopic } from '../../core/problems/teachingTopics';
import { useI18n } from '../i18n/useI18n';
import { PanelResize } from './PanelResize';
import { ProofReader } from './ProofReader';
import { LessonLiveLab } from './LessonLiveLab';
import { SmartTriangleDiagram } from './SmartTriangleDiagram';

const READ_KEY = 'sal.lessonsRead.v1';

function loadReadIds(): string[] {
  try {
    const raw = localStorage.getItem(READ_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function topicIcon(topicId: string) {
  if (topicId.includes('proj')) return Map;
  if (topicId.includes('gnomon') || topicId.includes('sundial')) return Sun;
  if (topicId.includes('sat') || topicId.includes('kepler')) return Orbit;
  if (topicId.includes('area') || topicId.includes('polar') || topicId.includes('trig')) return Triangle;
  if (topicId.includes('zenith')) return RotateCw;
  if (topicId.includes('pzx') || topicId.includes('ecliptic') || topicId.includes('vector')) return Compass;
  return Globe2;
}

function defaultLiveAction(topic: TeachingTopic) {
  if (topic.liveAction) return topic.liveAction;
  const view = topic.steps[0]?.view ?? 'sphere';
  const labels = {
    sphere: { en: 'Try Live on 3D Sphere', fa: 'آزمایش زنده روی کره سه‌بعدی' },
    map: { en: 'Open Projections Studio', fa: 'بازکردن استودیوی تسطیح' },
    observer: { en: 'Open Observer View', fa: 'بازکردن نمای ناظر' },
    gnomon: { en: 'Open 3D Sundial', fa: 'بازکردن شاخص سه‌بعدی' },
    satellites: { en: 'Open Satellites Studio', fa: 'بازکردن استودیوی ماهواره‌ها' },
    experiments: { en: 'Open Experiments Lab', fa: 'بازکردن آزمایشگاه' },
    eclipses: { en: 'Open Eclipse Simulator', fa: 'بازکردن شبیه‌ساز گرفت' },
  } as const;
  return { view: view === 'eclipses' ? 'experiments' : view, label: labels[view] };
}

/**
 * SAMT v1.1 Stage 8 — Studio-grade Teaching & Proofs Panel (14 Bilingual Topics):
 * - Crisp Lucide topic icons, difficulty & duration badges, persisted reading progress bar.
 * - Clean Greek/math typography via ProofReader + one-click "Try Live in SAMT" launches.
 * - Preserves all Stage P25–P28 `data-testid` selectors.
 */
export function GuidedLessonsPanel() {
  const { t, language } = useI18n();
  const fa = language === 'fa';
  const activeTopicId = useLearningStore((s) => s.activeTopicId);
  const activeTopicStepIndex = useLearningStore((s) => s.activeTopicStepIndex);
  const hasCheckpoint = useLearningStore((s) => s.checkpoint !== null);
  const actions = useLearningStore.getState;

  const [readIds, setReadIds] = useState<string[]>(() => loadReadIds());

  const topicIdx = Math.max(0, TEACHING_TOPICS.findIndex((item) => item.id === activeTopicId));
  const topic = TEACHING_TOPICS[topicIdx] ?? TEACHING_TOPICS[0]!;
  const stepIdx = Math.max(0, Math.min(activeTopicStepIndex, topic.steps.length - 1));
  const step = topic.steps[stepIdx]!;

  useEffect(() => {
    setReadIds((prev) => {
      if (prev.includes(topic.id)) return prev;
      const next = [...prev, topic.id];
      try {
        localStorage.setItem(READ_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, [topic.id]);

  const goTopic = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(TEACHING_TOPICS.length - 1, nextIdx));
    const target = TEACHING_TOPICS[clamped];
    if (target) actions().selectTopic(target.id, 0);
  };

  const launchLive = () => {
    const live = defaultLiveAction(topic);
    if ('presetId' in live && live.presetId === 'octant') {
      loadCatalogPreset('octant');
      useLabStore.getState().setStageView('sphere');
      return;
    }
    if ('presetId' in live && live.presetId === 'great-vs-small') {
      loadCatalogPreset('great-vs-small');
      useLabStore.getState().setStageView('sphere');
      return;
    }
    useLabStore.getState().setStageView(live.view);
  };

  const readPct = Math.round((readIds.filter((id) => TEACHING_TOPICS.some((tp) => tp.id === id)).length / TEACHING_TOPICS.length) * 100);
  const diff = topic.difficulty ?? (topicIdx < 3 ? 'foundation' : topicIdx < 7 ? 'intermediate' : 'advanced');
  const diffLabel =
    diff === 'foundation'
      ? fa ? 'پایه' : 'Foundation'
      : diff === 'intermediate'
        ? fa ? 'میانی' : 'Intermediate'
        : fa ? 'پیشرفته' : 'Advanced';
  const durationMin = topic.durationMin ?? 7;
  const TopicIcon = topicIcon(topic.id);
  const liveMeta = defaultLiveAction(topic);

  const panelRef = useRef<HTMLElement>(null);
  const railSections = useMemo<readonly EdgeRailSection[]>(
    () => [
      { id: 'topics', label: fa ? 'مباحث' : 'Topics', icon: <Layers size={13} strokeWidth={1.6} /> },
      { id: 'diagram', label: fa ? 'شکل و فرمول' : 'Diagram', icon: <Triangle size={13} strokeWidth={1.6} /> },
      { id: 'proof', label: fa ? 'اثبات' : 'Proof', icon: <BookOpen size={13} strokeWidth={1.6} /> },
      { id: 'live', label: fa ? 'بررسی زنده' : 'Live Lab', icon: <Activity size={13} strokeWidth={1.6} /> },
    ],
    [fa],
  );

  return (
    <aside ref={panelRef} className="panel panel--tools learning-panel lesson-studio" aria-labelledby="lessons-panel-title" data-testid="guided-lessons-panel">
      <EdgeSectionRail containerRef={panelRef} sections={railSections} ariaLabel={fa ? 'پرش سریع به بخش‌های آموزش' : 'Jump to teaching section'} testId="teaching-section-rail" />
      <div className="learning-panel__head" data-rail-section="topics">
        <h2 id="lessons-panel-title">{fa ? 'درس‌ها و اثبات‌ها' : 'Lessons & Proofs'}</h2>
        {hasCheckpoint && (
          <button
            type="button"
            className="button button--small"
            data-testid="learning-restore"
            title={t('learning.restoreScene')}
            onClick={() => actions().restorePreLearningScene()}
          >
            {t('learning.restoreScene')}
          </button>
        )}
      </div>

      {/* Reading progress indicator */}
      <div className="studio-progress" data-testid="lessons-progress">
        <div className="studio-progress__head">
          <span>{fa ? 'پیشرفت مطالعه' : 'Reading progress'}</span>
          <span className="num" dir="ltr">{`${readIds.filter((id) => TEACHING_TOPICS.some((tp) => tp.id === id)).length} / ${TEACHING_TOPICS.length} (${readPct}%)`}</span>
        </div>
        <div className="studio-progress__track" aria-hidden="true">
          <div className="studio-progress__fill" style={{ width: `${readPct}%` }} />
        </div>
      </div>

      {/* Topic pills 1..12 with Lucide read indicator */}
      <div className="lesson-pills lesson-pills--studio" role="list" aria-label={fa ? 'مباحث آموزشی' : 'Teaching topics'}>
        {TEACHING_TOPICS.map((item, idx) => {
          const active = item.id === topic.id;
          const isRead = readIds.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              role="listitem"
              className={`lesson-pill${active ? ' is-active' : ''}${isRead ? ' is-read' : ''}`}
              aria-current={active ? 'step' : undefined}
              title={item.title[language]}
              aria-label={item.title[language]}
              data-testid={`topic-item-${idx + 1}`}
              onClick={() => actions().selectTopic(item.id, 0)}
            >
              <span className="num" dir="ltr">{idx + 1}</span>
            </button>
          );
        })}
      </div>

      {/* Topic Previous / Next stepper */}
      <div className="topic-stepper">
        <button
          type="button"
          className="button button--small"
          disabled={topicIdx <= 0}
          data-testid="topic-prev"
          aria-label={t('learning.prevStep')}
          onClick={() => goTopic(topicIdx - 1)}
        >
          {fa ? <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" /> : <ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" />}
          <span>{fa ? 'قبلی' : 'Prev'}</span>
        </button>
        <span className="topic-stepper__label num" dir="ltr" data-testid="topic-counter">
          {`${topicIdx + 1} / ${TEACHING_TOPICS.length}`}
        </span>
        <button
          type="button"
          className="button button--small"
          disabled={topicIdx >= TEACHING_TOPICS.length - 1}
          data-testid="topic-next"
          aria-label={t('learning.nextStep')}
          onClick={() => goTopic(topicIdx + 1)}
        >
          <span>{fa ? 'بعدی' : 'Next'}</span>
          {fa ? <ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" /> : <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />}
        </button>
      </div>

      <section className="learning-card lesson-studio__card" data-testid="lesson-active-step" data-rail-section="diagram">
        <div className="lesson-studio__meta">
          <span className="lesson-studio__icon" aria-hidden="true"><TopicIcon size={14} /></span>
          <span className={`oly-diff-badge oly-diff-badge--${diff}`}>{diffLabel}</span>
          <span className="lesson-studio__dur num" dir="ltr">
            <Clock size={11} aria-hidden="true" />
            {`${durationMin} min`}
          </span>
          {readIds.includes(topic.id) && (
            <span className="lesson-studio__read" title={fa ? 'مطالعه شده' : 'Viewed'}>
              <CheckCircle2 size={13} aria-hidden="true" />
            </span>
          )}
        </div>

        <div className="learning-panel__head">
          <strong data-testid="active-topic-title">{topic.title[language]}</strong>
          {topic.steps.length > 1 && (
            <div className="lesson-dots" role="group" aria-label={topic.title[language]}>
              {topic.steps.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  className={`lesson-dot${idx === stepIdx ? ' is-active' : ''}`}
                  aria-current={idx === stepIdx ? 'step' : undefined}
                  aria-label={s.title[language]}
                  title={s.title[language]}
                  data-testid={`lesson-dot-${idx}`}
                  onClick={() => actions().setTopicStep(idx)}
                />
              ))}
            </div>
          )}
        </div>

        <p className="lesson-studio__subtitle">{topic.subtitle[language]}</p>

        {step.smartDiagramStep !== undefined && <SmartTriangleDiagram activeStep={step.smartDiagramStep} />}

        <h3>{step.title[language]}</h3>

        <div data-rail-section="proof"><ProofReader formula={step.formula} body={step.body[language]} proofSteps={step.proofSteps} /></div>
        <div data-rail-section="live"><LessonLiveLab topicId={topic.id} /></div>

        {/* One-click "Try Live in SAMT" action */}
        <button
          type="button"
          className="button button--small lesson-try-live"
          data-testid="lesson-try-live"
          onClick={launchLive}
        >
          <Play size={13} aria-hidden="true" />
          <span>{liveMeta.label[language]}</span>
        </button>

        <div className="learning-nav">
          <button
            type="button"
            className="button button--small"
            disabled={stepIdx <= 0}
            data-testid="lesson-prev"
            onClick={() => actions().setTopicStep(stepIdx - 1)}
          >
            {fa ? <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" /> : <ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" />}
            <span>{t('learning.prevStep')}</span>
          </button>
          <button
            type="button"
            className="button button--small"
            data-testid="topic-replay"
            onClick={() => actions().replayTeachingAnimation()}
          >
            <RotateCw size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>{fa ? 'بازپخش' : 'Replay'}</span>
          </button>
          <button
            type="button"
            className="button button--small"
            disabled={stepIdx >= topic.steps.length - 1}
            data-testid="lesson-next"
            onClick={() => actions().setTopicStep(stepIdx + 1)}
          >
            <span>{t('learning.nextStep')}</span>
            {fa ? <ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" /> : <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />}
          </button>
        </div>

        <button
          type="button"
          className="button button--small button--primary"
          data-testid="topic-enter-immersive"
          onClick={() => actions().acceptImmersive(false)}
        >
          {fa ? 'بازکردن نمای تمام‌صفحه' : 'Fullscreen Proof Reader'}
        </button>
      </section>
      <PanelResize panel="tools" />
    </aside>
  );
}
