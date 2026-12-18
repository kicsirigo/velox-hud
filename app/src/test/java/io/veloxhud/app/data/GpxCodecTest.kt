package io.veloxhud.app.data

import io.veloxhud.app.core.model.TrackPoint
import io.veloxhud.app.core.model.TripRecord
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GpxCodecTest {

    @Test
    fun roundTripExportAndImportPreservesTripAndPoints() {
        val baseTimeMs = 1_734_500_000_000L // 2024-12-18T05:33:20Z
        val originalPoints = listOf(
            TrackPoint(
                seq = 0,
                latitude = 47.4979123,
                longitude = 19.0402345,
                altitudeMeters = 112.45,
                speedMs = 12.5f,
                headingDeg = 45.25f,
                timestampMs = baseTimeMs,
            ),
            TrackPoint(
                seq = 1,
                latitude = 47.4988123,
                longitude = 19.0415345,
                altitudeMeters = 114.80,
                speedMs = 18.25f,
                headingDeg = 44.0f,
                timestampMs = baseTimeMs + 10_000L,
            ),
            TrackPoint(
                seq = 2,
                latitude = 47.4997123,
                longitude = 19.0428345,
                altitudeMeters = null,
                speedMs = 20.0f,
                headingDeg = 43.5f,
                timestampMs = baseTimeMs + 20_000L,
            ),
        )
        val originalTrip = TripRecord(
            id = "trip-1",
            name = "Budapest Morning Drive",
            startedAtMs = baseTimeMs,
            endedAtMs = baseTimeMs + 20_000L,
            distanceMeters = 280.0,
            maxSpeedMs = 20.0f,
            avgSpeedMs = 14.0f,
            pointCount = originalPoints.size,
        )

        val gpxXml = GpxCodec.exportGpx(originalTrip, originalPoints)
        assertTrue(gpxXml.contains("<?xml version=\"1.0\" encoding=\"UTF-8\"?>"))
        assertTrue(gpxXml.contains("version=\"1.1\""))
        assertTrue(gpxXml.contains("creator=\"VeloxHUD\""))

        val (importedTrip, importedPoints) = GpxCodec.importGpx(gpxXml)

        assertEquals("Budapest Morning Drive", importedTrip.name)
        assertEquals(3, importedTrip.pointCount)
        assertEquals(3, importedPoints.size)
        assertEquals(baseTimeMs, importedTrip.startedAtMs)
        assertEquals(baseTimeMs + 20_000L, importedTrip.endedAtMs)
        assertTrue(importedTrip.distanceMeters > 200.0)
        assertEquals(20.0f, importedTrip.maxSpeedMs, 0.01f)

        assertEquals(47.4979123, importedPoints[0].latitude, 1e-6)
        assertEquals(19.0402345, importedPoints[0].longitude, 1e-6)
        assertNotNull(importedPoints[0].altitudeMeters)
        assertEquals(112.45, importedPoints[0].altitudeMeters!!, 0.01)
        assertEquals(12.5f, importedPoints[0].speedMs, 0.01f)
        assertEquals(45.25f, importedPoints[0].headingDeg, 0.01f)

        assertNull(importedPoints[2].altitudeMeters)
        assertEquals(2, importedPoints[2].seq)
    }

    @Test
    fun xmlSpecialCharactersAreEscapedAndUnescapedCleanly() {
        val specialName = """Buda & Pest <"Fast" & 'Scenic'> Run"""
        val t0 = 1_734_500_000_000L
        val trip = TripRecord(
            id = "trip-xml",
            name = specialName,
            startedAtMs = t0,
            endedAtMs = t0 + 1_000L,
            distanceMeters = 50.0,
            maxSpeedMs = 10f,
            avgSpeedMs = 10f,
            pointCount = 1,
        )
        val points = listOf(
            TrackPoint(
                seq = 0,
                latitude = 47.5,
                longitude = 19.05,
                altitudeMeters = 100.0,
                speedMs = 10f,
                headingDeg = 90f,
                timestampMs = t0,
            ),
        )

        val xml = GpxCodec.exportGpx(trip, points)
        assertTrue(xml.contains("&amp;"))
        assertTrue(xml.contains("&lt;"))
        assertTrue(xml.contains("&gt;"))
        assertTrue(xml.contains("&quot;"))
        assertTrue(xml.contains("&apos;"))

        val (importedTrip, _) = GpxCodec.importGpx(xml)
        assertEquals(specialName, importedTrip.name)
    }

    @Test
    fun importThirdPartyGpxWithoutExtensionsDerivesDistanceAndSpeed() {
        val externalGpx = """
            <?xml version="1.0" encoding="UTF-8"?>
            <gpx version="1.1" creator="ExternalTracker" xmlns="http://www.topografix.com/GPX/1/1">
              <trk>
                <name>Alpine Switchback</name>
                <trkseg>
                  <trkpt lon='12.8427' lat='47.0826'>
                    <ele>1850.5</ele>
                    <time>2025-07-01T10:00:00Z</time>
                  </trkpt>
                  <trkpt lon='12.8427' lat='47.0836'>
                    <ele>1862.0</ele>
                    <time>2025-07-01T10:00:10Z</time>
                  </trkpt>
                </trkseg>
              </trk>
            </gpx>
        """.trimIndent()

        val (trip, points) = GpxCodec.importGpx(externalGpx)
        assertEquals("Alpine Switchback", trip.name)
        assertEquals(2, points.size)
        // ~111.2m north in 10s -> ~11.12 m/s, bearing ~0 deg
        assertEquals(111.2, trip.distanceMeters, 2.0)
        assertEquals(11.12f, points[1].speedMs, 0.3f)
        assertEquals(0f, points[1].headingDeg, 1.0f)
        assertEquals(1850.5, points[0].altitudeMeters!!, 0.01)
    }

    @Test(expected = IllegalArgumentException::class)
    fun importEmptyStringThrowsIllegalArgumentException() {
        GpxCodec.importGpx("   ")
    }

    @Test(expected = IllegalArgumentException::class)
    fun importNonGpxXmlThrowsIllegalArgumentException() {
        GpxCodec.importGpx("<html lang=\"en\"><body>Not GPX</body></html>")
    }

    @Test(expected = IllegalArgumentException::class)
    fun importGpxWithNoTrackPointsThrowsIllegalArgumentException() {
        val emptyTrack = """
            <?xml version="1.0" encoding="UTF-8"?>
            <gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
              <trk><name>Empty</name><trkseg></trkseg></trk>
            </gpx>
        """.trimIndent()
        GpxCodec.importGpx(emptyTrack)
    }

    @Test(expected = IllegalArgumentException::class)
    fun importGpxWithOutOfRangeCoordinatesThrowsIllegalArgumentException() {
        val badCoords = """
            <gpx version="1.1">
              <trk><trkseg><trkpt lat="95.0" lon="19.0"></trkpt></trkseg></trk>
            </gpx>
        """.trimIndent()
        GpxCodec.importGpx(badCoords)
    }
}
