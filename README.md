# VeloxHUD

**Offline-first GPS Speedometer, Vehicle Dynamics Telemetry Dashboard, Windshield HUD Projector & Trip Logger**

VeloxHUD is a lightweight, zero-tracking mobile telemetry application built with React 19, TypeScript 5.8 (`strict: true`), Vite 6, Tailwind CSS v4, and Capacitor (`@capacitor/android`). Every sensor filter, geodesic calculation, GPX codec, and storage layer runs 100% locally in a pure TypeScript engine (`src/core/`) with zero cloud dependencies.

---

## Features

- **5 Edge-to-Edge Cockpit Views**
  - **Analog Gauge:** Customizable SVG dial with 3 faces (`chrono`, `motorsport`, `minimal`), 3 needle styles (`blade`, `neon`, `halo`), 5 speed scales (`40`, `120`, `220`, `320`, `450`), GPU-composited 60fps needle animation, and an optional 6-digit mechanical rolling odometer.
  - **Digital Gauge:** Oversized tabular-numeral speed readout with Zoom mode and 3 typography modes (`sans` Inter, `technical` JetBrains Mono, and `lcd` 7-segment SVG).
  - **Windshield HUD Mode:** True `#000000` OLED canvas with horizontal mirroring (`scaleX(-1)`) applied exclusively to the projection stage while keeping exit controls accessible.
  - **Live Map:** Lazy-loaded Leaflet OpenStreetMap view with heading cone, active trip polyline, saved parking spot pin with distance-to-car readout, and graceful offline fallback.
  - **Trips & Replay:** Local IndexedDB trip history, interactive route playback scrubber, GPX 1.1 export/import, and full JSON backup/restore.
- **Vehicle Dynamics Instrumentation**
  - **2D G-Force Friction Circle:** Concentric `0.5G` / `1.0G` / `1.5G` rings, fading trail, peak-hold readouts, and one-tap zero calibration.
  - **Roll & Pitch Inclinometer:** Dual-axis horizon and vehicle tilt indicator with arbitrary mounting-angle tare calibration.
  - **Continuous Compass Dial:** Shortest-arc heading interpolation (zero `359° → 1°` spin glitch) with resizable cardinal indicator.
- **Safety, Ergonomics & Display Care**
  - **Overspeed Alert:** Hysteresis-guarded threshold state machine with offline Web Audio dual-tone chime, 4-second cooldown, and one-tap mute.
  - **OLED Burn-In Protection:** Deterministic 16-step `±4px` pixel shift every 60 seconds (automatically paused in Daylight mode and when `prefers-reduced-motion: reduce` is enabled).
  - **Multi-Unit Display:** Internal SI units formatted on display to `km/h`, `mph`, or `knots`; `km`, `mi`, or `nm`; `m` or `ft`.
  - **Built-In Physics Drive Simulator:** Deterministic `scenic`, `highway`, and `tunnel_test` scenarios for indoor testing and verification without GPS hardware.
  - **Screenshot Share:** One-tap Canvas telemetry summary card via Web Share API or PNG download.
  - **Side-by-Side Android APKs:** Release (`io.veloxhud.app`) and Debug (`io.veloxhud.app.debug`) install cleanly side by side on the same Android device.
  - **Pure Offline Hardware GPS (Android):** Android builds use `DirectGnssPlugin` (`LocationManager.GPS_PROVIDER` + `GnssStatus`) for direct satellite GPS fixes without Google Play Services or Wi-Fi location prompts.

---

## Screenshots

| Analog Cockpit (OLED Dark) | Digital Speedometer | Dynamics (G-Force & Inclination) |
| :---: | :---: | :---: |
| ![Analog Cockpit OLED Dark](docs/screenshots/analog-dark.png) | ![Digital Speedometer OLED Dark](docs/screenshots/digital-dark.png) | ![Dynamics G-Force and Inclinometer](docs/screenshots/dynamics-dark.png) |

