import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import rawProblems from '../core/problems/catalog.json';
import rawLessons from '../core/problems/lessons.json';
import { TEACHING_TOPICS, type TeachingStep } from '../core/problems/teachingTopics';
import { DEFAULT_ROUTE_FROM, DEFAULT_ROUTE_TO } from '../core/geodesy/greatCirclePath';
import { applyVisibleGuidesMask } from '../core/view/guideGroups';
import {
  gradeChoiceAnswer,
  gradeNumericAnswer,
  validateLessonCatalog,
  validateProblemCatalog,
  type Difficulty,
  type GuidedLesson,
  type LearningStageView,
  type LockableField,
  type OlympiadProblem,
  type ProblemObserver,
  type VisualVerifyAction,
} from '../core/problems/schema';
import type { DisplayOptions } from '../shared/viewTypes';
import { useAnalyticalSatelliteStore } from './analyticalSatelliteStore';
import { useEphemerisStore } from './ephemerisStore';
import { useGnomonStore } from './gnomonStore';
import { safeStorage, useLabStore, type WorkspaceLayout } from './labStore';
import { deriveObserver, useObserverStore } from './observerStore';
import { useOlympiadOverlayStore } from './olympiadOverlayStore';
import { usePlaybackStore } from './playbackStore';

export { TEACHING_TOPICS };

export type AppMode = 'explore' | 'lessons' | 'olympiad';
export type OlympiadSubMode = 'practice' | 'exam';

export interface QuestionSubmission {
  readonly status: 'correct' | 'incorrect' | 'invalid' | 'unanswered';
  readonly rawInput?: string;
  readonly parsed?: number;
  readonly error?: number;
  readonly selectedIndex?: number;
}

export interface ProblemSubmission {
  readonly problemId: string;
  readonly submittedAtMs: number;
  readonly allCorrect: boolean;
  readonly results: Readonly<Record<string, QuestionSubmission>>;
}

interface LearningCheckpoint {
  readonly utcMs: number;
  readonly site: { readonly latitudeDeg: number; readonly longitudeDeg: number; readonly heightM: number };
  readonly location: ReturnType<typeof useObserverStore.getState>['location'];
  readonly stageView: LearningStageView;
  readonly workspaceLayout: WorkspaceLayout;
  readonly display: DisplayOptions;
  readonly gnomonHeightM: number;
  readonly overlays: {
    readonly showPzxTriangle: boolean;
    readonly showPolarTriangle: boolean;
    readonly showTripleSunPaths: boolean;
    readonly showTwilightCircles: boolean;
    readonly showEoTChart: boolean;
    readonly showSundialLines: boolean;
    readonly showSphericalArea: boolean;
    readonly showRateVectors: boolean;
    readonly showAlmucantar: boolean;
    readonly showPrecessionCone: boolean;
    readonly showGreatCirclePath: boolean;
    readonly showMapTerminator: boolean;
    readonly showMapTwilight: boolean;
  };
}

const validatedProblems = validateProblemCatalog(rawProblems);
if (!validatedProblems.ok) throw new Error(`Invalid bundled problem catalog: ${validatedProblems.error}`);
const validatedLessons = validateLessonCatalog(rawLessons);
if (!validatedLessons.ok) throw new Error(`Invalid bundled lesson catalog: ${validatedLessons.error}`);

export const OLYMPIAD_PROBLEMS: readonly OlympiadProblem[] = validatedProblems.value.problems;
export const GUIDED_LESSONS: readonly GuidedLesson[] = [...validatedLessons.value.lessons].sort((a, b) => a.order - b.order);

/** Overlay IDs that map directly to a dedicated visual overlay vs closest supported view with a teaching note. */
export type OverlayNoteKey =
  | 'pzx-triangle'
  | 'polar-triangle'
  | 'pzx-right-triangle-pv'
  | 'prime-vertical'
  | 'circumpolar-cap'
  | 'twilight-shells'
  | 'triple-sun-paths'
  | 'ecliptic-pole-cone'
  | 'ecliptic-plane'
  | 'celestial-equator'
  | 'horizon-dip'
  | 'sundial-hour-lines'
  | 'gnomon-trace'
  | 'gnomon-shadow'
  | 'gnomon-conic'
  | 'eot-chart'
  | 'analemma'
  | 'precession-circle'
  | 'earth-parallels'
  | 'earth-timezones'
  | 'satellite-footprint'
  | 'satellite-orbit'
  | 'eclipse-cone'
  | 'eclipse-disks'
  | 'eclipse-contacts'
  | 'great-circle-arc';

