import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Compass,
  Moon,
  Palette,
  Play,
  Square,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  convertDistance,
  convertDistanceToMeters,
  convertSpeed,
  convertSpeedToMs,
  DISTANCE_UNIT_LABELS,
  SPEED_UNIT_LABELS,
} from '../../core/telemetry/units';
import type {
  AccentPresetId,
  AltitudeUnit,
  AppSettings,
  CoordFormat,
  DialFace,
  DistanceUnit,
  DriveScenario,
  FontMode,
  NeedleStyle,
  OrientationLock,
  SpeedScale,
  SpeedUnit,
  TelemetrySnapshot,
  TelemetrySourceKind,
  ThemeMode,
} from '../../core/types';
import { ScreenshotShare } from './ScreenshotShare';

export interface SettingsSheetProps {
  readonly open: boolean;
  readonly settings: AppSettings;
  readonly snapshot?: TelemetrySnapshot;
  readonly sourceKind: TelemetrySourceKind;
  readonly simulatorScenario: DriveScenario;
  readonly isFullscreen?: boolean;
  readonly onToggleFullscreen?: () => void;
  readonly onUpdateSettings: (patch: Partial<AppSettings>) => void;
  readonly onSetOdometerMeters: (meters: number) => void;
  readonly onSetSourceKind: (kind: TelemetrySourceKind, scenario?: DriveScenario) => void;
  readonly onSetSimulatorScenario: (scenario: DriveScenario) => void;
  readonly onClose: () => void;
}

const ACCENT_PRESETS: readonly {
  readonly id: Exclude<AccentPresetId, 'custom'>;
  readonly label: string;
  readonly darkHex: string;
  readonly lightHex: string;
}[] = [
  { id: 'amber', label: 'Porsche Amber', darkHex: '#F59E0B', lightHex: '#B45309' },
  { id: 'crimson', label: 'GT Crimson', darkHex: '#EF4444', lightHex: '#DC2626' },
  { id: 'cyan', label: 'Ice Cyan', darkHex: '#06B6D4', lightHex: '#0E7490' },
  { id: 'alpine', label: 'Alpine Blue', darkHex: '#3B82F6', lightHex: '#1D4ED8' },
  { id: 'emerald', label: 'Emerald Telemetry', darkHex: '#10B981', lightHex: '#047857' },
  { id: 'rally', label: 'Rally Orange', darkHex: '#F97316', lightHex: '#C2410C' },
  { id: 'lime', label: 'Track Lime', darkHex: '#84CC16', lightHex: '#4D7C0F' },
  { id: 'arctic', label: 'Arctic Mono', darkHex: '#E2E8F0', lightHex: '#0F172A' },
  { id: 'cobalt', label: 'Marine Cobalt', darkHex: '#0EA5E9', lightHex: '#0369A1' },
  { id: 'solar', label: 'Solar Yellow', darkHex: '#EAB308', lightHex: '#A16207' },
];

const SPEED_UNITS: readonly { readonly id: SpeedUnit; readonly label: string }[] = [
  { id: 'kmh', label: 'km/h' },
  { id: 'mph', label: 'mph' },
  { id: 'knots', label: 'kn' },
];

const DISTANCE_UNITS: readonly { readonly id: DistanceUnit; readonly label: string }[] = [
  { id: 'km', label: 'km' },
  { id: 'mi', label: 'mi' },
  { id: 'nm', label: 'nm' },
];

const ALTITUDE_UNITS: readonly { readonly id: AltitudeUnit; readonly label: string }[] = [
  { id: 'm', label: 'm' },
  { id: 'ft', label: 'ft' },
];

const COORD_FORMATS: readonly { readonly id: CoordFormat; readonly label: string }[] = [
  { id: 'dd', label: 'DD' },
  { id: 'ddm', label: 'DDM' },
  { id: 'dms', label: 'DMS' },
];

const DIAL_FACES: readonly { readonly id: DialFace; readonly label: string }[] = [
  { id: 'chrono', label: 'Chrono' },
  { id: 'motorsport', label: 'Motorsport' },
  { id: 'minimal', label: 'Minimal' },
];

