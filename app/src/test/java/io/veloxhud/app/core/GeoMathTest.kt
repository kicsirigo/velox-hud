package io.veloxhud.app.core

import io.veloxhud.app.core.geo.GeoMath
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class GeoMathTest {
    @Test
    fun haversineComputesKnownDistances() {
        // Identical point
        assertEquals(0.0, GeoMath.haversineMeters(47.4979, 19.0402, 47.4979, 19.0402), 1e-6)

        // 1 degree along equator ~= 111,195 m
        val eqDeg = GeoMath.haversineMeters(0.0, 0.0, 0.0, 1.0)
        assertEquals(111_195.0, eqDeg, 200.0)

        // Budapest to Vienna ~= 214 km
        val budToVie = GeoMath.haversineMeters(47.4979, 19.0402, 48.2082, 16.3738)
        assertEquals(214_000.0, budToVie, 3_000.0)
    }

    @Test
    fun bearingMatchesCardinalDirections() {
        assertEquals(0f, GeoMath.bearingDeg(47.0, 19.0, 48.0, 19.0), 0.1f)
        assertEquals(90f, GeoMath.bearingDeg(0.0, 10.0, 0.0, 11.0), 0.1f)
        assertEquals(180f, GeoMath.bearingDeg(48.0, 19.0, 47.0, 19.0), 0.1f)
        assertEquals(270f, GeoMath.bearingDeg(0.0, 11.0, 0.0, 10.0), 0.1f)
    }

    @Test
    fun bearingToCardinalSupportsSixteenAndEightPoints() {
        assertEquals("N", GeoMath.bearingToCardinal(0f))
        assertEquals("N", GeoMath.bearingToCardinal(359.5f))
        assertEquals("NNE", GeoMath.bearingToCardinal(22.5f))
        assertEquals("NE", GeoMath.bearingToCardinal(45f))
        assertEquals("ENE", GeoMath.bearingToCardinal(67.5f))
        assertEquals("E", GeoMath.bearingToCardinal(90f))
        assertEquals("S", GeoMath.bearingToCardinal(180f))
        assertEquals("WSW", GeoMath.bearingToCardinal(247.5f))
        assertEquals("NNW", GeoMath.bearingToCardinal(337.5f))
        assertEquals("W", GeoMath.bearingToCardinal(-90f))

        assertEquals("NE", GeoMath.bearingToCardinal(45f, points = 8))
        assertEquals("NW", GeoMath.bearingToCardinal(315f, points = 8))
    }

    @Test
    fun egm96GeoidModelMatchesCentralEuropeAndGlobalAnomalies() {
        // Central Europe (Graz/Austria 47°N, 15°E) ~ +44m undulation
        val centralEuropeN = GeoMath.geoidUndulationMeters(47.0, 15.0)
        assertTrue("Expected ~+44m in Central Europe, got $centralEuropeN", centralEuropeN in 40.0..48.0)

        // Budapest (47.5°N, 19.0°E) ~ +41m undulation
        val budapestN = GeoMath.geoidUndulationMeters(47.4979, 19.0402)
        assertTrue("Expected ~+41m in Budapest, got $budapestN", budapestN in 38.0..46.0)

        // Ellipsoidal 150m in Central Europe converts to ~106m MSL
        val msl = GeoMath.ellipsoidalToMsl(150.0, 47.0, 15.0)
        assertEquals(150.0 - centralEuropeN, msl, 1e-6)

        // Indian Ocean geoid low near (0°, 75°E) is strongly negative (~ -102m)
        val indianOceanN = GeoMath.geoidUndulationMeters(0.0, 75.0)
        assertTrue("Expected strongly negative undulation in Indian Ocean, got $indianOceanN", indianOceanN < -80.0)

        // Negative longitudes wrap cleanly (New York 40.7°N, -74.0°W -> ~ -32m)
        val nycN = GeoMath.geoidUndulationMeters(40.7128, -74.0060)
        assertTrue("Expected negative undulation in NYC, got $nycN", nycN in -40.0..-20.0)
    }

    @Test
    fun nonFiniteInputsFailSafely() {
        assertEquals(0.0, GeoMath.haversineMeters(Double.NaN, 0.0, 1.0, 1.0), 1e-9)
        assertEquals(0f, GeoMath.bearingDeg(Double.NaN, 0.0, 1.0, 1.0), 1e-6f)
        assertEquals("N", GeoMath.bearingToCardinal(Float.NaN))
        assertEquals(0.0, GeoMath.ellipsoidalToMsl(Double.NaN, 47.0, 19.0), 1e-9)
    }
}
