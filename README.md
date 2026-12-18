<div align="center">
  <img src="docs/app-icon.png" alt="VeloxHUD App Icon" width="108" height="108" />
  <h1>VeloxHUD</h1>
  <p><strong>Minimal, offline-first GPS speedometer &amp; vehicle telemetry cockpit for Android and web.</strong></p>
  <p>
    <a href="https://github.com/kicsirigo/velox-hud/releases/latest">
      <img src="https://img.shields.io/github/v/release/kicsirigo/velox-hud?style=flat-square&color=F59E0B&label=Download%20APK" alt="Download Latest APK" />
    </a>
    <img src="https://img.shields.io/badge/Offline-100%25%20GPS-22C55E?style=flat-square" alt="100% Offline GPS" />
    <img src="https://img.shields.io/badge/Tracking-Zero%20Ads%20%2F%20No%20Accounts-0EA5E9?style=flat-square" alt="Zero Tracking" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-94A3B8?style=flat-square" alt="MIT License" />
    </a>
  </p>
</div>

---

## Screenshots

<div align="center">

| Analog Cockpit (OLED Black) | Digital Cluster | Vehicle Dynamics |
| :---: | :---: | :---: |
| <img src="docs/screenshots/analog-dark.png" alt="Analog OLED Dark" width="240" /> | <img src="docs/screenshots/digital-dark.png" alt="Digital Speedometer" width="240" /> | <img src="docs/screenshots/dynamics-dark.png" alt="G-Force, Inclinometer & Compass" width="240" /> |

| Live Map &amp; Parking Pin | Daylight High-Contrast |
| :---: | :---: |
| <img src="docs/screenshots/live-map.png" alt="Live Map View" width="240" /> | <img src="docs/screenshots/daylight-light.png" alt="Daylight Light Theme" width="240" /> |

**2-Column Landscape Cockpit**

<img src="docs/screenshots/landscape.png" alt="Landscape Speedometer Cockpit" width="620" />

</div>

---

## Highlights

- **Distraction-Free Speed Cockpit:** Zero-scroll portrait and 2-column landscape layout with one-tap **Analog / Digital** switching, 3 dial faces, 3 needle styles, 5 speed scales (`40`–`450`), optional 6-digit rolling odometer, and full-screen immersive mode.
- **Built for Cars, Bikes, Boats &amp; Aviation:** Switch instantly between `km/h`, `mph`, and `knots` with matching distance (`km`, `mi`, `nm`) and altitude (`m`, `ft`) units.
- **True Offline Satellite GPS:** Talks directly to your phone's hardware GPS receiver — works in airplane mode with zero Wi-Fi prompts, zero mobile data, and zero cloud logins.
- **Live Vehicle Dynamics:** Dedicated **Dynamics** screen with a 2D G-Force meter, Roll &amp; Pitch inclinometer (with one-tap zero calibration), and a smooth tilt-compensated hardware compass.
- **OLED Dark, Daylight Light &amp; 10 Cockpit Colors:** True pitch-black `#000000` night mode (with subtle OLED burn-in protection), high-contrast sunlight theme, 10 automotive accent presets, plus a custom color picker to match your dashboard lighting.
- **Speed Alerts &amp; Trip Logging:** Custom speed-limit warnings with chime and visual alert, saved trip history with interactive route replay, one-tap **Pin Car** parking marker, `.gpx` export/import, local JSON backup/restore, and dashboard screenshot sharing.
- **Private by Design:** No accounts, no analytics, no ads. Everything stays on your device.

---

## Download for Android

Grab the latest release from [**GitHub Releases**](https://github.com/kicsirigo/velox-hud/releases/latest):

| File | Description |
| :--- | :--- |
| `velox-hud-vX.Y.Z-release.apk` | Signed production build — recommended for everyday driving (`io.veloxhud.app`) |
| `velox-hud-vX.Y.Z-debug.apk` | Debug build — installs side-by-side without replacing Release (`io.veloxhud.app.debug`) |
| `SHA256SUMS.txt` | SHA-256 checksums for verifying downloaded APKs |

Verify your download before installing:

```bash
sha256sum -c SHA256SUMS.txt
```

---

## Development

```bash
npm ci
npm run dev        # Start local dev server (includes Demo Drive Simulator in Settings)
npm test           # Run unit & component tests
npm run build      # Production web/PWA build
```

To build signed Android APKs locally with Docker:

```bash
./scripts/build-apks.sh v1.0.5
```

---

## License

Released under the [MIT License](LICENSE).
