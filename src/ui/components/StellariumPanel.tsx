import { useEffect, useRef, useState } from 'react';
import { stellariumMslHeight, type StellariumResult, type StellariumSnapshot } from '../../shared/stellarium';
import { useObserverStore } from '../../state/observerStore';
import { useSkyViewStore } from '../../state/skyViewStore';
import { getBridge } from '../bridge';
import { useI18n } from '../i18n/useI18n';
import { SegmentedControl } from './SegmentedControl';

export function StellariumPanel() {
  const { language } = useI18n();
  const text = (en: string, fa: string) => language === 'fa' ? fa : en;
  const [host, setHost] = useState<'127.0.0.1' | '::1'>('127.0.0.1');
  const [port, setPort] = useState('8090');
  const [attemptedEndpoint, setAttemptedEndpoint] = useState('127.0.0.1:8090');
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [follow, setFollow] = useState(false);
  const [sendTime, setSendTime] = useState(true);
  const [sendLocation, setSendLocation] = useState(true);
  const [direction, setDirection] = useState<'none' | 'pointing' | 'Sun' | 'Moon'>('none');
  const [sendFov, setSendFov] = useState(false);
  const [result, setResult] = useState<StellariumResult>({ status: 'disconnected' });
  const generation = useRef(0);
  const connectionGeneration = useRef(0);
  const bridge = getBridge();
  const hasSelection = sendTime || sendLocation || direction !== 'none' || sendFov;
  const portValid = /^\d+$/.test(port) && Number(port) >= 1 && Number(port) <= 65535;

  const snapshot = (): StellariumSnapshot => {
    const observer = useObserverStore.getState(), sky = useSkyViewStore.getState();
    const l = observer.location;
    return {
      ...(sendTime ? { utcMs: observer.utcMs } : {}),
      ...(sendLocation ? { location: { latitudeDeg: l.latitudeDeg, longitudeDeg: l.longitudeDeg,
        altitudeMslM: stellariumMslHeight(l) } } : {}),
      ...(direction === 'pointing' ? { pointing: sky.pointing } : direction !== 'none' ? { target: direction } : {}),
      ...(sendFov ? { fovDeg: sky.fovDeg } : {}),
    };
  };
  const send = async () => {
    if (!bridge || !connected) return;
    const id = ++generation.current;
    const reply = await bridge.stellarium({ action: 'sync', snapshot: snapshot() }).catch(() => ({ status: 'error', code: 'unavailable', applied: [] } as const));
    if (id !== generation.current) return;
    setResult(reply);
    if (reply.status === 'error' && reply.code !== 'canceled') {
      setFollow(false); setConnected(false); void bridge.stellarium({ action: 'disconnect' });
    }
  };

  useEffect(() => {
    if (!follow || !connected || !bridge || !hasSelection) return;
    const requestGeneration = generation;
    let trailing: ReturnType<typeof setTimeout> | undefined;
    let maximum: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      clearTimeout(trailing); clearTimeout(maximum); trailing = undefined; maximum = undefined;
      void send();
    };
    const changed = () => {
      generation.current++;
      // The next coalesced sync aborts the older batch in main. Per-frame cancellation would
      // starve continuous playback when Stellarium answers only on its slower render ticks.
      clearTimeout(trailing); trailing = setTimeout(flush, 200);
      maximum ??= setTimeout(flush, 500);
    };
    // Follow starts only after a deliberate checkbox action. No state is ever read back into the Lab.
    changed();
    const offObserver = useObserverStore.subscribe((next, prev) => {
      if ((sendTime && next.utcMs !== prev.utcMs) || (sendLocation && next.location !== prev.location)) changed();
    });
    const offView = useSkyViewStore.subscribe((next, prev) => {
      if ((direction === 'pointing' && next.pointing !== prev.pointing) || (sendFov && next.fovDeg !== prev.fovDeg)) changed();
    });
    return () => {
      offObserver(); offView(); clearTimeout(trailing); clearTimeout(maximum); requestGeneration.current++;
      void bridge.stellarium({ action: 'cancel' });
    };
    // send captures exactly these session selections; stores are read at flush time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow, connected, bridge, sendTime, sendLocation, direction, sendFov, hasSelection]);
  useEffect(() => {
    const requestGeneration = generation;
    const connectionRequestGeneration = connectionGeneration;
    return () => { requestGeneration.current++; connectionRequestGeneration.current++; void getBridge()?.stellarium({ action: 'disconnect' }); };
  }, []);

  const connection = async (action: 'connect' | 'test' | 'disconnect') => {
    const id = ++connectionGeneration.current;
    generation.current++;
    setFollow(false); setConnected(false);
    if (!bridge) return;
    setBusy(true);
    if (action !== 'disconnect') setAttemptedEndpoint(`${host === '::1' ? '[::1]' : host}:${port}`);
    const reply = await bridge.stellarium(action === 'disconnect' ? { action } : { action, settings: { host, port: Number(port), password, applicationVersion: '23.4' } })
      .catch(() => ({ status: 'error', code: 'unavailable', applied: [] } as const));
    setPassword('');
    if (id !== connectionGeneration.current) return;
    setBusy(false); setResult(reply); setConnected(reply.status === 'connected');
  };
  const errorText: Record<string, string> = {
    invalid: text('Invalid settings, empty selection or date outside 1900–2100.', 'تنظیمات نامعتبر، انتخاب خالی یا زمان خارج از ۱۹۰۰–۲۱۰۰.'),
    unavailable: text(`Cannot reach Stellarium at ${attemptedEndpoint}. Open Stellarium, start its Remote Control server and check the port.`, `اتصال به Stellarium در ${attemptedEndpoint} برقرار نشد. Stellarium و سرور Remote Control را اجرا و درگاه را بررسی کنید.`),
    timeout: text('Stellarium did not complete the request in time. Check its Remote Control server, then reconnect.', 'مهلت پاسخ Stellarium تمام شد. سرور Remote Control را بررسی و دوباره متصل شوید.'),
    unauthorized: text('Password rejected. Enter the Remote Control password again, then connect.', 'رمز پذیرفته نشد. رمز Remote Control را دوباره وارد کنید و متصل شوید.'),
    'version-mismatch': text('Requires Stellarium 23.4 with RemoteControl 23.4.0 and an Earth observer. Check Help → About, the plugin and the observing planet.', 'Stellarium 23.4 با RemoteControl 23.4.0 و ناظر روی زمین لازم است. نسخه در Help → About، افزونه و سیارهٔ ناظر را بررسی کنید.'),
    protocol: text('Unexpected response; no success assumed.', 'پاسخ نامعتبر؛ موفقیت تأیید نشد.'),
    canceled: text('Superseded or canceled.', 'ارسال لغو یا با درخواست جدید جایگزین شد.'),
    disconnected: text('Connect first.', 'ابتدا متصل شوید.'),
  };
  const resultText = result.status === 'error' ? errorText[result.code] : result.status === 'connected' || result.status === 'tested'
    ? `${text(result.status === 'connected' ? 'Connected' : 'Test passed (not connected)', result.status === 'connected' ? 'متصل' : 'آزمون موفق (اتصال فعال نیست)')} — RemoteControl ${result.pluginVersion}`
    : result.status === 'sent' ? text(`Acknowledged: ${result.applied.join(', ')}`, `تأیید دریافت: ${result.applied.join('، ')}`)
    : text('Disconnected', 'قطع اتصال');
  return <details className="stellarium-panel" data-testid="stellarium-panel">
    <summary className="stellarium-panel__summary">
      <span>{text('Stellarium', 'استلاریوم')}</span>
      <span className="learning-badge stellarium-demo-badge" data-testid="stellarium-demo-badge">
        {text('Demo · Under Development', 'آزمایشی · در حال توسعه')}
      </span>
    </summary>
    <p>{text('Lab → Stellarium only. Connect/Test do not send scientific state.', 'فقط از آزمایشگاه به Stellarium. اتصال و آزمون، دادهٔ علمی ارسال نمی‌کنند.')}</p>
    <details><summary>{text('Setup and supported transfer','راه‌اندازی و داده‌های قابل ارسال')}</summary>
      <ol className="workflow-steps"><li>{text('In Stellarium 23.4: F2 → Plugins → Remote Control → Load at startup. Restart Stellarium, then Configure and enable its server.', 'در Stellarium 23.4: کلید F2 ← Plugins ← Remote Control ← Load at startup. Stellarium را بازراه‌اندازی کنید، سپس Configure و سرور را فعال کنید.')}</li><li>{text('Match its port and password below, confirm the version and Connect. Select data and press Send; inspect the separate Stellarium sky window.', 'درگاه و رمز آن را اینجا وارد کنید، نسخه را تأیید و متصل شوید. داده‌ها را انتخاب و ارسال کنید؛ نتیجه در پنجرهٔ آسمان Stellarium است.')}</li></ol>
      <p>{text('HTTP RemoteControl API on loopback (default http://127.0.0.1:8090). JSON status replies and form-encoded commands; no export file and no import into this Lab. .sal.json, CSV, triangles, orbital elements and satellite definitions cannot be sent with this link.', 'API افزونهٔ RemoteControl از طریق HTTP محلی (پیش‌فرض http://127.0.0.1:8090). پاسخ وضعیت JSON و فرمان‌ها فرم‌کدگذاری‌شده‌اند؛ فایل خروجی یا ورود اطلاعات به آزمایشگاه وجود ندارد. فایل .sal.json، CSV، مثلث‌ها، عناصر مداری و تعریف ماهواره با این اتصال منتقل نمی‌شوند.')}</p>
    </details>
    <p>{text('Open Stellarium separately and start its Remote Control server. After Send, view the sky in the Stellarium window; this panel shows request acknowledgements, not a live preview or readback.', 'Stellarium را جداگانه باز کنید و سرور Remote Control را اجرا کنید. پس از ارسال، آسمان را در پنجرهٔ Stellarium ببینید؛ این پنل تأیید درخواست‌ها را نشان می‌دهد، نه پیش‌نمایش یا بازخوانی زندهٔ نتیجه.')}</p>
    {!bridge && <p>{text('Available in the desktop app. The Lab works independently.', 'در برنامهٔ دسکتاپ در دسترس است. آزمایشگاه مستقل کار می‌کند.')}</p>}
    <div className="field-inline"><span>{text('Loopback', 'نشانی محلی')}</span> <SegmentedControl dir="ltr" value={host} disabled={connected || busy} ariaLabel="Stellarium loopback" options={[{ value: '127.0.0.1', label: '127.0.0.1' }, { value: '::1', label: '::1' }]} onChange={val => setHost(val as typeof host)} /></div>
    <label>{text('Port', 'درگاه')} <input aria-label="Stellarium port" aria-invalid={!portValid} type="number" min="1" max="65535" value={port} disabled={connected || busy} onChange={e => setPort(e.target.value)} /></label>
    {!portValid && <p role="alert">{text('Enter a whole port number from 1 to 65535.', 'شمارهٔ درگاه باید عدد صحیح بین ۱ و ۶۵۵۳۵ باشد.')}</p>}
    <label>{text('Password (session only)', 'رمز (فقط این نشست)')} <input aria-label="Stellarium password" type="password" autoComplete="off" value={password} disabled={connected || busy} onChange={e => setPassword(e.target.value)} /></label>
    <p>{text('The password field clears after Test or Connect. After a successful Test, enter it again before Connect.', 'فیلد رمز پس از آزمون یا اتصال پاک می‌شود. پس از آزمون موفق، برای اتصال رمز را دوباره وارد کنید.')}</p>
    <label><input type="checkbox" checked={confirmed} disabled={connected || busy} onChange={e => setConfirmed(e.target.checked)} />{text('I checked Help → About: Stellarium 23.4. Other versions are unverified.', 'در Help → About نسخهٔ 23.4 را بررسی کردم. نسخه‌های دیگر آزموده نشده‌اند.')}</label>
    <div className="stellarium-actions">
      <button disabled={!bridge || !confirmed || !portValid || connected || busy} onClick={() => void connection('connect')}>{text('Connect', 'اتصال')}</button>
      <button disabled={!bridge || !confirmed || !portValid || busy || connected} onClick={() => void connection('test')}>{text('Test connection', 'آزمون اتصال')}</button>
      <button disabled={!bridge} onClick={() => void connection('disconnect')}>{text('Disconnect', 'قطع اتصال')}</button>
    </div>
    <p role="status" data-testid="stellarium-status">{busy ? text('Checking…', 'در حال بررسی…') : resultText}</p>
    {result.status === 'error' && result.applied.length > 0 && <p>{text(`Already applied: ${result.applied.join(', ')}. The API is not atomic; these cannot be rolled back.`, `قبلاً اعمال شد: ${result.applied.join('، ')}. API اتمی نیست؛ بازگردانی انجام نمی‌شود.`)}</p>}
    <label><input type="checkbox" checked={sendTime} onChange={e => setSendTime(e.target.checked)} />{text('UTC time (pauses Stellarium)', 'زمان UTC (توقف زمان Stellarium)')}</label>
    <label><input type="checkbox" checked={sendLocation} onChange={e => setSendLocation(e.target.checked)} />{text('Earth observer (rounded MSL metres)', 'ناظر زمینی (ارتفاع MSL با گردکردن به متر)')}</label>
    <div className="field-inline"><span>{text('Pointing / selection', 'جهت / انتخاب')}</span> <SegmentedControl value={direction} ariaLabel="Stellarium direction" options={[{ value: 'none', label: text('Off', 'خاموش') }, { value: 'pointing', label: text('Az/Alt', 'سمت/ارتفاع') }, { value: 'Sun', label: 'Sun' }, { value: 'Moon', label: 'Moon' }]} onChange={val => setDirection(val as typeof direction)} /></div>
    <p>{text('Geometric Az/Alt and FOV come from the Observer view controls. Rotating the external celestial sphere or selecting a construction point does not set this pointing. Sun/Moon selects Stellarium’s own object.', 'سمت/ارتفاع هندسی و FOV از کنترل‌های «نمای ناظر» می‌آیند. چرخاندن کرهٔ آسمانی یا انتخاب نقطهٔ یک سازه این جهت را تعیین نمی‌کند. Sun/Moon جرم محاسبه‌شدهٔ خود Stellarium را انتخاب می‌کند.')}</p>
    <label><input type="checkbox" checked={sendFov} onChange={e => setSendFov(e.target.checked)} />{text('Send Lab FOV number as Stellarium aperture', 'ارسال عدد FOV آزمایشگاه به‌عنوان گشودگی Stellarium')}</label>
    <p>{text('FOV is a scalar in degrees, not the same rectangular frustum: projection, aspect, roll, refraction and ephemeris corrections may differ. Ellipsoid height is converted with the supplied geoid N; N=0 may be approximate. Timezone, constructions, cone and projects are not sent.', 'FOV عددی بر حسب درجه است؛ محدودهٔ مستطیلی یکسان نیست. projection، نسبت تصویر، چرخش، شکست جو و اصلاحات نجومی می‌توانند فرق داشته باشند. ارتفاع بیضوی با N واردشده تبدیل می‌شود؛ N=0 ممکن است تقریبی باشد. منطقهٔ زمانی، سازه‌ها، مخروط و پروژه ارسال نمی‌شوند.')}</p>
    {!hasSelection && <p role="status">{text('Select at least one item to send.', 'دست‌کم یک مورد برای ارسال انتخاب کنید.')}</p>}
    <button disabled={!connected || busy || follow || !hasSelection} onClick={() => void send()}>{text('Send selected state now', 'ارسال وضعیت انتخاب‌شده')}</button>
    <label><input type="checkbox" disabled={!connected || !hasSelection} checked={follow} onChange={e => setFollow(e.target.checked)} />{text('Follow selected Lab changes (overwrites companion state)', 'دنبال‌کردن تغییرهای انتخاب‌شده (جایگزینی وضعیت همراه)')}</label>
    <p>{text('Stellarium 23.4 listens on all interfaces. Use an existing inbound firewall block; do not expose its plugin to the network. No password or settings are saved in projects.', 'سرور Stellarium 23.4 روی همهٔ رابط‌ها گوش می‌دهد؛ دسترسی ورودی شبکه را با فایروال بسته نگه دارید. رمز و تنظیمات اتصال در پروژه ذخیره نمی‌شوند.')}</p>
  </details>;
}
