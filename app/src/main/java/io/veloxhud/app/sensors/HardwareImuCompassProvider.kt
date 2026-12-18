package io.veloxhud.app.sensors

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.LocationManager
import android.os.Handler
import android.os.HandlerThread
import androidx.core.content.ContextCompat
import io.veloxhud.app.core.telemetry.CompassMath
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.conflate
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot

data class HardwareSensorSample(
    val headingTrueDeg: Float?,
    val magneticHeadingDeg: Float?,
    val linearAccelX: Float,
    val linearAccelY: Float,
    val linearAccelZ: Float,
    val gyroMaxDegPerSec: Float,
    val rawRollDeg: Float,
    val rawPitchDeg: Float,
    val compassAccuracy: Int,
    val timestampMs: Long,
)

/**
 * High-rate hardware IMU + tilt-compensated True North compass provider.
 *
 * Runs all Android [SensorManager] listeners on a dedicated [HandlerThread]
 * (`VeloxSensors`) at [SensorManager.SENSOR_DELAY_GAME] (~50-100 Hz) so the UI thread
 * stays completely unblocked.
 */
class HardwareImuCompassProvider(context: Context) {

    private val appContext: Context = context.applicationContext
    private val sensorManager: SensorManager? =
        appContext.getSystemService(Context.SENSOR_SERVICE) as? SensorManager

    @Volatile
    private var declinationDeg: Float = 0f

    init {
        seedDeclinationFromLastKnownLocation()
    }

    /**
     * Updates magnetic declination using [GeomagneticField] so True North stays accurate
     * as the vehicle travels.
     */
    fun updateLocation(lat: Double, lon: Double, altMeters: Double = 0.0) {
        if (!lat.isFinite() || !lon.isFinite()) return
        val safeAlt = if (altMeters.isFinite()) altMeters.toFloat() else 0f
        try {
            val field = GeomagneticField(
                lat.toFloat(),
                lon.toFloat(),
                safeAlt,
                System.currentTimeMillis(),
            )
            val decl = field.declination
            if (decl.isFinite()) {
                declinationDeg = decl
            }
        } catch (_: Throwable) {
            // Keep previous declination on unexpected input.
        }
    }

