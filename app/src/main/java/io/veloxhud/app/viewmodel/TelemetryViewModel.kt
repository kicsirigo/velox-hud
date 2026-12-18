package io.veloxhud.app.viewmodel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.veloxhud.app.audio.OverspeedChime
import io.veloxhud.app.core.geo.GeoMath
import io.veloxhud.app.core.model.AppSettings
import io.veloxhud.app.core.model.CardinalSize
import io.veloxhud.app.core.model.DriveScenario
import io.veloxhud.app.core.model.GaugeMode
import io.veloxhud.app.core.model.GnssFix
import io.veloxhud.app.core.model.LiveGaugeState
import io.veloxhud.app.core.model.ParkingPin
import io.veloxhud.app.core.model.SignalState
import io.veloxhud.app.core.model.TelemetrySnapshot
import io.veloxhud.app.core.model.TrackPoint
import io.veloxhud.app.core.model.TripRecord
import io.veloxhud.app.core.telemetry.CircularHeadingSmoother
import io.veloxhud.app.core.telemetry.CompassMath
import io.veloxhud.app.core.telemetry.ImuProcessor
import io.veloxhud.app.core.telemetry.SpeedAlertEngine
import io.veloxhud.app.core.telemetry.SpeedFilter
import io.veloxhud.app.core.telemetry.TripAccumulator
import io.veloxhud.app.core.units.UnitConversions
import io.veloxhud.app.data.BackupCodec
import io.veloxhud.app.data.GpxCodec
import io.veloxhud.app.data.SettingsRepository
import io.veloxhud.app.data.TripRepository
import io.veloxhud.app.sensors.DemoDriveSimulator
import io.veloxhud.app.sensors.DirectGnssProvider
import io.veloxhud.app.sensors.HardwareImuCompassProvider
import io.veloxhud.app.sensors.HardwareSensorSample
import io.veloxhud.app.sensors.TripRecordingService
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.abs

class TelemetryViewModel(application: Application) : AndroidViewModel(application) {

    private val appContext = application.applicationContext
    private val gnssProvider = DirectGnssProvider(appContext)
    private val imuCompassProvider = HardwareImuCompassProvider(appContext)
    private val demoSimulator = DemoDriveSimulator()
    private val settingsRepository = SettingsRepository(appContext)
    private val tripRepository = TripRepository(appContext)
    private val overspeedChime = OverspeedChime(viewModelScope)

    private val displayRotation = AtomicInteger(0)

    val settings: StateFlow<AppSettings> = settingsRepository.settingsFlow.stateIn(
        scope = viewModelScope,
        started = SharingStarted.Eagerly,
        initialValue = AppSettings(),
    )

    val trips: StateFlow<List<TripRecord>> = tripRepository.observeTrips().stateIn(
        scope = viewModelScope,
        started = SharingStarted.Eagerly,
        initialValue = emptyList(),
    )

    private val _snapshot = MutableStateFlow(TelemetrySnapshot())
    val snapshot: StateFlow<TelemetrySnapshot> = _snapshot.asStateFlow()

    private val _liveGauge = MutableStateFlow(LiveGaugeState())
    val liveGauge: StateFlow<LiveGaugeState> = _liveGauge.asStateFlow()

    private val _liveTrackPoints = MutableStateFlow<List<TrackPoint>>(emptyList())
    val liveTrackPoints: StateFlow<List<TrackPoint>> = _liveTrackPoints.asStateFlow()

    private val _replayTrip = MutableStateFlow<TripRecord?>(null)
    val replayTrip: StateFlow<TripRecord?> = _replayTrip.asStateFlow()

    private val _replayPoints = MutableStateFlow<List<TrackPoint>>(emptyList())
    val replayPoints: StateFlow<List<TrackPoint>> = _replayPoints.asStateFlow()

    private val _hasLocationPermission = MutableStateFlow(gnssProvider.hasLocationPermission())
    val hasLocationPermission: StateFlow<Boolean> = _hasLocationPermission.asStateFlow()

    private val _isImmersive = MutableStateFlow(false)
    val isImmersive: StateFlow<Boolean> = _isImmersive.asStateFlow()

    private val _statusBanner = MutableStateFlow<String?>(null)
    val statusBanner: StateFlow<String?> = _statusBanner.asStateFlow()

