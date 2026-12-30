import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronRight,
  ChevronLeft,
  Circle,
  CircleDot,
  Layers,
  Magnet,
  MapPin,
  Minimize2,
  MousePointer2,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Satellite,
  SlidersHorizontal,
  Spline,
  Tags,
  Triangle,
  Undo2,
  X,
} from 'lucide-react';
import { SPEEDS, windowFraction } from '../../core/time/playback';
import { formatDateTimeFields, zonedFields } from '../../core/time/zonedTime';
import { canRedo, canUndo, TOOL_IDS, type ToolId } from '../../core/construction';
import { useConstructionStore } from '../../state/constructionStore';
import { useGnomonStore } from '../../state/gnomonStore';
import { useLabStore, type StageView } from '../../state/labStore';
import { useObserverStore } from '../../state/observerStore';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { usePlaybackStore } from '../../state/playbackStore';
import { useSkyViewStore } from '../../state/skyViewStore';
import { useProjectionsStore } from '../projections/projectionState';
import { useI18n, type Translate } from '../i18n/useI18n';
import {
  AnalemmaIcon,
  EarthMapIcon,
  GnomonIcon,
  ObserverHorizonIcon,
  SatelliteIcon,
  SphereIcon,
} from '../icons/astronomyIcons';
import { TOOL_LABELS } from './ToolsPanel';
import { SatelliteToolEditor } from './SatelliteToolEditor';
import { SelectField } from './SelectField';
import { ThemeSegmentedPicker } from './ThemeSegmentedPicker';
import { clampPopoverRect, type ClampedPopoverPos } from '../viewportPosition';

const SLIDER_STEPS = 1000;

const TOOL_ICONS: Readonly<Record<ToolId, ComponentType<{ size?: number; strokeWidth?: number | string; 'aria-hidden'?: boolean | 'true' | 'false' }>>> = {
  select: MousePointer2,
  point: MapPin,
  arc: Spline,
  triangle: Triangle,
  'great-circle': Circle,
  'small-circle': CircleDot,
  satellite: Satellite,
};

function speedShort(speed: number, t: Translate): string {
  const sign = speed < 0 ? '−' : '';
  const abs = Math.abs(speed);
  if (abs === 1) return `${sign}1×`;
  if (abs % 86_400 === 0) return `${sign}${abs / 86_400} ${t('unit.day')}/s`;
  if (abs % 3600 === 0) return `${sign}${abs / 3600} ${t('unit.hour')}/s`;
  return `${sign}${abs / 60} ${t('unit.minute')}/s`;
}

