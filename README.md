<div align="center">
  <img src="build/icon.svg" alt="SAMT Astrolabe Emblem" width="84" height="84" />
  <h1>SAMT · سَمت</h1>
  <p><strong>Spherical Astronomy Modeling Toolkit — Interactive 3D Celestial Sphere, Olympiad Proofs, Sundials &amp; Satellite Workbench</strong></p>
  <p><em>ابزار مدل‌سازی نجوم کروی — کره سماوی سه‌بعدی، اثبات‌های اسمارت، ساعت‌های آفتابی، ماهواره‌ها و بانک مسائل المپیاد</em></p>

  <p>
    <a href="https://github.com/erfanpiran/Samt/actions/workflows/ci.yml"><img src="https://github.com/erfanpiran/Samt/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-111111.svg" alt="License: GPL v3" /></a>
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20Electron-111111.svg" alt="Platform" />
    <img src="https://img.shields.io/badge/Offline--First-Zero%20Network%20Calls-111111.svg" alt="Offline-First" />
    <img src="https://img.shields.io/badge/Languages-EN%20%7C%20%D9%81%D8%A7%D8%B1%D8%B3%DB%8C-111111.svg" alt="Bilingual EN/FA" />
  </p>

  <p>
    <a href="https://github.com/erfanpiran/Samt/releases/latest"><strong>Download SAMT v1.0.0 (Windows Installer &amp; Portable)</strong></a>
    · <a href="#features">Features</a>
    · <a href="docs/ARCHITECTURE.md">Architecture</a>
    · <a href="SECURITY.md">Security</a>
    · <a href="#persian-overview">معرفی فارسی</a>
  </p>
</div>

> **SAMT** (*al-samt*, «سَمت») is the classical Persian-Arabic astronomical term behind both *Azimuth* and *Zenith* (*samt al-ra's*). Built for Astronomy Olympiad students, educators, and researchers, SAMT pairs a demand-rendered Three.js celestial sphere with rigorous step-by-step proofs from W. M. Smart's *Textbook on Spherical Astronomy*.

## Features

* **Interactive 3D Celestial Sphere (0% Idle GPU):** Demand-rendered Three.js workbench with `Monochrome`, `Classic`, and `Wireframe` sphere styles, smooth `LineGeometry.instanceCount` procedural arc animations, and true astronomer **Red Night-Vision** mode (`R ≥ 2G` and `R ≥ 2B`).
* **8 Fundamental Teaching Modules & Full Proofs:** Step-by-step derivations of Spherical Trigonometry, the **Polar Triangle** (Smart §11), the *P–Z–X* Astronomical Triangle, Time Zones & Equation of Time (Smart §§27–30), Ecliptic & Horizon Dip, Sundial Conics, Girard's Solid Angle & Precession, and Satellite Orbital Geometry.
* **6-Mode Gnomon & Sundials Workbench:** Conic shadow traces with live eccentricity ($e = \cos\phi / \sin\delta$), Horizontal, Vertical Wall, Polar, Analemmatic ($\tan\gamma = \tan(15h)/\sin\phi$, $z = M\tan\delta\cos\phi$), and Inclined Gnomon modes.
* **Analytical Satellites Module:** Interactive Keplerian orbit visualizer with Ascending/Descending Nodes ($\Omega$), inclination ($i$), perigee/apogee, ECI vector readout, and live topocentric altitude/azimuth.
* **Expanded Earth Map:** 15° Standard Time Zone bands, great-circle shortest path & vertex, satellite ground tracks & visibility footprints, solar terminator + civil/nautical/astronomical twilight, and Qibla/custom bearing tools.
* **Olympiad Problem Bank (24 Verified Problems / 39 Questions):** Bilingual practice problems spanning Intro to IOAA level with hints, numeric verification, and one-click 3D/2D visual verification.
* **Minimal & Super-Minimal Modes + Full Bilingual Parity:** Native English (LTR) and Persian (RTL, `Vazirmatn`) UI, plus a startup quote screen featuring 250 historical scientists.

## Screenshots

| Celestial Sphere & Polar Triangle | Smart Proofs & Formula Reader |
| :---: | :---: |
| ![Dark Celestial Sphere with P-Z-X and Polar Triangle](docs/media/sphere-dark.png) | ![Teaching Panel and Proof Reader](docs/media/teaching-proofs.png) |

| 6-Mode Sundials Workbench | Satellites & Earth Map Time Zones |
| :---: | :---: |
| ![6-Mode Gnomon and Sundials Workbench](docs/media/sundials.png) | ![Earth Map with Time Zones and Satellite Track](docs/media/earth-map.png) |

## Security & Offline Privacy

SAMT is **100% offline-first**. It makes zero external network requests, ships zero telemetry, and bundles all fonts, ephemeris math, and assets locally under a strict Content Security Policy (`default-src 'none'; connect-src 'none'`). See [`SECURITY.md`](SECURITY.md) for the full threat model and SHA-256 verification steps for release binaries.

### Code Signing Policy
Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).
Builds are produced deterministically via GitHub Actions from public source and approved solely by project maintainer Erfan Piran (`@erfanpiran`).

## Development & Verification

```bash
npm install
npm run dev         # Launch Electron app in development mode
npm run verify      # TypeScript + ESLint + dependency-cruiser (0 violations) + Vitest unit tests + production build
npm run test:e2e    # Full Playwright end-to-end renderer suite
npm run package:win # Build Windows NSIS installer and portable executable
```

<h2 id="persian-overview" dir="rtl">معرفی فارسی — سمت (ابزار مدل‌سازی نجوم کروی)</h2>

<div dir="rtl">
<strong>سمت (SAMT)</strong> یک آزمایشگاه دسکتاپ کاملاً آفلاین برای آموزش، شبیه‌سازی سه‌بعدی و حل مسائل المپیاد نجوم کروی است. این نرم‌افزار شامل کره سماوی سه‌بعدی تعاملی (با حالت دید در شب قرمز)، ۸ مبحث بنیادین همراه با اثبات کامل قضایای کتاب <em>نجوم کروی اسمارت</em> (از جمله مثلث قطبی و مناطق زمانی)، کارگاه ۶ حالته شاخص و ساعت‌های آفتابی (از جمله آنالماتیک)، ماژول ماهواره‌ها و بردارهای مداری، نقشه زمین با خطوط زمان و مسیر کوتاه‌ترین کمان، و بانک ۲۴ مسئله تأییدشده المپیاد است.
</div>

## Author & Contact

Created by **Erfan Piran** (**عرفان پیران**) · Copyright © 2026 Erfan Piran

* GitHub: [github.com/erfanpiran/Samt](https://github.com/erfanpiran/Samt)
* Telegram: [@nightmilitant](https://t.me/nightmilitant)
* Email: [erfanpiran588@gmail.com](mailto:erfanpiran588@gmail.com)

## License

Licensed under the **GNU General Public License v3.0 (GPL-3.0)**. See [LICENSE](LICENSE) for details.
