# راهنمای واقعی اتصال آزمایشگاه به Stellarium

این قابلیت **فرمان دادن به برنامهٔ جداگانهٔ Stellarium** است. دادهٔ انتخاب‌شده با HTTP محلی ارسال می‌شود و نتیجه را در پنجرهٔ خود Stellarium می‌بینید. سازه، مثلث، فایل پروژه یا تصویر صادر نمی‌شود. دکمهٔ «اتصال» فقط ارتباط را بررسی می‌کند؛ برای تغییر آسمان باید «ارسال وضعیت انتخاب‌شده» را بزنید.

به‌روزرسانی ۲۰۲۶-۱۰-۱۶: کنترل نمایش «پنل اطلاعات / Inspector» اکنون داخل «فضای کار / Workspace» در نوار بالاست. راهنمای راه‌اندازی در خود پنل Stellarium نیز بازشدنی است. درگاه نامعتبر و انتخاب خالی، ارسال/اتصال مربوط را غیرفعال می‌کنند. در بررسی امروز نیز فرایند Stellarium یا listener روی 8090/18090 وجود نداشت؛ ادعای اتصال زنده نداریم. مشخصات نصب/تنظیمات بخش تاریخی زیر دوباره تأیید نشده‌اند. [گزارش تغییرات فعلی](PRODUCT_IMPROVEMENTS_2026-10-16.md).

## وضعیت همین رایانه، ۲۰۲۶-۱۰-۰۶

`C:\Program Files\Stellarium\stellarium.exe` با نسخهٔ23.4.0 نصب است؛ هنگام بررسی، اجرا نبود و روی8090/18090 سروری گوش نمی‌داد. در تنظیمات کاربر، `RemoteControl=false` در بخش `plugins_load_at_startup` بود. دو قانون ورودی Allow برای Stellarium فعال‌اند و نشست اجرای این بررسی Administrator نیست. بنابراین **اتصال زنده در این نوبت تأیید نشده**؛ آزمون‌های خودکار با سرور mock مشخص اجرا شدند. تنظیمات، رمز، نصب و firewall شما تغییر نکردند. آزمایشگاه نصب‌شده در `%LOCALAPPDATA%\Programs\Spherical Astronomy Lab` همان P15 است؛ hash فایل `app.asar` با تحویل P15 تطبیق دارد، پس اصل قابلیت اتصال را دارد.

## راه‌اندازی Stellarium

