import { useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import type { ObjectInfoViewModel } from '../objectInfoModel';

/**
 * Compact, non-blocking floating Object Info Card shown when clicking any selectable object on the 3D sphere
 * (Sun, Moon, Zenith, poles, equinoxes, cardinals, constructed geometry, polar triangle).
 */
export function ObjectInfoCard({
  model,
  language,
  onClose,
}: {
  model: ObjectInfoViewModel;
  language: 'en' | 'fa';
  onClose: () => void;
}) {
  const fa = language === 'fa';
  const [expanded, setExpanded] = useState(false);

  return (
    <aside
      className="object-info-card"
      data-testid="object-info-card"
      data-object-key={model.key}
      role="region"
      aria-label={model.title}
    >
      <div className="object-info-card__head">
        <div className="object-info-card__titles">
          <span className="object-info-card__cat" data-testid="object-info-category">{model.category}</span>
          <strong className="object-info-card__title" data-testid="object-info-title">{model.title}</strong>
        </div>
        <button
          type="button"
          className="icon-button object-info-card__close"
          data-testid="object-info-close"
          aria-label={fa ? 'بستن کارت اطلاعات' : 'Close info card'}
          title={fa ? 'بستن' : 'Close'}
          onClick={onClose}
        >
          <X size={14} strokeWidth={1.7} aria-hidden="true" />
        </button>
      </div>

      {model.description && (
        <p className="object-info-card__desc">{model.description}</p>
      )}

      <dl className="object-info-card__grid">
        {model.primary.map((row) => (
          <div key={row.label} className="object-info-card__row">
            <dt>{row.label}</dt>
            <dd className={row.ltr ? 'num' : undefined} dir={row.ltr ? 'ltr' : undefined}>{row.value}</dd>
          </div>
        ))}
      </dl>

      {model.additional.length > 0 && (
        <>
          <button
            type="button"
            className="object-info-card__more"
            data-testid="object-info-more"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            <span>{fa ? 'اطلاعات بیشتر' : 'Additional info'}</span>
            {expanded ? <ChevronUp size={13} strokeWidth={1.7} aria-hidden="true" /> : <ChevronDown size={13} strokeWidth={1.7} aria-hidden="true" />}
          </button>
          {expanded && (
            <dl className="object-info-card__details" data-testid="object-info-details">
              {model.additional.map((row) => (
                <div key={row.label} className="object-info-card__row">
                  <dt>{row.label}</dt>
                  <dd className={row.ltr ? 'num' : undefined} dir={row.ltr ? 'ltr' : undefined}>{row.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
    </aside>
  );
}
