import { lazy, Suspense, useState } from 'react';
import {
  AlertTriangle,
  Circle,
  Compass,
  FlipHorizontal2,
  Gauge,
  Hash,
  History,
  Map as MapIcon,
  Maximize,
  Minimize,
  Play,
  Sliders,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import { formatSpeed, SPEED_UNIT_LABELS } from '../core/telemetry/units';
import type { CardinalSize, DashboardView } from '../core/types';
import { useOledShift } from '../hooks/useOledShift';
import { useScreenErgonomics } from '../hooks/useScreenErgonomics';
import { SignalBadge } from './common/SignalBadge';
import { ScreenshotShare } from './controls/ScreenshotShare';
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
  { id: 'analog', label: 'Analog', icon: Gauge },
  { id: 'digital', label: 'Digital', icon: Hash },
  { id: 'hud', label: 'HUD', icon: FlipHorizontal2 },
  { id: 'map', label: 'Map', icon: MapIcon },
  { id: 'trips', label: 'Trips', icon: History },
];

const COMPASS_SIZES: readonly CardinalSize[] = ['sm', 'md', 'lg'];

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
  const { isFullscreen, toggleFullscreen } = useScreenErgonomics(
    settings.keepAwakeEnabled,
    settings.orientationLock,
  );

  const isSim = sourceKind === 'simulator';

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
        onExitHud={() => actions.setActiveView('analog')}
      />
    );
  }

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
      {/* Top Cockpit Header */}
      <header
        className="flex shrink-0 items-center justify-between gap-1.5 border-b px-2.5 py-2 sm:gap-2 sm:px-3"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden sm:gap-2.5">
          <div className="flex items-center gap-1 shrink-0 sm:gap-1.5">
            <Compass size={19} strokeWidth={2} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
            <span
              translate="no"
              className="text-sm font-black tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              VeloxHUD
            </span>
          </div>
          <SignalBadge
            signalState={snapshot.signalState}
            accuracyMeters={snapshot.accuracyMeters}
            isSimulated={isSim}
          />
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {/* Demo Drive Quick Toggle */}
          <button
            type="button"
            onClick={() =>
              actions.setSourceKind(isSim ? 'hardware' : 'simulator', simulatorScenario)
            }
            aria-label={isSim ? 'Stop demo drive simulator' : 'Start demo drive simulator'}
            aria-pressed={isSim}
            className={`velox-touch-target inline-flex items-center justify-center gap-1 rounded-xl px-2 text-xs font-bold sm:px-2.5 ${
              isSim ? 'velox-accent-btn' : 'velox-elevated'
            }`}
            style={isSim ? undefined : { color: 'var(--text-primary)' }}
          >
            {isSim ? (
              <Square size={14} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Play size={14} strokeWidth={1.75} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isSim ? 'Stop Demo' : 'Demo'}</span>
          </button>

          {/* Trip Record Toggle */}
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
            className="velox-touch-target inline-flex items-center justify-center gap-1 rounded-xl px-2 text-xs font-bold velox-elevated sm:gap-1.5 sm:px-2.5"
            style={{
              color: snapshot.isRecording ? 'var(--status-alert)' : 'var(--text-primary)',
              borderColor: snapshot.isRecording ? 'var(--status-alert)' : undefined,
            }}
          >
            <Circle
              size={12}
              strokeWidth={2}
              fill={snapshot.isRecording ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">{snapshot.isRecording ? 'REC' : 'Log'}</span>
          </button>

          <ScreenshotShare snapshot={snapshot} settings={settings} />

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="velox-touch-target hidden items-center justify-center rounded-xl velox-elevated sm:inline-flex"
            style={{ color: 'var(--text-primary)' }}
          >
            {isFullscreen ? (
              <Minimize size={18} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Maximize size={18} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open cockpit settings"
            className="velox-touch-target inline-flex items-center justify-center rounded-xl velox-elevated"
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
              {SPEED_UNIT_LABELS[settings.speedUnit]})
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

      {/* Main Scrollable Stage */}
      <main className="mx-auto flex w-full min-w-0 max-w-4xl flex-1 flex-col overflow-x-hidden px-3 py-3 velox-scroll-y">
        {settings.activeView === 'analog' && (
          <div className="flex min-w-0 flex-col gap-3.5 lg:grid lg:grid-cols-12 lg:items-start">
            <div className="min-w-0 lg:col-span-6">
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
            </div>

            <div className="flex min-w-0 flex-col gap-3 lg:col-span-6">
              <TelemetryTiles
                snapshot={snapshot}
                speedUnit={settings.speedUnit}
                distanceUnit={settings.distanceUnit}
                altitudeUnit={settings.altitudeUnit}
                coordFormat={settings.coordFormat}
                mslCorrectionEnabled={settings.mslCorrectionEnabled}
              />
              <CompassDial
                headingDeg={snapshot.headingDeg}
                cumulativeHeadingDeg={snapshot.cumulativeHeadingDeg}
                size={settings.compassSize}
                liveRef={meta.liveRef}
                onCycleSize={cycleCompassSize}
              />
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
            </div>
          </div>
        )}

        {settings.activeView === 'digital' && (
          <div className="flex flex-col gap-3.5">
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
            {!settings.digitalZoomMode && (
              <>
                <TelemetryTiles
                  snapshot={snapshot}
                  speedUnit={settings.speedUnit}
                  distanceUnit={settings.distanceUnit}
                  altitudeUnit={settings.altitudeUnit}
                  coordFormat={settings.coordFormat}
                  mslCorrectionEnabled={settings.mslCorrectionEnabled}
                />
                <CompassDial
                  headingDeg={snapshot.headingDeg}
                  cumulativeHeadingDeg={snapshot.cumulativeHeadingDeg}
                  size={settings.compassSize}
                  liveRef={meta.liveRef}
                  onCycleSize={cycleCompassSize}
                />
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
              </>
            )}
          </div>
        )}

        {settings.activeView === 'map' && (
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
        )}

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

      {/* Bottom View Navigation Bar */}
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
        sourceKind={sourceKind}
        simulatorScenario={simulatorScenario}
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
