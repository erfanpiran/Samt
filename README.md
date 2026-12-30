<div align="center">
  <img src="build/icon.svg" alt="SAMT Astrolabe Emblem" width="84" height="84" />
  <h1>SAMT (سَمت)</h1>
  <p><strong>Spherical Astronomy Modeling Toolkit</strong></p>
  <p><em>Interactive 3D Celestial Sphere, GPU Projections Atlas, 3D Sundials, Keplerian Satellites, Experiments Hub &amp; Olympiad Studio</em></p>

  <p>
    <a href="https://github.com/erfanpiran/Samt/actions/workflows/ci.yml"><img src="https://github.com/erfanpiran/Samt/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/erfanpiran/Samt/releases/latest"><img src="https://img.shields.io/badge/Release-v1.1.0-111111.svg" alt="Release v1.1.0" /></a>
    <a href="https://erfanpiran.github.io/Samt/"><img src="https://img.shields.io/badge/Web%20App-Live-111111.svg" alt="Live Web App" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-111111.svg" alt="License: GPL v3" /></a>
    <img src="https://img.shields.io/badge/Offline--First-Zero%20Telemetry-111111.svg" alt="Offline-First" />
    <img src="https://img.shields.io/badge/Languages-EN%20%7C%20%D9%81%D8%A7%D8%B1%D8%B3%DB%8C-111111.svg" alt="Bilingual EN/FA" />
  </p>

  <p>
    <a href="https://erfanpiran.github.io/Samt/"><strong>Launch Web App</strong></a>
    · <a href="https://github.com/erfanpiran/Samt/releases/latest"><strong>Download Windows v1.1.0</strong></a>
    · <a href="#features">Features</a>
    · <a href="#screenshots">Screenshots</a>
    · <a href="#development">Development</a>
    · <a href="#persian-overview">معرفی فارسی</a>
  </p>

  <img src="docs/screenshots/samt-11-sphere-dark.png" alt="SAMT 1.1 — Dark 3D Celestial Sphere with great/small circle construction and live solar/lunar markers" width="100%" />
</div>

> **SAMT** (*al-samt*, «سَمت») is the classical Persian-Arabic astronomical term behind both *Azimuth* and *Zenith* (*samt al-ra's*). Designed for Astronomy Olympiad students, educators, and researchers, SAMT pairs a demand-rendered Three.js celestial sphere with offline ephemerides, GPU cartographic projections, a customizable 3D sundial, analytical Keplerian orbits, and interactive lab experiments — in native English (LTR) and Persian (RTL).

<h2 id="screenshots">Screenshots</h2>

| Projections Studio (`تسطیح`) — Natural Earth 1:50m | 3D Sundial &amp; Gnomon (`شاخص`) |
| :---: | :---: |
| ![Projections Studio — Mollweide projection with Natural Earth 1:50m, Caspian Sea, twilight bands, time zones, Qibla and satellite footprint](docs/screenshots/samt-11-projections-ne50m.png) | ![3D Sundial and Gnomon on walnut wood base with aligned solar ray, shadow-tip hyperbola conic, and 2D diagram](docs/screenshots/samt-11-sundial-3d.png) |
| **GPU WebGL Mollweide atlas**, twilight bands, 15° time zones, Qibla &amp; satellite footprint | **Walnut Wood base**, exact collinear solar ray, daily conic curve &amp; 2D sundial diagram |

| Keplerian Satellites Studio (`ماهواره‌ها`) | Experiments Hub (`آزمایش‌ها`) |
| :---: | :---: |
| ![Full-Screen Keplerian Satellites studio with 2D orbital cross-section, polar sky-pass radar, and live telemetry](docs/screenshots/samt-11-satellites-studio.png) | ![Experiments Hub visual lab gallery including Solar & Lunar Eclipse Simulator and Olympiad labs](docs/screenshots/samt-11-experiments-hub.png) |
| **Full-Screen tracking studio** with 2D orbital plane, polar sky-pass radar &amp; live telemetry | **Visual lab gallery** uniting the Eclipse Simulator and interactive Olympiad instruments |

<h2 id="features">What's New &amp; Core Features in v1.1.0</h2>

* **Interactive 3D Celestial Sphere:** Demand-rendered Three.js workbench featuring great circles, small circles, arcs, and a complete **spherical triangle solver** (including four-part cotangent and polar triangle relations). Supports smooth **right-drag over-the-pole rotation** (`Alt`-free navigation), accurate topocentric/geocentric **Sun &amp; Moon motion** (closed smooth geocentric lunar orbital circle free of 1-year aliasing wobble), dedicated **Observer view** with a toggleable corner mini-globe, and true astronomer **Red Night-Vision** (`R ≥ 2G` and `R ≥ 2B`).
* **Projections Studio (`تسطیح`):** Hardware-accelerated **GPU WebGL engine** with mipmapped, **offline Natural Earth 1:50m atlas** (accurate coastlines, country borders, bathymetric shelf glow, and inland seas including the Caspian Sea). Includes **11 projections** (Equirectangular, Lambert Cylindrical, Mercator, Stereographic, Gnomonic, Lambert Azimuthal, Azimuthal Equidistant, Orthographic, Mollweide, Hammer-Aitoff, Sinusoidal), custom equirectangular map upload, **Civil / Nautical / Astronomical twilight** bands, 15° time zones, Qibla path, Tissot's indicatrix, great/small circle comparison, and **67 clickable world capitals**.
* **3D Sundial &amp; Gnomon (`شاخص`):** Customizable **Walnut Wood, Carved Marble, Observatory Slate, and Brass Astrolabe** bases with selectable gnomon styles, granular part visibility toggles, **exact collinear solar ray** alignment, cast shadow geometry, daily shadow-tip conic curves (hyperbola, parabola, ellipse), and a modernized 2D sundial diagram.
* **Keplerian Satellites (`ماهواره‌ها`):** Analytical 3D orbital propagation, **click-to-edit orbital elements** (`a`, `e`, `i`, `Ω`, `ω`, `M₀`), continuous ground tracks with non-bleeding spherical visibility footprints, topocentric pass predictor (AOS / Max El / LOS), zoomable 2D orbital plane &amp; polar sky-pass radar, and a **Full-Screen tracking studio**.
* **Experiments Hub (`آزمایش‌ها`):** Redesigned two-state studio uniting the **Solar &amp; Lunar Eclipse Simulator** with hands-on Olympiad labs — Biruni Horizon Dip &amp; Earth Radius, Analemma &amp; Equation of Time, Solstice &amp; Midnight Sun Gnomon, Shadow Conic &amp; Analemmatic Dial, and Keplerian Pass &amp; GEO Coverage — each paired with a collapsible Lab Notebook.
* **14 Bilingual Guided Lessons &amp; 31 Olympiad Problems:** Step-by-step derivations covering spherical trigonometry, polar triangles, P–Z–X geometry, spherical area &amp; solid angle, map projections, sundial conics, Keplerian orbits, **vector methods**, and the **rotating-zenith technique** — paired with **31 verified problems (49 graded questions)** accepting English and Persian digits with instant feedback and live 3D simulation links.
* **Unified Control Center &amp; Full Screen (`تمام‌صفحه`):** One-click theme switching (Light / Dark / Red Night-Vision), bilingual EN/FA toggle, command palette (`Ctrl+K`), responsive desktop &amp; mobile layout, and a Full-Screen **Visibility &amp; Layers** popover so you can stay immersed without leaving Full Screen.

## Security &amp; Offline Privacy

SAMT is **100% offline-first**. It makes zero external network requests, ships zero telemetry, and bundles all fonts (`Inter`, `Vazirmatn`), Natural Earth 1:50m vectors, ephemeris math, and assets locally under a strict Content Security Policy (`default-src 'none'; connect-src 'none'`). See [`SECURITY.md`](SECURITY.md) for the threat model and SHA-256 verification steps for release binaries.

### Code Signing Policy
Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).
Builds are produced deterministically via GitHub Actions from public source and approved solely by project maintainer Erfan Piran (`@erfanpiran`).

