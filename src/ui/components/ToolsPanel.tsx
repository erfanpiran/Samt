import type { ComponentType } from 'react';
import { Circle, CircleDot, MapPin, MousePointer2, Redo2, Spline, Triangle, Undo2 } from 'lucide-react';
import { PanelResize } from './PanelResize';
import { canRedo, canUndo, redoLabel, toolInstruction, undoLabel, TOOL_IDS, type ExampleId, type ToolId } from '../../core/construction';
import { loadCatalogPreset } from '../../state/presetStore';
import { useConstructionStore } from '../../state/constructionStore';
import { messageKey } from '../format';
import { useI18n } from '../i18n/useI18n';
import type { MessageKey } from '../i18n/messages';
import { InfoPopover } from './InfoPopover';
import { NumericInput } from './NumericInput';
import { PresetPanel } from './PresetPanel';
import { TriangleSolverPanel } from './TriangleSolverPanel';

export const TOOL_LABELS: Readonly<Record<ToolId, MessageKey>> = {
  select: 'tools.select',
  point: 'tools.point',
  arc: 'tools.arc',
  triangle: 'tools.triangle',
  'great-circle': 'tools.greatCircle',
  'small-circle': 'tools.smallCircle',
};

const TOOL_ICONS: Readonly<Record<ToolId, ComponentType<{ size?: number; strokeWidth?: number | string; 'aria-hidden'?: boolean | 'true' | 'false' }>>> = {
  select: MousePointer2,
  point: MapPin,
  arc: Spline,
  triangle: Triangle,
  'great-circle': Circle,
  'small-circle': CircleDot,
};

export function ToolsPanel() {
  const { t, language } = useI18n();
  const fa = language === 'fa';
  const toolState = useConstructionStore((s) => s.toolState);
  const message = useConstructionStore((s) => s.message);
  const history = useConstructionStore((s) => s.history);
  const farSide = useConstructionStore((s) => s.farSide);
  const actions = useConstructionStore.getState;
  const instruction = toolInstruction(toolState);
  const undoWhat = undoLabel(history);
  const loadExample = (id: ExampleId): void => {
    loadCatalogPreset(id);
  };
  const redoWhat = redoLabel(history);

  return (
    <aside className="panel panel--tools" aria-labelledby="tools-title">
      <div className="section-head-inline">
        <h2 id="tools-title">{t('tools.title')}</h2>
        <InfoPopover
          label={fa ? 'راهنمای ابزارهای ساخت' : 'Construction tools help'}
          text={
            fa
              ? 'یک ابزار را انتخاب کنید و روی کره کلیک کنید تا نقطه، کمان، مثلث یا دایره رسم شود. در نمای ناظر می‌توانید آسمان را از داخل زمین ببینید.'
              : 'Pick a tool and click the sphere to place points, arcs, triangles, or circles. Switch to Observer view to look outward from your site.'
          }
        />
      </div>
      {history.present.order.length===0 && <p className="note" data-testid="first-use-hint">{fa?'این کره، جهت‌های آسمان را از بیرون نشان می‌دهد. برای شروع «نقطه» را انتخاب و روی کره کلیک کنید؛ برای دیدن آسمان از محل ناظر، «نمای ناظر» را باز کنید.':'This sphere shows sky directions from outside. Start with Point and click the sphere; use Observer view to look at the sky from your location.'}</p>}
      <details className="accordion"><summary>{fa?'راهنمای ساخت و بررسی':'How to construct and inspect'}</summary><p className="note">{fa?'ابزار را انتخاب کنید، روی کره نقطه بسازید یا نقاط موجود را انتخاب کنید؛ سپس مقدارها را در پنل اطلاعات ببینید. برای حل عددی مثلث، بخش «حل مثلث کروی» را باز کنید.':'Choose a tool, place points on the sphere or pick existing points, then inspect the selected object. For a numerical triangle, open Solve a spherical triangle below.'}</p></details>
      <div className="tool-grid" role="toolbar" aria-label={t('tools.title')}>
        {TOOL_IDS.map((tool) => {
          const Icon = TOOL_ICONS[tool];
          const label = t(TOOL_LABELS[tool]);
          return (
            <button
              key={tool}
              type="button"
              className={`tool tool--${tool}`}
              aria-pressed={toolState.tool === tool}
              aria-label={label}
              title={label}
              data-tool={tool}
              onClick={() => actions().setTool(tool)}
            >
              <Icon size={15} strokeWidth={1.5} aria-hidden="true" />
              <span className="tool__label">{label}</span>
            </button>
          );
        })}
      </div>
      <p className="tool-hint" data-testid="tool-hint">
        {t(messageKey(instruction.key, 'tool.select.hint'), instruction.params)}
      </p>
      {message && (
        <p className={`tool-message tool-message--${message.kind}`} role="status" data-testid="tool-message">
          {t(messageKey(message.key, 'err.invalid-parameter'), message.params)}
        </p>
      )}

      <div className="history-buttons">
        <button
          type="button"
          className="button button--small"
          disabled={!canUndo(history)}
          onClick={() => actions().undo()}
          title={t('tools.undoTitle', { what: undoWhat ? `: ${undoWhat}` : '' })}
          aria-label={t('tools.undo')}
          data-testid="undo"
        >
          <Undo2 size={14} strokeWidth={1.5} aria-hidden="true" />
          <span className="btn-label">{t('tools.undo')}</span>
        </button>
        <button
          type="button"
          className="button button--small"
          disabled={!canRedo(history)}
          onClick={() => actions().redo()}
          title={t('tools.redoTitle', { what: redoWhat ? `: ${redoWhat}` : '' })}
          aria-label={t('tools.redo')}
          data-testid="redo"
        >
          <Redo2 size={14} strokeWidth={1.5} aria-hidden="true" />
          <span className="btn-label">{t('tools.redo')}</span>
        </button>
      </div>

      <label className="check" title={t('tools.farSideHelp')}>
        <input type="checkbox" checked={farSide} onChange={(e) => actions().setFarSide(e.target.checked)} data-testid="far-side" />
        <span>{t('tools.farSide')}</span>
      </label>

      <TriangleSolverPanel />
      <NumericInput />

      <section aria-labelledby="examples-title">
        <h3 id="examples-title">{t('examples.title')}</h3>
        <div className="numeric__actions">
          <button type="button" className="button button--small" data-example="octant" onClick={() => loadExample('octant')}>
            {t('examples.octant')}
          </button>
          <button type="button" className="button button--small" data-example="great-vs-small" onClick={() => loadExample('great-vs-small')}>
            {t('examples.greatVsSmall')}
          </button>
        </div>
      </section>

      <PresetPanel />

      <p className="note">{t('tools.shortcuts')}</p>
      <p className="note">{t('tools.note')}</p>
    <PanelResize panel="tools" /></aside>
  );
}
