package io.veloxhud.app.core.units

import io.veloxhud.app.core.model.AltitudeUnit
import io.veloxhud.app.core.model.DistanceUnit
import io.veloxhud.app.core.model.SpeedUnit
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToLong

object UnitConversions {
    private const val MS_TO_KMH = 3.6
    private const val MS_TO_MPH = 2.2369362920544
    private const val MS_TO_KNOTS = 1.9438444924406

    private const val M_TO_KM = 0.001
    private const val M_TO_MI = 0.00062137119223733
    private const val M_TO_NM = 0.00053995680345572

    private const val M_TO_FT = 3.2808398950131

    private fun speedFactor(unit: SpeedUnit): Double = when (unit) {
        SpeedUnit.KMH -> MS_TO_KMH
        SpeedUnit.MPH -> MS_TO_MPH
        SpeedUnit.KNOTS -> MS_TO_KNOTS
    }

    private fun distanceFactor(unit: DistanceUnit): Double = when (unit) {
        DistanceUnit.KM -> M_TO_KM
        DistanceUnit.MI -> M_TO_MI
        DistanceUnit.NM -> M_TO_NM
    }

    private fun altitudeFactor(unit: AltitudeUnit): Double = when (unit) {
        AltitudeUnit.METERS -> 1.0
        AltitudeUnit.FEET -> M_TO_FT
    }

    fun msToSpeed(speedMs: Float, unit: SpeedUnit): Float {
        if (!speedMs.isFinite()) return 0f
        return (speedMs.toDouble() * speedFactor(unit)).toFloat()
    }

    fun speedToMs(speedValue: Float, unit: SpeedUnit): Float {
        if (!speedValue.isFinite()) return 0f
        return (speedValue.toDouble() / speedFactor(unit)).toFloat()
    }

    fun speedToMs(speedValue: Int, unit: SpeedUnit): Float =
        speedToMs(speedValue.toFloat(), unit)

    fun metersToDistance(meters: Double, unit: DistanceUnit): Double {
        if (!meters.isFinite()) return 0.0
        return meters * distanceFactor(unit)
    }

    fun distanceToMeters(distanceValue: Double, unit: DistanceUnit): Double {
        if (!distanceValue.isFinite()) return 0.0
        return distanceValue / distanceFactor(unit)
    }

    fun metersToAltitude(meters: Double, unit: AltitudeUnit): Double {
        if (!meters.isFinite()) return 0.0
        return meters * altitudeFactor(unit)
    }

    fun formatSpeed(speedMs: Float, unit: SpeedUnit, decimals: Int = 0): String {
        val safeMs = if (speedMs.isFinite()) max(0f, speedMs) else 0f
        val converted = msToSpeed(safeMs, unit).toDouble()
        val safeDecimals = decimals.coerceIn(0, 4)
        return String.format(Locale.US, "%.${safeDecimals}f", converted)
    }

    fun formatDistance(meters: Double, unit: DistanceUnit, decimals: Int = 1): String {
        val safeMeters = if (meters.isFinite()) max(0.0, meters) else 0.0
        val converted = metersToDistance(safeMeters, unit)
        val safeDecimals = decimals.coerceIn(0, 4)
        return String.format(Locale.US, "%.${safeDecimals}f", converted)
    }

    fun formatOdometer(meters: Double, unit: DistanceUnit): String {
        val safeMeters = if (meters.isFinite()) max(0.0, meters) else 0.0
        val wholeUnits = metersToDistance(safeMeters, unit).toLong().coerceIn(0L, 999_999L)
        return String.format(Locale.US, "%06d", wholeUnits)
    }

    fun formatAltitude(meters: Double?, unit: AltitudeUnit): String {
        if (meters == null || !meters.isFinite()) return "--"
        val rounded = metersToAltitude(meters, unit).roundToLong()
        return "$rounded ${unit.label}"
    }

    fun formatDuration(durationMs: Long): String {
        val totalSeconds = (max(0L, durationMs) / 1000L)
        val hours = totalSeconds / 3600L
        val minutes = (totalSeconds % 3600L) / 60L
        val seconds = totalSeconds % 60L
        return if (hours > 0L) {
            String.format(Locale.US, "%02d:%02d:%02d", hours, minutes, seconds)
        } else {
            String.format(Locale.US, "%02d:%02d", minutes, seconds)
        }
    }
}
