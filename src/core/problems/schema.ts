import { parseUserNumber } from '../coordinates/eqjInput';

export type Difficulty = 'intro' | 'intermediate' | 'advanced' | 'national' | 'ioaa';
export type LearningStageView = 'sphere' | 'map' | 'observer' | 'gnomon' | 'experiments' | 'eclipses' | 'satellites';
export type LockableField = 'observer.latDeg' | 'observer.lonDeg' | 'observer.heightM';

export interface LocalizedText {
  readonly en: string;
  readonly fa: string;
}

export interface ProblemObserver {
  readonly latDeg: number;
  readonly lonDeg: number;
  readonly heightM: number;
}

export interface ProblemInitialScene {
  readonly view: LearningStageView;
  readonly dateUtc: string;
  readonly observer: ProblemObserver;
  readonly gnomonHeightM?: number;
  readonly lockedFields: readonly LockableField[];
}

export interface NumericQuestion {
  readonly id: string;
  readonly prompt: LocalizedText;
  readonly type: 'numeric';
  readonly unit: string;
  readonly answer: number;
  readonly tolerance: number;
}

export interface ChoiceQuestion {
  readonly id: string;
  readonly prompt: LocalizedText;
  readonly type: 'choice';
  readonly options: readonly LocalizedText[];
  readonly correctIndex: number;
}

export type ProblemQuestion = NumericQuestion | ChoiceQuestion;

export interface VisualVerifyAction {
  readonly revealLockedFields?: boolean;
  readonly highlightOverlay?: string;
  readonly showSunPath?: boolean;
  readonly showGnomonTrace?: boolean;
}

export interface OlympiadProblem {
  readonly id: string;
  readonly difficulty: Difficulty;
  readonly topic: string;
  readonly module: string;
  readonly source?: string;
  readonly title: LocalizedText;
  readonly statement: LocalizedText;
  readonly initialScene: ProblemInitialScene;
  readonly questions: readonly ProblemQuestion[];
  readonly hints: readonly LocalizedText[];
  readonly solutionSteps: readonly LocalizedText[];
  readonly visualVerifyAction: VisualVerifyAction;
}

export interface ProblemCatalog {
  readonly schemaVersion: 'sal.problem.v1';
  readonly generatedBy?: string;
  readonly bankVersion?: string;
  readonly author?: string;
  readonly sources?: readonly string[];
  readonly conventions: Readonly<Record<string, string>>;
  readonly problems: readonly OlympiadProblem[];
}

export interface LessonSceneState {
  readonly view: LearningStageView;
  readonly dateUtc: string;
  readonly observer: ProblemObserver;
  readonly highlightOverlay?: string;
  readonly highlightSymbols?: readonly string[];
}

export interface LessonCheckpoint {
  readonly question: LocalizedText;
  readonly options: readonly LocalizedText[];
  readonly correctIndex: number;
  readonly explanation: LocalizedText;
}

export interface LessonStep {
  readonly stepId: string;
  readonly title: LocalizedText;
  readonly body: LocalizedText;
  readonly formula: string;
  readonly sceneState: LessonSceneState;
  readonly checkpoint?: LessonCheckpoint;
}

export interface GuidedLesson {
  readonly id: string;
  readonly order: number;
  readonly difficulty: Difficulty;
  readonly estimatedMinutes: number;
  readonly title: LocalizedText;
  readonly summary: LocalizedText;
  readonly steps: readonly LessonStep[];
}

export interface LessonCatalog {
  readonly schemaVersion: 'sal.lesson.v1';
  readonly generatedBy: string;
  readonly conventions: Readonly<Record<string, string>>;
  readonly lessons: readonly GuidedLesson[];
}

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

const VIEWS: readonly LearningStageView[] = ['sphere', 'map', 'observer', 'gnomon', 'experiments', 'eclipses', 'satellites'];
const DIFFICULTIES: readonly Difficulty[] = ['intro', 'intermediate', 'advanced', 'national', 'ioaa'];
const LOCKABLE_FIELDS: readonly LockableField[] = ['observer.latDeg', 'observer.lonDeg', 'observer.heightM'];
const ID_RE = /^[a-z0-9-]+$/;
const MAX_TEXT = 4000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOnlyKeys(obj: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(obj).every((k) => allowed.includes(k));
}

function isSafeText(value: unknown, maxLen = MAX_TEXT): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || value.length > maxLen) return false;
  // Reject executable URI/script patterns in declarative content (UI also renders text only).
  return !/<script\b|javascript:|vbscript:/i.test(value);
}

