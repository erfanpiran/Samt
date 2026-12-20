# Security Policy — SAMT (Spherical Astronomy Modeling Toolkit)

## Offline-First Threat Model

SAMT is designed as a strictly offline scientific desktop application with zero cloud dependencies:

* **Content Security Policy:** `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'`.
* **Electron Process Isolation:** Renderer runs with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
* **Zero Telemetry / Zero External Assets:** All ephemeris calculations (`astronomy-engine`), fonts (`Inter`, `Vazirmatn`), icons, quotes, and problem banks are bundled locally. Zero analytics or outbound connections are made at runtime.
* **Explicit External Links:** Only the three allowlisted targets (`https://github.com/erfanpiran/Samt`, `https://t.me/nightmilitant`, and `mailto:erfanpiran588@gmail.com`) are permitted through the preload `openExternal` allowlist on direct user click.

## Verifying Release Binaries (Windows)

Every official release on GitHub includes a `SHA256SUMS.txt` file. Verify your download in PowerShell before running:

```powershell
Get-FileHash .\SAMT-1.0.0-Setup.exe -Algorithm SHA256
```

Compare the output hash against the corresponding line in `SHA256SUMS.txt`. Because SAMT is an independent open-source release without a commercial EV code-signing certificate, Windows SmartScreen may display an "Unknown publisher" warning on first run; you can always verify the hash or build directly from source via `npm run package:win`.

## Reporting a Vulnerability

If you discover a security issue or packaging anomaly, please report it directly to **Erfan Piran** at [erfanpiran588@gmail.com](mailto:erfanpiran588@gmail.com).
