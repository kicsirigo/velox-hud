package io.veloxhud.app.data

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
import io.veloxhud.app.core.model.TrackPoint
import io.veloxhud.app.core.model.TripRecord
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BackupCodecTest {

    @Test
    fun roundTripJsonPreservesAllSettingsAndTrips() {
        val customSettings = AppSettings(
            themeMode = ThemeMode.DAYLIGHT_LIGHT,
            accentPresetId = "custom",
            customAccentArgb = 0xFF00E5FFL,
            speedUnit = SpeedUnit.MPH,
            distanceUnit = DistanceUnit.MI,
            altitudeUnit = AltitudeUnit.FEET,
            gaugeMode = GaugeMode.DIGITAL,
            dialStyle = DialStyle.SPORT,
            needleStyle = NeedleStyle.GLOW_ARC,
            maxSpeedScale = 320,
            showOdometer = false,
            odometerMeters = 123_456.78,
            speedLimitEnabled = true,
            speedLimitValue = 75,
            speedAlertSound = false,
            mslCorrectionEnabled = false,
            oledShiftEnabled = false,
            keepScreenOn = false,
            cardinalSize = CardinalSize.LG,
            demoModeEnabled = true,
            demoScenario = DriveScenario.MOUNTAIN_PASS,
            tareRollDeg = -2.5f,
            tarePitchDeg = 88.4f,
            parkingPin = ParkingPin(
                latitude = 47.4979,
                longitude = 19.0402,
                timestampMs = 1_734_500_123_000L,
                note = "Level -2 bay 14",
            ),
        )

        val trip = TripRecord(
            id = "trip-abc",
            name = "Alpine Pass",
            startedAtMs = 1_734_500_000_000L,
            endedAtMs = 1_734_500_600_000L,
            distanceMeters = 14_250.5,
            maxSpeedMs = 28.4f,
            avgSpeedMs = 23.75f,
            pointCount = 2,
        )
        val points = listOf(
            TrackPoint(
                seq = 0,
                latitude = 47.0826,
                longitude = 12.8427,
                altitudeMeters = 1840.0,
                speedMs = 15.0f,
                headingDeg = 180.0f,
                timestampMs = 1_734_500_000_000L,
            ),
            TrackPoint(
                seq = 1,
                latitude = 47.0810,
                longitude = 12.8430,
                altitudeMeters = 1852.5,
                speedMs = 22.5f,
                headingDeg = 175.0f,
                timestampMs = 1_734_500_010_000L,
            ),
        )

        val backup = VeloxBackup(
            version = BackupCodec.CURRENT_VERSION,
            exportedAtMs = 1_734_501_000_000L,
            settings = customSettings,
            trips = listOf(TripWithPoints(trip = trip, points = points)),
        )

        val encoded = BackupCodec.encode(backup)
        val decodedResult = BackupCodec.decode(encoded)

        assertTrue(decodedResult.isSuccess)
        val decoded = decodedResult.getOrThrow()
        assertEquals(backup, decoded)
    }

    @Test
    fun roundTripWithNullOptionalFieldsPreservesNulls() {
        val defaultSettings = AppSettings(customAccentArgb = null, parkingPin = null)
        val encoded = BackupCodec.encode(
            settings = defaultSettings,
            trips = emptyList(),
            exportedAtMs = 1_734_501_000_000L,
        )

        val decoded = BackupCodec.decode(encoded).getOrThrow()
        assertEquals(BackupCodec.CURRENT_VERSION, decoded.version)
        assertNull(decoded.settings.customAccentArgb)
        assertNull(decoded.settings.parkingPin)
        assertTrue(decoded.trips.isEmpty())
    }

    @Test
    fun malformedJsonReturnsFailure() {
        val result = BackupCodec.decode("{ this is not valid json")
        assertTrue(result.isFailure)
    }

    @Test
    fun emptyJsonReturnsFailure() {
        val result = BackupCodec.decode("   ")
        assertTrue(result.isFailure)
    }

    @Test
    fun unsupportedFutureVersionReturnsFailure() {
        val encoded = BackupCodec.encode(
            VeloxBackup(
                version = 99,
                exportedAtMs = 1_734_501_000_000L,
                settings = AppSettings(),
                trips = emptyList(),
            ),
        )
        val result = BackupCodec.decode(encoded)
        assertTrue(result.isFailure)
    }

    @Test
    fun invalidTrackPointCoordinatesReturnFailure() {
        val badTrip = TripWithPoints(
            trip = TripRecord(
                id = "bad-1",
                name = "Bad Coords",
                startedAtMs = 1000L,
                endedAtMs = 2000L,
                distanceMeters = 100.0,
                maxSpeedMs = 10f,
                avgSpeedMs = 10f,
                pointCount = 1,
            ),
            points = listOf(
                TrackPoint(
                    seq = 0,
                    latitude = 123.45, // invalid latitude > 90
                    longitude = 19.0,
                    timestampMs = 1000L,
                ),
            ),
        )
        val encoded = BackupCodec.encode(
            settings = AppSettings(),
            trips = listOf(badTrip),
            exportedAtMs = 5000L,
        )
        val result = BackupCodec.decode(encoded)
        assertTrue(result.isFailure)
    }

    @Test
    fun unknownJsonFieldsAreIgnoredGracefully() {
        val encoded = BackupCodec.encode(
            settings = AppSettings(),
            trips = emptyList(),
            exportedAtMs = 1_734_501_000_000L,
        )
        val withExtraField = encoded.replaceFirst("{", """{"futureMetaField": "ignored",""")
        val decoded = BackupCodec.decode(withExtraField)
        assertTrue(decoded.isSuccess)
    }
}
