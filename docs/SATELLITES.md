# Artificial satellites — scoped follow-up, 2026-10-09

2026-10-16 extension: classical size input also accepts centre distances rp/ra (km); anomaly input also accepts eccentric E with M=E−e sin E. Current radius/altitude/ν/M and classical topocentric frame readouts were added; marker and selected sky-track visibility are independent. Singular classical restrictions and session-only persistence remain. See [product/orbit follow-up](PRODUCT_IMPROVEMENTS_2026-10-16.md).


User-requested follow-up to P15, not a new numbered roadmap stage. Baseline `705d2618ab3e977270406fda72e54f82bf274b4e`, branch `claude/brave-davinci-y85apz`, Windows checkout `.`. Previous Stellarium, RTL/precision, scene-export edits and owner version 0.1.4 preserved. No main/push/release/installation change. Existing binaries do not contain this feature: rebuild source.

## Definition modes and fields

| Field | Persian | Meaning, units, range |
|---|---|---|
| a | نیم‌قطر بزرگ | Half the ellipse's major diameter, geocentric **km**, positive and ≤1,000,000 km; not altitude. |
| e | خروج از مرکز | Dimensionless shape, 0≤e<1; classical form requires e≥10⁻⁶. |
| i | میل مداری | Tilt from the reference equatorial plane, **degrees**, 0–180; classical requires \|sin i\|≥10⁻⁶. Retrograde supported. |
| Ω / RAAN | بعد گرهٔ صعودی | In the equatorial plane, eastward from reference equinox (+X) to ascending node, **degrees**, [0,360). |
| ω | آرگومان حضیض | In the orbital plane, ascending node to perigee along motion, **degrees**, [0,360). |
| Epoch | زمان مرجع | Calendar-valid UTC ISO timestamp with explicit `Z`, 1957–2100; separate from selected observation UTC. |
| M₀ | آنومالی میانگین | Uniform phase at epoch, **degrees**, [0,360), M=E−e sin E; not a geometric direction angle. |
| ν₀ | آنومالی حقیقی | Geometric angle from perigee to satellite along motion at epoch, **degrees**, [0,360). Select one of M₀, ν₀ or E₀. |
| E₀ | آنومالی خروج از مرکزی | Auxiliary-circle anomaly at epoch, **degrees**, [0,360); M₀=E₀−e sin E₀ after conversion to radians. |
| rp / ra | فاصلهٔ حضیض / اوج از مرکز | Geocentric distances in **km**, ra≥rp>6378.137; alternative to a/e or heights above the reference sphere. |
| Mean motion | حرکت میانگین | Source-only TLE/OMM **rev/day**, >0 and ≤20; its inverse gives nominal mean-motion period, not osculating ellipse period. |
| BSTAR / motion derivatives | پارامترهای مبدأ SGP4 | Required source values consumed by the established parser, not independent editable orbital elements. |

Ascending node crosses the reference plane **south to north**; descending node **north to south**. Perigee is closest to Earth; apogee farthest. No independent “argument of apogee” input; for an ideal ellipse apogee is opposite perigee (ω+180°, wrapped). Ω is a separate angle in a separate plane. Explanations appear beneath classical inputs and as field titles.

### Classical — ideal two-body

Geocentric, fixed **mean equator/equinox J2000.0 (EQJ)** axes; element epoch sets phase, not equinox. μ=398600.4418 km³/s². Bracketed Kepler equation solver, explicit mean/eccentric/true anomaly conversion, Ω/i/ω rotation. Read-only period, radii and altitudes. Alternative perigee/apogee altitude or centre-distance entry exclusively derives a/e; hidden fields do not compete.

Altitude = radius − **6378.137 km**, WGS84 equatorial radius used as conservative spherical Earth bound. Not terrain or local ellipsoidal height, nor the celestial-sphere display radius. Perigee must clear this bound. Parabolic/hyperbolic, intersecting, nearly circular and nearly equatorial classical orbits are rejected with explanations: ω or Ω would be undefined/unstable. No nonsingular alternative representation is offered.

No J2, drag, manoeuvres, solar/lunar perturbations, radiation pressure or light time. UTC milliseconds give uniform civil-day elapsed seconds; leap-second discontinuities are not integrated as SI orbital time. **Educational**, not operational prediction and not SGP4 accuracy.