function isLocalizedText(value: unknown, maxLen = MAX_TEXT): value is LocalizedText {
  return isRecord(value) && hasOnlyKeys(value, ['en', 'fa']) && isSafeText(value.en, maxLen) && isSafeText(value.fa, maxLen);
}

function isIsoUtcDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) return false;
  return Number.isFinite(Date.parse(value));
}

function isFiniteIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isObserver(value: unknown): value is ProblemObserver {
  if (!isRecord(value) || !hasOnlyKeys(value, ['latDeg', 'lonDeg', 'heightM'])) return false;
  return isFiniteIn(value.latDeg, -90, 90) && isFiniteIn(value.lonDeg, -180, 180) && isFiniteIn(value.heightM, -500, 10_000);
}

function isConventions(value: unknown): value is Readonly<Record<string, string>> {
  if (!isRecord(value)) return false;
  return Object.entries(value).every(([k, v]) => k.length > 0 && k.length <= 64 && isSafeText(v, 240));
}

function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && (DIFFICULTIES as readonly string[]).includes(value);
}

function isStageView(value: unknown): value is LearningStageView {
  return typeof value === 'string' && (VIEWS as readonly string[]).includes(value);
}

function normalizeStageView(value: unknown): LearningStageView | null {
  if (value === 'earth') return 'map';
  return isStageView(value) ? value : null;
}

function isOverlayId(value: unknown): value is string {
  return typeof value === 'string' && ID_RE.test(value) && value.length <= 64;
}

function validateQuestion(q: unknown, path: string): ValidationResult<ProblemQuestion> {
  if (!isRecord(q)) return { ok: false, error: `${path}: expected object` };
  if (q.type === 'numeric') {
    if (!hasOnlyKeys(q, ['id', 'prompt', 'type', 'unit', 'answer', 'tolerance'])) {
      return { ok: false, error: `${path}: unexpected numeric question field` };
    }
    if (typeof q.id !== 'string' || !ID_RE.test(q.id)) return { ok: false, error: `${path}: invalid question id` };
    if (!isLocalizedText(q.prompt, 400)) return { ok: false, error: `${path}: invalid prompt` };
    if (typeof q.unit !== 'string' || q.unit.length > 32 || /<script\b|javascript:|vbscript:/i.test(q.unit)) {
      return { ok: false, error: `${path}: invalid unit` };
    }
    if (typeof q.answer !== 'number' || !Number.isFinite(q.answer)) return { ok: false, error: `${path}: non-finite answer` };
    if (typeof q.tolerance !== 'number' || !Number.isFinite(q.tolerance) || q.tolerance <= 0) {
      return { ok: false, error: `${path}: tolerance must be finite and > 0` };
    }
    return { ok: true, value: q as unknown as NumericQuestion };
  }
  if (q.type === 'choice') {
    if (!hasOnlyKeys(q, ['id', 'prompt', 'type', 'options', 'correctIndex'])) {
      return { ok: false, error: `${path}: unexpected choice question field` };
    }
    if (typeof q.id !== 'string' || !ID_RE.test(q.id)) return { ok: false, error: `${path}: invalid question id` };
    if (!isLocalizedText(q.prompt, 400)) return { ok: false, error: `${path}: invalid prompt` };
    if (!Array.isArray(q.options) || q.options.length < 2 || !q.options.every((opt) => isLocalizedText(opt, 400))) {
      return { ok: false, error: `${path}: invalid options` };
    }
    if (typeof q.correctIndex !== 'number' || !Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= q.options.length) {
      return { ok: false, error: `${path}: correctIndex out of range` };
    }
    return { ok: true, value: q as unknown as ChoiceQuestion };
  }
  return { ok: false, error: `${path}: unsupported question type` };
}

