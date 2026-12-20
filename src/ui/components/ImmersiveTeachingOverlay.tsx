import { ChevronLeft, ChevronRight, RotateCw, X } from 'lucide-react';
import { TEACHING_TOPICS, useLearningStore } from '../../state/learningStore';
import { useI18n } from '../i18n/useI18n';
import { ProofReader } from './ProofReader';
import { SmartTriangleDiagram } from './SmartTriangleDiagram';

/**
 * Stage P24.5 Immersive Teaching Mode:
 * - Non-blocking opt-in prompt card when entering Lessons with `immersiveTeaching === 'ask'`.
 * - Translucent monochrome corner narration card in fullscreen focus mode, synchronized with
 *   explicit `visibleGuides` isolation masks and pedagogical `850–950 ms` arc draw-ins.
 */
export function ImmersiveTeachingOverlay() {
  const { language } = useI18n();
  const fa = language === 'fa';
  const appMode = useLearningStore((s) => s.appMode);
  const promptOpen = useLearningStore((s) => s.immersivePromptOpen);
  const active = useLearningStore((s) => s.immersiveActive);
  const activeTopicId = useLearningStore((s) => s.activeTopicId);
  const activeTopicStepIndex = useLearningStore((s) => s.activeTopicStepIndex);
  const replaySeq = useLearningStore((s) => s.teachingReplaySeq);
  const actions = useLearningStore.getState;

  if (appMode !== 'lessons') return null;

  if (promptOpen && !active) {
    return (
      <div
        className="immersive-prompt"
        role="region"
        aria-label={fa ? 'حالت آموزش تمام‌صفحه' : 'Immersive Teaching Mode'}
        data-testid="immersive-teaching-prompt"
      >
        <p className="immersive-prompt__text">
          {fa
            ? 'حالت آموزش تمام‌صفحه فعال شود؟ برنامه به نمای تمام‌صفحه می‌رود و تنها نمودار و توضیحات همان مبحث نمایش داده می‌شود.'
            : 'Enable Immersive Teaching Mode? Switches to fullscreen with only the active diagram and guided notes.'}
        </p>
        <div className="immersive-prompt__actions">
          <button
            type="button"
            className="button button--small button--primary"
            data-testid="immersive-yes"
            onClick={() => actions().acceptImmersive(false)}
          >
            {fa ? 'بله، این بار' : 'Yes, this time'}
          </button>
          <button
            type="button"
            className="button button--small"
            data-testid="immersive-always"
            onClick={() => actions().acceptImmersive(true)}
          >
            {fa ? 'همیشه فعال' : 'Always enable'}
          </button>
          <button
            type="button"
            className="button button--small"
            data-testid="immersive-keep"
            onClick={() => actions().declineImmersive()}
          >
            {fa ? 'نمای عادی بماند' : 'Keep normal workspace'}
          </button>
        </div>
      </div>
    );
  }

  if (!active) return null;

  const topic = TEACHING_TOPICS.find((t) => t.id === activeTopicId) ?? TEACHING_TOPICS[0]!;
  const stepIdx = Math.min(activeTopicStepIndex, topic.steps.length - 1);
  const step = topic.steps[stepIdx]!;

  return (
    <aside
      key={`${topic.id}:${step.id}:${replaySeq}`}
      className="teaching-overlay"
      aria-label={topic.title[language]}
      data-testid="teaching-overlay"
    >
      <div className="teaching-overlay__head">
        <div>
          <span className="teaching-overlay__kicker">{topic.title[language]}</span>
          <h3>{step.title[language]}</h3>
        </div>
        <button
          type="button"
          className="icon-button teaching-overlay__close"
          data-testid="teaching-exit"
          title={fa ? 'خروج از آموزش' : 'Exit Teaching'}
          aria-label={fa ? 'خروج از آموزش' : 'Exit Teaching'}
          onClick={() => actions().exitTeaching()}
        >
          <X size={15} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>

      <div className="lesson-pills teaching-overlay__topics" role="list" aria-label={fa ? 'مباحث آموزشی' : 'Teaching topics'}>
        {TEACHING_TOPICS.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            role="listitem"
            className={`lesson-pill${item.id === topic.id ? ' is-active' : ''}`}
            aria-current={item.id === topic.id ? 'step' : undefined}
            title={item.title[language]}
            aria-label={item.title[language]}
            data-testid={`teaching-topic-${idx + 1}`}
            onClick={() => actions().selectTopic(item.id, 0)}
          >
            <span className="num" dir="ltr">{idx + 1}</span>
          </button>
        ))}
      </div>

      {step.smartDiagramStep !== undefined && <SmartTriangleDiagram activeStep={step.smartDiagramStep} />}

      <ProofReader formula={step.formula} body={step.body[language]} proofSteps={step.proofSteps} />

      <div className="teaching-overlay__footer">
        <div className="lesson-dots" aria-label={fa ? 'گام‌ها' : 'Steps'}>
          {topic.steps.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              className={`lesson-dot${idx === stepIdx ? ' is-active' : ''}`}
              aria-current={idx === stepIdx ? 'step' : undefined}
              title={s.title[language]}
              aria-label={s.title[language]}
              onClick={() => actions().setTopicStep(idx)}
            />
          ))}
        </div>
        <div className="teaching-overlay__actions">
          <button
            type="button"
            className="button button--small"
            disabled={stepIdx <= 0}
            data-testid="teaching-prev"
            onClick={() => actions().setTopicStep(stepIdx - 1)}
          >
            {fa ? <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" /> : <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" />}
            <span>{fa ? 'قبلی' : 'Prev'}</span>
          </button>
          <button
            type="button"
            className="button button--small"
            data-testid="teaching-replay"
            title={fa ? 'پخش دوباره انیمیشن' : 'Replay Animation'}
            onClick={() => actions().replayTeachingAnimation()}
          >
            <RotateCw size={13} strokeWidth={1.5} aria-hidden="true" />
            <span>{fa ? 'بازپخش' : 'Replay'}</span>
          </button>
          <button
            type="button"
            className="button button--small"
            disabled={stepIdx >= topic.steps.length - 1}
            data-testid="teaching-next"
            onClick={() => actions().setTopicStep(stepIdx + 1)}
          >
            <span>{fa ? 'بعدی' : 'Next'}</span>
            {fa ? <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" /> : <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </aside>
  );
}
