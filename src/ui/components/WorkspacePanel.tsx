import { getBridge, logToApp } from '../bridge';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import { useLabStore, type AppTheme, type ImmersiveTeachingPref, type UiVerbosity, type WorkspaceLayout, type WorkspaceRatio, type PanelKey } from '../../state/labStore';
import { useI18n } from '../i18n/useI18n';
import { SegmentedControl } from './SegmentedControl';
import { SelectField } from './SelectField';

const PANEL_LABELS: readonly { key: PanelKey; label: 'header.panelTools' | 'header.panelInspector' | 'header.panelTime' }[] = [
  { key: 'tools', label: 'header.panelTools' },
  { key: 'inspector', label: 'header.panelInspector' },
  { key: 'timeBar', label: 'header.panelTime' },
];

function useAlwaysOnTopSync(): void {
  const setAlwaysOnTop = useLabStore((state) => state.setAlwaysOnTop);
  useEffect(() => {
    const bridge = getBridge();
    if (!bridge) {
      setAlwaysOnTop('unavailable');
      return;
    }
    let cancelled = false;
    bridge
      .getAlwaysOnTop()
      .then((value) => {
        if (!cancelled) setAlwaysOnTop(value);
      })
      .catch((error: unknown) => {
        logToApp('warn', `getAlwaysOnTop failed: ${String(error)}`);
        if (!cancelled) setAlwaysOnTop('unavailable');
      });
    return () => {
      cancelled = true;
    };
  }, [setAlwaysOnTop]);
}

function WindowControls() {
  const {t}=useI18n();
  const panels = useLabStore((state) => state.panels);
  const togglePanel = useLabStore((state) => state.togglePanel);
  const alwaysOnTop = useLabStore((state) => state.alwaysOnTop);
  const setAlwaysOnTop = useLabStore((state) => state.setAlwaysOnTop);
  useAlwaysOnTopSync();

  const alwaysOnTopDisabled = alwaysOnTop === 'unavailable' || alwaysOnTop === 'unknown';

  const toggleAlwaysOnTop = (): void => {
    const bridge = getBridge();
    if (!bridge || typeof alwaysOnTop !== 'boolean') return;
    bridge
      .setAlwaysOnTop(!alwaysOnTop)
      .then((applied) => setAlwaysOnTop(applied))
      .catch((error: unknown) => logToApp('error', `setAlwaysOnTop failed: ${String(error)}`));
  };

  return <section aria-label={t('header.panels')}>
        <div className="control-group" role="group" aria-label={t('header.panels')}>
          {PANEL_LABELS.map(({ key, label }) => (
            <button key={key} type="button" className="chip" aria-pressed={panels[key]} onClick={() => togglePanel(key)}>
              {t(label)}
            </button>
          ))}
        </div>

        <label
          className={`switch${alwaysOnTopDisabled ? ' switch--disabled' : ''}`}
          title={alwaysOnTopDisabled ? t('header.alwaysOnTopDesktopOnly') : t('header.alwaysOnTopHelp')}
        >
          <input
            type="checkbox"
            role="switch"
            checked={alwaysOnTop === true}
            disabled={alwaysOnTopDisabled}
            onChange={toggleAlwaysOnTop}
            aria-describedby="always-on-top-help"
          />
          <span>{t('header.alwaysOnTop')}</span>
        </label>
        <span id="always-on-top-help" className="visually-hidden">
          {alwaysOnTopDisabled ? t('header.alwaysOnTopDesktopOnly') : t('header.alwaysOnTopHelp')}
        </span>

</section>;
}