function applyScene(view: LearningStageView, dateUtc: string, observer: ProblemObserver, gnomonHeightM?: number): void {
  const utcMs = Date.parse(dateUtc);
  if (!Number.isFinite(utcMs)) return;
  usePlaybackStore.getState().pause();
  const site = { latitudeDeg: observer.latDeg, longitudeDeg: observer.lonDeg, heightM: observer.heightM };
  useObserverStore.setState({
    utcMs,
    site,
    location: {
      latitudeDeg: observer.latDeg,
      longitudeDeg: observer.lonDeg,
      elevationM: observer.heightM,
      heightDatum: 'ellipsoid',
      geoidUndulationM: 0,
    },
    ...deriveObserver(utcMs, site),
  });
  if (gnomonHeightM !== undefined) {
    useGnomonStore.getState().setHeightM(gnomonHeightM);
  }
  useLabStore.getState().setStageView(view);
}

function applyOverlay(
  overlayId: string | undefined,
  showSunPath?: boolean,
  showGnomonTrace?: boolean,
  isolateGuides = false,
): OverlayNoteKey | null {
  const ov = useOlympiadOverlayStore.getState();
  if (isolateGuides) ov.clearAllOverlays();
  const setDisplay = (patch: Partial<DisplayOptions>) => {
    const fresh = useLabStore.getState().display;
    useLabStore.setState({ display: isolateGuides ? applyVisibleGuidesMask(fresh, patch) : { ...fresh, ...patch } });
  };

  let note: OverlayNoteKey | null = null;
  switch (overlayId) {
    case 'pzx-triangle':
      ov.requestPzxReveal(isolateGuides ? 'lesson' : 'interactive');
      setDisplay({ showHorizon: true, showMeridian: true, showEquator: true, showAxes: true, showLabels: true });
      note = 'pzx-triangle';
      break;
    case 'polar-triangle':
      ov.setShowPolarTriangle(true);
      setDisplay({ showBackSide: true, showLabels: true });
      note = 'polar-triangle';
      break;
    case 'pzx-right-triangle-pv':
    case 'prime-vertical':
      ov.requestPzxReveal(isolateGuides ? 'lesson' : 'interactive');
      setDisplay({ showHorizon: true, showHorizonGrid: true, showMeridian: true, showLabels: true });
      note = 'pzx-right-triangle-pv';
      break;
    case 'ecliptic-plane':
      setDisplay({ showEcliptic: true, showEquator: true, showAxes: true, showLabels: true });
      note = 'ecliptic-plane';
      break;
    case 'celestial-equator':
      setDisplay({ showEquator: true, showGrid: true, showAxes: true, showLabels: true });
      note = 'celestial-equator';
      break;
    case 'precession-circle':
      ov.setShowPrecessionCone(true);
      setDisplay({ showEcliptic: true, showEquator: true, showAxes: true, showLabels: true });
      note = 'precession-circle';
      break;
    case 'earth-parallels':
    case 'earth-timezones':
      useLabStore.getState().setStageView('map');
      note = overlayId;
      break;
    case 'satellite-footprint':
    case 'satellite-orbit':
      useLabStore.getState().setStageView('satellites');
      note = overlayId;
      break;
    case 'gnomon-shadow':
      useLabStore.getState().setStageView('gnomon');
      note = 'gnomon-trace';
      break;
    case 'circumpolar-cap':
      ov.setShowTripleSunPaths(true);
      setDisplay({ showHorizon: true, showMeridian: true, showEquator: true, showAxes: true, showLabels: true });
      note = 'circumpolar-cap';
      break;
    case 'twilight-shells':
      ov.setShowTwilightCircles(true);
      setDisplay({ showHorizon: true, showMeridian: true, showLabels: true });
      note = 'twilight-shells';
      break;
    case 'triple-sun-paths':
      ov.setShowTripleSunPaths(true);
      setDisplay({ showHorizon: true, showEquator: true, showAxes: true, showLabels: true });
      note = 'triple-sun-paths';
      break;
    case 'ecliptic-pole-cone':
      setDisplay({ showEcliptic: true, showEclipticGrid: true, showHorizon: true, showLabels: true });
      note = 'ecliptic-pole-cone';
      break;
    case 'horizon-dip':
      ov.setShowTwilightCircles(true);
      setDisplay({ showHorizon: true, showLabels: true });
      note = 'horizon-dip';
      break;
    case 'sundial-hour-lines':
      ov.setShowSundialLines(true);
      if (isolateGuides) setDisplay({ showHorizon: true, showMeridian: true, showLabels: true, showSun: true });
      note = 'sundial-hour-lines';
      break;
    case 'gnomon-trace':
      note = 'gnomon-trace';
      break;
    case 'gnomon-conic':
      note = 'gnomon-conic';
      break;
    case 'eot-chart':
      ov.setShowEoTChart(true);
      if (isolateGuides) setDisplay({ showEquator: true, showEcliptic: true, showLabels: true, showSun: true });
      note = 'eot-chart';
      break;
    case 'analemma':
      ov.setShowEoTChart(true);
      if (isolateGuides) setDisplay({ showEquator: true, showEcliptic: true, showLabels: true, showSun: true });
      note = 'analemma';
      break;
    case 'eclipse-cone':
    case 'eclipse-disks':
    case 'eclipse-contacts':
      if (isolateGuides) setDisplay({ showSun: true, showMoon: true, showLabels: true });
      note = overlayId;
      break;
    case 'great-circle-arc':
      setDisplay({ showGrid: true, showEquator: true, showLabels: true });
      note = 'great-circle-arc';
      break;
    default:
      break;
  }

  if (showSunPath) {
    ov.setShowTripleSunPaths(true);
    const fresh = useLabStore.getState().display;
    useLabStore.setState({ display: { ...fresh, showSun: true, showBodyTraces: true, showHorizon: true } });
  }
  if (showGnomonTrace) {
    useLabStore.getState().setStageView('gnomon');
  }
  return note;
}

