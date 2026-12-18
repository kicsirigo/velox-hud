<div align="center">
  <img src="docs/app-icon.png" alt="VeloxHUD App Icon" width="108" height="108" />
  <h1>VeloxHUD</h1>
  <p><strong>Minimal, offline-first native Android GPS speedometer &amp; vehicle telemetry cockpit built with Kotlin &amp; Jetpack Compose.</strong></p>
  <p>
    <a href="https://github.com/kicsirigo/velox-hud/releases/latest">
      <img src="https://img.shields.io/github/v/release/kicsirigo/velox-hud?style=flat-square&color=F59E0B&label=Download%20APK" alt="Download Latest APK" />
    </a>
    <img src="https://img.shields.io/badge/Android-Kotlin%20%2B%20Compose-7F52FF?style=flat-square" alt="Native Android Kotlin + Jetpack Compose" />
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

- **60–120 Hz Hardware-Accelerated Speed Cockpit:** Native Jetpack Compose gauges with smooth high-refresh needle motion, zero-scroll portrait and 2-column landscape layouts, one-tap **Analog / Digital** switching, 3 dial faces, 3 needle styles, 5 speed scales (`40`–`450`), optional 6-digit rolling odometer, and true full-screen immersive mode.
- **Built for Cars, Bikes, Boats &amp; Aviation:** Switch instantly between `km/h`, `mph`, and `knots` with matching distance (`km`, `mi`, `nm`) and altitude (`m`, `ft`) units.
- **100% Offline Direct Satellite GPS &amp; Background Recording:** Talks directly to Android's hardware GPS receiver with live satellite tracking and a dedicated background trip-recording service — works in airplane mode with zero Wi-Fi prompts, zero mobile data, and zero cloud logins.
- **Zero-Lag 9-Axis Vehicle Dynamics:** Dedicated **Dynamics** screen powered directly by your phone's hardware sensors — featuring a live 2D G-Force meter, Roll &amp; Pitch inclinometer (with one-tap zero calibration), and a smooth tilt-compensated True North compass.
- **OLED Dark, Daylight Light &amp; 10 Cockpit Colors:** True pitch-black `#000000` night mode (with subtle OLED burn-in protection), high-contrast sunlight theme, 10 automotive accent presets, plus a custom color picker to match your dashboard lighting.
- **Speed Alerts, Live Map &amp; Trip Logging:** Custom speed-limit warnings with chime and visual alert, interactive live map with one-tap **Pin Car** parking marker, saved trip history with route replay, `.gpx` export/import, local JSON backup/restore, and dashboard screenshot sharing.
- **Pure Native &amp; Private by Design:** Zero web runtime, zero Node dependencies, no accounts, no analytics, no ads. Everything stays on your device.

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

Requires Android SDK 35 (or Docker) and JDK 17+:

```bash
./gradlew testDebugUnitTest          # Run unit tests
./scripts/build-apks.sh v2.0.0       # Test, build & verify Debug + Release APKs via Docker
```

---

## License

Released under the [MIT License](LICENSE).
