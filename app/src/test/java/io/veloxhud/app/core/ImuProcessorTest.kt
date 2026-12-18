package io.veloxhud.app.core

import io.veloxhud.app.core.telemetry.ImuProcessor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ImuProcessorTest {
    @Test
    fun convertsLinearAccelerationToGUnitsAndTracksPeakG() {
        var imu = ImuProcessor(lpfAlpha = 1.0f)
        imu = imu.process(
            linearAccelXMs2 = 0f,
            linearAccelYMs2 = ImuProcessor.STANDARD_GRAVITY_MS2,
            linearAccelZMs2 = 0f,
            rawRollDeg = 5f,
            rawPitchDeg = -3f,
        )

        assertEquals(1.0f, imu.dynamics.longitudinalG, 1e-3f)
        assertEquals(0.0f, imu.dynamics.lateralG, 1e-3f)
        assertEquals(1.0f, imu.dynamics.totalG, 1e-3f)
        assertEquals(1.0f, imu.dynamics.peakG, 1e-3f)
        assertEquals(5f, imu.dynamics.rollDeg, 1e-3f)
        assertEquals(-3f, imu.dynamics.pitchDeg, 1e-3f)

        // Lower G sample retains peakG
        imu = imu.process(0f, 0f, 0f, 5f, -3f)
        assertEquals(0f, imu.dynamics.totalG, 1e-3f)
        assertEquals(1.0f, imu.dynamics.peakG, 1e-3f)

        // resetPeakG zeroes peakG cleanly
        imu = imu.resetPeakG()
        assertEquals(0f, imu.dynamics.peakG, 1e-4f)
    }

    @Test
    fun tareZeroesRollAndPitchAndPersistsOffsets() {
        var imu = ImuProcessor(lpfAlpha = 1.0f)
            .process(0f, 0f, 0f, rawRollDeg = 12f, rawPitchDeg = -18f)
            .tare()

        assertEquals(12f, imu.tareRollDeg, 1e-4f)
        assertEquals(-18f, imu.tarePitchDeg, 1e-4f)
        assertEquals(0f, imu.dynamics.rollDeg, 1e-4f)
        assertEquals(0f, imu.dynamics.pitchDeg, 1e-4f)

        // Subsequent tilt of +4° roll / +2° pitch relative to mount reads +4° / +2°
        imu = imu.process(0f, 0f, 0f, rawRollDeg = 16f, rawPitchDeg = -16f)
        assertEquals(4f, imu.dynamics.rollDeg, 1e-3f)
        assertEquals(2f, imu.dynamics.pitchDeg, 1e-3f)

        // Restoring persisted tare offsets via withTare works cleanly
        val restored = ImuProcessor(lpfAlpha = 1.0f)
            .withTare(rollDeg = 12f, pitchDeg = -18f)
            .process(0f, 0f, 0f, rawRollDeg = 12f, rawPitchDeg = -18f)
        assertEquals(0f, restored.dynamics.rollDeg, 1e-3f)
        assertEquals(0f, restored.dynamics.pitchDeg, 1e-3f)
    }

    @Test
    fun lowPassFilterDampsHighFrequencyJitter() {
        var imu = ImuProcessor(lpfAlpha = 0.25f)
            .process(0f, 0f, 0f, 0f, 0f)

        // Single 1G spike should be damped to ~0.25G by LPF
        imu = imu.process(0f, ImuProcessor.STANDARD_GRAVITY_MS2, 0f, 0f, 0f)
        assertEquals(0.25f, imu.dynamics.longitudinalG, 0.02f)

        // Sustained 1G converges toward 1.0G
        repeat(25) {
            imu = imu.process(0f, ImuProcessor.STANDARD_GRAVITY_MS2, 0f, 0f, 0f)
        }
        assertTrue("Expected LPF to converge near 1G, got ${imu.dynamics.longitudinalG}", imu.dynamics.longitudinalG > 0.98f)
    }
}
