package io.veloxhud.app.core.geo

import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

object GeoMath {
    private const val EARTH_MEAN_RADIUS_M = 6_371_008.8
    private const val DEG_TO_RAD = PI / 180.0
    private const val RAD_TO_DEG = 180.0 / PI

    private val CARDINALS_8 = arrayOf("N", "NE", "E", "SE", "S", "SW", "W", "NW")
    private val CARDINALS_16 = arrayOf(
        "N", "NNE", "NE", "ENE",
        "E", "ESE", "SE", "SSE",
        "S", "SSW", "SW", "WSW",
        "W", "WNW", "NW", "NNW",
    )

    /**
     * Compact 15° x 15° EGM96 geoid undulation grid N(lat, lon) in meters.
     * Rows: lat 90°N down to 90°S in 15° steps (13 rows).
     * Cols: lon 0°E to 345°E in 15° steps (24 cols, wrapping 360° -> 0°).
     * Orthometric MSL height = WGS-84 ellipsoidal height - N(lat, lon).
     */
    private val EGM96_GRID: Array<IntArray> = arrayOf(
        // 90°N
        intArrayOf(14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14),
        // 75°N
        intArrayOf(37, 29, 20, 14, 11, 8, 3, -5, -10, -7, -2, 3, 5, 4, 2, -2, -9, -15, -13, -4, 10, 26, 39, 43),
        // 60°N
        intArrayOf(48, 34, 22, 12, 4, -8, -22, -31, -30, -24, -10, 6, 14, 14, 11, -3, -24, -40, -43, -28, -2, 26, 52, 62),
        // 45°N
        intArrayOf(49, 46, 36, 16, -2, -26, -42, -45, -35, -18, 12, 32, 24, 6, -12, -24, -30, -35, -36, -32, -22, -4, 24, 44),
        // 30°N
        intArrayOf(42, 31, 14, -4, -30, -56, -64, -50, -24, 8, 30, 36, 18, -6, -22, -30, -32, -30, -28, -32, -36, -24, 10, 34),
        // 15°N
        intArrayOf(26, 18, 4, -18, -48, -92, -74, -42, -6, 28, 52, 34, 8, -14, -22, -16, -14, -18, -22, -38, -42, -20, 4, 22),
        // 0°
        intArrayOf(18, 12, -6, -28, -62, -102, -84, -40, 18, 58, 78, 56, 24, 4, -8, -10, -6, 8, 16, -12, -22, -10, 8, 16),
        // 15°S
        intArrayOf(16, 14, 4, -16, -38, -56, -54, -26, 22, 54, 62, 56, 36, 16, 4, 2, 6, 22, 34, 14, -8, -10, 4, 14),
        // 30°S
        intArrayOf(24, 28, 26, 10, -10, -26, -30, -14, 14, 34, 42, 46, 32, 10, -8, -16, -12, 8, 22, 12, 4, 6, 14, 20),
        // 45°S
        intArrayOf(22, 32, 38, 30, 12, -6, -18, -22, -14, 4, 20, 28, 22, 2, -18, -28, -26, -8, 8, 12, 14, 16, 18, 20),
        // 60°S
        intArrayOf(12, 20, 24, 20, 8, -8, -22, -30, -34, -26, -14, -4, -2, -14, -28, -36, -34, -20, -4, 8, 14, 14, 12, 10),
        // 75°S
        intArrayOf(-6, 0, 4, 2, -6, -16, -26, -34, -40, -42, -38, -32, -28, -32, -38, -44, -42, -32, -20, -10, -4, -4, -6, -8),
        // 90°S
        intArrayOf(-30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30),
    )

    private const val GRID_STEP_DEG = 15.0
    private const val MAX_ROW = 12
    private const val NUM_COLS = 24

    fun haversineMeters(
        lat1: Double,
        lon1: Double,
        lat2: Double,
        lon2: Double,
    ): Double {
        if (!lat1.isFinite() || !lon1.isFinite() || !lat2.isFinite() || !lon2.isFinite()) {
            return 0.0
        }
        if (lat1 == lat2 && lon1 == lon2) return 0.0

        val phi1 = lat1 * DEG_TO_RAD
        val phi2 = lat2 * DEG_TO_RAD
        val dPhi = (lat2 - lat1) * DEG_TO_RAD
        val dLambda = (lon2 - lon1) * DEG_TO_RAD

        val sinDPhi = sin(dPhi * 0.5)
        val sinDLambda = sin(dLambda * 0.5)

        val aRaw = sinDPhi * sinDPhi + cos(phi1) * cos(phi2) * sinDLambda * sinDLambda
        val a = aRaw.coerceIn(0.0, 1.0)
        val c = 2.0 * atan2(sqrt(a), sqrt(1.0 - a))

        return EARTH_MEAN_RADIUS_M * c
    }

    fun bearingDeg(
        lat1: Double,
        lon1: Double,
        lat2: Double,
        lon2: Double,
    ): Float {
        if (!lat1.isFinite() || !lon1.isFinite() || !lat2.isFinite() || !lon2.isFinite()) {
            return 0f
        }
        if (lat1 == lat2 && lon1 == lon2) return 0f

        val phi1 = lat1 * DEG_TO_RAD
        val phi2 = lat2 * DEG_TO_RAD
        val dLambda = (lon2 - lon1) * DEG_TO_RAD

        val y = sin(dLambda) * cos(phi2)
        val x = cos(phi1) * sin(phi2) - sin(phi1) * cos(phi2) * cos(dLambda)

        val deg = ((atan2(y, x) * RAD_TO_DEG) % 360.0 + 360.0) % 360.0
        return if (deg >= 360.0) 0f else deg.toFloat()
    }

    fun bearingToCardinal(deg: Float, points: Int = 16): String {
        if (!deg.isFinite()) return "N"
        val normalized = ((deg % 360f) + 360f) % 360f
        val table = if (points == 8) CARDINALS_8 else CARDINALS_16
        val sectorSize = 360f / table.size
        val index = floor(((normalized + sectorSize * 0.5f) / sectorSize).toDouble()).toInt() % table.size
        return table[index]
    }

    fun geoidUndulationMeters(lat: Double, lon: Double): Double {
        if (!lat.isFinite() || !lon.isFinite()) return 0.0

        val clampedLat = lat.coerceIn(-90.0, 90.0)
        val normalizedLon = ((lon % 360.0) + 360.0) % 360.0

        val rowFloat = (90.0 - clampedLat) / GRID_STEP_DEG
        val r0 = min(MAX_ROW, floor(rowFloat).toInt())
        val r1 = min(MAX_ROW, r0 + 1)
        val fr = rowFloat - r0

        val colFloat = normalizedLon / GRID_STEP_DEG
        val c0 = floor(colFloat).toInt() % NUM_COLS
        val c1 = (c0 + 1) % NUM_COLS
        val fc = colFloat - floor(colFloat)

        val n00 = EGM96_GRID[r0][c0].toDouble()
        val n01 = EGM96_GRID[r0][c1].toDouble()
        val n10 = EGM96_GRID[r1][c0].toDouble()
        val n11 = EGM96_GRID[r1][c1].toDouble()

        val top = n00 + (n01 - n00) * fc
        val bottom = n10 + (n11 - n10) * fc
        return top + (bottom - top) * fr
    }

    fun ellipsoidalToMsl(altMeters: Double, lat: Double, lon: Double): Double {
        if (!altMeters.isFinite()) return 0.0
        return altMeters - geoidUndulationMeters(lat, lon)
    }
}