const NEEDLE_STYLES: readonly { readonly id: NeedleStyle; readonly label: string }[] = [
  { id: 'blade', label: 'Blade' },
  { id: 'neon', label: 'Neon' },
  { id: 'halo', label: 'Halo' },
];

const SPEED_SCALES: readonly SpeedScale[] = [40, 120, 220, 320, 450];

const FONT_MODES: readonly { readonly id: FontMode; readonly label: string }[] = [
  { id: 'sans', label: 'Inter' },
  { id: 'technical', label: 'Mono' },
  { id: 'lcd', label: '7-Seg LCD' },
];

const ORIENTATIONS: readonly { readonly id: OrientationLock; readonly label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'portrait', label: 'Portrait' },
  { id: 'landscape', label: 'Landscape' },
];

const SCENARIOS: readonly { readonly id: DriveScenario; readonly label: string }[] = [
  { id: 'scenic', label: 'Scenic' },
  { id: 'highway', label: 'Highway' },
  { id: 'tunnel_test', label: 'Tunnel DR' },
];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function SettingsSheet({
  open,
  settings,
  snapshot,
  sourceKind,
  simulatorScenario,
  isFullscreen = false,
  onToggleFullscreen,
  onUpdateSettings,
  onSetOdometerMeters,
  onSetSourceKind,
  onSetSimulatorScenario,
  onClose,
}: SettingsSheetProps) {
  const [customHexInput, setCustomHexInput] = useState(settings.customAccentHex);
  const [hexError, setHexError] = useState<string | null>(null);

  const [speedLimitInput, setSpeedLimitInput] = useState(() =>
    settings.speedLimitMs !== null
      ? String(Math.round(convertSpeed(settings.speedLimitMs, settings.speedUnit)))
      : '',
  );

  const [odometerInput, setOdometerInput] = useState(() =>
    String(Math.round(convertDistance(settings.odometerMeters, settings.distanceUnit))),
  );
  const [odometerError, setOdometerError] = useState<string | null>(null);

  useEffect(() => {
    setCustomHexInput(settings.customAccentHex);
  }, [settings.customAccentHex]);

  useEffect(() => {
    setSpeedLimitInput(
      settings.speedLimitMs !== null
        ? String(Math.round(convertSpeed(settings.speedLimitMs, settings.speedUnit)))
        : '',
    );
  }, [settings.speedLimitMs, settings.speedUnit]);

  useEffect(() => {
    setOdometerInput(
      String(Math.round(convertDistance(settings.odometerMeters, settings.distanceUnit))),
    );
    setOdometerError(null);
  }, [settings.odometerMeters, settings.distanceUnit, open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const handleApplyCustomHex = (val: string) => {
    setCustomHexInput(val);
    const normalized = val.trim().startsWith('#') ? val.trim() : `#${val.trim()}`;
    if (HEX_RE.test(normalized)) {
      setHexError(null);
      onUpdateSettings({ accentPreset: 'custom', customAccentHex: normalized.toUpperCase() });
    } else {
      setHexError('Enter a valid 6-digit hex color (e.g. #00E5FF)');
    }
  };

  const handleApplySpeedLimit = () => {
    const trimmed = speedLimitInput.trim();
    if (trimmed === '') {
      onUpdateSettings({ speedLimitMs: null });
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return;
    }
    const ms = convertSpeedToMs(parsed, settings.speedUnit);
    if (ms > 0 && ms <= 200) {
      onUpdateSettings({ speedLimitMs: ms });
    }
  };

  const handleApplyOdometer = () => {
    const trimmed = odometerInput.trim();
    const parsed = Number(trimmed);
    if (trimmed === '' || !Number.isFinite(parsed) || parsed < 0) {
      setOdometerError('Odometer must be a non-negative number.');
      return;
    }
    try {
      const meters = convertDistanceToMeters(parsed, settings.distanceUnit);
      onSetOdometerMeters(meters);
      setOdometerError(null);
    } catch (err) {
      setOdometerError(err instanceof Error ? err.message : 'Invalid odometer value.');
    }
  };

  const setTheme = (theme: ThemeMode) => onUpdateSettings({ theme });
  const isSimActive = sourceKind === 'simulator';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-sheet-title"
      className="fixed inset-0 z-50 flex justify-end"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.72)' }}
    >
      <div
        className="flex h-full w-full max-w-md flex-col overflow-x-hidden p-4 velox-safe-area velox-scroll-y shadow-2xl"
        style={{ backgroundColor: 'var(--bg-canvas)', borderLeft: '1px solid var(--border-subtle)' }}
      >
        {/* Header */}
        <div
          className="sticky top-0 z-10 flex items-center justify-between border-b pb-3"
          style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <Compass size={20} strokeWidth={2} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
            <div>
              <div
                translate="no"
                className="text-xs font-black uppercase tracking-wider leading-none"
                style={{ color: 'var(--color-accent)' }}
              >
                VeloxHUD
              </div>
              <h2
                id="settings-sheet-title"
                className="mt-0.5 text-base font-bold leading-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Cockpit Settings
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="velox-touch-target inline-flex items-center justify-center rounded-xl velox-elevated"
            style={{ color: 'var(--text-primary)' }}
          >
            <X size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-5 pb-8">
          {/* Demo Drive Simulator */}
          <section className="space-y-2.5 rounded-2xl p-3.5 velox-surface">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                  Demo Drive Simulator
                </h3>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Test GNSS, G-force & tunnel dead-reckoning indoors
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSetSourceKind(isSimActive ? 'hardware' : 'simulator', simulatorScenario)
                }
                aria-label={isSimActive ? 'Stop demo drive simulator' : 'Start demo drive simulator'}
                aria-pressed={isSimActive}
                className={`velox-touch-target inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold ${
                  isSimActive ? 'velox-accent-btn' : 'velox-elevated'
                }`}
                style={isSimActive ? undefined : { color: 'var(--text-primary)' }}
              >
                {isSimActive ? (
                  <>
                    <Square size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>Stop Demo</span>
                  </>
                ) : (
                  <>
                    <Play size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>Start Demo</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Simulator scenario">
              {SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => onSetSimulatorScenario(sc.id)}
                  aria-pressed={simulatorScenario === sc.id}
                  className={`velox-touch-target rounded-xl text-xs font-semibold ${
                    simulatorScenario === sc.id ? 'velox-accent-btn' : 'velox-elevated'
                  }`}
                  style={
                    simulatorScenario === sc.id ? undefined : { color: 'var(--text-secondary)' }
                  }
                >
                  {sc.label}
                </button>
              ))}
            </div>
          </section>

          {/* Share Dashboard Screenshot */}
          {snapshot && (
            <section className="flex items-center justify-between gap-3 rounded-2xl p-3.5 velox-surface">
              <div className="min-w-0">
                <h3
                  className="text-xs font-bold uppercase tracking-wider"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Share Screenshot
                </h3>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Export a clean telemetry card PNG
                </p>
              </div>
              <ScreenshotShare snapshot={snapshot} settings={settings} />
            </section>
          )}

          {/* Theme Mode */}
          <section className="space-y-2.5 rounded-2xl p-3.5 velox-surface">
            <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              Theme Mode
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTheme('oled-dark')}
                aria-pressed={settings.theme === 'oled-dark'}
                className={`velox-touch-target inline-flex items-center justify-center gap-2 rounded-xl text-xs font-semibold ${
                  settings.theme === 'oled-dark' ? 'velox-accent-btn' : 'velox-elevated'
                }`}
                style={
                  settings.theme === 'oled-dark' ? undefined : { color: 'var(--text-primary)' }
                }
              >
                <Moon size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>OLED Dark</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('daylight-light')}
                aria-pressed={settings.theme === 'daylight-light'}
                className={`velox-touch-target inline-flex items-center justify-center gap-2 rounded-xl text-xs font-semibold ${
                  settings.theme === 'daylight-light' ? 'velox-accent-btn' : 'velox-elevated'
                }`}
                style={
                  settings.theme === 'daylight-light' ? undefined : { color: 'var(--text-primary)' }
                }
              >
                <Sun size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Daylight Light</span>
              </button>
            </div>
          </section>

          {/* 10 Accent Presets + Custom Hex */}
          <section className="space-y-3 rounded-2xl p-3.5 velox-surface">
            <div className="flex items-center gap-1.5">
              <Palette size={15} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
              <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Cockpit Accent
              </h3>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {ACCENT_PRESETS.map((preset) => {
                const swatch = settings.theme === 'oled-dark' ? preset.darkHex : preset.lightHex;
                const active = settings.accentPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateSettings({ accentPreset: preset.id })}
                    aria-label={`Select ${preset.label} accent`}
                    aria-pressed={active}
                    title={preset.label}
                    className="velox-touch-target flex flex-col items-center justify-center gap-1 rounded-xl border p-1.5"
                    style={{
                      borderColor: active ? swatch : 'var(--border-subtle)',
                      backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                    }}
                  >
                    <span
                      className="h-5 w-5 rounded-full border border-white/20"
                      style={{ backgroundColor: swatch }}
                      aria-hidden="true"
                    />
                    <span className="text-[10px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      {preset.id}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="color"
                aria-label="Pick custom accent color"
                value={HEX_RE.test(settings.customAccentHex) ? settings.customAccentHex : '#F59E0B'}
                onChange={(e) => handleApplyCustomHex(e.target.value)}
                className="h-12 w-12 cursor-pointer rounded-xl border bg-transparent p-1"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
              <input
                type="text"
                aria-label="Custom accent hex value"
                value={customHexInput}
                onChange={(e) => handleApplyCustomHex(e.target.value)}
                placeholder="#F59E0B"
                className="h-12 flex-1 rounded-xl border px-3 font-mono text-sm uppercase velox-elevated"
                style={{ color: 'var(--text-primary)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            {hexError && (
              <p role="alert" className="text-xs" style={{ color: 'var(--status-alert)' }}>
                {hexError}
              </p>
            )}
          </section>

          {/* Units */}
          <section className="space-y-3 rounded-2xl p-3.5 velox-surface">
            <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              Units & Formats
            </h3>

            <div className="space-y-2">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Speed</div>
              <div className="grid grid-cols-3 gap-1.5">
                {SPEED_UNITS.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onUpdateSettings({ speedUnit: u.id })}
                    aria-pressed={settings.speedUnit === u.id}
                    className={`velox-touch-target rounded-xl text-xs font-semibold ${
                      settings.speedUnit === u.id ? 'velox-accent-btn' : 'velox-elevated'
                    }`}
                    style={settings.speedUnit === u.id ? undefined : { color: 'var(--text-primary)' }}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Distance</div>
              <div className="grid grid-cols-3 gap-1.5">
                {DISTANCE_UNITS.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onUpdateSettings({ distanceUnit: u.id })}
                    aria-pressed={settings.distanceUnit === u.id}
                    className={`velox-touch-target rounded-xl text-xs font-semibold ${
                      settings.distanceUnit === u.id ? 'velox-accent-btn' : 'velox-elevated'
                    }`}
                    style={settings.distanceUnit === u.id ? undefined : { color: 'var(--text-primary)' }}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Altitude</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ALTITUDE_UNITS.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => onUpdateSettings({ altitudeUnit: u.id })}
                      aria-pressed={settings.altitudeUnit === u.id}
                      className={`velox-touch-target rounded-xl text-xs font-semibold ${
                        settings.altitudeUnit === u.id ? 'velox-accent-btn' : 'velox-elevated'
                      }`}
                      style={settings.altitudeUnit === u.id ? undefined : { color: 'var(--text-primary)' }}
                    >
                      {u.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Coordinates</div>
                <div className="grid grid-cols-3 gap-1">
                  {COORD_FORMATS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onUpdateSettings({ coordFormat: c.id })}
                      aria-pressed={settings.coordFormat === c.id}
                      className={`velox-touch-target rounded-xl text-[11px] font-semibold ${
                        settings.coordFormat === c.id ? 'velox-accent-btn' : 'velox-elevated'
                      }`}
                      style={settings.coordFormat === c.id ? undefined : { color: 'var(--text-primary)' }}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Dial Face, Needle, Scale & Typography */}
          <section className="space-y-3 rounded-2xl p-3.5 velox-surface">
            <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              Gauge Studio
            </h3>

            <div className="space-y-1.5">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Dial Face</div>
              <div className="grid grid-cols-3 gap-1.5">
                {DIAL_FACES.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onUpdateSettings({ dialFace: f.id })}
                    aria-pressed={settings.dialFace === f.id}
                    className={`velox-touch-target rounded-xl text-xs font-semibold ${
                      settings.dialFace === f.id ? 'velox-accent-btn' : 'velox-elevated'
                    }`}
                    style={settings.dialFace === f.id ? undefined : { color: 'var(--text-primary)' }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Needle Style</div>
              <div className="grid grid-cols-3 gap-1.5">
                {NEEDLE_STYLES.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => onUpdateSettings({ needleStyle: n.id })}
                    aria-pressed={settings.needleStyle === n.id}
                    className={`velox-touch-target rounded-xl text-xs font-semibold ${
                      settings.needleStyle === n.id ? 'velox-accent-btn' : 'velox-elevated'
                    }`}
                    style={settings.needleStyle === n.id ? undefined : { color: 'var(--text-primary)' }}
                  >
                    {n.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Max Scale</div>
              <div className="grid grid-cols-5 gap-1.5">
                {SPEED_SCALES.map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => onUpdateSettings({ speedScale: sc })}
                    aria-pressed={settings.speedScale === sc}
                    className={`velox-touch-target rounded-xl text-xs font-bold velox-tabular ${
                      settings.speedScale === sc ? 'velox-accent-btn' : 'velox-elevated'
                    }`}
                    style={settings.speedScale === sc ? undefined : { color: 'var(--text-primary)' }}
                  >
                    {sc}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Numeral Typography</div>
              <div className="grid grid-cols-3 gap-1.5">
                {FONT_MODES.map((fm) => (
                  <button
                    key={fm.id}
                    type="button"
                    onClick={() => onUpdateSettings({ fontMode: fm.id })}
                    aria-pressed={settings.fontMode === fm.id}
                    className={`velox-touch-target rounded-xl text-xs font-semibold ${
                      settings.fontMode === fm.id ? 'velox-accent-btn' : 'velox-elevated'
                    }`}
                    style={settings.fontMode === fm.id ? undefined : { color: 'var(--text-primary)' }}
                  >
                    {fm.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Speed Limit & Audio Chime */}
          <section className="space-y-3 rounded-2xl p-3.5 velox-surface">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Speed Limit Alert
              </h3>
              <button
                type="button"
                onClick={() => onUpdateSettings({ speedAlertMuted: !settings.speedAlertMuted })}
                aria-label={settings.speedAlertMuted ? 'Unmute overspeed chime' : 'Mute overspeed chime'}
                aria-pressed={settings.speedAlertMuted}
                className="velox-touch-target inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-semibold velox-elevated"
                style={{ color: settings.speedAlertMuted ? 'var(--text-secondary)' : 'var(--color-accent)' }}
              >
                {settings.speedAlertMuted ? (
                  <>
                    <VolumeX size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>Muted</span>
                  </>
                ) : (
                  <>
                    <Volume2 size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>Chime On</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                step={5}
                aria-label={`Speed limit in ${SPEED_UNIT_LABELS[settings.speedUnit]}`}
                placeholder={`Off (${SPEED_UNIT_LABELS[settings.speedUnit]})`}
                value={speedLimitInput}
                onChange={(e) => setSpeedLimitInput(e.target.value)}
                className="h-12 flex-1 rounded-xl border px-3 text-sm velox-tabular velox-elevated"
                style={{ color: 'var(--text-primary)', borderColor: 'var(--border-subtle)' }}
              />
              <button
                type="button"
                onClick={handleApplySpeedLimit}
                className="velox-touch-target rounded-xl px-4 text-xs font-bold velox-accent-btn"
              >
                Apply
              </button>
              {settings.speedLimitMs !== null && (
                <button
                  type="button"
                  onClick={() => {
                    setSpeedLimitInput('');
                    onUpdateSettings({ speedLimitMs: null });
                  }}
                  className="velox-touch-target rounded-xl px-3 text-xs font-semibold velox-elevated"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Clear
                </button>
              )}
            </div>
          </section>

          {/* Ergonomics & Sensor Toggles */}
          <section className="space-y-2.5 rounded-2xl p-3.5 velox-surface">
            <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              Display & Sensors
            </h3>

            {[
              ...(onToggleFullscreen
                ? [
                    {
                      label: 'Immersive Fullscreen (Hide System Bars)',
                      checked: isFullscreen,
                      onToggle: onToggleFullscreen,
                    },
                  ]
                : []),
              {
                label: 'EGM96 Mean Sea Level (MSL) Altitude',
                checked: settings.mslCorrectionEnabled,
                onToggle: () =>
                  onUpdateSettings({ mslCorrectionEnabled: !settings.mslCorrectionEnabled }),
              },
              {
                label: 'OLED Burn-In Pixel Shift (±4px / 60s)',
                checked: settings.oledShiftEnabled,
                onToggle: () => onUpdateSettings({ oledShiftEnabled: !settings.oledShiftEnabled }),
              },
              {
                label: 'Keep Screen Awake',
                checked: settings.keepAwakeEnabled,
                onToggle: () => onUpdateSettings({ keepAwakeEnabled: !settings.keepAwakeEnabled }),
              },
              {
                label: '6-Digit Rolling Odometer on Dial',
                checked: settings.showRollingOdometer,
                onToggle: () =>
                  onUpdateSettings({ showRollingOdometer: !settings.showRollingOdometer }),
              },
            ].map((item) => (
              <label
                key={item.label}
                className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 velox-elevated"
              >
                <span className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                  {item.label}
                </span>
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={item.onToggle}
                  className="h-5 w-5 accent-[var(--color-accent)]"
                />
              </label>
            ))}

            <div className="space-y-1.5 pt-1">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Orientation Lock
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {ORIENTATIONS.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onUpdateSettings({ orientationLock: o.id })}
                    aria-pressed={settings.orientationLock === o.id}
                    className={`velox-touch-target rounded-xl text-xs font-semibold ${
                      settings.orientationLock === o.id ? 'velox-accent-btn' : 'velox-elevated'
                    }`}
                    style={settings.orientationLock === o.id ? undefined : { color: 'var(--text-primary)' }}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Odometer Editor */}
          <section className="space-y-2.5 rounded-2xl p-3.5 velox-surface">
            <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              Total Odometer ({DISTANCE_UNIT_LABELS[settings.distanceUnit]})
            </h3>
            <div className="flex items-center gap-2">
              <input
                type="number"
                aria-label="Odometer reading"
                value={odometerInput}
                onChange={(e) => {
                  setOdometerInput(e.target.value);
                  setOdometerError(null);
                }}
                className="h-12 flex-1 rounded-xl border px-3 text-sm velox-tabular velox-elevated"
                style={{ color: 'var(--text-primary)', borderColor: 'var(--border-subtle)' }}
              />
              <button
                type="button"
                onClick={handleApplyOdometer}
                className="velox-touch-target rounded-xl px-4 text-xs font-bold velox-accent-btn"
              >
                Save ODO
              </button>
            </div>
            {odometerError && (
              <div
                role="alert"
                aria-live="polite"
                className="flex items-center gap-1.5 text-xs font-medium"
                style={{ color: 'var(--status-alert)' }}
              >
                <AlertCircle size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>{odometerError}</span>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
