import { Eye, Moon, Sun } from 'lucide-react';
import { useLabStore, type AppTheme } from '../../state/labStore';
import { useI18n } from '../i18n/useI18n';

export interface ThemeSegmentedPickerProps {
  /** Base `data-testid` for the group; buttons get `${testId}-light|dark|red`. */
  readonly testId?: string;
  readonly compact?: boolean;
  readonly showLabels?: boolean;
  readonly className?: string;
}

const THEME_OPTIONS: readonly { readonly value: AppTheme; readonly en: string; readonly fa: string; readonly Icon: typeof Sun }[] = [
  { value: 'light', en: 'Light', fa: 'روشن', Icon: Sun },
  { value: 'dark', en: 'Dark', fa: 'تاریک', Icon: Moon },
  { value: 'red', en: 'Red Night-Vision', fa: 'قرمز شبانه', Icon: Eye },
];

/**
 * Direct 3-way segmented theme picker (`Sun` Light | `Moon` Dark | `Eye` Red Night-Vision).
 * Users can jump directly between Light and Dark without ever cycling through Red Night-Vision.
 */
export function ThemeSegmentedPicker({
  testId = 'quick-theme',
  compact = false,
  showLabels = false,
  className = '',
}: ThemeSegmentedPickerProps) {
  const appTheme = useLabStore((s) => s.appTheme);
  const setAppTheme = useLabStore((s) => s.setAppTheme);
  const { language } = useI18n();
  const fa = language === 'fa';

  return (
    <div
      className={`theme-segmented${compact ? ' is-compact' : ''}${className ? ` ${className}` : ''}`}
      role="group"
      dir="ltr"
      aria-label={fa ? 'تم برنامه' : 'Application theme'}
      data-testid={testId}
      data-value={appTheme}
    >
      {THEME_OPTIONS.map(({ value, en, fa: faLabel, Icon }) => {
        const label = fa ? faLabel : en;
        const active = appTheme === value;
        return (
          <button
            key={value}
            type="button"
            className={`theme-segmented__btn theme-segmented__btn--${value}${active ? ' is-active' : ''}`}
            aria-pressed={active}
            aria-label={label}
            title={label}
            data-testid={`${testId}-${value}`}
            data-option-value={value}
            onClick={() => setAppTheme(value)}
          >
            <Icon size={compact ? 13 : 14} strokeWidth={1.7} aria-hidden="true" />
            {showLabels && <span>{value === 'red' ? (fa ? 'قرمز' : 'Red') : label}</span>}
          </button>
        );
      })}
    </div>
  );
}
