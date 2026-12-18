package io.veloxhud.app.sensors

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.GnssStatus
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import androidx.core.content.ContextCompat
import androidx.core.location.LocationListenerCompat
import io.veloxhud.app.core.model.GnssFix
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import java.util.concurrent.atomic.AtomicReference

/**
 * Pure Android [LocationManager.GPS_PROVIDER] GNSS provider.
 *
 * Uses zero Google Play Services so it operates 100% offline (including Airplane Mode)
 * with zero network or Wi-Fi prompts.
 */
class DirectGnssProvider(private val context: Context) {

    private val appContext: Context = context.applicationContext
    private val locationManager: LocationManager? =
        appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager

    fun hasLocationPermission(): Boolean {
        val fineGranted = ContextCompat.checkSelfPermission(
            appContext,
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        val coarseGranted = ContextCompat.checkSelfPermission(
            appContext,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        return fineGranted || coarseGranted
    }

    @SuppressLint("MissingPermission")
    fun getLastKnownFix(): GnssFix? {
        if (!hasLocationPermission()) return null
        val manager = locationManager ?: return null
        return try {
            val location = manager.getLastKnownLocation(LocationManager.GPS_PROVIDER)
            location?.toGnssFix(satellitesUsed = null, satellitesVisible = null)
        } catch (_: SecurityException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    @SuppressLint("MissingPermission")
    fun observeFixes(): Flow<GnssFix> = callbackFlow {
        if (!hasLocationPermission()) {
            close()
            return@callbackFlow
        }
        val manager = locationManager
        if (manager == null) {
            close()
            return@callbackFlow
        }

        val satellitesUsedRef = AtomicReference<Int?>(null)
        val satellitesVisibleRef = AtomicReference<Int?>(null)

        val handlerThread = HandlerThread("VeloxGnss").apply { start() }
        val handler = Handler(handlerThread.looper)

        val gnssStatusCallback = object : GnssStatus.Callback() {
            override fun onSatelliteStatusChanged(status: GnssStatus) {
                val visible = status.satelliteCount
                var used = 0
                for (i in 0 until visible) {
                    if (status.usedInFix(i)) {
                        used++
                    }
                }
                satellitesUsedRef.set(used)
                satellitesVisibleRef.set(visible)
            }

            override fun onStopped() {
                satellitesUsedRef.set(0)
                satellitesVisibleRef.set(0)
            }
        }

        val locationListener = object : LocationListenerCompat {
            override fun onLocationChanged(location: Location) {
                trySend(
                    location.toGnssFix(
                        satellitesUsed = satellitesUsedRef.get(),
                        satellitesVisible = satellitesVisibleRef.get(),
                    ),
                )
            }
        }

        var gnssRegistered = false
        var locationRegistered = false

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                gnssRegistered = manager.registerGnssStatusCallback(
                    { runnable -> handler.post(runnable) },
                    gnssStatusCallback,
                )
            } else {
                @Suppress("DEPRECATION")
                gnssRegistered = manager.registerGnssStatusCallback(gnssStatusCallback, handler)
            }
        } catch (_: SecurityException) {
            gnssRegistered = false
        } catch (_: IllegalArgumentException) {
            gnssRegistered = false
        }

        try {
            if (manager.allProviders.contains(LocationManager.GPS_PROVIDER)) {
                manager.requestLocationUpdates(
                    LocationManager.GPS_PROVIDER,
                    MIN_TIME_MS,
                    MIN_DISTANCE_M,
                    locationListener,
                    handlerThread.looper,
                )
                locationRegistered = true
            } else {
                close()
            }
        } catch (_: SecurityException) {
            close()
        } catch (_: IllegalArgumentException) {
            close()
        }

        awaitClose {
            if (locationRegistered) {
                try {
                    manager.removeUpdates(locationListener)
                } catch (_: Throwable) {
                    // Ignore cleanup errors on shutdown.
                }
            }
            if (gnssRegistered) {
                try {
                    manager.unregisterGnssStatusCallback(gnssStatusCallback)
                } catch (_: Throwable) {
                    // Ignore cleanup errors on shutdown.
                }
            }
            handlerThread.quitSafely()
        }
    }

    private fun Location.toGnssFix(
        satellitesUsed: Int?,
        satellitesVisible: Int?,
    ): GnssFix {
        val safeAccuracy = if (hasAccuracy() && accuracy.isFinite() && accuracy >= 0f) {
            accuracy
        } else {
            FALLBACK_ACCURACY_METERS
        }
        val safeSpeed = if (hasSpeed() && speed.isFinite() && speed >= 0f) {
            speed
        } else {
            null
        }
        val safeHeading = if (hasBearing() && bearing.isFinite()) {
            bearing
        } else {
            null
        }
        val safeAltitude = if (hasAltitude() && altitude.isFinite()) {
            altitude
        } else {
            null
        }
        val safeTimestamp = if (time > 0L) time else System.currentTimeMillis()

        return GnssFix(
            latitude = latitude,
            longitude = longitude,
            accuracyMeters = safeAccuracy,
            dopplerSpeedMs = safeSpeed,
            headingDeg = safeHeading,
            altitudeMeters = safeAltitude,
            timestampMs = safeTimestamp,
            satellitesUsed = satellitesUsed,
            satellitesVisible = satellitesVisible,
        )
    }

    companion object {
        const val MIN_TIME_MS: Long = 250L
        const val MIN_DISTANCE_M: Float = 0f
        private const val FALLBACK_ACCURACY_METERS: Float = 999f
    }
}
