/** Linear undo/redo history of immutable snapshots (pure). */
export interface History<T> {
  readonly past: readonly HistoryEntry<T>[];
  readonly present: T;
  readonly future: readonly HistoryEntry<T>[];
}

export interface HistoryEntry<T> {
  readonly state: T;
  /** Describes the change that LEFT this state (shown as "Undo: …"). */
  readonly label: string;
}

export const HISTORY_LIMIT = 200;

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

/** Records a new present; clears the redo branch. A no-op change (same object) records nothing. */
export function pushHistory<T>(history: History<T>, next: T, label: string): History<T> {
  if (next === history.present) return history;
  const past = [...history.past, { state: history.present, label }];
  return { past: past.length > HISTORY_LIMIT ? past.slice(past.length - HISTORY_LIMIT) : past, present: next, future: [] };
}

export function undo<T>(history: History<T>): History<T> {
  const last = history.past[history.past.length - 1];
  if (!last) return history;
  return { past: history.past.slice(0, -1), present: last.state, future: [{ state: history.present, label: last.label }, ...history.future] };
}

export function redo<T>(history: History<T>): History<T> {
  const next = history.future[0];
  if (!next) return history;
  return { past: [...history.past, { state: history.present, label: next.label }], present: next.state, future: history.future.slice(1) };
}

export const canUndo = <T>(history: History<T>): boolean => history.past.length > 0;
export const canRedo = <T>(history: History<T>): boolean => history.future.length > 0;
export const undoLabel = <T>(history: History<T>): string | undefined => history.past[history.past.length - 1]?.label;
export const redoLabel = <T>(history: History<T>): string | undefined => history.future[0]?.label;