    // Synchronized mutable telemetry pipeline state
    private val stateLock = Any()
    private var speedFilter = SpeedFilter()
    private var imuProcessor = ImuProcessor()
    private var tripAccumulator = TripAccumulator()
    private var speedAlertEngine = SpeedAlertEngine()
    private val headingSmoother = CircularHeadingSmoother(alpha = 0.28f)
    private var currentHeadingDeg: Float = 0f
    private var cumulativeHeadingDeg: Float = 0f

    private var latestLatitude: Double? = null
    private var latestLongitude: Double? = null
    private var latestAccuracyMeters: Float? = null
    private var latestAltEllipsoidalMeters: Double? = null
    private var latestAltMslMeters: Double? = null
    private var latestSatsUsed: Int? = null
    private var latestSatsVisible: Int? = null

    private var lastImuTimestampMs: Long? = null
    private var lastDeclinationUpdateMs: Long = 0L
    private var lastSnapshotEmitMs: Long = 0L
    private var lastNotificationUpdateMs: Long = 0L
    private var lastPersistedOdometerMeters: Double = 0.0
    private var odometerSeeded: Boolean = false

    private var isRecording: Boolean = false
    private var recordingStartMs: Long = 0L
    private val recordedPoints = ArrayList<TrackPoint>()
    private val liveTrackBuffer = ArrayList<TrackPoint>()

    private var sourceJob: Job? = null

    init {
        observeSettingsSync()
        observeTelemetrySourceMode()
        startStalenessTicker()
    }

    private fun observeSettingsSync() {
        viewModelScope.launch {
            settingsRepository.settingsFlow.collect { currentSettings ->
                var emitNow = false
                synchronized(stateLock) {
                    if (!odometerSeeded) {
                        val safeOdo = currentSettings.odometerMeters
                            .takeIf { it.isFinite() && it >= 0.0 } ?: 0.0
                        tripAccumulator = tripAccumulator.setOdometer(safeOdo)
                        lastPersistedOdometerMeters = safeOdo
                        odometerSeeded = true
                        emitNow = true
                    }
                    if (imuProcessor.tareRollDeg != currentSettings.tareRollDeg ||
                        imuProcessor.tarePitchDeg != currentSettings.tarePitchDeg
                    ) {
                        imuProcessor = imuProcessor.withTare(
                            currentSettings.tareRollDeg,
                            currentSettings.tarePitchDeg,
                        )
                        emitNow = true
                    }
                    // Refresh MSL altitude when toggle changes.
                    val lat = latestLatitude
                    val lon = latestLongitude
                    val ellip = latestAltEllipsoidalMeters
                    if (lat != null && lon != null && ellip != null) {
                        latestAltMslMeters = if (currentSettings.mslCorrectionEnabled) {
                            GeoMath.ellipsoidalToMsl(ellip, lat, lon)
                        } else {
                            ellip
                        }
                        emitNow = true
                    }
                }
                if (emitNow) {
                    emitState(nowMs = System.currentTimeMillis(), forceSnapshot = true)
                }
            }
        }
    }

    private fun observeTelemetrySourceMode() {
        viewModelScope.launch {
            combine(
                settings.map { it.demoModeEnabled to it.demoScenario }.distinctUntilChanged(),
                hasLocationPermission,
            ) { (demoEnabled, scenario), hasPerm ->
                Triple(demoEnabled, scenario, hasPerm)
            }.distinctUntilChanged().collect { (demoEnabled, scenario, hasPerm) ->
                restartSourcePipeline(demoEnabled, scenario, hasPerm)
            }
        }
    }

    private fun restartSourcePipeline(
        demoEnabled: Boolean,
        scenario: DriveScenario,
        hasPerm: Boolean,
    ) {
        sourceJob?.cancel()

        synchronized(stateLock) {
            speedFilter = SpeedFilter()
            speedAlertEngine = speedAlertEngine.reset()
            headingSmoother.reset()
            lastImuTimestampMs = null
            liveTrackBuffer.clear()
            _liveTrackPoints.value = emptyList()
            if (!demoEnabled) {
                latestSatsUsed = null
                latestSatsVisible = null
            }
        }
        emitState(nowMs = System.currentTimeMillis(), forceSnapshot = true)

        sourceJob = viewModelScope.launch {
            if (demoEnabled) {
                demoSimulator.observeSimulation(scenario).collect { frame ->
                    frame.gnssFix?.let { fix -> onGnssFix(fix, isDemo = true) }
                    onSensorSample(frame.sensorSample)
                }
            } else {
                // Always run hardware IMU/compass so compass, G-meter, and inclinometer work immediately.
                launch {
                    imuCompassProvider.observeSensors { displayRotation.get() }.collect { sample ->
                        onSensorSample(sample)
                    }
                }

                if (hasPerm) {
                    // Seed True North declination from last known GPS location if available.
                    gnssProvider.getLastKnownFix()?.let { lastFix ->
                        imuCompassProvider.updateLocation(
                            lastFix.latitude,
                            lastFix.longitude,
                            lastFix.altitudeMeters ?: 0.0,
                        )
                    }

                    launch {
                        gnssProvider.observeFixes().collect { fix ->
                            onGnssFix(fix, isDemo = false)
                        }
                    }
                }
            }
        }
    }