<h2 id="development">Development &amp; Verification</h2>

```bash
npm install
npm run dev         # Launch Electron desktop app in development mode
npm run verify      # TypeScript + ESLint + dependency-cruiser + Vitest unit tests + production build
npm run test:e2e    # Playwright end-to-end renderer suite
npm run package:win # Build Windows NSIS installer and portable executable (v1.1.0)
```

<h2 id="persian-overview" dir="rtl">معرفی فارسی — سَمت (ابزار مدل‌سازی نجوم کروی)</h2>

<div dir="rtl">
<p>
<strong>سَمت (SAMT)</strong> یک نرم‌افزار کاملاً آفلاین برای آموزش، شبیه‌سازی سه‌بعدی و حل مسائل نجوم کروی است. در نسخهٔ <strong>۱٫۱</strong>، کرهٔ سماوی سه‌بعدی تعاملی (با دایره‌های عظیمه و صغیره، حل‌کنندهٔ مثلث کروی و روابط مثلث قطبی، چرخش آزاد با راست‌کلیک، حرکت دقیق خورشید و ماه و حالت دید در شب قرمز) با <strong>استودیوی تسطیح مبتنی بر WebGL</strong> و نقشهٔ آفلاین Natural Earth 1:50m (شامل ۱۱ روش تسطیح، مناطق زمانی، گرگ‌ومیش مدنی/دریایی/نجومی، قبله، دوایر تیسو و ۶۷ پایتخت جهان)، <strong>شاخص و ساعت آفتابی سه‌بعدی</strong> با پایه‌های متنوع و پرتو هم‌خط دقیق خورشید، <strong>استودیوی ماهواره‌های کپلری</strong>، <strong>مرکز آزمایش‌ها</strong> (شامل شبیه‌ساز خورشیدگرفتگی و ماه‌گرفتگی، آزمایش بیرونی، آنالما و گذر ماهواره)، <strong>۱۴ درس دوزبانه</strong> و <strong>۳۱ مسئلهٔ المپیاد (۴۹ پرسش با تصحیح خودکار)</strong> یکپارچه شده است.
</p>
<p>
<a href="https://erfanpiran.github.io/Samt/"><strong>اجرای نسخهٔ وب</strong></a>
· <a href="https://github.com/erfanpiran/Samt/releases/latest"><strong>دانلود نسخهٔ ویندوز (v1.1.0)</strong></a>
</p>
</div>

<p align="center">
  <img src="docs/screenshots/samt-11-persian-red-night.png" alt="SAMT 1.1 — رابط فارسی راست‌به‌چپ با حالت دید در شب قرمز نجومی" width="100%" />
</p>

## Author &amp; Contact

Created by **Erfan Piran** (**عرفان پیران**) · Copyright © 2026 Erfan Piran

* GitHub: [github.com/erfanpiran/Samt](https://github.com/erfanpiran/Samt)
* Live Web App: [erfanpiran.github.io/Samt](https://erfanpiran.github.io/Samt/)
* Telegram: [@nightmilitant](https://t.me/nightmilitant)
* Email: [erfanpiran588@gmail.com](mailto:erfanpiran588@gmail.com)

## License

Licensed under the **GNU General Public License v3.0 (GPL-3.0)**. See [LICENSE](LICENSE) for details.
