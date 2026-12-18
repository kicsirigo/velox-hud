package io.veloxhud.app.core

import io.veloxhud.app.core.telemetry.TripAccumulator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TripAccumulatorTest {
    @Test
    fun accumulatesDistanceOdometerMaxAndAverageSpeeds() {
        var trip = TripAccumulator(odometerMeters = 10_000.0)
        // Move north ~111.2m in 10s (~11.1 m/s)
        trip = trip
            .accumulate(47.0000, 19.0000, speedMs = 11.1f, timestampMs = 1_000L)
            .accumulate(47.0010, 19.0000, speedMs = 15.0f, timestampMs = 11_000L)

        assertEquals(111.2, trip.tripDistanceMeters, 1.0)
        assertEquals(10_111.2, trip.odometerMeters, 1.0)
        assertEquals(15.0f, trip.maxSpeedMs, 1e-4f)
        assertEquals(10_000L, trip.elapsedMs)
        assertEquals(10_000L, trip.movingMs)
        assertEquals(11.12f, trip.movingAvgSpeedMs, 0.2f)
        assertEquals(11.12f, trip.totalAvgSpeedMs, 0.2f)

        // Wait stationary for 10s at a red light: GPS drifts slightly but speed < 0.5 m/s
        val distBeforeStop = trip.tripDistanceMeters
        trip = trip.accumulate(47.00102, 19.00002, speedMs = 0.2f, timestampMs = 21_000L)

        // Ghost distance must NOT be added while stopped
        assertEquals(distBeforeStop, trip.tripDistanceMeters, 1e-6)
        assertEquals(20_000L, trip.elapsedMs)
        assertEquals(10_000L, trip.movingMs)
        // Total avg halves while moving avg stays unchanged
        assertTrue(trip.totalAvgSpeedMs < trip.movingAvgSpeedMs)
        assertEquals(trip.movingAvgSpeedMs / 2f, trip.totalAvgSpeedMs, 0.1f)
    }

    @Test
    fun resetTripPreservesOdometerAndSetOdometerValidatesInput() {
        val trip = TripAccumulator(odometerMeters = 5_000.0)
            .accumulate(47.0, 19.0, 10f, 1_000L)
            .accumulate(47.001, 19.0, 10f, 11_000L)

        val reset = trip.resetTrip()
        assertEquals(0.0, reset.tripDistanceMeters, 1e-6)
        assertEquals(0L, reset.elapsedMs)
        assertEquals(0f, reset.maxSpeedMs, 1e-6f)
        assertEquals(trip.odometerMeters, reset.odometerMeters, 1e-6)

        val updated = reset.setOdometer(42_000.0)
        assertEquals(42_000.0, updated.odometerMeters, 1e-6)
    }

    @Test(expected = IllegalArgumentException::class)
    fun setOdometerRejectsNegativeValue() {
        TripAccumulator().setOdometer(-1.0)
    }
}