    private fun startStalenessTicker() {
        viewModelScope.launch {
            while (isActive) {
                delay(STALENESS_TICK_MS)
                val nowMs = System.currentTimeMillis()
                var changed = false
                var notificationText: String? = null

                synchronized(stateLock) {
                    val prevFilter = speedFilter
                    val nextFilter = prevFilter.tickStaleness(nowMs)
                    if (nextFilter != prevFilter) {
                        speedFilter = nextFilter
                        changed = true
                    }

                    val curSettings = settings.value
                    val limitMs = activeSpeedLimitMs(curSettings)
                    val eval = speedAlertEngine.evaluate(
                        speedMs = speedFilter.speedMs,
                        limitMs = limitMs,
                        nowMs = nowMs,
                        soundEnabled = curSettings.speedAlertSound,
                    )
                    if (eval.isOverspeed != speedAlertEngine.isOverspeed) {
                        changed = true
                    }
                    speedAlertEngine = eval.engine
                    if (eval.shouldChime) {
                        overspeedChime.play()
                    }

                    if (isRecording && nowMs - lastNotificationUpdateMs >= NOTIFICATION_UPDATE_INTERVAL_MS) {
                        lastNotificationUpdateMs = nowMs
                        notificationText = buildRecordingNotificationText(curSettings)
                    }
                }

                notificationText?.let { text ->
                    TripRecordingService.updateNotification(appContext, text)
                }

                if (changed) {
                    emitState(nowMs = nowMs, forceSnapshot = true)
                }
            }
        }
    }

