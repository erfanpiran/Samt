import { useEffect } from 'react';
import { useConstructionStore } from '../state/constructionStore';
import { useLabStore } from '../state/labStore';

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** True when the key event targets a text field, so editing shortcuts must be left to the field itself. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return !!element?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
}

/**
 * Window-level construction & workspace shortcuts: Ctrl+Z undo, Ctrl+Y / Ctrl+Shift+Z redo,
 * Delete/Backspace delete the selection, F toggles Full-Screen Focus mode, Esc cancels the active
 * tool step (or dismisses the Object Info card, or exits Focus mode).
 */
export function useConstructionShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      // Native modal focus does not stop bubbling keyboard events reaching window.
      // A Delete/Undo on a dialog button must never mutate the background construction.
      const targetEl = event.target as HTMLElement | null;
      if (event.defaultPrevented || event.isComposing || isTypingTarget(event.target) || document.querySelector('dialog[open], [data-sal-overlay]') || targetEl?.closest?.('[data-testid="control-center-drawer"]')) return;
      const modifier = IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      const key = event.key.toLowerCase();
      const store = useConstructionStore.getState();
      if (modifier && !event.altKey && key === 'z' && !event.shiftKey) {
        event.preventDefault();
        store.undo();
      } else if (modifier && !event.altKey && (key === 'y' || (key === 'z' && event.shiftKey))) {
        event.preventDefault();
        store.redo();
      } else if (!event.ctrlKey && !event.metaKey && !event.altKey && (event.key === 'Delete' || event.key === 'Backspace')) {
        if (store.selection.length > 0) {
          event.preventDefault();
          store.deleteSelection();
        }
      } else if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && key === 'f') {
        event.preventDefault();
        const lab = useLabStore.getState();
        lab.setWorkspaceLayout(lab.workspaceLayout === 'focus' ? 'standard' : 'focus');
      } else if (event.key === 'Escape' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (store.toolState.tool !== 'select' || store.toolState.picks.length > 0) {
          store.cancelTool();
        } else if (document.querySelector('[data-testid="object-info-card"]')) {
          window.dispatchEvent(new CustomEvent('sal:dismiss-object-info'));
        } else if (useLabStore.getState().workspaceLayout === 'focus') {
          useLabStore.getState().setWorkspaceLayout('standard');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