### TLE / OMM — SGP4 mean elements

Installed `astronomy-engine@2.1.19` declarations/source were inspected: no TLE/SGP4 API. Added exact **satellite.js 7.1.0 (MIT)**, established Vallado-derived SGP4/SDP4 implementation. [Official docs](https://shashwatak.github.io/satellite-js/), [source/history/license](https://github.com/shashwatak/satellite-js). Version, API, distributed source and LICENSE.md were read. Rationale was explained before installation. No SGP4 was written here.

TLE: one pair of **69-column** element lines, optional preceding name. Validate numeric columns including derivatives/drag, line numbers, satellite identity, modulo-10 checksums, epoch day/leap year, ephemeris type 0. Alpha-5 IDs supported. [CelesTrak specification](https://celestrak.org/NORAD/documentation/tle-fmt.php).

OMM: **one JSON GP record** or one-record array via `json2satrec`. Explicit metadata must be Earth/TEME/UTC/SGP4, version 3.x, ephemeris type 0; reject frame-epoch override. Missing CelesTrak metadata assumes these documented GP defaults. Required numerical propagation fields and UTC epoch validated. This is a restricted [GP JSON profile](https://celestrak.org/NORAD/documentation/gp-data-formats.php), not a full CCSDS validator; XML, KVN and catalogs unsupported. OBJECT_NAME/OBJECT_ID are descriptive and unnecessary for propagation; user supplies display name.

Source text is retained and reparsed on Apply. Parsed i/Ω/e/ω/M/mean motion/epoch are **read-only**, never passed to the classical model as equivalent osculating elements. Near-singular source angles retain literal parsed values with a conventional-angle warning. **No network/catalog/update/new IPC**; paste/import offline. Source limit 32 KiB.

WGS72 gravity, improved (`i`) mode; provider chooses deep-space branch. Production opts into 7.1.0's documented community decay check; raw official sgp4 only for published verification vectors. Null/error/nonfinite propagation is rejected. Age = **selected observation UTC − source epoch**, not system now. ±14-day heuristic warning blocks pass windows leaving that range; not a freshness/accuracy guarantee. Backward propagation labelled. Real uncertainty depends on data, object, drag, manoeuvres and forecast span.

Compatibility: public 7.1.0 barrel re-exports optional pthread WASM/top-level await, which failed existing electron-vite IIFE build. `src/adapters/satelliteJsRuntime.ts` re-exports the **same distributed pure-JS functions** through version-pinned internal paths. No algorithm fork/patch, WASM/worker runtime, fetch or CSP relaxation. Review internal paths and rerun references/build/native tests on dependency upgrade. Production `connect-src 'none'` unchanged.

## Frames, observer, rendering

* Classical EQJ km − Astronomy Engine observer EQJ position (m→km) → existing `eqjToHorizontal` → relative ENU km → normalized drawing direction. Range stays physical km.
* SGP4 **TEME of date km** → Vallado GMST(UT1≈UTC, DUT1=0) → PEF≈ECEF (xp=yp=0) → subtract observer ECEF → geodetic **East, North, Up**. [Vallado/CelesTrak reference](https://celestrak.org/publications/AIAA/2006-6753/faq.php).
* Shared observer: geodetic latitude, east longitude, **ellipsoidal height**, including existing MSL+geoid conversion. IERS2003 ellipsoid a=6378.1366 km, b/a=0.996647180302104; separate from SGP4 WGS72 geopotential and classical altitude radius.
* A=atan2(E,N) in [0,360)°, North→East; h=atan2(U,hypot(E,N)) degrees; undefined azimuth at zenith/nadir. Slant range km; geometric altitude, no refraction/terrain/light time.
* Drawing: inverse **current app horizon rotation** applied to topocentric ENU, then sole `eqjToScene`. This is **horizon-registered display**, not a direct TEME→J2000 position identification or independent astrometric RA/Dec product.
* Separate satellite layer, no editable construction pseudo-points. Optional **sky track**: fixed terrestrial observer over one nominal period, cap24h, registered to current scene horizon; not physical orbit. Jumps >10°/sample split; failed future propagation clears incomplete track and reports error.
* Separate optional **physical orbit diagram**: geocentric model EQJ/TEME X/Y projection, Z collapsed, start UTC/frame/duration in caption, one nominal period cap24h. Earth is reference disk; projected overlap does not imply 3D intersection. Edge-on orbit may look like line; SGP4 path need not close/be an ellipse.
* Selection, hide/enable and sphere centring do not change scientific elements/time/site. First-person uses same directions. Export-sphere PNG includes satellite geometry and model annotations, independent of HTML overlay. Full-window screenshot preserved.

DUT1=0, omitted polar motion, source uncertainty and omitted forces limit actual tracking. Extra displayed digits do not imply corresponding accuracy. Rounding only changes text.

## Pass search

Explicit offline button; next24h, current selected observer/UTC. Geometric 0° horizon, 20-second scan, crossing bisection to0.1-second bracket and local peak refinement. Rise/culmination/set/max elevation, first10 intervals. Ongoing/clipped contacts are unknown, never invented; their peak is explicitly a maximum **inside the search window**, not necessarily the full-pass culmination. Changed orbit/time/site invalidates previous result. “No pass” is a bounded scan result.

Very short or tangent/grazing passes can be missed. Peak refinement assumes locally smooth isolated maximum in sampled interval. No terrain mask, sunlight/shadow/brightness, optical visibility, radio or collision prediction. Stale/decayed/failed/unsupported data do not produce apparently precise passes. Classical passes remain idealized.

## راهنمای فارسی

1. در **پنل اطلاعات → ماهواره‌های مصنوعی**، **افزودن ماهواره** را بزنید. زمان و مکان ناظر در نوار پایین برنامه مشترک‌اند.
2. برای مدار آموزشی، نام بدهید و حالت عناصر کلاسیک را انتخاب کنید. مقادیر پیش‌فرض معتبرند. زمان مرجع مانند `2026-10-09T12:00:00Z` لازم است. a/e یا ارتفاع حضیض/اوج و M₀ یا ν₀ را انتخاب کنید؛ سپس **اعمال ماهواره**.
3. برای دادهٔ واقعی، TLE یا OMM JSON را انتخاب و یک رکورد معتبر و تازه بچسبانید یا فایل محلی وارد کنید. عناصر خوانده‌شده فقط خواندنی‌اند؛ **ویرایش** منبع را عوض می‌کند. هیچ داده‌ای خودکار دریافت نمی‌شود.
4. ماهواره را در فهرست انتخاب و **نمایش ماهواره‌ها / نمایان** را روشن کنید. **مرکزکردن کره روی ماهواره** فقط دوربین را می‌چرخاند. سمت، ارتفاع هندسی و فاصله در همان پنل‌اند. «زیر افق» یعنی زیر افق هندسی ناظر فعلی.
5. **رد آسمانی آینده روی کره** با **تصویر مدار فیزیکی** فرق دارد؛ چارچوب و زمان کنار هر کدام آمده است. در نمای ناظر همان جهت دیده می‌شود. **خروجی گرافیکی کره** شامل نشانگر/رد/برچسب است؛ **ذخیرهٔ تصویر برنامه** همچنان اسکرین‌شات می‌گیرد.
6. **جست‌وجوی گذر هندسی (۲۴ ساعت آینده)** زمان‌های UTC می‌دهد. منبع کهنه را تازه کنید. پس از تغییر زمان/مکان دوباره جست‌وجو کنید. گذر هندسی تضمین رؤیت نوری نیست.
7. **ماهواره‌ها مخصوص نشست جاری‌اند؛ در .sal یا بازیابی پروژه ذخیره نمی‌شوند.** با بستن/بازنشانی صفحه از بین می‌روند؛ عناصر/فایل مبدأ را جدا نگه دارید. سقف۲۰ ماهواره. گزارش پروژهٔ نسخه۱ مدارها را بازتولید نمی‌کند.

اجرای کد فعلی در PowerShell ویندوز:

```powershell
Set-Location '.'
npm.cmd run build
npm.cmd start
```

نمونهٔ زیر **مرجع تاریخی آزمون** است، نه دادهٔ تازه برای ردیابی امروز:

```text
VANGUARD — historical Vallado reference
1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753
2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667
```

UTC برنامه=`2000-06-27 18:50:20`، ناظر تهران با عرض35.6892، طول51.389 و ارتفاع بیضوی1190m (یا ارتفاعMSL1190/geoid0). ماهواره را مرکز کنید. تغییر زمان یک ساعت یا تغییر مکان باید سمت/ارتفاع را تغییر دهد. بازگشت به زمان امروز باید هشدار کهنگی و غیرفعال‌شدن گذر بدهد. این آزمون رفتار مدل تاریخی است، نه تأیید مدار فعلی Vanguard.

## Independent verification

`tests/fixtures/satellite-references.json`: provenance/input SHA256,12 published positions (00005 near-Earth,04632 deep-space,06251 LEO),9 Skyfield observer/frame cases (Tehran/Cape Town/North Pole ×3times),6 complete LEO passes, Cartesian two-body IVP. Python generator uses **sgp42.25 C++ / Skyfield1.55 / SciPy1.17.0**, never satellite.js/Astronomy Engine. DUT1=0/xp=yp=0/IERS2003 matched. Input epoch retains sub-ms precision; JS Date truncates sub-ms observation timestamps.

| Product | Independent reference | Passing assertion tolerance (not prediction accuracy) |
|---|---|---|
| Raw TEME position | Vallado `tcppver.out`, exact minutes from epoch | 2×10⁻⁸km/component,0.02mm |
| Classical position | DOP853 Cartesian IVP | 10⁻⁶km/component,1mm incl.UTC double quantization |
| TEME→PEF/ECEF | Skyfield `TEME_to_ITRF` / gmst1982 | 0.001km/component |
| Observer Az/El/range | Skyfield EarthSatellite−IERS2003 site | 0.0001° /0.01km, sub-ms truncation included |
| Complete rise/set | Skyfield+SciPy roots | 0.2s |
| Peak/time/maxEl | Skyfield+SciPy maximum | 0.5s /0.001° |

Input source: [Vallado AIAA2006-6753](https://celestrak.org/publications/AIAA/2006-6753/), [public verification mirror](https://github.com/aholinch/sgp4/tree/master/data). Generator expects SGP4-VER.TLE/tcppver.out in `.tmp`. Validation tools are isolated, not shipped. OMM ingestion also uses JavaScript Date's millisecond epoch precision; additional fractional UTC digits do not become microsecond propagation accuracy.

```powershell
python -m venv .tmp/satellite-reference-env
.tmp/satellite-reference-env/Scripts/python.exe -m pip install sgp4==2.25 skyfield==1.55 scipy==1.17.0 numpy==2.5.3
.tmp/satellite-reference-env/Scripts/python.exe tools/validation/generate_satellite_fixtures.py
npm.cmd run verify
$env:SAL_CHROMIUM_PATH='C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:SAL_E2E_SOFTWARE_GL='1'
npm.cmd run test:e2e
npm.cmd run test:e2e:electron
```

Run renderer/native suites sequentially (shared static server). [Actual commands/results/failures/manual gaps](reports/satellites-2026-10-09.md). Current real-satellite tracking against fresh external observations, physical GPU/mixed DPI, native picker interaction and a new packaged installer remain unperformed. Tests use Windows Chrome/Electron software WebGL and isolated profiles; no operational accuracy claim.

## Files in this follow-up

New: `src/core/satellites/{orbit,source,passes}.ts`, `src/adapters/{satellites,satelliteJsRuntime}.ts`, `src/state/satelliteStore.ts`, `src/ui/{satelliteRenderModel.ts,i18n/satellites.ts,components/SatellitesPanel.tsx}`, unit/fixture/e2e satellite files, Python generator, this guide/execution report.

Integration: SphereScene/ConstructionLayer/ObserverScene; SceneView/FirstPersonView/InspectorPanel; i18n/messages/styles; package/lock exact new dependency retaining owner version; dependency boundaries, Playwright matcher, notice collection; README/PROGRESS/HANDOFF/SCIENCE_CONVENTIONS/THIRD_PARTY. Other pre-existing dirty files preserved.
