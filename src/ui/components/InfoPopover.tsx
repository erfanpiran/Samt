import { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n/useI18n';
import { clampPopoverRect } from '../viewportPosition';

export interface InfoPopoverProps {
  readonly text: string;
  readonly label?: string;
  readonly testId?: string;
}

/**
 * Crisp 16px monochrome `?` button that reveals a calm, floating 1–3 sentence explanation on demand.
 * Closes cleanly on Escape or click-outside; zero external dependencies, strict CSP safe.
 */
export function InfoPopover({ text, label = 'More info', testId }: InfoPopoverProps) {
  const { dir } = useI18n();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const popId = useId();

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = btnRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popH = popRef.current?.scrollHeight || 110;
      setPos(clampPopoverRect(rect, 260, popH, dir, 8, 6));
    };
    place();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (btnRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, dir]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="info-popover__trigger"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        data-testid={testId}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <HelpCircle size={15} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={popRef}
            id={popId}
            role="dialog"
            dir={dir}
            aria-label={label}
            className="info-popover__card"
            data-testid="info-popover"
            style={{ top: pos.top, left: pos.left, maxHeight: pos.maxHeight }}
          >
            {text}
          </div>,
          document.body,
        )}
    </>
  );
}
