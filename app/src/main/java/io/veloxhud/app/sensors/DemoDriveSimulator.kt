package io.veloxhud.app.sensors

import android.hardware.SensorManager
import io.veloxhud.app.core.model.DriveScenario
import io.veloxhud.app.core.model.GnssFix
import io.veloxhud.app.core.telemetry.CompassMath
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.isActive
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

data class SimulatedFrame(
    val gnssFix: GnssFix?,
    val sensorSample: HardwareSensorSample,
)

/**
 * 60 Hz synthetic driving telemetry simulator for indoor / bench testing.
 *
 * Emits smooth IMU & compass samples at 60 Hz and matching GNSS fixes at 5 Hz
 * (every 12th frame) with realistic Budapest and Grossglockner Alpine coordinates.
 */
class DemoDriveSimulator {

    fun observeSimulation(scenario: DriveScenario): Flow<SimulatedFrame> = flow {
        val origin = scenarioOrigin(scenario)
        var lat = origin.startLat
        var lon = origin.startLon
        var altMsl = origin.startAltMsl
        var headingDeg = origin.startHeadingDeg
        var speedMs = 0f
        var frameIndex = 0L

        while (currentCoroutineContext().isActive) {
            val nowMs = System.currentTimeMillis()
            val tSec = frameIndex * DT_SEC.toDouble()

            val target = evaluateProfile(scenario, tSec)
            val prevSpeedMs = speedMs
            // Smooth first-order throttle/brake response so acceleration G is realistic.
            speedMs += (target.targetSpeedMs - speedMs) * SPEED_RESPONSE_ALPHA
            if (speedMs < 0.05f) speedMs = 0f

            val longitudinalAccelMs2 = ((speedMs - prevSpeedMs) / DT_SEC)
                .coerceIn(-7.5f, 5.5f)

            val yawRateDegPerSec = if (speedMs > 0.5f) target.yawRateDegPerSec else 0f
            headingDeg = CompassMath.normalizeDeg(headingDeg + yawRateDegPerSec * DT_SEC)

            val yawRateRadPerSec = Math.toRadians(yawRateDegPerSec.toDouble()).toFloat()
            val lateralAccelMs2 = (speedMs * yawRateRadPerSec).coerceIn(-8.5f, 8.5f)

            // Advance world position along current heading.
            val distanceStepM = speedMs * DT_SEC.toDouble()
            val headingRad = Math.toRadians(headingDeg.toDouble())
            val dLat = (distanceStepM * cos(headingRad)) / METERS_PER_DEG_LAT
            val cosLat = max(0.1, cos(Math.toRadians(lat)))
            val dLon = (distanceStepM * sin(headingRad)) / (METERS_PER_DEG_LAT * cosLat)
            lat += dLat
            lon += dLon

            // Update altitude from road slope.
            val gradeRad = Math.toRadians(target.roadGradeDeg.toDouble())
            altMsl += distanceStepM * sin(gradeRad)

            // Vehicle body roll & pitch from cornering/acceleration + road grade.
            val lateralG = lateralAccelMs2 / GRAVITY_MS2
            val longitudinalG = longitudinalAccelMs2 / GRAVITY_MS2
            val rawRollDeg = (lateralG * 6.5f + target.roadCamberDeg).coerceIn(-28f, 28f)
            val rawPitchDeg = (target.roadGradeDeg + longitudinalG * 3.5f).coerceIn(-25f, 25f)

            val gyroMaxDegPerSec = abs(yawRateDegPerSec).coerceAtMost(45f)
            val magneticHeading = CompassMath.normalizeDeg(headingDeg - origin.declinationDeg)

            val sensorSample = HardwareSensorSample(
                headingTrueDeg = headingDeg,
                magneticHeadingDeg = magneticHeading,
                linearAccelX = lateralAccelMs2,
                linearAccelY = longitudinalAccelMs2,
                linearAccelZ = (sin(tSec * 7.0) * 0.12).toFloat(),
                gyroMaxDegPerSec = gyroMaxDegPerSec,
                rawRollDeg = rawRollDeg,
                rawPitchDeg = rawPitchDeg,
                compassAccuracy = SensorManager.SENSOR_STATUS_ACCURACY_HIGH,
                timestampMs = nowMs,
            )

            val gnssFix = if (frameIndex % GNSS_FRAME_DIVISOR == 0L) {
                val satWave = ((sin(tSec * 0.25) + 1.0) * 2.0).toInt()
                val satsUsed = origin.baseSatsUsed + satWave
                val satsVisible = satsUsed + 6
                val accuracy = (3.1f + (abs(sin(tSec * 0.4)) * 1.4).toFloat())
                GnssFix(
                    latitude = lat,
                    longitude = lon,
                    accuracyMeters = accuracy,
                    dopplerSpeedMs = speedMs,
                    headingDeg = headingDeg,
                    altitudeMeters = altMsl + origin.geoidUndulationM,
                    timestampMs = nowMs,
                    satellitesUsed = satsUsed,
                    satellitesVisible = satsVisible,
                )
            } else {
                null
            }

            emit(SimulatedFrame(gnssFix = gnssFix, sensorSample = sensorSample))
            frameIndex++
            delay(FRAME_DELAY_MS)
        }
    }