export function FocusStudioHud() {
  const { t, language, dir } = useI18n();
  const fa = language === 'fa';
  const stageView = useLabStore((s) => s.stageView);
  const display = useLabStore((s) => s.display);
  const setStageView = useLabStore((s) => s.setStageView);
  const setWorkspaceLayout = useLabStore((s) => s.setWorkspaceLayout);
  const issueViewCommand = useLabStore((s) => s.issueViewCommand);
  const controlCenterOpen = useLabStore((s) => s.controlCenterOpen);
  const setControlCenterOpen = useLabStore((s) => s.setControlCenterOpen);
  const setLanguage = useLabStore((s) => s.setLanguage);
  const snapToReferences = useLabStore((s) => s.snapToReferences);
  const hideAllLabels = useLabStore((s) => s.hideAllLabels);
  const observerGlobeVisible = useLabStore((s) => s.observerGlobeVisible);
  const showCapitals = useLabStore((s) => s.showCapitals);
  const lookDetailsVisible = useLabStore((s) => s.lookDetailsVisible);
  const sky = useSkyViewStore();
  const proj = useProjectionsStore();
  const ov = useOlympiadOverlayStore();
  const gnomon = useGnomonStore();

  const toolState = useConstructionStore((s) => s.toolState);
  const history = useConstructionStore((s) => s.history);
  const farSide = useConstructionStore((s) => s.farSide);
  const cActions = useConstructionStore.getState;

  const utcMs = useObserverStore((s) => s.utcMs);
  const timeZone = useObserverStore((s) => s.timeZone);
  const playing = usePlaybackStore((s) => s.playing);
  const speed = usePlaybackStore((s) => s.speed);
  const windowRange = usePlaybackStore((s) => s.window);
  const pActions = usePlaybackStore.getState;

  const [toolsExpanded, setToolsExpanded] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [layersPos, setLayersPos] = useState<ClampedPopoverPos | null>(null);
  const layersTriggerRef = useRef<HTMLButtonElement>(null);
  const layersPopoverRef = useRef<HTMLElement>(null);

  const updateLayersPos = useCallback(() => {
    const btn = layersTriggerRef.current;
    if (!btn) return;
    const width = Math.min(460, window.innerWidth - 16);
    setLayersPos(clampPopoverRect(btn.getBoundingClientRect(), width, 320, dir));
  }, [dir]);

  useLayoutEffect(() => {
    if (!layersOpen) return;
    updateLayersPos();
  }, [layersOpen, stageView, updateLayersPos]);

  useEffect(() => {
    if (!layersOpen) return;
    const onOutside = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      if (layersTriggerRef.current?.contains(target)) return;
      if (layersPopoverRef.current?.contains(target)) return;
      // Keep Layers open when switching views from the Full-Screen top bar so it updates live.
      if (target.closest?.('.focus-hud__top')) return;
      setLayersOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Capture-phase interception closes Layers first without exiting Full Screen.
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setLayersOpen(false);
      }
    };
    window.addEventListener('pointerdown', onOutside);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', updateLayersPos);
    window.addEventListener('scroll', updateLayersPos, true);
    return () => {
      window.removeEventListener('pointerdown', onOutside);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', updateLayersPos);
      window.removeEventListener('scroll', updateLayersPos, true);
    };
  }, [layersOpen, updateLayersPos]);

  const views: readonly [StageView, string, ComponentType<{ size?: number }>][] = [
    ['sphere', t('map.viewSphere'), SphereIcon],
    ['map', t('map.viewMap'), EarthMapIcon],
    ['observer', t('map.viewObserver'), ObserverHorizonIcon],
    ['gnomon', t('gnomon.title'), GnomonIcon],
    ['satellites', fa ? 'ماهواره‌ها' : 'Satellites', SatelliteIcon],
    ['experiments', t('experiments.title'), AnalemmaIcon],
  ];

  const localStamp = formatDateTimeFields(zonedFields(utcMs, timeZone));
  const labActions = useLabStore.getState;

  return (
    <div className="focus-hud" data-testid="focus-studio-hud">
      {/* Top floating Full-Screen view bar */}
      <div className="focus-hud__pill focus-hud__top" dir="ltr" role="toolbar" aria-label={fa ? 'نوار نمای تمام‌صفحه' : 'Full Screen view bar'}>
        <div className="focus-hud__views" role="group" aria-label={t('map.viewSwitch')}>
          {views.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              className="focus-hud__btn"
              aria-pressed={stageView === id}
              aria-label={label}
              title={label}
              data-testid={`focus-view-${id}`}
              onClick={() => setStageView(id)}
            >
              <Icon size={14} />
              <span className="focus-hud__label">{label}</span>
            </button>
          ))}
        </div>
        <span className="focus-hud__sep" aria-hidden="true" />
        <button
          ref={layersTriggerRef}
          type="button"
          className={`focus-hud__btn${layersOpen ? ' is-active' : ''}`}
          data-testid="fs-layers-toggle"
          aria-expanded={layersOpen}
          aria-label={fa ? 'لایه‌ها و نمایش' : 'Visibility & Layers'}
          title={fa ? 'تنظیم نمایش اجزا بدون خروج از تمام‌صفحه' : 'Toggle visibility without leaving Full Screen'}
          onClick={(e) => {
            e.stopPropagation();
            setLayersOpen((v) => !v);
          }}
        >
          <Layers size={14} strokeWidth={1.6} aria-hidden="true" />
          <span className="focus-hud__label">{fa ? 'لایه‌ها' : 'Layers'}</span>
        </button>
        <ThemeSegmentedPicker testId="focus-theme-picker" compact />
        <button
          type="button"
          className="focus-hud__icon-btn"
          data-testid="focus-control-center-open"
          aria-pressed={controlCenterOpen}
          aria-label={fa ? 'پنل کنترل جامع' : 'Master Control Panel'}
          title={fa ? 'پنل کنترل جامع' : 'Master Control Panel'}
          onClick={() => setControlCenterOpen(!controlCenterOpen)}
        >
          <SlidersHorizontal size={14} strokeWidth={1.6} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="focus-hud__icon-btn"
          data-testid="focus-lang-toggle"
          aria-label={fa ? 'Switch to English' : 'تغییر به فارسی'}
          title={fa ? 'Switch to English' : 'تغییر به فارسی'}
          onClick={() => setLanguage(fa ? 'en' : 'fa')}
        >
          {fa ? 'EN' : 'فا'}
        </button>
        <button
          type="button"
          className="focus-hud__btn focus-hud__btn--exit"
          data-testid="focus-exit"
          aria-label={fa ? 'خروج از تمام‌صفحه' : 'Exit Full Screen'}
          title={fa ? 'خروج از تمام‌صفحه (Esc / F)' : 'Exit Full Screen (Esc / F)'}
          onClick={() => setWorkspaceLayout('standard')}
        >
          <Minimize2 size={14} strokeWidth={1.6} aria-hidden="true" />
          <span>{fa ? 'خروج' : 'Exit'}</span>
        </button>
      </div>

      {/* Collapsible Full-Screen Visibility / Layers popover portaled to document.body so parent stacking/overflow can never clip it */}
      {layersOpen &&
        layersPos &&
        createPortal(
          <aside
            ref={layersPopoverRef}
            className="fs-layers-popover"
            dir={dir}
            data-testid="fs-layers-popover"
            aria-label={fa ? 'کنترل لایه‌ها' : 'Visibility controls'}
            style={{
              position: 'fixed',
              left: `${layersPos.left}px`,
              top: `${layersPos.top}px`,
              maxHeight: `${layersPos.maxHeight}px`,
              width: `${Math.min(460, window.innerWidth - 16)}px`,
            }}
          >
            <div className="fs-layers-popover__head">
              <strong>{fa ? 'لایه‌ها و نمایش' : 'Visibility & Layers'}</strong>
              <button type="button" className="icon-button" aria-label={fa ? 'بستن' : 'Close'} onClick={() => setLayersOpen(false)}>
                <X size={13} aria-hidden="true" />
              </button>
            </div>
            <div className="fs-layers-popover__grid">
              {stageView === 'observer' && (
                <>
                  <label className="check-row"><input type="checkbox" checked={observerGlobeVisible} data-testid="fs-toggle-obs-globe" onChange={(e) => labActions().setObserverGlobeVisible(e.target.checked)} /><span>{fa ? 'نمایش کرهٔ ناظر' : 'Show mini-globe'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={showCapitals} data-testid="fs-toggle-capitals" onChange={(e) => labActions().setShowCapitals(e.target.checked)} /><span>{fa ? 'پایتخت‌های جهان' : 'World capitals'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={lookDetailsVisible} data-testid="fs-toggle-look-details" onChange={() => labActions().toggleLookDetails()} /><span>{fa ? 'جزئیات جهت دید' : 'View direction readout'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={sky.showFrustumOnSphere} onChange={(e) => sky.setShowFrustumOnSphere(e.target.checked)} /><span>{fa ? 'مخروط دید روی کره' : 'Frustum on sphere'}</span></label>
                </>
              )}
              {stageView === 'map' && (
                <>
                  <label className="check-row"><input type="checkbox" checked={proj.showGraticule} onChange={(e) => proj.setToggle('showGraticule', e.target.checked)} /><span>{fa ? 'شبکه' : 'Graticule'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={proj.showTimeZones} onChange={(e) => proj.setToggle('showTimeZones', e.target.checked)} /><span>{fa ? 'مناطق زمانی' : 'Time zones'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={ov.showMapTerminator} onChange={(e) => ov.setShowMapTerminator(e.target.checked)} /><span>{fa ? 'شب و روز' : 'Day/Night'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={ov.showMapTwilight} onChange={(e) => ov.setShowMapTwilight(e.target.checked)} /><span>{fa ? 'گرگ‌ومیش' : 'Twilight'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={showCapitals} data-testid="fs-toggle-capitals" onChange={(e) => labActions().setShowCapitals(e.target.checked)} /><span>{fa ? 'پایتخت‌های جهان' : 'World capitals'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={proj.showSunMoon} onChange={(e) => proj.setToggle('showSunMoon', e.target.checked)} /><span>{fa ? 'خورشید و ماه' : 'Sun & Moon'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={proj.showObserverPin} onChange={(e) => proj.setToggle('showObserverPin', e.target.checked)} /><span>{fa ? 'مکان ناظر' : 'Observer pin'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={proj.showSatellite} onChange={(e) => proj.setToggle('showSatellite', e.target.checked)} /><span>{fa ? 'مسیر ماهواره' : 'Satellite track'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={proj.showQibla} onChange={(e) => proj.setToggle('showQibla', e.target.checked)} /><span>{fa ? 'قبله' : 'Qibla'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={ov.showGreatCirclePath} onChange={(e) => ov.setShowGreatCirclePath(e.target.checked)} /><span>{fa ? 'دایره عظیمه' : 'Great circle'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={proj.showTissot} onChange={(e) => proj.setToggle('showTissot', e.target.checked)} /><span>{fa ? 'دوایر تیسو' : "Tissot's indicatrix"}</span></label>
                  <label className="check-row"><input type="checkbox" checked={proj.showCirclesDemo} onChange={(e) => proj.setToggle('showCirclesDemo', e.target.checked)} /><span>{fa ? 'دوایر آزمایشی' : 'Circles demo'}</span></label>
                </>
              )}
              {stageView === 'gnomon' && (
                <>
                  <label className="check-row"><input type="checkbox" checked={gnomon.showBase} data-testid="fs-gnomon-base" onChange={(e) => gnomon.setLayer('showBase', e.target.checked)} /><span>{fa ? 'پایه و صفحه' : 'Base & plinth'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={gnomon.showRod} data-testid="fs-gnomon-rod" onChange={(e) => gnomon.setLayer('showRod', e.target.checked)} /><span>{fa ? 'میله / تیغه شاخص' : 'Gnomon rod / style'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={gnomon.showCompass} data-testid="fs-gnomon-compass" onChange={(e) => gnomon.setLayer('showCompass', e.target.checked)} /><span>{fa ? 'قطب‌نما و درجه‌بندی' : 'Compass & ticks'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={gnomon.showShadow} data-testid="fs-gnomon-shadow" onChange={(e) => gnomon.setLayer('showShadow', e.target.checked)} /><span>{fa ? 'سایهٔ شاخص' : 'Cast shadow'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={gnomon.showSolarRay} data-testid="fs-gnomon-ray" onChange={(e) => gnomon.setLayer('showSolarRay', e.target.checked)} /><span>{fa ? 'پرتو خورشید' : 'Solar ray sightline'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={gnomon.showConic} data-testid="fs-gnomon-conic" onChange={(e) => gnomon.setLayer('showConic', e.target.checked)} /><span>{fa ? 'منحنی مخروطی' : 'Shadow conic'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={gnomon.showHourLines} data-testid="fs-gnomon-hours" onChange={(e) => gnomon.setLayer('showHourLines', e.target.checked)} /><span>{fa ? 'خطوط ساعت' : 'Hour lines'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={gnomon.showMeridianNoon} data-testid="fs-gnomon-meridian" onChange={(e) => gnomon.setLayer('showMeridianNoon', e.target.checked)} /><span>{fa ? 'نصف‌النهار و ظهر' : 'Meridian & noon'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={gnomon.show2dInset} data-testid="fs-gnomon-2d" onChange={(e) => gnomon.setLayer('show2dInset', e.target.checked)} /><span>{fa ? 'نمودار دوبعدی' : '2D sundial inset'}</span></label>
                </>
              )}
              {(stageView === 'sphere' || stageView === 'observer') && (
                <>
                  <label className="check-row"><input type="checkbox" checked={display.showGrid} onChange={() => labActions().toggleDisplay('showGrid')} /><span>{fa ? 'شبکه استوایی' : 'Equatorial grid'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={display.showHorizon} onChange={() => labActions().toggleDisplay('showHorizon')} /><span>{fa ? 'افق محلی' : 'Horizon'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={display.showEcliptic} onChange={() => labActions().toggleDisplay('showEcliptic')} /><span>{fa ? 'دایرةالبروج' : 'Ecliptic'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={display.showGalactic} onChange={() => labActions().toggleDisplay('showGalactic')} /><span>{fa ? 'صفحه کهکشانی' : 'Galactic'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={display.showSun} onChange={() => labActions().toggleDisplay('showSun')} /><span>{fa ? 'خورشید' : 'Sun'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={display.showMoon} onChange={() => labActions().toggleDisplay('showMoon')} /><span>{fa ? 'ماه' : 'Moon'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={display.showBodyTraces} onChange={() => labActions().toggleDisplay('showBodyTraces')} /><span>{fa ? 'مسیر خورشید/ماه' : 'Orbit paths'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={display.showLabels} onChange={() => labActions().toggleDisplay('showLabels')} /><span>{fa ? 'برچسب‌ها' : 'Labels'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={display.showBackSide} onChange={() => labActions().toggleDisplay('showBackSide')} /><span>{fa ? 'پشت کره (خط‌چین)' : 'Far side'}</span></label>
                </>
              )}
              {(stageView === 'satellites' || stageView === 'experiments') && (
                <>
                  <label className="check-row"><input type="checkbox" checked={display.showLabels} onChange={() => labActions().toggleDisplay('showLabels')} /><span>{fa ? 'نمایش برچسب‌ها' : 'Show labels'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={proj.showSatellite} onChange={(e) => proj.setToggle('showSatellite', e.target.checked)} /><span>{fa ? 'مسیر ماهواره روی نقشه' : 'Satellite ground track'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={showCapitals} data-testid="fs-toggle-capitals" onChange={(e) => labActions().setShowCapitals(e.target.checked)} /><span>{fa ? 'پایتخت‌های جهان' : 'World capitals'}</span></label>
                  <label className="check-row"><input type="checkbox" checked={display.showGrid} onChange={() => labActions().toggleDisplay('showGrid')} /><span>{fa ? 'شبکه استوایی' : 'Equatorial grid'}</span></label>
                </>
              )}
            </div>
          </aside>,
          document.body,
        )}

      {/* Collapsible side-edge construction tools pill (icon-only by default) */}
      {stageView === 'sphere' && toolState.tool === 'satellite' && (
        <div className="focus-hud__pill focus-hud__sat-popover" data-testid="focus-sat-popover">
          <SatelliteToolEditor compact />
        </div>
      )}
      {stageView === 'sphere' && (
        <aside
          className={`focus-hud__pill focus-hud__tools${toolsExpanded ? ' is-expanded' : ''}`}
          aria-label={t('tools.title')}
          data-testid="focus-tools-pill"
        >
          <button
            type="button"
            className="focus-hud__tool-btn"
            aria-expanded={toolsExpanded}
            data-testid="focus-tools-toggle"
            aria-label={toolsExpanded ? (fa ? 'بستن ابزارها' : 'Collapse tools') : (fa ? 'گسترش ابزارها' : 'Expand tools')}
            title={toolsExpanded ? (fa ? 'بستن برچسب‌ها' : 'Collapse labels') : (fa ? 'گسترش ابزارها' : 'Expand tools')}
            onClick={() => setToolsExpanded((v) => !v)}
          >
            {toolsExpanded ? <ChevronLeft size={14} strokeWidth={1.6} aria-hidden="true" /> : <ChevronRight size={14} strokeWidth={1.6} aria-hidden="true" />}
            {toolsExpanded && <span>{t('tools.title')}</span>}
          </button>
          <span className="focus-hud__hsep" aria-hidden="true" />
          {TOOL_IDS.map((tool) => {
            const Icon = TOOL_ICONS[tool];
            const label = t(TOOL_LABELS[tool]);
            return (
              <button
                key={tool}
                type="button"
                className="focus-hud__tool-btn"
                aria-pressed={toolState.tool === tool}
                aria-label={label}
                title={label}
                data-testid={`focus-tool-${tool}`}
                onClick={() => cActions().setTool(tool)}
              >
                <Icon size={15} strokeWidth={1.6} aria-hidden="true" />
                {toolsExpanded && <span>{label}</span>}
              </button>
            );
          })}
          <span className="focus-hud__hsep" aria-hidden="true" />
          <button
            type="button"
            className="focus-hud__tool-btn"
            disabled={!canUndo(history)}
            aria-label={t('tools.undo')}
            title={t('tools.undo')}
            onClick={() => cActions().undo()}
          >
            <Undo2 size={14} strokeWidth={1.6} aria-hidden="true" />
            {toolsExpanded && <span>{t('tools.undo')}</span>}
          </button>
          <button
            type="button"
            className="focus-hud__tool-btn"
            disabled={!canRedo(history)}
            aria-label={t('tools.redo')}
            title={t('tools.redo')}
            onClick={() => cActions().redo()}
          >
            <Redo2 size={14} strokeWidth={1.6} aria-hidden="true" />
            {toolsExpanded && <span>{t('tools.redo')}</span>}
          </button>
          <span className="focus-hud__hsep" aria-hidden="true" />
          <button
            type="button"
            className="focus-hud__tool-btn"
            aria-pressed={snapToReferences}
            aria-label={fa ? 'چسبندگی مغناطیسی' : 'Magnetic Snap'}
            title={fa ? 'چسبندگی مغناطیسی' : 'Magnetic Snap'}
            onClick={() => useLabStore.getState().toggleSnapToReferences()}
          >
            <Magnet size={14} strokeWidth={1.6} aria-hidden="true" />
            {toolsExpanded && <span>{fa ? 'آهنربا' : 'Snap'}</span>}
          </button>
          <button
            type="button"
            className="focus-hud__tool-btn"
            aria-pressed={hideAllLabels}
            aria-label={fa ? 'فقط خطوط' : 'Lines-Only'}
            title={fa ? 'فقط خطوط' : 'Lines-Only'}
            onClick={() => useLabStore.getState().toggleHideAllLabels()}
          >
            <Tags size={14} strokeWidth={1.6} aria-hidden="true" />
            {toolsExpanded && <span>{fa ? 'فقط خطوط' : 'Lines'}</span>}
          </button>
          {toolsExpanded && (
            <label className="focus-hud__check">
              <input type="checkbox" checked={farSide} onChange={(e) => cActions().setFarSide(e.target.checked)} />
              <span>{t('tools.farSide')}</span>
            </label>
          )}
        </aside>
      )}

      {/* Bottom floating time/simulation mini-pill */}
      <div className="focus-hud__pill focus-hud__time" dir="ltr" role="toolbar" aria-label={t('playback.title')} data-testid="focus-time-pill">
        <button
          type="button"
          className="focus-hud__btn focus-hud__btn--play"
          aria-pressed={playing}
          data-testid="focus-play-toggle"
          aria-label={playing ? t('playback.pause') : t('playback.play')}
          title={playing ? t('playback.pause') : t('playback.play')}
          onClick={() => pActions().toggle()}
        >
          {playing ? <Pause size={13} strokeWidth={1.8} aria-hidden="true" /> : <Play size={13} strokeWidth={1.8} aria-hidden="true" />}
        </button>
        <span className="focus-hud__stamp num" data-testid="focus-timestamp">{localStamp}</span>
        <div className="focus-hud__speed">
          <SelectField
            testId="focus-speed"
            value={String(speed)}
            ariaLabel={t('playback.speed')}
            options={SPEEDS.map((value) => ({ value: String(value), label: speedShort(value, t) }))}
            onChange={(val) => pActions().setSpeed(Number(val))}
          />
        </div>
        <input
          type="range"
          className="focus-hud__slider"
          min={0}
          max={SLIDER_STEPS}
          step={1}
          dir="ltr"
          aria-label={t('playback.timeline')}
          value={Math.round(windowFraction(utcMs, windowRange) * SLIDER_STEPS)}
          onChange={(e) => pActions().seekFraction(Number(e.target.value) / SLIDER_STEPS)}
          data-testid="focus-slider"
        />
        {stageView === 'sphere' && (
          <button
            type="button"
            className="focus-hud__icon-btn"
            aria-label={t('view.reset')}
            title={t('view.reset')}
            onClick={() => issueViewCommand('reset')}
          >
            <RotateCcw size={13} strokeWidth={1.6} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