/** Strict runtime validator for declarative `sal.problem.v1` catalogs (zero executable code). */
export function validateProblemCatalog(input: unknown): ValidationResult<ProblemCatalog> {
  if (!isRecord(input) || !hasOnlyKeys(input, ['schemaVersion', 'generatedBy', 'bankVersion', 'author', 'sources', 'conventions', 'problems'])) {
    return { ok: false, error: 'root: invalid structure or unknown key' };
  }
  if (input.schemaVersion !== 'sal.problem.v1') {
    return { ok: false, error: 'schemaVersion: expected sal.problem.v1' };
  }
  if (input.generatedBy !== undefined && !isSafeText(input.generatedBy, 120)) return { ok: false, error: 'generatedBy: invalid' };
  if (input.author !== undefined && !isSafeText(input.author, 120)) return { ok: false, error: 'author: invalid' };
  if (input.bankVersion !== undefined && !isSafeText(input.bankVersion, 32)) return { ok: false, error: 'bankVersion: invalid' };
  if (input.sources !== undefined && (!Array.isArray(input.sources) || !input.sources.every((s) => isSafeText(s, 240)))) {
    return { ok: false, error: 'sources: invalid' };
  }
  if (!isConventions(input.conventions)) return { ok: false, error: 'conventions: invalid' };
  if (!Array.isArray(input.problems) || input.problems.length === 0) {
    return { ok: false, error: 'problems: expected non-empty array' };
  }
  const seenIds = new Set<string>();
  const problems: OlympiadProblem[] = [];
  for (let i = 0; i < input.problems.length; i++) {
    const p = input.problems[i];
    const path = `problems[${i}]`;
    if (!isRecord(p) || !hasOnlyKeys(p, ['id', 'difficulty', 'topic', 'module', 'source', 'title', 'statement', 'initialScene', 'questions', 'hints', 'solutionSteps', 'visualVerifyAction'])) {
      return { ok: false, error: `${path}: invalid object or unknown key` };
    }
    if (typeof p.id !== 'string' || !ID_RE.test(p.id) || p.id.length > 80) return { ok: false, error: `${path}: invalid id` };
    if (seenIds.has(p.id)) return { ok: false, error: `${path}: duplicate id ${p.id}` };
    seenIds.add(p.id);
    if (!isDifficulty(p.difficulty)) return { ok: false, error: `${path}: invalid difficulty` };
    if (!isOverlayId(p.topic) || !isOverlayId(p.module)) return { ok: false, error: `${path}: invalid topic/module` };
    if (p.source !== undefined && !isSafeText(p.source, 200)) return { ok: false, error: `${path}: invalid source` };
    if (!isLocalizedText(p.title, 240)) return { ok: false, error: `${path}: invalid title` };
    if (!isLocalizedText(p.statement, MAX_TEXT)) return { ok: false, error: `${path}: invalid statement` };

    const scene = p.initialScene;
    if (!isRecord(scene) || !hasOnlyKeys(scene, ['view', 'dateUtc', 'observer', 'gnomonHeightM', 'lockedFields'])) {
      return { ok: false, error: `${path}.initialScene: invalid` };
    }
    const normalizedView = normalizeStageView(scene.view);
    if (!normalizedView) return { ok: false, error: `${path}.initialScene.view: invalid` };
    if (!isIsoUtcDate(scene.dateUtc)) return { ok: false, error: `${path}.initialScene.dateUtc: invalid ISO UTC` };
    if (!isObserver(scene.observer)) return { ok: false, error: `${path}.initialScene.observer: invalid` };
    if (scene.gnomonHeightM !== undefined && !isFiniteIn(scene.gnomonHeightM, 0.000001, 1_000_000)) {
      return { ok: false, error: `${path}.initialScene.gnomonHeightM: out of range` };
    }
    if (!Array.isArray(scene.lockedFields) || !scene.lockedFields.every((f) => typeof f === 'string' && (LOCKABLE_FIELDS as readonly string[]).includes(f))) {
      return { ok: false, error: `${path}.initialScene.lockedFields: invalid` };
    }

    if (!Array.isArray(p.questions) || p.questions.length === 0) return { ok: false, error: `${path}.questions: empty` };
    const qIds = new Set<string>();
    const questions: ProblemQuestion[] = [];
    for (let j = 0; j < p.questions.length; j++) {
      const qr = validateQuestion(p.questions[j], `${path}.questions[${j}]`);
      if (!qr.ok) return qr;
      if (qIds.has(qr.value.id)) return { ok: false, error: `${path}.questions[${j}]: duplicate id ${qr.value.id}` };
      qIds.add(qr.value.id);
      questions.push(qr.value);
    }

    if (!Array.isArray(p.hints) || !p.hints.every((h) => isLocalizedText(h, MAX_TEXT))) {
      return { ok: false, error: `${path}.hints: invalid` };
    }
    if (!Array.isArray(p.solutionSteps) || p.solutionSteps.length === 0 || !p.solutionSteps.every((s) => isLocalizedText(s, MAX_TEXT))) {
      return { ok: false, error: `${path}.solutionSteps: invalid` };
    }

    const vva = p.visualVerifyAction;
    if (!isRecord(vva) || !hasOnlyKeys(vva, ['revealLockedFields', 'highlightOverlay', 'showSunPath', 'showGnomonTrace'])) {
      return { ok: false, error: `${path}.visualVerifyAction: invalid` };
    }
    if (vva.revealLockedFields !== undefined && typeof vva.revealLockedFields !== 'boolean') return { ok: false, error: `${path}.visualVerifyAction.revealLockedFields` };
    if (vva.showSunPath !== undefined && typeof vva.showSunPath !== 'boolean') return { ok: false, error: `${path}.visualVerifyAction.showSunPath` };
    if (vva.showGnomonTrace !== undefined && typeof vva.showGnomonTrace !== 'boolean') return { ok: false, error: `${path}.visualVerifyAction.showGnomonTrace` };
    if (vva.highlightOverlay !== undefined && !isOverlayId(vva.highlightOverlay)) return { ok: false, error: `${path}.visualVerifyAction.highlightOverlay` };

    problems.push({
      id: p.id,
      difficulty: p.difficulty,
      topic: p.topic,
      module: p.module,
      ...(typeof p.source === 'string' ? { source: p.source } : {}),
      title: p.title,
      statement: p.statement,
      initialScene: { ...(scene as unknown as ProblemInitialScene), view: normalizedView },
      questions,
      hints: p.hints as unknown as readonly LocalizedText[],
      solutionSteps: p.solutionSteps as unknown as readonly LocalizedText[],
      visualVerifyAction: vva as unknown as VisualVerifyAction,
    });
  }
  return {
    ok: true,
    value: {
      schemaVersion: 'sal.problem.v1',
      ...(typeof input.generatedBy === 'string' ? { generatedBy: input.generatedBy } : {}),
      ...(typeof input.bankVersion === 'string' ? { bankVersion: input.bankVersion } : {}),
      ...(typeof input.author === 'string' ? { author: input.author } : {}),
      ...(Array.isArray(input.sources) ? { sources: input.sources as readonly string[] } : {}),
      conventions: input.conventions,
      problems,
    },
  };
}