| Windshield HUD (Mirrored) | Live Map & Locate Me | Daylight High-Contrast | Landscape Cluster |
| :---: | :---: | :---: | :---: |
| ![Windshield HUD Mirrored](docs/screenshots/hud-mode.png) | ![Live Map View](docs/screenshots/live-map.png) | ![Daylight High-Contrast Theme](docs/screenshots/daylight-light.png) | ![Landscape Cockpit Cluster](docs/screenshots/landscape.png) |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Providers["Telemetry Input Providers (DI)"]
        WebGeo["Web GNSS + IMU<br/>(Geolocation + DeviceMotion)"]
        CapBridge["Capacitor Native Bridge<br/>(Background GNSS + WakeLock)"]
        Sim["Drive Simulator<br/>(Physics + Tunnel Demo)"]
        Replay["Trip Replay Engine<br/>(IndexedDB Trackpoints)"]
    end

    subgraph Core["src/core/ (Pure TypeScript, Zero DOM)"]
        Filter["Speed & Drift Gate<br/>(Accuracy + Doppler Priority)"]
        EKF["1D Velocity EKF<br/>(GNSS + IMU Dead Reckoning)"]
        IMU["IMU Processor<br/>(Gravity LPF + Tare + Roll/Pitch)"]
        Geo["Vincenty / Haversine<br/>+ EGM96 MSL Correction"]
        Stats["Trip Accumulator<br/>+ Odometer + Speed Alert"]
        Codec["GPX 1.1 & Backup Codec<br/>(XXE & Proto-Pollution Safe)"]
    end

    subgraph Storage["Local Persistence"]
        IDB[("IndexedDB<br/>Trips, Points, Parking")]
        LS[("localStorage v1<br/>Theme, Units, Calibration")]
    end

    subgraph UI["React 19 Compound Views"]
        Ctx["TelemetryContext<br/>{ state, actions, meta }"]
        RAF["60fps rAF Ref Loop<br/>(Needle, G-Dot, Horizon)"]
        Views["Analog | Digital | HUD | Map | Trips"]
    end

    WebGeo --> Filter
    CapBridge --> Filter
    Sim --> Filter
    WebGeo --> IMU
    Sim --> IMU

    Filter --> EKF
    IMU --> EKF
    Geo --> Filter
    EKF --> Stats
    IMU --> Stats
    Stats --> IDB
    Replay --> Ctx
    Stats --> Ctx
    Stats --> RAF
    Codec <--> IDB
    LS <--> Ctx
    Ctx --> Views
    RAF --> Views
