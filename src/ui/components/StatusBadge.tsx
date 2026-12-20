import { useI18n } from '../i18n/useI18n';

/** Marks features that are not implemented yet so they never look active or complete. */
export function PlannedBadge({ stage }: { stage: string }) {
  const { t } = useI18n();
  return (
    <span className="badge badge--planned" title={t('status.notImplementedNote')}>
      {t('status.plannedStage', { stage })}
    </span>
  );
}

export function ActiveBadge() {
  const { t } = useI18n();
  return <span className="badge badge--active">{t('status.implemented')}</span>;
}

export function Num({ children }: { children: React.ReactNode }) {
  return (
    <bdi dir="ltr" className="num">
      {children}
    </bdi>
  );
}
