import { PanelResize } from './PanelResize';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, Compass, Eye, EyeOff, Grid3X3, Orbit, Settings2, Sigma, SunMoon } from 'lucide-react';
import { EdgeSectionRail, type EdgeRailSection } from '../EdgeSectionRail';
import { PROVIDER_NAME, PROVIDER_VERSION } from '../../adapters/astronomyEngine';
import {
  EXTRA_DISPLAY_KEYS,
  GUIDE_GROUPS,
  groupCheckState,
  type GuideCheckState,
  type GuideGroupId,
} from '../../core/view/guideGroups';
import type { AppInfo } from '../../shared/bridge';
import type { DisplayOptions } from '../../shared/viewTypes';
import { useLabStore } from '../../state/labStore';
import { MAX_PITCH_DEG } from '../../render/cameraMath';
import { getBridge } from '../bridge';
import { formatCoordinate } from '../format';
import { useI18n } from '../i18n/useI18n';
import type { MessageKey } from '../i18n/messages';
import { BodiesPanel } from './BodiesPanel';
import { SatellitesPanel } from './SatellitesPanel';
import { StellariumPanel } from './StellariumPanel';
import { ConstructionInspector } from './ConstructionInspector';
import { FormulaInspector } from './FormulaInspector';
import { InfoPopover } from './InfoPopover';
import { SelectField } from './SelectField';
import { SegmentedControl } from './SegmentedControl';
import { ActiveBadge, Num } from './StatusBadge';
import { useObserverStore } from '../../state/observerStore';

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

const GROUP_LABELS: Readonly<Record<GuideGroupId, { en: string; fa: string }>> = {
  equatorial: { en: 'Equatorial System', fa: 'دستگاه استوایی' },
  horizontal: { en: 'Horizontal System', fa: 'دستگاه افقی' },
  ecliptic: { en: 'Ecliptic / Zodiac', fa: 'دایرةالبروج' },
  galactic: { en: 'Galactic System', fa: 'دستگاه کهکشانی' },
};

const GROUP_SWATCH: Readonly<Record<GuideGroupId, string>> = {
  equatorial: '#cc3d8a',
  horizontal: '#2e7d32',
  ecliptic: '#c47f00',
  galactic: '#2f6fd1',
};

/** Colour swatch next to each reference toggle (the same hue as the lines; text labels on the sphere repeat it). */
const SWATCH: Partial<Record<keyof DisplayOptions, string>> = {
  showEquator: '#cc3d8a',
  showHorizon: '#2e7d32',
  showHorizonGrid: '#9cc89f',
  showMeridian: '#5b6b7d',
  showEcliptic: '#c47f00',
  showEclipticGrid: '#e0b366',
  showGalactic: '#2f6fd1',
  showGalacticGrid: '#9fbbe8',
  showSun: '#e0a100',
  showMoon: '#64748b',
  showBodyTraces: '#d97706',
};

function TriStateCheckbox({
  state,
  onToggle,
  testId,
  label,
}: {
  state: GuideCheckState;
  onToggle: () => void;
  testId: string;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === 'mixed';
  }, [state]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={state === 'on'}
      aria-checked={state === 'mixed' ? 'mixed' : state === 'on'}
      aria-label={label}
      data-testid={testId}
      onChange={onToggle}
    />
  );
}