```

All internal physics and persistence run in canonical **SI units** (`m/s`, `m`, `degrees`, `m/s²`, Unix `ms`). Display unit conversion happens strictly at the UI boundary.

---

## Telemetry & Sensor Fusion Math

### 1. GNSS Drift Gate, Doppler Priority & 1D Velocity EKF
Stationary mobile GNSS receivers exhibit 3–8 m position drift per fix. VeloxHUD eliminates ghost speed and phantom odometer accumulation in four stages:
1. **Accuracy Gate:** Fixes with `accuracyMeters > 25` (or non-finite values) are rejected. Signal quality is classified as `locked` (`≤ 15 m`) or `weak` (`15–25 m`).
2. **Stationary Deadband:** When Doppler velocity is unavailable (`null`), displacements smaller than `max(2.5 m, 0.5 × accuracy)` with delta speed `< 0.7 m/s` clamp raw velocity to `0 m/s`.
3. **Doppler Priority:** Valid hardware Doppler speed (`fix.dopplerSpeedMs >= 0`) is fused with tight measurement variance `R = 0.09`; fallback geodesic velocity (`vincentyDistance / dt`) uses `R = 0.64`.
4. **1D Velocity EKF & Tunnel Dead Reckoning:**
   - **IMU Predict** (with `dt` clamped to `[0.005, 0.25] s` to prevent tab-sleep spikes):
     $$v_{\text{pred}} = \max(0,\, v + a_{\text{long}} \cdot \Delta t), \qquad P_{\text{pred}} = P + Q \cdot \Delta t$$
   - **GNSS Update:**
     $$K = \frac{P_{\text{pred}}}{P_{\text{pred}} + R}, \qquad v = \max\big(0,\, v_{\text{pred}} + K (z - v_{\text{pred}})\big), \qquad P = (1 - K)\, P_{\text{pred}}$$
   - **Tunnel Dead Reckoning:** When GNSS age is `2.5 s < age ≤ 15 s`, status transitions to `dead_reckoning` and IMU prediction continues with exponential velocity damping ($v \leftarrow v \cdot e^{-0.08 \Delta t}$) to curb accelerometer bias drift. Beyond `15 s`, status becomes `lost` and speed decays to `0 m/s`.

### 2. IMU Gravity Separation, Mounting Tare & Complementary Roll/Pitch
Phones mounted in dashboards sit at arbitrary angles and raw `accelerationIncludingGravity` always contains `1.0 G` of Earth gravity:
- **Frame-Rate-Independent Gravity LPF** ($\tau = 0.4\text{ s}$):
  $$\alpha = \frac{\tau}{\tau + \Delta t}, \qquad \mathbf{g}_t = \alpha \mathbf{g}_{t-1} + (1 - \alpha)\,\mathbf{a}_{\text{raw}}, \qquad \mathbf{a}_{\text{lin}} = \mathbf{a}_{\text{raw}} - \mathbf{g}_t$$
  Linear acceleration is normalized by $9.80665\text{ m/s}^2$ for G-force display.
- **Mounting Tare Calibration:** Tapping **Calibrate Zero** while stationary and level captures the unit gravity vector, storing roll/pitch zero offsets and a 2D horizontal projection basis so longitudinal and lateral G align with vehicle axes regardless of phone tilt.
- **Complementary Roll/Pitch Filter:**
  $$\theta_{\text{roll}} = 0.96\,(\theta_{\text{roll}} + \omega_x \Delta t) + 0.04\,\theta_{\text{accel,roll}}$$
  $$\theta_{\text{pitch}} = 0.96\,(\theta_{\text{pitch}} + \omega_y \Delta t) + 0.04\,\theta_{\text{accel,pitch}}$$

### 3. Geodesic Distance & Embedded EGM96 MSL Altitude Correction
- **Vincenty WGS-84 Inverse + Haversine Fallback:** Computes millimeter-accurate surface distance on WGS-84 ($a = 6\,378\,137\text{ m}$, $f = 1/298.257223563$), guarding coincident points and falling back cleanly to Haversine ($R = 6\,371\,008.8\text{ m}$) if antipodal iteration reaches 200 steps.
- **Offline EGM96 Geoid Undulation:** Browser and mobile GNSS APIs report WGS-84 ellipsoidal height, which diverges from Mean Sea Level (orthometric height) by `-106 m` to `+85 m` globally. VeloxHUD embeds a compact `15° × 15°` (`13 × 25` grid, `< 1.5 KB`) EGM96 undulation table with bilinear interpolation and longitude wrap-around:
  $$H_{\text{MSL}} = H_{\text{ellipsoid}} - N(\phi, \lambda)$$

### 4. Shortest-Arc Heading & Overspeed Hysteresis
- **Continuous Heading:** Tracks an unbounded cumulative angle using `delta = ((target - current + 540) % 360) - 180` so crossing North (`355° → 5°`) always rotates `+10°` instead of spinning backwards `350°`.
- **Overspeed Hysteresis:** Alert latches at `speedMs >= limitMs` and clears only when `speedMs <= max(0, limitMs - 0.5556)` (`2 km/h` hysteresis band), with a `4000 ms` Web Audio chime cooldown.

---

## Design System & Themes

### 2 Base Theme Modes

| Token | OLED Pitch Black (`oled-dark`, Default) | Daylight High-Contrast (`daylight-light`) |
|---|---|---|
| `--bg-canvas` | `#000000` (true OLED off-pixel) | `#F8FAFC` |
| `--bg-surface` | `#0A0A0D` | `#FFFFFF` |
| `--bg-elevated` | `#14141A` | `#EEF2F6` |
| `--border-subtle` | `#27272F` | `#CBD5E1` |
| `--text-primary` | `#F8FAFC` | `#09090B` |
| `--text-secondary` | `#A1A1AA` | `#475569` |
| `--status-alert` | `#EF4444` | `#DC2626` |
| `--status-lock` | `#22C55E` | `#15803D` |
| `--status-warn` | `#F59E0B` | `#B45309` |