    private fun onGnssFix(fix: GnssFix, isDemo: Boolean) {
        val nowMs = if (fix.timestampMs > 0L) fix.timestampMs else System.currentTimeMillis()
        val curSettings = settings.value

        var shouldUpdateDeclination = false
        var odometerToPersist: Double? = null
        var updatedLiveTrack: List<TrackPoint>? = null
        var notificationText: String? = null

        synchronized(stateLock) {
            if (!isDemo && (lastDeclinationUpdateMs == 0L || nowMs - lastDeclinationUpdateMs >= DECLINATION_UPDATE_INTERVAL_MS)) {
                lastDeclinationUpdateMs = nowMs
                shouldUpdateDeclination = true
            }

            speedFilter = speedFilter.updateWithGnss(fix)

            latestLatitude = fix.latitude
            latestLongitude = fix.longitude
            latestAccuracyMeters = fix.accuracyMeters
            latestSatsUsed = fix.satellitesUsed
            latestSatsVisible = fix.satellitesVisible

            val rawAlt = fix.altitudeMeters
            latestAltEllipsoidalMeters = rawAlt
            latestAltMslMeters = if (rawAlt != null && rawAlt.isFinite()) {
                if (curSettings.mslCorrectionEnabled) {
                    GeoMath.ellipsoidalToMsl(rawAlt, fix.latitude, fix.longitude)
                } else {
                    rawAlt
                }
            } else {
                null
            }

            if (speedFilter.signalState != SignalState.LOST &&
                fix.accuracyMeters <= SpeedFilter.HARD_REJECT_ACCURACY_METERS
            ) {
                tripAccumulator = tripAccumulator.accumulate(
                    latitude = fix.latitude,
                    longitude = fix.longitude,
                    speedMs = speedFilter.speedMs,
                    timestampMs = nowMs,
                )

                if (!isDemo && (tripAccumulator.odometerMeters - lastPersistedOdometerMeters) >= ODOMETER_PERSIST_DELTA_METERS) {
                    lastPersistedOdometerMeters = tripAccumulator.odometerMeters
                    odometerToPersist = tripAccumulator.odometerMeters
                }

                if (speedFilter.speedMs >= HEADING_GNSS_THRESHOLD_MS) {
                    val smoothed = headingSmoother.update(speedFilter.headingDeg)
                    currentHeadingDeg = smoothed
                    cumulativeHeadingDeg = CompassMath.shortestArcStep(cumulativeHeadingDeg, smoothed)
                }

                // Append breadcrumb point to live map trail and active recording if applicable.
                val shouldRecordPoint = shouldAppendTrackPoint(
                    existing = liveTrackBuffer.lastOrNull(),
                    lat = fix.latitude,
                    lon = fix.longitude,
                    timestampMs = nowMs,
                )
                if (shouldRecordPoint) {
                    val altForTrack = latestAltMslMeters ?: rawAlt
                    val livePoint = TrackPoint(
                        seq = liveTrackBuffer.size,
                        latitude = fix.latitude,
                        longitude = fix.longitude,
                        altitudeMeters = altForTrack,
                        speedMs = speedFilter.speedMs,
                        headingDeg = currentHeadingDeg,
                        timestampMs = nowMs,
                    )
                    liveTrackBuffer.add(livePoint)
                    if (liveTrackBuffer.size > MAX_LIVE_TRACK_POINTS) {
                        liveTrackBuffer.removeAt(0)
                    }
                    updatedLiveTrack = liveTrackBuffer.toList()
                }

                if (isRecording) {
                    val shouldAppendRec = shouldAppendTrackPoint(
                        existing = recordedPoints.lastOrNull(),
                        lat = fix.latitude,
                        lon = fix.longitude,
                        timestampMs = nowMs,
                    )
                    if (shouldAppendRec) {
                        recordedPoints.add(
                            TrackPoint(
                                seq = recordedPoints.size,
                                latitude = fix.latitude,
                                longitude = fix.longitude,
                                altitudeMeters = latestAltMslMeters ?: rawAlt,
                                speedMs = speedFilter.speedMs,
                                headingDeg = currentHeadingDeg,
                                timestampMs = nowMs,
                            ),
                        )
                    }
                }
            }

            val limitMs = activeSpeedLimitMs(curSettings)
            val eval = speedAlertEngine.evaluate(
                speedMs = speedFilter.speedMs,
                limitMs = limitMs,
                nowMs = nowMs,
                soundEnabled = curSettings.speedAlertSound,
            )
            speedAlertEngine = eval.engine
            if (eval.shouldChime) {
                overspeedChime.play()
            }

            if (isRecording && nowMs - lastNotificationUpdateMs >= NOTIFICATION_UPDATE_INTERVAL_MS) {
                lastNotificationUpdateMs = nowMs
                notificationText = buildRecordingNotificationText(curSettings)
            }
        }

        if (shouldUpdateDeclination) {
            imuCompassProvider.updateLocation(
                fix.latitude,
                fix.longitude,
                fix.altitudeMeters ?: 0.0,
            )
        }

        updatedLiveTrack?.let { _liveTrackPoints.value = it }

        odometerToPersist?.let { odoMeters ->
            viewModelScope.launch {
                settingsRepository.updateSettings { it.copy(odometerMeters = odoMeters) }
            }
        }

        notificationText?.let { text ->
            TripRecordingService.updateNotification(appContext, text)
        }

        // GNSS fix updates are discrete/5 Hz -> emit snapshot immediately.
        emitState(nowMs = nowMs, forceSnapshot = true)
    }