function applyTeachingStep(step: TeachingStep): void {
  const ov = useOlympiadOverlayStore.getState();
  ov.clearAllOverlays();
  applyScene(step.view, step.dateUtc, step.observer);
  const lab = useLabStore.getState();
  if (lab.hideAllLabels) lab.setHideAllLabels(false);
  const needsSun = step.visibleGuides.showSun === true;
  const needsMoon = step.visibleGuides.showMoon === true;
  const masked = applyVisibleGuidesMask(lab.display, {
    ...step.visibleGuides,
    showSun: needsSun,
    showMoon: needsMoon,
    showBodyTraces: needsSun || needsMoon ? Boolean(step.visibleGuides.showBodyTraces) : false,
    showLabels: true,
  });
  useLabStore.setState({ display: masked });
  useAnalyticalSatelliteStore.getState().setShowOnSphere(step.view === 'satellites');

  switch (step.overlay) {
    case 'pzx-triangle':
      ov.requestPzxReveal('lesson');
      break;
    case 'polar-triangle':
      ov.setShowPolarTriangle(true);
      break;
    case 'circumpolar-cap':
    case 'triple-sun-paths':
      ov.setShowTripleSunPaths(true);
      break;
    case 'twilight-shells':
      ov.setShowTwilightCircles(true);
      break;
    case 'sundial-hour-lines':
      ov.setShowSundialLines(true);
      break;
    case 'eot-chart':
      ov.setShowEoTChart(true);
      break;
    case 'spherical-area':
      ov.setShowSphericalArea(true);
      break;
    case 'precession-cone':
      ov.setShowPrecessionCone(true);
      break;
    case 'great-circle-path':
      ov.setGreatCircleRoute(DEFAULT_ROUTE_FROM, DEFAULT_ROUTE_TO);
      ov.setShowGreatCirclePath(true);
      break;
    default:
      break;
  }

  if (step.view === 'sphere') {
    const lab = useLabStore.getState();
    if (step.cameraTarget) {
      lab.issueViewCommand('lookAt', step.cameraTarget);
    } else if (step.overlay === 'pzx-triangle') {
      const obs = useObserverStore.getState();
      const target = obs.bodies[ov.pzxTarget][useEphemerisStore.getState().origin].direction;
      lab.issueViewCommand('lookAt', target);
    }
  }
}

