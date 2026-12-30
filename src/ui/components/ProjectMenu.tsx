import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { parseProject } from '../../core/projects/schema';
import { applyProject, blankProject, captureScene, captureRecovery, makeProject, projectSources } from '../../state/projectScene';
import { exportExperiment } from '../../state/projectExport';
import { usePlaybackStore } from '../../state/playbackStore';
import { useExperimentStore } from '../../state/experimentStore';
import { useEclipseStore } from '../../state/eclipseStore';
import { useEphemerisStore } from '../../state/ephemerisStore';
import type { ProjectResult } from '../../shared/projectTransport';
import { getBridge } from '../bridge';
import { useI18n } from '../i18n/useI18n';
import { clampPopoverRect } from '../viewportPosition';
const fingerprint = () => JSON.stringify({ scene: captureScene(), recovery: captureRecovery() });
const newId = (): string => crypto.randomUUID();
const paint = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
async function settle(): Promise<void> {
  const deadline = performance.now() + 31000;
  do {
    await paint();
    const e = useEclipseStore.getState();
    if (useExperimentStore.getState().status !== 'running' && e.status !== 'running' && e.localStatus !== 'running' && !useEphemerisStore.getState().tracePending) return;
  } while (performance.now() < deadline);
  throw new Error('calculation-time-limit');
}
const ERROR_TEXT: Record<string, [string, string]> = {
  'calculation-time-limit': ['محاسبه در مهلت مقرر تمام نشد. پایان محاسبات را بررسی یا آن‌ها را لغو کنید، سپس خروجی را دوباره بگیرید؛ داده‌های فعلی حفظ شده‌اند.', 'Calculations did not finish in time. Wait for them to finish or cancel them, then retry export; current data is retained.'],
  'unsupported-version': ['نسخهٔ فایل پشتیبانی نمی‌شود.', 'Unsupported project version.'],
  'invalid-project': ['ساختار یا مقادیر فایل معتبر نیست.', 'Invalid project structure or values.'],
  'malformed-json': ['فایل JSON ناقص یا نامعتبر است.', 'Malformed or truncated JSON.'],
  'too-large': ['فایل از حد مجاز ۲ مگابایت بزرگ‌تر است.', 'Project exceeds the 2 MiB limit.'],
  'credential-text': ['متن دارای الگوی اطلاعات محرمانه است؛ آن را حذف کنید.', 'Remove credential-like text before saving.'],
};
export function ProjectMenu() {
  const { language, dir } = useI18n(), fa = language === 'fa', bridge = getBridge();
  const [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [status, setStatus] = useState<readonly [string, string]>(['', '']), [fileName, setFileName] = useState(''), [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const state = useRef({ baseline: fingerprint(), id: newId(), version: __APP_VERSION__, working: false, reportedDirty: false });
  const languageRef = useRef(language); languageRef.current = language;
  const baseline = () => { state.current.baseline = fingerprint(); updateDirty(); };
  function updateDirty() {
    const value = fingerprint() !== state.current.baseline; setDirty(value);
    if (bridge && value !== state.current.reportedDirty) { state.current.reportedDirty = value; void bridge.project({ action: 'dirty', language: languageRef.current, dirty: value }); }
  }
  function feedback(result: ProjectResult) {
    if (result.status === 'error') throw new Error(result.code);
    if (result.status === 'saved') setStatus([`ذخیره شد: ${result.fileName}`, `Saved: ${result.fileName}`]);
    else if (result.status === 'canceled') setStatus(['لغو شد', 'Canceled']);
    else if (result.status === 'busy') throw new Error('busy');
  }
  async function save(as = false): Promise<boolean> {
    if (!bridge) return false;
    const doc = makeProject(state.current.version, state.current.id), saved = fingerprint();
    const result = await bridge.project({ action: as ? 'save-as' : 'save', language, json: JSON.stringify(doc, null, 2) }); feedback(result);
    if (result.status !== 'saved') return false;
    state.current.baseline = saved; setFileName(result.fileName); updateDirty(); return true;
  }
  async function replacement(): Promise<boolean> {
    if (!bridge || fingerprint() === state.current.baseline) return true;
    const result = await bridge.project({ action: 'confirm', language }); feedback(result);
    return result.status === 'discard' || result.status === 'save' && await save();
  }
  async function run(action: 'new' | 'open' | 'save' | 'save-as' | 'export' | 'recovery-save' | 'recovery-open') {
    if (!bridge || state.current.working) return;
    state.current.working = true; setBusy(true); setOpen(false); setStatus(['', '']);
    const app = document.querySelector<HTMLElement>('.app');
    if (app) app.inert = true;
    try {
      if (action === 'new' || action === 'open' || action === 'recovery-open') {
        if (!await replacement()) return;
        if (action === 'new') {
          const doc = blankProject(state.current.version, newId()); applyProject(doc);
          feedback(await bridge.project({ action: 'new', language })); state.current.id = doc.experimentId; setFileName(''); await paint(); baseline();
        } else {
          const result = await bridge.project({ action, language }); feedback(result);
          if (result.status !== 'opened' || !result.json) return;
          const parsed = parseProject(result.json); if (!parsed.ok) throw new Error(parsed.error);
          const doc = applyProject(parsed.value);
          feedback(await bridge.project(action === 'open' ? { action: 'adopt', language, token: result.token } : { action: 'new', language }));
          state.current.id = doc.experimentId; setFileName(action === 'open' ? result.fileName : ''); await paint();
          if (action === 'open') baseline(); else { state.current.baseline = ''; updateDirty(); }
          setStatus(['باز شد و دوباره محاسبه شد', 'Opened and recomputed']);
        }
      } else if (action === 'save' || action === 'save-as') await save(action === 'save-as');
      else {
        // Pause before owning the snapshot; editing stays inert through capture and native dialog.
        usePlaybackStore.getState().pause(); await settle();
        const doc = makeProject(state.current.version, state.current.id);
        if (action === 'recovery-save') feedback(await bridge.project({ action, language, json: JSON.stringify(doc, null, 2) }));
        else {
          const outputs = exportExperiment(doc, 'scientific-view');
          const box = document.querySelector('.center')?.getBoundingClientRect();
          if (!box) throw new Error('missing-view');
          const rect = { x: Math.ceil(box.x), y: Math.ceil(box.y), width: Math.floor(box.right) - Math.ceil(box.x), height: Math.floor(box.bottom) - Math.ceil(box.y) };
          feedback(await bridge.project({ action: 'export', language, json: JSON.stringify(outputs.project, null, 2), markdown: outputs.markdown, csv: outputs.csv, rect }));
        }
      }
    } catch (e) {
      const code = e instanceof Error ? e.message : 'failed';
      setStatus(ERROR_TEXT[code] ?? ['عملیات انجام نشد؛ داده‌های فعلی حفظ شده‌اند.', 'Operation failed; current data is retained.']);
    } finally { if (app) app.inert = false; state.current.working = false; setBusy(false); }
  }
  const runRef=useRef(run); runRef.current=run;
  useEffect(()=>{const handler=(event:Event)=>{const action=(event as CustomEvent).detail;
    if(['new','open','save','save-as','export','recovery-save','recovery-open'].includes(action)) void runRef.current(action);
  };window.addEventListener('sal:project-command',handler);return()=>window.removeEventListener('sal:project-command',handler);},[]);
  const closeHandler = useRef<() => void>(() => undefined);
  closeHandler.current = () => {
    if (!bridge || state.current.working) { bridge?.approveClose(false); return; }
    state.current.working = true;
    const app = document.querySelector<HTMLElement>('.app'); if (app) app.inert = true;
    usePlaybackStore.getState().pause();
    void replacement().then(ok => bridge.approveClose(ok)).catch(() => { bridge.approveClose(false); setStatus(['بستن لغو شد؛ پروژه حفظ شده است.', 'Close canceled; project retained.']); }).finally(() => { if (app) app.inert = false; state.current.working = false; });
  };
  useEffect(() => {
    if (!bridge) return;
    void bridge.getAppInfo().then(info => { state.current.version = info.version; });
    const removers = projectSources.map(source => source.subscribe(() => updateDirty()));
    void bridge.project({ action: 'dirty', language: languageRef.current, dirty: false });
    const removeClose = bridge.onCloseRequested(() => closeHandler.current());
    return () => { removers.forEach(remove => remove()); removeClose(); };
    // The bridge is frozen and callbacks read live stores/refs; locale is read from languageRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge]);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const btn = triggerRef.current;
      const pop = popupRef.current;
      if (!btn || !pop) return;
      const btnRect = btn.getBoundingClientRect();
      const popWidth = Math.min(285, Math.max(220, window.innerWidth - 16));
      pop.style.width = `${Math.round(popWidth)}px`;
      const popHeight = pop.scrollHeight || 280;
      const pos = clampPopoverRect(btnRect, popWidth, popHeight, dir, 8, 6);
      pop.style.left = `${pos.left}px`;
      pop.style.top = `${pos.top}px`;
      pop.style.maxHeight = `${pos.maxHeight}px`;
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, dir]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return <div className="project-menu">
    <button ref={triggerRef} className="button button--small" data-testid="project-menu" aria-expanded={open} onClick={() => setOpen(!open)} disabled={!bridge || busy} title={fileName || (fa ? 'پروژهٔ جدید' : 'New project')}>{fa ? 'پروژه' : 'Project'}{dirty ? ' *' : ''}</button>
    {open && createPortal(<div ref={popupRef} className="project-menu__popup project-menu__popup--fixed" data-sal-overlay="menu" data-testid="project-menu-popup" dir={dir} role="group" aria-label={fa ? 'فایل پروژه' : 'Project file'}>
      {(['new', 'open', 'save', 'save-as', 'export', 'recovery-save', 'recovery-open'] as const).map((action, i) => <button key={action} className="button button--small" data-testid={`project-${action}`} onClick={() => void run(action)}>{(fa ? ['جدید', 'بازکردن…', 'ذخیره', 'ذخیره با نام…', 'گزارش + CSV + تصویر نمای علمی…', 'ثبت بازیابی محلی', 'بازکردن بازیابی محلی'] : ['New', 'Open…', 'Save', 'Save as…', 'Report + CSV + scientific-view PNG…', 'Checkpoint local recovery', 'Open local recovery'])[i]}</button>)}
      <small>{fa ? 'فایل پروژه بازشدنی است؛ خروجی آزمایش در یک پوشهٔ جدید ذخیره می‌شود.' : 'Project files reopen. An export creates a new folder containing all companions.'}</small>
    </div>, document.body)}
    <span role="status" data-testid="project-status" className="project-menu__status">{busy ? (fa ? 'در حال انجام…' : 'Working…') : status[fa ? 0 : 1]}</span>
  </div>;
}