### 10 Curated Cockpit Accent Presets + Custom Picker

| # | Preset ID | Label | Dark Hex | Light Hex |
|---|---|---|---|---|
| 1 | `amber` | Porsche Amber *(Default)* | `#F59E0B` | `#B45309` |
| 2 | `crimson` | GT Crimson | `#EF4444` | `#DC2626` |
| 3 | `cyan` | Ice Cyan | `#06B6D4` | `#0E7490` |
| 4 | `alpine` | Alpine Blue | `#3B82F6` | `#1D4ED8` |
| 5 | `emerald` | Emerald Telemetry | `#10B981` | `#047857` |
| 6 | `rally` | Rally Orange | `#F97316` | `#C2410C` |
| 7 | `lime` | Track Lime | `#84CC16` | `#4D7C0F` |
| 8 | `arctic` | Arctic Mono | `#E2E8F0` | `#0F172A` |
| 9 | `cobalt` | Marine Cobalt | `#0EA5E9` | `#0369A1` |
| 10 | `solar` | Solar Yellow | `#EAB308` | `#A16207` |
| + | `custom` | Custom Hex (`#RRGGBB`) | User-chosen | User-chosen |

Custom hex inputs are strictly validated against `/^#[0-9a-fA-F]{6}$/` and automatically compute WCAG relative luminance to select `#000000` or `#FFFFFF` for `--color-on-accent` (≥ 4.5:1 button contrast). All fonts (`@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`) and monochrome `lucide-react` icons are bundled offline.

---

## Privacy, Security & Offline Guarantees

- **Zero Tracking, Zero Accounts, Zero Ads:** No analytics SDKs, no crash reporters, no telemetry uploads, and no remote font requests.
- **100% Offline Core:** Service Worker precaching (`vite-plugin-pwa`) and bundled Capacitor Android assets ensure speedometer, IMU, HUD, audio alerts, and IndexedDB trip logging work in airplane mode. The only optional network request is OpenStreetMap map tiles (`https://*.tile.openstreetmap.org`) when viewing the Live Map or Replay online.
- **Strict Content Security Policy & HTTPS-Only:** `index.html` enforces a strict CSP (`'self'` scripts/styles/fonts), and Android sets `android:usesCleartextTraffic="false"`.
- **Hardened File Parsers:**
  - **GPX 1.1 Parser:** Rejects files `> 10 MB`, blocks `<!DOCTYPE`, `<!ENTITY`, `SYSTEM`, and `PUBLIC` declarations prior to XML parsing (XXE protection), and bounds-checks all coordinates (`lat ∈ [-90, 90]`, `lon ∈ [-180, 180]`).
  - **GPX 1.1 Serializer:** Central `escapeXml()` escaping on all metadata fields and strict finite-number filtering.
  - **JSON Backup Validator:** Rejects payloads `> 25 MB`, strips/rejects `__proto__`, `constructor`, and `prototype` keys recursively, and validates `schemaVersion === 1` before touching IndexedDB.

---

## Android APK Installation & Verification

