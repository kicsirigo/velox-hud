import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  FlipHorizontal2,
  Gauge,
  History,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Sliders,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import { bearingToCardinal } from '../core/geo/distance';
import {
  DISTANCE_UNIT_LABELS,
  formatAltitude,
  formatDistance,
  formatSpeed,
  SPEED_UNIT_LABELS,
} from '../core/telemetry/units';
import type { CardinalSize, DashboardView } from '../core/types';
import { useOledShift } from '../hooks/useOledShift';
import { useScreenErgonomics } from '../hooks/useScreenErgonomics';
import { SignalBadge } from './common/SignalBadge';
import { SettingsSheet } from './controls/SettingsSheet';
import { AnalogGauge } from './gauges/AnalogGauge';
import { CompassDial } from './gauges/CompassDial';
import { DigitalGauge } from './gauges/DigitalGauge';
import { GForceMeter } from './gauges/GForceMeter';
import { HudView } from './gauges/HudView';
import { Inclinometer } from './gauges/Inclinometer';
import { TelemetryTiles } from './gauges/TelemetryTiles';
import { TripReplayModal } from './trips/TripReplayModal';
import { TripsPanel } from './trips/TripsPanel';

const LazyLiveMapView = lazy(() => import('./map/LiveMapView'));

const NAV_ITEMS: readonly {
  readonly id: DashboardView;
  readonly label: string;
  readonly icon: typeof Gauge;
}[] = [
  { id: 'speed', label: 'Speed', icon: Gauge },
  { id: 'hud', label: 'HUD', icon: FlipHorizontal2 },
  { id: 'dynamics', label: 'Dynamics', icon: Activity },
  { id: 'map', label: 'Map', icon: MapIcon },
  { id: 'trips', label: 'Trips', icon: History },
];

const COMPASS_SIZES: readonly CardinalSize[] = ['sm', 'md', 'lg'];

