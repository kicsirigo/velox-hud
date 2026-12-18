package io.veloxhud.app.core

import io.veloxhud.app.core.model.ACCENT_PRESETS
import io.veloxhud.app.core.model.AltitudeUnit
import io.veloxhud.app.core.model.DistanceUnit
import io.veloxhud.app.core.model.SpeedUnit
import io.veloxhud.app.core.model.resolveAccentArgb
import io.veloxhud.app.core.units.UnitConversions
import org.junit.Assert.assertEquals
import org.junit.Test

class UnitConversionsTest {
    @Test
    fun speedConversionsRoundTripAccurately() {
        assertEquals(36f, UnitConversions.msToSpeed(10f, SpeedUnit.KMH), 0.01f)
        assertEquals(22.369f, UnitConversions.msToSpeed(10f, SpeedUnit.MPH), 0.01f)
        assertEquals(19.438f, UnitConversions.msToSpeed(10f, SpeedUnit.KNOTS), 0.01f)

        for (unit in SpeedUnit.entries) {
            val ms = UnitConversions.speedToMs(100f, unit)
            val back = UnitConversions.msToSpeed(ms, unit)
            assertEquals(100f, back, 0.01f)
        }
        assertEquals(130f / 3.6f, UnitConversions.speedToMs(130, SpeedUnit.KMH), 0.001f)
    }

    @Test
    fun distanceAndAltitudeConversionsAreAccurate() {
        assertEquals(1.0, UnitConversions.metersToDistance(1000.0, DistanceUnit.KM), 1e-6)
        assertEquals(1.0, UnitConversions.metersToDistance(1609.344, DistanceUnit.MI), 1e-4)
        assertEquals(1.0, UnitConversions.metersToDistance(1852.0, DistanceUnit.NM), 1e-4)

        assertEquals(1000.0, UnitConversions.distanceToMeters(1.0, DistanceUnit.KM), 1e-4)
        assertEquals(1609.344, UnitConversions.distanceToMeters(1.0, DistanceUnit.MI), 0.01)

        assertEquals(100.0, UnitConversions.metersToAltitude(100.0, AltitudeUnit.METERS), 1e-6)
        assertEquals(328.084, UnitConversions.metersToAltitude(100.0, AltitudeUnit.FEET), 0.01)
    }

    @Test
    fun formattingHandlesNormalNegativeAndNonFiniteValues() {
        assertEquals("72", UnitConversions.formatSpeed(20f, SpeedUnit.KMH))
        assertEquals("72.0", UnitConversions.formatSpeed(20f, SpeedUnit.KMH, decimals = 1))
        assertEquals("0", UnitConversions.formatSpeed(-5f, SpeedUnit.KMH))
        assertEquals("0", UnitConversions.formatSpeed(Float.NaN, SpeedUnit.KMH))

        assertEquals("12.5", UnitConversions.formatDistance(12_500.0, DistanceUnit.KM))
        assertEquals("0.0", UnitConversions.formatDistance(Double.NEGATIVE_INFINITY, DistanceUnit.KM))
        assertEquals("000123", UnitConversions.formatOdometer(123_456.0, DistanceUnit.KM))

        assertEquals("102 m", UnitConversions.formatAltitude(101.6, AltitudeUnit.METERS))
        assertEquals("328 ft", UnitConversions.formatAltitude(100.0, AltitudeUnit.FEET))
        assertEquals("--", UnitConversions.formatAltitude(null, AltitudeUnit.METERS))
        assertEquals("--", UnitConversions.formatAltitude(Double.NaN, AltitudeUnit.METERS))
    }

    @Test
    fun durationFormattingCoversSubHourMultiHourAndNegative() {
        assertEquals("00:00", UnitConversions.formatDuration(0L))
        assertEquals("00:00", UnitConversions.formatDuration(-5_000L))
        assertEquals("05:09", UnitConversions.formatDuration(309_000L))
        assertEquals("01:02:03", UnitConversions.formatDuration(3_723_000L))
    }

    @Test
    fun accentPresetsContainAllTenAutomotiveColors() {
        assertEquals(10, ACCENT_PRESETS.size)
        assertEquals(0xFFF59E0BL, resolveAccentArgb("porsche_amber"))
        assertEquals(0xFFEF4444L, resolveAccentArgb("ferrari_red"))
        assertEquals(0xFF123456L, resolveAccentArgb("porsche_amber", 0xFF123456L))
        assertEquals(0xFFF59E0BL, resolveAccentArgb("unknown_id"))
    }
}
