import { useLabStore, type StageView } from '../state/labStore';
import { useConstructionStore } from '../state/constructionStore';
import { performResetAll } from '../state/resetAll';
import { TOOL_IDS, canUndo, canRedo } from '../core/construction';
import { TOOL_LABELS } from './components/ToolsPanel';
import type { MessageKey } from './i18n/messages';
import { getBridge } from './bridge';
export type CommandGroup = 'construct' | 'observe' | 'experiments' | 'workspace' | 'project';
export interface LabCommand { id:string; group:CommandGroup; label:string; keywords:string; run():void; enabled:boolean }
/** Search only: never applied to user object names, project files or scientific input. */
export function normalizeCommandSearch(value:string):string { return value.toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\s\u200c\u200d]+/g,' ').trim(); }
export function labCommands(t:(key:MessageKey)=>string,fa:boolean):LabCommand[] {
  const lab=useLabStore.getState(), construction=useConstructionStore.getState();
  const text=(en:string,faText:string)=>fa?faText:en;
  const commands:LabCommand[]=[];
  const add=(id:string,group:CommandGroup,label:string,keywords:string,run:()=>void,enabled=true)=>commands.push({id,group,label,keywords,run,enabled});
  const reveal=()=>{useLabStore.setState({workspaceLayout:'standard',panels:{...useLabStore.getState().panels,tools:true}});};
  for(const tool of TOOL_IDS) add('tool-'+tool,'construct',t(TOOL_LABELS[tool]),`geometry ساخت رسم ${tool}`,()=>{reveal();useLabStore.getState().setStageView('sphere');construction.setTool(tool);});
  add('solve','construct',text('Solve spherical triangle','حل مثلث کروی'),'solver اضلاع زوایا',()=>{reveal(); requestAnimationFrame(()=>{const el=document.querySelector<HTMLDetailsElement>('.triangle-solver');if(el){el.open=true;el.scrollIntoView({block:'nearest'});el.querySelector<HTMLInputElement>('input')?.focus();}});});
  add('undo','construct',text('Undo','واگرد'),'ctrl z undo',()=>construction.undo(),canUndo(construction.history));
  add('redo','construct',text('Redo','ازنو'),'ctrl y redo',()=>construction.redo(),canRedo(construction.history));
  const views:[StageView,string,string,CommandGroup][]=[['sphere','Celestial sphere','کرهٔ سماوی','observe'],['map','Earth / observer location','زمین / مکان ناظر','observe'],['observer','Observer sky / FOV','آسمان ناظر / میدان دید','observe'],['gnomon','Gnomon / shadow','شاخص و سایه','experiments'],['satellites','Satellites','ماهواره‌ها','experiments'],['experiments','Experiments / events','آزمایش‌ها / رویدادها','experiments']];
  for(const [view,en,persian,group] of views) add('view-'+view,group,text(en,persian),`${en} ${persian}`,()=>lab.setStageView(view));
  add('view-eclipses','experiments',text('Eclipses (in Experiments)','گرفت‌ها (در آزمایش‌ها)'),'eclipse خسوف کسوف گرفت',()=>lab.openExperimentLab('eclipses'));
  add('satellites','experiments',text('Artificial satellites','ماهواره‌های مصنوعی'),'orbit مدار قمر',()=>{
    useLabStore.setState({workspaceLayout:'standard',panels:{...useLabStore.getState().panels,inspector:true}});
    requestAnimationFrame(()=>{const el=document.querySelector<HTMLDetailsElement>('.satellite-panel');if(el){el.open=true;el.scrollIntoView({block:'nearest'});el.querySelector('summary')?.focus();}});
  });
  for(const [id,en,persian] of [['workspace-open','Workspace & appearance','فضای کار و ظاهر'],['scene-export-open','Export sphere PNG','خروجی گرافیکی کره PNG'],['save-image','Save app image','ذخیرهٔ تصویر برنامه']] as const) add(id,'workspace',text(en,persian),`${en} ${persian}`,()=>document.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)?.click(),id!=='save-image'||!!getBridge());
  for(const [mode,en,persian] of [['light','Light theme','تم روشن'],['dark','Dark theme','تم تاریک'],['red','Observing red','قرمز رصد']] as const) add('theme-'+mode,'workspace',text(en,persian),`theme night ${en} ${persian}`,()=>lab.setAppTheme(mode));
  add('toggle-minimal','workspace',text('Toggle Minimal Mode','حالت مینیمال'),`minimal compact verbose ${text('Toggle Minimal Mode','حالت مینیمال')}`,()=>lab.toggleMinimalMode());
  add('verbosity-super-minimal','workspace',text('Super-Minimal Mode (Icons Only)','حالت فوق‌مینیمال (فقط آیکون)'),`super minimal icon only فوق مینیمال آیکون`,()=>lab.setUiVerbosity(lab.uiVerbosity==='super-minimal'?'guided':'super-minimal'));
  add('guides-clear-all','workspace',text('Turn All Guides Off','خاموش کردن همه خطوط'),`clear hide guides grid lines خاموش خطوط شبکه`,()=>lab.clearAllGuides());
  add('toggle-labels-only','workspace',text('Lines-Only Mode (Hide Labels)','فقط خطوط (مخفی‌سازی برچسب‌ها)'),`labels tags lines only hide برچسب خطوط`,()=>lab.toggleHideAllLabels());
  add('toggle-reduce-motion','workspace',text('Reduce motion','کاهش انیمیشن'),`reduce motion animation instant کاهش انیمیشن حرکت`,()=>lab.toggleReduceMotion());
  for(const [style,en,persian] of [['monochrome','Sphere style: Monochrome','سبک کره: تک‌رنگ'],['classic','Sphere style: Classic','سبک کره: کلاسیک'],['wireframe','Sphere style: Wireframe','سبک کره: خطوط خالص']] as const) add('sphere-style-'+style,'workspace',text(en,persian),`sphere style ${en} ${persian}`,()=>lab.setSphereStyle(style));
  add('reset-view','workspace',text('Reset camera view','بازنشانی دوربین'),'reset view',()=>lab.issueViewCommand('reset'));
  add('reset-layout','workspace',text('Reset panel layout','بازنشانی چیدمان پنل‌ها'),'layout recover',()=>lab.resetLayout());
  add('reset-all','workspace',text('Reset All','بازنشانی کامل'),'reset all clear بازنشانی کامل پاکسازی',()=>performResetAll());
  add('about-open','workspace',text('About','درباره برنامه'),'about author erfan piran درباره برنامه عرفان پیران',()=>window.dispatchEvent(new CustomEvent('sal:open-about')));
  for(const [action,en,persian] of [['new','New project','پروژهٔ جدید'],['open','Open project','بازکردن پروژه'],['save','Save project','ذخیرهٔ پروژه'],['save-as','Save project as…','ذخیره با نام…'],['export','Report + CSV + scientific PNG','گزارش و CSV و تصویر علمی'],['recovery-save','Save recovery checkpoint','ثبت بازیابی محلی'],['recovery-open','Open recovery checkpoint','بازکردن بازیابی محلی']] as const) add('project-'+action,'project',text(en,persian),`${en} ${persian}`,()=>window.dispatchEvent(new CustomEvent('sal:project-command',{detail:action})),!!getBridge());
  return commands;
}
