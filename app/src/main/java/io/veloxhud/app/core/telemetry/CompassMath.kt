package io.veloxhud.app.core.telemetry

import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

object CompassMath {
    /**
     * Computes tilt-compensated azimuth in degrees [0, 360) (0 = North, 90 = East)
     * from a 3x3 row-major device-to-world ENU rotation matrix [rotationMatrix].
     *
     * [displayRotationQuarterTurns] matches Surface.ROTATION_0/90/180/270 (0, 1, 2, 3).
     * Uses continuous horizontal projection `screenUp * topEdge + backCam(-Z)` so azimuth
     * remains free of gimbal lock across flat, handheld, and upright windshield mounts.
     */
    fun computeTiltCompensatedAzimuth(
        rotationMatrix: FloatArray,
        displayRotationQuarterTurns: Int = 0,
    ): Float? {
        if (rotationMatrix.size < 9) return null
        for (i in 0 until 9) {
            if (!rotationMatrix[i].isFinite()) return null
        }

        val quarterTurns = ((displayRotationQuarterTurns % 4) + 4) % 4
        val topE: Float
        val topN: Float
        when (quarterTurns) {
            1 -> {
                // Landscape left (ROTATION_90): +X is top of screen
                topE = rotationMatrix[0]
                topN = rotationMatrix[3]
            }
            2 -> {
                // Reverse portrait (ROTATION_180): -Y is top of screen
                topE = -rotationMatrix[1]
                topN = -rotationMatrix[4]
            }
            3 -> {
                // Landscape right (ROTATION_270): -X is top of screen
                topE = -rotationMatrix[0]
                topN = -rotationMatrix[3]
            }
            else -> {
                // Natural portrait (ROTATION_0): +Y is top of screen
                topE = rotationMatrix[1]
                topN = rotationMatrix[4]
            }
        }

        // Back camera (-Z) unit vector in world ENU
        val backE = -rotationMatrix[2]
        val backN = -rotationMatrix[5]
        // Dot product of screen normal (+Z) with world Up
        val screenUp = rotationMatrix[8]

        var fwdE: Float
        var fwdN: Float
        if (screenUp >= 0f) {
            fwdE = screenUp * topE + backE
            fwdN = screenUp * topN + backN
        } else {
            fwdE = backE
            fwdN = backN
        }

        if (hypot(fwdE.toDouble(), fwdN.toDouble()) < 0.15) {
            fwdE = if (screenUp >= 0f) topE else -topE
            fwdN = if (screenUp >= 0f) topN else -topN
        }

        if (hypot(fwdE.toDouble(), fwdN.toDouble()) < 1e-4) {
            return null
        }

        val deg = Math.toDegrees(atan2(fwdE.toDouble(), fwdN.toDouble())).toFloat()
        return normalizeDeg(deg)
    }

    fun normalizeDeg(deg: Float): Float {
        if (!deg.isFinite()) return 0f
        val m = deg % 360f
        val normalized = if (m < 0f) m + 360f else m
        return if (normalized >= 360f || normalized == -0f) 0f else normalized
    }

    /**
     * Signed shortest angular delta in [-180, 180) from [fromDeg] to [toDeg].
     */
    fun shortestArcDelta(fromDeg: Float, toDeg: Float): Float {
        if (!fromDeg.isFinite() || !toDeg.isFinite()) return 0f
        val fromNorm = normalizeDeg(fromDeg)
        val toNorm = normalizeDeg(toDeg)
        val delta = ((toNorm - fromNorm + 540f) % 360f) - 180f
        return if (delta == -0f) 0f else delta
    }

    /**
     * Advances an unbounded cumulative heading angle toward [targetNormalizedDeg]
     * along the shortest angular arc, preventing 359° <-> 1° spin-back artifacts.
     */
    fun shortestArcStep(cumulativeDeg: Float, targetNormalizedDeg: Float): Float {
        if (!cumulativeDeg.isFinite() || !targetNormalizedDeg.isFinite()) {
            return if (cumulativeDeg.isFinite()) cumulativeDeg else 0f
        }
        return cumulativeDeg + shortestArcDelta(cumulativeDeg, targetNormalizedDeg)
    }
}

/**
 * Circular sin/cos low-pass filter for compass headings, handling 359° <-> 0° wraparound seamlessly.
 */
class CircularHeadingSmoother(
    alpha: Float = 0.28f,
) {
    private val alpha: Double = alpha.toDouble().coerceIn(0.01, 1.0)
    private var initialized: Boolean = false
    private var smoothSin: Double = 0.0
    private var smoothCos: Double = 1.0

    val currentHeadingDeg: Float?
        get() = if (!initialized) {
            null
        } else {
            CompassMath.normalizeDeg((atan2(smoothSin, smoothCos) * 180.0 / PI).toFloat())
        }

    fun update(headingDeg: Float): Float {
        if (!headingDeg.isFinite()) return currentHeadingDeg ?: 0f
        val rad = CompassMath.normalizeDeg(headingDeg).toDouble() * PI / 180.0
        val s = sin(rad)
        val c = cos(rad)
        if (!initialized) {
            smoothSin = s
            smoothCos = c
            initialized = true
        } else {
            smoothSin += (s - smoothSin) * alpha
            smoothCos += (c - smoothCos) * alpha
        }
        return CompassMath.normalizeDeg((atan2(smoothSin, smoothCos) * 180.0 / PI).toFloat())
    }

    fun reset() {
        initialized = false
        smoothSin = 0.0
        smoothCos = 1.0
    }
}
