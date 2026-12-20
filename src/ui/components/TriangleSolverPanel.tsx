import { useState } from 'react';
import { parseUserNumber } from '../../core/coordinates/eqjInput';
import { solveSphericalTriangle, TRIANGLE_KEYS, type TriangleGivens, type TriangleQuantity, type TriangleSolveResult } from '../../core/geometry/triangleSolver';
import { normalizeKnownNonZero } from '../../core/geometry/vector';
import { useConstructionStore } from '../../state/constructionStore';
import { useLabStore } from '../../state/labStore';
import { formatCoordinate } from '../format';
import { useI18n } from '../i18n/useI18n';
import { InfoPopover } from './InfoPopover';
import { SegmentedControl } from './SegmentedControl';

const empty = (): Record<TriangleQuantity, string> => ({a:'',b:'',c:'',A:'',B:'',C:''});
export function TriangleSolverPanel() {
  const { language } = useI18n();
  const text = (en:string,fa:string) => language === 'fa' ? fa : en;
  const precision = useLabStore(s=>s.coordinatePrecision);
  const [fields,setFields] = useState(empty), [result,setResult] = useState<TriangleSolveResult | null>(null);
  const [selected,setSelected] = useState(0), [drawn,setDrawn] = useState(false);
  const solution = result?.solutions[selected];
  const messages = {
    invalid:text('Use finite angles strictly between 0° and 180°. Leave unknown fields blank.', 'مقادیر باید عدد و بین صفر و ۱۸۰ درجه باشند. مجهول‌ها را خالی بگذارید.'),
    underdetermined:text('These values do not determine a shape. Supply at least three independent quantities; right-angle triples can leave infinitely many shapes.', 'این داده‌ها شکل را تعیین نمی‌کنند. دست‌کم سه کمیت مستقل لازم است؛ بعضی ترکیب‌های زاویهٔ قائمه بی‌نهایت جواب دارند.'),
    impossible:text('No convex minor-arc triangle satisfies all supplied values. Check opposite pairs and redundant measurements.', 'هیچ مثلث محدب با کمان‌های کوتاه همهٔ مقادیر را برآورده نمی‌کند. جفت‌های مقابل و داده‌های اضافی را بررسی کنید.'),
    singular:text('Impossible, degenerate or too close to a singular triangle for a stable solution. Check the side inequalities and angles; no triangle was added.', 'مثلث ناممکن، تباهیده یا بیش از حد نزدیک به حالت تکین است. نامساوی اضلاع و زاویه‌ها را بررسی کنید؛ چیزی اضافه نشد.'),
  };
  const solve = () => {
    const given: TriangleGivens = {};
    for (const key of TRIANGLE_KEYS) if (fields[key].trim()) {
      const parsed = parseUserNumber(fields[key]); given[key] = parsed === null ? NaN : parsed*Math.PI/180;
    }
    setResult(solveSphericalTriangle(given)); setSelected(0); setDrawn(false);
  };
  return <details className="triangle-solver" data-testid="triangle-solver">
    <summary className="section-head-inline"><span>{text('Solve a spherical triangle', 'حل مثلث کروی')}</span><InfoPopover label={text('Triangle solver help', 'راهنمای حل مثلث کروی')} text={text('Enter any 3 known sides or angles (0°–180°) and leave unknowns blank. Sides are great-circle arcs, and AAA uniquely determines size on a sphere.', 'سه ضلع یا زاویهٔ معلوم را به درجه وارد کنید و مجهول‌ها را خالی بگذارید. اضلاع کمان دایرهٔ عظیمه‌اند و در هندسهٔ کروی سه زاویه (AAA) اندازه را مشخص می‌کنند.')} /></summary>
    <p className="note">{text('1. Enter known values in degrees; leave unknowns blank. a=BC, b=CA, c=AB; A, B, C are opposite interior angles. Sides are angular great-circle arcs, not metres.', '۱. داده‌های معلوم را به درجه وارد کنید؛ مجهول‌ها خالی بمانند. a=BC، b=CA، c=AB و A، B، C زاویه‌های داخلی مقابل آن‌ها هستند. اضلاع کمان زاویه‌ای دایرهٔ عظیمه‌اند، نه متر.')}</p>
    <form onSubmit={e=>{e.preventDefault();solve();}}>
      {(['sides','angles'] as const).map((group,index)=><fieldset key={group}><legend>{index===0 ? text('Sides · minor arcs (°)','اضلاع · کمان کوتاه (°)') : text('Opposite interior angles (°)','زاویه‌های داخلی مقابل (°)')}</legend>
        {TRIANGLE_KEYS.slice(index*3,index*3+3).map(key=><label className="field-inline" key={key}><bdi>{key} (°)</bdi><input data-testid={`triangle-${key}`} className="num" inputMode="decimal" value={fields[key]} placeholder={text('Unknown','مجهول')} aria-invalid={!!fields[key].trim() && (parseUserNumber(fields[key])===null || Number(parseUserNumber(fields[key]))<=0 || Number(parseUserNumber(fields[key]))>=180)} onChange={e=>{setFields({...fields,[key]:e.target.value});setResult(null);setDrawn(false);}} /></label>)}
      </fieldset>)}
      <div className="numeric__actions"><button type="submit" className="button" data-testid="triangle-solve">{text('2. Solve','۲. حل')}</button><button type="button" className="button" onClick={()=>{setFields(empty());setResult(null);setDrawn(false);}}>{text('Clear inputs','پاک‌کردن ورودی‌ها')}</button><button type="button" className="button" data-testid="triangle-example" onClick={()=>{setFields({...empty(),a:'90',b:'90',c:'90'});setResult(null);setDrawn(false);}}>{text('Octant example','نمونهٔ یک‌هشتم کره')}</button></div>
    </form>
    {result && result.status!=='solved' && <p role="alert" className="tool-message tool-message--error">{messages[result.status]}</p>}
    {result?.status==='solved' && <div data-testid="triangle-solutions">
      <p role="status">{result.solutions.length>1 ? text('Two valid shapes. Compare and choose before drawing.', 'دو شکل معتبر وجود دارد. پیش از رسم مقایسه و انتخاب کنید.') : text('One shape determined (up to rotation and reflection).','یک شکل تعیین شد (تا دوران و بازتاب).')}</p>
      <div className="field-inline"><span>{text('Solution','جواب')}</span><SegmentedControl testId="triangle-solution" value={String(selected)} ariaLabel={text('Solution','جواب')} options={result.solutions.map((_,i)=>({value:String(i),label:String(i+1)}))} onChange={val=>{setSelected(Number(val));setDrawn(false);}} /></div>
      {solution && <><dl className="readout">{TRIANGLE_KEYS.map((key,i)=><div key={key}><dt><bdi>{key}</bdi></dt><dd className="num">{formatCoordinate([...solution.sides,...solution.angles][i]!*180/Math.PI,precision,6)}°</dd></div>)}<div><dt>{text('Spherical excess / unit-sphere area','اضافهٔ کروی / مساحت کرهٔ واحد')}</dt><dd className="num">{formatCoordinate(solution.solidAngle,precision,6)} sr</dd></div></dl>
        <button type="button" className="button" data-testid="triangle-draw" disabled={drawn} onClick={()=>{
          if (!useConstructionStore.getState().addSolvedTriangle(solution.vertices)) return;
          const lab=useLabStore.getState(); lab.setStageView('sphere');
          const center=normalizeKnownNonZero([0,1,2].map(i=>solution.vertices.reduce((sum,v)=>sum+v[i]!,0)) as [number,number,number]);
          lab.issueViewCommand('lookAt',center); setDrawn(true);
        }}>{drawn ? text('Added · inspect or Undo','اضافه شد · بررسی یا واگرد') : text('3. Add selected triangle','۳. افزودن مثلث انتخاب‌شده')}</button></>}
    </div>}
    <p className="note">{text('Drawing adds three fixed EQJ points and one triangle as a single Undo step. Existing objects stay. Canonical orientation is arbitrary; size is angular. Solve again to add another copy.', 'رسم، سه نقطهٔ ثابت EQJ و یک مثلث را با یک گام واگرد اضافه می‌کند. اشیای قبلی حفظ می‌شوند. جهت اولیه قراردادی و اندازه زاویه‌ای است. برای کپی دیگر دوباره حل کنید.')}</p>
    <details><summary>{text('Relationships and conventions','روابط و قراردادها')}</summary><p className="note">{text('Convex minor-arc triangles only: 0<a,b,c,A,B,C<180°. a+b>c (cyclic), a+b+c<360°. Additional supplied values must agree; no least-squares fit.', 'فقط مثلث محدب با کمان کوتاه: همهٔ کمیت‌ها بین صفر و ۱۸۰ درجه؛ مجموع دو ضلع بزرگ‌تر از سومی و محیط کمتر از ۳۶۰ درجه. داده‌های اضافی باید سازگار باشند؛ برازش انجام نمی‌شود.')}</p><p className="formula">cos a = cos b cos c + sin b sin c cos A</p><p className="formula">sin A / sin a = sin B / sin b = sin C / sin c</p><p className="formula">E = A + B + C − π; area = R² E</p><p className="note">{text('Angles in the excess formula are radians. SSA/AAS may have two solutions; AAA determines size on a sphere. Display rounding does not change solved values.', 'زاویه‌های رابطهٔ اضافه به رادیان هستند. SSA/AAS ممکن است دو جواب داشته باشند؛ AAA روی کره اندازه را تعیین می‌کند. گردکردن نمایش مقادیر حل‌شده را عوض نمی‌کند.')}</p></details>
  </details>;
}