/** Strict runtime validator for declarative `sal.lesson.v1` catalogs (zero executable code). */
export function validateLessonCatalog(input: unknown): ValidationResult<LessonCatalog> {
  if (!isRecord(input) || !hasOnlyKeys(input, ['schemaVersion', 'generatedBy', 'conventions', 'lessons'])) {
    return { ok: false, error: 'root: invalid structure or unknown key' };
  }
  if (input.schemaVersion !== 'sal.lesson.v1') {
    return { ok: false, error: 'schemaVersion: expected sal.lesson.v1' };
  }
  if (!isSafeText(input.generatedBy, 120)) return { ok: false, error: 'generatedBy: invalid' };
  if (!isConventions(input.conventions)) return { ok: false, error: 'conventions: invalid' };
  if (!Array.isArray(input.lessons) || input.lessons.length === 0) {
    return { ok: false, error: 'lessons: expected non-empty array' };
  }

  const seenLessonIds = new Set<string>();
  const lessons: GuidedLesson[] = [];
  for (let i = 0; i < input.lessons.length; i++) {
    const l = input.lessons[i];
    const path = `lessons[${i}]`;
    if (!isRecord(l) || !hasOnlyKeys(l, ['id', 'order', 'difficulty', 'estimatedMinutes', 'title', 'summary', 'steps'])) {
      return { ok: false, error: `${path}: invalid object or unknown key` };
    }
    if (typeof l.id !== 'string' || !ID_RE.test(l.id) || l.id.length > 80) return { ok: false, error: `${path}: invalid id` };
    if (seenLessonIds.has(l.id)) return { ok: false, error: `${path}: duplicate id ${l.id}` };
    seenLessonIds.add(l.id);
    if (typeof l.order !== 'number' || !Number.isInteger(l.order) || l.order < 0) return { ok: false, error: `${path}: invalid order` };
    if (!isDifficulty(l.difficulty)) return { ok: false, error: `${path}: invalid difficulty` };
    if (typeof l.estimatedMinutes !== 'number' || !Number.isInteger(l.estimatedMinutes) || l.estimatedMinutes < 1 || l.estimatedMinutes > 240) {
      return { ok: false, error: `${path}: invalid estimatedMinutes` };
    }
    if (!isLocalizedText(l.title, 240)) return { ok: false, error: `${path}: invalid title` };
    if (!isLocalizedText(l.summary, MAX_TEXT)) return { ok: false, error: `${path}: invalid summary` };
    if (!Array.isArray(l.steps) || l.steps.length === 0) return { ok: false, error: `${path}.steps: empty` };

    const seenStepIds = new Set<string>();
    const steps: LessonStep[] = [];
    for (let j = 0; j < l.steps.length; j++) {
      const s = l.steps[j];
      const sp = `${path}.steps[${j}]`;
      if (!isRecord(s) || !hasOnlyKeys(s, ['stepId', 'title', 'body', 'formula', 'sceneState', 'checkpoint'])) {
        return { ok: false, error: `${sp}: invalid object or unknown key` };
      }
      if (typeof s.stepId !== 'string' || !ID_RE.test(s.stepId) || s.stepId.length > 64) return { ok: false, error: `${sp}: invalid stepId` };
      if (seenStepIds.has(s.stepId)) return { ok: false, error: `${sp}: duplicate stepId ${s.stepId}` };
      seenStepIds.add(s.stepId);
      if (!isLocalizedText(s.title, 240)) return { ok: false, error: `${sp}: invalid title` };
      if (!isLocalizedText(s.body, MAX_TEXT)) return { ok: false, error: `${sp}: invalid body` };
      if (!isSafeText(s.formula, 400)) return { ok: false, error: `${sp}: invalid formula` };

      const ss = s.sceneState;
      if (!isRecord(ss) || !hasOnlyKeys(ss, ['view', 'dateUtc', 'observer', 'highlightOverlay', 'highlightSymbols'])) {
        return { ok: false, error: `${sp}.sceneState: invalid` };
      }
      if (!isStageView(ss.view)) return { ok: false, error: `${sp}.sceneState.view: invalid` };
      if (!isIsoUtcDate(ss.dateUtc)) return { ok: false, error: `${sp}.sceneState.dateUtc: invalid` };
      if (!isObserver(ss.observer)) return { ok: false, error: `${sp}.sceneState.observer: invalid` };
      if (ss.highlightOverlay !== undefined && !isOverlayId(ss.highlightOverlay)) return { ok: false, error: `${sp}.sceneState.highlightOverlay: invalid` };
      if (ss.highlightSymbols !== undefined && (!Array.isArray(ss.highlightSymbols) || !ss.highlightSymbols.every((sym) => typeof sym === 'string' && sym.length > 0 && sym.length <= 24))) {
        return { ok: false, error: `${sp}.sceneState.highlightSymbols: invalid` };
      }

      if (s.checkpoint !== undefined) {
        const cp = s.checkpoint;
        if (!isRecord(cp) || !hasOnlyKeys(cp, ['question', 'options', 'correctIndex', 'explanation'])) {
          return { ok: false, error: `${sp}.checkpoint: invalid` };
        }
        if (!isLocalizedText(cp.question, 600)) return { ok: false, error: `${sp}.checkpoint.question: invalid` };
        if (!Array.isArray(cp.options) || cp.options.length < 2 || !cp.options.every((opt) => isLocalizedText(opt, 400))) {
          return { ok: false, error: `${sp}.checkpoint.options: invalid` };
        }
        if (typeof cp.correctIndex !== 'number' || !Number.isInteger(cp.correctIndex) || cp.correctIndex < 0 || cp.correctIndex >= cp.options.length) {
          return { ok: false, error: `${sp}.checkpoint.correctIndex: out of range` };
        }
        if (!isLocalizedText(cp.explanation, MAX_TEXT)) return { ok: false, error: `${sp}.checkpoint.explanation: invalid` };
      }
      steps.push(s as unknown as LessonStep);
    }

    lessons.push({
      id: l.id,
      order: l.order,
      difficulty: l.difficulty,
      estimatedMinutes: l.estimatedMinutes,
      title: l.title,
      summary: l.summary,
      steps,
    });
  }
  return {
    ok: true,
    value: {
      schemaVersion: 'sal.lesson.v1',
      generatedBy: input.generatedBy,
      conventions: input.conventions,
      lessons,
    },
  };
}

export type NumericGrade =
  | { readonly status: 'invalid' }
  | { readonly status: 'correct' | 'incorrect'; readonly parsed: number; readonly error: number; readonly expected: number; readonly tolerance: number };

/** Grades a typed numeric answer (supports Persian/Arabic-Indic digits and decimal comma). */
export function gradeNumericAnswer(rawInput: string, expected: number, tolerance: number): NumericGrade {
  if (!Number.isFinite(expected) || !Number.isFinite(tolerance) || tolerance < 0) return { status: 'invalid' };
  const parsed = parseUserNumber(rawInput);
  if (parsed === null) return { status: 'invalid' };
  const error = Math.abs(parsed - expected);
  return {
    status: error <= tolerance ? 'correct' : 'incorrect',
    parsed,
    error,
    expected,
    tolerance,
  };
}

export function gradeChoiceAnswer(selectedIndex: number | null, correctIndex: number): 'unanswered' | 'correct' | 'incorrect' {
  if (selectedIndex === null || !Number.isInteger(selectedIndex)) return 'unanswered';
  return selectedIndex === correctIndex ? 'correct' : 'incorrect';
}
