package io.veloxhud.app.core.telemetry

import io.veloxhud.app.core.geo.GeoMath
import kotlin.math.max

/**
 * Immutable trip and odometer accumulator.
 * Ignores stationary GPS jitter (< 0.5 m/s) so red-light drift never adds ghost distance.
 */
data class TripAccumulator(
    val tripDistanceMeters: Double = 0.0,
    val odometerMeters: Double = 0.0,
    val maxSpeedMs: Float = 0f,
    val elapsedMs: Long = 0L,
    val movingMs: Long = 0L,
    val movingAvgSpeedMs: Float = 0f,
    val totalAvgSpeedMs: Float = 0f,
    val startedAtMs: Long? = null,
    val lastLatitude: Double? = null,
    val lastLongitude: Double? = null,
    val lastTimestampMs: Long? = null,
    val fixCount: Int = 0,
) {
    fun accumulate(
        latitude: Double,
        longitude: Double,
        speedMs: Float,
        timestampMs: Long,
    ): TripAccumulator {
        if (!latitude.isFinite() || !longitude.isFinite() || !speedMs.isFinite()) {
            return this
        }

        val safeSpeed = max(0f, speedMs)

        if (lastTimestampMs == null || lastLatitude == null || lastLongitude == null) {
            return copy(
                startedAtMs = timestampMs,
                lastLatitude = latitude,
                lastLongitude = longitude,
                lastTimestampMs = timestampMs,
                fixCount = 1,
                maxSpeedMs = if (safeSpeed >= MOVING_SPEED_THRESHOLD_MS) safeSpeed else 0f,
            )
        }

        if (timestampMs <= lastTimestampMs) {
            return this
        }

        val dtMs = timestampMs - lastTimestampMs
        val nextElapsedMs = elapsedMs + dtMs
        val isMoving = safeSpeed >= MOVING_SPEED_THRESHOLD_MS

        var nextTripDist = tripDistanceMeters
        var nextOdo = odometerMeters
        var nextMovingMs = movingMs
        var nextMaxSpeed = maxSpeedMs

        if (isMoving) {
            val deltaDist = GeoMath.haversineMeters(lastLatitude, lastLongitude, latitude, longitude)
            nextTripDist += deltaDist
            nextOdo += deltaDist
            nextMovingMs += dtMs
            nextMaxSpeed = max(nextMaxSpeed, safeSpeed)
        }

        val nextMovingAvg = if (nextMovingMs > 0L) {
            (nextTripDist / (nextMovingMs / 1000.0)).toFloat()
        } else {
            0f
        }
        val nextTotalAvg = if (nextElapsedMs > 0L) {
            (nextTripDist / (nextElapsedMs / 1000.0)).toFloat()
        } else {
            0f
        }

        return copy(
            tripDistanceMeters = nextTripDist,
            odometerMeters = nextOdo,
            maxSpeedMs = nextMaxSpeed,
            elapsedMs = nextElapsedMs,
            movingMs = nextMovingMs,
            movingAvgSpeedMs = nextMovingAvg,
            totalAvgSpeedMs = nextTotalAvg,
            lastLatitude = latitude,
            lastLongitude = longitude,
            lastTimestampMs = timestampMs,
            fixCount = fixCount + 1,
        )
    }

    fun resetTrip(): TripAccumulator = TripAccumulator(odometerMeters = odometerMeters)

    fun setOdometer(meters: Double): TripAccumulator {
        require(meters.isFinite() && meters >= 0.0) {
            "Odometer value must be a finite non-negative number"
        }
        return copy(odometerMeters = meters)
    }

    companion object {
        const val MOVING_SPEED_THRESHOLD_MS: Float = 0.5f
    }
}
