import { useRef } from 'react';
import { useLabStore } from '../../state/labStore';
import { useI18n } from '../i18n/useI18n';

/** Resize the existing grid without unmounting forms or scientific canvases. */
export function PanelResize({panel}:{panel:'tools'|'inspector'}) {
  const {language}=useI18n(), width=useLabStore(s=>s.panelWidths[panel]);
  const start=useRef<{x:number;width:number}|null>(null);
  const sign=(language==='fa'?-1:1)*(panel==='tools'?1:-1);
  const min=panel==='tools'?210:250, max=panel==='tools'?420:460;
  return <div role="separator" tabIndex={0} aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={Math.round(width)} aria-label={language==='fa'?'تغییر عرض پنل':'Resize panel'} className={`panel-resize panel-resize--${panel}`} data-testid={`resize-${panel}`}
    onPointerDown={e=>{if(e.button!==0)return;start.current={x:e.clientX,width};e.currentTarget.setPointerCapture(e.pointerId);}}
    onPointerMove={e=>{if(start.current)useLabStore.getState().setPanelWidth(panel,start.current.width+(e.clientX-start.current.x)*sign);}}
    onPointerUp={()=>{start.current=null;}} onPointerCancel={()=>{start.current=null;}}
    onDoubleClick={()=>useLabStore.getState().setPanelWidth(panel,panel==='tools'?236:312)}
    onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();useLabStore.getState().setPanelWidth(panel,width+(e.key==='ArrowRight'?16:-16)*sign);}else if(e.key==='Home'||e.key==='End'){e.preventDefault();useLabStore.getState().setPanelWidth(panel,e.key==='Home'?min:max);}}}
  />;
}