    private fun onSensorSample(sample: HardwareSensorSample) {
        val nowMs = if (sample.timestampMs > 0L) sample.timestampMs else System.currentTimeMillis()
        val curSettings = settings.value
        var forceSnapshot = false

        synchronized(stateLock) {
            imuProcessor = imuProcessor.process(
                linearAccelXMs2 = sample.linearAccelX,
                linearAccelYMs2 = sample.linearAccelY,
                linearAccelZMs2 = sample.linearAccelZ,
                rawRollDeg = sample.rawRollDeg,
                rawPitchDeg = sample.rawPitchDeg,
            )

            val prevImuTs = lastImuTimestampMs
            lastImuTimestampMs = nowMs
            if (prevImuTs != null && nowMs > prevImuTs) {
                val dtSec = (nowMs - prevImuTs) / 1000f
                val longitudinalAccelMs2 =
                    imuProcessor.dynamics.longitudinalG * ImuProcessor.STANDARD_GRAVITY_MS2
                val prevSignal = speedFilter.signalState
                speedFilter = speedFilter.predictWithImu(
                    linearAccelMs2 = longitudinalAccelMs2,
                    gyroMaxDegPerSec = sample.gyroMaxDegPerSec,
                    dtSec = dtSec,
                    nowMs = nowMs,
                )
                if (speedFilter.signalState != prevSignal) {
                    forceSnapshot = true
                }
            }

            // Use hardware compass at low/stationary speed (< 3.0 m/s) or when GNSS heading unavailable.
            val useCompassHeading = speedFilter.speedMs < HEADING_GNSS_THRESHOLD_MS ||
                speedFilter.signalState == SignalState.LOST ||
                speedFilter.lastAcceptedFix?.headingDeg == null

            if (useCompassHeading) {
                val compassDeg = sample.headingTrueDeg ?: sample.magneticHeadingDeg
                if (compassDeg != null && compassDeg.isFinite()) {
                    val smoothed = headingSmoother.update(compassDeg)
                    currentHeadingDeg = smoothed
                    cumulativeHeadingDeg = CompassMath.shortestArcStep(cumulativeHeadingDeg, smoothed)
                }
            }

            val limitMs = activeSpeedLimitMs(curSettings)
            val eval = speedAlertEngine.evaluate(
                speedMs = speedFilter.speedMs,
                limitMs = limitMs,
                nowMs = nowMs,
                soundEnabled = curSettings.speedAlertSound,
            )
            if (eval.isOverspeed != speedAlertEngine.isOverspeed) {
                forceSnapshot = true
            }
            speedAlertEngine = eval.engine
            if (eval.shouldChime) {
                overspeedChime.play()
            }
        }

        emitState(nowMs = nowMs, forceSnapshot = forceSnapshot)
    }

    private fun emitState(nowMs: Long, forceSnapshot: Boolean) {
        val gauge: LiveGaugeState
        var nextSnapshot: TelemetrySnapshot? = null

        synchronized(stateLock) {
            val imuDyn = imuProcessor.dynamics
            gauge = LiveGaugeState(
                speedMs = speedFilter.speedMs,
                cumulativeHeadingDeg = cumulativeHeadingDeg,
                longitudinalG = imuDyn.longitudinalG,
                lateralG = imuDyn.lateralG,
                totalG = imuDyn.totalG,
                rollDeg = imuDyn.rollDeg,
                pitchDeg = imuDyn.pitchDeg,
                timestampMs = nowMs,
            )

            if (forceSnapshot || (nowMs - lastSnapshotEmitMs) >= SNAPSHOT_THROTTLE_MS) {
                lastSnapshotEmitMs = nowMs
                nextSnapshot = TelemetrySnapshot(
                    speedMs = speedFilter.speedMs,
                    rawSpeedMs = speedFilter.rawSpeedMs,
                    headingDeg = currentHeadingDeg,
                    cumulativeHeadingDeg = cumulativeHeadingDeg,
                    latitude = latestLatitude,
                    longitude = latestLongitude,
                    accuracyMeters = latestAccuracyMeters,
                    altitudeEllipsoidalMeters = latestAltEllipsoidalMeters,
                    altitudeMslMeters = latestAltMslMeters,
                    satellitesUsed = latestSatsUsed,
                    satellitesVisible = latestSatsVisible,
                    signalState = speedFilter.signalState,
                    tripDistanceMeters = tripAccumulator.tripDistanceMeters,
                    odometerMeters = tripAccumulator.odometerMeters,
                    maxSpeedMs = tripAccumulator.maxSpeedMs,
                    movingAvgSpeedMs = tripAccumulator.movingAvgSpeedMs,
                    totalAvgSpeedMs = tripAccumulator.totalAvgSpeedMs,
                    elapsedMs = tripAccumulator.elapsedMs,
                    movingMs = tripAccumulator.movingMs,
                    isOverspeed = speedAlertEngine.isOverspeed,
                    isRecording = isRecording,
                    imu = imuDyn,
                    lastFixTimestampMs = speedFilter.lastFixTimestampMs,
                    timestampMs = nowMs,
                )
            }
        }

        _liveGauge.value = gauge
        nextSnapshot?.let { _snapshot.value = it }
    }

    // ---- Public actions ----

    fun refreshLocationPermission() {
        _hasLocationPermission.value = gnssProvider.hasLocationPermission()
    }