1. نسخهٔ نصب‌شده باید **Stellarium23.4 / RemoteControl23.4.0** باشد. نسخه‌های دیگر را برنامه فعلاً نمی‌پذیرد. Help/About را بررسی کنید.
2. پیش از روشن‌کردن سرور، دسترسی شبکهٔ بیرونی آن را محدود کنید؛ روش دقیق پایین آمده است. نسخهٔ23.4 تنظیم host برای محدودکردن listener به loopback ندارد؛ انتخاب127.0.0.1 در آزمایشگاه، listener خود Stellarium را محدود نمی‌کند. [کد رسمی همین نسخه](https://github.com/Stellarium/stellarium/blob/v23.4/plugins/RemoteControl/src/RemoteControl.cpp).
3. در Stellarium، `F2 → Plugins → Remote Control` را باز کنید، `Load at startup` را فعال و Stellarium را ببندید و دوباره باز کنید.
4. به تنظیمات/Configure همین افزونه بروید. درگاه را **8090** و رمز دلخواه تعیین کنید؛ حفاظت با رمز را فعال و server را روشن کنید. «Load at startup» فقط بارگذاری افزونه است؛ server نیز باید فعال باشد. CORS برای این اتصال لازم نیست. اگر پورت دیگری انتخاب می‌کنید، هم قانون firewall و هم فیلد آزمایشگاه باید همان پورت باشند.
5. برنامهٔ Stellarium باید باز بماند و ناظر آن روی **Earth** باشد. آزمایشگاه آن را خودکار نصب یا اجرا نمی‌کند.

### حفاظت سرور در ویندوز — دستور دستی، اجراشده محسوب نمی‌شود

برای همین اتصال محلی، یک قانون **Block محدود به همین executable و TCP8090 برای آدرس‌های غیرloopback** می‌توان ساخت. این کار به PowerShell با **Run as administrator** نیاز دارد. قانون عمومی Allow برای برنامه اضافه نکنید. فرمان زیر از قالب range پشتیبانی‌شدهٔ [New-NetFirewallRule مایکروسافت](https://learn.microsoft.com/en-us/powershell/module/netsecurity/new-netfirewallrule) استفاده می‌کند؛ اجرای آن و تأیید اثرش در این نشست انجام نشده است.

```powershell
$salStellariumExe = 'C:\Program Files\Stellarium\stellarium.exe'
$salRuleName = 'SAL-Stellarium-RemoteControl-8090-Block-NonLoopback'
$salRemoteRanges = @(
  '0.0.0.0-126.255.255.255',
  '128.0.0.0-255.255.255.255',
  '::2-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'
)
# اگر همین نام قبلاً وجود دارد، ابتدا همان قانون را بررسی کنید؛ تکراری نسازید.
Get-NetFirewallRule -Name $salRuleName -ErrorAction SilentlyContinue
New-NetFirewallRule -Name $salRuleName -DisplayName $salRuleName -Enabled True -Profile Any -Direction Inbound -Action Block -Program $salStellariumExe -Protocol TCP -LocalPort 8090 -RemoteAddress $salRemoteRanges

Get-NetFirewallProfile -PolicyStore ActiveStore |
  Select-Object Name, Enabled, DefaultInboundAction
Get-NetFirewallRule -Name $salRuleName -PolicyStore ActiveStore |
  Format-List Name, Enabled, Direction, Action, Profile
Get-NetFirewallRule -Name $salRuleName | Get-NetFirewallApplicationFilter
Get-NetFirewallRule -Name $salRuleName | Get-NetFirewallPortFilter
Get-NetFirewallRule -Name $salRuleName | Get-NetFirewallAddressFilter
```

فایروال باید فعال باشد و قانون در ActiveStore دیده شود. این قانون فقط همین پورت TCP را محدود می‌کند؛ سایر پورت‌ها/برنامه‌ها تغییر نمی‌کنند. پس از فعال‌کردن افزونه، اتصال loopback را با فرمان‌های پایین بررسی کنید. برای آزمون محدودیت شبکه از رایانهٔ دیگری، اتصال به IP شبکهٔ این رایانه روی8090 باید ناموفق باشد؛ این آزمون بیرونی هنوز انجام نشده است. در محیط تحت مدیریت سازمان، سیاست مؤثر را با مدیر آن بررسی کنید. برای حذف فقط این قانون، ابتدا سرور RemoteControl را خاموش کنید، سپس `Remove-NetFirewallRule -Name 'SAL-Stellarium-RemoteControl-8090-Block-NonLoopback'` را اجرا کنید.

## اجرای آزمایشگاه و ارسال اول

بستهٔ P15 در `release/P15-7857933` این قابلیت را دارد؛ اصلاح متن راهنما/خطاهای ۲۰۲۶-۱۰-۰۶ در سورس فعلی است و بستهٔ P15 بازسازی نشده. برای دیدن سورس فعلی در PowerShell عادی:

```powershell
Set-Location -LiteralPath '.'
git status --short --branch
# همین claude/brave-davinci-y85apz؛ تغییرات محلی را نگه دارید.
# فقط checkout تازه: npm.cmd ci
npm.cmd run setup:electron
npm.cmd run build
npm.cmd start
```

1. از **«فضای کار / Workspace»** در نوار بالای آزمایشگاه، **«پنل اطلاعات / Inspector»** را نمایش دهید. داخل آن پس از بخش خورشید/ماه پایین بروید و **«برنامهٔ همراه Stellarium (اختیاری)»** را باز کنید.
2. نشانی **127.0.0.1**، درگاه **8090** و رمز همان افزونه را وارد کنید. تأیید بررسی نسخهٔ23.4 را علامت بزنید. `::1` فقط اگر listener IPv6 واقعاً در دسترس باشد قابل استفاده است؛ مقدار پیش‌فرض IPv4 مناسب شروع است.
3. **«آزمون اتصال / Test connection»** باید «آزمون موفق (اتصال فعال نیست)» بدهد. این دکمه زمان یا آسمان را تغییر نمی‌دهد. فیلد رمز پاک می‌شود؛ برای مرحلهٔ بعد آن را دوباره وارد کنید.
4. **«اتصال / Connect»** را بزنید؛ انتظار «متصل — RemoteControl23.4.0» دارید. هنوز هیچ دادهٔ علمی ارسال نشده است.
5. برای آزمایش واضح، زمان آزمایشگاه را UTC `2025-03-20 09:00:00` و مکان را Tehran بگذارید. تیک‌های «زمان UTC» و «ناظر زمینی» روشن باشند. در «جهت / انتخاب»، **Sun** را انتخاب کنید. ابتدا Follow خاموش بماند.
6. **«ارسال وضعیت انتخاب‌شده / Send selected state now»** را بزنید. پنل باید تأیید `location, time, target` نشان دهد. این پیام تأیید درخواست HTTP است، نه اثبات تصویری یا بازخوانی دائمی نتیجه.
7. با `Alt+Tab` به **پنجرهٔ Stellarium** بروید: ناظر باید تهران و زمان شبیه‌سازی متوقف باشد؛ خورشید انتخاب و مرکز نگاه به آن منتقل شود. نام/اطلاعات جرم در Stellarium دیده می‌شود. برای مکان `F6` و برای تاریخ/زمان `F5` را بررسی کنید. نمایش ساعت Stellarium ممکن است محلی باشد؛ منطقهٔ زمانی آزمایشگاه ارسال نمی‌شود. برای مقایسهٔ قطعی از UTC/JD در API پایین استفاده کنید.

## دقیقاً چه داده‌ای می‌رود؟

| انتخاب در آزمایشگاه | انتقال | نتیجه در Stellarium |
|---|---|---|
| زمان UTC | `POST /api/main/time`: `time=utcMs/86400000+2440587.5` و `timerate=0` | همان لحظه، زمان متوقف؛ سرعت playback کپی نمی‌شود. |
| ناظر زمینی | `POST /api/location/setlocationfields`: عرض شمال‌مثبت/طول شرق‌مثبت درجه، `planet=Earth`، ارتفاع MSL گرد‌شده به متر | محل ناظر تغییر می‌کند؛ ارتفاع بیضوی با N واردشده به `H=h−N` تبدیل می‌شود. |
| سمت/ارتفاع هندسی | ابتدا focus خالی، سپس `POST /api/main/view` با بردار `[−North, East, Up]` | نگاه از کنترل‌های **نمای ناظر** می‌آید؛ نه چرخش کرهٔ بیرونی یا نقطهٔ انتخاب‌شدهٔ سازه. |
| Sun یا Moon | `POST /api/main/focus` با نام انگلیسی و `mode=center` | جرم محاسبه‌شدهٔ خود Stellarium انتخاب و دنبال می‌شود؛ بردار اپمریس آزمایشگاه کپی نمی‌شود. |
| FOV | `POST /api/main/fov`، یک عدد درجه از کنترل FOV نمای ناظر | گشودگی تغییر می‌کند؛ قاب مستطیلی، نسبت تصویر، projection یا مخروط یکسان تضمین نمی‌شود. |

همهٔ POSTها `application/x-www-form-urlencoded` هستند؛ جهت داخل یکی از فیلدها JSON سه‌عددی است. مقصد فقط HTTP محلی `127.0.0.1:8090` یا `[::1]:8090` است؛ پورت قابل تغییر است. احراز هویت Basic با نام کاربری خالی و رمز افزونه انجام می‌شود. درخواست از Electron main می‌رود؛ renderer مستقیماً شبکه ندارد. مثلث‌ها/نقاط/منحنی‌ها، پروژه، CSV/PNG، timezone، تنظیم شکست جو و اصلاحات نجومی منتقل نمی‌شوند. پروتکل و این قرارداد در بازبینی تغییر نکردند. [قرارداد رسمی API](https://stellarium.org/doc/23.0/remoteControlApi.html).

برای آزمون جهت، به **نمای ناظر** بروید، Az=90° و Alt=0° را اعمال کنید، در پنل اتصال جهت هندسی را انتخاب و فقط همان را ارسال کنید؛ Stellarium باید رو به شرق/افق نگاه کند. با FOV=60° و تیک ارسال FOV، عدد گشودگی را بررسی کنید. جو/زمین یا تصویر زیر افق ممکن است جرم را پنهان کنند؛ نمایش یا محاسبهٔ هندسی برنامه با روشنایی/جو/شکست Stellarium یکسان نیست.

**Follow** پس از علامت‌زدن، تغییرهای انتخاب‌شده را با تجمیع۲۰۰ms و حداکثر فاصله۵۰۰ms در جریان پیوسته می‌فرستد. بارگذاری پروژه یا preset نیز می‌تواند این ورودی‌ها را عوض کند. با خاموش‌کردن Follow ارسال خودکار متوقف می‌شود؛ Disconnect شبکه و رمز نشست را پاک می‌کند. مخفی‌کردن پنل اطلاعات هم disconnect می‌کند؛ بستن فقط جزئیات همان پنل، نشست را نگه می‌دارد. نتیجهٔ ارسال‌های قبلاً اعمال‌شده خودکار بازگردانده نمی‌شود.

## بررسی دقیق و عیب‌یابی در PowerShell

پس از فعال‌شدن سرور، این فرمان‌ها فقط وضعیت را می‌خوانند:

```powershell
Get-Process -Name stellarium -ErrorAction SilentlyContinue
Get-NetTCPConnection -State Listen -LocalPort 8090 -ErrorAction SilentlyContinue |
  Select-Object LocalAddress, LocalPort, OwningProcess
Test-NetConnection -ComputerName 127.0.0.1 -Port 8090 -InformationLevel Quiet
# curl رمز را تعاملی می‌پرسد؛ آن را در command line/history ننویسید.
curl.exe --noproxy '*' --connect-timeout 2 --max-time 4 --user '' http://127.0.0.1:8090/api/main/status
```

در صورت مشکل با ورود تعاملی `curl`، از Test خود برنامه استفاده کنید؛ خاموش‌کردن احراز هویت لازم نیست. پاسخ status باید `location.planet=Earth`، `time.jday` و `view.fov` داشته باشد. برای آزمایش بالا، JD برابر **2460754.875** و `timerate=0` است. `selectioninfo` باید Sun را نشان دهد؛ محل نزدیک35.6892N/51.389E است. پاسخ ممکن است HTML توضیحات جرم داشته باشد؛ این یک گزارش متنی API است.

| پیام | بررسی عملی |
|---|---|
| اتصال برقرار نشد / Cannot reach | خود Stellarium باز است؟ Load at startup و **server فعال** هستند؟ port برنامه و افزونه برابرند؟ تست TCP بالا موفق است؟ |
| مهلت پاسخ تمام شد | هر درخواست مهلت۲ثانیه دارد؛ درخواست‌های پیوستهٔ جایگزین‌شونده نیز بودجهٔ سلامت۶ثانیه‌ای دارند. سرور/مسیر را بررسی و دوباره Connect کنید. Follow پس از خطای قطعی متوقف می‌شود. |
| رمز پذیرفته نشد | رمز افزونه را وارد کنید؛ پس از Test فیلد خالی شده و برای Connect باید دوباره وارد شود. |
| Requires Stellarium23.4… | نسخهٔ برنامه23.4، افزونه23.4.0 و ناظر Earth را بررسی کنید. API نسخهٔ دیگر بدون بررسی پذیرفته نمی‌شود. |
| تنظیمات نامعتبر | حداقل یک گزینهٔ ارسال، زمان1900–2100، پورت1–65535 و مقادیر معتبر انتخاب کنید. |
| پاسخ نامعتبر / Already applied | ارسال ممکن است جزئی انجام شده باشد؛ موارد تأییدشده در پنل‌اند. قبل از تکرار، Stellarium را بررسی کنید؛ rollback خودکار وجود ندارد. |

آزمون‌های فعلی:۳۲ واحد اختصاصی قرارداد در مجموعهٔ۵۹۶ واحد، دو سناریوی واقعی Electron با mock HTTP، type/lint/build/boundaries. این‌ها شبکه/IPC/تبدیل‌ها/خطاها را بررسی می‌کنند؛ **تأیید تصویری امروز در Stellarium واقعی یا دقت مستقل نجومی محسوب نمی‌شوند**. شواهد زندهٔ۲۵ مورد P13 متعلق به گذشته است. آزمون دستی بالا پس از رفع پیش‌نیازهای فعلی هنوز لازم است.
