export interface SegmentedOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly title?: string;
  readonly disabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string> {
  readonly value: T;
  readonly options: readonly SegmentedOption<T>[];
  readonly onChange: (value: T) => void;
  readonly ariaLabel?: string;
  readonly testId?: string;
  readonly className?: string;
  readonly disabled?: boolean;
  readonly dir?: 'ltr' | 'rtl';
}

/**
 * Uniform monochrome segmented pill control for compact 2–4 option choices (Stage P24.5).
 */
export function SegmentedControl<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  testId,
  className = '',
  disabled = false,
  dir,
}: SegmentedControlProps<T>) {
  return (
    <div
      className={`segmented seg-pills${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={ariaLabel}
      data-testid={testId}
      data-value={value}
      dir={dir}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            className="button button--small seg-pills__btn"
            aria-pressed={active}
            disabled={disabled || opt.disabled}
            title={opt.title ?? opt.label}
            data-option-value={opt.value}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