function useAppInfo(): AppInfo | null | undefined {
  const [info, setInfo] = useState<AppInfo | null | undefined>(undefined);
  useEffect(() => {
    const bridge = getBridge();
    if (!bridge) {
      setInfo(null);
      return;
    }
    let cancelled = false;
    bridge
      .getAppInfo()
      .then((value) => {
        if (!cancelled) setInfo(value);
      })
      .catch(() => {
        if (!cancelled) setInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return info;
}

const fixed = (value: number, digits: number): string => (Object.is(value, -0) ? 0 : value).toFixed(digits);

export function InspectorPanel() {
  const { t, language } = useI18n();
  const fa = language === 'fa';
  const camera = useLabStore((state) => state.camera);
  const display = useLabStore((state) => state.display);
  const toggleDisplay = useLabStore((state) => state.toggleDisplay);
  const toggleGuideGroup = useLabStore((state) => state.toggleGuideGroup);
  const clearAllGuides = useLabStore((state) => state.clearAllGuides);
  const info = useAppInfo();
  const precision = useLabStore((s) => s.coordinatePrecision);
  const setPrecision = useLabStore((s) => s.setCoordinatePrecision);
  const snapToReferences = useLabStore((s) => s.snapToReferences);
  const angleFormat = useLabStore((s) => s.angleFormat);
  const labelDensity = useLabStore((s) => s.labelDensity);
  const restoreCamera = useLabStore((s) => s.restoreCamera);
  const issueViewCommand = useLabStore((s) => s.issueViewCommand);
  const zenithEqj = useObserverStore((s) => s.frames.eqjToHorizontal[2]);
  const [openGroups, setOpenGroups] = useState<Record<GuideGroupId, boolean>>({
    equatorial: true,
    horizontal: true,
    ecliptic: false,
    galactic: false,
  });

  const precisionOptions = [
    { value: 'auto', label: t('display.precisionAuto') },
    ...Array.from({ length: 9 }, (_, digits) => ({ value: String(digits), label: t('display.precisionDigits', { digits }) })),
  ];

  const panelRef = useRef<HTMLElement>(null);
  const railSections = useMemo<readonly EdgeRailSection[]>(
    () => [
      { id: 'selection', label: fa ? 'انتخاب' : 'Selection', icon: <Compass size={13} strokeWidth={1.6} /> },
      { id: 'bodies', label: fa ? 'خورشید و ماه' : 'Sun & Moon', icon: <SunMoon size={13} strokeWidth={1.6} /> },
      { id: 'formulas', label: fa ? 'فرمول‌ها' : 'Formulas', icon: <Sigma size={13} strokeWidth={1.6} /> },
      { id: 'satellites', label: fa ? 'ماهواره‌ها' : 'Satellites', icon: <Orbit size={13} strokeWidth={1.6} /> },
      { id: 'view', label: fa ? 'زاویه دید' : 'Viewing Angle', icon: <Eye size={13} strokeWidth={1.6} /> },
      { id: 'guides', label: fa ? 'خطوط راهنما' : 'Guide Lines', icon: <Grid3X3 size={13} strokeWidth={1.6} /> },
      { id: 'reference', label: fa ? 'مرجع' : 'Reference', icon: <BookOpen size={13} strokeWidth={1.6} /> },
      { id: 'program', label: fa ? 'برنامه' : 'Display', icon: <Settings2 size={13} strokeWidth={1.6} /> },
    ],
    [fa],
  );
  const ra = camera.centerRaDeg;
  return (
    <aside ref={panelRef} className="panel panel--inspector" aria-labelledby="inspector-title">
      <EdgeSectionRail containerRef={panelRef} sections={railSections} ariaLabel={fa ? 'پرش سریع به بخش‌ها' : 'Jump to section'} testId="inspector-section-rail" />
      <h2 id="inspector-title">{t('inspector.title')}</h2>

      <div data-rail-section="selection"><ConstructionInspector /></div>

      <details open className="inspector-group" data-rail-section="bodies"><summary>{t('body.title')}</summary><BodiesPanel /></details>
      <div data-rail-section="formulas"><FormulaInspector /></div>
      <div data-rail-section="satellites"><SatellitesPanel /></div>
      <StellariumPanel />

      <section aria-labelledby="inspector-view" data-testid="viewing-angle-panel" data-rail-section="view">
        <h3 id="inspector-view">
          {fa ? 'زاویهٔ دید' : 'Viewing angle'} <ActiveBadge />
        </h3>
        <div className="camera-presets" role="group" aria-label={fa ? 'نماهای آماده' : 'Camera presets'}>
          <button type="button" className="button button--small" data-testid="cam-preset-zenith" onClick={() => issueViewCommand('lookAt', [zenithEqj[0], zenithEqj[1], zenithEqj[2]])}>
            {fa ? 'سرسو' : 'Zenith'}
          </button>
          <button type="button" className="button button--small" data-testid="cam-preset-ncp" onClick={() => issueViewCommand('lookAt', [0, 0, 1])}>
            {fa ? 'قطب شمال' : 'North Pole'}
          </button>
          <button type="button" className="button button--small" data-testid="cam-preset-equator" onClick={() => issueViewCommand('lookAt', [1, 0, 0])}>
            {fa ? 'استوا' : 'Equator'}
          </button>
          <button type="button" className="button button--small" data-testid="cam-preset-horizon" onClick={() => issueViewCommand('lookAt', [zenithEqj[2] !== 0 ? -zenithEqj[2] : 0, 0, zenithEqj[0]])}>
            {fa ? 'افق' : 'Horizon'}
          </button>
          <button type="button" className="button button--small" data-testid="cam-preset-reset" onClick={() => issueViewCommand('reset')}>
            {fa ? 'بازنشانی' : 'Reset'}
          </button>
        </div>
        <div className="camera-sliders">
          <label className="field-inline">
            <span>{t('inspector.yaw')}</span>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              data-testid="camera-yaw-slider"
              value={Math.round(camera.yawDeg)}
              onChange={(e) => restoreCamera({ ...camera, yawDeg: Number(e.target.value) })}
            />
            <span data-testid="readout-yaw"><Num>{fixed(camera.yawDeg, 1)}°</Num></span>
          </label>
          <label className="field-inline">
            <span>{t('inspector.pitch')}</span>
            <input
              type="range"
              min={-MAX_PITCH_DEG}
              max={MAX_PITCH_DEG}
              step={0.5}
              data-testid="camera-pitch-slider"
              value={Math.max(-MAX_PITCH_DEG, Math.min(MAX_PITCH_DEG, camera.pitchDeg))}
              onChange={(e) => restoreCamera({ ...camera, pitchDeg: Number(e.target.value) })}
            />
            <span data-testid="readout-pitch"><Num>{fixed(camera.pitchDeg, 1)}°</Num></span>
          </label>
        </div>
        <dl className="readout" data-testid="camera-readout">
          <div>
            <dt>{t('inspector.zoom')}</dt>
            <dd data-testid="readout-zoom">
              <Num>{fixed(camera.zoom, 2)}×</Num>
            </dd>
          </div>
          <div>
            <dt>{t('inspector.centerEqj')}</dt>
            <dd data-testid="readout-center">
              {t('inspector.ra')} <Num>{ra === undefined ? t('inspector.undefined') : `${formatCoordinate(ra / 15, precision, 3)} h (${formatCoordinate(ra, precision, 2)}°)`}</Num>
              <br />
              {t('inspector.dec')} <Num>{formatCoordinate(camera.centerDecDeg, precision, 2)}°</Num>
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="inspector-display" data-rail-section="guides">
        <div className="section-head-inline">
          <h3 id="inspector-display">
            <span>{t('inspector.displaySection')}</span>
            <InfoPopover
              label={fa ? 'راهنمای خطوط مختصات' : 'Guide lines help'}
              text={
                fa
                  ? 'هر دستگاه مختصات به‌صورت یک گروه سه‌حالته (خاموش / جزئی / روشن) فعال می‌شود. با دکمهٔ «خاموش کردن همه خطوط» می‌توانید تمام شبکه‌ها را یک‌جا پاک کنید.'
                  : 'Toggle an entire coordinate system with one tri-state checkbox (off, partial, or all on), or expand any group to switch individual lines.'
              }
            />
          </h3>
          <button
            type="button"
            className="button button--small guides-clear-btn"
            data-testid="guides-clear-all"
            title={fa ? 'خاموش کردن همه خطوط' : 'Turn All Off'}
            onClick={() => clearAllGuides()}
          >
            <EyeOff size={12} strokeWidth={1.5} aria-hidden="true" />
            <span>{fa ? 'خاموش کردن همه' : 'Turn All Off'}</span>
          </button>
        </div>

        <div className="field-inline">
          <span>{t('display.coordinatePrecision')}</span>
          <SelectField
            testId="coordinate-precision"
            value={precision === null ? 'auto' : String(precision)}
            options={precisionOptions}
            ariaLabel={t('display.coordinatePrecision')}
            ariaDescribedBy="precision-help"
            onChange={(val) => setPrecision(val === 'auto' ? null : Number(val))}
          />
        </div>
        <p className="note" id="precision-help">{t('display.precisionHelp')}</p>

        <div className="guide-groups" data-testid="guide-groups">
          {GUIDE_GROUPS.map((group) => {
            const state = groupCheckState(display, group.id);
            const expanded = openGroups[group.id];
            const label = GROUP_LABELS[group.id][language];
            return (
              <div key={group.id} className="guide-group" data-guide-state={state}>
                <div className="guide-group__row">
                  <label className="guide-group__check">
                    <TriStateCheckbox
                      state={state}
                      testId={`guide-group-${group.id}`}
                      label={label}
                      onToggle={() => toggleGuideGroup(group.id)}
                    />
                    <span className="swatch" style={{ background: GROUP_SWATCH[group.id] }} aria-hidden="true" />
                    <span>{label}</span>
                  </label>
                  <button
                    type="button"
                    className="guide-group__chevron"
                    aria-expanded={expanded}
                    aria-label={fa ? `نمایش زیرخطوط ${label}` : `Expand ${label}`}
                    data-testid={`guide-expand-${group.id}`}
                    onClick={() => setOpenGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))}
                  >
                    {expanded ? <ChevronDown size={13} strokeWidth={1.6} aria-hidden="true" /> : <ChevronRight size={13} strokeWidth={1.6} aria-hidden="true" />}
                  </button>
                </div>
                {expanded && (
                  <ul className="check-list guide-group__items">
                    {group.keys.map((key) => (
                      <li key={key}>
                        <label>
                          <input type="checkbox" checked={display[key]} onChange={() => toggleDisplay(key)} data-display={key} />
                          {SWATCH[key] ? <span className="swatch" style={{ background: SWATCH[key] }} aria-hidden="true" /> : null}
                          <span>{t(DISPLAY_LABELS[key])}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>

        <ul className="check-list display-extras">
          {EXTRA_DISPLAY_KEYS.map((key) => (
            <li key={key}>
              <label>
                <input type="checkbox" checked={display[key]} onChange={() => toggleDisplay(key)} data-display={key} />
                {SWATCH[key] ? <span className="swatch" style={{ background: SWATCH[key] }} aria-hidden="true" /> : null}
                <span>{t(DISPLAY_LABELS[key])}</span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <details className="inspector-group accordion" data-rail-section="reference"><summary>{fa ? 'مرجع' : 'Reference'}</summary><section aria-labelledby="inspector-reference">
        <h3 id="inspector-reference">{fa ? 'مرجع علمی' : 'Reference'}</h3>
        <dl className="readout">
          <div>
            <dt>{fa ? 'چارچوب مبنا' : 'Baseline frame'}</dt>
            <dd><Num>EQJ (J2000.0)</Num></dd>
          </div>
          <div>
            <dt>{fa ? 'میل دایرةالبروج' : 'Obliquity'}</dt>
            <dd><Num>ε = 23.4393°</Num></dd>
          </div>
          <div>
            <dt>{fa ? 'افق / سمت' : 'Azimuth'}</dt>
            <dd>{fa ? 'شمال = ۰°، ساعتگرد N→E' : '0° = North, clockwise N→E'}</dd>
          </div>
          <div>
            <dt>{t('inspector.provider')}</dt>
            <dd data-testid="readout-provider">
              <Num>
                {PROVIDER_NAME} {PROVIDER_VERSION}
              </Num>
            </dd>
          </div>
        </dl>
      </section>
      </details>

      <details className="inspector-group accordion" data-rail-section="program"><summary>{fa ? 'برنامه و تنظیمات' : 'Program'}</summary><section aria-labelledby="inspector-app">
        <h3 id="inspector-app">{fa ? 'برنامه و تنظیمات' : 'Program'}</h3>
        <div className="program-settings">
          <div className="field-inline">
            <span>{fa ? 'قالب زاویه' : 'Angle format'}</span>
            <SegmentedControl
              testId="setting-angle-format"
              value={angleFormat}
              ariaLabel={fa ? 'قالب زاویه' : 'Angle format'}
              options={[
                { value: 'decimal', label: fa ? 'اعشاری' : 'Decimal' },
                { value: 'dms', label: 'DMS' },
              ]}
              onChange={(val) => useLabStore.getState().setAngleFormat(val as 'decimal' | 'dms')}
            />
          </div>
          <label className="check-row">
            <input
              type="checkbox"
              data-testid="setting-magnetic-snap"
              checked={snapToReferences}
              onChange={(e) => useLabStore.getState().setSnapToReferences(e.target.checked)}
            />
            <span>{fa ? 'چسبندگی مغناطیسی به مرجع‌ها (۶°)' : 'Magnetic snap to references (6°)'}</span>
          </label>
          <div className="field-inline">
            <span>{fa ? 'تراکم برچسب' : 'Label density'}</span>
            <SegmentedControl
              testId="setting-label-density"
              value={labelDensity}
              ariaLabel={fa ? 'تراکم برچسب' : 'Label density'}
              options={[
                { value: 'minimal', label: fa ? 'حداقل' : 'Minimal' },
                { value: 'standard', label: fa ? 'معمولی' : 'Standard' },
              ]}
              onChange={(val) => useLabStore.getState().setLabelDensity(val as 'minimal' | 'standard')}
            />
          </div>
          <button
            type="button"
            className="button button--small"
            data-testid="setting-reset-prefs"
            onClick={() => useLabStore.getState().resetWorkspacePreferences()}
          >
            {fa ? 'بازنشانی تنظیمات' : 'Reset Preferences'}
          </button>
        </div>
        <dl className="readout">
          <div>
            <dt>{t('inspector.version')}</dt>
            <dd>
              <Num>{info ? info.version : __APP_VERSION__}</Num>
            </dd>
          </div>
          <div>
            <dt>{t('inspector.runtime')}</dt>
            <dd data-testid="readout-runtime">
              {info ? (
                <Num>
                  Electron {info.electron} · Chromium {info.chrome.split('.')[0]}
                </Num>
              ) : (
                t('inspector.runtimeBrowser')
              )}
            </dd>
          </div>
        </dl>
      </section>
      </details>
    <PanelResize panel="inspector" /></aside>
  );
}
