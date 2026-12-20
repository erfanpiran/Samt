import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SceneExportSnapshot } from '../../render/SceneExport';
import { SceneExportError, validateExportOptions, type ExportTheme, type SceneExportOptions } from '../../shared/sceneExport';
import { getBridge } from '../bridge';
import { useI18n } from '../i18n/useI18n';
import { SelectField } from './SelectField';

const RATIOS = { '16:9': 16 / 9, '4:3': 4 / 3, '1:1': 1, '4:5': 4 / 5, '9:16': 9 / 16 };
type Ratio = keyof typeof RATIOS | 'custom';

/** Separate from SaveImageButton: no capturePage, DOM rasterization, or live-camera edits. */
export function SceneExportPanel({ capture }: { capture: () => SceneExportSnapshot }) {
  const { language, t } = useI18n();
  const text = (en: string, fa: string) => language === 'fa' ? fa : en;
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const [width, setWidth] = useState('1920'), [height, setHeight] = useState('1080');
  const [ratio, setRatio] = useState<Ratio>('16:9');
  const [theme, setTheme] = useState<ExportTheme>('light'), [background, setBackground] = useState('#e8eff9');
  const [scale, setScale] = useState('1'), [offsetX, setOffsetX] = useState('0'), [offsetY, setOffsetY] = useState('0');
  const [preview, setPreview] = useState<string | null>(null), [status, setStatus] = useState('');
  const [failed, setFailed] = useState(false);
  const snapshot = useRef<SceneExportSnapshot | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);
  useEffect(() => () => snapshot.current?.dispose(), []);
  const options = (): SceneExportOptions => {
    if ([width,height,scale,offsetX,offsetY].some(v=>!v.trim())) throw new SceneExportError('settings');
    return { width: Number(width), height: Number(height), theme, background, scale:Number(scale), offsetX:Number(offsetX)/100, offsetY:Number(offsetY)/100 };
  };
  const changed = () => { setPreview(null); setStatus(''); setFailed(false); };
  const report = (error: unknown) => {
    setFailed(true);
    setStatus(error instanceof SceneExportError && error.code === 'size'
      ? text('This size exceeds the export or GPU limit. Use 64–4096 px per side and at most 8 megapixels; try 1920×1080 or smaller.', 'این اندازه از محدودیت خروجی یا GPU بیشتر است. هر ضلع ۶۴ تا ۴۰۹۶ پیکسل و کل تصویر حداکثر ۸ مگاپیکسل باشد؛ ۱۹۲۰×۱۰۸۰ یا کوچک‌تر را امتحان کنید.')
      : error instanceof SceneExportError && error.code === 'settings'
        ? text('Check the dimensions, colour and composition values.', 'ابعاد، رنگ و مقادیر ترکیب‌بندی را بررسی کنید.')
        : text('The graphics device could not render the image. Try a smaller size, or close and reopen the export panel.', 'دستگاه گرافیکی نتوانست تصویر را رندر کند. اندازه را کمتر کنید یا پنل خروجی را ببندید و دوباره باز کنید.'));
  };
  const generate = async (save: boolean) => {
    if (busy || !snapshot.current) return;
    setBusy(true); setFailed(false); setStatus(text('Rendering…', 'در حال رندر…'));
    try {
      const selected = options(); validateExportOptions(selected);
      await document.fonts.ready;
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (!snapshot.current) return;
      const factor = save ? 1 : Math.max(64 / Math.min(selected.width, selected.height), Math.min(1, 720 / Math.max(selected.width, selected.height)));
      const png = snapshot.current.render({ ...selected, width: Math.round(selected.width * factor), height: Math.round(selected.height * factor) });
      if (!save) { setPreview(png); setStatus(text('Preview ready. The saved file uses the selected pixel dimensions.', 'پیش‌نمایش آماده است. فایل با ابعاد پیکسلی انتخاب‌شده ذخیره می‌شود.')); return; }
      const bridge = getBridge();
      if (bridge) {
        const result = await bridge.saveSceneImage(language, png);
        if (result.status === 'saved') setStatus(t('save.saved', { name: result.fileName, width: result.width, height: result.height }));
        else if (result.status === 'error') { setFailed(true); setStatus(t('save.failed', { reason: t(`save.error.${result.code}`) })); }
        else setStatus(t(result.status === 'busy' ? 'save.busy' : 'save.canceled'));
      } else {
        const link = document.createElement('a'); link.href = png; link.download = 'spherical-astronomy-lab-sphere.png'; link.click();
        setStatus(text('PNG sent to browser downloads.', 'PNG به دانلودهای مرورگر فرستاده شد.'));
      }
    } catch (error) { report(error); } finally { setBusy(false); }
  };
  const close = () => {
    if (busy) return;
    dialog.current?.close(); setOpen(false); setPreview(null); snapshot.current?.dispose(); snapshot.current = null;
  };
  const chooseResolution = (size: number) => {
    if (ratio !== 'custom') { chooseRatio(ratio, size); return; }
    const w=Number(width), h=Number(height);
    if (!(w>0 && h>0 && Number.isFinite(w+h))) { report(new SceneExportError('settings')); return; }
    setWidth(String(Math.round(size*w/Math.max(w,h)))); setHeight(String(Math.round(size*h/Math.max(w,h)))); changed();
  };
  const chooseRatio = (next: Ratio, longEdge = Math.max(Number(width), Number(height))) => {
    setRatio(next); changed();
    if (next === 'custom') return;
    const r = RATIOS[next], size = Number.isFinite(longEdge) && longEdge >= 64 ? longEdge : 1920;
    setWidth(String(Math.round(r >= 1 ? size : size * r))); setHeight(String(Math.round(r >= 1 ? size / r : size)));
  };
  return <>
    <button className="button button--small" type="button" data-testid="scene-export-open" onClick={() => {
      try { snapshot.current?.dispose(); snapshot.current = capture(); setScale(String(1 / snapshot.current.sourceZoom)); setOffsetX('0'); setOffsetY('0'); changed(); setOpen(true); }
      catch (error) { report(error); setOpen(true); }
    }}>{text('Export sphere…', 'خروجی گرافیکی کره…')}</button>
    {open && createPortal(<dialog ref={dialog} className="scene-export" aria-labelledby="scene-export-title" onCancel={e => { e.preventDefault(); close(); }}>
      <div className="scene-export__head"><h2 id="scene-export-title">{text('Sphere graphics · PNG', 'خروجی گرافیکی کره · PNG')}</h2><button type="button" className="button" disabled={busy} onClick={close} data-testid="scene-export-close">{text('Close', 'بستن')}</button></div>
      <p className="note">{text('A frozen copy of the external sphere at opening, including its selected geometry and labels. Reopen to capture new changes. Full-app screenshots remain in the header.', 'نسخه‌ای ثابت از کرهٔ خارجی هنگام بازکردن پنل، همراه هندسه و برچسب‌های انتخاب‌شده. برای تغییرات تازه، پنل را دوباره باز کنید. اسکرین‌شات کل برنامه همچنان در نوار بالا موجود است.')}</p>
      <p className="note">{text('File appearance is independent and defaults to print-safe Scientific light. Choose Current view to include active dark or observing-red appearance.','ظاهر فایل مستقل است و به‌صورت پیش‌فرض «علمی روشن» (مناسب چاپ) است. برای ثبت نمای تاریک یا قرمز رصد، گزینهٔ نمای فعلی را انتخاب کنید.')}</p>
      <div className="scene-export__layout"><fieldset disabled={busy}>
        <legend>{text('Output settings', 'تنظیمات خروجی')}</legend>
        <div className="field-inline"><span>{text('Aspect ratio', 'نسبت تصویر')}</span><SelectField testId="export-ratio" value={ratio} ariaLabel={text('Aspect ratio', 'نسبت تصویر')} options={[...Object.keys(RATIOS).map(r => ({ value: r, label: r })), { value: 'custom', label: text('Custom', 'سفارشی') }]} onChange={val => chooseRatio(val as Ratio)} /></div>
        <div className="field-inline"><span>{text('Resolution (long edge)', 'وضوح (ضلع بلند)')}</span><SelectField testId="export-resolution" value="" placeholder={text('Choose…', 'انتخاب…')} ariaLabel={text('Resolution (long edge)', 'وضوح (ضلع بلند)')} options={[1280, 1920, 2560, 3840].map(n => ({ value: String(n), label: `${n} px` }))} onChange={val => chooseResolution(Number(val))} /></div>
        <div className="numeric__row"><label className="field-inline">{text('Width (px)', 'عرض (پیکسل)')}<input className="num" type="number" min="64" max="4096" step="1" value={width} data-testid="export-width" onChange={e => { setWidth(e.target.value); if (ratio !== 'custom') setHeight(String(Math.round(Number(e.target.value) / RATIOS[ratio]))); changed(); }} /></label>
          <label className="field-inline">{text('Height (px)', 'ارتفاع (پیکسل)')}<input className="num" type="number" min="64" max="4096" step="1" value={height} data-testid="export-height" onChange={e => { setHeight(e.target.value); if (ratio !== 'custom') setWidth(String(Math.round(Number(e.target.value) * RATIOS[ratio]))); changed(); }} /></label></div>
        <div className="field-inline"><span>{text('File theme', 'تم فایل خروجی')}</span><SelectField testId="export-theme" value={theme} ariaLabel={text('File theme', 'تم فایل خروجی')} options={[{ value: 'light', label: text('Scientific light', 'علمی روشن') }, { value: 'dark', label: text('Dark', 'تاریک') }, { value: 'transparent', label: text('Transparent / presentation', 'شفاف / ارائه') }, { value: 'color', label: text('Custom background', 'پس‌زمینهٔ دلخواه') }, { value: 'current', label: text('Current view (captured)', 'نمای فعلی (ثبت‌شده)') }]} onChange={val => { setTheme(val as ExportTheme); changed(); }} /></div>
        {theme === 'color' && <label className="field-inline">{text('Background colour', 'رنگ پس‌زمینه')}<input type="color" data-testid="export-color" value={background} onChange={e => { setBackground(e.target.value); changed(); }} /></label>}
        <label className="field-inline">{text('Composition scale', 'مقیاس ترکیب‌بندی')}<input className="num" type="number" min="0.1" max="4" step="0.1" value={scale} data-testid="export-scale" onChange={e => { setScale(e.target.value); changed(); }} /></label>
        <label className="field-inline">{text('Horizontal offset (%)', 'جابه‌جایی افقی (٪)')}<input className="num" type="number" min="-50" max="50" value={offsetX} onChange={e => { setOffsetX(e.target.value); changed(); }} /></label>
        <label className="field-inline">{text('Vertical offset (%)', 'جابه‌جایی عمودی (٪)')}<input className="num" type="number" min="-50" max="50" value={offsetY} onChange={e => { setOffsetY(e.target.value); changed(); }} /></label>
        <button className="button" type="button" data-testid="export-reset" onClick={() => { setScale(String(1 / (snapshot.current?.sourceZoom ?? 1))); setOffsetX('0'); setOffsetY('0'); changed(); }}>{text('Reset composition · fit sphere', 'بازنشانی ترکیب‌بندی · جا دادن کره')}</button>
        <p className="note">{text('Camera angle and scientific values stay unchanged. Transparent means alpha outside the sphere. Exported PNGs include a subtle bottom-right attribution credit.', 'زاویهٔ دوربین و مقادیر علمی تغییر نمی‌کنند. در حالت شفاف، بیرون کره alpha دارد. فایل‌های PNG خروجی دارای نشان ظریف پایین-راست هستند.')}</p>
      </fieldset><div className="scene-export__preview" data-testid="export-preview-box">
        {preview ? <img src={preview} alt={text('Sphere export preview', 'پیش‌نمایش خروجی کره')} data-testid="export-preview" /> : <p>{text('Generate a preview to check the composition.', 'برای بررسی ترکیب‌بندی، پیش‌نمایش بسازید.')}</p>}
      </div></div>
      <p className="note" data-testid="export-dimensions"><bdi dir="ltr">{width} × {height} px · {(Number(width)*Number(height)/1e6).toFixed(2)} MP</bdi> — {text('File dimensions, independent of window and workspace.', 'ابعاد فایل، مستقل از پنجره و فضای کار.')}</p>
      <div className="numeric__actions"><button className="button" type="button" disabled={busy} onClick={() => void generate(false)} data-testid="export-preview-button">{text('Generate preview', 'ساخت پیش‌نمایش')}</button>
        <button className="button" type="button" disabled={busy || !preview} onClick={() => void generate(true)} data-testid="export-save">{text('Save scene PNG', 'ذخیرهٔ PNG صحنه')}</button></div>
      <p className={failed ? 'tool-message tool-message--error' : 'note'} role={failed ? 'alert' : 'status'} data-testid="export-status">{status}</p>
    </dialog>, document.body)}
  </>;
}
