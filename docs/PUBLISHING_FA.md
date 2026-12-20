# انتشار اختیاری گزارش در Obsidian

خود آزمایشگاه آفلاین است و برای ذخیره و خروجی به Node، Obsidian یا Docker نیاز ندارد. این helper جداگانه برای P14 است و اجرای آن به Node 24 و برای به‌روزرسانی فایل به Windows PowerShell نیاز دارد. فایل `publish-report.mjs` و این راهنما همراه بسته، و در نصب زیر `resources\distribution` قرار دارند.

از منوی پروژه، گزارش+CSV+PNG را صادر کنید. پوشهٔ خروجی شامل `experiment.sal.json`، `report.md`، `measurements.csv` و `view.png` است. در PowerShell، در پوشهٔ helper اجرا کنید:

```powershell
$export = 'C:\مسیر\پوشه-خروجی-SAL'
$output = 'C:\مسیر\گزارش-برای-بررسی'
node .\publish-report.mjs prepare $export $output
```

فایل ساخته‌شدهٔ `Astronomy__<UUID>.md` را بررسی و مستقیم در `04-Engineering` از vault موجود کپی کنید. شناسه از پروژه گرفته می‌شود؛ برای retry نام یا شناسهٔ جدید نسازید. برای کپی اولیه و جلوگیری از جایگزینی:

```powershell
$file = Get-ChildItem -LiteralPath $output -Filter 'Astronomy__*.md' | Select-Object -First 1
[IO.File]::Copy($file.FullName, (Join-Path 'D:\مسیر-vault\04-Engineering' $file.Name), $false)
```

فایل موجود را کورکورانه جایگزین نکنید. این مسیر بدون سرویس و کلید کار می‌کند. CSV، تصویر و پروژهٔ اصلی محلی می‌مانند؛ فقط متن معنایی منتشر می‌شود.

برای انتشار با تأیید HTTPS، Obsidian و Local REST API با نسخهٔ بررسی‌شدهٔ **5.3.1** باید باز باشند. کلید را فقط با سازوکار محلی خودتان به متغیر محیطی `OBSIDIAN_API_KEY` بدهید؛ در دستور، چت، گزارش، پروژه یا مخزن ننویسید. `OBSIDIAN_CA_FILE` مسیر گواهی عمومی CA پلاگین است؛ کلید خصوصی صادر نکنید و TLS را غیرفعال نکنید. مقصد فقط HTTPS روی `127.0.0.1`، پورت پیش‌فرض 27124 است.

```powershell
$env:OBSIDIAN_CA_FILE = 'C:\تنظیمات-محلی\obsidian-ca.pem'
$env:OBSIDIAN_VAULT_PATH = 'D:\مسیر-vault'
$text = node .\publish-report.mjs preview $export $output
if ($LASTEXITCODE -ne 0) { throw 'پیش‌نمایش ناموفق بود؛ فایل محلی محفوظ است.' }
$preview = $text | ConvertFrom-Json
$text
# پس از بررسی متن، مقصد، action و hash:
node .\publish-report.mjs publish $export $output $preview.expected
```

مقصد تخت `04-Engineering/Astronomy__<UUID>.md` است. ایجاد، به‌روزرسانی و بدون‌تغییر تفکیک می‌شوند. پیش‌نمایش هم نسخهٔ قبلی و هم متن جدید را مقید می‌کند. به‌روزرسانی با قفل انحصاری ویندوز و بررسی hash انجام می‌شود؛ نسخهٔ قبلی در پوشهٔ محلی output ذخیره می‌شود. برای متن تغییرکرده، output تازه انتخاب کنید. قطع برق تضمین بازیابی تراکنشی ندارد؛ backup را حفظ کنید. پس از خطای دریافت پاسخ، دوباره preview بگیرید؛ فایل ممکن است نوشته شده باشد. retry همان محتوا گزارش یا تصویر تکراری نمی‌سازد.

رسید محلی با نام `<UUID>.<hash>.<action>.receipt.json` ذخیره می‌شود. خواندن موفق گزارش از Obsidian به‌معنای sync در n8n یا indexing در GraphRAG نیست. گردش‌کار فعلی Engineering غیرفعال است و با پاک‌سازی ورودی‌های قدیمی آغاز می‌شود؛ برای حفظ اطلاعات قبلی اجرا یا فعال نشده است. GraphRAG فعلی NLP بدون LLM دارد و تصویر/CSV را خودکار درک نمی‌کند. هیچ cleanup یا تغییر token/volume/workflow/جدول GitHub را برای این گزارش اجرا نکنید. این helper به آن سرویس‌ها درخواست rebuild نمی‌فرستد.