function captureCheckpoint(): LearningCheckpoint {
  const o = useObserverStore.getState();
  const l = useLabStore.getState();
  const g = useGnomonStore.getState();
  const ov = useOlympiadOverlayStore.getState();
  return {
    utcMs: o.utcMs,
    site: { ...o.site },
    location: { ...o.location },
    stageView: l.stageView,
    workspaceLayout: l.workspaceLayout,
    display: { ...l.display },
    gnomonHeightM: g.heightM,
    overlays: {
      showPzxTriangle: ov.showPzxTriangle,
      showPolarTriangle: ov.showPolarTriangle,
      showTripleSunPaths: ov.showTripleSunPaths,
      showTwilightCircles: ov.showTwilightCircles,
      showEoTChart: ov.showEoTChart,
      showSundialLines: ov.showSundialLines,
      showSphericalArea: ov.showSphericalArea,
      showRateVectors: ov.showRateVectors,
      showAlmucantar: ov.showAlmucantar,
      showPrecessionCone: ov.showPrecessionCone,
      showGreatCirclePath: ov.showGreatCirclePath,
      showMapTerminator: ov.showMapTerminator,
      showMapTwilight: ov.showMapTwilight,
    },
  };
}

export interface LearningState {
  appMode: AppMode;
  olympiadSubMode: OlympiadSubMode;
  difficultyFilter: 'all' | Difficulty;
  topicFilter: string;
  activeLessonId: string;
  activeStepIndex: number;
  activeTopicId: string;
  activeTopicStepIndex: number;
  immersivePromptOpen: boolean;
  immersiveActive: boolean;
  teachingReplaySeq: number;
  checkpointAnswers: Readonly<Record<string, number>>;
  completedLessons: readonly string[];
  activeProblemId: string;
  draftAnswers: Readonly<Record<string, string>>;
  draftChoices: Readonly<Record<string, number>>;
  revealedHints: Readonly<Record<string, number>>;
  submissions: Readonly<Record<string, ProblemSubmission>>;
  revealedLockedFields: Readonly<Record<string, boolean>>;
  examDurationSec: number;
  examStartedAtMs: number | null;
  overlayNote: OverlayNoteKey | null;
  checkpoint: LearningCheckpoint | null;

  setAppMode(mode: AppMode): void;
  setOlympiadSubMode(mode: OlympiadSubMode): void;
  setDifficultyFilter(difficulty: 'all' | Difficulty): void;
  setTopicFilter(topic: string): void;
  selectLesson(lessonId: string, stepIndex?: number): void;
  setLessonStep(stepIndex: number): void;
  selectTopic(topicId: string, stepIndex?: number): void;
  setTopicStep(stepIndex: number): void;
  acceptImmersive(always: boolean): void;
  declineImmersive(): void;
  exitTeaching(): void;
  replayTeachingAnimation(): void;
  answerCheckpoint(stepId: string, optionIndex: number): void;
  markLessonComplete(lessonId: string): void;
  selectProblem(problemId: string): void;
  setDraftAnswer(problemId: string, questionId: string, value: string): void;
  setDraftChoice(problemId: string, questionId: string, index: number): void;
  revealNextHint(problemId: string): void;
  submitProblem(problemId: string): ProblemSubmission | null;
  resetProblem(problemId: string): void;
  triggerVisualVerify(problemId: string): void;
  startExamTimer(durationSec?: number): void;
  stopExamTimer(): void;
  restorePreLearningScene(): void;
}

export function isFieldLocked(state: Pick<LearningState, 'appMode' | 'activeProblemId' | 'revealedLockedFields'>, field: LockableField): boolean {
  if (state.appMode !== 'olympiad') return false;
  const problem = OLYMPIAD_PROBLEMS.find((p) => p.id === state.activeProblemId);
  if (!problem) return false;
  if (state.revealedLockedFields[problem.id]) return false;
  return problem.initialScene.lockedFields.includes(field);
}

