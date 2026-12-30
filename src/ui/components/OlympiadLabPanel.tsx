import { useMemo, useRef } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  FileText,
  Filter,
  HelpCircle,
  Layers,
  ListChecks,
  Map,
  Orbit,
  Play,
  Sun,
  Triangle,
} from 'lucide-react';
import { EdgeSectionRail, type EdgeRailSection } from '../EdgeSectionRail';
import { PanelResize } from './PanelResize';
import { OLYMPIAD_PROBLEMS, useLearningStore } from '../../state/learningStore';
import type { Difficulty, OlympiadProblem } from '../../core/problems/schema';
import type { MessageKey } from '../i18n/messages';
import { useI18n } from '../i18n/useI18n';
import { SegmentedControl } from './SegmentedControl';
import { SelectField } from './SelectField';

type CategoryId = 'all' | 'geometry' | 'coordinates' | 'sundials' | 'time-dip' | 'projections' | 'satellites';

const CATEGORIES: readonly {
  readonly id: CategoryId;
  readonly en: string;
  readonly fa: string;
  readonly Icon: typeof Layers;
  readonly topics?: readonly string[];
}[] = [
  { id: 'all', en: 'All', fa: 'همه', Icon: Layers },
  { id: 'geometry', en: 'Geometry & Area', fa: 'هندسه و مساحت', Icon: Triangle, topics: ['spherical-trig', 'spherical-area', 'precession'] },
  { id: 'coordinates', en: 'Coords & PZX', fa: 'مختصات و PZX', Icon: Compass, topics: ['pzx-triangle', 'diurnal-arc', 'circumpolar', 'ecliptic'] },
  { id: 'sundials', en: 'Gnomon & Sundials', fa: 'شاخص و ساعت آفتابی', Icon: Sun, topics: ['gnomon', 'sundials'] },
  { id: 'time-dip', en: 'Time & Dip', fa: 'زمان و افت افق', Icon: Clock, topics: ['time-zones', 'horizon-dip'] },
  { id: 'projections', en: 'Projections', fa: 'تسطیح و اسطرلاب', Icon: Map, topics: ['projections', 'astrolabe'] },
  { id: 'satellites', en: 'Satellites', fa: 'ماهواره و مدار', Icon: Orbit, topics: ['satellites'] },
];

function matchesCategory(p: OlympiadProblem, category: CategoryId): boolean {
  if (category === 'all') return true;
  const cat = CATEGORIES.find((c) => c.id === category);
  return Boolean(cat?.topics?.includes(p.topic));
}

function categoryFromTopicFilter(topicFilter: string): CategoryId {
  if (topicFilter === 'all') return 'all';
  if (CATEGORIES.some((c) => c.id === topicFilter)) return topicFilter as CategoryId;
  const hit = CATEGORIES.find((c) => c.topics?.includes(topicFilter));
  return hit?.id ?? 'all';
}

/**
 * SAMT v1.1 Stage 8 — Publication-Grade Olympiad Questions Training Studio:
 * - Icon-led Category Filter Pills across 31 problems (49 questions)
 * - Difficulty badges + Live persisted Solved Progress Bar (Solved X / 31)
 * - Airy problem workspace, Persian/Latin digit input via `parseUserNumber`, Hint & Solution drawers,
 *   and one-click "Simulate in SAMT" live launch.
 * - Preserves all Stage P19–P28 `data-testid` selectors.
 */