    fun locateNow() {
        refreshLocationPermission()
        if (settings.value.demoModeEnabled) {
            _statusBanner.value = "Demo mode active (${settings.value.demoScenario.label})"
            return
        }
        if (!_hasLocationPermission.value) {
            _statusBanner.value = "Location permission required for GPS"
            return
        }
        val lastFix = gnssProvider.getLastKnownFix()
        if (lastFix != null) {
            imuCompassProvider.updateLocation(
                lastFix.latitude,
                lastFix.longitude,
                lastFix.altitudeMeters ?: 0.0,
            )
            synchronized(stateLock) {
                latestLatitude = lastFix.latitude
                latestLongitude = lastFix.longitude
                latestAccuracyMeters = lastFix.accuracyMeters
                latestAltEllipsoidalMeters = lastFix.altitudeMeters
                latestAltMslMeters = lastFix.altitudeMeters?.let { alt ->
                    if (settings.value.mslCorrectionEnabled) {
                        GeoMath.ellipsoidalToMsl(alt, lastFix.latitude, lastFix.longitude)
                    } else {
                        alt
                    }
                }
            }
            emitState(nowMs = System.currentTimeMillis(), forceSnapshot = true)
            _statusBanner.value = "Centered on last known GPS fix"
        } else {
            _statusBanner.value = "Acquiring GPS satellites..."
        }
    }

    fun updateDisplayRotation(quarterTurns: Int) {
        val normalized = ((quarterTurns % 4) + 4) % 4
        displayRotation.set(normalized)
    }

    fun updateSettings(transform: (AppSettings) -> AppSettings) {
        viewModelScope.launch {
            settingsRepository.updateSettings(transform)
        }
    }

    fun setGaugeMode(mode: GaugeMode) {
        updateSettings { it.copy(gaugeMode = mode) }
    }

    fun cycleCardinalSize() {
        updateSettings { current ->
            val next = when (current.cardinalSize) {
                CardinalSize.SM -> CardinalSize.MD
                CardinalSize.MD -> CardinalSize.LG
                CardinalSize.LG -> CardinalSize.SM
            }
            current.copy(cardinalSize = next)
        }
    }

    fun calibrateImu() {
        val newRoll: Float
        val newPitch: Float
        synchronized(stateLock) {
            imuProcessor = imuProcessor.tare()
            newRoll = imuProcessor.tareRollDeg
            newPitch = imuProcessor.tarePitchDeg
        }
        updateSettings { it.copy(tareRollDeg = newRoll, tarePitchDeg = newPitch) }
        emitState(nowMs = System.currentTimeMillis(), forceSnapshot = true)
        _statusBanner.value = "Inclinometer zeroed"
    }

    fun resetPeakG() {
        synchronized(stateLock) {
            imuProcessor = imuProcessor.resetPeakG()
        }
        emitState(nowMs = System.currentTimeMillis(), forceSnapshot = true)
    }

    fun toggleRecording() {
        val nowMs = System.currentTimeMillis()
        val curSettings = settings.value
        var started = false
        var initialNotificationText: String? = null
        var tripToSave: Pair<TripRecord, List<TrackPoint>>? = null

        synchronized(stateLock) {
            if (!isRecording) {
                isRecording = true
                recordingStartMs = nowMs
                recordedPoints.clear()
                liveTrackBuffer.clear()
                tripAccumulator = tripAccumulator.resetTrip()
                lastNotificationUpdateMs = 0L
                initialNotificationText = buildRecordingNotificationText(curSettings)
                started = true
            } else {
                isRecording = false
                val pointsSnapshot = recordedPoints.toList()
                val startMs = pointsSnapshot.firstOrNull()?.timestampMs
                    ?: if (recordingStartMs > 0L) recordingStartMs else nowMs
                val endMs = pointsSnapshot.lastOrNull()?.timestampMs ?: nowMs
                val distM = tripAccumulator.tripDistanceMeters
                val maxSpd = tripAccumulator.maxSpeedMs
                val avgSpd = if (tripAccumulator.movingAvgSpeedMs > 0f) {
                    tripAccumulator.movingAvgSpeedMs
                } else {
                    tripAccumulator.totalAvgSpeedMs
                }
                if (pointsSnapshot.isNotEmpty()) {
                    val record = TripRecord(
                        id = "trip-${UUID.randomUUID()}",
                        name = formatDefaultTripName(startMs),
                        startedAtMs = startMs,
                        endedAtMs = endMs,
                        distanceMeters = distM,
                        maxSpeedMs = maxSpd,
                        avgSpeedMs = avgSpd,
                        pointCount = pointsSnapshot.size,
                    )
                    tripToSave = record to pointsSnapshot
                }
                recordedPoints.clear()
            }
        }

        if (started) {
            _liveTrackPoints.value = emptyList()
            TripRecordingService.start(appContext)
            initialNotificationText?.let { TripRecordingService.updateNotification(appContext, it) }
            _statusBanner.value = "Trip recording started"
        } else {
            TripRecordingService.stop(appContext)
            val savePair = tripToSave
            if (savePair != null) {
                viewModelScope.launch(Dispatchers.IO) {
                    tripRepository.saveTrip(savePair.first, savePair.second)
                }
                _statusBanner.value = "Saved trip: ${savePair.first.name}"
            } else {
                _statusBanner.value = "Recording stopped (no GPS points captured)"
            }
        }

        emitState(nowMs = nowMs, forceSnapshot = true)
    }

