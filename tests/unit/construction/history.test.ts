import { describe, expect, it } from 'vitest';
import { HISTORY_LIMIT, canRedo, canUndo, createHistory, pushHistory, redo, redoLabel, undo, undoLabel } from '../../../src/core/construction';

describe('undo/redo history', () => {
  it('undo and redo walk the snapshots; a new change clears redo', () => {
    let h = createHistory(0);
    h = pushHistory(h, 1, 'one');
    h = pushHistory(h, 2, 'two');
    expect(undoLabel(h)).toBe('two');
    h = undo(h);
    expect(h.present).toBe(1);
    expect(redoLabel(h)).toBe('two');
    h = redo(h);
    expect(h.present).toBe(2);
    h = undo(undo(h));
    expect(h.present).toBe(0);
    expect(canUndo(h)).toBe(false);
    h = pushHistory(h, 5, 'five');
    expect(canRedo(h)).toBe(false);
    expect(undo(undo(h)).present).toBe(0);
  });

  it('no-op changes are not recorded; the history is bounded', () => {
    const state = { a: 1 };
    let h = createHistory(state);
    expect(pushHistory(h, state, 'same')).toBe(h);
    for (let i = 0; i < HISTORY_LIMIT + 50; i += 1) h = pushHistory(h, { a: i }, `#${i}`);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
  });
});