function formatRecTimer(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function DashboardShell() {
  const { state, actions, meta } = useTelemetry();
  const {
    snapshot,
    settings,
    sourceKind,
    simulatorScenario,
    trips,
    parkingSpot,
    liveTrackPoints,
    sourceError,
    permissionState,
    replayTrip,
    replayPoints,
  } = state;

  const [settingsOpen, setSettingsOpen] = useState(false);

  const oledOffset = useOledShift(settings.oledShiftEnabled, settings.theme);
  const { isFullscreen, setFullscreen, toggleFullscreen } = useScreenErgonomics(
    settings.keepAwakeEnabled,
    settings.orientationLock,
  );
  const hudPrevFullscreenRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (settings.activeView === 'hud') {
      if (hudPrevFullscreenRef.current === null) {
        hudPrevFullscreenRef.current = isFullscreen;
        if (!isFullscreen) {
          void setFullscreen(true);
        }
      }
    } else if (hudPrevFullscreenRef.current !== null) {
      const prev = hudPrevFullscreenRef.current;
      hudPrevFullscreenRef.current = null;
      if (!prev) {
        void setFullscreen(false);
      }
    }
  }, [settings.activeView, isFullscreen, setFullscreen]);

  const isSim = sourceKind === 'simulator';
  const speedUnitLabel = SPEED_UNIT_LABELS[settings.speedUnit];
  const distUnitLabel = DISTANCE_UNIT_LABELS[settings.distanceUnit];

  const tripValueText = `${formatDistance(snapshot.tripDistanceMeters, settings.distanceUnit, 2)} ${distUnitLabel}`;
  const maxSpeedText = `${formatSpeed(snapshot.maxSpeedMs, settings.speedUnit, 0)} ${speedUnitLabel}`;
  const avgSpeedText = `${formatSpeed(snapshot.movingAvgSpeedMs, settings.speedUnit, 0)}`;
  const headingDegRounded = Math.round(((snapshot.headingDeg % 360) + 360) % 360) % 360;
  const headingText = `${String(headingDegRounded).padStart(3, '0')}° ${bearingToCardinal(headingDegRounded, 8)}`;

  const altitudeMeters = settings.mslCorrectionEnabled
    ? snapshot.altitudeMslMeters
    : snapshot.altitudeEllipsoidalMeters;
  const altitudeText =
    altitudeMeters !== null && Number.isFinite(altitudeMeters)
      ? formatAltitude(altitudeMeters, settings.altitudeUnit)
      : '—';

  const cycleCompassSize = () => {
    const idx = COMPASS_SIZES.indexOf(settings.compassSize);
    const next = COMPASS_SIZES[(idx + 1) % COMPASS_SIZES.length] ?? 'md';
    actions.updateSettings({ compassSize: next });
  };

  if (settings.activeView === 'hud') {
    return (
      <HudView
        speedMs={snapshot.speedMs}
        speedUnit={settings.speedUnit}
        speedScale={settings.speedScale}
        distanceUnit={settings.distanceUnit}
        tripDistanceMeters={snapshot.tripDistanceMeters}
        headingDeg={snapshot.headingDeg}
        fontMode={settings.fontMode}
        isOverspeed={snapshot.isOverspeed}
        onExitHud={() => actions.setActiveView('speed')}
      />
    );
  }

  const isZeroScrollView = settings.activeView === 'speed' || settings.activeView === 'map';

  return (
    <div
      className="h-[100dvh] w-full max-w-full overflow-hidden"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      <div
        className="flex h-full w-full min-w-0 flex-col overflow-hidden velox-safe-area velox-oled-shift"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          color: 'var(--text-primary)',
          transform: `translate3d(${oledOffset.x}px, ${oledOffset.y}px, 0)`,
        }}
      >
        {/* Minimal Cockpit Top Bar */}
        <header
          className="flex shrink-0 items-center justify-between gap-1.5 border-b px-2 py-1.5 sm:gap-2 sm:px-4"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          {/* Left: Signal Status Pill */}
          <div className="flex shrink-0 items-center">
            <SignalBadge
              signalState={snapshot.signalState}
              accuracyMeters={snapshot.accuracyMeters}
              isSimulated={isSim}
              satellitesUsed={snapshot.satellitesUsed}
              satellitesVisible={snapshot.satellitesVisible}
            />
          </div>

          {/* Center (Speed View Only): Compact Analog | Digital Segmented Pill */}
          {settings.activeView === 'speed' && (
            <div
              role="group"
              aria-label="Speedometer display mode"
              className="inline-flex shrink-0 items-center rounded-full p-0.5 velox-elevated"
            >
              <button
                type="button"
                onClick={() => actions.setSpeedDisplayMode('analog')}
                aria-pressed={settings.speedDisplayMode === 'analog'}
                className={`min-h-[34px] rounded-full px-2 text-[11px] font-semibold transition-colors sm:px-3 sm:text-xs ${
                  settings.speedDisplayMode === 'analog' ? 'velox-accent-btn' : ''
                }`}
                style={
                  settings.speedDisplayMode === 'analog'
                    ? undefined
                    : { color: 'var(--text-secondary)' }
                }
              >
                Analog
              </button>
              <button
                type="button"
                onClick={() => actions.setSpeedDisplayMode('digital')}
                aria-pressed={settings.speedDisplayMode === 'digital'}
                className={`min-h-[34px] rounded-full px-2 text-[11px] font-semibold transition-colors sm:px-3 sm:text-xs ${
                  settings.speedDisplayMode === 'digital' ? 'velox-accent-btn' : ''
                }`}
                style={
                  settings.speedDisplayMode === 'digital'
                    ? undefined
                    : { color: 'var(--text-secondary)' }
                }
              >
                Digital
              </button>
            </div>
          )}

          {/* Right: REC Pill + Fullscreen Button + Settings Button */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (snapshot.isRecording) {
                  void actions.stopRecording();
                } else {
                  actions.startRecording();
                }
              }}
              aria-label={snapshot.isRecording ? 'Stop trip recording' : 'Start trip recording'}
              aria-pressed={snapshot.isRecording}
              className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-full px-2 text-[11px] font-bold sm:gap-1.5 sm:px-2.5 sm:text-xs velox-elevated velox-tabular"
              style={{
                color: snapshot.isRecording ? 'var(--status-alert)' : 'var(--text-primary)',
                borderColor: snapshot.isRecording ? 'var(--status-alert)' : undefined,
              }}
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full shrink-0"
                style={{
                  backgroundColor: snapshot.isRecording
                    ? 'var(--status-alert)'
                    : 'var(--text-secondary)',
                }}
              />
              <span>{snapshot.isRecording ? formatRecTimer(snapshot.elapsedMs) : 'REC'}</span>
            </button>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              aria-pressed={isFullscreen}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl sm:min-h-[48px] sm:min-w-[48px] velox-elevated"
              style={{
                color: isFullscreen ? 'var(--color-accent)' : 'var(--text-primary)',
                borderColor: isFullscreen ? 'var(--color-accent)' : undefined,
              }}
            >
              {isFullscreen ? (
                <Minimize2 size={17} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Maximize2 size={17} strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open cockpit settings"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl sm:min-h-[48px] sm:min-w-[48px] velox-elevated"
              style={{ color: 'var(--text-primary)' }}
            >
              <Sliders size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Overspeed Alert Banner */}
        {snapshot.isOverspeed && settings.speedLimitMs !== null && (
          <div
            role="alert"
            aria-live="polite"
            className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2 text-xs font-bold velox-overspeed-banner"
            style={{
              backgroundColor: 'var(--status-alert-bg)',
              borderColor: 'var(--status-alert)',
              color: 'var(--status-alert)',
            }}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
              <span className="uppercase tracking-wider velox-tabular">
                Speed Limit Exceeded ({formatSpeed(settings.speedLimitMs, settings.speedUnit, 0)}{' '}
                {speedUnitLabel})
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                actions.updateSettings({ speedAlertMuted: !settings.speedAlertMuted })
              }
              aria-label={settings.speedAlertMuted ? 'Unmute overspeed chime' : 'Mute overspeed chime'}
              className="velox-touch-target inline-flex items-center justify-center rounded-lg px-2"
              style={{ color: 'var(--status-alert)' }}
            >
              {settings.speedAlertMuted ? (
                <VolumeX size={16} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Volume2 size={16} strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        )}

        {/* Hardware Source Notice */}
        {sourceError && !isSim && (
          <div
            role="status"
            aria-live="polite"
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <span>{sourceError}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void actions.requestSensorPermissions()}
                className="velox-touch-target rounded-lg px-3 text-xs font-semibold velox-surface"
                style={{ color: 'var(--text-primary)' }}
              >
                Enable Sensors
              </button>
              <button
                type="button"
                onClick={() => actions.setSourceKind('simulator', simulatorScenario)}
                className="velox-touch-target rounded-lg px-3 text-xs font-semibold velox-accent-btn"
              >
                Try Demo Drive
              </button>
            </div>
          </div>
        )}

        {/* Main Cockpit Stage */}
        <main
          className={`mx-auto flex w-full min-w-0 max-w-4xl flex-1 min-h-0 flex-col overflow-x-hidden px-3 py-2 ${
            isZeroScrollView ? 'overflow-hidden' : 'velox-scroll-y py-3'
          }`}
        >
          {/* SPEED VIEW (Zero-Scroll Portrait & 2-Column Landscape Cockpit) */}
          {settings.activeView === 'speed' && (
            <div data-testid="speed-cockpit" className="velox-speed-cockpit">
              {/* Hero Speedometer */}
              <div className="velox-analog-stage flex h-full w-full min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden">
                {settings.speedDisplayMode === 'analog' ? (
                  <AnalogGauge
                    speedMs={snapshot.speedMs}
                    speedUnit={settings.speedUnit}
                    speedScale={settings.speedScale}
                    dialFace={settings.dialFace}
                    needleStyle={settings.needleStyle}
                    fontMode={settings.fontMode}
                    speedLimitMs={settings.speedLimitMs}
                    isOverspeed={snapshot.isOverspeed}
                    showRollingOdometer={settings.showRollingOdometer}
                    odometerMeters={snapshot.odometerMeters}
                    distanceUnit={settings.distanceUnit}
                    liveRef={meta.liveRef}
                  />
                ) : (
                  <div className="w-full max-w-md">
                    <DigitalGauge
                      speedMs={snapshot.speedMs}
                      speedUnit={settings.speedUnit}
                      speedScale={settings.speedScale}
                      fontMode={settings.fontMode}
                      zoomMode={settings.digitalZoomMode}
                      isOverspeed={snapshot.isOverspeed}
                      onToggleZoom={() =>
                        actions.updateSettings({ digitalZoomMode: !settings.digitalZoomMode })
                      }
                    />
                  </div>
                )}
              </div>

              {/* Portrait: Quiet Hairline 3-Stat Strip */}
              <div
                aria-label="Primary trip metrics"
                className="velox-speed-stats-portrait w-full shrink-0 grid-cols-3 border-t pt-3 pb-1 text-center velox-tabular"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="px-1">
                  <div
                    className="text-[10px] font-semibold uppercase tracking-[0.14em]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Trip
                  </div>
                  <div
                    className="mt-1 text-sm font-bold sm:text-base"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {tripValueText}
                  </div>
                </div>
                <div className="px-1">
                  <div
                    className="text-[10px] font-semibold uppercase tracking-[0.14em]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Max
                  </div>
                  <div
                    className="mt-1 text-sm font-bold sm:text-base"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {maxSpeedText}
                  </div>
                </div>
                <div className="px-1">
                  <div
                    className="text-[10px] font-semibold uppercase tracking-[0.14em]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    HDG
                  </div>
                  <div
                    className="mt-1 text-sm font-bold sm:text-base"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {headingText}
                  </div>
                </div>
              </div>

              {/* Landscape: Clean 4-Row Hairline Stat Column */}
              <div
                aria-label="Landscape trip metrics"
                className="velox-speed-stats-landscape w-full flex-col justify-center velox-tabular"
              >
                {[
                  { label: 'TRIP', value: tripValueText },
                  {
                    label: 'MAX / AVG',
                    value: `${formatSpeed(snapshot.maxSpeedMs, settings.speedUnit, 0)} / ${avgSpeedText} ${speedUnitLabel}`,
                  },
                  { label: 'HEADING', value: headingText },
                  {
                    label: settings.mslCorrectionEnabled ? 'ALTITUDE (MSL)' : 'ALTITUDE',
                    value: altitudeText,
                  },
                ].map((row, idx) => (
                  <div
                    key={row.label}
                    className={`flex items-baseline justify-between gap-3 py-1.5 sm:py-2.5 ${
                      idx > 0 ? 'border-t' : ''
                    }`}
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <span
                      className="text-[11px] font-semibold uppercase tracking-[0.14em]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {row.label}
                    </span>
                    <span
                      className="text-base font-bold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* DYNAMICS VIEW (Vehicle Telemetry & Sensors) */}
          {settings.activeView === 'dynamics' && (
            <div data-testid="dynamics-view" className="flex min-w-0 flex-col gap-3 pb-2">
              <div className="grid grid-cols-2 gap-2.5">
                <GForceMeter
                  imu={snapshot.imu}
                  liveRef={meta.liveRef}
                  onCalibrate={actions.calibrateImu}
                  onResetPeak={actions.resetPeakG}
                />
                <Inclinometer
                  imu={snapshot.imu}
                  liveRef={meta.liveRef}
                  onCalibrate={actions.calibrateImu}
                />
              </div>
              <CompassDial
                headingDeg={snapshot.headingDeg}
                cumulativeHeadingDeg={snapshot.cumulativeHeadingDeg}
                size={settings.compassSize}
                liveRef={meta.liveRef}
                onCycleSize={cycleCompassSize}
              />
              <TelemetryTiles
                snapshot={snapshot}
                speedUnit={settings.speedUnit}
                distanceUnit={settings.distanceUnit}
                altitudeUnit={settings.altitudeUnit}
                coordFormat={settings.coordFormat}
                mslCorrectionEnabled={settings.mslCorrectionEnabled}
              />
            </div>
          )}

          {/* MAP VIEW (Full-Bleed Navigation & Parking) */}
          {settings.activeView === 'map' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <Suspense
                fallback={
                  <div
                    className="flex flex-1 items-center justify-center rounded-2xl p-8 text-sm velox-surface"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Loading map engine...
                  </div>
                }
              >
                <LazyLiveMapView
                  latitude={snapshot.latitude}
                  longitude={snapshot.longitude}
                  accuracyMeters={snapshot.accuracyMeters}
                  headingDeg={snapshot.headingDeg}
                  signalState={snapshot.signalState}
                  permissionState={permissionState}
                  sourceError={sourceError}
                  isSimulated={isSim}
                  trackPoints={liveTrackPoints}
                  parkingSpot={parkingSpot}
                  distanceUnit={settings.distanceUnit}
                  onLocateMe={actions.locateNow}
                  onSaveParking={() => actions.saveParkingSpot()}
                  onClearParking={actions.clearParkingSpot}
                />
              </Suspense>
            </div>
          )}

          {/* TRIPS VIEW */}
          {settings.activeView === 'trips' && (
            <TripsPanel
              trips={trips}
              parkingSpot={parkingSpot}
              speedUnit={settings.speedUnit}
              distanceUnit={settings.distanceUnit}
              onReplayTrip={actions.openReplay}
              onDeleteTrip={actions.deleteTrip}
              onGetTripPoints={actions.getTripPoints}
              onImportGpx={actions.importGpx}
              onExportBackup={actions.exportBackupJson}
              onRestoreBackup={actions.restoreBackupJson}
              onClearParking={actions.clearParkingSpot}
            />
          )}
        </main>

        {/* Bottom 5-Tab View Navigation Bar */}
        <nav
          aria-label="Dashboard views"
          className="grid shrink-0 grid-cols-5 border-t px-1 py-1"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = settings.activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => actions.setActiveView(item.id)}
                aria-label={`${item.label} view`}
                aria-current={active ? 'page' : undefined}
                className="velox-touch-target flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors"
                style={{
                  color: active ? 'var(--color-accent)' : 'var(--text-secondary)',
                  backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                }}
              >
                <Icon size={19} strokeWidth={active ? 2 : 1.75} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Modals & Sheets */}
        <SettingsSheet
          open={settingsOpen}
          settings={settings}
          snapshot={snapshot}
          sourceKind={sourceKind}
          simulatorScenario={simulatorScenario}
          isFullscreen={isFullscreen}
          onToggleFullscreen={() => void toggleFullscreen()}
          onUpdateSettings={actions.updateSettings}
          onSetOdometerMeters={actions.setOdometerMeters}
          onSetSourceKind={actions.setSourceKind}
          onSetSimulatorScenario={actions.setSimulatorScenario}
          onClose={() => setSettingsOpen(false)}
        />

        <TripReplayModal
          trip={replayTrip}
          points={replayPoints}
          speedUnit={settings.speedUnit}
          distanceUnit={settings.distanceUnit}
          altitudeUnit={settings.altitudeUnit}
          onClose={actions.closeReplay}
        />
      </div>
    </div>
  );
}