/** Filters pure persisted progress fields so stale/corrupt localStorage cannot break state. */
function mergeLearningPersisted(persisted: unknown, current: LearningState): LearningState {
  if (!persisted || typeof persisted !== 'object') return current;
  const raw = persisted as Record<string, unknown>;
  const completedLessons = Array.isArray(raw.completedLessons)
    ? raw.completedLessons.filter((id): id is string => typeof id === 'string' && GUIDED_LESSONS.some((l) => l.id === id))
    : current.completedLessons;
  const checkpointAnswers: Record<string, number> = {};
  if (raw.checkpointAnswers && typeof raw.checkpointAnswers === 'object' && !Array.isArray(raw.checkpointAnswers)) {
    for (const [k, v] of Object.entries(raw.checkpointAnswers as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 10) checkpointAnswers[k] = v;
    }
  }
  const submissions: Record<string, ProblemSubmission> = {};
  if (raw.submissions && typeof raw.submissions === 'object' && !Array.isArray(raw.submissions)) {
    for (const [id, entry] of Object.entries(raw.submissions as Record<string, unknown>)) {
      if (OLYMPIAD_PROBLEMS.some((p) => p.id === id) && entry && typeof entry === 'object') {
        const sub = entry as ProblemSubmission;
        if (sub.problemId === id && typeof sub.submittedAtMs === 'number' && typeof sub.allCorrect === 'boolean' && sub.results && typeof sub.results === 'object') {
          submissions[id] = sub;
        }
      }
    }
  }
  return {
    ...current,
    completedLessons,
    checkpointAnswers,
    submissions,
  };
}

export function applyVisualVerify(action: VisualVerifyAction): OverlayNoteKey | null {
  return applyOverlay(action.highlightOverlay, action.showSunPath, action.showGnomonTrace);
}

