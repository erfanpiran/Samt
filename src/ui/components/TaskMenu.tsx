import { useEffect, useRef, useState, type ComponentType } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Command } from 'cmdk';
import { Search, Compass, X, Moon, Sun, Eye, BookOpen, SlidersHorizontal, Sparkles } from 'lucide-react';
import { AnalemmaIcon, ObserverHorizonIcon, OlympiadCompassIcon, PzxTriangleIcon } from '../icons/astronomyIcons';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n/useI18n';
import { SelectField } from './SelectField';
import { labCommands, normalizeCommandSearch, type CommandGroup } from '../commands';
import { isTypingTarget } from '../useConstructionShortcuts';
import { useLabStore, type SphereVisualStyle } from '../../state/labStore';
import { useLearningStore, type AppMode } from '../../state/learningStore';

export function TaskMenu() {
  const {language,t}=useI18n(),fa=language==='fa';
  const appMode = useLearningStore((s) => s.appMode);
  const setAppMode = useLearningStore((s) => s.setAppMode);
  const [open,setOpen]=useState(false),[menu,setMenu]=useState('');
  const dialog=useRef<HTMLDialogElement>(null),opener=useRef<HTMLButtonElement>(null);
  const commands=labCommands(t,fa);
  useEffect(()=>{const key=(event:KeyboardEvent)=>{if(event.isComposing || isTypingTarget(event.target) || document.querySelector('dialog[open]'))return;if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setOpen(true);}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
  useEffect(()=>{if(open)dialog.current?.showModal();},[open]);
  const close=()=>{dialog.current?.close();setOpen(false);opener.current?.focus();};
  const groups:[CommandGroup,string,typeof PzxTriangleIcon][]=[['construct',fa?'ساخت':'Construct',PzxTriangleIcon],['observe',fa?'رصد':'Observe',ObserverHorizonIcon],['experiments',fa?'آزمایش':'Experiments',AnalemmaIcon]];
  const modes: readonly [AppMode, string, ComponentType<{ size?: number; strokeWidth?: number | string; 'aria-hidden'?: boolean | 'true' | 'false' }>][] = [['explore', t('mode.explore'), Compass], ['lessons', t('mode.lessons'), BookOpen], ['olympiad', t('mode.olympiad'), OlympiadCompassIcon]];
  return <><nav className="task-menu" aria-label={fa?'کارهای آزمایشگاه':'Laboratory tasks'}>
    {groups.map(([group,label,Icon])=><Menu.Root key={group} dir={fa?'rtl':'ltr'} open={menu===group} onOpenChange={value=>setMenu(value?group:'')}><Menu.Trigger className="button button--small" aria-label={label} title={label}><Icon size={15} strokeWidth={1.5} aria-hidden="true" /><span className="btn-label">{label}</span></Menu.Trigger><Menu.Portal><Menu.Content data-sal-overlay="menu" className="task-menu__popup" sideOffset={6} collisionPadding={8} aria-label={label}>
      {commands.filter(c=>c.group===group).map(c=><Menu.Item className="task-menu__item" key={c.id} disabled={!c.enabled} onSelect={()=>{setMenu('');c.run();}}>{c.label}</Menu.Item>)}
    </Menu.Content></Menu.Portal></Menu.Root>)}
    <button type="button" ref={opener} className="button button--small" data-testid="command-open" aria-label={fa?'جست‌وجوی فرمان':'Commands'} title={fa?'جست‌وجوی فرمان (Ctrl+K)':'Commands (Ctrl+K)'} onClick={()=>setOpen(true)}><Search size={15} strokeWidth={1.5} aria-hidden="true" /><span className="btn-label">{fa?'جست‌وجوی فرمان':'Commands'} <kbd>Ctrl K</kbd></span></button>
    <div className="segmented mode-switcher" role="group" aria-label={t('mode.label')}>
      {modes.map(([mode, label, Icon]) => (
        <button key={mode} type="button" className="button button--small" aria-pressed={appMode === mode} aria-label={label} title={label} data-testid={`mode-${mode}`} onClick={() => setAppMode(mode)}>
          <Icon size={14} strokeWidth={1.5} aria-hidden="true" /><span className="btn-label">{label}</span>
        </button>
      ))}
    </div>
  </nav>
  {open&&createPortal(<dialog ref={dialog} className="command-dialog" data-sal-overlay="commands" aria-label={fa?'جست‌وجوی فرمان':'Command search'} onCancel={e=>{e.preventDefault();close();}}>
    <div className="scene-export__head"><strong>{fa?'فرمان‌ها و راهنما':'Commands & help'}</strong><button type="button" className="button" onClick={close}><X size={16} aria-hidden="true" />{fa?'بستن':'Close'}</button></div>
    <p className="note">{fa?'جست‌وجو با نام ابزار، نما یا کار؛ ↑ و ↓ برای انتخاب، Enter اجرا، Escape بستن. میان‌بر هنگام تایپ فعال نمی‌شود.':'Search tools, views or actions. ↑/↓ select, Enter runs, Escape closes. Shortcut stays inactive while typing.'}</p>
    <Command filter={(value,search,keywords)=>normalizeCommandSearch([value,...keywords??[]].join(' ')).includes(normalizeCommandSearch(search))?1:0}>
      <Command.Input autoFocus placeholder={fa?'مثلاً: ماهواره، سایه، تم، ذخیره…':'Try satellite, shadow, theme, save…'} aria-label={fa?'جست‌وجو':'Search'} />
      <Command.List><Command.Empty>{fa?'فرمانی پیدا نشد. واژهٔ دیگری بنویسید.':'No command found. Try another word.'}</Command.Empty>{commands.map(c=><Command.Item key={c.id} value={c.id+' '+c.label} keywords={[c.keywords]} disabled={!c.enabled} onSelect={()=>{close();requestAnimationFrame(c.run);}}>{c.label}{!c.enabled&&<small>{fa?' — در این وضعیت در دسترس نیست':' — unavailable in this context'}</small>}</Command.Item>)}</Command.List>
    </Command>
  </dialog>,document.body)}</>;
}

export function AppearanceSwitch() {
  const mode=useLabStore(s=>s.appTheme);
  const sphereStyle=useLabStore(s=>s.sphereStyle);
  const uiVerbosity=useLabStore(s=>s.uiVerbosity);
  const reduceMotion=useLabStore(s=>s.reduceMotion);
  const {language}=useI18n(),fa=language==='fa';
  const Icon=mode==='light'?Sun:mode==='red'?Eye:Moon;
  const styles: readonly [SphereVisualStyle, string, string][] = [
    ['monochrome', 'Monochrome', 'تک‌رنگ'],
    ['classic', 'Classic', 'کلاسیک'],
    ['wireframe', 'Wireframe', 'خطوط خالص'],
  ];
  return <div className="appearance-switch">
    <div className="appearance-switch__select"><Icon size={16} strokeWidth={1.5} aria-hidden="true"/><SelectField testId="quick-theme" value={mode} ariaLabel={fa?'تم برنامه':'App theme'} options={[{value:'light',label:fa?'روشن':'Light'},{value:'dark',label:fa?'تاریک':'Dark'},{value:'red',label:fa?'قرمز رصد':'Observing red'}]} onChange={val=>useLabStore.getState().setAppTheme(val as typeof mode)} /></div>
    {mode==='red'&&<button type="button" className="button button--small" data-testid="exit-red" onClick={()=>useLabStore.getState().setAppTheme('dark')}>{fa?'خروج از قرمز':'Exit red'}</button>}
    <div className="segmented sphere-style-switch" role="group" aria-label={fa?'سبک کره':'Sphere style'} data-testid="sphere-style">
      {styles.map(([value, enLabel, faLabel]) => (
        <button key={value} type="button" className="button button--small" aria-pressed={sphereStyle === value} data-testid={`sphere-style-${value}`} title={fa ? faLabel : enLabel} onClick={() => useLabStore.getState().setSphereStyle(value)}>
          {fa ? faLabel : enLabel}
        </button>
      ))}
    </div>
    <button
      type="button"
      className="button button--small"
      aria-pressed={uiVerbosity === 'minimal'}
      data-testid="header-toggle-minimal-mode"
      title={fa ? 'حالت مینیمال' : 'Toggle Minimal Mode'}
      aria-label={fa ? 'حالت مینیمال' : 'Toggle Minimal Mode'}
      onClick={() => useLabStore.getState().toggleMinimalMode()}
    >
      <SlidersHorizontal size={14} strokeWidth={1.5} aria-hidden="true" />
      <span className="btn-label">{fa ? 'مینیمال' : 'Minimal'}</span>
    </button>
    <button
      type="button"
      className="button button--small button--reduce-motion"
      aria-pressed={reduceMotion}
      data-testid="toggle-reduce-motion"
      title={fa ? 'کاهش انیمیشن' : 'Reduce motion'}
      aria-label={fa ? 'کاهش انیمیشن' : 'Reduce motion'}
      onClick={() => useLabStore.getState().toggleReduceMotion()}
    >
      <Sparkles size={13} strokeWidth={1.5} aria-hidden="true" />
      <span className="btn-label">{fa ? 'کاهش انیمیشن' : 'Reduce motion'}</span>
    </button>
  </div>;
}