    fun observeSensors(displayRotationProvider: () -> Int): Flow<HardwareSensorSample> =
        callbackFlow {
            val manager = sensorManager
            if (manager == null) {
                close()
                return@callbackFlow
            }

            val rotationVectorSensor = manager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
            val accelerometerSensor = manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
            val magnetometerSensor = manager.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD)
            val linearAccelSensor = manager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION)
            val gyroscopeSensor = manager.getDefaultSensor(Sensor.TYPE_GYROSCOPE)

            val useRotationFallback = rotationVectorSensor == null
            val useLinearAccelFallback = linearAccelSensor == null
            val needAccelerometer = useRotationFallback || useLinearAccelFallback

            val handlerThread = HandlerThread("VeloxSensors").apply { start() }
            val handler = Handler(handlerThread.looper)

            // Mutable state confined strictly to the VeloxSensors HandlerThread.
            val rotationMatrix = FloatArray(9).apply {
                this[0] = 1f
                this[4] = 1f
                this[8] = 1f
            }
            val remappedMatrix = FloatArray(9)
            var hasRotationMatrix = false

            val accelValues = FloatArray(3)
            var hasAccel = false
            val magValues = FloatArray(3)
            var hasMag = false

            val gravityEstimate = FloatArray(3)
            var gravityInitialized = false

            var linX = 0f
            var linY = 0f
            var linZ = 0f
            var gyroMaxDegPerSec = 0f
            var compassAccuracy = SensorManager.SENSOR_STATUS_UNRELIABLE
            var lastEmitMs = 0L

            fun emitSample(nowMs: Long) {
                if (nowMs - lastEmitMs < MIN_EMIT_INTERVAL_MS) return
                lastEmitMs = nowMs

                val displayRotation = normalizeQuarterTurns(displayRotationProvider())

                var magHeading: Float? = null
                var trueHeading: Float? = null
                var rawRollDeg = 0f
                var rawPitchDeg = 0f

                if (hasRotationMatrix) {
                    magHeading = CompassMath.computeTiltCompensatedAzimuth(
                        rotationMatrix,
                        displayRotation,
                    )
                    trueHeading = magHeading?.let {
                        CompassMath.normalizeDeg(it + declinationDeg)
                    }

                    val remapped = remapForDisplay(rotationMatrix, remappedMatrix, displayRotation)
                    val m = if (remapped) remappedMatrix else rotationMatrix
                    // World +Z (up) expressed in screen-aligned coordinates (Sx right, Sy up, Sz out of screen).
                    val gx = m[6].toDouble()
                    val gy = m[7].toDouble()
                    val gz = m[8].toDouble()
                    // Gimbal-lock-free roll & pitch valid for both flat and upright windshield mounts.
                    rawRollDeg = Math.toDegrees(atan2(-gx, hypot(gy, gz))).toFloat()
                    rawPitchDeg = Math.toDegrees(atan2(gy, gz)).toFloat()
                }

                val (screenLinX, screenLinY) = remapXYForDisplay(linX, linY, displayRotation)

                trySend(
                    HardwareSensorSample(
                        headingTrueDeg = trueHeading,
                        magneticHeadingDeg = magHeading,
                        linearAccelX = screenLinX,
                        linearAccelY = screenLinY,
                        linearAccelZ = linZ,
                        gyroMaxDegPerSec = gyroMaxDegPerSec,
                        rawRollDeg = rawRollDeg,
                        rawPitchDeg = rawPitchDeg,
                        compassAccuracy = compassAccuracy,
                        timestampMs = nowMs,
                    ),
                )
            }

            val listener = object : SensorEventListener {
                override fun onSensorChanged(event: SensorEvent) {
                    val nowMs = System.currentTimeMillis()
                    var shouldEmit = false

                    when (event.sensor.type) {
                        Sensor.TYPE_ROTATION_VECTOR -> {
                            SensorManager.getRotationMatrixFromVector(rotationMatrix, event.values)
                            hasRotationMatrix = true
                            shouldEmit = true
                        }

                        Sensor.TYPE_ACCELEROMETER -> {
                            val ax = event.values[0]
                            val ay = event.values[1]
                            val az = event.values[2]
                            accelValues[0] = ax
                            accelValues[1] = ay
                            accelValues[2] = az
                            hasAccel = true

                            if (useLinearAccelFallback) {
                                if (!gravityInitialized) {
                                    gravityEstimate[0] = ax
                                    gravityEstimate[1] = ay
                                    gravityEstimate[2] = az
                                    gravityInitialized = true
                                } else {
                                    gravityEstimate[0] = GRAVITY_LPF_ALPHA * gravityEstimate[0] +
                                        (1f - GRAVITY_LPF_ALPHA) * ax
                                    gravityEstimate[1] = GRAVITY_LPF_ALPHA * gravityEstimate[1] +
                                        (1f - GRAVITY_LPF_ALPHA) * ay
                                    gravityEstimate[2] = GRAVITY_LPF_ALPHA * gravityEstimate[2] +
                                        (1f - GRAVITY_LPF_ALPHA) * az
                                }
                                linX = ax - gravityEstimate[0]
                                linY = ay - gravityEstimate[1]
                                linZ = az - gravityEstimate[2]
                                shouldEmit = true
                            }

                            if (useRotationFallback && hasMag) {
                                if (SensorManager.getRotationMatrix(
                                        rotationMatrix,
                                        null,
                                        accelValues,
                                        magValues,
                                    )
                                ) {
                                    hasRotationMatrix = true
                                    shouldEmit = true
                                }
                            }
                        }

                        Sensor.TYPE_MAGNETIC_FIELD -> {
                            magValues[0] = event.values[0]
                            magValues[1] = event.values[1]
                            magValues[2] = event.values[2]
                            hasMag = true

                            if (useRotationFallback && hasAccel) {
                                if (SensorManager.getRotationMatrix(
                                        rotationMatrix,
                                        null,
                                        accelValues,
                                        magValues,
                                    )
                                ) {
                                    hasRotationMatrix = true
                                    shouldEmit = true
                                }
                            }
                        }

                        Sensor.TYPE_LINEAR_ACCELERATION -> {
                            linX = event.values[0]
                            linY = event.values[1]
                            linZ = event.values[2]
                            shouldEmit = true
                        }

                        Sensor.TYPE_GYROSCOPE -> {
                            val wxDeg = abs(event.values[0] * RAD_TO_DEG)
                            val wyDeg = abs(event.values[1] * RAD_TO_DEG)
                            val wzDeg = abs(event.values[2] * RAD_TO_DEG)
                            gyroMaxDegPerSec = maxOf(wxDeg, maxOf(wyDeg, wzDeg))
                        }
                    }

                    if (shouldEmit) {
                        emitSample(nowMs)
                    }
                }

                override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {
                    if (sensor == null) return
                    if (sensor.type == Sensor.TYPE_ROTATION_VECTOR ||
                        sensor.type == Sensor.TYPE_MAGNETIC_FIELD
                    ) {
                        compassAccuracy = accuracy
                    }
                }
            }

            if (rotationVectorSensor != null) {
                manager.registerListener(
                    listener,
                    rotationVectorSensor,
                    SensorManager.SENSOR_DELAY_GAME,
                    handler,
                )
            }
            if (useRotationFallback && magnetometerSensor != null) {
                manager.registerListener(
                    listener,
                    magnetometerSensor,
                    SensorManager.SENSOR_DELAY_GAME,
                    handler,
                )
            }
            if (linearAccelSensor != null) {
                manager.registerListener(
                    listener,
                    linearAccelSensor,
                    SensorManager.SENSOR_DELAY_GAME,
                    handler,
                )
            }
            if (needAccelerometer && accelerometerSensor != null) {
                manager.registerListener(
                    listener,
                    accelerometerSensor,
                    SensorManager.SENSOR_DELAY_GAME,
                    handler,
                )
            }
            if (gyroscopeSensor != null) {
                manager.registerListener(
                    listener,
                    gyroscopeSensor,
                    SensorManager.SENSOR_DELAY_GAME,
                    handler,
                )
            }

            awaitClose {
                try {
                    manager.unregisterListener(listener)
                } catch (_: Throwable) {
                    // Ignore cleanup errors on shutdown.
                }
                handlerThread.quitSafely()
            }
        }.conflate()

    @SuppressLint("MissingPermission")
    private fun seedDeclinationFromLastKnownLocation() {
        val fineGranted = ContextCompat.checkSelfPermission(
            appContext,
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        val coarseGranted = ContextCompat.checkSelfPermission(
            appContext,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        if (!fineGranted && !coarseGranted) return

        val locationManager =
            appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return
        try {
            val last = locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER) ?: return
            val alt = if (last.hasAltitude() && last.altitude.isFinite()) last.altitude else 0.0
            updateLocation(last.latitude, last.longitude, alt)
        } catch (_: SecurityException) {
            // Ignore if permission is revoked.
        } catch (_: IllegalArgumentException) {
            // Ignore if GPS_PROVIDER is absent.
        }
    }

    private fun normalizeQuarterTurns(turns: Int): Int {
        val mod = turns % 4
        return if (mod < 0) mod + 4 else mod
    }

    private fun remapForDisplay(
        src: FloatArray,
        dst: FloatArray,
        displayRotationQuarterTurns: Int,
    ): Boolean = when (displayRotationQuarterTurns) {
        1 -> SensorManager.remapCoordinateSystem(
            src,
            SensorManager.AXIS_MINUS_Y,
            SensorManager.AXIS_X,
            dst,
        )

        2 -> SensorManager.remapCoordinateSystem(
            src,
            SensorManager.AXIS_MINUS_X,
            SensorManager.AXIS_MINUS_Y,
            dst,
        )

        3 -> SensorManager.remapCoordinateSystem(
            src,
            SensorManager.AXIS_Y,
            SensorManager.AXIS_MINUS_X,
            dst,
        )

        else -> {
            src.copyInto(dst)
            true
        }
    }

    private fun remapXYForDisplay(
        ax: Float,
        ay: Float,
        displayRotationQuarterTurns: Int,
    ): Pair<Float, Float> = when (displayRotationQuarterTurns) {
        1 -> (-ay) to ax
        2 -> (-ax) to (-ay)
        3 -> ay to (-ax)
        else -> ax to ay
    }

    companion object {
        private const val GRAVITY_LPF_ALPHA: Float = 0.8f
        private const val RAD_TO_DEG: Float = (180.0 / PI).toFloat()
        private const val MIN_EMIT_INTERVAL_MS: Long = 10L
    }
}
