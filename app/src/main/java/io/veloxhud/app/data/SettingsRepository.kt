package io.veloxhud.app.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.MutablePreferences
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.doublePreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import io.veloxhud.app.core.model.AltitudeUnit
import io.veloxhud.app.core.model.AppSettings
import io.veloxhud.app.core.model.CardinalSize
import io.veloxhud.app.core.model.DialStyle
import io.veloxhud.app.core.model.DistanceUnit
import io.veloxhud.app.core.model.DriveScenario
import io.veloxhud.app.core.model.GaugeMode
import io.veloxhud.app.core.model.NeedleStyle
import io.veloxhud.app.core.model.ParkingPin
import io.veloxhud.app.core.model.SpeedUnit
import io.veloxhud.app.core.model.ThemeMode
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import java.io.IOException

private val Context.veloxSettingsDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "velox_settings",
)

/**
 * Persistent [DataStore] repository backing all [AppSettings] fields,
 * including nullable [AppSettings.customAccentArgb] and [AppSettings.parkingPin].
 */
class SettingsRepository(
    private val dataStore: DataStore<Preferences>,
) {
    constructor(context: Context) : this(context.applicationContext.veloxSettingsDataStore)

    val settingsFlow: Flow<AppSettings> = dataStore.data
        .catch { cause ->
            if (cause is IOException) {
                emit(emptyPreferences())
            } else {
                throw cause
            }
        }
        .map { prefs -> prefs.toAppSettings() }

    suspend fun updateSettings(transform: (AppSettings) -> AppSettings) {
        dataStore.edit { prefs ->
            val current = prefs.toAppSettings()
            val updated = transform(current)
            prefs.writeAppSettings(updated)
        }
    }

    suspend fun replaceSettings(settings: AppSettings) {
        dataStore.edit { prefs ->
            prefs.writeAppSettings(settings)
        }
    }

    private fun Preferences.toAppSettings(): AppSettings {
        val defaults = AppSettings()
        val parkingLat = this[KEY_PARKING_LAT]
        val parkingLon = this[KEY_PARKING_LON]
        val parkingTimestamp = this[KEY_PARKING_TIMESTAMP]
        val parkingPin = if (parkingLat != null && parkingLon != null && parkingTimestamp != null) {
            ParkingPin(
                latitude = parkingLat,
                longitude = parkingLon,
                timestampMs = parkingTimestamp,
                note = this[KEY_PARKING_NOTE] ?: "",
            )
        } else {
            null
        }

        return AppSettings(
            themeMode = parseEnum(this[KEY_THEME_MODE], defaults.themeMode),
            accentPresetId = this[KEY_ACCENT_PRESET_ID] ?: defaults.accentPresetId,
            customAccentArgb = this[KEY_CUSTOM_ACCENT_ARGB],
            speedUnit = parseEnum(this[KEY_SPEED_UNIT], defaults.speedUnit),
            distanceUnit = parseEnum(this[KEY_DISTANCE_UNIT], defaults.distanceUnit),
            altitudeUnit = parseEnum(this[KEY_ALTITUDE_UNIT], defaults.altitudeUnit),
            gaugeMode = parseEnum(this[KEY_GAUGE_MODE], defaults.gaugeMode),
            dialStyle = parseEnum(this[KEY_DIAL_STYLE], defaults.dialStyle),
            needleStyle = parseEnum(this[KEY_NEEDLE_STYLE], defaults.needleStyle),
            maxSpeedScale = this[KEY_MAX_SPEED_SCALE] ?: defaults.maxSpeedScale,
            showOdometer = this[KEY_SHOW_ODOMETER] ?: defaults.showOdometer,
            odometerMeters = this[KEY_ODOMETER_METERS] ?: defaults.odometerMeters,
            speedLimitEnabled = this[KEY_SPEED_LIMIT_ENABLED] ?: defaults.speedLimitEnabled,
            speedLimitValue = this[KEY_SPEED_LIMIT_VALUE] ?: defaults.speedLimitValue,
            speedAlertSound = this[KEY_SPEED_ALERT_SOUND] ?: defaults.speedAlertSound,
            mslCorrectionEnabled = this[KEY_MSL_CORRECTION_ENABLED] ?: defaults.mslCorrectionEnabled,
            oledShiftEnabled = this[KEY_OLED_SHIFT_ENABLED] ?: defaults.oledShiftEnabled,
            keepScreenOn = this[KEY_KEEP_SCREEN_ON] ?: defaults.keepScreenOn,
            cardinalSize = parseEnum(this[KEY_CARDINAL_SIZE], defaults.cardinalSize),
            demoModeEnabled = this[KEY_DEMO_MODE_ENABLED] ?: defaults.demoModeEnabled,
            demoScenario = parseEnum(this[KEY_DEMO_SCENARIO], defaults.demoScenario),
            tareRollDeg = this[KEY_TARE_ROLL_DEG] ?: defaults.tareRollDeg,
            tarePitchDeg = this[KEY_TARE_PITCH_DEG] ?: defaults.tarePitchDeg,
            parkingPin = parkingPin,
        )
    }

    private fun MutablePreferences.writeAppSettings(settings: AppSettings) {
        this[KEY_THEME_MODE] = settings.themeMode.name
        this[KEY_ACCENT_PRESET_ID] = settings.accentPresetId
        val customAccent = settings.customAccentArgb
        if (customAccent != null) {
            this[KEY_CUSTOM_ACCENT_ARGB] = customAccent
        } else {
            remove(KEY_CUSTOM_ACCENT_ARGB)
        }
        this[KEY_SPEED_UNIT] = settings.speedUnit.name
        this[KEY_DISTANCE_UNIT] = settings.distanceUnit.name
        this[KEY_ALTITUDE_UNIT] = settings.altitudeUnit.name
        this[KEY_GAUGE_MODE] = settings.gaugeMode.name
        this[KEY_DIAL_STYLE] = settings.dialStyle.name
        this[KEY_NEEDLE_STYLE] = settings.needleStyle.name
        this[KEY_MAX_SPEED_SCALE] = settings.maxSpeedScale
        this[KEY_SHOW_ODOMETER] = settings.showOdometer
        this[KEY_ODOMETER_METERS] = settings.odometerMeters
        this[KEY_SPEED_LIMIT_ENABLED] = settings.speedLimitEnabled
        this[KEY_SPEED_LIMIT_VALUE] = settings.speedLimitValue
        this[KEY_SPEED_ALERT_SOUND] = settings.speedAlertSound
        this[KEY_MSL_CORRECTION_ENABLED] = settings.mslCorrectionEnabled
        this[KEY_OLED_SHIFT_ENABLED] = settings.oledShiftEnabled
        this[KEY_KEEP_SCREEN_ON] = settings.keepScreenOn
        this[KEY_CARDINAL_SIZE] = settings.cardinalSize.name
        this[KEY_DEMO_MODE_ENABLED] = settings.demoModeEnabled
        this[KEY_DEMO_SCENARIO] = settings.demoScenario.name
        this[KEY_TARE_ROLL_DEG] = settings.tareRollDeg
        this[KEY_TARE_PITCH_DEG] = settings.tarePitchDeg

        val pin = settings.parkingPin
        if (pin != null) {
            this[KEY_PARKING_LAT] = pin.latitude
            this[KEY_PARKING_LON] = pin.longitude
            this[KEY_PARKING_TIMESTAMP] = pin.timestampMs
            this[KEY_PARKING_NOTE] = pin.note
        } else {
            remove(KEY_PARKING_LAT)
            remove(KEY_PARKING_LON)
            remove(KEY_PARKING_TIMESTAMP)
            remove(KEY_PARKING_NOTE)
        }
    }

    private inline fun <reified T : Enum<T>> parseEnum(raw: String?, fallback: T): T {
        if (raw == null) return fallback
        return runCatching { enumValueOf<T>(raw) }.getOrDefault(fallback)
    }

    private companion object {
        val KEY_THEME_MODE = stringPreferencesKey("theme_mode")
        val KEY_ACCENT_PRESET_ID = stringPreferencesKey("accent_preset_id")
        val KEY_CUSTOM_ACCENT_ARGB = longPreferencesKey("custom_accent_argb")
        val KEY_SPEED_UNIT = stringPreferencesKey("speed_unit")
        val KEY_DISTANCE_UNIT = stringPreferencesKey("distance_unit")
        val KEY_ALTITUDE_UNIT = stringPreferencesKey("altitude_unit")
        val KEY_GAUGE_MODE = stringPreferencesKey("gauge_mode")
        val KEY_DIAL_STYLE = stringPreferencesKey("dial_style")
        val KEY_NEEDLE_STYLE = stringPreferencesKey("needle_style")
        val KEY_MAX_SPEED_SCALE = intPreferencesKey("max_speed_scale")
        val KEY_SHOW_ODOMETER = booleanPreferencesKey("show_odometer")
        val KEY_ODOMETER_METERS = doublePreferencesKey("odometer_meters")
        val KEY_SPEED_LIMIT_ENABLED = booleanPreferencesKey("speed_limit_enabled")
        val KEY_SPEED_LIMIT_VALUE = intPreferencesKey("speed_limit_value")
        val KEY_SPEED_ALERT_SOUND = booleanPreferencesKey("speed_alert_sound")
        val KEY_MSL_CORRECTION_ENABLED = booleanPreferencesKey("msl_correction_enabled")
        val KEY_OLED_SHIFT_ENABLED = booleanPreferencesKey("oled_shift_enabled")
        val KEY_KEEP_SCREEN_ON = booleanPreferencesKey("keep_screen_on")
        val KEY_CARDINAL_SIZE = stringPreferencesKey("cardinal_size")
        val KEY_DEMO_MODE_ENABLED = booleanPreferencesKey("demo_mode_enabled")
        val KEY_DEMO_SCENARIO = stringPreferencesKey("demo_scenario")
        val KEY_TARE_ROLL_DEG = floatPreferencesKey("tare_roll_deg")
        val KEY_TARE_PITCH_DEG = floatPreferencesKey("tare_pitch_deg")
        val KEY_PARKING_LAT = doublePreferencesKey("parking_pin_lat")
        val KEY_PARKING_LON = doublePreferencesKey("parking_pin_lon")
        val KEY_PARKING_TIMESTAMP = longPreferencesKey("parking_pin_timestamp")
        val KEY_PARKING_NOTE = stringPreferencesKey("parking_pin_note")
    }
}
