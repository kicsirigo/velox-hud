package io.veloxhud.app.core.model

import kotlinx.serialization.Serializable

@Serializable
enum class SpeedUnit(val label: String) {
    KMH("km/h"),
    MPH("mph"),
    KNOTS("kn"),
}

@Serializable
enum class DistanceUnit(val label: String) {
    KM("km"),
    MI("mi"),
    NM("nm"),
}

@Serializable
enum class AltitudeUnit(val label: String) {
    METERS("m"),
    FEET("ft"),
}

@Serializable
enum class GaugeMode {
    ANALOG,
    DIGITAL,
}

@Serializable
enum class DialStyle {
    CLASSIC,
    MINIMAL,
    SPORT,
}

@Serializable
enum class NeedleStyle {
    TAPERED,
    POINTER,
    GLOW_ARC,
}

@Serializable
enum class CardinalSize {
    SM,
    MD,
    LG,
}

@Serializable
enum class ThemeMode {
    OLED_DARK,
    DAYLIGHT_LIGHT,
}

@Serializable
enum class AppTab {
    SPEED,
    DYNAMICS,
    MAP,
    TRIPS,
}

@Serializable
enum class SignalState {
    LOCKED,
    WEAK,
    LOST,
}

@Serializable
enum class DriveScenario(val label: String) {
    CITY_CRUISE("City Cruise"),
    HIGHWAY_RUN("Highway Run"),
    MOUNTAIN_PASS("Mountain Pass"),
}

data class AccentPreset(
    val id: String,
    val name: String,
    val argb: Long,
)

val ACCENT_PRESETS: List<AccentPreset> = listOf(
    AccentPreset(id = "porsche_amber", name = "Porsche Amber", argb = 0xFFF59E0BL),
    AccentPreset(id = "gt_green", name = "GT Green", argb = 0xFF10B981L),
    AccentPreset(id = "ferrari_red", name = "Ferrari Red", argb = 0xFFEF4444L),
    AccentPreset(id = "cyan_telemetry", name = "Cyan Telemetry", argb = 0xFF06B6D4L),
    AccentPreset(id = "bmw_blue", name = "BMW Blue", argb = 0xFF3B82F6L),
    AccentPreset(id = "mclaren_papaya", name = "McLaren Papaya", argb = 0xFFF97316L),
    AccentPreset(id = "alpine_ice", name = "Alpine Ice", argb = 0xFF38BDF8L),
    AccentPreset(id = "audi_crimson", name = "Audi Crimson", argb = 0xFFE11D48L),
    AccentPreset(id = "acid_lime", name = "Acid Lime", argb = 0xFF84CC16L),
    AccentPreset(id = "pure_white", name = "Pure White", argb = 0xFFF8FAFCL),
)

fun resolveAccentArgb(presetId: String, customAccentArgb: Long? = null): Long {
    if (customAccentArgb != null) return customAccentArgb
    return ACCENT_PRESETS.firstOrNull { it.id == presetId }?.argb ?: ACCENT_PRESETS.first().argb
}

data class GnssFix(
    val latitude: Double,
    val longitude: Double,
    val accuracyMeters: Float,
    val dopplerSpeedMs: Float?,
    val headingDeg: Float?,
    val altitudeMeters: Double?,
    val timestampMs: Long,
    val satellitesUsed: Int? = null,
    val satellitesVisible: Int? = null,
)

data class ImuDynamics(
    val longitudinalG: Float = 0f,
    val lateralG: Float = 0f,
    val totalG: Float = 0f,
    val peakG: Float = 0f,
    val rollDeg: Float = 0f,
    val pitchDeg: Float = 0f,
)

data class LiveGaugeState(
    val speedMs: Float = 0f,
    val cumulativeHeadingDeg: Float = 0f,
    val longitudinalG: Float = 0f,
    val lateralG: Float = 0f,
    val totalG: Float = 0f,
    val rollDeg: Float = 0f,
    val pitchDeg: Float = 0f,
    val timestampMs: Long = 0L,
)

data class TelemetrySnapshot(
    val speedMs: Float = 0f,
    val rawSpeedMs: Float? = null,
    val headingDeg: Float = 0f,
    val cumulativeHeadingDeg: Float = 0f,
    val latitude: Double? = null,
    val longitude: Double? = null,
    val accuracyMeters: Float? = null,
    val altitudeEllipsoidalMeters: Double? = null,
    val altitudeMslMeters: Double? = null,
    val satellitesUsed: Int? = null,
    val satellitesVisible: Int? = null,
    val signalState: SignalState = SignalState.LOST,
    val tripDistanceMeters: Double = 0.0,
    val odometerMeters: Double = 0.0,
    val maxSpeedMs: Float = 0f,
    val movingAvgSpeedMs: Float = 0f,
    val totalAvgSpeedMs: Float = 0f,
    val elapsedMs: Long = 0L,
    val movingMs: Long = 0L,
    val isOverspeed: Boolean = false,
    val isRecording: Boolean = false,
    val imu: ImuDynamics = ImuDynamics(),
    val lastFixTimestampMs: Long? = null,
    val timestampMs: Long = 0L,
)

@Serializable
data class ParkingPin(
    val latitude: Double,
    val longitude: Double,
    val timestampMs: Long,
    val note: String = "",
)

@Serializable
data class TrackPoint(
    val seq: Int,
    val latitude: Double,
    val longitude: Double,
    val altitudeMeters: Double? = null,
    val speedMs: Float = 0f,
    val headingDeg: Float = 0f,
    val timestampMs: Long,
)

@Serializable
data class TripRecord(
    val id: String,
    val name: String,
    val startedAtMs: Long,
    val endedAtMs: Long,
    val distanceMeters: Double,
    val maxSpeedMs: Float,
    val avgSpeedMs: Float,
    val pointCount: Int,
)

@Serializable
data class AppSettings(
    val themeMode: ThemeMode = ThemeMode.OLED_DARK,
    val accentPresetId: String = "porsche_amber",
    val customAccentArgb: Long? = null,
    val speedUnit: SpeedUnit = SpeedUnit.KMH,
    val distanceUnit: DistanceUnit = DistanceUnit.KM,
    val altitudeUnit: AltitudeUnit = AltitudeUnit.METERS,
    val gaugeMode: GaugeMode = GaugeMode.ANALOG,
    val dialStyle: DialStyle = DialStyle.CLASSIC,
    val needleStyle: NeedleStyle = NeedleStyle.TAPERED,
    val maxSpeedScale: Int = 220,
    val showOdometer: Boolean = true,
    val odometerMeters: Double = 0.0,
    val speedLimitEnabled: Boolean = false,
    val speedLimitValue: Int = 130,
    val speedAlertSound: Boolean = true,
    val mslCorrectionEnabled: Boolean = true,
    val oledShiftEnabled: Boolean = true,
    val keepScreenOn: Boolean = true,
    val cardinalSize: CardinalSize = CardinalSize.MD,
    val demoModeEnabled: Boolean = false,
    val demoScenario: DriveScenario = DriveScenario.CITY_CRUISE,
    val tareRollDeg: Float = 0f,
    val tarePitchDeg: Float = 0f,
    val parkingPin: ParkingPin? = null,
)
