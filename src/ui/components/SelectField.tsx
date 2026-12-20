import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';

export interface SelectOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface SelectFieldProps<T extends string = string> {
  readonly id?: string;
  readonly value: T;
  readonly options: readonly SelectOption<T>[];
  readonly onChange: (value: T) => void;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly ariaLabel?: string;
  readonly ariaDescribedBy?: string;
  readonly testId?: string;
  readonly className?: string;
}

/**
 * Pure React accessible dropdown replacing raw OS `<select>` menus for 5+ option lists (Stage P24.5).
 * Portals into the enclosing modal `<dialog>` (when present) so options sit inside the top layer,
 * and avoids injecting any inline `<style>` tags so strict CSP (`style-src 'self'`) stays 100% clean.
 */
export function SelectField<T extends string = string>({
  id,
  value,
  options,
  onChange,
  placeholder,
  disabled = false,
  ariaLabel,
  ariaDescribedBy,
  testId,
  className = '',
}: SelectFieldProps<T>) {
  const { language } = useI18n();
  const dir = language === 'fa' ? 'rtl' : 'ltr';
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const current = options.find((opt) => opt.value === value);

  const openMenu = () => {
    if (disabled) return;
    const host = btnRef.current?.closest('dialog') ?? document.body;
    setPortalTarget(host);
    const idx = options.findIndex((o) => o.value === value && !o.disabled);
    const firstEnabled = options.findIndex((o) => !o.disabled);
    setActiveIndex(idx >= 0 ? idx : Math.max(0, firstEnabled));
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const btn = btnRef.current;
      const list = listRef.current;
      if (!btn || !list) return;
      const rect = btn.getBoundingClientRect();
      list.style.minWidth = `${Math.max(140, Math.round(rect.width))}px`;
      const maxH = Math.min(320, Math.floor(window.innerHeight * 0.6));
      list.style.maxHeight = `${maxH}px`;
      const listRect = list.getBoundingClientRect();
      const leftCandidate = dir === 'rtl' ? rect.right - listRect.width : rect.left;
      const left = Math.max(8, Math.min(window.innerWidth - listRect.width - 8, leftCandidate));
      const spaceBelow = window.innerHeight - rect.bottom - 8;
      const top =
        spaceBelow >= listRect.height || spaceBelow >= rect.top
          ? Math.max(8, Math.min(window.innerHeight - listRect.height - 8, rect.bottom + 4))
          : Math.max(8, rect.top - listRect.height - 4);
      list.style.left = `${Math.round(left)}px`;
      list.style.top = `${Math.round(top)}px`;
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, dir, options.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (btnRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        btnRef.current?.focus();
      } else if (event.key === 'Tab') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const moveActive = (delta: 1 | -1) => {
    if (options.length === 0) return;
    let next = activeIndex;
    for (let i = 0; i < options.length; i += 1) {
      next = (next + delta + options.length) % options.length;
      if (!options[next]?.disabled) {
        setActiveIndex(next);
        return;
      }
    }
  };

  const commitIndex = (idx: number) => {
    const opt = options[idx];
    if (!opt || opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    btnRef.current?.focus();
  };

  return (
    <>
      <button
        ref={btnRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        disabled={disabled}
        className={`select-field__trigger${className ? ` ${className}` : ''}`}
        data-testid={testId}
        data-value={value}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={(event) => {
          if (disabled) return;
          if (!open) {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              openMenu();
            }
            return;
          }
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            moveActive(1);
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            moveActive(-1);
          } else if (event.key === 'Home') {
            event.preventDefault();
            const first = options.findIndex((o) => !o.disabled);
            if (first >= 0) setActiveIndex(first);
          } else if (event.key === 'End') {
            event.preventDefault();
            for (let i = options.length - 1; i >= 0; i -= 1) {
              if (!options[i]?.disabled) {
                setActiveIndex(i);
                break;
              }
            }
          } else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            commitIndex(activeIndex);
          }
        }}
      >
        <span className="select-field__value">{current ? current.label : (placeholder ?? '—')}</span>
        <ChevronDown size={13} strokeWidth={1.6} className="select-field__chevron" aria-hidden="true" />
      </button>
      {open &&
        portalTarget &&
        createPortal(
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            dir={dir}
            aria-label={ariaLabel}
            className="select-field__content select-field__content--fixed"
            data-sal-overlay="select"
            data-testid={testId ? `${testId}-menu` : undefined}
          >
            {options.map((opt, idx) => {
              const selected = opt.value === value;
              const highlighted = idx === activeIndex;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={opt.disabled ?? false}
                  data-option-value={opt.value}
                  data-highlighted={highlighted ? '' : undefined}
                  className={`select-field__item${selected ? ' is-selected' : ''}`}
                  onMouseEnter={() => {
                    if (!opt.disabled) setActiveIndex(idx);
                  }}
                  onClick={() => commitIndex(idx)}
                >
                  <span className="select-field__check" aria-hidden="true">
                    {selected && <Check size={12} strokeWidth={2} />}
                  </span>
                  <span className="select-field__item-label">{opt.label}</span>
                </button>
              );
            })}
          </div>,
          portalTarget,
        )}
    </>
  );
}
