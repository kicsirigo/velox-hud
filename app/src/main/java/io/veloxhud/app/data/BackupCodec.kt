package io.veloxhud.app.data

import io.veloxhud.app.core.model.AppSettings
import io.veloxhud.app.core.model.TrackPoint
import io.veloxhud.app.core.model.TripRecord
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
data class TripWithPoints(
    val trip: TripRecord,
    val points: List<TrackPoint>,
)

@Serializable
data class VeloxBackup(
    val version: Int = BackupCodec.CURRENT_VERSION,
    val exportedAtMs: Long,
    val settings: AppSettings,
    val trips: List<TripWithPoints>,
)

/**
 * Pure-Kotlin JSON backup encoder/decoder with schema validation and safe [Result] error handling.
 */
object BackupCodec {

    const val CURRENT_VERSION: Int = 2

    private val json: Json = Json {
        prettyPrint = true
        encodeDefaults = true
        ignoreUnknownKeys = true
        coerceInputValues = true
    }

    fun encode(backup: VeloxBackup): String =
        json.encodeToString(VeloxBackup.serializer(), backup)

    fun encode(
        settings: AppSettings,
        trips: List<TripWithPoints>,
        exportedAtMs: Long = System.currentTimeMillis(),
    ): String = encode(
        VeloxBackup(
            version = CURRENT_VERSION,
            exportedAtMs = exportedAtMs,
            settings = settings,
            trips = trips,
        ),
    )

    fun decode(rawJson: String): Result<VeloxBackup> = runCatching {
        val trimmed = rawJson.trim()
        require(trimmed.isNotEmpty()) { "Backup JSON is empty" }

        val parsed = json.decodeFromString(VeloxBackup.serializer(), trimmed)
        validate(parsed)
        parsed
    }

    private fun validate(backup: VeloxBackup) {
        require(backup.version in 1..CURRENT_VERSION) {
            "Unsupported backup version: ${backup.version} (supported: 1..$CURRENT_VERSION)"
        }
        require(backup.exportedAtMs >= 0L) {
            "Invalid exportedAtMs: ${backup.exportedAtMs}"
        }
        val settings = backup.settings
        require(settings.maxSpeedScale > 0) {
            "Invalid maxSpeedScale: ${settings.maxSpeedScale}"
        }
        require(settings.speedLimitValue > 0) {
            "Invalid speedLimitValue: ${settings.speedLimitValue}"
        }
        require(settings.odometerMeters.isFinite() && settings.odometerMeters >= 0.0) {
            "Invalid odometerMeters: ${settings.odometerMeters}"
        }
        settings.parkingPin?.let { pin ->
            require(pin.latitude.isFinite() && pin.latitude in -90.0..90.0) {
                "Invalid parking pin latitude: ${pin.latitude}"
            }
            require(pin.longitude.isFinite() && pin.longitude in -180.0..180.0) {
                "Invalid parking pin longitude: ${pin.longitude}"
            }
        }
        for (entry in backup.trips) {
            require(entry.trip.id.isNotBlank()) { "Trip record has blank id" }
            require(entry.trip.distanceMeters.isFinite() && entry.trip.distanceMeters >= 0.0) {
                "Trip ${entry.trip.id} has invalid distanceMeters: ${entry.trip.distanceMeters}"
            }
            for (pt in entry.points) {
                require(pt.latitude.isFinite() && pt.latitude in -90.0..90.0) {
                    "Track point latitude out of range: ${pt.latitude}"
                }
                require(pt.longitude.isFinite() && pt.longitude in -180.0..180.0) {
                    "Track point longitude out of range: ${pt.longitude}"
                }
            }
        }
    }
}