export function WorkspacePanel() {
  const {language,t}=useI18n(); const text=(en:string,fa:string)=>language==='fa'?fa:en;
  // Camera drag/render updates are unrelated to this dialog's preferences.
  const state=useLabStore(useShallow(s=>({
    redIntensity:s.redIntensity, density:s.density, uiScale:s.uiScale,
    uiVerbosity:s.uiVerbosity, immersiveTeaching:s.immersiveTeaching, showLaunchScreen:s.showLaunchScreen,
    appTheme:s.appTheme, workspaceLayout:s.workspaceLayout, workspaceRatio:s.workspaceRatio, coordinatePrecision:s.coordinatePrecision,
    setAppTheme:s.setAppTheme, setWorkspaceLayout:s.setWorkspaceLayout, setWorkspaceRatio:s.setWorkspaceRatio,
    setCoordinatePrecision:s.setCoordinatePrecision, resetWorkspacePreferences:s.resetWorkspacePreferences,
  })));
  const [open,setOpen]=useState(false); const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(open) dialog.current?.showModal();},[open]);
  return <><button type="button" className="button button--small" data-testid="workspace-open" onClick={()=>setOpen(true)}>{text('Workspace…','فضای کار…')}</button>
    {open && createPortal(<dialog className="workspace-dialog" ref={dialog} aria-labelledby="workspace-title" onClose={()=>setOpen(false)}>
      <div className="scene-export__head"><h2 id="workspace-title">{text('Workspace & appearance','فضای کار و ظاهر')}</h2><button type="button" className="button" data-testid="workspace-close" onClick={()=>dialog.current?.close()}>{text('Close','بستن')}</button></div>
      <WindowControls />
      <p className="note">{text('Hidden panels keep unfinished inputs and active Stellarium connections. Use Disconnect in the Stellarium panel to stop a connection.', 'پنل پنهان، ورودی‌های ناتمام و اتصال فعال Stellarium را حفظ می‌کند. برای پایان اتصال، از «قطع اتصال» در پنل Stellarium استفاده کنید.')}</p>
      <div className="field-inline"><span>{text('Application theme','تم برنامه')}</span><SegmentedControl testId="app-theme" value={state.appTheme} ariaLabel={text('Application theme','تم برنامه')} options={[{ value: 'light', label: text('Light','روشن') }, { value: 'dark', label: text('Dark','تاریک') }, { value: 'red', label: text('Observing red','قرمز رصد') }]} onChange={val=>state.setAppTheme(val as AppTheme)} /></div>
      <div className="field-inline"><span>{text('Interface detail','جزئیات رابط')}</span><SegmentedControl testId="verbosity-mode" value={state.uiVerbosity} ariaLabel={text('Interface detail','جزئیات رابط')} options={[{ value: 'guided', label: text('Guided','راهنما') }, { value: 'minimal', label: text('Minimal','مینیمال') }, { value: 'super-minimal', label: text('Icons','آیکون') }]} onChange={val=>useLabStore.getState().setUiVerbosity(val as UiVerbosity)} /></div>
      <div className="field-inline"><span>{text('Immersive teaching','آموزش تمام‌صفحه')}</span><SegmentedControl testId="immersive-teaching-pref" value={state.immersiveTeaching} ariaLabel={text('Immersive teaching','آموزش تمام‌صفحه')} options={[{ value: 'ask', label: text('Ask','بپرس') }, { value: 'always', label: text('Always','همیشه') }, { value: 'never', label: text('Never','هرگز') }]} onChange={val=>useLabStore.getState().setImmersiveTeaching(val as ImmersiveTeachingPref)} /></div>
      <label className="check-row"><input type="checkbox" data-testid="toggle-launch-screen" checked={state.showLaunchScreen} onChange={e=>useLabStore.getState().setShowLaunchScreen(e.target.checked)} /><span>{text('Show quote launch screen on startup','نمایش صفحهٔ نقل‌قول در شروع برنامه')}</span></label>
      <p className="note">{text('Theme applies to controls and every scientific view. Export appearance is independent. Red mode changes app colors, not display backlight or OS dialogs, and does not guarantee night vision.', 'تم روی کنترل‌ها و تمام نماهای علمی اعمال می‌شود؛ ظاهر خروجی مستقل است. حالت قرمز رنگ‌های برنامه را تغییر می‌دهد، نه نور نمایشگر یا پنجره‌های سیستم‌عامل، و حفظ دید شبانه را تضمین نمی‌کند.')}</p>
      {state.appTheme==='red'&&<label className="field-inline">{text('Red intensity (60–100%)','شدت قرمز (۶۰–۱۰۰٪)')}<input data-testid="red-intensity" type="range" min="0.6" max="1" step="0.05" value={state.redIntensity} onChange={e=>useLabStore.getState().setRedIntensity(Number(e.target.value))}/><bdi>{Math.round(state.redIntensity*100)}%</bdi></label>}
      <fieldset><legend>{text('Workspace presets','چیدمان‌های آماده')}</legend><div className="control-group">{(['construction','observation','teaching'] as const).map((preset,i)=><button key={preset} type="button" className="button" data-testid={'preset-workspace-'+preset} onClick={()=>useLabStore.getState().applyWorkspacePreset(preset)}>{(language==='fa'?['ساخت','رصد','آموزش']:['Construction','Observation','Teaching'])[i]}</button>)}</div></fieldset>
      <div className="field-inline"><span>{text('Density','فشردگی')}</span><SegmentedControl testId="density" value={state.density} ariaLabel={text('Density','فشردگی')} options={[{ value: 'comfortable', label: text('Comfortable','راحت') }, { value: 'compact', label: text('Compact','فشرده') }]} onChange={val=>useLabStore.getState().setDensity(val as typeof state.density)} /></div>
      <div className="field-inline"><span>{text('Interface text scale','اندازهٔ متن رابط')}</span><SegmentedControl testId="ui-scale" value={String(state.uiScale)} ariaLabel={text('Interface text scale','اندازهٔ متن رابط')} options={[0.9,1,1.1,1.25].map(n=>({value:String(n),label:`${Math.round(n*100)}%`}))} onChange={val=>useLabStore.getState().setUiScale(Number(val))} /></div>
      <button type="button" className="button" data-testid="reset-layout" onClick={()=>useLabStore.getState().resetLayout()}>{text('Reset panel layout','بازنشانی چیدمان پنل‌ها')}</button>
      <p className="note">{text('Drag a panel edge, or focus its separator and use arrow keys. Double-click restores its width. Hidden panels keep drafts; narrow windows stack panels below the scene.', 'لبهٔ پنل را بکشید، یا جداکننده را با Tab انتخاب و از کلیدهای جهت استفاده کنید. دوبارکلیک عرض را بازنشانی می‌کند. پنل پنهان پیش‌نویس را حفظ می‌کند؛ در عرض کم پنل‌ها زیر صحنه قرار می‌گیرند.')}</p>
      <div className="field-inline"><span>{text('Layout','چیدمان')}</span><SegmentedControl testId="workspace-layout" value={state.workspaceLayout} ariaLabel={text('Layout','چیدمان')} options={[{ value: 'standard', label: text('Lab','آزمایشگاه') }, { value: 'focus', label: text('Full Screen','تمام‌صفحه') }, { value: 'stacked', label: text('Reading','مطالعه') }]} onChange={val=>state.setWorkspaceLayout(val as WorkspaceLayout)} /></div>
      <div className="field-inline"><span>{text('Sphere workspace aspect','نسبت فضای کره')}</span><SelectField testId="workspace-ratio" value={state.workspaceRatio} ariaLabel={text('Sphere workspace aspect','نسبت فضای کره')} options={[{ value: 'auto', label: text('Fit available space','متناسب با فضای موجود') }, ...['16:9','4:3','1:1','9:16'].map(r=>({value:r,label:r}))]} onChange={val=>state.setWorkspaceRatio(val as WorkspaceRatio)} /></div>
      <p className="note">{text('Aspect applies to the main sphere workspace. Other views keep their scientific layouts; image dimensions are independent. Narrow windows place panels below the scene.', 'نسبت تصویر برای فضای اصلی کره است. نماهای دیگر چیدمان علمی خود را دارند و ابعاد فایل خروجی مستقل است. در پنجرهٔ باریک، پنل‌ها زیر صحنه قرار می‌گیرند.')}</p>
      <div className="field-inline"><span>{t('display.coordinatePrecision')}</span><SelectField testId="workspace-precision" value={state.coordinatePrecision===null?'auto':String(state.coordinatePrecision)} ariaLabel={t('display.coordinatePrecision')} options={[{ value: 'auto', label: t('display.precisionAuto') }, ...Array.from({length:9},(_,n)=>({value:String(n),label:t('display.precisionDigits',{digits:n})}))]} onChange={val=>state.setCoordinatePrecision(val==='auto'?null:Number(val))} /></div><p className="note">{t('display.precisionHelp')}</p>
      <button type="button" className="button" data-testid="workspace-reset" onClick={state.resetWorkspacePreferences}>{text('Reset workspace preferences','بازنشانی تنظیمات فضای کار')}</button>
      <p className="note">{text('Restores light panels, standard layout, automatic aspect, 2-decimal precision and visible information. Keeps language, camera, observer, time and scientific objects.', 'پنل روشن، چیدمان پیش‌فرض، نسبت خودکار، دقت ۲ رقم اعشار و نمایش اطلاعات را بازیابی می‌کند. زبان، دوربین، ناظر، زمان و اشیای علمی حفظ می‌شوند.')}</p>
    </dialog>,document.body)}</>;
}