export const useLearningStore = create<LearningState>()(
  persist(
    (set, get) => ({
      appMode: 'explore',
      olympiadSubMode: 'practice',
      difficultyFilter: 'all',
      topicFilter: 'all',
      activeLessonId: GUIDED_LESSONS[0]!.id,
      activeStepIndex: 0,
      activeTopicId: TEACHING_TOPICS[0]!.id,
      activeTopicStepIndex: 0,
      immersivePromptOpen: false,
      immersiveActive: false,
      teachingReplaySeq: 0,
      checkpointAnswers: {},
      completedLessons: [],
      activeProblemId: OLYMPIAD_PROBLEMS[0]!.id,
      draftAnswers: {},
      draftChoices: {},
      revealedHints: {},
      submissions: {},
      revealedLockedFields: {},
      examDurationSec: 1800,
      examStartedAtMs: null,
      overlayNote: null,
      checkpoint: null,

      setAppMode: (mode) => {
        const state = get();
        if (mode === state.appMode) return;
        const checkpoint = mode === 'explore' ? state.checkpoint : (state.checkpoint ?? captureCheckpoint());
        if (mode === 'lessons') {
          const lab = useLabStore.getState();
          const pref = lab.immersiveTeaching;
          if (pref === 'always') {
            lab.setWorkspaceLayout('focus');
            set({ appMode: mode, checkpoint, immersivePromptOpen: false, immersiveActive: true, overlayNote: null });
            const topic = TEACHING_TOPICS.find((t) => t.id === state.activeTopicId) ?? TEACHING_TOPICS[0]!;
            const step = topic.steps[Math.min(state.activeTopicStepIndex, topic.steps.length - 1)]!;
            applyTeachingStep(step);
          } else {
            if (!lab.panels.tools) lab.togglePanel('tools');
            if (lab.workspaceLayout === 'focus') lab.setWorkspaceLayout('standard');
            set({ appMode: mode, checkpoint, immersivePromptOpen: pref === 'ask', immersiveActive: false });
            const lesson = GUIDED_LESSONS.find((l) => l.id === state.activeLessonId) ?? GUIDED_LESSONS[0]!;
            const step = lesson.steps[Math.min(state.activeStepIndex, lesson.steps.length - 1)]!;
            applyScene(step.sceneState.view, step.sceneState.dateUtc, step.sceneState.observer);
            const note = applyOverlay(step.sceneState.highlightOverlay, undefined, undefined, true);
            set({ overlayNote: note });
          }
          return;
        }
        if (mode === 'olympiad') {
          const lab = useLabStore.getState();
          if (!lab.panels.tools) lab.togglePanel('tools');
          if (lab.workspaceLayout === 'focus') lab.setWorkspaceLayout('standard');
          set({ appMode: mode, checkpoint, immersivePromptOpen: false, immersiveActive: false });
          const problem = OLYMPIAD_PROBLEMS.find((p) => p.id === state.activeProblemId) ?? OLYMPIAD_PROBLEMS[0]!;
          applyScene(problem.initialScene.view, problem.initialScene.dateUtc, problem.initialScene.observer, problem.initialScene.gnomonHeightM);
          set({ overlayNote: null });
          return;
        }
        set({ appMode: mode, checkpoint, immersivePromptOpen: false, immersiveActive: false });
      },

      setOlympiadSubMode: (olympiadSubMode) => set({ olympiadSubMode }),
      setDifficultyFilter: (difficultyFilter) => set({ difficultyFilter }),
      setTopicFilter: (topicFilter) => set({ topicFilter }),

      selectLesson: (lessonId, stepIndex = 0) => {
        const lesson = GUIDED_LESSONS.find((l) => l.id === lessonId);
        if (!lesson) return;
        const clamped = Math.max(0, Math.min(lesson.steps.length - 1, stepIndex));
        const checkpoint = get().checkpoint ?? captureCheckpoint();
        const step = lesson.steps[clamped]!;
        applyScene(step.sceneState.view, step.sceneState.dateUtc, step.sceneState.observer);
        const note = applyOverlay(step.sceneState.highlightOverlay, undefined, undefined, true);
        set({ activeLessonId: lessonId, activeStepIndex: clamped, overlayNote: note, checkpoint });
      },

      setLessonStep: (stepIndex) => {
        const lesson = GUIDED_LESSONS.find((l) => l.id === get().activeLessonId);
        if (!lesson) return;
        const clamped = Math.max(0, Math.min(lesson.steps.length - 1, stepIndex));
        const step = lesson.steps[clamped]!;
        applyScene(step.sceneState.view, step.sceneState.dateUtc, step.sceneState.observer);
        const note = applyOverlay(step.sceneState.highlightOverlay, undefined, undefined, true);
        set({ activeStepIndex: clamped, overlayNote: note });
      },

      selectTopic: (topicId, stepIndex = 0) => {
        const topic = TEACHING_TOPICS.find((t) => t.id === topicId);
        if (!topic) return;
        const clamped = Math.max(0, Math.min(topic.steps.length - 1, stepIndex));
        const checkpoint = get().checkpoint ?? captureCheckpoint();
        const step = topic.steps[clamped]!;
        applyTeachingStep(step);
        set((s) => ({
          activeTopicId: topicId,
          activeTopicStepIndex: clamped,
          teachingReplaySeq: s.teachingReplaySeq + 1,
          overlayNote: null,
          checkpoint,
        }));
      },

      setTopicStep: (stepIndex) => {
        const topic = TEACHING_TOPICS.find((t) => t.id === get().activeTopicId) ?? TEACHING_TOPICS[0]!;
        const clamped = Math.max(0, Math.min(topic.steps.length - 1, stepIndex));
        const step = topic.steps[clamped]!;
        applyTeachingStep(step);
        set((s) => ({
          activeTopicStepIndex: clamped,
          teachingReplaySeq: s.teachingReplaySeq + 1,
          overlayNote: null,
        }));
      },

      acceptImmersive: (always) => {
        if (always) useLabStore.getState().setImmersiveTeaching('always');
        const state = get();
        const checkpoint = state.checkpoint ?? captureCheckpoint();
        const topic = TEACHING_TOPICS.find((t) => t.id === state.activeTopicId) ?? TEACHING_TOPICS[0]!;
        const step = topic.steps[Math.min(state.activeTopicStepIndex, topic.steps.length - 1)]!;
        useLabStore.getState().setWorkspaceLayout('focus');
        applyTeachingStep(step);
        set((s) => ({
          checkpoint,
          immersivePromptOpen: false,
          immersiveActive: true,
          teachingReplaySeq: s.teachingReplaySeq + 1,
          overlayNote: null,
        }));
      },

      declineImmersive: () => set({ immersivePromptOpen: false, immersiveActive: false }),

      exitTeaching: () => {
        if (get().checkpoint) {
          get().restorePreLearningScene();
        } else {
          useLabStore.getState().setWorkspaceLayout('standard');
          set({ appMode: 'explore', immersivePromptOpen: false, immersiveActive: false, overlayNote: null });
        }
      },

      replayTeachingAnimation: () => {
        const state = get();
        const topic = TEACHING_TOPICS.find((t) => t.id === state.activeTopicId) ?? TEACHING_TOPICS[0]!;
        const step = topic.steps[Math.min(state.activeTopicStepIndex, topic.steps.length - 1)]!;
        applyTeachingStep(step);
        set((s) => ({ teachingReplaySeq: s.teachingReplaySeq + 1 }));
      },

      answerCheckpoint: (stepId, optionIndex) =>
        set((s) => ({ checkpointAnswers: { ...s.checkpointAnswers, [stepId]: optionIndex } })),

      markLessonComplete: (lessonId) =>
        set((s) => ({
          completedLessons: s.completedLessons.includes(lessonId) ? s.completedLessons : [...s.completedLessons, lessonId],
        })),

      selectProblem: (problemId) => {
        const problem = OLYMPIAD_PROBLEMS.find((p) => p.id === problemId);
        if (!problem) return;
        const checkpoint = get().checkpoint ?? captureCheckpoint();
        applyScene(problem.initialScene.view, problem.initialScene.dateUtc, problem.initialScene.observer, problem.initialScene.gnomonHeightM);
        set({ activeProblemId: problemId, overlayNote: null, checkpoint });
      },

      setDraftAnswer: (problemId, questionId, value) =>
        set((s) => ({ draftAnswers: { ...s.draftAnswers, [`${problemId}:${questionId}`]: value } })),

      setDraftChoice: (problemId, questionId, index) =>
        set((s) => ({ draftChoices: { ...s.draftChoices, [`${problemId}:${questionId}`]: index } })),

      revealNextHint: (problemId) => {
        const problem = OLYMPIAD_PROBLEMS.find((p) => p.id === problemId);
        if (!problem) return;
        const state = get();
        // In exam mode, hints remain gated until the student submits the problem.
        if (state.olympiadSubMode === 'exam' && !state.submissions[problemId]) return;
        const current = state.revealedHints[problemId] ?? 0;
        if (current < problem.hints.length) {
          set({ revealedHints: { ...state.revealedHints, [problemId]: current + 1 } });
        }
      },

      submitProblem: (problemId) => {
        const problem = OLYMPIAD_PROBLEMS.find((p) => p.id === problemId);
        if (!problem) return null;
        const state = get();
        const results: Record<string, QuestionSubmission> = {};
        let allCorrect = true;
        for (const q of problem.questions) {
          const key = `${problemId}:${q.id}`;
          if (q.type === 'numeric') {
            const raw = state.draftAnswers[key] ?? '';
            const graded = gradeNumericAnswer(raw, q.answer, q.tolerance);
            if (graded.status === 'invalid') {
              results[q.id] = { status: 'invalid', rawInput: raw };
              allCorrect = false;
            } else {
              results[q.id] = { status: graded.status, rawInput: raw, parsed: graded.parsed, error: graded.error };
              if (graded.status !== 'correct') allCorrect = false;
            }
          } else {
            const choice = state.draftChoices[key] ?? null;
            const status = gradeChoiceAnswer(choice, q.correctIndex);
            results[q.id] = { status, selectedIndex: choice ?? undefined };
            if (status !== 'correct') allCorrect = false;
          }
        }
        const submission: ProblemSubmission = { problemId, submittedAtMs: Date.now(), allCorrect, results };
        set({ submissions: { ...state.submissions, [problemId]: submission } });
        return submission;
      },

      resetProblem: (problemId) =>
        set((s) => {
          const nextDrafts = { ...s.draftAnswers };
          const nextChoices = { ...s.draftChoices };
          const prefix = `${problemId}:`;
          for (const key of Object.keys(nextDrafts)) if (key.startsWith(prefix)) delete nextDrafts[key];
          for (const key of Object.keys(nextChoices)) if (key.startsWith(prefix)) delete nextChoices[key];
          const nextSubs = { ...s.submissions };
          delete nextSubs[problemId];
          const nextHints = { ...s.revealedHints };
          delete nextHints[problemId];
          const nextRevealed = { ...s.revealedLockedFields };
          delete nextRevealed[problemId];
          return {
            draftAnswers: nextDrafts,
            draftChoices: nextChoices,
            submissions: nextSubs,
            revealedHints: nextHints,
            revealedLockedFields: nextRevealed,
            overlayNote: null,
          };
        }),

      triggerVisualVerify: (problemId) => {
        const problem = OLYMPIAD_PROBLEMS.find((p) => p.id === problemId);
        if (!problem) return;
        const state = get();
        if (state.olympiadSubMode === 'exam' && !state.submissions[problemId]) return;
        const action = problem.visualVerifyAction;
        applyScene(problem.initialScene.view, problem.initialScene.dateUtc, problem.initialScene.observer, problem.initialScene.gnomonHeightM);
        const note = applyVisualVerify(action);
        if (problemId === 'oly-20-precession-thuban' || problemId.includes('precession')) {
          const ov = useOlympiadOverlayStore.getState();
          ov.setShowPrecessionCone(true);
          ov.setPrecessionEpochYear(-2800);
        }
        set({
          overlayNote: note,
          revealedLockedFields: action.revealLockedFields
            ? { ...state.revealedLockedFields, [problemId]: true }
            : state.revealedLockedFields,
        });
      },

      startExamTimer: (durationSec) =>
        set((s) => ({
          examDurationSec: durationSec ?? s.examDurationSec,
          examStartedAtMs: Date.now(),
        })),

      stopExamTimer: () => set({ examStartedAtMs: null }),

      restorePreLearningScene: () => {
        const cp = get().checkpoint;
        if (!cp) return;
        usePlaybackStore.getState().pause();
        useObserverStore.setState({
          utcMs: cp.utcMs,
          site: cp.site,
          location: cp.location,
          ...deriveObserver(cp.utcMs, cp.site),
        });
        useGnomonStore.getState().setHeightM(cp.gnomonHeightM);
        useLabStore.setState({ stageView: cp.stageView, workspaceLayout: cp.workspaceLayout, display: cp.display });
        const ov = useOlympiadOverlayStore.getState();
        ov.clearAllOverlays();
        ov.setShowPzxTriangle(cp.overlays.showPzxTriangle);
        ov.setShowPolarTriangle(cp.overlays.showPolarTriangle);
        ov.setShowTripleSunPaths(cp.overlays.showTripleSunPaths);
        ov.setShowTwilightCircles(cp.overlays.showTwilightCircles);
        ov.setShowEoTChart(cp.overlays.showEoTChart);
        ov.setShowSundialLines(cp.overlays.showSundialLines);
        ov.setShowSphericalArea(cp.overlays.showSphericalArea);
        ov.setShowRateVectors(cp.overlays.showRateVectors);
        ov.setShowAlmucantar(cp.overlays.showAlmucantar);
        ov.setShowPrecessionCone(cp.overlays.showPrecessionCone);
        ov.setShowGreatCirclePath(cp.overlays.showGreatCirclePath);
        ov.setShowMapTerminator(cp.overlays.showMapTerminator);
        ov.setShowMapTwilight(cp.overlays.showMapTwilight);
        set({ checkpoint: null, appMode: 'explore', immersivePromptOpen: false, immersiveActive: false, overlayNote: null });
      },
    }),
    {
      name: 'sal.learning.v1',
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({
        completedLessons: s.completedLessons,
        checkpointAnswers: s.checkpointAnswers,
        submissions: s.submissions,
      }),
      merge: (persisted, current) => mergeLearningPersisted(persisted, current),
    },
  ),
);