    fun resetTrip() {
        synchronized(stateLock) {
            tripAccumulator = tripAccumulator.resetTrip()
            if (!isRecording) {
                liveTrackBuffer.clear()
            }
        }
        if (!isRecording) {
            _liveTrackPoints.value = emptyList()
        }
        emitState(nowMs = System.currentTimeMillis(), forceSnapshot = true)
        _statusBanner.value = "Trip counters reset"
    }

    fun setOdometerMeters(meters: Double) {
        if (!meters.isFinite() || meters < 0.0) return
        synchronized(stateLock) {
            tripAccumulator = tripAccumulator.setOdometer(meters)
            lastPersistedOdometerMeters = meters
            odometerSeeded = true
        }
        updateSettings { it.copy(odometerMeters = meters) }
        emitState(nowMs = System.currentTimeMillis(), forceSnapshot = true)
    }

    fun pinCarHere() {
        val currentSnap = _snapshot.value
        val lat: Double?
        val lon: Double?
        if (currentSnap.latitude != null && currentSnap.longitude != null) {
            lat = currentSnap.latitude
            lon = currentSnap.longitude
        } else {
            val fallback = gnssProvider.getLastKnownFix()
            lat = fallback?.latitude
            lon = fallback?.longitude
        }

        if (lat == null || lon == null || !lat.isFinite() || !lon.isFinite()) {
            _statusBanner.value = "Waiting for GPS fix to pin parking spot"
            return
        }

        val pin = ParkingPin(
            latitude = lat,
            longitude = lon,
            timestampMs = System.currentTimeMillis(),
        )
        updateSettings { it.copy(parkingPin = pin) }
        _statusBanner.value = "Parking spot pinned"
    }

    fun clearParkingPin() {
        updateSettings { it.copy(parkingPin = null) }
        _statusBanner.value = "Parking pin cleared"
    }

    fun openTripReplay(trip: TripRecord) {
        _replayTrip.value = trip
        viewModelScope.launch(Dispatchers.IO) {
            val pts = tripRepository.getTrackPoints(trip.id)
            _replayPoints.value = pts
        }
    }

    fun closeTripReplay() {
        _replayTrip.value = null
        _replayPoints.value = emptyList()
    }

    fun deleteTrip(tripId: String) {
        if (_replayTrip.value?.id == tripId) {
            closeTripReplay()
        }
        viewModelScope.launch(Dispatchers.IO) {
            tripRepository.deleteTrip(tripId)
        }
        _statusBanner.value = "Trip deleted"
    }

    suspend fun exportTripGpx(tripId: String): String? = withContext(Dispatchers.IO) {
        val trip = tripRepository.getAllTrips().firstOrNull { it.id == tripId } ?: return@withContext null
        val points = tripRepository.getTrackPoints(tripId)
        GpxCodec.exportGpx(trip, points)
    }

    fun importGpx(xml: String) {
        viewModelScope.launch(Dispatchers.IO) {
            runCatching { GpxCodec.importGpx(xml) }
                .onSuccess { (trip, points) ->
                    tripRepository.saveTrip(trip, points)
                    _statusBanner.value = "Imported GPX: ${trip.name} (${points.size} pts)"
                }
                .onFailure { err ->
                    _statusBanner.value = "GPX import failed: ${err.message ?: "Invalid GPX"}"
                }
        }
    }

