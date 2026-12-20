import type { ProofStep } from '../../core/problems/teachingTopics';
import { useI18n } from '../i18n/useI18n';

/**
 * Generous, refined proof & formula reader (Stage P25 Part 2.2):
 * - Classical serif math styling (`.math-block`) always isolated LTR.
 * - Clean numbered derivation steps with comfortable Inter/Vazirmatn prose sizing.
 */
export function ProofReader({
  formula,
  body,
  proofSteps,
}: {
  readonly formula: string;
  readonly body: string;
  readonly proofSteps: readonly ProofStep[];
}) {
  const { language } = useI18n();
  const fa = language === 'fa';

  return (
    <div className="proof-reader" data-testid="proof-reader">
      <div className="math-block" dir="ltr" data-testid="lesson-formula">
        <span className="math-expr">{formula}</span>
      </div>
      <p className="proof-reader__intro">{body}</p>
      {proofSteps.length > 0 && (
        <ol className="proof-steps" aria-label={fa ? 'مراحل اثبات' : 'Proof steps'}>
          {proofSteps.map((ps, idx) => (
            <li key={idx} className="proof-card">
              <div className="proof-card__head">
                <span className="proof-card__num num" dir="ltr">{idx + 1}</span>
                <strong>{ps.heading[language]}</strong>
              </div>
              <p className="proof-card__body">{ps.body[language]}</p>
              {ps.equation && (
                <div className="math-block math-block--step" dir="ltr">
                  <span className="math-expr">{ps.equation}</span>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