Every GitHub Release publishes both Android APKs along with per-file SHA-256 checksums and a combined `SHA256SUMS.txt`:

- `velox-hud-vX.Y.Z-release.apk` (`io.veloxhud.app`) — R8-minified and signed for daily use.
- `velox-hud-vX.Y.Z-release.apk.sha256`
- `velox-hud-vX.Y.Z-debug.apk` (`io.veloxhud.app.debug`) — Debuggable build that installs side-by-side with Release without overwriting data.
- `velox-hud-vX.Y.Z-debug.apk.sha256`
- `SHA256SUMS.txt`

### 1. Verify File Integrity (SHA-256)
Download the APK(s) and `SHA256SUMS.txt` into the same directory, then verify:

```bash
sha256sum -c SHA256SUMS.txt
```

Or verify an individual APK against its `.sha256` file:

```bash
sha256sum -c velox-hud-v1.0.1-release.apk.sha256
sha256sum -c velox-hud-v1.0.1-debug.apk.sha256
```

### 2. Verify APK Signature & Certificate Fingerprint
Using Android SDK `apksigner`, confirm the signature chain and compare the `Signer #1 certificate SHA-256 digest` against the fingerprint published in the GitHub Release notes:

```bash
apksigner verify --verbose --print-certs velox-hud-v1.0.1-release.apk
apksigner verify --verbose --print-certs velox-hud-v1.0.1-debug.apk
```

### 3. Install on Android
- **Via ADB (USB Debugging):**
  ```bash
  adb install -r velox-hud-v1.0.1-release.apk
  # Optional side-by-side debug build:
  adb install -r velox-hud-v1.0.1-debug.apk
  ```
- **Direct on Device:** Transfer the verified `.apk` to your phone, open it in your file manager, and allow installation from your browser/file manager when prompted. Grant **Precise Location** (and **Allow all the time** for background trip logging).

---

## Local Development, Testing & Docker APK Build

### Prerequisites
- Node.js 22+ and npm
- Docker (for reproducible Android SDK 35 APK builds without installing the Android SDK on your host)

### Web Development & Vitest Suite

```bash
# Install dependencies
npm ci

# Start local Vite dev server
npm run dev

# Strict TypeScript check
npx tsc --noEmit

# Run full Vitest unit & component test suite
npx vitest run

# Run tests with coverage report
npm run test:coverage

# Production web / PWA build
npm run build

# Dependency vulnerability audit
npm audit --audit-level=high
```

### Reproducible Android APK Build via Docker

Generate a release keystore **outside the repository** (never commit `.jks` or `.keystore` files):

```bash
mkdir -p ~/.config/velox-hud-signing
keytool -genkeypair -v \
  -storetype PKCS12 \
  -keystore ~/.config/velox-hud-signing/velox-release.jks \
  -alias veloxhud \
  -keyalg RSA -keysize 4096 -validity 10000
chmod 600 ~/.config/velox-hud-signing/velox-release.jks
```

Export signing environment variables and run `scripts/build-apks.sh` (optional version argument defaults to `v1.0.0`):

```bash
export VELOX_KEYSTORE_PATH="$HOME/.config/velox-hud-signing/velox-release.jks"
export VELOX_KEYSTORE_PASSWORD="your-keystore-password"
export VELOX_KEY_ALIAS="veloxhud"
export VELOX_KEY_PASSWORD="your-key-password"

./scripts/build-apks.sh v1.0.1
```

`scripts/build-apks.sh` builds the web bundle, syncs Capacitor Android, compiles both Debug and Release APKs inside `ghcr.io/cirruslabs/android-sdk:35`, writes all artifacts and SHA-256 checksums into `dist-apk/`, verifies `sha256sum -c SHA256SUMS.txt`, and runs `apksigner verify --verbose --print-certs` on both APKs.

---

## License

VeloxHUD is released under the [MIT License](./LICENSE) (Copyright © 2026 VeloxHUD Contributors).
