import { useEffect } from 'react';
import { useConstructionStore } from '../state/constructionStore';

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** True when the key event targets a text field, so editing shortcuts must be left to the field itself. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return !!element?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
}

/**
 * Window-level construction shortcuts: Ctrl+Z undo, Ctrl+Y / Ctrl+Shift+Z redo, Delete/Backspace delete the selection,
 * Esc cancels the current tool step. Ignored while typing in any field (the field's own undo keeps working) and during
 * IME composition. Only Ctrl is used on Windows/Linux (never the Windows key), so OS shortcuts such as PrintScreen or
 * Win+Shift+S are untouched; no other key is intercepted.
 */
export function useConstructionShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      // Native modal focus does not stop bubbling keyboard events reaching window.
      // A Delete/Undo on a dialog button must never mutate the background construction.
      if (event.defaultPrevented || event.isComposing || isTypingTarget(event.target) || document.querySelector('dialog[open], [data-sal-overlay]')) return;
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
      } else if (event.key === 'Escape' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        store.cancelTool();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