    private data class ScenarioOrigin(
        val startLat: Double,
        val startLon: Double,
        val startAltMsl: Double,
        val startHeadingDeg: Float,
        val declinationDeg: Float,
        val geoidUndulationM: Double,
        val baseSatsUsed: Int,
    )

    private data class ProfileTarget(
        val targetSpeedMs: Float,
        val yawRateDegPerSec: Float,
        val roadGradeDeg: Float,
        val roadCamberDeg: Float,
    )

    private fun scenarioOrigin(scenario: DriveScenario): ScenarioOrigin = when (scenario) {
        DriveScenario.CITY_CRUISE -> ScenarioOrigin(
            // Central Budapest (Andrassy Ave / Erzsebet Square area)
            startLat = 47.4979,
            startLon = 19.0402,
            startAltMsl = 108.0,
            startHeadingDeg = 52f,
            declinationDeg = 5.4f,
            geoidUndulationM = 43.8,
            baseSatsUsed = 12,
        )

        DriveScenario.HIGHWAY_RUN -> ScenarioOrigin(
            // M1/M7 Motorway west of Budapest
            startLat = 47.4605,
            startLon = 18.9480,
            startAltMsl = 142.0,
            startHeadingDeg = 278f,
            declinationDeg = 5.3f,
            geoidUndulationM = 44.1,
            baseSatsUsed = 15,
        )

        DriveScenario.MOUNTAIN_PASS -> ScenarioOrigin(
            // Grossglockner High Alpine Road, Austria
            startLat = 47.0826,
            startLon = 12.8427,
            startAltMsl = 1840.0,
            startHeadingDeg = 195f,
            declinationDeg = 4.2f,
            geoidUndulationM = 47.2,
            baseSatsUsed = 13,
        )
    }

    private fun evaluateProfile(scenario: DriveScenario, tSec: Double): ProfileTarget =
        when (scenario) {
            DriveScenario.CITY_CRUISE -> {
                // 32-second urban cycle with smooth acceleration, boulevard cruise, and a brief stoplight.
                val cycle = tSec % 32.0
                val targetKmh = when {
                    cycle < 4.0 -> (cycle / 4.0) * 48.0
                    cycle < 13.0 -> 48.0 + 10.0 * sin((cycle - 4.0) * 0.55)
                    cycle < 17.5 -> 48.0 * (1.0 - (cycle - 13.0) / 4.5)
                    cycle < 20.5 -> 0.0 // Full stop to demonstrate ZUPT lock
                    cycle < 25.0 -> ((cycle - 20.5) / 4.5) * 56.0
                    else -> 52.0 + 6.0 * cos((cycle - 25.0) * 0.7)
                }
                val yawRate = (11.5 * sin(tSec * 0.34) + 5.0 * sin(tSec * 0.78)).toFloat()
                val grade = (1.5 * sin(tSec * 0.18)).toFloat()
                ProfileTarget(
                    targetSpeedMs = (targetKmh / 3.6).toFloat(),
                    yawRateDegPerSec = yawRate,
                    roadGradeDeg = grade,
                    roadCamberDeg = (1.0 * sin(tSec * 0.25)).toFloat(),
                )
            }

            DriveScenario.HIGHWAY_RUN -> {
                // Fast motorway sweep between 114 km/h and 164 km/h with overtaking surges.
                val targetKmh = 136.0 + 22.0 * sin(tSec * 0.22) + 8.0 * sin(tSec * 0.53)
                val yawRate = (4.2 * sin(tSec * 0.19) + 1.8 * cos(tSec * 0.41)).toFloat()
                val grade = (2.8 * sin(tSec * 0.14)).toFloat()
                ProfileTarget(
                    targetSpeedMs = (targetKmh / 3.6).toFloat(),
                    yawRateDegPerSec = yawRate,
                    roadGradeDeg = grade,
                    roadCamberDeg = (1.2 * sin(tSec * 0.19)).toFloat(),
                )
            }

            DriveScenario.MOUNTAIN_PASS -> {
                // Spirited Alpine switchbacks: 36-86 km/h, strong cornering G, steep climbs/descents.
                val hairpinWave = sin(tSec * 0.48)
                val targetKmh = 62.0 + 24.0 * cos(tSec * 0.48) - 8.0 * abs(hairpinWave)
                val yawRate = (26.0 * hairpinWave + 8.5 * sin(tSec * 1.05)).toFloat()
                val grade = (7.5 * sin(tSec * 0.12) + 2.0 * cos(tSec * 0.31)).toFloat()
                ProfileTarget(
                    targetSpeedMs = (targetKmh.coerceIn(28.0, 92.0) / 3.6).toFloat(),
                    yawRateDegPerSec = yawRate,
                    roadGradeDeg = grade,
                    roadCamberDeg = (3.0 * hairpinWave).toFloat(),
                )
            }
        }

    companion object {
        private const val FRAME_DELAY_MS: Long = 16L
        private const val DT_SEC: Float = 1f / 60f
        private const val GNSS_FRAME_DIVISOR: Long = 12L // 60 Hz / 12 = 5 Hz
        private const val SPEED_RESPONSE_ALPHA: Float = 0.08f
        private const val GRAVITY_MS2: Float = 9.80665f
        private const val METERS_PER_DEG_LAT: Double = 111_320.0
    }
}
