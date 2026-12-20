import { useMemo, useRef } from 'react';
import { Activity, BookOpen, ChevronLeft, ChevronRight, Layers, RotateCw, Triangle } from 'lucide-react';
import { EdgeSectionRail, type EdgeRailSection } from '../EdgeSectionRail';
import { TEACHING_TOPICS, useLearningStore } from '../../state/learningStore';
import { useI18n } from '../i18n/useI18n';
import { PanelResize } from './PanelResize';
import { ProofReader } from './ProofReader';
import { LessonLiveLab } from './LessonLiveLab';
import { SmartTriangleDiagram } from './SmartTriangleDiagram';

/**
 * Reworked Teaching Panel (Stage P25 Part 2):
 * Opens directly into the 8 Fundamental Standalone Topics (no "Lesson Plan" tab).
 * Provides deterministic Previous/Next navigation for both Topics and derivation steps.
 */
export function GuidedLessonsPanel() {
  const { t, language } = useI18n();
  const fa = language === 'fa';
  const activeTopicId = useLearningStore((s) => s.activeTopicId);
  const activeTopicStepIndex = useLearningStore((s) => s.activeTopicStepIndex);
  const hasCheckpoint = useLearningStore((s) => s.checkpoint !== null);
  const actions = useLearningStore.getState;

  const topicIdx = Math.max(0, TEACHING_TOPICS.findIndex((item) => item.id === activeTopicId));
  const topic = TEACHING_TOPICS[topicIdx] ?? TEACHING_TOPICS[0]!;
  const stepIdx = Math.max(0, Math.min(activeTopicStepIndex, topic.steps.length - 1));
  const step = topic.steps[stepIdx]!;

  const goTopic = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(TEACHING_TOPICS.length - 1, nextIdx));
    const target = TEACHING_TOPICS[clamped];
    if (target) actions().selectTopic(target.id, 0);
  };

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
    <aside ref={panelRef} className="panel panel--tools learning-panel" aria-labelledby="lessons-panel-title" data-testid="guided-lessons-panel">
      <EdgeSectionRail containerRef={panelRef} sections={railSections} ariaLabel={fa ? 'پرش سریع به بخش‌های آموزش' : 'Jump to teaching section'} testId="teaching-section-rail" />
      <div className="learning-panel__head" data-rail-section="topics">
        <h2 id="lessons-panel-title">{fa ? 'آموزش و اثبات‌ها' : 'Teaching & Proofs'}</h2>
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

      {/* Topic pills 1..8 */}
      <div className="lesson-pills" role="list" aria-label={fa ? 'مباحث آموزشی' : 'Teaching topics'}>
        {TEACHING_TOPICS.map((item, idx) => {
          const active = item.id === topic.id;
          return (
            <button
              key={item.id}
              type="button"
              role="listitem"
              className={`lesson-pill${active ? ' is-active' : ''}`}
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

      <section className="learning-card" data-testid="lesson-active-step" data-rail-section="diagram">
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

        {step.smartDiagramStep !== undefined && <SmartTriangleDiagram activeStep={step.smartDiagramStep} />}

        <h3>{step.title[language]}</h3>

        <div data-rail-section="proof"><ProofReader formula={step.formula} body={step.body[language]} proofSteps={step.proofSteps} /></div>
        <div data-rail-section="live"><LessonLiveLab topicId={topic.id} /></div>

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
