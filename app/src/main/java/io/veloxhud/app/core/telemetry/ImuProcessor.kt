package io.veloxhud.app.core.telemetry

import io.veloxhud.app.core.model.ImuDynamics
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.sin

/**
 * Processes linear acceleration (m/s² -> G units) and rotation-vector roll/pitch (deg),
 * applies mounting tare offsets, low-pass filters sensor jitter, and latches peak total G.
 */
data class ImuProcessor(
    val tareRollDeg: Float = 0f,
    val tarePitchDeg: Float = 0f,
    val rawRollDeg: Float = 0f,
    val rawPitchDeg: Float = 0f,
    val filteredLongitudinalG: Float = 0f,
    val filteredLateralG: Float = 0f,
    val filteredRollDeg: Float = 0f,
    val filteredPitchDeg: Float = 0f,
    val peakG: Float = 0f,
    val initialized: Boolean = false,
    val lpfAlpha: Float = DEFAULT_LPF_ALPHA,
) {
    val dynamics: ImuDynamics
        get() = ImuDynamics(
            longitudinalG = filteredLongitudinalG,
            lateralG = filteredLateralG,
            totalG = hypot(filteredLongitudinalG.toDouble(), filteredLateralG.toDouble()).toFloat(),
            peakG = peakG,
            rollDeg = filteredRollDeg,
            pitchDeg = filteredPitchDeg,
        )

    fun process(
        linearAccelXMs2: Float,
        linearAccelYMs2: Float,
        linearAccelZMs2: Float,
        rawRollDeg: Float,
        rawPitchDeg: Float,
    ): ImuProcessor {
        if (
            !linearAccelXMs2.isFinite() ||
            !linearAccelYMs2.isFinite() ||
            !linearAccelZMs2.isFinite() ||
            !rawRollDeg.isFinite() ||
            !rawPitchDeg.isFinite()
        ) {
            return this
        }

        // Project device-frame linear acceleration into leveled vehicle horizontal frame using tare offsets
        val pitchRad = -tarePitchDeg.toDouble() * DEG_TO_RAD
        val rollRad = -tareRollDeg.toDouble() * DEG_TO_RAD

        val cosP = cos(pitchRad)
        val sinP = sin(pitchRad)
        val y1 = linearAccelYMs2 * cosP - linearAccelZMs2 * sinP
        val z1 = linearAccelYMs2 * sinP + linearAccelZMs2 * cosP

        val cosR = cos(rollRad)
        val sinR = sin(rollRad)
        val lateralMs2 = (linearAccelXMs2 * cosR + z1 * sinR).toFloat()
        val longitudinalMs2 = y1.toFloat()

        val sampleLateralG = lateralMs2 / STANDARD_GRAVITY_MS2
        val sampleLongitudinalG = longitudinalMs2 / STANDARD_GRAVITY_MS2
        val sampleRollDeg = rawRollDeg - tareRollDeg
        val samplePitchDeg = rawPitchDeg - tarePitchDeg

        val alpha = lpfAlpha.coerceIn(0.01f, 1f)
        val nextLongitudinalG: Float
        val nextLateralG: Float
        val nextRollDeg: Float
        val nextPitchDeg: Float

        if (!initialized) {
            nextLongitudinalG = sampleLongitudinalG
            nextLateralG = sampleLateralG
            nextRollDeg = sampleRollDeg
            nextPitchDeg = samplePitchDeg
        } else {
            nextLongitudinalG = filteredLongitudinalG + alpha * (sampleLongitudinalG - filteredLongitudinalG)
            nextLateralG = filteredLateralG + alpha * (sampleLateralG - filteredLateralG)
            nextRollDeg = filteredRollDeg + alpha * (sampleRollDeg - filteredRollDeg)
            nextPitchDeg = filteredPitchDeg + alpha * (samplePitchDeg - filteredPitchDeg)
        }

        val totalG = hypot(nextLongitudinalG.toDouble(), nextLateralG.toDouble()).toFloat()
        val nextPeakG = max(peakG, totalG)

        return copy(
            rawRollDeg = rawRollDeg,
            rawPitchDeg = rawPitchDeg,
            filteredLongitudinalG = nextLongitudinalG,
            filteredLateralG = nextLateralG,
            filteredRollDeg = nextRollDeg,
            filteredPitchDeg = nextPitchDeg,
            peakG = nextPeakG,
            initialized = true,
        )
    }

    /**
     * Captures the current raw roll/pitch orientation as zero reference.
     */
    fun tare(): ImuProcessor = copy(
        tareRollDeg = rawRollDeg,
        tarePitchDeg = rawPitchDeg,
        filteredRollDeg = 0f,
        filteredPitchDeg = 0f,
    )

    /**
     * Restores persisted tare offsets (e.g., from AppSettings).
     */
    fun withTare(rollDeg: Float, pitchDeg: Float): ImuProcessor {
        if (!rollDeg.isFinite() || !pitchDeg.isFinite()) return this
        return copy(
            tareRollDeg = rollDeg,
            tarePitchDeg = pitchDeg,
            filteredRollDeg = if (initialized) rawRollDeg - rollDeg else 0f,
            filteredPitchDeg = if (initialized) rawPitchDeg - pitchDeg else 0f,
        )
    }

    fun resetPeakG(): ImuProcessor = copy(peakG = 0f)

    companion object {
        const val STANDARD_GRAVITY_MS2: Float = 9.80665f
        const val DEFAULT_LPF_ALPHA: Float = 0.25f
        private const val DEG_TO_RAD: Double = PI / 180.0
    }
}
