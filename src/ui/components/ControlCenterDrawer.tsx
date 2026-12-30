import { useEffect, useRef, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import {
  Camera,
  Download,
  Eye,
  EyeOff,
  Grid3X3,
  LayoutGrid,
  Palette,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { GUIDE_GROUPS, EXTRA_DISPLAY_KEYS, groupCheckState, type GuideGroupId } from '../../core/view/guideGroups';
import { MAX_PITCH_DEG, MIN_ZOOM, MAX_ZOOM } from '../../render/cameraMath';
import type { DisplayOptions } from '../../shared/viewTypes';
import { getBridge, logToApp } from '../bridge';
import {
  useLabStore,
  type ControlCenterTab,
  type ImmersiveTeachingPref,
  type PanelKey,
  type SphereVisualStyle,
  type UiVerbosity,
} from '../../state/labStore';
import { useObserverStore } from '../../state/observerStore';
import { useOlympiadOverlayStore } from '../../state/olympiadOverlayStore';
import { useI18n } from '../i18n/useI18n';
import type { MessageKey } from '../i18n/messages';
import { sphereSceneRegistry } from '../sceneRegistry';
import { SaveImageButton } from './SaveImageButton';
import { SceneExportContent } from './SceneExportPanel';
import { SegmentedControl } from './SegmentedControl';
import { SelectField } from './SelectField';
import { ThemeSegmentedPicker } from './ThemeSegmentedPicker';

const TABS: readonly {
  readonly id: ControlCenterTab;
  readonly en: string;
  readonly fa: string;
  readonly Icon: ComponentType<{ size?: number; strokeWidth?: number | string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
}[] = [
  { id: 'workspace', en: 'Space', fa: 'فضای کار', Icon: LayoutGrid },
  { id: 'display', en: 'Display', fa: 'نمایش', Icon: Grid3X3 },
  { id: 'overlays', en: 'Overlays', fa: 'لایه‌ها', Icon: Sparkles },
  { id: 'camera', en: 'Camera', fa: 'دوربین', Icon: Camera },
  { id: 'export', en: 'Export', fa: 'خروجی', Icon: Download },
  { id: 'appearance', en: 'Theme', fa: 'ظاهر', Icon: Palette },
];

const PANEL_LABELS: readonly { key: PanelKey; label: 'header.panelTools' | 'header.panelInspector' | 'header.panelTime' }[] = [
  { key: 'tools', label: 'header.panelTools' },
  { key: 'inspector', label: 'header.panelInspector' },
  { key: 'timeBar', label: 'header.panelTime' },
];

const GROUP_LABELS: Readonly<Record<GuideGroupId, { en: string; fa: string }>> = {
  equatorial: { en: 'Equatorial', fa: 'استوایی' },
  horizontal: { en: 'Horizontal', fa: 'افقی' },
  ecliptic: { en: 'Ecliptic', fa: 'دایرةالبروج' },
  galactic: { en: 'Galactic', fa: 'کهکشانی' },
};

const DISPLAY_LABELS: Readonly<Record<keyof DisplayOptions, MessageKey>> = {
  showGrid: 'inspector.showGrid',
  showEquator: 'inspector.showEquator',
  showAxes: 'inspector.showAxes',
  showLabels: 'inspector.showLabels',
  showBackSide: 'inspector.showBackSide',
  showHorizon: 'inspector.showHorizon',
  showHorizonGrid: 'inspector.showHorizonGrid',
  showMeridian: 'inspector.showMeridian',
  showEcliptic: 'inspector.showEcliptic',
  showEclipticGrid: 'inspector.showEclipticGrid',
  showGalactic: 'inspector.showGalactic',
  showGalacticGrid: 'inspector.showGalacticGrid',
  showSun: 'inspector.showSun',
  showMoon: 'inspector.showMoon',
  showBodyTraces: 'inspector.showBodyTraces',
  showTrueDisks: 'inspector.showTrueDisks',
};

type UnifiedPresetId = 'construction' | 'observation' | 'teaching' | 'reading';

function ToggleSwitch({
  checked,
  onChange,
  label,
  testId,
  disabled = false,
}: {
  readonly checked: boolean;
  readonly onChange: (next: boolean) => void;
  readonly label: string;
  readonly testId?: string;
  readonly disabled?: boolean;
}) {
  return (
    <label className={`cc-switch${disabled ? ' is-disabled' : ''}`}>
      <span className="cc-switch__label">{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        data-testid={testId}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="cc-switch__track" aria-hidden="true">
        <span className="cc-switch__thumb" />
      </span>
    </label>
  );
}

/**
 * Unified Master Control Panel (`ControlCenterDrawer`).
 * Non-modal floating side drawer so users can keep it open while orbiting the live 3D sphere,
 * switching tabs between Display/Overlays/Camera/Export without closing or reopening menus.
 */
export function ControlCenterDrawer() {
  const { t, language, dir } = useI18n();
  const fa = language === 'fa';
  const text = (en: string, faLabel: string) => (fa ? faLabel : en);

  const open = useLabStore((s) => s.controlCenterOpen);
  const tab = useLabStore((s) => s.controlCenterTab);
  const setOpen = useLabStore((s) => s.setControlCenterOpen);
  const setTab = useLabStore((s) => s.setControlCenterTab);

  const lab = useLabStore(
    useShallow((s) => ({
      panels: s.panels,
      workspaceLayout: s.workspaceLayout,
      stageView: s.stageView,
      uiVerbosity: s.uiVerbosity,
      immersiveTeaching: s.immersiveTeaching,
      showLaunchScreen: s.showLaunchScreen,
      density: s.density,
      uiScale: s.uiScale,
      alwaysOnTop: s.alwaysOnTop,
      display: s.display,
      sphereStyle: s.sphereStyle,
      hideAllLabels: s.hideAllLabels,
      coordinatePrecision: s.coordinatePrecision,
      angleFormat: s.angleFormat,
      labelDensity: s.labelDensity,
      snapToReferences: s.snapToReferences,
      reduceMotion: s.reduceMotion,
      showObjectInfoCards: s.showObjectInfoCards,
      camera: s.camera,
      overThePoleMode: s.overThePoleMode,
      appTheme: s.appTheme,
      redIntensity: s.redIntensity,
    })),
  );

  const ov = useOlympiadOverlayStore(
    useShallow((s) => ({
      showPzxTriangle: s.showPzxTriangle,
      pzxTarget: s.pzxTarget,
      showPolarTriangle: s.showPolarTriangle,
      showTripleSunPaths: s.showTripleSunPaths,
      showTwilightCircles: s.showTwilightCircles,
      showSphericalArea: s.showSphericalArea,
      showRateVectors: s.showRateVectors,
      showAlmucantar: s.showAlmucantar,
      almucantarAltDeg: s.almucantarAltDeg,
      showPrecessionCone: s.showPrecessionCone,
      precessionEpochYear: s.precessionEpochYear,
      showGreatCirclePath: s.showGreatCirclePath,
    })),
  );

  const zenithEqj = useObserverStore((s) => s.frames.eqjToHorizontal[2]);
  const drawerRef = useRef<HTMLDivElement>(null);

  // Event hook so any button or command can open ControlCenterDrawer directly to a specific tab.
  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: ControlCenterTab }>).detail;
      setOpen(true, detail?.tab);
    };
    window.addEventListener('sal:open-control-center', onOpen);
    return () => window.removeEventListener('sal:open-control-center', onOpen);
  }, [setOpen]);

  // Sync always-on-top state on open.
  useEffect(() => {
    if (!open) return;
    const bridge = getBridge();
    if (!bridge) {
      useLabStore.getState().setAlwaysOnTop('unavailable');
      return;
    }
    let cancelled = false;
    bridge
      .getAlwaysOnTop()
      .then((value) => {
        if (!cancelled) useLabStore.getState().setAlwaysOnTop(value);
      })
      .catch((error: unknown) => {
        logToApp('warn', `getAlwaysOnTop failed: ${String(error)}`);
        if (!cancelled) useLabStore.getState().setAlwaysOnTop('unavailable');
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Escape closes drawer (unless a nested modal/popover handles it first).
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.querySelector('[data-sal-overlay="select"], [data-sal-overlay="menu"], dialog[open]')) return;
      event.preventDefault();
      setOpen(false);
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('[data-testid="control-center-open"], [data-testid="focus-control-center-open"]')?.focus();
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  const store = useLabStore.getState;
  const ovStore = useOlympiadOverlayStore.getState;

  const activePreset: UnifiedPresetId =
    lab.workspaceLayout === 'focus'
      ? 'teaching'
      : lab.workspaceLayout === 'stacked'
        ? 'reading'
        : lab.stageView === 'observer'
          ? 'observation'
          : 'construction';

  const presets: readonly { readonly id: UnifiedPresetId; readonly en: string; readonly fa: string }[] = [
    { id: 'construction', en: 'Lab', fa: 'آزمایشگاه' },
    { id: 'teaching', en: 'Full Screen', fa: 'تمام‌صفحه' },
    { id: 'observation', en: 'Observer', fa: 'رصد' },
    { id: 'reading', en: 'Reading', fa: 'مطالعه' },
  ];

  const alwaysOnTopDisabled = lab.alwaysOnTop === 'unavailable' || lab.alwaysOnTop === 'unknown';
  const toggleAlwaysOnTop = () => {
    const bridge = getBridge();
    if (!bridge || typeof lab.alwaysOnTop !== 'boolean') return;
    bridge
      .setAlwaysOnTop(!lab.alwaysOnTop)
      .then((applied) => store().setAlwaysOnTop(applied))
      .catch((error: unknown) => logToApp('error', `setAlwaysOnTop failed: ${String(error)}`));
  };

  return createPortal(
    <aside
      ref={drawerRef}
      className="control-center"
      dir={dir}
      data-testid="control-center-drawer"
      data-tab={tab}
      aria-label={text('Master Control Panel', 'پنل کنترل جامع')}
    >
      <header className="control-center__head">
        <div className="control-center__title-wrap">
          <h2 id="control-center-title">{text('Control Center', 'مرکز کنترل')}</h2>
          <span className="control-center__subtitle">
            {text('Live non-blocking controls', 'تنظیمات زنده بدون بستن صحنه')}
          </span>
        </div>
        <button
          type="button"
          className="icon-button"
          data-testid="control-center-close"
          aria-label={text('Close control panel', 'بستن مرکز کنترل')}
          onClick={() => setOpen(false)}
        >
          <X size={16} strokeWidth={1.7} aria-hidden="true" />
        </button>
      </header>

      <nav className="control-center__tabs" role="tablist" aria-label={text('Control sections', 'بخش‌های کنترل')}>
        {TABS.map(({ id, en, fa: faLabel, Icon }) => {
          const active = tab === id;
          const label = fa ? faLabel : en;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`control-center__tab${active ? ' is-active' : ''}`}
              data-testid={`cc-tab-${id}`}
              onClick={() => setTab(id)}
            >
              <Icon size={14} strokeWidth={1.7} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="control-center__body" role="tabpanel" data-testid={`cc-panel-${tab}`}>
        {tab === 'workspace' && (
          <div className="cc-section">
            <fieldset className="cc-group">
              <legend>{text('Workspace & Presets', 'فضای کار و چیدمان‌های آماده')}</legend>
              <div className="cc-preset-grid" role="group" aria-label={text('Workspace presets', 'چیدمان‌های آماده')} data-testid="workspace-unified-presets">
                {presets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`cc-preset-btn${activePreset === p.id ? ' is-active' : ''}`}
                    aria-pressed={activePreset === p.id}
                    data-testid={`preset-workspace-${p.id}`}
                    onClick={() => store().applyWorkspacePreset(p.id)}
                  >
                    {fa ? p.fa : p.en}
                  </button>
                ))}
              </div>
              <p className="note">
                {text(
                  'The 3D sphere always fills the full available frame automatically.',
                  'کرهٔ سه‌بعدی همیشه به‌صورت خودکار کل فضای در دسترس را پر می‌کند.',
                )}
              </p>
            </fieldset>

            <fieldset className="cc-group">
              <legend>{t('header.panels')}</legend>
              <div className="control-group" role="group" aria-label={t('header.panels')}>
                {PANEL_LABELS.map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    className="chip"
                    aria-pressed={lab.panels[key]}
                    onClick={() => store().togglePanel(key)}
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
              <ToggleSwitch
                checked={lab.alwaysOnTop === true}
                disabled={alwaysOnTopDisabled}
                onChange={toggleAlwaysOnTop}
                label={t('header.alwaysOnTop')}
              />
            </fieldset>

            <fieldset className="cc-group">
              <legend>{text('Interface & Reading', 'رابط و مطالعه')}</legend>
              <div className="field-inline">
                <span>{text('Interface detail', 'جزئیات رابط')}</span>
                <SegmentedControl
                  testId="verbosity-mode"
                  value={lab.uiVerbosity}
                  ariaLabel={text('Interface detail', 'جزئیات رابط')}
                  options={[
                    { value: 'guided', label: text('Guided', 'راهنما') },
                    { value: 'minimal', label: text('Minimal', 'مینیمال') },
                    { value: 'super-minimal', label: text('Icons', 'آیکون') },
                  ]}
                  onChange={(val) => store().setUiVerbosity(val as UiVerbosity)}
                />
              </div>
              <div className="field-inline">
                <span>{text('Density', 'فشردگی')}</span>
                <SegmentedControl
                  testId="density"
                  value={lab.density}
                  ariaLabel={text('Density', 'فشردگی')}
                  options={[
                    { value: 'comfortable', label: text('Comfortable', 'راحت') },
                    { value: 'compact', label: text('Compact', 'فشرده') },
                  ]}
                  onChange={(val) => store().setDensity(val as typeof lab.density)}
                />
              </div>
              <div className="field-inline">
                <span>{text('Text scale', 'اندازهٔ متن')}</span>
                <SegmentedControl
                  testId="ui-scale"
                  value={String(lab.uiScale)}
                  ariaLabel={text('Interface text scale', 'اندازهٔ متن رابط')}
                  options={[0.9, 1, 1.1, 1.25].map((n) => ({ value: String(n), label: `${Math.round(n * 100)}%` }))}
                  onChange={(val) => store().setUiScale(Number(val))}
                />
              </div>
              <div className="field-inline">
                <span>{text('Immersive teaching', 'آموزش تمام‌صفحه')}</span>
                <SegmentedControl
                  testId="immersive-teaching-pref"
                  value={lab.immersiveTeaching}
                  ariaLabel={text('Immersive teaching', 'آموزش تمام‌صفحه')}
                  options={[
                    { value: 'ask', label: text('Ask', 'بپرس') },
                    { value: 'always', label: text('Always', 'همیشه') },
                    { value: 'never', label: text('Never', 'هرگز') },
                  ]}
                  onChange={(val) => store().setImmersiveTeaching(val as ImmersiveTeachingPref)}
                />
              </div>
              <ToggleSwitch
                checked={lab.showLaunchScreen}
                testId="toggle-launch-screen"
                onChange={(v) => store().setShowLaunchScreen(v)}
                label={text('Show quote launch screen', 'صفحهٔ نقل‌قول در شروع')}
              />
            </fieldset>

            <div className="numeric__actions">
              <button type="button" className="button button--small" data-testid="reset-layout" onClick={() => store().resetLayout()}>
                {text('Reset panel layout', 'بازنشانی چیدمان پنل‌ها')}
              </button>
              <button
                type="button"
                className="button button--small"
                data-testid="workspace-reset"
                onClick={() => store().resetWorkspacePreferences()}
              >
                {text('Reset preferences', 'بازنشانی تنظیمات')}
              </button>
            </div>
          </div>
        )}

        {tab === 'display' && (
          <div className="cc-section">
            <fieldset className="cc-group">
              <legend>{text('Sphere Style', 'سبک کره')}</legend>
              <SegmentedControl
                testId="cc-sphere-style"
                value={lab.sphereStyle}
                ariaLabel={text('Sphere style', 'سبک کره')}
                options={([
                  ['monochrome', 'Monochrome', 'تک‌رنگ'],
                  ['classic', 'Classic', 'کلاسیک'],
                  ['wireframe', 'Wireframe', 'خطوط'],
                ] as readonly [SphereVisualStyle, string, string][]).map(([value, en, faLabel]) => ({
                  value,
                  label: fa ? faLabel : en,
                }))}
                onChange={(val) => store().setSphereStyle(val as SphereVisualStyle)}
              />
            </fieldset>

            <fieldset className="cc-group">
              <legend>{text('Coordinate Systems & Guides', 'دستگاه‌های مختصات و خطوط راهنما')}</legend>
              <div className="cc-switch-list">
                {GUIDE_GROUPS.map((group) => {
                  const st = groupCheckState(lab.display, group.id);
                  return (
                    <ToggleSwitch
                      key={group.id}
                      checked={st === 'on'}
                      testId={`cc-guide-${group.id}`}
                      onChange={() => store().toggleGuideGroup(group.id)}
                      label={`${GROUP_LABELS[group.id][language]}${st === 'mixed' ? (fa ? ' (جزئی)' : ' (partial)') : ''}`}
                    />
                  );
                })}
                {(['showHorizon', 'showMeridian', 'showEquator', 'showEcliptic', 'showAxes', 'showGrid', 'showBackSide', 'showLabels'] as const).map(
                  (key) => (
                    <ToggleSwitch
                      key={key}
                      checked={lab.display[key]}
                      testId={`cc-display-${key}`}
                      onChange={() => store().toggleDisplay(key)}
                      label={t(DISPLAY_LABELS[key])}
                    />
                  ),
                )}
                {EXTRA_DISPLAY_KEYS.filter((k) => k !== 'showBackSide' && k !== 'showLabels').map((key) => (
                  <ToggleSwitch
                    key={key}
                    checked={lab.display[key]}
                    testId={`cc-display-${key}`}
                    onChange={() => store().toggleDisplay(key)}
                    label={t(DISPLAY_LABELS[key])}
                  />
                ))}
              </div>
              <button
                type="button"
                className="button button--small"
                data-testid="cc-guides-clear-all"
                onClick={() => store().clearAllGuides()}
              >
                <EyeOff size={13} strokeWidth={1.6} aria-hidden="true" />
                <span>{text('Turn All Guides Off', 'خاموش‌کردن همهٔ خطوط')}</span>
              </button>
            </fieldset>

            <fieldset className="cc-group">
              <legend>{text('Precision & Labels', 'دقت و برچسب‌ها')}</legend>
              <div className="field-inline">
                <span>{t('display.coordinatePrecision')}</span>
                <SelectField
                  testId="cc-coordinate-precision"
                  value={lab.coordinatePrecision === null ? 'auto' : String(lab.coordinatePrecision)}
                  ariaLabel={t('display.coordinatePrecision')}
                  options={[
                    { value: 'auto', label: t('display.precisionAuto') },
                    ...Array.from({ length: 9 }, (_, n) => ({ value: String(n), label: t('display.precisionDigits', { digits: n }) })),
                  ]}
                  onChange={(val) => store().setCoordinatePrecision(val === 'auto' ? null : Number(val))}
                />
              </div>
              <div className="field-inline">
                <span>{text('Angle format', 'قالب زاویه')}</span>
                <SegmentedControl
                  testId="cc-angle-format"
                  value={lab.angleFormat}
                  ariaLabel={text('Angle format', 'قالب زاویه')}
                  options={[
                    { value: 'decimal', label: text('Decimal', 'اعشاری') },
                    { value: 'dms', label: 'DMS' },
                  ]}
                  onChange={(val) => store().setAngleFormat(val as 'decimal' | 'dms')}
                />
              </div>
              <div className="field-inline">
                <span>{text('Label density', 'تراکم برچسب')}</span>
                <SegmentedControl
                  testId="cc-label-density"
                  value={lab.labelDensity}
                  ariaLabel={text('Label density', 'تراکم برچسب')}
                  options={[
                    { value: 'minimal', label: text('Minimal', 'حداقل') },
                    { value: 'standard', label: text('Standard', 'معمولی') },
                  ]}
                  onChange={(val) => store().setLabelDensity(val as 'minimal' | 'standard')}
                />
              </div>
              <ToggleSwitch
                checked={lab.hideAllLabels}
                testId="cc-hide-labels"
                onChange={(v) => store().setHideAllLabels(v)}
                label={text('Lines-Only Mode (hide labels)', 'حالت فقط خطوط (مخفی‌سازی برچسب‌ها)')}
              />
              <ToggleSwitch
                checked={lab.snapToReferences}
                testId="cc-magnetic-snap"
                onChange={(v) => store().setSnapToReferences(v)}
                label={text('Magnetic snap to references', 'چسبندگی مغناطیسی به مرجع‌ها')}
              />
              <ToggleSwitch
                checked={lab.reduceMotion}
                testId="cc-reduce-motion"
                onChange={(v) => store().setReduceMotion(v)}
                label={text('Reduce motion', 'کاهش انیمیشن')}
              />
            </fieldset>
          </div>
        )}

        {tab === 'overlays' && (
          <div className="cc-section">
            <fieldset className="cc-group">
              <legend>{text('Educational Overlays', 'لایه‌های آموزشی')}</legend>
              <div className="cc-switch-list">
                <ToggleSwitch
                  checked={ov.showPzxTriangle}
                  testId="cc-ov-pzx"
                  onChange={(v) => ovStore().setShowPzxTriangle(v)}
                  label={text('P–Z–X Astronomical Triangle', 'مثلث نجومی P–Z–X')}
                />
                {ov.showPzxTriangle && (
                  <div className="field-inline">
                    <span>{text('Target body', 'جرم هدف')}</span>
                    <SegmentedControl
                      testId="cc-ov-pzx-target"
                      value={ov.pzxTarget}
                      ariaLabel={text('PZX target', 'جرم هدف')}
                      options={[
                        { value: 'sun', label: text('Sun', 'خورشید') },
                        { value: 'moon', label: text('Moon', 'ماه') },
                      ]}
                      onChange={(val) => ovStore().setPzxTarget(val as 'sun' | 'moon')}
                    />
                  </div>
                )}
                <ToggleSwitch
                  checked={ov.showPolarTriangle}
                  testId="cc-ov-polar"
                  onChange={(v) => ovStore().setShowPolarTriangle(v)}
                  label={text('Polar Triangle Dual (A′B′C′)', 'مثلث قطبی متناظر (A′B′C′)')}
                />
                <ToggleSwitch
                  checked={ov.showTripleSunPaths}
                  testId="cc-ov-sunpaths"
                  onChange={(v) => ovStore().setShowTripleSunPaths(v)}
                  label={text('Triple Sun Paths (Solstices & Equinox)', 'مسیر سه‌گانهٔ خورشید')}
                />
                <ToggleSwitch
                  checked={ov.showTwilightCircles}
                  testId="cc-ov-twilight"
                  onChange={(v) => ovStore().setShowTwilightCircles(v)}
                  label={text('Twilight Circles (−6° / −12° / −18°)', 'دایره‌های گرگ‌ومیش')}
                />
                <ToggleSwitch
                  checked={ov.showSphericalArea}
                  testId="cc-ov-area"
                  onChange={(v) => ovStore().setShowSphericalArea(v)}
                  label={text('Spherical Excess / Area Fill', 'مساحت و اضافهٔ کروی')}
                />
                <ToggleSwitch
                  checked={ov.showRateVectors}
                  testId="cc-ov-rates"
                  onChange={(v) => ovStore().setShowRateVectors(v)}
                  label={text('Diurnal Rate Vectors', 'بردارهای نرخ حرکت روزانه')}
                />
                <ToggleSwitch
                  checked={ov.showAlmucantar}
                  testId="cc-ov-almucantar"
                  onChange={(v) => ovStore().setShowAlmucantar(v)}
                  label={text('Almucantar Circle', 'دایرهٔ هم‌ارتفاع')}
                />
                {ov.showAlmucantar && (
                  <label className="field-inline">
                    <span>{text('Altitude (°)', 'ارتفاع (°)')}</span>
                    <input
                      type="range"
                      min={5}
                      max={85}
                      step={1}
                      value={ov.almucantarAltDeg}
                      onChange={(e) => ovStore().setAlmucantarAltDeg(Number(e.target.value))}
                    />
                    <bdi className="num">{ov.almucantarAltDeg}°</bdi>
                  </label>
                )}
                <ToggleSwitch
                  checked={ov.showPrecessionCone}
                  testId="cc-ov-precession"
                  onChange={(v) => ovStore().setShowPrecessionCone(v)}
                  label={text('Precession Cone (25,772 yr)', 'مخروط تقدیم اعتدالین')}
                />
                {ov.showPrecessionCone && (
                  <label className="field-inline">
                    <span>{text('Epoch year', 'سال مبنا')}</span>
                    <input
                      type="range"
                      min={-13000}
                      max={15000}
                      step={100}
                      value={ov.precessionEpochYear}
                      onChange={(e) => ovStore().setPrecessionEpochYear(Number(e.target.value))}
                    />
                    <bdi className="num">{ov.precessionEpochYear}</bdi>
                  </label>
                )}
                <ToggleSwitch
                  checked={ov.showGreatCirclePath}
                  testId="cc-ov-gc-path"
                  onChange={(v) => ovStore().setShowGreatCirclePath(v)}
                  label={text('Great-Circle Route vs. Parallel', 'مسیر دایرهٔ عظیمه در برابر مدار')}
                />
                <ToggleSwitch
                  checked={lab.showObjectInfoCards}
                  testId="cc-ov-info-cards"
                  onChange={(v) => store().setShowObjectInfoCards(v)}
                  label={text('Click-to-Inspect Info Cards', 'کارت اطلاعات اشیا')}
                />
              </div>
              <button
                type="button"
                className="button button--small"
                onClick={() => ovStore().clearAllOverlays()}
              >
                <Eye size={13} strokeWidth={1.6} aria-hidden="true" />
                <span>{text('Clear Overlays', 'پاک‌کردن لایه‌ها')}</span>
              </button>
            </fieldset>
          </div>
        )}

        {tab === 'camera' && (
          <div className="cc-section">
            <fieldset className="cc-group">
              <legend>{text('Orientation & Zoom', 'جهت دوربین و بزرگ‌نمایی')}</legend>
              <label className="field-inline">
                <span>{t('inspector.yaw')}</span>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={0.5}
                  data-testid="cc-camera-yaw-slider"
                  value={lab.camera.yawDeg}
                  onChange={(e) => store().restoreCamera({ ...lab.camera, yawDeg: Number(e.target.value) })}
                />
                <bdi className="num">{lab.camera.yawDeg.toFixed(1)}°</bdi>
              </label>
              <label className="field-inline">
                <span>{t('inspector.pitch')}</span>
                <input
                  type="range"
                  min={-MAX_PITCH_DEG}
                  max={MAX_PITCH_DEG}
                  step={0.5}
                  data-testid="cc-camera-pitch-slider"
                  value={Math.max(-MAX_PITCH_DEG, Math.min(MAX_PITCH_DEG, lab.camera.pitchDeg))}
                  onChange={(e) => store().restoreCamera({ ...lab.camera, pitchDeg: Number(e.target.value) })}
                />
                <bdi className="num">{lab.camera.pitchDeg.toFixed(1)}°</bdi>
              </label>
              <label className="field-inline">
                <span>{t('inspector.zoom')}</span>
                <input
                  type="range"
                  min={MIN_ZOOM}
                  max={MAX_ZOOM}
                  step={0.05}
                  data-testid="cc-camera-zoom-slider"
                  value={lab.camera.zoom}
                  onChange={(e) => store().restoreCamera({ ...lab.camera, zoom: Number(e.target.value) })}
                />
                <bdi className="num">{lab.camera.zoom.toFixed(2)}×</bdi>
              </label>
              <div className="camera-presets">
                <button type="button" className="button button--small" onClick={() => store().issueViewCommand('lookAt', [zenithEqj[0], zenithEqj[1], zenithEqj[2]])}>
                  {text('Zenith', 'سرسو')}
                </button>
                <button type="button" className="button button--small" onClick={() => store().issueViewCommand('lookAt', [0, 0, 1])}>
                  {text('North Pole', 'قطب شمال')}
                </button>
                <button type="button" className="button button--small" onClick={() => store().issueViewCommand('lookAt', [1, 0, 0])}>
                  {text('Equator', 'استوا')}
                </button>
                <button type="button" className="button button--small" onClick={() => store().issueViewCommand('reset')}>
                  <RotateCcw size={12} strokeWidth={1.6} aria-hidden="true" />
                  <span>{text('Reset', 'بازنشانی')}</span>
                </button>
              </div>
            </fieldset>

            <fieldset className="cc-group">
              <legend>{text('Over-the-Pole & Modifiers', 'چرخش فراقطبی و کلیدهای کمکی')}</legend>
              <ToggleSwitch
                checked={lab.overThePoleMode}
                testId="over-the-pole-toggle"
                onChange={(v) => store().setOverThePoleMode(v)}
                label={text('Over-the-Pole / Trackball Orbit', 'حالت فراقطبی (چرخش آزاد از روی قطب‌ها)')}
              />
              <p className="note">
                {lab.overThePoleMode
                  ? text(
                      'Unconstrained trackball active — drag smoothly across North/South poles with zero gimbal lock.',
                      'حالت آزاد فعال است — می‌توانید بدون قفل گیمبال از روی قطب‌های شمال و جنوب عبور کنید.',
                    )
                  : text(
                      `Standard orbit clamped consistently at ±${MAX_PITCH_DEG}° (matching slider and drag).`,
                      `چرخش استاندارد با محدودیت یکسان ±${MAX_PITCH_DEG}° (در اسلایدر و درگ).`,
                    )}
              </p>
              <dl className="cc-mod-legend" data-testid="modifier-legend">
                <div>
                  <dt><kbd>{text('Right / Middle', 'راست / وسط')}</kbd> + {text('Drag', 'درگ')}</dt>
                  <dd>{text('Over-the-Pole trackball rotation', 'چرخش فراقطبی بدون قفل گیمبال')}</dd>
                </div>
                <div>
                  <dt><kbd>Ctrl</kbd> + {text('Drag', 'درگ')}</dt>
                  <dd>{text('Fine-precision orbit (0.2× speed)', 'چرخش دقیق (سرعت ۰.۲ برابر)')}</dd>
                </div>
                <div>
                  <dt><kbd>Shift</kbd> + {text('Drag', 'درگ')}</dt>
                  <dd>{text('15° angle snapping', 'قفل زاویه‌ای ۱۵ درجه')}</dd>
                </div>
              </dl>
            </fieldset>
          </div>
        )}

        {tab === 'export' && (
          <div className="cc-section">
            <fieldset className="cc-group">
              <legend>{text('App / Workspace Screenshot', 'اسکرین‌شات برنامه / فضای مرکزی')}</legend>
              <SaveImageButton />
            </fieldset>
            <fieldset className="cc-group">
              <legend>{text('Sphere Graphics · PNG', 'خروجی گرافیکی کره · PNG')}</legend>
              <SceneExportContent
                compact
                liveRecapture
                capture={() => {
                  if (!sphereSceneRegistry.scene) throw new Error('scene unavailable');
                  return sphereSceneRegistry.scene.createExportSnapshot();
                }}
              />
            </fieldset>
          </div>
        )}

        {tab === 'appearance' && (
          <div className="cc-section">
            <fieldset className="cc-group">
              <legend>{text('Application Theme', 'تم برنامه')}</legend>
              <ThemeSegmentedPicker testId="cc-theme-picker" showLabels />
              <p className="note">
                {text(
                  'Jump directly between Light, Dark, and Red Night-Vision with zero cycling.',
                  'مستقیماً بین حالت روشن، تاریک و قرمز شبانه جابه‌جا شوید.',
                )}
              </p>
              {lab.appTheme === 'red' && (
                <label className="field-inline">
                  <span>{text('Red intensity', 'شدت قرمز')}</span>
                  <input
                    data-testid="red-intensity"
                    type="range"
                    min="0.6"
                    max="1"
                    step="0.05"
                    value={lab.redIntensity}
                    onChange={(e) => store().setRedIntensity(Number(e.target.value))}
                  />
                  <bdi className="num">{Math.round(lab.redIntensity * 100)}%</bdi>
                </label>
              )}
            </fieldset>

            <fieldset className="cc-group">
              <legend>{t('header.language')}</legend>
              <SegmentedControl
                dir="ltr"
                testId="cc-language"
                value={language}
                ariaLabel={t('header.language')}
                options={[
                  { value: 'en', label: 'English' },
                  { value: 'fa', label: 'فارسی' },
                ]}
                onChange={(val) => store().setLanguage(val as 'en' | 'fa')}
              />
            </fieldset>
          </div>
        )}
      </div>
    </aside>,
    document.body,
  );
}
