import { useState, type InputHTMLAttributes } from 'react';
import { parseUserNumber } from '../../core/coordinates/eqjInput';
import { useI18n } from '../i18n/useI18n';

type Props=Omit<InputHTMLAttributes<HTMLInputElement>,'value'|'onChange'|'onBlur'|'type'> & {value:number;commit(value:number):boolean;};
/** Draft text survives incomplete/invalid edits. Enter/blur commit; Escape restores the committed value. */
export function NumberField({value,commit,...props}:Props) {
  const [draftState,setDraftState]=useState<{value:number;text:string|null;invalid:boolean}>({value,text:null,invalid:false});
  const synced=draftState.value===value?draftState:{value,text:null,invalid:false};
  const draft=synced.text??String(value);
  const invalid=synced.invalid;
  const {language}=useI18n();
  const apply=()=>{const next=parseUserNumber(draft);const bad=next===null || !Number.isFinite(next) || !commit(next);setDraftState({value,text:bad?draft:null,invalid:bad});};
  const step=(direction:number)=>{const next=(parseUserNumber(draft)??value)+direction*(Number(props.step)||1);if(Number.isFinite(next)&&commit(next))setDraftState({value:next,text:null,invalid:false});else setDraftState({value,text:draft,invalid:true});};
  return <span className="number-field"><span className="number-field__control"><input {...props} type="text" role="spinbutton" aria-valuenow={value} className={`num ${props.className??''}`} dir="ltr" inputMode="decimal" value={draft} aria-invalid={invalid} onChange={e=>setDraftState({value,text:e.target.value,invalid:false})} onBlur={apply} onKeyDown={e=>{
    if(e.nativeEvent.isComposing)return;
    if(e.key==='Enter'){e.preventDefault();apply();}
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();step(e.key==='ArrowUp'?1:-1);}
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setDraftState({value,text:null,invalid:false});}
  }}/><button type="button" className="number-step" aria-label={language==='fa'?'افزایش':'Increase'} onClick={()=>step(1)}>+</button><button type="button" className="number-step" aria-label={language==='fa'?'کاهش':'Decrease'} onClick={()=>step(-1)}>−</button></span>{invalid&&<small role="alert">{language==='fa'?'عدد معتبر در محدودهٔ مشخص وارد کنید؛ مقدار قبلی حفظ شده است.':'Enter a valid number within the stated range; the previous value is retained.'}</small>}</span>;
}
