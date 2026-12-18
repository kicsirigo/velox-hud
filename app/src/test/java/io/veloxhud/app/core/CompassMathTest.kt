package io.veloxhud.app.core

import io.veloxhud.app.core.telemetry.CircularHeadingSmoother
import io.veloxhud.app.core.telemetry.CompassMath
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

class CompassMathTest {
    @Test
    fun flatDeviceReturnsExactAzimuthForAllFourDisplayRotations() {
        // Flat device: X = East, Y = North, Z = Up (identity ENU matrix)
        val identity = floatArrayOf(
            1f, 0f, 0f,
            0f, 1f, 0f,
            0f, 0f, 1f,
        )

        // ROTATION_0: +Y points North -> 0°
        assertEquals(0f, CompassMath.computeTiltCompensatedAzimuth(identity, 0)!!, 0.1f)
        // ROTATION_90: +X points East -> 90°
        assertEquals(90f, CompassMath.computeTiltCompensatedAzimuth(identity, 1)!!, 0.1f)
        // ROTATION_180: -Y points South -> 180°
        assertEquals(180f, CompassMath.computeTiltCompensatedAzimuth(identity, 2)!!, 0.1f)
        // ROTATION_270: -X points West -> 270°
        assertEquals(270f, CompassMath.computeTiltCompensatedAzimuth(identity, 3)!!, 0.1f)
    }

    @Test
    fun uprightWindshieldMountHasZeroGimbalLockInPortraitAndLandscape() {
        // Portrait upright facing North (back camera -Z points North, +Y points Up, +X points East)
        val uprightNorth = floatArrayOf(
            1f, 0f, 0f,
            0f, 0f, -1f,
            0f, 1f, 0f,
        )
        assertEquals(0f, CompassMath.computeTiltCompensatedAzimuth(uprightNorth, 0)!!, 0.1f)

        // Landscape left upright facing North (+X = Up, +Y = West, +Z = South -> back -Z = North)
        val landscapeUprightNorth = floatArrayOf(
            0f, -1f, 0f,
            0f, 0f, -1f,
            1f, 0f, 0f,
        )
        assertEquals(0f, CompassMath.computeTiltCompensatedAzimuth(landscapeUprightNorth, 1)!!, 0.1f)

        // Continuous pitch sweep from 0° (flat) to 90° (upright) facing East (90°):
        // X = South (0, -1, 0), Y = (cos t, 0, sin t), Z = (-sin t, 0, cos t)
        for (pitchDeg in 0..90 step 10) {
            val rad = pitchDeg * PI / 180.0
            val c = cos(rad).toFloat()
            val s = sin(rad).toFloat()
            val rot = floatArrayOf(
                0f, c, -s,
                -1f, 0f, 0f,
                0f, s, c,
            )
            val az = CompassMath.computeTiltCompensatedAzimuth(rot, 0)
            assertNotNull("Azimuth must never be null at tilt $pitchDeg°", az)
            assertEquals("Expected constant 90° East at tilt $pitchDeg°", 90f, az!!, 0.5f)
        }
    }

    @Test
    fun invalidMatricesReturnNull() {
        assertNull(CompassMath.computeTiltCompensatedAzimuth(FloatArray(4), 0))
        assertNull(CompassMath.computeTiltCompensatedAzimuth(FloatArray(9) { 0f }, 0))
        val nanMatrix = floatArrayOf(Float.NaN, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 1f)
        assertNull(CompassMath.computeTiltCompensatedAzimuth(nanMatrix, 0))
    }

    @Test
    fun shortestArcDeltaAndStepHandleNorthWraparound() {
        assertEquals(0f, CompassMath.normalizeDeg(360f), 1e-4f)
        assertEquals(350f, CompassMath.normalizeDeg(-10f), 1e-4f)

        assertEquals(10f, CompassMath.shortestArcDelta(355f, 5f), 1e-4f)
        assertEquals(-10f, CompassMath.shortestArcDelta(5f, 355f), 1e-4f)

        assertEquals(365f, CompassMath.shortestArcStep(355f, 5f), 1e-4f)
        assertEquals(-5f, CompassMath.shortestArcStep(5f, 355f), 1e-4f)
    }

    @Test
    fun circularHeadingSmootherHandlesWraparoundWithoutFlippingThroughSouth() {
        val smoother = CircularHeadingSmoother(alpha = 0.5f)
        assertEquals(358f, smoother.update(358f), 0.1f)

        val mid = smoother.update(2f)
        // Midpoint between 358° and 2° must be near 0° (NOT 180°!)
        val distFromNorth = minOf(mid, 360f - mid)
        assertTrue("Expected heading near 0°, got $mid", distFromNorth < 2.5f)

        smoother.reset()
        assertNull(smoother.currentHeadingDeg)
    }
}
