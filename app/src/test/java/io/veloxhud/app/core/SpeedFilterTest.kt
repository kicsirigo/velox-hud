package io.veloxhud.app.core

import io.veloxhud.app.core.model.GnssFix
import io.veloxhud.app.core.model.SignalState
import io.veloxhud.app.core.telemetry.SpeedFilter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SpeedFilterTest {
    private fun fix(
        lat: Double = 47.4979,
        lon: Double = 19.0402,
        acc: Float = 5f,
        doppler: Float? = 0f,
        heading: Float? = 0f,
        ts: Long = 1_000L,
    ) = GnssFix(
        latitude = lat,
        longitude = lon,
        accuracyMeters = acc,
        dopplerSpeedMs = doppler,
        headingDeg = heading,
        altitudeMeters = 150.0,
        timestampMs = ts,
    )

    @Test
    fun stationaryZuptLocksCleanlyToZeroAndIgnoresShaking() {
        var filter = SpeedFilter()
            .updateWithGnss(fix(doppler = 0f, ts = 1_000L))
            .updateWithGnss(fix(lat = 47.497905, lon = 19.040205, doppler = 0.9f, ts = 2_000L))

        // < 1.5 m/s with tiny displacement snaps to 0
        assertEquals(0f, filter.speedMs, 1e-4f)
        assertEquals(SignalState.LOCKED, filter.signalState)

        // Violent linear acceleration while stationary must never create ghost speed
        var now = 2_000L
        repeat(20) {
            now += 50L
            filter = filter.predictWithImu(
                linearAccelMs2 = 25f,
                gyroMaxDegPerSec = 10f,
                dtSec = 0.05f,
                nowMs = now,
            )
        }
        assertEquals(0f, filter.speedMs, 1e-4f)
    }

    @Test
    fun gyroShakeRejectionPreventsSpeedSpikeEvenWhileMoving() {
        var filter = SpeedFilter()
            .updateWithGnss(fix(doppler = 15f, ts = 1_000L))
            .updateWithGnss(fix(lat = 47.4981, doppler = 15f, ts = 2_000L))

        val speedBeforeShake = filter.speedMs
        assertTrue(speedBeforeShake > 13f)

        // High angular rate (> 90 deg/s) indicates phone handling/shake — must reject IMU accel integration
        var now = 2_000L
        repeat(10) {
            now += 50L
            filter = filter.predictWithImu(
                linearAccelMs2 = 8.5f,
                gyroMaxDegPerSec = 140f,
                dtSec = 0.05f,
                nowMs = now,
            )
        }
        assertEquals(speedBeforeShake, filter.speedMs, 0.05f)
    }

    @Test
    fun normalAccelerationIntegratesSmoothlyBetweenGnssFixes() {
        var filter = SpeedFilter()
            .updateWithGnss(fix(doppler = 10f, ts = 1_000L))
            .updateWithGnss(fix(lat = 47.4980, doppler = 10f, ts = 2_000L))

        val baseline = filter.speedMs
        var now = 2_000L
        repeat(10) {
            now += 50L
            filter = filter.predictWithImu(
                linearAccelMs2 = 3.0f,
                gyroMaxDegPerSec = 5f,
                dtSec = 0.05f,
                nowMs = now,
            )
        }
        assertTrue("Expected speed to rise under smooth acceleration", filter.speedMs > baseline + 0.5f)
    }

    @Test
    fun fastZeroConvergenceReachesZeroWithinOnePointFiveSecondsOnStop() {
        var filter = SpeedFilter()
            .updateWithGnss(fix(doppler = 16.7f, ts = 1_000L))
            .updateWithGnss(fix(lat = 47.49805, doppler = 16.7f, ts = 2_000L))

        assertTrue(filter.speedMs > 15f)

        // Vehicle comes to a stop: two 500ms-spaced zero fixes (1.0s total < 1.5s)
        filter = filter
            .updateWithGnss(fix(lat = 47.49805, doppler = 0f, ts = 2_500L))
            .updateWithGnss(fix(lat = 47.49805, doppler = 0f, ts = 3_000L))

        assertEquals(0f, filter.speedMs, 1e-4f)
    }

    @Test
    fun accuracyGateDegradesToWeakAboveThirtyFiveMeters() {
        val locked = SpeedFilter().updateWithGnss(fix(acc = 12f, doppler = 10f, ts = 1_000L))
        assertEquals(SignalState.LOCKED, locked.signalState)

        val weak = locked.updateWithGnss(fix(acc = 45f, doppler = null, ts = 2_000L))
        assertEquals(SignalState.WEAK, weak.signalState)
        // Weak fix without Doppler must not corrupt speed
        assertEquals(locked.speedMs, weak.speedMs, 1e-4f)
    }

    @Test
    fun stalenessDecaysSpeedAndMarksLostAfterSixSeconds() {
        var filter = SpeedFilter()
            .updateWithGnss(fix(doppler = 20f, ts = 1_000L))
            .updateWithGnss(fix(lat = 47.4981, doppler = 20f, ts = 2_000L))

        val initialSpeed = filter.speedMs
        assertEquals(SignalState.LOCKED, filter.signalState)

        // 4 seconds after last fix -> WEAK and decaying
        filter = filter.tickStaleness(6_000L)
        assertEquals(SignalState.WEAK, filter.signalState)
        assertTrue(filter.speedMs < initialSpeed)

        // > 6 seconds after last fix -> LOST and speed == 0
        filter = filter.tickStaleness(8_500L)
        assertEquals(SignalState.LOST, filter.signalState)
        assertEquals(0f, filter.speedMs, 1e-4f)
    }
}
