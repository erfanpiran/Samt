export interface ClampedPopoverPos {
  readonly left: number;
  readonly top: number;
  readonly maxHeight: number;
}

/**
 * Computes viewport-clamped `position: fixed` coordinates for any floating popover, dropdown, or menu.
 * Guarantees an `8px` safety margin from every viewport edge in both LTR and RTL at desktop and mobile sizes,
 * flipping above the trigger when there is more vertical space above than below.
 */
export function clampPopoverRect(
  triggerRect: DOMRect,
  popoverWidth: number,
  popoverHeight: number,
  dir: 'ltr' | 'rtl',
  margin = 8,
  gap = 6,
): ClampedPopoverPos {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const maxWidth = Math.max(120, vw - margin * 2);
  const w = Math.min(popoverWidth, maxWidth);

  const preferredLeft = dir === 'rtl' ? triggerRect.right - w : triggerRect.left;
  const left = Math.max(margin, Math.min(vw - w - margin, preferredLeft));

  const spaceBelow = Math.max(0, vh - triggerRect.bottom - margin - gap);
  const spaceAbove = Math.max(0, triggerRect.top - margin - gap);
  const placeBelow = spaceBelow >= popoverHeight || spaceBelow >= spaceAbove;
  const maxHeight = Math.max(120, placeBelow ? spaceBelow : spaceAbove);
  const effectiveH = Math.min(popoverHeight, maxHeight);

  const rawTop = placeBelow ? triggerRect.bottom + gap : triggerRect.top - effectiveH - gap;
  const top = Math.max(margin, Math.min(vh - effectiveH - margin, rawTop));

  return {
    left: Math.round(left),
    top: Math.round(top),
    maxHeight: Math.round(maxHeight),
  };
}