    suspend fun exportBackupJson(): String = withContext(Dispatchers.IO) {
        val allTrips = tripRepository.getAllTripsWithPoints()
        BackupCodec.encode(
            settings = settings.value,
            trips = allTrips,
            exportedAtMs = System.currentTimeMillis(),
        )
    }

    fun importBackupJson(rawJson: String) {
        viewModelScope.launch(Dispatchers.IO) {
            BackupCodec.decode(rawJson)
                .onSuccess { backup ->
                    settingsRepository.replaceSettings(backup.settings)
                    tripRepository.importTripsWithPoints(backup.trips, replaceExisting = false)
                    synchronized(stateLock) {
                        val safeOdo = backup.settings.odometerMeters
                            .takeIf { it.isFinite() && it >= 0.0 } ?: 0.0
                        tripAccumulator = tripAccumulator.setOdometer(safeOdo)
                        lastPersistedOdometerMeters = safeOdo
                        odometerSeeded = true
                        imuProcessor = imuProcessor.withTare(
                            backup.settings.tareRollDeg,
                            backup.settings.tarePitchDeg,
                        )
                    }
                    emitState(nowMs = System.currentTimeMillis(), forceSnapshot = true)
                    _statusBanner.value =
                        "Backup restored (${backup.trips.size} trip${if (backup.trips.size == 1) "" else "s"})"
                }
                .onFailure { err ->
                    _statusBanner.value =
                        "Backup restore failed: ${err.message ?: "Malformed JSON"}"
                }
        }
    }

    fun toggleImmersive() {
        _isImmersive.value = !_isImmersive.value
    }

    fun clearStatusBanner() {
        _statusBanner.value = null
    }

    override fun onCleared() {
        sourceJob?.cancel()
        if (isRecording) {
            TripRecordingService.stop(appContext)
        }
        overspeedChime.release()
        super.onCleared()
    }

    // ---- Internal helpers ----

    private fun activeSpeedLimitMs(curSettings: AppSettings): Float? {
        if (!curSettings.speedLimitEnabled || curSettings.speedLimitValue <= 0) return null
        return UnitConversions.speedToMs(curSettings.speedLimitValue, curSettings.speedUnit)
    }

    private fun shouldAppendTrackPoint(
        existing: TrackPoint?,
        lat: Double,
        lon: Double,
        timestampMs: Long,
    ): Boolean {
        if (existing == null) return true
        val dtMs = abs(timestampMs - existing.timestampMs)
        if (dtMs >= MIN_TRACK_POINT_INTERVAL_MS) return true
        val distM = GeoMath.haversineMeters(existing.latitude, existing.longitude, lat, lon)
        return distM >= MIN_TRACK_POINT_DISTANCE_METERS
    }

    private fun buildRecordingNotificationText(curSettings: AppSettings): String {
        val speedStr = UnitConversions.formatSpeed(speedFilter.speedMs, curSettings.speedUnit, 0)
        val distStr = UnitConversions.formatDistance(
            tripAccumulator.tripDistanceMeters,
            curSettings.distanceUnit,
            1,
        )
        val elapsedStr = UnitConversions.formatDuration(tripAccumulator.elapsedMs)
        return "$speedStr ${curSettings.speedUnit.label} • $distStr ${curSettings.distanceUnit.label} • $elapsedStr"
    }

    private fun formatDefaultTripName(startedAtMs: Long): String {
        val formatter = DateTimeFormatter.ofPattern("MMM d, HH:mm", Locale.US)
        val zoned = Instant.ofEpochMilli(startedAtMs).atZone(ZoneId.systemDefault())
        return "Drive ${formatter.format(zoned)}"
    }

    companion object {
        private const val SNAPSHOT_THROTTLE_MS: Long = 50L // ~20 Hz for UI text/cards
        private const val STALENESS_TICK_MS: Long = 1_000L
        private const val DECLINATION_UPDATE_INTERVAL_MS: Long = 60_000L
        private const val NOTIFICATION_UPDATE_INTERVAL_MS: Long = 1_000L
        private const val ODOMETER_PERSIST_DELTA_METERS: Double = 25.0
        private const val HEADING_GNSS_THRESHOLD_MS: Float = 3.0f
        private const val MAX_LIVE_TRACK_POINTS: Int = 1_500
        private const val MIN_TRACK_POINT_INTERVAL_MS: Long = 1_000L
        private const val MIN_TRACK_POINT_DISTANCE_METERS: Double = 2.0
    }
}
