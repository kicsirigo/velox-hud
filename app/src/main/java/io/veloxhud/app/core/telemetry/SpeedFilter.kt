package io.veloxhud.app.core.telemetry

import io.veloxhud.app.core.geo.GeoMath
import io.veloxhud.app.core.model.GnssFix
import io.veloxhud.app.core.model.SignalState
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min

/**
 * Immutable 1D Velocity Kalman / complementary speed estimator with:
 * - Stationary ZUPT lock (< 1.5 m/s + small displacement snaps cleanly to 0)
 * - Gyro angular shake rejection (|gyro| > 90 deg/s rejects IMU acceleration integration)
 * - Fast zero convergence (< 1.5s to 0 on stop)
 * - GNSS accuracy gate (> 35m degrades to WEAK)
 * - Staleness decay and expiry (> 6s -> LOST, speed decays to 0)
 */
data class SpeedFilter(
    val speedMs: Float = 0f,
    val rawSpeedMs: Float? = null,
    val variance: Float = INITIAL_VARIANCE,
    val headingDeg: Float = 0f,
    val signalState: SignalState = SignalState.LOST,
    val lastAcceptedFix: GnssFix? = null,
    val lastFixTimestampMs: Long? = null,
    val lastPredictTimestampMs: Long? = null,
    val rejectedFixCount: Int = 0,
    val lastGnssSpeedMs: Float = 0f,
    val consecutiveZeroFixes: Int = 0,
    val filteredAccelMs2: Float = 0f,
    val hasImuAccel: Boolean = false,
) {
    fun updateWithGnss(fix: GnssFix): SpeedFilter {
        if (!isCoordinateValid(fix)) {
            val staleLost = lastFixTimestampMs != null &&
                (fix.timestampMs - lastFixTimestampMs) > STALE_LOST_MS
            return copy(
                speedMs = if (staleLost) 0f else speedMs,
                signalState = if (staleLost) SignalState.LOST else signalState,
                rejectedFixCount = rejectedFixCount + 1,
            )
        }

        // Reject severely degraded fixes (> 100m) completely
        if (fix.accuracyMeters > HARD_REJECT_ACCURACY_METERS) {
            val staleLost = lastFixTimestampMs != null &&
                (fix.timestampMs - lastFixTimestampMs) > STALE_LOST_MS
            return copy(
                speedMs = if (staleLost) 0f else speedMs,
                signalState = if (staleLost) SignalState.LOST else SignalState.WEAK,
                rejectedFixCount = rejectedFixCount + 1,
            )
        }

        val isWeakAccuracy = fix.accuracyMeters > WEAK_ACCURACY_METERS
        val nextSignalState = if (isWeakAccuracy) SignalState.WEAK else SignalState.LOCKED

        val dopplerValue = fix.dopplerSpeedMs
        val hasDoppler = dopplerValue != null &&
            dopplerValue.isFinite() &&
            dopplerValue >= 0f

        var distMeters = 0.0
        if (lastAcceptedFix != null && fix.timestampMs > lastAcceptedFix.timestampMs) {
            distMeters = GeoMath.haversineMeters(
                lastAcceptedFix.latitude,
                lastAcceptedFix.longitude,
                fix.latitude,
                fix.longitude,
            )
        }

        val driftRadiusMeters = max(
            STATIONARY_DISTANCE_MIN_METERS,
            fix.accuracyMeters.toDouble() * 0.5,
        )

        // Weak-accuracy fixes (> 35m) without Doppler must not corrupt speed via noisy position deltas.
        if (isWeakAccuracy && !hasDoppler) {
            return copy(
                signalState = SignalState.WEAK,
                lastFixTimestampMs = fix.timestampMs,
                lastPredictTimestampMs = fix.timestampMs,
            )
        }

        val z: Float
        var rMeas: Float
        if (hasDoppler && dopplerValue != null) {
            val smallDisplacement = lastAcceptedFix != null && distMeters < driftRadiusMeters
            z = if (
                dopplerValue < STATIONARY_SPEED_THRESHOLD_MS ||
                (dopplerValue < ZUPT_MIN_GNSS_SPEED_MS && smallDisplacement)
            ) {
                0f
            } else {
                dopplerValue
            }
            rMeas = if (isWeakAccuracy) WEAK_DOPPLER_VARIANCE else DOPPLER_VARIANCE
        } else if (lastAcceptedFix != null && fix.timestampMs > lastAcceptedFix.timestampMs) {
            val dtSec = (fix.timestampMs - lastAcceptedFix.timestampMs) / 1000.0
            val deltaSpeed = (distMeters / dtSec).toFloat()
            val withinDriftRadius = distMeters < driftRadiusMeters
            z = if (
                deltaSpeed < STATIONARY_SPEED_THRESHOLD_MS ||
                (withinDriftRadius && (speedMs < ZUPT_MIN_GNSS_SPEED_MS || deltaSpeed < ZUPT_MIN_GNSS_SPEED_MS))
            ) {
                0f
            } else {
                deltaSpeed
            }
            rMeas = POSITION_DELTA_VARIANCE
        } else {
            z = 0f
            rMeas = POSITION_DELTA_VARIANCE
        }

        val nextZeroCount = if (z == 0f) consecutiveZeroFixes + 1 else 0
        if (z == 0f) {
            rMeas = ZERO_FIX_MEASUREMENT_VARIANCE
        }

        var pPred = variance
        if (lastFixTimestampMs != null) {
            val refTime = lastPredictTimestampMs ?: lastFixTimestampMs
            val elapsedSec = min(2.0f, max(0f, (fix.timestampMs - refTime) / 1000f))
            pPred = variance + PROCESS_NOISE_Q * elapsedSec
        }

        val kalmanGain = pPred / (pPred + rMeas)
        var nextSpeed = max(0f, speedMs + kalmanGain * (z - speedMs))
        val nextVariance = (1f - kalmanGain) * pPred

        if (z == 0f && (nextZeroCount >= 2 || nextSpeed < ZERO_CONVERGE_SNAP_MS)) {
            nextSpeed = 0f
        }

        var nextHeading = headingDeg
        if (fix.headingDeg != null && fix.headingDeg.isFinite()) {
            nextHeading = CompassMath.normalizeDeg(fix.headingDeg)
        } else if (
            lastAcceptedFix != null &&
            distMeters >= driftRadiusMeters &&
            nextSpeed >= STATIONARY_SPEED_THRESHOLD_MS
        ) {
            nextHeading = GeoMath.bearingDeg(
                lastAcceptedFix.latitude,
                lastAcceptedFix.longitude,
                fix.latitude,
                fix.longitude,
            )
        }

        val resetAccel = z == 0f && nextSpeed == 0f

        return copy(
            speedMs = nextSpeed,
            rawSpeedMs = z,
            variance = nextVariance,
            headingDeg = nextHeading,
            signalState = nextSignalState,
            lastAcceptedFix = if (!isWeakAccuracy) fix else lastAcceptedFix,
            lastFixTimestampMs = fix.timestampMs,
            lastPredictTimestampMs = fix.timestampMs,
            lastGnssSpeedMs = z,
            consecutiveZeroFixes = nextZeroCount,
            filteredAccelMs2 = if (resetAccel) 0f else filteredAccelMs2,
            hasImuAccel = if (resetAccel) false else hasImuAccel,
        )
    }

    fun predictWithImu(
        linearAccelMs2: Float,
        gyroMaxDegPerSec: Float,
        dtSec: Float,
        nowMs: Long,
    ): SpeedFilter {
        if (!linearAccelMs2.isFinite() || !gyroMaxDegPerSec.isFinite() || !dtSec.isFinite()) {
            return this
        }

        val fixTs = lastFixTimestampMs ?: return copy(
            speedMs = 0f,
            signalState = SignalState.LOST,
            filteredAccelMs2 = 0f,
            hasImuAccel = false,
            lastPredictTimestampMs = nowMs,
        )

        val gnssAgeMs = max(0L, nowMs - fixTs)
        if (gnssAgeMs > STALE_LOST_MS) {
            return copy(
                speedMs = 0f,
                variance = INITIAL_VARIANCE,
                signalState = SignalState.LOST,
                filteredAccelMs2 = 0f,
                hasImuAccel = false,
                lastPredictTimestampMs = nowMs,
            )
        }

        val clampedDt = dtSec.coerceIn(MIN_DT_SEC, MAX_DT_SEC)
        val isStationaryZupt = lastGnssSpeedMs < ZUPT_MIN_GNSS_SPEED_MS
        val isAngularShake = abs(gyroMaxDegPerSec) > SHAKE_GYRO_THRESHOLD_DEG_SEC

        var vPred = speedMs
        var nextFilteredAccel = filteredAccelMs2
        var nextHasImuAccel = hasImuAccel

        if (isStationaryZupt) {
            nextFilteredAccel = 0f
            nextHasImuAccel = false
            // Rapidly converge any residual speed toward 0 while stationary
            if (vPred > 0f) {
                vPred *= exp(-LOW_SPEED_DECAY_RATE * clampedDt)
                if (vPred < ZERO_SNAP_THRESHOLD_MS) vPred = 0f
            }
        } else if (!isAngularShake) {
            val clampedAccel = linearAccelMs2.coerceIn(MIN_VEHICLE_ACCEL_MS2, MAX_VEHICLE_ACCEL_MS2)
            if (!hasImuAccel) {
                nextFilteredAccel = clampedAccel
                nextHasImuAccel = true
            } else {
                val alpha = clampedDt / (ACCEL_LPF_TAU_SEC + clampedDt)
                nextFilteredAccel = filteredAccelMs2 + alpha * (clampedAccel - filteredAccelMs2)
            }
            vPred = max(0f, speedMs + nextFilteredAccel * clampedDt)
        }

        val pPred = variance + PROCESS_NOISE_Q * clampedDt
        var nextSignal = signalState

        if (gnssAgeMs > STALE_DECAY_START_MS) {
            val decayRate = if (lastGnssSpeedMs >= COASTING_MIN_GNSS_SPEED_MS) {
                COASTING_DECAY_RATE
            } else {
                LOW_SPEED_DECAY_RATE
            }
            vPred *= exp(-decayRate * clampedDt)
            if (vPred < ZERO_SNAP_THRESHOLD_MS) {
                vPred = 0f
            }
            nextSignal = if (vPred == 0f && lastGnssSpeedMs < COASTING_MIN_GNSS_SPEED_MS) {
                SignalState.LOST
            } else {
                SignalState.WEAK
            }
        }

        return copy(
            speedMs = vPred,
            variance = pPred,
            signalState = nextSignal,
            filteredAccelMs2 = nextFilteredAccel,
            hasImuAccel = nextHasImuAccel,
            lastPredictTimestampMs = nowMs,
        )
    }

    fun tickStaleness(nowMs: Long): SpeedFilter {
        val fixTs = lastFixTimestampMs ?: return copy(
            speedMs = 0f,
            signalState = SignalState.LOST,
            filteredAccelMs2 = 0f,
            hasImuAccel = false,
            lastPredictTimestampMs = nowMs,
        )

        val gnssAgeMs = max(0L, nowMs - fixTs)
        if (gnssAgeMs > STALE_LOST_MS) {
            return copy(
                speedMs = 0f,
                variance = INITIAL_VARIANCE,
                signalState = SignalState.LOST,
                filteredAccelMs2 = 0f,
                hasImuAccel = false,
                lastPredictTimestampMs = nowMs,
            )
        }

        if (gnssAgeMs <= STALE_DECAY_START_MS) {
            return this
        }

        val refMs = lastPredictTimestampMs ?: fixTs
        val dtSec = ((nowMs - refMs).coerceAtLeast(0L) / 1000f).coerceIn(0f, 3.5f)
        val decayRate = if (lastGnssSpeedMs >= COASTING_MIN_GNSS_SPEED_MS) {
            COASTING_DECAY_RATE
        } else {
            LOW_SPEED_DECAY_RATE
        }

        var decayedSpeed = speedMs * exp(-decayRate * dtSec)
        if (decayedSpeed < ZERO_SNAP_THRESHOLD_MS) {
            decayedSpeed = 0f
        }

        return copy(
            speedMs = decayedSpeed,
            signalState = SignalState.WEAK,
            lastPredictTimestampMs = nowMs,
        )
    }

    private fun isCoordinateValid(fix: GnssFix): Boolean {
        if (
            !fix.latitude.isFinite() ||
            !fix.longitude.isFinite() ||
            !fix.accuracyMeters.isFinite()
        ) {
            return false
        }
        if (abs(fix.latitude) > 90.0 || abs(fix.longitude) > 180.0) {
            return false
        }
        return fix.accuracyMeters >= 0f
    }

    companion object {
        const val WEAK_ACCURACY_METERS = 35f
        const val HARD_REJECT_ACCURACY_METERS = 100f
        const val STATIONARY_DISTANCE_MIN_METERS = 2.5
        const val STATIONARY_SPEED_THRESHOLD_MS = 0.7f
        const val ZUPT_MIN_GNSS_SPEED_MS = 1.5f
        const val SHAKE_GYRO_THRESHOLD_DEG_SEC = 90f
        const val STALE_DECAY_START_MS = 2_500L
        const val STALE_LOST_MS = 6_000L

        private const val INITIAL_VARIANCE = 4.0f
        private const val DOPPLER_VARIANCE = 0.09f
        private const val WEAK_DOPPLER_VARIANCE = 1.5f
        private const val POSITION_DELTA_VARIANCE = 0.64f
        private const val ZERO_FIX_MEASUREMENT_VARIANCE = 0.08f
        private const val PROCESS_NOISE_Q = 0.8f
        private const val MIN_DT_SEC = 0.005f
        private const val MAX_DT_SEC = 0.25f
        private const val ACCEL_LPF_TAU_SEC = 0.25f
        private const val MIN_VEHICLE_ACCEL_MS2 = -11f
        private const val MAX_VEHICLE_ACCEL_MS2 = 9f
        private const val ZERO_SNAP_THRESHOLD_MS = 0.15f
        private const val ZERO_CONVERGE_SNAP_MS = 0.45f
        private const val COASTING_MIN_GNSS_SPEED_MS = 3.0f
        private const val COASTING_DECAY_RATE = 0.35f
        private const val LOW_SPEED_DECAY_RATE = 2.2f
    }
}