export function OlympiadLabPanel() {
  const { t, language } = useI18n();
  const fa = language === 'fa';
  const difficultyFilter = useLearningStore((s) => s.difficultyFilter);
  const topicFilter = useLearningStore((s) => s.topicFilter);
  const activeProblemId = useLearningStore((s) => s.activeProblemId);
  const draftAnswers = useLearningStore((s) => s.draftAnswers);
  const draftChoices = useLearningStore((s) => s.draftChoices);
  const revealedHints = useLearningStore((s) => s.revealedHints);
  const submissions = useLearningStore((s) => s.submissions);
  const revealedLockedFields = useLearningStore((s) => s.revealedLockedFields);
  const overlayNote = useLearningStore((s) => s.overlayNote);
  const hasCheckpoint = useLearningStore((s) => s.checkpoint !== null);
  const actions = useLearningStore.getState;

  const activeCategory = categoryFromTopicFilter(topicFilter);
  const filtered = useMemo(
    () =>
      OLYMPIAD_PROBLEMS.filter(
        (p) =>
          (difficultyFilter === 'all' || p.difficulty === difficultyFilter) &&
          (activeCategory === 'all' ? true : matchesCategory(p, activeCategory)),
      ),
    [difficultyFilter, activeCategory],
  );
  const currentIdx = Math.max(0, filtered.findIndex((p) => p.id === activeProblemId));
  const problem = filtered[currentIdx] ?? filtered[0] ?? OLYMPIAD_PROBLEMS.find((p) => p.id === activeProblemId) ?? OLYMPIAD_PROBLEMS[0]!;
  const submission = submissions[problem.id];
  const shownHints = revealedHints[problem.id] ?? 0;
  const hasLockedFields = problem.initialScene.lockedFields.length > 0;
  const fieldsAreLocked = hasLockedFields && !revealedLockedFields[problem.id];

  const solvedCount = useMemo(
    () => OLYMPIAD_PROBLEMS.filter((p) => submissions[p.id]?.allCorrect).length,
    [submissions],
  );
  const solvedPct = Math.round((solvedCount / OLYMPIAD_PROBLEMS.length) * 100);

  const stepProblem = (delta: -1 | 1) => {
    if (filtered.length === 0) return;
    const nextIdx = Math.max(0, Math.min(filtered.length - 1, currentIdx + delta));
    const target = filtered[nextIdx];
    if (target) actions().selectProblem(target.id);
  };

  const panelRef = useRef<HTMLElement>(null);
  const railSections = useMemo<readonly EdgeRailSection[]>(
    () => [
      { id: 'filters', label: fa ? 'فیلتر' : 'Filters', icon: <Filter size={13} strokeWidth={1.6} /> },
      { id: 'problem', label: fa ? 'صورت مسئله' : 'Problem', icon: <FileText size={13} strokeWidth={1.6} /> },
      { id: 'questions', label: fa ? 'پاسخ' : 'Questions', icon: <ListChecks size={13} strokeWidth={1.6} /> },
      { id: 'hints', label: fa ? 'راهنما' : 'Hints', icon: <HelpCircle size={13} strokeWidth={1.6} /> },
      { id: 'solution', label: fa ? 'راه‌حل' : 'Solution', icon: <CheckCircle2 size={13} strokeWidth={1.6} /> },
    ],
    [fa],
  );

  const diffBadgeLabel = (diff: Difficulty) =>
    diff === 'intro'
      ? fa ? 'پایه' : 'Foundation'
      : diff === 'intermediate'
        ? fa ? 'میانی' : 'Intermediate'
        : diff === 'advanced'
          ? fa ? 'پیشرفته' : 'National'
          : diff === 'national'
            ? fa ? 'ملی' : 'National'
            : 'IOAA';

  return (
    <aside ref={panelRef} className="panel panel--tools learning-panel olympiad-studio" aria-labelledby="olympiad-lab-title" data-testid="olympiad-lab-panel">
      <EdgeSectionRail containerRef={panelRef} sections={railSections} ariaLabel={fa ? 'پرش سریع به بخش‌های مسئله' : 'Jump to problem section'} testId="olympiad-section-rail" />
      <div className="learning-panel__head" data-rail-section="filters">
        <h2 id="olympiad-lab-title">{t('olympiadLab.title')}</h2>
        {hasCheckpoint && (
          <button type="button" className="button button--small" data-testid="olympiad-restore" onClick={() => actions().restorePreLearningScene()}>
            {t('learning.restoreScene')}
          </button>
        )}
      </div>

      {/* Live persisted Solved Progress Bar */}
      <div className="studio-progress" data-testid="olympiad-progress">
        <div className="studio-progress__head">
          <span>{fa ? 'پیشرفت حل مسائل' : 'Solved progress'}</span>
          <span className="num" dir="ltr" data-testid="olympiad-progress-count">{`${solvedCount} / ${OLYMPIAD_PROBLEMS.length} (${solvedPct}%)`}</span>
        </div>
        <div className="studio-progress__track" aria-hidden="true">
          <div className="studio-progress__fill studio-progress__fill--ok" style={{ width: `${solvedPct}%` }} />
        </div>
      </div>

      {/* Icon-led Category Filter Pills */}
      <div className="oly-cat-pills" role="tablist" aria-label={t('olympiadLab.filterTopic')} data-testid="olympiad-category-pills">
        {CATEGORIES.map(({ id, en, fa: faLabel, Icon }) => {
          const active = activeCategory === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`oly-cat-pill${active ? ' is-active' : ''}`}
              data-testid={`oly-cat-${id}`}
              onClick={() => actions().setTopicFilter(id)}
            >
              <Icon size={12} aria-hidden="true" />
              <span>{fa ? faLabel : en}</span>
            </button>
          );
        })}
      </div>

      <div className="learning-filters">
        <div className="field-inline">
          <span>{t('olympiadLab.filterDifficulty')}</span>
          <SegmentedControl
            testId="olympiad-filter-difficulty"
            value={difficultyFilter}
            ariaLabel={t('olympiadLab.filterDifficulty')}
            options={[
              { value: 'all', label: fa ? 'همه' : 'All' },
              { value: 'intro', label: fa ? 'پایه' : 'Base' },
              { value: 'intermediate', label: fa ? 'میانی' : 'Mid' },
              { value: 'advanced', label: fa ? 'پیشرفته' : 'Adv' },
              { value: 'ioaa', label: 'IOAA' },
            ]}
            onChange={(val) => actions().setDifficultyFilter(val as 'all' | Difficulty)}
          />
        </div>
      </div>

      {filtered.length > 0 && (
        <>
          <div className="field-inline">
            <SelectField
              testId="olympiad-problem-select"
              value={problem.id}
              ariaLabel={t('olympiadLab.problemList')}
              options={filtered.map((item, idx) => {
                const sub = submissions[item.id];
                const badge = sub ? (sub.allCorrect ? ' ✓' : ' •') : '';
                return {
                  value: item.id,
                  label: `${idx + 1}. ${item.title[language]}${badge}`,
                };
              })}
              onChange={(val) => actions().selectProblem(val)}
            />
          </div>
          <div className="topic-stepper">
            <button
              type="button"
              className="button button--small"
              disabled={currentIdx <= 0}
              data-testid="olympiad-prev"
              aria-label={t('learning.prevStep')}
              onClick={() => stepProblem(-1)}
            >
              {fa ? <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" /> : <ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" />}
              <span>{fa ? 'قبلی' : 'Prev'}</span>
            </button>
            <span className="topic-stepper__label num" dir="ltr" data-testid="olympiad-counter">
              {`${currentIdx + 1} / ${filtered.length}`}
            </span>
            <button
              type="button"
              className="button button--small"
              disabled={currentIdx >= filtered.length - 1}
              data-testid="olympiad-next"
              aria-label={t('learning.nextStep')}
              onClick={() => stepProblem(1)}
            >
              <span>{fa ? 'بعدی' : 'Next'}</span>
              {fa ? <ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" /> : <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />}
            </button>
          </div>
        </>
      )}

      {filtered.length === 0 ? (
        <p className="note">{t('olympiadLab.noMatch')}</p>
      ) : (
        <section className="learning-card olympiad-studio__card" data-testid="olympiad-problem-card" data-rail-section="problem">
          <div className="learning-meta">
            <span className={`oly-diff-badge oly-diff-badge--${problem.difficulty}`}>{diffBadgeLabel(problem.difficulty)}</span>
            <span className="learning-badge num" dir="ltr">{problem.topic}</span>
            {problem.source && <span className="learning-badge" dir="ltr">{problem.source}</span>}
            {fieldsAreLocked && <span className="learning-badge learning-badge--warn" data-testid="mystery-lock-badge">{t('olympiadLab.lockedBadge')}</span>}
            {submission?.allCorrect && <span className="learning-badge learning-badge--ok">{t('olympiadLab.solved')}</span>}
          </div>
          <h3 data-testid="olympiad-problem-title">{problem.title[language]}</h3>
          <p className="learning-body">{problem.statement[language]}</p>

          <form
            className="learning-questions"
            data-rail-section="questions"
            onSubmit={(e) => {
              e.preventDefault();
              actions().submitProblem(problem.id);
            }}
          >
            {problem.questions.map((q) => {
              const key = `${problem.id}:${q.id}`;
              const qResult = submission?.results[q.id];
              return (
                <div key={q.id} className="learning-question" data-testid={`question-${q.id}`}>
                  <label htmlFor={`oly-q-${q.id}`}>{q.prompt[language]}</label>
                  {q.type === 'numeric' ? (
                    <div className="input-with-unit">
                      <input
                        id={`oly-q-${q.id}`}
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        className="num"
                        placeholder={t('olympiadLab.answerPlaceholder')}
                        value={draftAnswers[key] ?? ''}
                        onChange={(e) => actions().setDraftAnswer(problem.id, q.id, e.target.value)}
                        data-testid={`answer-input-${q.id}`}
                      />
                      <bdi dir="ltr" className="num">{q.unit}</bdi>
                    </div>
                  ) : (
                    <div className="learning-checkpoint__options">
                      {q.options.map((opt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className={`button button--small learning-opt${draftChoices[key] === idx ? ' is-active' : ''}`}
                          aria-pressed={draftChoices[key] === idx}
                          data-testid={`answer-choice-${q.id}-${idx}`}
                          onClick={() => actions().setDraftChoice(problem.id, q.id, idx)}
                        >
                          <bdi>{opt[language]}</bdi>
                        </button>
                      ))}
                    </div>
                  )}
                  {qResult && (
                    <p
                      className={`tool-message tool-message--${qResult.status === 'correct' ? 'info' : 'error'}`}
                      role="status"
                      data-testid={`grade-${q.id}`}
                      data-status={qResult.status}
                    >
                      {q.type === 'numeric' && qResult.status === 'correct'
                        ? t('olympiadLab.status.correct', { err: qResult.error?.toFixed(4) ?? '0', tol: String(q.tolerance) })
                        : q.type === 'numeric' && qResult.status === 'incorrect'
                          ? t('olympiadLab.status.incorrect', { val: String(qResult.parsed ?? ''), tol: String(q.tolerance) })
                          : t(`olympiadLab.status.${qResult.status}` as MessageKey)}
                      {submission && qResult.status !== 'correct' && q.type === 'numeric' && (
                        <>
                          {' · '}
                          <bdi dir="ltr" className="num">{t('olympiadLab.expectedReveal', { ans: String(q.answer), unit: q.unit })}</bdi>
                        </>
                      )}
                    </p>
                  )}
                </div>
              );
            })}

            <div className="learning-nav">
              <button type="submit" className="button button--small button--primary" data-testid="olympiad-submit">
                {t('olympiadLab.submit')}
              </button>
              <button
                type="button"
                className="button button--small"
                data-testid="olympiad-reset"
                onClick={() => actions().resetProblem(problem.id)}
              >
                {t('olympiadLab.reset')}
              </button>
            </div>
          </form>

          {submission && (
            <p className={`tool-message tool-message--${submission.allCorrect ? 'info' : 'error'}`} role="status" data-testid="olympiad-summary">
              {t(submission.allCorrect ? 'olympiadLab.allCorrect' : 'olympiadLab.needsReview')}
            </p>
          )}

          {problem.hints.length > 0 && (
            <div className="learning-hints" data-rail-section="hints">
              <button
                type="button"
                className="button button--small"
                disabled={shownHints >= problem.hints.length}
                data-testid="olympiad-show-hint"
                onClick={() => actions().revealNextHint(problem.id)}
              >
                <HelpCircle size={12} aria-hidden="true" />
                <span>{t('olympiadLab.showHint', { shown: shownHints, total: problem.hints.length })}</span>
              </button>
              {shownHints > 0 && (
                <ol className="learning-hints__list" data-testid="olympiad-hints-list">
                  {problem.hints.slice(0, shownHints).map((hint, idx) => (
                    <li key={idx}>{hint[language]}</li>
                  ))}
                </ol>
              )}
            </div>
          )}

          <button
            type="button"
            className="button button--small lesson-try-live"
            data-testid="olympiad-visual-verify"
            onClick={() => actions().triggerVisualVerify(problem.id)}
          >
            <Play size={12} aria-hidden="true" />
            <span>{fa ? 'شبیه‌سازی در سمت' : 'Simulate in SAMT'}</span>
          </button>

          {overlayNote && (
            <p className="tool-message tool-message--info" role="status" data-testid="olympiad-overlay-note">
              {overlayNote}
            </p>
          )}

          <details className="learning-solution" open={Boolean(submission)} data-testid="olympiad-solution" data-rail-section="solution">
            <summary>{t('olympiadLab.solution')}</summary>
            <ol>
              {problem.solutionSteps.map((line, idx) => (
                <li key={idx} className="learning-body">{line[language]}</li>
              ))}
            </ol>
          </details>
        </section>
      )}
      <PanelResize panel="tools" />
    </aside>
  );
}
