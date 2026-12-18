package io.veloxhud.app.sensors

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import io.veloxhud.app.R

/**
 * Foreground location service that keeps GNSS trip recording alive while VeloxHUD
 * is backgrounded or the screen is off.
 */
class TripRecordingService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                isRunning = false
                ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }

            ACTION_UPDATE -> {
                val text = intent.getStringExtra(EXTRA_TEXT) ?: DEFAULT_NOTIFICATION_TEXT
                if (isRunning) {
                    notifyText(this, text)
                }
            }

            else -> {
                val text = intent?.getStringExtra(EXTRA_TEXT) ?: DEFAULT_NOTIFICATION_TEXT
                ensureChannel(this)
                val notification = buildNotification(this, text)
                try {
                    val fgType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
                    } else {
                        0
                    }
                    ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgType)
                    isRunning = true
                } catch (_: SecurityException) {
                    isRunning = false
                    stopSelf()
                }
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        isRunning = false
        super.onDestroy()
    }

    companion object {
        const val CHANNEL_ID: String = "velox_trip_recording"
        const val NOTIFICATION_ID: Int = 4201

        private const val ACTION_START: String = "io.veloxhud.app.action.TRIP_RECORDING_START"
        private const val ACTION_UPDATE: String = "io.veloxhud.app.action.TRIP_RECORDING_UPDATE"
        private const val ACTION_STOP: String = "io.veloxhud.app.action.TRIP_RECORDING_STOP"
        private const val EXTRA_TEXT: String = "extra_notification_text"
        private const val DEFAULT_NOTIFICATION_TEXT: String = "Recording trip telemetry..."
        private const val MAIN_ACTIVITY_CLASS: String = "io.veloxhud.app.MainActivity"

        @Volatile
        private var isRunning: Boolean = false

        fun start(context: Context) {
            val appCtx = context.applicationContext
            val intent = Intent(appCtx, TripRecordingService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_TEXT, DEFAULT_NOTIFICATION_TEXT)
            }
            try {
                ContextCompat.startForegroundService(appCtx, intent)
            } catch (_: Throwable) {
                // Ignore if foreground start is blocked by OS background restrictions.
            }
        }

        fun stop(context: Context) {
            val appCtx = context.applicationContext
            isRunning = false
            val intent = Intent(appCtx, TripRecordingService::class.java).apply {
                action = ACTION_STOP
            }
            try {
                appCtx.stopService(intent)
            } catch (_: Throwable) {
                // Ignore cleanup errors.
            }
        }

        fun updateNotification(context: Context, text: String) {
            if (!isRunning) return
            notifyText(context.applicationContext, text)
        }

        private fun ensureChannel(context: Context) {
            val manager =
                context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                    ?: return
            val existing = manager.getNotificationChannel(CHANNEL_ID)
            if (existing != null) return

            val channel = NotificationChannel(
                CHANNEL_ID,
                "Trip Recording",
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = "Live speed, distance, and elapsed time while recording a trip"
                setShowBadge(false)
            }
            manager.createNotificationChannel(channel)
        }

        private fun notifyText(context: Context, text: String) {
            val manager =
                context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                    ?: return
            ensureChannel(context)
            try {
                manager.notify(NOTIFICATION_ID, buildNotification(context, text))
            } catch (_: SecurityException) {
                // Ignore if POST_NOTIFICATIONS is not granted on Android 13+.
            }
        }

        private fun buildNotification(context: Context, text: String): Notification {
            val launchIntent = Intent().apply {
                setClassName(context.packageName, MAIN_ACTIVITY_CLASS)
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val contentIntent = PendingIntent.getActivity(
                context,
                0,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            return NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_launcher_foreground)
                .setContentTitle("VeloxHUD Recording")
                .setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .setContentIntent(contentIntent)
                .build()
        }
    }
}
