import { useEffect, useRef, useState } from 'react';
import { parseUserNumber } from '../../core/coordinates/eqjInput';

export interface InlineEditableNumberProps {
  readonly value: number;
  readonly display: string;
  readonly min: number;
  readonly max: number;
  readonly suffix?: string;
  readonly ariaLabel: string;
  readonly testId?: string;
  readonly wrap360?: boolean;
  readonly onCommit: (value: number) => void;
}

function formatEditableValue(value: number): string {
  if (!Number.isFinite(value)) return '0';
  // Clean fixed/trimmed decimal string (never scientific notation for typical orbital parameters).
  const rounded = Number(value.toFixed(6));
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Natural click-to-edit inline numeric readout:
 * - Renders cleanly as plain tabular text with a subtle hover underline.
 * - Keeps `draft` continuously synced with the live `value` prop whenever unfocused (after presets,
 *   sliders, or external updates) and always initializes from the live `value` on click.
 * - Confirms on Enter or blur (skipping redundant commit if unchanged); cancels on Escape.
 */
export function InlineEditableNumber({
  value,
  display,
  min,
  max,
  suffix = '',
  ariaLabel,
  testId,
  wrap360 = false,
  onCommit,
}: InlineEditableNumberProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => formatEditableValue(value));
  const [invalid, setInvalid] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const canceledRef = useRef(false);
  const initialDraftRef = useRef('');
  const latestValueRef = useRef(value);
  latestValueRef.current = value;

  useEffect(() => {
    if (!editing) {
      setDraft(formatEditableValue(value));
    }
  }, [value, editing]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const startEdit = () => {
    canceledRef.current = false;
    setInvalid(false);
    const live = formatEditableValue(latestValueRef.current);
    initialDraftRef.current = live;
    setDraft(live);
    setEditing(true);
  };

  const commit = () => {
    if (canceledRef.current) {
      canceledRef.current = false;
      setEditing(false);
      setInvalid(false);
      return;
    }
    const trimmed = draft.trim();
    if (trimmed === initialDraftRef.current) {
      setInvalid(false);
      setEditing(false);
      return;
    }
    const parsed = parseUserNumber(trimmed);
    if (parsed === null) {
      setInvalid(true);
      setEditing(false);
      return;
    }
    let next = parsed;
    if (wrap360) {
      next = ((next % 360) + 360) % 360;
    } else if (next < min || next > max) {
      setInvalid(true);
      setEditing(false);
      return;
    }
    setInvalid(false);
    setEditing(false);
    onCommit(next);
  };

  if (editing) {
    return (
      <span className="inline-num inline-num--editing">
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          dir="ltr"
          className="inline-num__input num"
          aria-label={ariaLabel}
          data-testid={testId ? `${testId}-input` : undefined}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (invalid) setInvalid(false);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              canceledRef.current = true;
              setEditing(false);
              setInvalid(false);
            }
          }}
        />
        {suffix && <span className="inline-num__suffix num" dir="ltr">{suffix}</span>}
      </span>
    );
  }

  return (
    <button
      type="button"
      className={`inline-num__btn num${invalid ? ' is-invalid' : ''}`}
      dir="ltr"
      aria-label={ariaLabel}
      title={`${ariaLabel} (${min}–${max})`}
      data-testid={testId}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        startEdit();
      }}
    >
      {display}
    </button>
  );
}
